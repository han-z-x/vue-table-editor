import { createCell, getCoverage, listCells } from '../model/table'
import type { Cell, TableModel } from '../model/types'

function toCount(value: number): number {
  return Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 1
}

function toIndex(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(Math.max(0, Math.floor(value)), max)
}

/**
 * 在 index 之前插入 count 列。
 * 覆盖范围跨越插入位置的合并单元格，colSpan 加 count。
 */
export function insertCols(model: TableModel, index: number, count = 1): TableModel {
  const at = toIndex(index, model.colCount)
  const added = toCount(count)
  const cells = model.cells.map((line, row) => {
    const result: (Cell | null)[] = new Array<Cell | null>(model.colCount + added).fill(null)
    for (let col = 0; col < model.colCount; col++) {
      const cell = line[col]
      if (!cell) continue
      const target = col >= at ? col + added : col
      result[target] =
        col < at && col + cell.colSpan > at ? { ...cell, colSpan: cell.colSpan + added } : cell
    }
    for (let i = 0; i < added; i++) {
      const col = at + i
      // 被扩大的合并单元格覆盖的位置不生成新单元格
      if (!coveredFromLeft(model, row, at)) result[col] = createCell()
    }
    return result
  })
  return { rowCount: model.rowCount, colCount: model.colCount + added, cells }
}

/** 第 row 行是否被跨越了插入位置的合并单元格覆盖：看插入位置正左方覆盖该行的单元格 */
function coveredFromLeft(model: TableModel, row: number, at: number): boolean {
  if (at === 0) return false
  const left = getCoverage(model)[row]?.[at - 1]
  return !!left && left.col + left.cell.colSpan > at
}

/**
 * 删除 [startCol, endCol] 列（含端点）。表格至少保留 1 列。
 * 与被删列部分重叠的合并单元格收缩并保留内容，锚点列被删时锚点左移。
 */
export function deleteCols(model: TableModel, startCol: number, endCol: number): TableModel {
  const last = model.colCount - 1
  const start = toIndex(startCol, last)
  const end = toIndex(endCol, last)
  const removed = end - start + 1
  if (removed >= model.colCount) return model

  const cells: (Cell | null)[][] = Array.from({ length: model.rowCount }, () =>
    new Array<Cell | null>(model.colCount - removed).fill(null),
  )
  for (const loc of listCells(model)) {
    const { cell, col } = loc
    const right = col + cell.colSpan - 1
    const overlap = Math.min(right, end) - Math.max(col, start) + 1
    let targetCol: number
    let colSpan = cell.colSpan
    if (overlap <= 0) {
      targetCol = col < start ? col : col - removed
    } else {
      colSpan -= overlap
      if (colSpan <= 0) continue
      targetCol = col >= start ? start : col
    }
    cells[loc.row][targetCol] = colSpan === cell.colSpan ? cell : { ...cell, colSpan }
  }
  return { rowCount: model.rowCount, colCount: model.colCount - removed, cells }
}
