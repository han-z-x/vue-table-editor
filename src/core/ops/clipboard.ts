import { importHtml } from '../import/html'
import { toFormulaSource } from '../math/inline'
import { parseSource } from '../model/content'
import { contentEquals, getCoverage, normalizeContent } from '../model/table'
import type { Cell, CellRange, InlineNode, Pos, TableModel } from '../model/types'
import { applyCellChanges } from './format'

/**
 * 单元格网格：剪贴板里的内容。每一项是一个单元格的内容；
 * null 表示源位置被合并单元格覆盖（粘贴时清空对应位置）。
 */
export type CellGrid = (InlineNode[] | null)[][]

/** 内部剪贴板格式的 MIME 类型，用于在同一编辑器内原样粘贴 */
export const CELLS_MIME = 'application/x-te-cells'

function normalizeRange(range: CellRange): CellRange {
  return {
    startRow: Math.min(range.startRow, range.endRow),
    endRow: Math.max(range.startRow, range.endRow),
    startCol: Math.min(range.startCol, range.endCol),
    endCol: Math.max(range.startCol, range.endCol),
  }
}

/** 读出选区内的内容：合并单元格的内容放在锚点位置，其余位置为 null */
export function gridFromRange(model: TableModel, range: CellRange): CellGrid {
  const area = normalizeRange(range)
  const coverage = getCoverage(model)
  const grid: CellGrid = []
  for (let row = area.startRow; row <= area.endRow; row++) {
    const line: (InlineNode[] | null)[] = []
    for (let col = area.startCol; col <= area.endCol; col++) {
      const loc = coverage[row]?.[col]
      line.push(
        loc && loc.row === row && loc.col === col ? normalizeContent(loc.cell.content) : null,
      )
    }
    grid.push(line)
  }
  return grid
}

/**
 * 把网格粘贴到以 pos 为左上角的位置。超出表格边界的部分、被合并单元格覆盖的位置跳过。
 * 没有任何变化时返回 null。
 */
export function pasteGrid(model: TableModel, pos: Pos, grid: CellGrid): TableModel | null {
  const changes = new Map<string, Cell>()
  grid.forEach((line, dr) => {
    line.forEach((content, dc) => {
      const row = pos.row + dr
      const col = pos.col + dc
      if (row >= model.rowCount || col >= model.colCount) return
      const cell = model.cells[row]?.[col]
      if (!cell) return
      const next = normalizeContent(content ?? [])
      if (!contentEquals(next, cell.content)) changes.set(cell.id, { ...cell, content: next })
    })
  })
  return applyCellChanges(model, changes)
}

/**
 * 解析制表符分隔的文本：换行分行，制表符分格。
 * 用双引号包起来的字段可以包含制表符和换行，字段里的双引号写成两个双引号。
 */
export function parseTsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch !== '"') {
        field += ch
      } else if (text[i + 1] === '"') {
        field += '"'
        i += 1
      } else {
        quoted = false
      }
      continue
    }
    if (ch === '"' && field === '') quoted = true
    else if (ch === '\t') {
      row.push(field)
      field = ''
    } else if (ch === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (ch !== '\r') field += ch
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

/** 把制表符分隔的文本转成单元格网格；文本按 $…$ 规则识别公式 */
export function gridFromText(text: string): CellGrid {
  return parseTsv(text).map((line) => line.map((cell) => parseSource(cell)))
}

/** 从 HTML 里取出第一个表格的内容；没有表格时返回 null */
export function gridFromHtml(html: string): CellGrid | null {
  try {
    const { model } = importHtml(html)
    return gridFromRange(model, {
      startRow: 0,
      endRow: model.rowCount - 1,
      startCol: 0,
      endCol: model.colCount - 1,
    })
  } catch {
    return null
  }
}

/** 网格转为制表符分隔的文本：行内公式为 $latex$，块级公式为 $$latex$$ */
export function gridToText(grid: CellGrid): string {
  return grid
    .map((line) =>
      line
        .map((content) => {
          if (!content) return ''
          const text = content
            .map((node) =>
              node.type === 'text' ? node.text : toFormulaSource(node.latex, node.display === true),
            )
            .join('')
          return /[\t\n"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
        })
        .join('\t'),
    )
    .join('\n')
}

/** 序列化为内部剪贴板格式 */
export function serializeGrid(grid: CellGrid): string {
  return JSON.stringify({ version: 1, grid })
}

/** 从内部剪贴板格式还原；格式不对时返回 null */
export function parseGrid(json: string): CellGrid | null {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    return null
  }
  if (!data || typeof data !== 'object' || (data as { version?: unknown }).version !== 1) {
    return null
  }
  const grid = (data as { grid?: unknown }).grid
  if (!Array.isArray(grid) || !grid.every((line) => Array.isArray(line))) return null
  return (grid as unknown[][]).map((line) => line.map(toContent))
}

/** 把任意数据规整为内容节点；不是内容时返回 null */
function toContent(value: unknown): InlineNode[] | null {
  if (!Array.isArray(value)) return null
  const nodes: InlineNode[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const node = item as { type?: unknown; text?: unknown; latex?: unknown; display?: unknown }
    if (node.type === 'text' && typeof node.text === 'string') {
      nodes.push({ type: 'text', text: node.text })
    } else if (node.type === 'formula' && typeof node.latex === 'string') {
      nodes.push({ type: 'formula', latex: node.latex, ...(node.display ? { display: true } : {}) })
    }
  }
  return normalizeContent(nodes)
}
