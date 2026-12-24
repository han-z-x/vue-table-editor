import { describe, expect, it } from 'vitest'
import { validateInvariants } from '../../src/core/model/table'
import type { TableModel } from '../../src/core/model/types'
import { canMoveCols, canMoveRows, moveCols, moveRows } from '../../src/core/ops/move'
import { fromLayout } from './helpers'

/** 操作没有产生新模型时让测试直接失败，省去逐处判空 */
function expectModel(model: TableModel | null): TableModel {
  if (!model) throw new Error('操作没有产生新模型')
  return model
}

/** 按行列顺序排好的单元格内容：['AB', 'CD'] 表示 A B / C D */
const linesOf = (model: TableModel) => {
  const chars: string[][] = Array.from({ length: model.rowCount }, () =>
    new Array(model.colCount).fill(' '),
  )
  model.cells.forEach((line, row) =>
    line.forEach((cell, col) => {
      if (!cell) return
      const text = cell.content[0]?.type === 'text' ? cell.content[0].text : '?'
      for (let r = 0; r < cell.rowSpan; r++) {
        for (let c = 0; c < cell.colSpan; c++) {
          // 被合并覆盖的位置写小写字母，方便看出合并区域
          chars[row + r][col + c] = r === 0 && c === 0 ? text : text.toLowerCase()
        }
      }
    }),
  )
  return chars.map((line) => line.join(''))
}

describe('moveRows', () => {
  const plain = fromLayout(['ABC', 'DEF', 'GHI'])

  it('把一行下移或上移一位', () => {
    expect(linesOf(expectModel(moveRows(plain, 1, 1, 1)))).toEqual(['ABC', 'GHI', 'DEF'])
    expect(linesOf(expectModel(moveRows(plain, 2, 2, -1)))).toEqual(['ABC', 'GHI', 'DEF'])
  })

  it('多行作为整体移动', () => {
    expect(linesOf(expectModel(moveRows(plain, 0, 1, 1)))).toEqual(['GHI', 'ABC', 'DEF'])
    const four = fromLayout(['AB', 'CD', 'EF', 'GH'])
    expect(linesOf(expectModel(moveRows(four, 1, 2, -1)))).toEqual(['CD', 'EF', 'AB', 'GH'])
  })

  it('已在表格边缘时不能移动', () => {
    expect(canMoveRows(plain, 0, 0, -1)).toBe(false)
    expect(canMoveRows(plain, 2, 2, 1)).toBe(false)
    expect(canMoveRows(plain, 0, 2, 1)).toBe(false)
    expect(moveRows(plain, 0, 0, -1)).toBeNull()
    expect(moveRows(plain, 2, 2, 1)).toBeNull()
  })

  it('合并单元格完整落在选中的行里时可以整体移动', () => {
    // A 占 2×2，B 占右侧的 2×1，都在前两行里
    const merged = fromLayout(['AAB', 'AAB', 'CCC'])
    expect(canMoveRows(merged, 0, 1, 1)).toBe(true)
    const next = expectModel(moveRows(merged, 0, 1, 1))
    expect(linesOf(next)).toEqual(['Ccc', 'AaB', 'aab'])
    expect(validateInvariants(next)).toEqual([])
  })

  it('合并单元格伸出到选中的行之外时不能移动', () => {
    // A 占前两行；选中第 2 行时 A 从上面伸进来
    const model = fromLayout(['AAB', 'AAB', 'CDE', 'FGH'])
    expect(canMoveRows(model, 1, 1, 1)).toBe(false)
    expect(moveRows(model, 1, 1, 1)).toBeNull()
    // 选中后两行时 A 从上面伸进来
    expect(canMoveRows(model, 2, 3, -1)).toBe(false)
    expect(canMoveRows(model, 2, 3, 1)).toBe(false) // 已在底边
  })

  it('要与它交换位置的那一行里有跨行合并单元格时不能移动', () => {
    // G 占第 3、4 行的左侧两列
    const model = fromLayout(['ABC', 'DEF', 'GGH', 'GGI'])
    // 第 1 行与第 0 行交换：不受影响
    expect(canMoveRows(model, 1, 1, -1)).toBe(true)
    // 第 1 行与第 2 行交换：第 2 行被 G 占据
    expect(canMoveRows(model, 1, 1, 1)).toBe(false)
    // G 覆盖的两行无论如何都不能单独移动
    expect(canMoveRows(model, 2, 2, -1)).toBe(false)
    expect(canMoveRows(model, 2, 2, 1)).toBe(false)
    expect(canMoveRows(model, 3, 3, -1)).toBe(false)
  })

  it('不改动原模型', () => {
    const before = linesOf(plain)
    moveRows(plain, 0, 0, 1)
    expect(linesOf(plain)).toEqual(before)
  })
})

describe('moveCols', () => {
  const plain = fromLayout(['ABC', 'DEF'])

  it('把一列右移或左移一位', () => {
    expect(linesOf(expectModel(moveCols(plain, 0, 0, 1)))).toEqual(['BAC', 'EDF'])
    expect(linesOf(expectModel(moveCols(plain, 2, 2, -1)))).toEqual(['ACB', 'DFE'])
  })

  it('多列作为整体移动', () => {
    expect(linesOf(expectModel(moveCols(plain, 0, 1, 1)))).toEqual(['CAB', 'FDE'])
    const wide = fromLayout(['ABCD'])
    expect(linesOf(expectModel(moveCols(wide, 1, 2, -1)))).toEqual(['BCAD'])
  })

  it('已在表格边缘时不能移动', () => {
    expect(canMoveCols(plain, 0, 0, -1)).toBe(false)
    expect(canMoveCols(plain, 1, 2, 1)).toBe(false)
    expect(moveCols(plain, 0, 0, -1)).toBeNull()
  })

  it('合并单元格完整落在选中的列里时可以整体移动', () => {
    // A 占左侧的 2×2
    const merged = fromLayout(['AAB', 'AAC'])
    expect(canMoveCols(merged, 0, 1, 1)).toBe(true)
    const next = expectModel(moveCols(merged, 0, 1, 1))
    expect(linesOf(next)).toEqual(['BAa', 'Caa'])
    expect(validateInvariants(next)).toEqual([])
  })

  it('合并单元格伸出到选中的列之外，或占据要交换的那一列时不能移动', () => {
    // A 占左上角 2×2
    const model = fromLayout(['AAB', 'AAC', 'DEF'])
    // 只选中第 1 列：A 从左边伸进来
    expect(canMoveCols(model, 1, 1, 1)).toBe(false)
    expect(canMoveCols(model, 1, 1, -1)).toBe(false)
    // 选中第 2 列与第 1 列交换：第 1 列被 A 占据
    expect(canMoveCols(model, 2, 2, -1)).toBe(false)
    // 选中第 0、1 列整体：A 完整落在其中
    expect(canMoveCols(model, 0, 1, 1)).toBe(true)
  })
})
