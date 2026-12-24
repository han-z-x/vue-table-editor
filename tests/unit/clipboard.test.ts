import { describe, expect, it } from 'vitest'
import { parseSource } from '../../src/core/model/content'
import { validateInvariants } from '../../src/core/model/table'
import type { CellRange, InlineNode, TableModel } from '../../src/core/model/types'
import {
  CELLS_MIME,
  gridFromHtml,
  gridFromRange,
  gridFromText,
  gridToText,
  parseGrid,
  parseTsv,
  pasteGrid,
  serializeGrid,
  type CellGrid,
} from '../../src/core/ops/clipboard'
import { fromLayout } from './helpers'

/** 操作没有产生新模型时让测试直接失败，省去逐处判空 */
function expectModel(model: TableModel | null): TableModel {
  if (!model) throw new Error('操作没有产生新模型')
  return model
}

const box = (startRow: number, startCol: number, endRow: number, endCol: number): CellRange => ({
  startRow,
  startCol,
  endRow,
  endCol,
})

const text = (value: string): InlineNode[] => [{ type: 'text', text: value }]
const formula = (latex: string): InlineNode[] => [{ type: 'formula', latex }]
const block = (latex: string): InlineNode[] => [{ type: 'formula', latex, display: true }]

/** 用 $…$ 规则解析出的内容，与粘贴文本时得到的一致 */
const parsed = (value: string) => parseSource(value)

/** 按行列顺序排好的单元格内容 */
const linesOf = (model: TableModel) =>
  model.cells.map((line) =>
    line.map((cell) => (cell?.content[0]?.type === 'text' ? cell.content[0].text : '·')).join(''),
  )

describe('parseTsv', () => {
  it('换行分行，制表符分格', () => {
    expect(parseTsv('a\tb\nc\td')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ])
    // 换行符前多余的空白单元格也保留
    expect(parseTsv('a\t\tb\n\n')).toEqual([['a', '', 'b'], ['']])
  })

  it('忽略回车，末尾的换行不会多出一行', () => {
    expect(parseTsv('a\tb\r\nc\r\n')).toEqual([['a', 'b'], ['c']])
    expect(parseTsv('')).toEqual([])
  })

  it('双引号包起来的字段可以包含制表符和换行，字段里的双引号写成两个', () => {
    expect(parseTsv('a\t"b\tc"\n"d""e"\tf')).toEqual([
      ['a', 'b\tc'],
      ['d"e', 'f'],
    ])
    expect(parseTsv('"x\ny"\tz')).toEqual([['x\ny', 'z']])
  })
})

describe('gridFromRange', () => {
  // A 占左上角 2×2，B、C 在第三列
  const model = fromLayout(['AAB', 'AAC'])

  it('合并单元格的内容放在锚点位置，被覆盖的位置为 null', () => {
    expect(gridFromRange(model, box(0, 0, 1, 2))).toEqual([
      [text('A'), null, text('B')],
      [null, null, text('C')],
    ])
  })

  it('起点在终点之后时按正常化的矩形范围读取', () => {
    expect(gridFromRange(model, box(1, 2, 0, 2))).toEqual([[text('B')], [text('C')]])
  })
})

describe('pasteGrid', () => {
  const plain = fromLayout(['ABC', 'DEF'])

  it('以指定位置为左上角写入内容', () => {
    const next = expectModel(pasteGrid(plain, { row: 0, col: 1 }, [[text('x')], [text('y')]]))
    expect(linesOf(next)).toEqual(['AxC', 'DyF'])
    expect(validateInvariants(next)).toEqual([])
  })

  it('超出表格边界的部分丢弃', () => {
    const next = expectModel(
      pasteGrid(plain, { row: 1, col: 1 }, [
        [text('1'), text('2')],
        [text('3'), text('4')],
      ]),
    )
    expect(linesOf(next)).toEqual(['ABC', 'D12'])
  })

  it('被合并单元格覆盖的位置跳过', () => {
    const merged = fromLayout(['AAB', 'AAC'])
    // (1, 0)、(1, 1) 都被 A 覆盖，没有任何位置可写
    expect(pasteGrid(merged, { row: 1, col: 0 }, [[text('p'), text('q')]])).toBeNull()
  })

  it('null 表示清空对应位置', () => {
    const next = expectModel(pasteGrid(plain, { row: 0, col: 0 }, [[null]]))
    expect(next.cells[0][0]?.content).toEqual([])
    expect(next.cells[0][1]?.content).toEqual(text('B'))
  })

  it('内容没有变化时返回 null', () => {
    expect(pasteGrid(plain, { row: 0, col: 0 }, [[text('A')]])).toBeNull()
  })
})

describe('gridFromText / gridToText', () => {
  it('文本按 $…$ 规则识别公式', () => {
    expect(gridFromText('a\t$x^2$\n$$E$$\tb')).toEqual([
      [parsed('a'), parsed('$x^2$')],
      [parsed('$$E$$'), parsed('b')],
    ])
    expect(gridFromText('a\tb\n')[0][1]).toEqual(text('b'))
    // 不成对的 $ 只是普通文字
    expect(gridFromText('价格 $5')).toEqual([[text('价格 $5')]])
  })

  it('公式输出为 $latex$，块级公式输出为 $$latex$$', () => {
    const grid: CellGrid = [
      [text('a'), formula('x^2')],
      [block('E'), text('b')],
    ]
    expect(gridToText(grid)).toBe('a\t$x^2$\n$$E$$\tb')
  })

  it('含制表符、换行、双引号的单元格加引号', () => {
    expect(gridToText([[text('a\tb'), text('c\nd'), text('e"f')]])).toBe('"a\tb"\t"c\nd"\t"e""f"')
    expect(gridToText([[null, formula('x')]])).toBe('\t$x$')
  })

  it('文本与网格可以互相转换', () => {
    const original = '名称\t$x^2$\t说明\n"a\tb"\tc\td'
    expect(gridToText(gridFromText(original))).toBe(original)
  })
})

describe('gridFromHtml', () => {
  it('按 HTML 载入规则取第一个表格的内容，被合并覆盖的位置为 null', () => {
    const grid = gridFromHtml(
      '<table><tr><td>a</td><td><span data-latex="x">$x$</span></td></tr><tr><td rowspan="2">m</td><td>b</td></tr><tr><td>c</td></tr></table>',
    )
    expect(grid).toEqual([
      [text('a'), formula('x')],
      [text('m'), text('b')],
      [null, text('c')],
    ])
  })

  it('HTML 里的 $…$ 只是普通文字', () => {
    expect(gridFromHtml('<table><tr><td>$x^2$</td></tr></table>')).toEqual([[text('$x^2$')]])
  })

  it('没有表格或无法解析时返回 null', () => {
    expect(gridFromHtml('<p>没有表格</p>')).toBeNull()
    expect(gridFromHtml('')).toBeNull()
  })
})

describe('serializeGrid / parseGrid', () => {
  it('内部格式可以原样还原', () => {
    const grid: CellGrid = [
      [text('a'), formula('x^2')],
      [null, block('E')],
    ]
    expect(parseGrid(serializeGrid(grid))).toEqual(grid)
    expect(CELLS_MIME).toBe('application/x-te-cells')
  })

  it('格式不对时返回 null', () => {
    expect(parseGrid('不是 JSON')).toBeNull()
    expect(parseGrid('{"version":2,"grid":[]}')).toBeNull()
    expect(parseGrid('{"version":1,"grid":"x"}')).toBeNull()
    // grid 里混进了不是数组的行
    expect(parseGrid('{"version":1,"grid":["x"]}')).toBeNull()
  })

  it('单元格的内容不是可识别的节点时，按空内容处理', () => {
    // 不是数组的位置值一律当作 null（粘贴时清空）；空数组是合法的空内容
    expect(parseGrid('{"version":1,"grid":[[5, {}, []]]}')).toEqual([[null, null, []]])
    const json = JSON.stringify({
      version: 1,
      grid: [
        [
          [
            { type: 'iframe', src: 'x' },
            { type: 'text', text: 'ok', extra: 1 },
          ],
        ],
      ],
    })
    expect(parseGrid(json)).toEqual([[text('ok')]])
  })
})
