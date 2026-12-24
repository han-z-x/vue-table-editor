import { describe, expect, it } from 'vitest'
import {
  findFormulaAt,
  findFormulaTokens,
  parseInline,
  spliceFormula,
  toFormulaSource,
} from '../../src/core/math/inline'

/** 只保留断言关心的字段：LaTeX、是否块级、起止位置 */
function tokens(source: string) {
  return findFormulaTokens(source).map((token) => [
    token.latex,
    token.display,
    token.start,
    token.end,
  ])
}

describe('findFormulaTokens', () => {
  it('识别行内公式与块级公式，块级公式的首尾空白去掉', () => {
    expect(tokens('面积 $\\pi r^2$，以及 $$ x = 1 $$')).toEqual([
      ['\\pi r^2', false, 3, 12],
      ['x = 1', true, 16, 27],
    ])
  })

  it('与数字相邻的 $ 不是公式（如价格）', () => {
    expect(findFormulaTokens('价格 $5，成本 $3')).toEqual([])
    expect(findFormulaTokens('共 $$100')).toEqual([])
  })

  it('开定界符后是空白、闭定界符前是空白时不识别', () => {
    expect(findFormulaTokens('a $ x$ b')).toEqual([])
    expect(findFormulaTokens('a $x $ b')).toEqual([])
  })

  it('块级公式的定界符内侧可以有空白', () => {
    expect(tokens('a $$ x$$ b')).toEqual([['x', true, 2, 8]])
  })

  it('闭定界符后紧跟数字时不识别', () => {
    expect(findFormulaTokens('$x$2')).toEqual([])
  })

  it('\\$ 是普通的美元符号', () => {
    expect(tokens('价格 \\$5，公式 $x$')).toEqual([['x', false, 10, 13]])
  })

  it('公式里的转义序列不参与配对', () => {
    expect(tokens('$a\\$b$')).toEqual([['a\\$b', false, 0, 6]])
  })

  it('空公式与未闭合的公式不识别', () => {
    expect(findFormulaTokens('$$')).toEqual([])
    expect(findFormulaTokens('$ $')).toEqual([])
    expect(findFormulaTokens('未闭合 $x')).toEqual([])
    expect(findFormulaTokens('$$x')).toEqual([])
  })

  it('是第几个公式', () => {
    expect(findFormulaTokens('$a$ $b$').map((token) => token.index)).toEqual([0, 1])
  })
})

describe('findFormulaAt', () => {
  const source = 'a $x^2$ b'

  it('光标在公式内部或紧贴两侧时返回该公式', () => {
    expect(findFormulaAt(source, 2)?.latex).toBe('x^2')
    expect(findFormulaAt(source, 4)?.latex).toBe('x^2')
    expect(findFormulaAt(source, 7)?.latex).toBe('x^2')
  })

  it('光标离公式较远时返回 null', () => {
    expect(findFormulaAt(source, 0)).toBeNull()
    expect(findFormulaAt(source, 1)).toBeNull()
    expect(findFormulaAt(source, 8)).toBeNull()
  })
})

describe('toFormulaSource', () => {
  it('行内公式用 $，块级公式用 $$', () => {
    expect(toFormulaSource('x')).toBe('$x$')
    expect(toFormulaSource('x', true)).toBe('$$x$$')
  })
})

describe('parseInline', () => {
  it('文本与公式交替解析', () => {
    expect(parseInline('面积 $\\pi r^2$，周长 $2\\pi r$')).toEqual([
      { type: 'text', text: '面积 ' },
      { type: 'formula', latex: '\\pi r^2' },
      { type: 'text', text: '，周长 ' },
      { type: 'formula', latex: '2\\pi r' },
    ])
  })

  it('块级公式带 display 标记', () => {
    expect(parseInline('$$\\sum_i i$$')).toEqual([
      { type: 'formula', latex: '\\sum_i i', display: true },
    ])
  })

  it('\\$ 还原为 $，其余原样保留', () => {
    expect(parseInline('价格 \\$5，成本 \\$3')).toEqual([
      { type: 'text', text: '价格 $5，成本 $3' },
    ])
    expect(parseInline('价格 $5，成本 $3')).toEqual([{ type: 'text', text: '价格 $5，成本 $3' }])
  })

  it('空源码得到空内容', () => {
    expect(parseInline('')).toEqual([])
  })
})

describe('spliceFormula', () => {
  it('插入公式并返回它在新源码中的范围', () => {
    const result = spliceFormula('面积 ', 3, 3, '\\pi r^2')
    expect(result.source).toBe('面积 $\\pi r^2$')
    expect(result.source.slice(result.start, result.end)).toBe('$\\pi r^2$')
  })

  it('替换选中的文字', () => {
    const result = spliceFormula('结果 = ？', 5, 6, 'a + b')
    expect(result.source).toBe('结果 = $a + b$')
    expect(result.source.slice(result.start, result.end)).toBe('$a + b$')
  })

  it('与文字或数字相邻时补空格，与标点相邻时不补', () => {
    expect(spliceFormula('结果', 2, 2, 'x').source).toBe('结果 $x$')
    expect(spliceFormula('a', 1, 1, 'x').source).toBe('a $x$')
    expect(spliceFormula('（', 1, 1, 'x').source).toBe('（$x$')
    expect(spliceFormula('x', 0, 0, 'x').source).toBe('$x$ x')
    expect(spliceFormula('5', 0, 0, 'x').source).toBe('$x$ 5')
    expect(spliceFormula('x', 0, 1, 'x').source).toBe('$x$')
  })

  it('删除公式时，旁边多出来的空格一并去掉', () => {
    expect(spliceFormula('a $x$ b', 2, 5, null)).toEqual({ source: 'a b', start: 2, end: 2 })
    expect(spliceFormula('$x$ b', 0, 3, null)).toEqual({ source: 'b', start: 0, end: 0 })
    expect(spliceFormula('a $x$', 2, 5, null)).toEqual({ source: 'a', start: 1, end: 1 })
    expect(spliceFormula('位移 $x$，速度', 3, 6, null)).toEqual({
      source: '位移，速度',
      start: 2,
      end: 2,
    })
    // 旁边没有空格时不改动其他内容
    expect(spliceFormula('$x$，速度', 0, 3, null)).toEqual({ source: '，速度', start: 0, end: 0 })
    expect(spliceFormula('a$x$', 1, 4, null)).toEqual({ source: 'a', start: 1, end: 1 })
  })

  it('块级公式使用 $$', () => {
    expect(spliceFormula('', 0, 0, 'x = 1', true).source).toBe('$$x = 1$$')
  })
})
