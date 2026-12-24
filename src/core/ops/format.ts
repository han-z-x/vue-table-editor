import { cellsInRange } from '../model/table'
import type { Align, Cell, CellRange, TableModel } from '../model/types'

/** 用 changes（按 id）替换单元格；只复制受影响的行。没有变化时返回 null */
export function applyCellChanges(model: TableModel, changes: Map<string, Cell>): TableModel | null {
  if (!changes.size) return null
  const cells = model.cells.map((line) =>
    line.some((cell) => cell && changes.has(cell.id))
      ? line.map((cell) => (cell && changes.get(cell.id)) || cell)
      : line,
  )
  return { ...model, cells }
}

/** 设置与 range 相交的单元格的对齐；align 为 null 表示清除。没有变化时返回 null */
export function setAlign(
  model: TableModel,
  range: CellRange,
  align: Align | null,
): TableModel | null {
  const changes = new Map<string, Cell>()
  for (const { cell } of cellsInRange(model, range)) {
    if ((cell.align ?? null) === align) continue
    const next: Cell = { ...cell }
    if (align) next.align = align
    else delete next.align
    changes.set(cell.id, next)
  }
  return applyCellChanges(model, changes)
}

/** 设置与 range 相交的单元格是否为表头。没有变化时返回 null */
export function setHeader(model: TableModel, range: CellRange, header: boolean): TableModel | null {
  const changes = new Map<string, Cell>()
  for (const { cell } of cellsInRange(model, range)) {
    if (cell.header === header) continue
    const next: Cell = { ...cell, header }
    // 取消表头后 scope 不再有意义
    if (!header) delete next.scope
    changes.set(cell.id, next)
  }
  return applyCellChanges(model, changes)
}
