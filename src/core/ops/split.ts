import { cellsInRange, createCell } from '../model/table'
import type { Cell, CellRange, LocatedCell, TableModel } from '../model/types'

/** 选区内需要拆分的单元格：跨行或跨列的合并单元格（与选区相交即可） */
export function mergedCellsInRange(model: TableModel, range: CellRange): LocatedCell[] {
  return cellsInRange(model, range).filter((loc) => loc.cell.rowSpan > 1 || loc.cell.colSpan > 1)
}

/** 拆分后每个单元格都继承的属性 */
function inherit(cell: Cell): Partial<Cell> {
  const init: Partial<Cell> = { header: cell.header }
  if (cell.scope) init.scope = cell.scope
  if (cell.align) init.align = cell.align
  return init
}

/**
 * 把 range 内的合并单元格全部拆成 1×1：原内容留在左上角，其余为空，
 * header、scope、align 继承原单元格。没有可拆分的单元格时返回 null。
 */
export function splitCells(model: TableModel, range: CellRange): TableModel | null {
  const targets = mergedCellsInRange(model, range)
  if (!targets.length) return null

  const touched = new Set<number>()
  for (const { cell, row } of targets) {
    for (let r = row; r < row + cell.rowSpan; r++) touched.add(r)
  }
  // 被拆分的单元格覆盖的位置原本是 null，直接铺开即可
  const rows = model.cells.map((line, row) => (touched.has(row) ? line.slice() : line))
  for (const { cell, row, col } of targets) {
    const rest = inherit(cell)
    for (let dr = 0; dr < cell.rowSpan; dr++) {
      for (let dc = 0; dc < cell.colSpan; dc++) {
        rows[row + dr][col + dc] =
          dr === 0 && dc === 0 ? { ...cell, rowSpan: 1, colSpan: 1 } : createCell(rest)
      }
    }
  }
  return { ...model, cells: rows }
}
