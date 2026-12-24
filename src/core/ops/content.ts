import { cellsInRange, contentEquals, contentIsEmpty, findCell } from '../model/table'
import type { Cell, CellRange, InlineNode, TableModel } from '../model/types'

/** 设置单元格内容；内容未变化时返回原模型 */
export function setCellContent(
  model: TableModel,
  cellId: string,
  content: InlineNode[],
): TableModel {
  const loc = findCell(model, cellId)
  if (!loc || contentEquals(loc.cell.content, content)) return model
  const cells = model.cells.slice()
  cells[loc.row] = model.cells[loc.row].slice()
  cells[loc.row][loc.col] = { ...loc.cell, content }
  return { ...model, cells }
}

/** 清空与 range 相交的所有单元格的内容；没有可清空的内容时返回原模型 */
export function clearContents(model: TableModel, range: CellRange): TableModel {
  const targets = cellsInRange(model, range).filter((loc) => !contentIsEmpty(loc.cell.content))
  if (!targets.length) return model
  const ids = new Set(targets.map((loc) => loc.cell.id))
  const clear = (cell: Cell | null): Cell | null =>
    cell && ids.has(cell.id) ? { ...cell, content: [] } : cell
  const cells = model.cells.map((line) =>
    line.some((cell) => cell && ids.has(cell.id)) ? line.map(clear) : line,
  )
  return { ...model, cells }
}
