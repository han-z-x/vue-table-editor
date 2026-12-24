import { describe, expect, it } from 'vitest'
import { exportHtml } from '../../src/core/export/html'
import { importHtml } from '../../src/core/import/html'
import { listCells, validateInvariants } from '../../src/core/model/table'
import type { CellRange, TableModel } from '../../src/core/model/types'
import { applyCellChanges, setAlign, setHeader } from '../../src/core/ops/format'
import { fromLayout, structureOf } from './helpers'

const box = (startRow: number, startCol: number, endRow: number, endCol: number): CellRange => ({
  startRow,
  startCol,
  endRow,
  endCol,
})

/** 操作没有产生新模型时让测试直接失败，省去逐处判空 */
function expectModel(model: TableModel | null): TableModel {
  if (!model) throw new Error('操作没有产生新模型')
  return model
}

/** 各单元格的 [内容, 对齐, 是否表头, scope] */
const attrsOf = (model: TableModel) =>
  listCells(model).map((loc) => [
    loc.cell.content[0]?.type === 'text' ? loc.cell.content[0].text : '',
    loc.cell.align ?? null,
    loc.cell.header,
    loc.cell.scope ?? null,
  ])

describe('setAlign', () => {
  // A 占左上角 2×2
  const model = fromLayout(['AAB', 'AAC', 'DEF'])

  it('设置与选区相交的所有单元格的对齐', () => {
    // 选区是前两列：第三列的 B、C 不受影响
    const next = expectModel(setAlign(model, box(0, 0, 2, 1), 'center'))
    expect(attrsOf(next)).toEqual([
      ['A', 'center', false, null],
      ['B', null, false, null],
      ['C', null, false, null],
      ['D', 'center', false, null],
      ['E', 'center', false, null],
      ['F', null, false, null],
    ])
    expect(validateInvariants(next)).toEqual([])
  })

  it('合并单元格只要与选区相交就会被设置，即使只选到它的一部分', () => {
    const next = expectModel(setAlign(model, box(1, 1, 1, 1), 'right'))
    // (1, 1) 被 A 覆盖：设置的是 A
    expect(next.cells[0][0]?.align).toBe('right')
    expect(next.cells[2][0]?.align).toBeUndefined()
  })

  it('清除对齐时删掉 align 属性', () => {
    const aligned = expectModel(setAlign(model, box(0, 0, 0, 0), 'left'))
    const cleared = expectModel(setAlign(aligned, box(0, 0, 0, 0), null))
    expect(cleared.cells[0][0]).not.toHaveProperty('align')
    expect(cleared.cells[0][0]?.id).toBe(model.cells[0][0]?.id)
  })

  it('没有变化时返回 null，模型对象不被替换', () => {
    const aligned = expectModel(setAlign(model, box(0, 0, 0, 0), 'left'))
    expect(setAlign(aligned, box(0, 0, 0, 0), 'left')).toBeNull()
    // 已有的单元格都没有对齐，清除也没有变化
    expect(setAlign(model, box(0, 0, 2, 2), null)).toBeNull()
  })

  it('对齐只留在模型里，不写入输出', () => {
    const next = expectModel(setAlign(model, box(0, 0, 2, 1), 'center'))
    const html = exportHtml(next, { indent: false })
    expect(html).not.toContain('style=')
    // 输出再次载入后得到的是没有对齐的模型，其余结构与原模型一致
    expect(structureOf(importHtml(html).model)).toEqual(structureOf(model))
  })
})

describe('setHeader', () => {
  it('把选区内的单元格设为表头，输出为 th', () => {
    const next = expectModel(setHeader(fromLayout(['AB', 'CD']), box(0, 0, 0, 1), true))
    expect(attrsOf(next)).toEqual([
      ['A', null, true, null],
      ['B', null, true, null],
      ['C', null, false, null],
      ['D', null, false, null],
    ])
    const html = exportHtml(next, { indent: false })
    expect(html).toContain('<th>A</th>')
    expect(html).toContain('<td>C</td>')
  })

  it('取消表头时一并去掉 scope', () => {
    const source = '<table><tr><th scope="col">H</th><td>a</td></tr></table>'
    const model = importHtml(source).model
    expect(model.cells[0][0]).toMatchObject({ header: true, scope: 'col' })

    const plain = expectModel(setHeader(model, box(0, 0, 0, 0), false))
    expect(plain.cells[0][0]?.header).toBe(false)
    expect(plain.cells[0][0]).not.toHaveProperty('scope')
    expect(exportHtml(plain, { indent: false })).toContain('<td>H</td>')
  })

  it('状态已经一致时返回 null', () => {
    const model = fromLayout(['AB'])
    expect(setHeader(model, box(0, 0, 0, 1), false)).toBeNull()
    const headers = expectModel(setHeader(model, box(0, 0, 0, 1), true))
    expect(setHeader(headers, box(0, 0, 0, 1), true)).toBeNull()
  })
})

describe('applyCellChanges', () => {
  it('只替换被改动的单元格，没有改动的行保持原数组', () => {
    const model = fromLayout(['AB', 'CD'])
    const cell = model.cells[0][1]
    if (!cell) throw new Error('没有找到单元格')
    const next = expectModel(
      applyCellChanges(model, new Map([[cell.id, { ...cell, align: 'right' }]])),
    )
    expect(next.cells[0]).not.toBe(model.cells[0])
    expect(next.cells[1]).toBe(model.cells[1])
    expect(next.cells[0][0]).toBe(model.cells[0][0])
    expect(next.cells[0][1]?.align).toBe('right')
  })

  it('没有改动时返回 null', () => {
    const model = fromLayout(['AB'])
    expect(applyCellChanges(model, new Map())).toBeNull()
  })
})
