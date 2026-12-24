import { cellsInRange } from '../model/table'
import type { TableModel } from '../model/types'

export type MoveOffset = -1 | 1

/**
 * 选中的行能否整体移动一位。有两类合并单元格会挡住移动：
 * - 伸出到选中范围之外的：移动后它的覆盖范围与锚点对不上；
 * - 与要交换位置的那一行相交的：那一行换了位置，合并区域却留在原地。
 * 完整落在选中范围之内的合并单元格随整块一起移动，不受影响。
 */
function blocksRowMove(
  model: TableModel,
  startRow: number,
  endRow: number,
  offset: MoveOffset,
): boolean {
  const cols = { startCol: 0, endCol: model.colCount - 1 }
  const crossesBoundary = cellsInRange(model, { startRow, endRow, ...cols }).some(
    (loc) =>
      loc.cell.rowSpan > 1 && (loc.row < startRow || loc.row + loc.cell.rowSpan - 1 > endRow),
  )
  if (crossesBoundary) return true
  const beside = offset < 0 ? startRow - 1 : endRow + 1
  return cellsInRange(model, { startRow: beside, endRow: beside, ...cols }).some(
    (loc) => loc.cell.rowSpan > 1,
  )
}

/** 列的版本，规则与行相同 */
function blocksColMove(
  model: TableModel,
  startCol: number,
  endCol: number,
  offset: MoveOffset,
): boolean {
  const rows = { startRow: 0, endRow: model.rowCount - 1 }
  const crossesBoundary = cellsInRange(model, { startCol, endCol, ...rows }).some(
    (loc) =>
      loc.cell.colSpan > 1 && (loc.col < startCol || loc.col + loc.cell.colSpan - 1 > endCol),
  )
  if (crossesBoundary) return true
  const beside = offset < 0 ? startCol - 1 : endCol + 1
  return cellsInRange(model, { startCol: beside, endCol: beside, ...rows }).some(
    (loc) => loc.cell.colSpan > 1,
  )
}

/** 把 [start, end] 这一段整体移动 offset（-1 或 1）位 */
function moveSlice<T>(items: T[], start: number, end: number, offset: MoveOffset): T[] {
  const result = items.slice()
  const block = result.splice(start, end - start + 1)
  result.splice(start + offset, 0, ...block)
  return result
}

/** 选中的行能否整体上移（offset 为 -1）或下移（为 1）；已在表格边缘时不能 */
export function canMoveRows(
  model: TableModel,
  startRow: number,
  endRow: number,
  offset: MoveOffset,
): boolean {
  if (offset < 0 ? startRow < 1 : endRow >= model.rowCount - 1) return false
  return !blocksRowMove(model, startRow, endRow, offset)
}

/** 选中的列能否整体左移（offset 为 -1）或右移（为 1）；已在表格边缘时不能 */
export function canMoveCols(
  model: TableModel,
  startCol: number,
  endCol: number,
  offset: MoveOffset,
): boolean {
  if (offset < 0 ? startCol < 1 : endCol >= model.colCount - 1) return false
  return !blocksColMove(model, startCol, endCol, offset)
}

/** 移动 [startRow, endRow] 行。不能移动时返回 null */
export function moveRows(
  model: TableModel,
  startRow: number,
  endRow: number,
  offset: MoveOffset,
): TableModel | null {
  if (!canMoveRows(model, startRow, endRow, offset)) return null
  return { ...model, cells: moveSlice(model.cells, startRow, endRow, offset) }
}

/** 移动 [startCol, endCol] 列。不能移动时返回 null */
export function moveCols(
  model: TableModel,
  startCol: number,
  endCol: number,
  offset: MoveOffset,
): TableModel | null {
  if (!canMoveCols(model, startCol, endCol, offset)) return null
  return { ...model, cells: model.cells.map((line) => moveSlice(line, startCol, endCol, offset)) }
}
