import { createCell } from '../../src/core/model/table'
import type { Cell, TableModel } from '../../src/core/model/types'

/**
 * 用字符画构造表格：相同字符组成的矩形区域就是一个单元格，
 * 每个字符区域第一次出现的位置（左上角）即该单元格的锚点。
 * 例如 ['AAB', 'AAB', 'CDD'] 表示：A 占左上角 2×2，B 占右上角 2×1，
 * C、D 各占第三行。
 */
export function fromLayout(lines: string[]): TableModel {
  const rowCount = lines.length
  const colCount = Math.max(...lines.map((line) => line.length))
  const cells: (Cell | null)[][] = Array.from({ length: rowCount }, () =>
    new Array<Cell | null>(colCount).fill(null),
  )
  const model: TableModel = { rowCount, colCount, cells }
  const seen = new Set<string>()

  lines.forEach((line, row) => {
    Array.from(line).forEach((ch, col) => {
      if (seen.has(ch)) return
      seen.add(ch)
      const rowSpan = lines.filter((other) => other[col] === ch).length
      const colSpan = Array.from(line).filter((other) => other === ch).length
      cells[row][col] = createCell({
        rowSpan,
        colSpan,
        content: [{ type: 'text', text: ch }],
      })
    })
  })
  return model
}

/** 去掉 id 后的结构快照，用于比较两个模型是否等价 */
export function structureOf(model: TableModel): unknown {
  const anchors: unknown[] = []
  model.cells.forEach((line, row) => {
    line.forEach((cell, col) => {
      if (!cell) return
      anchors.push([
        row,
        col,
        cell.rowSpan,
        cell.colSpan,
        cell.header,
        cell.scope ?? null,
        cell.align ?? null,
        cell.content,
      ])
    })
  })
  return { rowCount: model.rowCount, colCount: model.colCount, anchors }
}
