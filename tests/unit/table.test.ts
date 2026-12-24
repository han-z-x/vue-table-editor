import { describe, expect, it } from 'vitest'
import {
  boundsOf,
  cellAt,
  cellsInRange,
  contentEquals,
  createTable,
  listCells,
  rowAnchors,
  validateInvariants,
} from '../../src/core/model/table'
import type { LocatedCell, TableModel } from '../../src/core/model/types'
import { fromLayout } from './helpers'

/*   A A B
     A A B
     C D D   */
const layout = ['AAB', 'AAB', 'CDD']

/** 单元格的名字：内容里第一个文本节点 */
function nameOf(loc: LocatedCell | null): string {
  const first = loc?.cell.content[0]
  return first?.type === 'text' ? first.text : ''
}

const at = (model: TableModel, row: number, col: number) => nameOf(cellAt(model, { row, col }))

describe('createTable', () => {
  it('创建指定规模的全空表格', () => {
    const model = createTable(2, 3)
    expect(model.rowCount).toBe(2)
    expect(model.colCount).toBe(3)
    expect(model.cells.flat().every((cell) => cell && cell.content.length === 0)).toBe(true)
    expect(validateInvariants(model)).toEqual([])
  })

  it('至少保留 1 行 1 列', () => {
    expect(createTable(0, -5).rowCount).toBe(1)
    expect(createTable(0, -5).colCount).toBe(1)
  })

  it('单元格 id 互不相同', () => {
    const ids = createTable(4, 5)
      .cells.flat()
      .map((cell) => cell?.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('cellAt / boundsOf', () => {
  it('合并单元格内的每个坐标都返回同一个单元格', () => {
    const model = fromLayout(layout)
    const topLeft = cellAt(model, { row: 0, col: 0 })
    expect(topLeft).toBe(cellAt(model, { row: 1, col: 1 }))
    expect(topLeft && boundsOf(topLeft)).toEqual({ top: 0, left: 0, bottom: 1, right: 1 })
    expect(at(model, 0, 2)).toBe('B')
    expect(at(model, 2, 1)).toBe('D')
    expect(at(model, 2, 2)).toBe('D')
  })

  it('越界坐标返回 null', () => {
    const model = fromLayout(layout)
    expect(cellAt(model, { row: -1, col: 0 })).toBeNull()
    expect(cellAt(model, { row: 3, col: 0 })).toBeNull()
    expect(cellAt(model, { row: 0, col: 3 })).toBeNull()
  })
})

describe('listCells / rowAnchors / cellsInRange', () => {
  it('listCells 按锚点的行优先顺序排列', () => {
    expect(listCells(fromLayout(layout)).map(nameOf)).toEqual(['A', 'B', 'C', 'D'])
  })

  it('rowAnchors 只返回锚定在该行的单元格', () => {
    const model = fromLayout(layout)
    expect(rowAnchors(model, 1)).toEqual([])
    expect(rowAnchors(model, 2).map((loc) => loc.col)).toEqual([0, 1])
  })

  it('cellsInRange 返回与范围相交的单元格，去重并按锚点排序', () => {
    const model = fromLayout(layout)
    const names = (startRow: number, startCol: number, endRow: number, endCol: number) =>
      cellsInRange(model, { startRow, startCol, endRow, endCol }).map(nameOf)
    // 范围只切到 A 的右下角，A 仍然算在内
    expect(names(1, 1, 2, 1)).toEqual(['A', 'D'])
    expect(names(0, 2, 2, 2)).toEqual(['B', 'D'])
    expect(names(2, 0, 2, 2)).toEqual(['C', 'D'])
    expect(names(0, 0, 2, 2)).toEqual(['A', 'B', 'C', 'D'])
  })
})

describe('validateInvariants', () => {
  it('合法模型没有违例', () => {
    expect(validateInvariants(fromLayout(layout))).toEqual([])
  })

  it('检出空洞', () => {
    const model = createTable(2, 2)
    model.cells[1][1] = null
    expect(validateInvariants(model)).toContain('坐标 (1, 1) 未被任何单元格覆盖')
  })

  it('检出重叠', () => {
    const model = fromLayout(layout)
    model.cells[1] = model.cells[1].slice()
    model.cells[1][0] = createTable(1, 1).cells[0][0]
    expect(validateInvariants(model).some((error) => error.includes('被多个单元格覆盖'))).toBe(true)
  })

  it('检出越界的合并范围', () => {
    const model = createTable(2, 2)
    model.cells[0][0] = { ...model.cells[0][0]!, rowSpan: 5 }
    expect(validateInvariants(model).some((error) => error.includes('超出了表格'))).toBe(true)
  })
})

describe('contentEquals', () => {
  it('内容相同返回 true，不同返回 false', () => {
    const text = [{ type: 'text', text: 'a' }] as const
    expect(contentEquals([...text], [{ type: 'text', text: 'a' }])).toBe(true)
    expect(contentEquals([...text], [{ type: 'text', text: 'b' }])).toBe(false)
    expect(
      contentEquals(
        [{ type: 'formula', latex: 'x' }],
        [{ type: 'formula', latex: 'x', display: true }],
      ),
    ).toBe(false)
  })
})
