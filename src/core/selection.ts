import { boundsOf, cellAt, getCoverage, listCells } from './model/table'
import type { CellRange, LocatedCell, Pos, TableModel } from './model/types'

export type SelectionMode = 'cells' | 'rows' | 'cols' | 'all'
export type Direction = 'up' | 'down' | 'left' | 'right'
export type Edge = 'rowStart' | 'rowEnd' | 'tableStart' | 'tableEnd'

export interface SelectionState {
  /** 活动单元格的锚点坐标 */
  anchor: Pos
  /** 焦点单元格的锚点坐标 */
  focus: Pos
  mode: SelectionMode
}

const pos = (loc: LocatedCell): Pos => ({ row: loc.row, col: loc.col })

export function selectCell(loc: LocatedCell): SelectionState {
  return { mode: 'cells', anchor: pos(loc), focus: pos(loc) }
}

export function selectRows(
  model: TableModel,
  startRow: number,
  endRow: number = startRow,
): SelectionState {
  return {
    mode: 'rows',
    anchor: { row: startRow, col: 0 },
    focus: { row: endRow, col: model.colCount - 1 },
  }
}

export function selectCols(
  model: TableModel,
  startCol: number,
  endCol: number = startCol,
): SelectionState {
  return {
    mode: 'cols',
    anchor: { row: 0, col: startCol },
    focus: { row: model.rowCount - 1, col: endCol },
  }
}

export function selectAll(model: TableModel): SelectionState {
  return {
    mode: 'all',
    anchor: { row: 0, col: 0 },
    focus: { row: model.rowCount - 1, col: model.colCount - 1 },
  }
}

/** 表格首个单元格的选区 */
export function firstCell(model: TableModel): SelectionState {
  return selectCell(cellAt(model, { row: 0, col: 0 }) ?? listCells(model)[0])
}

/** 两个选区是否相同：模式与起止坐标都一致 */
export function sameSelection(a: SelectionState, b: SelectionState): boolean {
  return (
    a.mode === b.mode &&
    a.anchor.row === b.anchor.row &&
    a.anchor.col === b.anchor.col &&
    a.focus.row === b.focus.row &&
    a.focus.col === b.focus.col
  )
}

/** 保证 anchor / focus 都指向实际存在的单元格锚点 */
export function clampSelection(model: TableModel, sel: SelectionState): SelectionState {
  const fix = (target: Pos): Pos => {
    const loc = cellAt(model, target) ?? cellAt(model, { row: 0, col: 0 })
    return loc ? pos(loc) : target
  }
  return { mode: sel.mode, anchor: fix(sel.anchor), focus: fix(sel.focus) }
}

/** 选区对应的网格坐标矩形。合并单元格总是被完整包含。 */
export function getRange(model: TableModel, sel: SelectionState): CellRange {
  if (sel.mode === 'all') {
    return { startRow: 0, startCol: 0, endRow: model.rowCount - 1, endCol: model.colCount - 1 }
  }
  if (sel.mode === 'rows') {
    return {
      startRow: Math.min(sel.anchor.row, sel.focus.row),
      startCol: 0,
      endRow: Math.max(sel.anchor.row, sel.focus.row),
      endCol: model.colCount - 1,
    }
  }
  if (sel.mode === 'cols') {
    return {
      startRow: 0,
      startCol: Math.min(sel.anchor.col, sel.focus.col),
      endRow: model.rowCount - 1,
      endCol: Math.max(sel.anchor.col, sel.focus.col),
    }
  }
  const a = boundsOf(cellAt(model, sel.anchor) ?? listCells(model)[0])
  const b = boundsOf(cellAt(model, sel.focus) ?? cellAt(model, sel.anchor) ?? listCells(model)[0])
  return {
    startRow: Math.min(a.top, b.top),
    startCol: Math.min(a.left, b.left),
    endRow: Math.max(a.bottom, b.bottom),
    endCol: Math.max(a.right, b.right),
  }
}

/**
 * 与 loc 相邻的单元格。相邻候选有多个时（对面的合并方式不同），
 * 取与当前单元格重叠长度最大的一个，保证在合并单元格之间移动时手感自然。
 */
export function neighbor(model: TableModel, loc: LocatedCell, dir: Direction): LocatedCell | null {
  const b = boundsOf(loc)
  const coverage = getCoverage(model)
  const vertical = dir === 'up' || dir === 'down'
  let best: LocatedCell | null = null
  let bestOverlap = 0

  const consider = (candidate: LocatedCell | undefined): void => {
    if (!candidate) return
    const c = boundsOf(candidate)
    const overlap = vertical
      ? Math.min(c.right, b.right) - Math.max(c.left, b.left) + 1
      : Math.min(c.bottom, b.bottom) - Math.max(c.top, b.top) + 1
    if (overlap > bestOverlap) {
      best = candidate
      bestOverlap = overlap
    }
  }

  if (dir === 'up' && b.top > 0) {
    for (let col = b.left; col <= b.right; col++) consider(coverage[b.top - 1]?.[col])
  } else if (dir === 'down' && b.bottom < model.rowCount - 1) {
    for (let col = b.left; col <= b.right; col++) consider(coverage[b.bottom + 1]?.[col])
  } else if (dir === 'left' && b.left > 0) {
    for (let row = b.top; row <= b.bottom; row++) consider(coverage[row]?.[b.left - 1])
  } else if (dir === 'right' && b.right < model.colCount - 1) {
    for (let row = b.top; row <= b.bottom; row++) consider(coverage[row]?.[b.right + 1])
  }
  return best
}

/** 移动活动单元格（合并单元格视为一个整体） */
export function moveActive(model: TableModel, sel: SelectionState, dir: Direction): SelectionState {
  const current = cellAt(model, sel.anchor)
  if (!current) return sel
  const next = neighbor(model, current, dir)
  return next ? selectCell(next) : sel
}

/** 以活动单元格为起点，把选区的一端移动到相邻单元格 */
export function extendSelection(
  model: TableModel,
  sel: SelectionState,
  dir: Direction,
): SelectionState {
  const focus = cellAt(model, sel.focus)
  if (!focus) return sel
  const next = neighbor(model, focus, dir)
  if (!next) return sel
  return { mode: 'cells', anchor: sel.anchor, focus: pos(next) }
}

/** 按行优先顺序移动到上一个 / 下一个单元格，到两端时循环 */
export function tabMove(model: TableModel, sel: SelectionState, step: 1 | -1): SelectionState {
  const cells = listCells(model)
  const index = cells.findIndex((loc) => loc.row === sel.anchor.row && loc.col === sel.anchor.col)
  if (index < 0) return sel
  return selectCell(cells[(index + step + cells.length) % cells.length])
}

export function moveToEdge(model: TableModel, sel: SelectionState, edge: Edge): SelectionState {
  const current = cellAt(model, sel.anchor)
  if (!current) return sel
  let target: LocatedCell | null | undefined
  if (edge === 'rowStart') target = cellAt(model, { row: current.row, col: 0 })
  else if (edge === 'rowEnd') target = cellAt(model, { row: current.row, col: model.colCount - 1 })
  else {
    const cells = listCells(model)
    target = edge === 'tableStart' ? cells[0] : cells.at(-1)
  }
  return target ? selectCell(target) : sel
}

/** 列标：0 -> A，25 -> Z，26 -> AA */
export function colLabel(index: number): string {
  let label = ''
  for (let n = index; n >= 0; n = Math.floor(n / 26) - 1) {
    label = String.fromCharCode(65 + (n % 26)) + label
  }
  return label
}

const rowLabel = (index: number): string => String(index + 1)
const cellRef = (row: number, col: number): string => colLabel(col) + rowLabel(row)

/** 选区的引用写法：B2、B2:C4、1:4（整行）、B:C（整列） */
export function rangeLabel(range: CellRange, mode: SelectionMode): string {
  const singleRow = range.startRow === range.endRow
  const singleCol = range.startCol === range.endCol
  if (mode === 'rows') {
    return singleRow
      ? rowLabel(range.startRow)
      : `${rowLabel(range.startRow)}:${rowLabel(range.endRow)}`
  }
  if (mode === 'cols') {
    return singleCol
      ? colLabel(range.startCol)
      : `${colLabel(range.startCol)}:${colLabel(range.endCol)}`
  }
  const start = cellRef(range.startRow, range.startCol)
  return singleRow && singleCol ? start : `${start}:${cellRef(range.endRow, range.endCol)}`
}
