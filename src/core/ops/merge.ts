import { boundsOf, cellsInRange, contentIsEmpty, normalizeContent } from '../model/table'
import type { CellRange, InlineNode, LocatedCell, TableModel } from '../model/types'

/** 选区不能合并的原因 */
export type MergeBlock = 'fewer-than-two' | 'not-contained' | null

/** 把范围的起止坐标规整为 start <= end */
function normalizeRange(range: CellRange): CellRange {
  return {
    startRow: Math.min(range.startRow, range.endRow),
    endRow: Math.max(range.startRow, range.endRow),
    startCol: Math.min(range.startCol, range.endCol),
    endCol: Math.max(range.startCol, range.endCol),
  }
}

/** 检查选区能否合并（PRD M-1）；不能时返回原因 */
export function checkMerge(model: TableModel, range: CellRange): MergeBlock {
  const area = normalizeRange(range)
  const cells = cellsInRange(model, area)
  if (cells.length < 2) return 'fewer-than-two'
  const contained = cells.every((loc) => {
    const b = boundsOf(loc)
    return (
      b.top >= area.startRow &&
      b.left >= area.startCol &&
      b.bottom <= area.endRow &&
      b.right <= area.endCol
    )
  })
  return contained ? null : 'not-contained'
}

/** 选区内各单元格的内容按行优先顺序拼接，相邻两项之间加一个换行，空内容跳过 */
function joinContents(cells: LocatedCell[]): InlineNode[] {
  const nodes: InlineNode[] = []
  let hasPrevious = false
  for (const { cell } of cells) {
    if (contentIsEmpty(cell.content)) continue
    if (hasPrevious) nodes.push({ type: 'text', text: '\n' })
    nodes.push(...cell.content)
    hasPrevious = true
  }
  return normalizeContent(nodes)
}

/**
 * 把 range 内的单元格合并为一个：锚点在选区左上角，跨整个选区。
 * header、scope、align 取原左上角单元格。不满足前置条件时返回 null。
 */
export function mergeCells(model: TableModel, range: CellRange): TableModel | null {
  const area = normalizeRange(range)
  const cells = cellsInRange(model, area)
  if (cells.length < 2 || checkMerge(model, area)) return null

  // 单元格按锚点的行优先顺序排列，第一个即左上角
  const topLeft = cells[0]
  const removed = new Set(cells.map((loc) => loc.cell.id))
  const rows = model.cells.map((line) =>
    line.some((cell) => cell && removed.has(cell.id))
      ? line.map((cell) => (cell && removed.has(cell.id) ? null : cell))
      : line,
  )
  rows[area.startRow] = rows[area.startRow].slice()
  rows[area.startRow][area.startCol] = {
    ...topLeft.cell,
    rowSpan: area.endRow - area.startRow + 1,
    colSpan: area.endCol - area.startCol + 1,
    content: joinContents(cells),
  }
  return { ...model, cells: rows }
}
