import { describe, expect, it } from 'vitest'
import { parseSource, toSource } from '../../src/core/model/content'
import { normalizeContent } from '../../src/core/model/table'

describe('toSource / parseSource', () => {
  it('文本原样往返', () => {
    const content = normalizeContent([{ type: 'text', text: '第一行\n第二行 & <标签>' }])
    expect(toSource(content)).toBe('第一行\n第二行 & <标签>')
    expect(parseSource(toSource(content))).toEqual(content)
  })

  it('文本中的 $ 转义为 \\$，解析时还原', () => {
    const content = normalizeContent([{ type: 'text', text: '价格 $5，成本 $3' }])
    expect(toSource(content)).toBe('价格 \\$5，成本 \\$3')
    expect(parseSource(toSource(content))).toEqual(content)
  })

  it('公式节点输出为 $latex$', () => {
    const content = normalizeContent([
      { type: 'text', text: '面积 ' },
      { type: 'formula', latex: '\\pi r^2' },
    ])
    expect(toSource(content)).toBe('面积 $\\pi r^2$')
    expect(parseSource(toSource(content))).toEqual(content)
  })

  it('块级公式输出为 $$latex$$', () => {
    const content = normalizeContent([{ type: 'formula', latex: 'x = 1', display: true }])
    expect(toSource(content)).toBe('$$x = 1$$')
    expect(parseSource(toSource(content))).toEqual([
      { type: 'formula', latex: 'x = 1', display: true },
    ])
  })

  it('文本与多个公式混合时可以往返', () => {
    const content = normalizeContent([
      { type: 'formula', latex: 'a' },
      { type: 'text', text: '，' },
      { type: 'formula', latex: 'b', display: true },
      { type: 'text', text: '结束' },
    ])
    expect(toSource(content)).toBe('$a$，$$b$$结束')
    expect(parseSource(toSource(content))).toEqual(content)
  })

  it('空内容与空字符串互转', () => {
    expect(toSource([])).toBe('')
    expect(parseSource('')).toEqual([])
  })
})
