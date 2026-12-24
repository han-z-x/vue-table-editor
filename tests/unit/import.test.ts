import { describe, expect, it } from 'vitest'
import { detectFormat, importMarkdown, importSource } from '../../src/core/import'
import { ImportError, importHtml } from '../../src/core/import/html'
import type { ImportWarningCode } from '../../src/core/import/html'
import { cellAt, contentToPlainText, validateInvariants } from '../../src/core/model/table'
import type { TableModel } from '../../src/core/model/types'

function load(html: string): TableModel {
  const { model } = importHtml(html)
  expect(validateInvariants(model)).toEqual([])
  return model
}

function cell(model: TableModel, row: number, col: number) {
  const loc = cellAt(model, { row, col })
  if (!loc) throw new Error(`坐标 (${row}, ${col}) 没有单元格`)
  return loc.cell
}

function text(model: TableModel, row: number, col: number): string {
  return contentToPlainText(cell(model, row, col).content)
}

function warningsOf(html: string): ImportWarningCode[] {
  return importHtml(html).warnings.map((warning) => warning.code)
}

const basicTable = `
<table>
  <caption>标题</caption>
  <thead>
    <tr><th>H1</th><th scope="col" style="text-align:center">H2</th></tr>
  </thead>
  <tbody>
    <tr><th scope="row">R1</th><td>a<br>b</td></tr>
    <tr><td colspan="2">x &amp; y</td></tr>
  </tbody>
</table>`

describe('importHtml：结构', () => {
  it('解析 thead / tbody / th / scope / 对齐', () => {
    const { model, warnings } = importHtml(basicTable)
    expect(model.rowCount).toBe(3)
    expect(model.colCount).toBe(2)

    expect(cell(model, 0, 0)).toMatchObject({ header: true, rowSpan: 1, colSpan: 1 })
    expect(cell(model, 0, 0).scope).toBeUndefined()
    expect(cell(model, 0, 0).align).toBeUndefined()
    expect(cell(model, 0, 1)).toMatchObject({ header: true, scope: 'col', align: 'center' })
    expect(cell(model, 1, 0)).toMatchObject({ header: true, scope: 'row' })

    expect(text(model, 1, 1)).toBe('a\nb')
    expect(cell(model, 2, 0).colSpan).toBe(2)
    expect(text(model, 2, 1)).toBe('x & y')
    expect(warnings.map((warning) => warning.code)).toEqual(['caption-dropped'])
  })

  it('align 属性与非标准的 scope', () => {
    const model = load(
      '<table><tr><td align="right">a</td><td align="justify">b</td><th scope="foo">c</th></tr></table>',
    )
    expect(cell(model, 0, 0).align).toBe('right')
    expect(cell(model, 0, 1).align).toBeUndefined()
    expect(cell(model, 0, 2).header).toBe(true)
    expect(cell(model, 0, 2).scope).toBeUndefined()
  })

  it('合并范围与已有单元格冲突时整体右移，并给出警告', () => {
    const html = `
      <table>
        <tr><td>a</td><td rowspan="2">b</td><td>c</td></tr>
        <tr><td colspan="2">d</td></tr>
      </table>`
    const model = load(html)
    // d 的 2 列范围与上方跨行的 b 冲突，整体右移到第 3 列
    expect(model.colCount).toBe(4)
    expect(text(model, 1, 0)).toBe('')
    expect(text(model, 1, 2)).toBe('d')
    expect(warningsOf(html)).toEqual(['structure-clamped'])
  })

  it('被上方 rowspan 单元格推到右边属于正常排布，不报警告', () => {
    const html = `
      <table>
        <tr><td rowspan="2">a</td><td>b</td></tr>
        <tr><td>c</td><td>d</td></tr>
      </table>`
    const model = load(html)
    expect(model.colCount).toBe(3)
    expect(text(model, 0, 1)).toBe('b')
    expect(text(model, 1, 1)).toBe('c')
    expect(text(model, 1, 2)).toBe('d')
    expect(warningsOf(html)).toEqual([])
  })

  it('短行补空单元格，列数以最宽的行为准', () => {
    const model = load('<table><tr><td>a</td></tr><tr><td>b</td><td>c</td></tr></table>')
    expect(model.rowCount).toBe(2)
    expect(model.colCount).toBe(2)
    expect(text(model, 0, 1)).toBe('')
  })

  it('末行的 rowspan 超出行数时自动补行', () => {
    const model = load('<table><tr><td rowspan="3">x</td></tr></table>')
    expect(model.rowCount).toBe(3)
    // 补出来的两行属于这个跨行单元格
    expect(cell(model, 1, 0)).toBe(cell(model, 0, 0))
    expect(text(model, 2, 0)).toBe('x')
    // 右侧补出来的位置是空单元格
    const wide = load('<table><tr><td rowspan="3">x</td><td>y</td></tr><tr><td></td></tr></table>')
    expect(wide.rowCount).toBe(3)
    expect(text(wide, 2, 1)).toBe('')
  })

  it('非法的合并范围按 1 处理，并给出警告', () => {
    const html =
      '<table><tr><td colspan="abc">a</td><td colspan="0">b</td><td colspan="-2">c</td></tr></table>'
    const model = load(html)
    expect(model.colCount).toBe(3)
    expect(warningsOf(html)).toEqual(['structure-clamped'])
  })

  it('多个表格：默认载入第一个，可指定序号', () => {
    const html =
      '<table><tr><td>first</td></tr></table><p>中间</p><table><tr><td>second</td></tr></table>'
    expect(warningsOf(html)).toEqual(['multiple-tables'])
    expect(text(importHtml(html).model, 0, 0)).toBe('first')
    expect(text(importHtml(html, { tableIndex: 1 }).model, 0, 0)).toBe('second')
    expect(warningsOf('<table><tr><td>only</td></tr></table>')).toEqual([])
  })

  it('嵌套在单元格里的表格不单独计数', () => {
    const html = '<table><tr><td>a<table><tr><td>inner</td></tr></table></td></tr></table>'
    expect(text(importHtml(html).model, 0, 0)).toBe('a\ninner')
  })

  it('没有表格时抛出 no-table', () => {
    expect(() => importHtml('<p>没有表格</p>')).toThrowError(ImportError)
    try {
      importHtml('')
    } catch (error) {
      expect(error).toBeInstanceOf(ImportError)
      expect((error as ImportError).code).toBe('no-table')
    }
    expect(() => importHtml('<table></table><table></table>', { tableIndex: 5 })).toThrow(
      /未找到第 6 个表格/,
    )
  })
})

describe('importHtml：内容', () => {
  const one = (inner: string) => `<table><tr><td>${inner}</td></tr></table>`

  it('连续空白折叠为一个空格，首尾空白去掉', () => {
    expect(text(load(one('  hello   <b>world</b>\n  again ')), 0, 0)).toBe('hello world again')
  })

  it('块级元素之间换行', () => {
    expect(text(load(one('<div>a</div><div>b</div><p>c</p>')), 0, 0)).toBe('a\nb\nc')
    expect(text(load(one('<ul><li>x</li><li>y</li></ul>')), 0, 0)).toBe('x\ny')
  })

  it('<br> 产生的换行原样保留，首尾的换行与换行前的空格去掉', () => {
    expect(text(load(one('x<br><br>y')), 0, 0)).toBe('x\n\ny')
    expect(text(load(one('<br>lead')), 0, 0)).toBe('lead')
    expect(text(load(one('trail<br>')), 0, 0)).toBe('trail')
    expect(text(load(one('a  <br>b')), 0, 0)).toBe('a\nb')
    // 只有空格的单元格等价于空单元格
    expect(text(load(one('   <br>   ')), 0, 0)).toBe('')
  })

  it('忽略 script、style 与隐藏的元素', () => {
    const html = one(
      'keep<script>alert("no")</script><style>.x{}</style>me<span style="display:none">hidden</span> <b>bold</b>',
    )
    expect(text(load(html), 0, 0)).toBe('keepme bold')
  })

  it('带格式的标签只保留文本，并给出警告', () => {
    const html = one('<b>bold</b> <a href="https://example.com">link</a> <code>code</code>')
    expect(text(load(html), 0, 0)).toBe('bold link code')
    expect(warningsOf(html)).toEqual(['formatting-dropped'])
  })

  it('嵌套表格转为纯文本', () => {
    const html = one('a<table><tr><td>x</td><td>y</td></tr><tr><td>z</td></tr></table>b')
    expect(text(load(html), 0, 0)).toBe('a\nx\ty\nz\nb')
    expect(warningsOf(html)).toEqual(['nested-table-flattened'])
  })

  it('已渲染的 KaTeX 还原为公式节点', () => {
    const katex = `<span class="katex"><span class="katex-mathml"><math><semantics><mrow><mi>E</mi></mrow><annotation encoding="application/x-tex">E=mc^2</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">E=mc2</span></span>`
    const model = load(`<table><tr><td>质能方程 ${katex}。</td></tr></table>`)
    expect(cell(model, 0, 0).content).toEqual([
      { type: 'text', text: '质能方程 ' },
      { type: 'formula', latex: 'E=mc^2' },
      { type: 'text', text: '。' },
    ])
  })

  it('块级公式（katex-display）带 display 标记', () => {
    const model = load(
      one(
        '<span class="katex-display"><span class="katex"><annotation encoding="application/x-tex">\\sum_i i</annotation></span></span>',
      ),
    )
    expect(cell(model, 0, 0).content).toEqual([
      { type: 'formula', latex: '\\sum_i i', display: true },
    ])
  })

  it('带 data-latex 的占位元素还原为公式节点', () => {
    const model = load(one('<span data-latex="x^2">$x^2$</span>'))
    expect(cell(model, 0, 0).content).toEqual([{ type: 'formula', latex: 'x^2' }])
  })

  it('语法错误的公式（katex-error）保留原始 LaTeX', () => {
    const model = load(
      one(
        '<span class="katex-error" title="ParseError: Undefined control sequence: \\foo" style="color:#cc0000">\\foo</span> 源码有误',
      ),
    )
    expect(cell(model, 0, 0).content).toEqual([
      { type: 'formula', latex: '\\foo' },
      { type: 'text', text: ' 源码有误' },
    ])
    expect(warningsOf(one('<span class="katex-error">\\foo</span>'))).toEqual(['formula-error'])
  })

  it('读不出 LaTeX 的公式元素被忽略，并给出警告', () => {
    expect(cell(load(one('<span class="katex"></span>')), 0, 0).content).toEqual([])
    expect(warningsOf(one('<span class="katex"></span>'))).toEqual(['formula-error'])
  })

  it('文本里的 $ 是普通字符', () => {
    expect(cell(load(one('价格 $5，成本 $3')), 0, 0).content).toEqual([
      { type: 'text', text: '价格 $5，成本 $3' },
    ])
  })
})

describe('importMarkdown', () => {
  const markdown = `
一段说明文字，不是表格。

| 名称 | 数量 | 备注 |
| :--- | ---: | :---: |
| 苹果 | 2 * 3 | **加粗** |
| <br> | 梨 | 香蕉 |

结尾文字。
`

  it('表头为表头单元格，对齐与分隔行一致，行内语法只保留文本', () => {
    const { model, warnings } = importMarkdown(markdown)
    expect(model.rowCount).toBe(3)
    expect(model.colCount).toBe(3)
    expect(cell(model, 0, 0)).toMatchObject({ header: true, align: 'left' })
    expect(cell(model, 0, 1)).toMatchObject({ header: true, align: 'right' })
    expect(cell(model, 0, 2)).toMatchObject({ header: true, align: 'center' })
    expect(cell(model, 1, 1)).toMatchObject({ header: false, align: 'right' })
    expect(text(model, 1, 1)).toBe('2 * 3')
    expect(text(model, 1, 2)).toBe('加粗')
    expect(text(model, 2, 0)).toBe('')
    expect(warnings.map((warning) => warning.code)).toEqual(['formatting-dropped'])
  })

  it('转义的竖线是单元格内容而不是分隔符', () => {
    const { model } = importMarkdown('| a | b |\n| --- | --- |\n| \\|x\\| | y |')
    expect(model.colCount).toBe(2)
    expect(text(model, 1, 0)).toBe('|x|')
  })

  it('多个表格与 tableIndex', () => {
    const source = '| a |\n| --- |\n| 1 |\n\n| b |\n| --- |\n| 2 |'
    const { model, warnings } = importMarkdown(source, { tableIndex: 1 })
    expect(text(model, 0, 0)).toBe('b')
    expect(warnings.map((warning) => warning.code)).toEqual(['multiple-tables'])
  })

  it('Markdown 中内嵌的原生 HTML 表格同样可以载入', () => {
    const { model } = importMarkdown('说明\n\n<table><tr><td>html</td></tr></table>')
    expect(text(model, 0, 0)).toBe('html')
  })

  it('$...$ 与 $$...$$ 载入为公式，块级公式带 display', () => {
    const source = [
      '| 名称 | 公式 |',
      '| --- | --- |',
      '| 动能 | $E_k = \\frac{1}{2}mv^2$ |',
      '| 牛顿-莱布尼茨 | $$\\int_a^b f(x)\\,dx = F(b) - F(a)$$ |',
      '| 说明 | 合力 $F$ 与质量 |',
    ].join('\n')
    const { model, warnings } = importMarkdown(source)
    expect(cell(model, 1, 1).content).toEqual([
      { type: 'formula', latex: 'E_k = \\frac{1}{2}mv^2' },
    ])
    expect(cell(model, 2, 1).content).toEqual([
      { type: 'formula', latex: '\\int_a^b f(x)\\,dx = F(b) - F(a)', display: true },
    ])
    expect(cell(model, 3, 1).content).toEqual([
      { type: 'text', text: '合力 ' },
      { type: 'formula', latex: 'F' },
      { type: 'text', text: ' 与质量' },
    ])
    expect(warnings.map((warning) => warning.code)).toEqual([])
  })

  it('Markdown 里写错的公式保留原始 LaTeX，并给出警告', () => {
    const { model, warnings } = importMarkdown('| a |\n| --- |\n| $\\foo$ |')
    expect(cell(model, 1, 0).content).toEqual([{ type: 'formula', latex: '\\foo' }])
    expect(warnings.map((warning) => warning.code)).toEqual(['formula-error'])
  })

  it('与数字相邻的 $ 和转义的 \\$ 是普通文本', () => {
    const { model } = importMarkdown('| a |\n| --- |\n| $5 |\n| \\$6 |')
    expect(text(model, 1, 0)).toBe('$5')
    expect(text(model, 2, 0)).toBe('$6')
  })
})

describe('detectFormat / importSource', () => {
  it('以标签开头的按 HTML，其余按 Markdown', () => {
    expect(detectFormat('<table><tr><td>a</td></tr></table>')).toBe('html')
    expect(detectFormat('  <!doctype html>\n<!-- 注释 -->\n<table></table>')).toBe('html')
    expect(detectFormat('| a | b |\n| - | - |')).toBe('markdown')
    expect(detectFormat('')).toBe('markdown')
  })

  it('importSource 按指定格式载入', () => {
    const table = '| a |\n| --- |\n| 1 |'
    expect(text(importSource(table, 'markdown').model, 0, 0)).toBe('a')
    // 强制按 HTML 解析时，Markdown 源码里没有 <table>
    expect(() => importSource(table, 'html')).toThrowError(ImportError)
    expect(() => importSource('<table><tr><td>x</td></tr></table>', 'markdown')).not.toThrow()
  })
})
