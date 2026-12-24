import { describe, expect, it } from 'vitest'
import { exportHtml } from '../../src/core/export/html'
import { importHtml } from '../../src/core/import/html'
import { validateInvariants } from '../../src/core/model/table'
import type { TableModel } from '../../src/core/model/types'
import { structureOf } from './helpers'

function load(html: string): TableModel {
  return importHtml(html).model
}

/** 组件默认导出时使用的选项 */
const defaults = { tableClass: 'te-table' }

// 第二列表头带对齐：对齐只在编辑器里显示，不会带入输出
const basic = `
<table>
  <thead><tr><th>H1</th><th style="text-align:center">H2</th></tr></thead>
  <tbody><tr><td>a&lt;b</td><td>line1<br>line2</td></tr></tbody>
</table>`

const basicExpected = `<table class="te-table">
  <thead>
    <tr>
      <th>H1</th>
      <th>H2</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>a&lt;b</td>
      <td>line1<br>line2</td>
    </tr>
  </tbody>
</table>`

describe('exportHtml', () => {
  it('默认格式化输出，结构与属性符合约定', () => {
    expect(exportHtml(load(basic), defaults)).toBe(basicExpected)
  })

  it('同一模型多次导出的结果逐字节一致', () => {
    const model = load(basic)
    expect(exportHtml(model, defaults)).toBe(exportHtml(model, defaults))
  })

  it('indent 为 false 时压缩为单行', () => {
    expect(exportHtml(load(basic), { ...defaults, indent: false })).toBe(
      '<table class="te-table"><thead><tr><th>H1</th><th>H2</th></tr></thead><tbody><tr><td>a&lt;b</td><td>line1<br>line2</td></tr></tbody></table>',
    )
  })

  it('可以指定缩进空格数', () => {
    expect(exportHtml(load(basic), { indent: 4 }).split('\n')[1]).toBe('    <thead>')
  })

  it('tableClass 未设置或为空字符串时不输出 class', () => {
    expect(exportHtml(load(basic)).startsWith('<table>')).toBe(true)
    expect(exportHtml(load(basic), { tableClass: '' }).startsWith('<table>')).toBe(true)
    expect(
      exportHtml(load(basic), { tableClass: 'doc table' }).startsWith('<table class="doc table">'),
    ).toBe(true)
  })

  it('属性顺序固定：scope、colspan、rowspan', () => {
    const html =
      '<table><tr><td>a</td><td>b</td></tr><tr><th scope="row" colspan="2" align="right">x</th></tr></table>'
    expect(exportHtml(load(html), { indent: false })).toContain(
      '<th scope="row" colspan="2">x</th>',
    )
  })

  it('输出里没有任何样式：输入里的对齐不会写进输出', () => {
    const html =
      '<table><tr><th style="text-align:right">H</th><td align="center">a</td></tr></table>'
    const model = load(html)
    // 对齐读进了模型，编辑器据此显示
    expect(model.cells[0][0]?.align).toBe('right')
    expect(model.cells[0][1]?.align).toBe('center')
    const out = exportHtml(model, { indent: false })
    expect(out).toBe('<table><tbody><tr><th>H</th><td>a</td></tr></tbody></table>')
    expect(out).not.toMatch(/ style=| align=/)
  })

  it('全部都是表头时不单独输出 thead', () => {
    const html = '<table><tr><th>a</th><th>b</th></tr><tr><th>c</th><th>d</th></tr></table>'
    const out = exportHtml(load(html), { indent: false })
    expect(out).not.toContain('<thead>')
    expect(out).toContain(
      '<tbody><tr><th>a</th><th>b</th></tr><tr><th>c</th><th>d</th></tr></tbody>',
    )
  })

  it('首行混有 th 与 td 时不输出 thead', () => {
    const html = '<table><tr><th>a</th><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>'
    expect(exportHtml(load(html), { indent: false })).not.toContain('<thead>')
  })

  it('中间行的表头单元格留在 tbody 里', () => {
    const html = '<table><tr><th>a</th></tr><tr><td>b</td></tr><tr><th>合计</th></tr></table>'
    const out = exportHtml(load(html), { indent: false })
    expect(out).toContain('<tbody><tr><td>b</td></tr><tr><th>合计</th></tr></tbody>')
  })

  const formulaTable = '<table><tr><td><span data-latex="x^2">$x^2$</span></td></tr></table>'

  it('公式默认输出为 KaTeX 的渲染结果，其中保留 LaTeX 源', () => {
    const out = exportHtml(load(formulaTable), { indent: false })
    expect(out).toContain('<td><span class="katex">')
    expect(out).toContain('annotation encoding="application/x-tex">x^2<')
    expect(out).not.toContain('data-latex')
  })

  it('formulaOutput 为 latex 时输出带 data-latex 的占位元素', () => {
    expect(exportHtml(load(formulaTable), { indent: false, formulaOutput: 'latex' })).toContain(
      '<td><span data-latex="x^2">$x^2$</span></td>',
    )
  })

  it('导出的公式再次载入后与原模型一致', () => {
    const first = load(formulaTable)
    expect(load(exportHtml(first, { formulaOutput: 'katex' })).cells[0][0]?.content).toEqual(
      first.cells[0][0]?.content,
    )
    expect(load(exportHtml(first, { formulaOutput: 'latex' })).cells[0][0]?.content).toEqual(
      first.cells[0][0]?.content,
    )
  })

  it('输出不含编辑器痕迹', () => {
    const out = exportHtml(load(basic), defaults)
    expect(out).not.toMatch(/te-cell|aria-|rowspan="1"|colspan="1"/)
  })

  it('导出的 HTML 再次载入后结构不变', () => {
    const source = `
      <table>
        <thead><tr><th scope="col" colspan="2">H</th><th>x</th></tr></thead>
        <tbody>
          <tr><td rowspan="2">a</td><td>b</td><td>c</td></tr>
          <tr><td>d</td><td>e</td></tr>
        </tbody>
      </table>`
    const first = load(source)
    expect(validateInvariants(first)).toEqual([])
    const second = load(exportHtml(first))
    expect(structureOf(second)).toEqual(structureOf(first))
    // 再次导出与第一次逐字节一致
    expect(exportHtml(second)).toBe(exportHtml(first))
  })
})
