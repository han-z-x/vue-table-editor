import { describe, expect, it } from 'vitest'
import { validateInvariants } from '../../src/core/model/table'
import type { Cell, CellRange, TableModel } from '../../src/core/model/types'
import { checkMerge, mergeCells } from '../../src/core/ops/merge'
import { mergedCellsInRange, splitCells } from '../../src/core/ops/split'
import { fromLayout, structureOf } from './helpers'

const box = (startRow: number, startCol: number, endRow: number, endCol: number): CellRange => ({
  startRow,
  startCol,
  endRow,
  endCol,
})

/** 给某个锚点单元格打补丁，其余行保持原数组 */
function patchCell(
  model: TableModel,
  row: number,
  col: number,
  patch: Partial<Omit<Cell, 'id'>>,
): TableModel {
  const cells = model.cells.map((line, r) =>
    r === row ? line.map((cell, c) => (c === col && cell ? { ...cell, ...patch } : cell)) : line,
  )
  return { ...model, cells }
}

/** 操作没有产生新模型时让测试直接失败，省去逐处判空 */
function expectModel(model: TableModel | null): TableModel {
  if (!model) throw new Error('操作没有产生新模型')
  return model
}

/** 各单元格的位置与跨度：[row, col, rowSpan, colSpan] */
function layoutOf(model: TableModel): number[][] {
  const { anchors } = structureOf(model) as { anchors: unknown[][] }
  return anchors.map((anchor) => anchor.slice(0, 4) as number[])
}

describe('checkMerge', () => {
  it('选区内不足两个单元格时不能合并', () => {
    expect(checkMerge(fromLayout(['ABC']), box(0, 0, 0, 0))).toBe('fewer-than-two')
    // 选区正好是一个合并单元格
    expect(checkMerge(fromLayout(['AAB']), box(0, 0, 0, 1))).toBe('fewer-than-two')
  })

  it('选区没有完整包含合并单元格时不能合并', () => {
    // A 占左上角 2×2，B、C 在第三列
    const model = fromLayout(['AAB', 'AAC'])
    expect(checkMerge(model, box(0, 1, 0, 2))).toBe('not-contained')
    expect(checkMerge(model, box(1, 1, 1, 2))).toBe('not-contained')
    // 选区只碰到 A 的一部分，没有别的单元格：属于“不足两个”
    expect(checkMerge(model, box(1, 0, 1, 1))).toBe('fewer-than-two')
  })

  it('选区内的单元格都完整落在选区内时可以合并', () => {
    const model = fromLayout(['AAB', 'AAC'])
    expect(checkMerge(model, box(0, 0, 1, 2))).toBeNull()
    expect(checkMerge(model, box(0, 2, 1, 2))).toBeNull()
    // 只有一个单元格
    expect(checkMerge(model, box(0, 0, 1, 1))).toBe('fewer-than-two')
  })

  it('起止坐标写反时也能正确判断', () => {
    const model = fromLayout(['AB', 'CD'])
    expect(checkMerge(model, box(1, 1, 0, 0))).toBeNull()
  })
})

describe('mergeCells', () => {
  it('合并成一个跨整个选区的单元格', () => {
    const next = mergeCells(fromLayout(['AB', 'CD']), box(0, 0, 1, 1))
    if (!next) throw new Error('应当可以合并')
    expect(structureOf(next)).toEqual({
      rowCount: 2,
      colCount: 2,
      anchors: [[0, 0, 2, 2, false, null, null, [{ type: 'text', text: 'A\nB\nC\nD' }]]],
    })
    expect(validateInvariants(next)).toEqual([])
  })

  it('只跨一行或只跨一列', () => {
    const model = fromLayout(['AB', 'CD'])
    const row = expectModel(mergeCells(model, box(0, 0, 0, 1)))
    const col = expectModel(mergeCells(model, box(0, 1, 1, 1)))
    expect(layoutOf(row)).toEqual([
      [0, 0, 1, 2],
      [1, 0, 1, 1],
      [1, 1, 1, 1],
    ])
    // 纵向合并的结果排在原来的 A 之后
    expect(layoutOf(col)).toEqual([
      [0, 0, 1, 1],
      [0, 1, 2, 1],
      [1, 0, 1, 1],
    ])
    // 没有参与合并的行保持原数组
    expect(row.cells[1]).toBe(model.cells[1])
    expect(col.cells[1]).not.toBe(model.cells[1])
  })

  it('内容按行优先顺序用换行拼接，空内容单元格跳过', () => {
    const base = fromLayout(['ABC'])
    const model = patchCell(patchCell(base, 0, 1, { content: [] }), 0, 2, { content: [] })
    expect(mergeCells(model, box(0, 0, 0, 2))?.cells[0][0]?.content).toEqual([
      { type: 'text', text: 'A' },
    ])
    const allEmpty = patchCell(model, 0, 0, { content: [] })
    expect(mergeCells(allEmpty, box(0, 0, 0, 2))?.cells[0][0]?.content).toEqual([])
  })

  it('公式节点原样保留在拼接后的内容里', () => {
    const base = fromLayout(['AB', 'CD'])
    const model = patchCell(base, 0, 0, {
      content: [
        { type: 'text', text: 'a' },
        { type: 'formula', latex: 'x^2' },
      ],
    })
    expect(mergeCells(model, box(0, 0, 0, 1))?.cells[0][0]?.content).toEqual([
      { type: 'text', text: 'a' },
      { type: 'formula', latex: 'x^2' },
      { type: 'text', text: '\nB' },
    ])
  })

  it('header、scope、align 取左上角单元格，并沿用它的 id', () => {
    const base = fromLayout(['AB', 'CD'])
    const model = patchCell(
      patchCell(base, 0, 0, { header: true, scope: 'col', align: 'center' }),
      0,
      1,
      { header: true, scope: 'row', align: 'right' },
    )
    const next = mergeCells(model, box(0, 0, 0, 1))
    const merged = next?.cells[0][0]
    expect(merged).toMatchObject({
      id: model.cells[0][0]?.id,
      header: true,
      scope: 'col',
      align: 'center',
      rowSpan: 1,
      colSpan: 2,
    })
  })

  it('已有的合并单元格可以和其他单元格一起合并', () => {
    const next = expectModel(mergeCells(fromLayout(['AAB', 'AAC']), box(0, 0, 1, 2)))
    expect(structureOf(next)).toEqual({
      rowCount: 2,
      colCount: 3,
      anchors: [[0, 0, 2, 3, false, null, null, [{ type: 'text', text: 'A\nB\nC' }]]],
    })
    expect(validateInvariants(next)).toEqual([])
  })

  it('不满足前置条件时返回 null', () => {
    const model = fromLayout(['AAB', 'AAC'])
    expect(mergeCells(model, box(0, 1, 0, 2))).toBeNull()
    expect(mergeCells(model, box(0, 0, 0, 0))).toBeNull()
  })

  it('不修改原模型，选区外的单元格保持原对象', () => {
    const model = fromLayout(['ABCD', 'EFGH'])
    const before = structureOf(model)
    const next = mergeCells(model, box(0, 0, 1, 1))
    expect(structureOf(model)).toEqual(before)
    expect(next?.cells[0][2]).toBe(model.cells[0][2])
    expect(next?.cells[1][3]).toBe(model.cells[1][3])
    expect(next?.cells[0][1]).toBeNull()
  })
})

describe('splitCells', () => {
  it('找出选区内需要拆分的合并单元格', () => {
    const model = fromLayout(['AAB', 'AAC'])
    expect(mergedCellsInRange(model, box(0, 0, 1, 1)).map((loc) => loc.cell.id)).toEqual([
      model.cells[0][0]?.id,
    ])
    expect(mergedCellsInRange(model, box(0, 2, 1, 2))).toEqual([])
    // 与选区部分相交的合并单元格也算在内
    expect(mergedCellsInRange(model, box(0, 1, 0, 2))).toHaveLength(1)
  })

  it('把合并单元格拆成 1×1：内容留在左上角，其余为空，属性继承', () => {
    const base = fromLayout(['AAB', 'AAC'])
    const model = patchCell(base, 0, 0, { header: true, scope: 'colgroup', align: 'right' })
    const next = splitCells(model, box(0, 0, 1, 1))
    if (!next) throw new Error('应当可以拆分')
    expect(structureOf(next)).toEqual({
      rowCount: 2,
      colCount: 3,
      anchors: [
        [0, 0, 1, 1, true, 'colgroup', 'right', [{ type: 'text', text: 'A' }]],
        [0, 1, 1, 1, true, 'colgroup', 'right', []],
        [0, 2, 1, 1, false, null, null, [{ type: 'text', text: 'B' }]],
        [1, 0, 1, 1, true, 'colgroup', 'right', []],
        [1, 1, 1, 1, true, 'colgroup', 'right', []],
        [1, 2, 1, 1, false, null, null, [{ type: 'text', text: 'C' }]],
      ],
    })
    expect(validateInvariants(next)).toEqual([])
    // 左上角沿用原单元格的 id，新单元格的 id 互不相同
    expect(next.cells[0][0]?.id).toBe(model.cells[0][0]?.id)
    const ids = [next.cells[0][1]?.id, next.cells[1][0]?.id, next.cells[1][1]?.id]
    expect(new Set(ids).size).toBe(3)
  })

  it('只跨一列的合并单元格拆开后也是 1×1', () => {
    const next = splitCells(fromLayout(['ABB']), box(0, 0, 0, 2))
    expect(next?.cells[0][1]?.colSpan).toBe(1)
    expect(next?.cells[0][2]?.content).toEqual([])
  })

  it('没有可拆分的单元格时返回 null', () => {
    const model = fromLayout(['AB', 'CD'])
    expect(splitCells(model, box(0, 0, 1, 1))).toBeNull()
    expect(splitCells(fromLayout(['AAB', 'AAC']), box(0, 2, 1, 2))).toBeNull()
  })

  it('不修改原模型，没受影响的行保持原数组', () => {
    const model = fromLayout(['AAB', 'AAC'])
    const before = structureOf(model)
    const next = splitCells(model, box(0, 0, 1, 1))
    expect(structureOf(model)).toEqual(before)
    expect(next).not.toBe(model)
    expect(next?.cells[0][2]).toBe(model.cells[0][2])
  })
})
