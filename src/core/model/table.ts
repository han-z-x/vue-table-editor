import type {
  Bounds,
  Cell,
  CellRange,
  FormulaNode,
  InlineNode,
  LocatedCell,
  Pos,
  TableModel,
  TextNode,
} from './types'

let idCounter = 0
const idPrefix = Math.random().toString(36).slice(2, 8)

/** 生成表内唯一的单元格 id */
export function createCellId(): string {
  idCounter += 1
  return `te-${idPrefix}-${idCounter}`
}

/** 把任意数值规整为 >= 1 的整数，非法值回退到 fallback */
export function toPositiveInt(value: number | null | undefined, fallback: number): number {
  if (value === null || value === undefined || !Number.isFinite(value)) return fallback
  return Math.max(1, Math.floor(value))
}

export function createCell(init: Partial<Omit<Cell, 'id'>> = {}): Cell {
  return {
    rowSpan: 1,
    colSpan: 1,
    header: false,
    ...init,
    id: createCellId(),
    content: init.content ? [...init.content] : [],
  }
}

/** 创建所有单元格都为空的表格 */
export function createTable(rowCount: number, colCount: number): TableModel {
  const rows = toPositiveInt(rowCount, 1)
  const cols = toPositiveInt(colCount, 1)
  const cells: (Cell | null)[][] = []
  for (let row = 0; row < rows; row++) {
    const line: (Cell | null)[] = []
    for (let col = 0; col < cols; col++) line.push(createCell())
    cells.push(line)
  }
  return { rowCount: rows, colCount: cols, cells }
}

export function inBounds(model: TableModel, pos: Pos): boolean {
  return pos.row >= 0 && pos.col >= 0 && pos.row < model.rowCount && pos.col < model.colCount
}

/** 单元格的覆盖范围 */
export function boundsOf(loc: LocatedCell): Bounds {
  return {
    top: loc.row,
    left: loc.col,
    bottom: loc.row + loc.cell.rowSpan - 1,
    right: loc.col + loc.cell.colSpan - 1,
  }
}

const coverageCache = new WeakMap<TableModel, LocatedCell[][]>()
const cellListCache = new WeakMap<TableModel, LocatedCell[]>()

/**
 * 覆盖矩阵：coverage[row][col] 为覆盖该坐标的单元格（带锚点坐标）。
 * 模型不可变，因此按模型缓存。
 */
export function getCoverage(model: TableModel): LocatedCell[][] {
  const cached = coverageCache.get(model)
  if (cached) return cached
  const coverage: LocatedCell[][] = Array.from(
    { length: model.rowCount },
    () => new Array<LocatedCell>(model.colCount),
  )
  for (let row = 0; row < model.rowCount; row++) {
    const line = model.cells[row]
    for (let col = 0; col < model.colCount; col++) {
      const cell = line[col]
      if (!cell) continue
      const loc: LocatedCell = { cell, row, col }
      for (let dr = 0; dr < cell.rowSpan; dr++) {
        const target = coverage[row + dr]
        if (!target) continue
        for (let dc = 0; dc < cell.colSpan; dc++) target[col + dc] = loc
      }
    }
  }
  coverageCache.set(model, coverage)
  return coverage
}

/** 返回覆盖指定坐标的单元格；越界或未被覆盖时返回 null */
export function cellAt(model: TableModel, pos: Pos): LocatedCell | null {
  if (!inBounds(model, pos)) return null
  return getCoverage(model)[pos.row][pos.col] ?? null
}

/** 表内所有单元格，按锚点的行优先顺序排列 */
export function listCells(model: TableModel): LocatedCell[] {
  const cached = cellListCache.get(model)
  if (cached) return cached
  const list: LocatedCell[] = []
  const coverage = getCoverage(model)
  for (let row = 0; row < model.rowCount; row++) {
    for (let col = 0; col < model.colCount; col++) {
      const loc = coverage[row][col]
      if (loc && loc.row === row && loc.col === col) list.push(loc)
    }
  }
  cellListCache.set(model, list)
  return list
}

/** 某一行中锚定在该行的单元格，从左到右 */
export function rowAnchors(model: TableModel, row: number): LocatedCell[] {
  const line = model.cells[row]
  if (!line) return []
  const coverage = getCoverage(model)[row] ?? []
  const result: LocatedCell[] = []
  for (let col = 0; col < model.colCount; col++) {
    const cell = line[col]
    const loc = coverage[col]
    if (cell) result.push(loc && loc.cell === cell ? loc : { cell, row, col })
  }
  return result
}

export function findCell(model: TableModel, id: string): LocatedCell | null {
  return listCells(model).find((loc) => loc.cell.id === id) ?? null
}

/** 与矩形范围相交的所有单元格（去重），按锚点的行优先顺序排列 */
export function cellsInRange(model: TableModel, range: CellRange): LocatedCell[] {
  const coverage = getCoverage(model)
  const seen = new Set<Cell>()
  const result: LocatedCell[] = []
  const rowStart = Math.max(0, Math.min(range.startRow, range.endRow))
  const rowEnd = Math.min(model.rowCount - 1, Math.max(range.startRow, range.endRow))
  const colStart = Math.max(0, Math.min(range.startCol, range.endCol))
  const colEnd = Math.min(model.colCount - 1, Math.max(range.startCol, range.endCol))
  for (let row = rowStart; row <= rowEnd; row++) {
    const line = coverage[row]
    if (!line) continue
    for (let col = colStart; col <= colEnd; col++) {
      const loc = line[col]
      if (loc && !seen.has(loc.cell)) {
        seen.add(loc.cell)
        result.push(loc)
      }
    }
  }
  return result.sort((a, b) => a.row - b.row || a.col - b.col)
}

/** 校验核心不变量，返回违反项描述；空数组表示模型合法 */
export function validateInvariants(model: TableModel): string[] {
  const errors: string[] = []
  if (!(model.rowCount >= 1)) errors.push('rowCount 必须 >= 1')
  if (!(model.colCount >= 1)) errors.push('colCount 必须 >= 1')
  if (model.cells.length !== model.rowCount) errors.push('cells 的行数与 rowCount 不一致')

  const ids = new Set<string>()
  for (const line of model.cells) {
    if (line.length !== model.colCount) errors.push('cells 某行的长度与 colCount 不一致')
    for (const cell of line) {
      if (!cell) continue
      if (ids.has(cell.id)) errors.push(`单元格 id 重复：${cell.id}`)
      ids.add(cell.id)
      if (!(cell.rowSpan >= 1)) errors.push(`单元格 ${cell.id} 的 rowSpan 非法`)
      if (!(cell.colSpan >= 1)) errors.push(`单元格 ${cell.id} 的 colSpan 非法`)
    }
  }

  // 逐个单元格登记其覆盖的坐标，同时检出越界与重叠
  const owner = new Map<string, Cell>()
  model.cells.forEach((line, row) => {
    line.forEach((cell, col) => {
      if (!cell) return
      if (row + cell.rowSpan > model.rowCount || col + cell.colSpan > model.colCount) {
        errors.push(`单元格 ${cell.id} 的覆盖范围超出了表格`)
      }
      for (let r = row; r < row + cell.rowSpan && r < model.rowCount; r++) {
        for (let c = col; c < col + cell.colSpan && c < model.colCount; c++) {
          const key = `${r},${c}`
          const existing = owner.get(key)
          if (existing && existing !== cell) errors.push(`坐标 (${r}, ${c}) 被多个单元格覆盖`)
          else owner.set(key, cell)
        }
      }
    })
  })
  for (let row = 0; row < model.rowCount; row++) {
    for (let col = 0; col < model.colCount; col++) {
      if (!owner.has(`${row},${col}`)) errors.push(`坐标 (${row}, ${col}) 未被任何单元格覆盖`)
    }
  }
  return errors
}

/** 把内容转为纯文本（公式以 $latex$ 表示），用于复制与无障碍标签 */
export function contentToPlainText(content: InlineNode[]): string {
  let text = ''
  for (const node of content) {
    if (node.type === 'text') text += node.text
    else text += `$${node.latex}$`
  }
  return text
}

export function createText(text: string): InlineNode[] {
  return normalizeContent([{ type: 'text', text }])
}

/** 合并相邻文本节点、丢弃空节点，得到规范形式的内容 */
export function normalizeContent(nodes: InlineNode[]): InlineNode[] {
  const result: InlineNode[] = []
  let pending = ''
  const flush = () => {
    if (pending) result.push({ type: 'text', text: pending })
    pending = ''
  }
  for (const node of nodes) {
    if (node.type === 'text') pending += node.text
    else {
      flush()
      result.push({ type: 'formula', latex: node.latex, display: node.display })
    }
  }
  flush()
  return result
}

export function contentIsEmpty(content: InlineNode[]): boolean {
  return content.every((node) => node.type === 'text' && node.text === '')
}

/** 内容是否相等（要求两者都是规范形式） */
export function contentEquals(a: InlineNode[], b: InlineNode[]): boolean {
  if (a.length !== b.length) return false
  return a.every((node, index) => {
    const other = b[index]
    if (node.type !== other.type) return false
    if (node.type === 'text') return node.text === (other as TextNode).text
    const formula = other as FormulaNode
    return node.latex === formula.latex && !!node.display === !!formula.display
  })
}
