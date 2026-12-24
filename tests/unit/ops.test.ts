import { describe, expect, it } from 'vitest'
import { createTable, getCoverage, validateInvariants } from '../../src/core/model/table'
import type { TableModel } from '../../src/core/model/types'
import { clearContents, setCellContent } from '../../src/core/ops/content'
import { deleteCols, insertCols } from '../../src/core/ops/cols'
import { deleteRows, insertRows } from '../../src/core/ops/rows'
import { fromLayout } from './helpers'

/** 把模型画回字符画：空格表示空单元格，便于断言布局 */
function toLayout(model: TableModel): string[] {
  return getCoverage(model).map((line) =>
    line
      .map((loc) => {
        const first = loc?.cell.content[0]
        if (!first) return ' '
        return first.type === 'text' ? first.text : '*'
      })
      .join(''),
  )
}

/*   A A B
     A A B
     C D D   */
const layout = ['AAB', 'AAB', 'CDD']

function expectValid(model: TableModel): void {
  expect(validateInvariants(model)).toEqual([])
}

describe('insertRows', () => {
  it('在指定位置插入空行，原有单元格保留原对象', () => {
    const model = fromLayout(layout)
    const next = insertRows(model, 2, 1)
    expect(toLayout(next)).toEqual(['AAB', 'AAB', '   ', 'CDD'])
    expect(next.cells[3][0]).toBe(model.cells[2][0])
    expectValid(next)
  })

  it('跨越插入位置的合并单元格扩大，其覆盖的新行里不产生新单元格', () => {
    const next = insertRows(fromLayout(layout), 1, 2)
    expect(toLayout(next)).toEqual(['AAB', 'AAB', 'AAB', 'AAB', 'CDD'])
    expect(next.cells[0][0]?.rowSpan).toBe(4)
    expect(next.cells[0][2]?.rowSpan).toBe(4)
    expectValid(next)
  })

  /*   A B
       C B   */
  it('新行只有一部分被合并单元格覆盖时，其余位置生成新单元格', () => {
    const next = insertRows(fromLayout(['AB', 'CB']), 1, 1)
    expect(toLayout(next)).toEqual(['AB', ' B', 'CB'])
    expect(next.cells[0][1]?.rowSpan).toBe(3)
    expectValid(next)
  })

  it('插入位置在合并单元格的上沿之外时不扩大', () => {
    expect(toLayout(insertRows(fromLayout(layout), 0, 1))).toEqual(['   ', 'AAB', 'AAB', 'CDD'])
  })

  it('插入位置在合并单元格的下沿之外时不扩大', () => {
    const next = insertRows(fromLayout(layout), 3, 1)
    expect(toLayout(next)).toEqual(['AAB', 'AAB', 'CDD', '   '])
    expect(next.cells[0][0]?.rowSpan).toBe(2)
  })

  it('不修改原模型', () => {
    const model = fromLayout(layout)
    const snapshot = JSON.stringify(model)
    insertRows(model, 1, 3)
    expect(JSON.stringify(model)).toBe(snapshot)
  })
})

describe('deleteRows', () => {
  it('删除指定的行', () => {
    const next = deleteRows(fromLayout(layout), 0, 1)
    expect(next.rowCount).toBe(1)
    expect(toLayout(next)).toEqual(['CDD'])
    expectValid(next)
  })

  it('与被删行部分重叠的合并单元格收缩并保留内容', () => {
    const next = deleteRows(fromLayout(layout), 0, 0)
    expect(toLayout(next)).toEqual(['AAB', 'CDD'])
    expect(next.cells[0][0]?.rowSpan).toBe(1)
    expect(next.cells[0][2]?.rowSpan).toBe(1)
    expectValid(next)
  })

  /*   A B
       A B
       A C   */
  it('锚点行被删时，合并单元格的锚点移到剩余区域的首行', () => {
    const next = deleteRows(fromLayout(['AB', 'AB', 'AC']), 0, 0)
    expect(toLayout(next)).toEqual(['AB', 'AC'])
    expect(next.cells[0][0]?.rowSpan).toBe(2)
    expect(next.cells[0][1]?.rowSpan).toBe(1)
    expectValid(next)
  })

  it('完全位于被删行内的合并单元格一并删除', () => {
    const next = deleteRows(fromLayout(layout), 0, 1)
    expect(toLayout(next)).toEqual(['CDD'])
    expect(next.cells.flat().filter(Boolean).length).toBe(2)
  })

  it('至少保留 1 行', () => {
    const model = fromLayout(layout)
    expect(deleteRows(model, 0, 2)).toBe(model)
    expect(deleteRows(model, 0, 99)).toBe(model)
  })
})

describe('insertCols', () => {
  it('在最左侧插入空列', () => {
    const next = insertCols(fromLayout(layout), 0, 1)
    expect(toLayout(next)).toEqual([' AAB', ' AAB', ' CDD'])
    expectValid(next)
  })

  it('跨越插入位置的合并单元格扩大，其覆盖的新列里不产生新单元格', () => {
    const next = insertCols(fromLayout(layout), 2, 1)
    expect(toLayout(next)).toEqual(['AA B', 'AA B', 'CDDD'])
    expect(next.cells[2][1]?.colSpan).toBe(3)
    expect(next.cells.flat().filter(Boolean).length).toBe(6)
    expectValid(next)
  })

  /*   A A B
       C D B   */
  it('新列只有一部分被合并单元格覆盖时，其余位置生成新单元格', () => {
    const next = insertCols(fromLayout(['AAB', 'CDB']), 1, 1)
    expect(toLayout(next)).toEqual(['AAAB', 'C DB'])
    expect(next.cells[0][0]?.colSpan).toBe(3)
    expectValid(next)
  })

  it('插入位置在合并单元格的右沿之外时不移动其跨度', () => {
    const next = insertCols(fromLayout(layout), 3, 1)
    expect(toLayout(next)).toEqual(['AAB ', 'AAB ', 'CDD '])
    expect(next.cells[2][1]?.colSpan).toBe(2)
  })
})

describe('deleteCols', () => {
  it('删除指定的列，部分重叠的合并单元格收缩', () => {
    const next = deleteCols(fromLayout(layout), 2, 2)
    expect(toLayout(next)).toEqual(['AA', 'AA', 'CD'])
    expect(next.cells[2][1]?.colSpan).toBe(1)
    expectValid(next)
  })

  it('完全位于被删列内的合并单元格一并删除', () => {
    const next = deleteCols(fromLayout(layout), 1, 2)
    expect(toLayout(next)).toEqual(['A', 'A', 'C'])
    expect(next.cells[0][0]?.colSpan).toBe(1)
    expectValid(next)
  })

  it('锚点列被删时，合并单元格的锚点移到剩余部分的首列', () => {
    const next = deleteCols(fromLayout(layout), 1, 1)
    expect(toLayout(next)).toEqual(['AB', 'AB', 'CD'])
    expect(next.cells[0][0]?.colSpan).toBe(1)
    expect(next.cells[2][1]?.colSpan).toBe(1)
    expectValid(next)
  })

  it('至少保留 1 列', () => {
    const model = fromLayout(layout)
    expect(deleteCols(model, 0, 2)).toBe(model)
  })
})

describe('setCellContent / clearContents', () => {
  it('setCellContent 只改变目标单元格所在的行', () => {
    const model = fromLayout(layout)
    const next = setCellContent(model, model.cells[0][2]!.id, [{ type: 'text', text: 'new' }])
    expect(toLayout(next)).toEqual(['AAnew', 'AAnew', 'CDD'])
    expect(next.cells[0]).not.toBe(model.cells[0])
    expect(next.cells[1]).toBe(model.cells[1])
    expect(next.cells[2]).toBe(model.cells[2])
    expect(model.cells[0][2]?.content[0]).toEqual({ type: 'text', text: 'B' })
    expectValid(next)
  })

  it('内容没有变化时返回原模型', () => {
    const model = fromLayout(layout)
    expect(setCellContent(model, model.cells[0][2]!.id, [{ type: 'text', text: 'B' }])).toBe(model)
    expect(setCellContent(model, 'not-exist', [])).toBe(model)
  })

  it('clearContents 清空与范围相交的所有单元格', () => {
    const next = clearContents(fromLayout(layout), {
      startRow: 1,
      startCol: 1,
      endRow: 2,
      endCol: 1,
    })
    expect(toLayout(next)).toEqual(['  B', '  B', 'C  '])
    expectValid(next)
  })

  it('没有可清空的内容时返回原模型', () => {
    const model = createTable(2, 2)
    expect(clearContents(model, { startRow: 0, startCol: 0, endRow: 1, endCol: 1 })).toBe(model)
  })
})
