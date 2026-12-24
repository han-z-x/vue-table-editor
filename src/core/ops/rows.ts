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
 * 在 index 之前插入 count 行。
 * 覆盖范围跨越插入位置的合并单元格，rowSpan 加 count。
 */
export function insertRows(model: TableModel, index: number, count = 1): TableModel {
  const at = toIndex(index, model.rowCount)
  const added = toCount(count)
  const cells: (Cell | null)[][] = new Array(model.rowCount + added)
  for (let row = 0; row < model.rowCount; row++) {
    const target = row >= at ? row + added : row
    cells[target] = model.cells[row].map((cell) =>
      cell && row < at && row + cell.rowSpan > at
        ? { ...cell, rowSpan: cell.rowSpan + added }
        : cell,
    )
  }
  for (let i = 0; i < added; i++) {
    const row = at + i
    // 被扩大的合并单元格覆盖的位置不生成新单元格
    cells[row] = Array.from({ length: model.colCount }, (_, col) =>
      coveredFromAbove(model, col, at) ? null : createCell(),
    )
  }
  return { rowCount: model.rowCount + added, colCount: model.colCount, cells }
}

/** 第 col 列是否被跨越了插入位置的合并单元格覆盖：看插入位置正上方覆盖该列的单元格 */
function coveredFromAbove(model: TableModel, col: number, at: number): boolean {
  if (at === 0) return false
  const above = getCoverage(model)[at - 1]?.[col]
  return !!above && above.row + above.cell.rowSpan > at
}

/**
 * 删除 [startRow, endRow] 行（含端点）。表格至少保留 1 行。
 * 与被删行部分重叠的合并单元格收缩并保留内容，锚点行被删时锚点下移。
 */
export function deleteRows(model: TableModel, startRow: number, endRow: number): TableModel {
  const last = model.rowCount - 1
  const start = toIndex(startRow, last)
  const end = toIndex(endRow, last)
  const removed = end - start + 1
  if (removed >= model.rowCount) return model

  const cells: (Cell | null)[][] = Array.from({ length: model.rowCount - removed }, () =>
    new Array<Cell | null>(model.colCount).fill(null),
  )
  for (const loc of listCells(model)) {
    const { cell, row } = loc
    const bottom = row + cell.rowSpan - 1
    const overlap = Math.min(bottom, end) - Math.max(row, start) + 1
    let targetRow: number
    let rowSpan = cell.rowSpan
    if (overlap <= 0) {
      targetRow = row < start ? row : row - removed
    } else {
      rowSpan -= overlap
      if (rowSpan <= 0) continue
      targetRow = row >= start ? start : row
    }
    cells[targetRow][loc.col] = rowSpan === cell.rowSpan ? cell : { ...cell, rowSpan }
  }
  return { rowCount: model.rowCount - removed, colCount: model.colCount, cells }
}
