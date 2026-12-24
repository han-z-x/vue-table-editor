import { describe, expect, it } from 'vitest'
import { cellAt, listCells } from '../../src/core/model/table'
import type { LocatedCell, TableModel } from '../../src/core/model/types'
import {
  colLabel,
  extendSelection,
  getRange,
  moveActive,
  moveToEdge,
  rangeLabel,
  selectAll,
  selectCell,
  selectCols,
  selectRows,
  tabMove,
} from '../../src/core/selection'
import type { Direction, SelectionState } from '../../src/core/selection'
import { fromLayout } from './helpers'

/*   A A B
     A A B
     C D D   */
const model = fromLayout(['AAB', 'AAB', 'CDD'])

function byName(table: TableModel, name: string): LocatedCell {
  const loc = listCells(table).find((item) => {
    const first = item.cell.content[0]
    return first?.type === 'text' && first.text === name
  })
  if (!loc) throw new Error(`测试布局里没有单元格 ${name}`)
  return loc
}

function nameOf(table: TableModel, sel: SelectionState): string {
  const first = cellAt(table, sel.anchor)?.cell.content[0]
  return first?.type === 'text' ? first.text : ''
}

const at = (name: string): SelectionState => selectCell(byName(model, name))
const move = (sel: SelectionState, dir: Direction) => moveActive(model, sel, dir)

describe('colLabel', () => {
  it('按电子表格的规则生成列标', () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(colLabel)).toEqual([
      'A',
      'B',
      'Z',
      'AA',
      'AB',
      'AZ',
      'BA',
      'ZZ',
      'AAA',
    ])
  })
})

describe('moveActive', () => {
  it('合并单元格视为一个整体', () => {
    expect(nameOf(model, move(at('A'), 'right'))).toBe('B')
    expect(nameOf(model, move(at('B'), 'left'))).toBe('A')
    expect(nameOf(model, move(at('A'), 'down'))).toBe('C')
    expect(nameOf(model, move(at('C'), 'up'))).toBe('A')
    expect(nameOf(model, move(at('C'), 'right'))).toBe('D')
    expect(nameOf(model, move(at('D'), 'left'))).toBe('C')
    expect(nameOf(model, move(at('B'), 'down'))).toBe('D')
    expect(nameOf(model, move(at('D'), 'up'))).toBe('A')
  })

  it('到边缘时保持不动', () => {
    expect(move(at('A'), 'left')).toEqual(at('A'))
    expect(move(at('A'), 'up')).toEqual(at('A'))
    expect(move(at('C'), 'down')).toEqual(at('C'))
    expect(move(at('B'), 'right')).toEqual(at('B'))
  })

  it('从整行选区移动时切换为单个单元格', () => {
    const next = move(selectRows(model, 0), 'down')
    expect(next.mode).toBe('cells')
    expect(nameOf(model, next)).toBe('C')
  })
})

describe('extendSelection', () => {
  it('以活动单元格为起点扩展，合并单元格总是被完整包含', () => {
    const step1 = extendSelection(model, at('A'), 'right')
    expect(step1.focus).toEqual({ row: 0, col: 2 })
    expect(getRange(model, step1)).toEqual({ startRow: 0, startCol: 0, endRow: 1, endCol: 2 })

    const step2 = extendSelection(model, step1, 'down')
    expect(getRange(model, step2)).toEqual({ startRow: 0, startCol: 0, endRow: 2, endCol: 2 })
  })

  it('反向移动时收缩选区', () => {
    const down = extendSelection(model, at('A'), 'down')
    expect(getRange(model, down)).toEqual({ startRow: 0, startCol: 0, endRow: 2, endCol: 1 })
    expect(extendSelection(model, down, 'up')).toEqual(at('A'))

    const right = extendSelection(model, at('A'), 'right')
    expect(extendSelection(model, right, 'left')).toEqual(at('A'))
  })
})

describe('tabMove', () => {
  it('按行优先顺序移动，到两端时循环', () => {
    let sel = at('A')
    const order: string[] = []
    for (let i = 0; i < 5; i++) {
      order.push(nameOf(model, sel))
      sel = tabMove(model, sel, 1)
    }
    expect(order).toEqual(['A', 'B', 'C', 'D', 'A'])
    expect(tabMove(model, at('A'), -1)).toEqual(at('D'))
    expect(tabMove(model, at('C'), -1)).toEqual(at('B'))
  })
})

describe('moveToEdge', () => {
  it('移动到行首、行末、表格开头、表格末尾', () => {
    expect(moveToEdge(model, at('B'), 'rowStart')).toEqual(at('A'))
    expect(moveToEdge(model, at('B'), 'rowEnd')).toEqual(at('B'))
    expect(moveToEdge(model, at('D'), 'tableStart')).toEqual(at('A'))
    expect(moveToEdge(model, at('A'), 'tableEnd')).toEqual(at('D'))
  })

  /*   A B
       C B   */
  it('行末是被上方合并单元格覆盖的位置时，落到覆盖它的单元格', () => {
    const table = fromLayout(['AB', 'CB'])
    expect(nameOf(table, moveToEdge(table, selectCell(byName(table, 'C')), 'rowEnd'))).toBe('B')
  })
})

describe('getRange', () => {
  it('整行、整列、全表', () => {
    expect(getRange(model, selectRows(model, 0, 1))).toEqual({
      startRow: 0,
      startCol: 0,
      endRow: 1,
      endCol: 2,
    })
    expect(getRange(model, selectCols(model, 2))).toEqual({
      startRow: 0,
      startCol: 2,
      endRow: 2,
      endCol: 2,
    })
    expect(getRange(model, selectAll(model))).toEqual({
      startRow: 0,
      startCol: 0,
      endRow: 2,
      endCol: 2,
    })
  })
})

describe('rangeLabel', () => {
  it('单个单元格、矩形、整行、整列', () => {
    expect(rangeLabel({ startRow: 0, startCol: 0, endRow: 0, endCol: 0 }, 'cells')).toBe('A1')
    expect(rangeLabel({ startRow: 1, startCol: 1, endRow: 2, endCol: 2 }, 'cells')).toBe('B2:C3')
    expect(rangeLabel({ startRow: 0, startCol: 0, endRow: 0, endCol: 2 }, 'rows')).toBe('1')
    expect(rangeLabel({ startRow: 0, startCol: 0, endRow: 1, endCol: 2 }, 'rows')).toBe('1:2')
    expect(rangeLabel({ startRow: 0, startCol: 2, endRow: 2, endCol: 2 }, 'cols')).toBe('C')
    expect(rangeLabel({ startRow: 0, startCol: 0, endRow: 2, endCol: 1 }, 'cols')).toBe('A:B')
  })
})
