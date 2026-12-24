import { describe, expect, it } from 'vitest'
import { latexIssueText } from '../../src/core/i18n/latex'
import {
  checkLatex,
  LATEX_MAX_LENGTH,
  renderLatex,
  renderLatexLenient,
} from '../../src/core/math/katex'

describe('checkLatex', () => {
  it('正确的 LaTeX 没有问题', () => {
    expect(checkLatex('x^2')).toBeNull()
    expect(checkLatex('\\frac{1}{2}')).toBeNull()
    expect(checkLatex('  \\sum_{i=1}^n i  ')).toBeNull()
    // 公式里可以直接写中文
    expect(checkLatex('\\text{速度} = \\frac{s}{t}')).toBeNull()
    expect(checkLatex('\\begin{aligned}a&=b\\\\c&=d\\end{aligned}')).toBeNull()
  })

  it('空白视为空公式', () => {
    expect(checkLatex('')).toEqual({ code: 'empty' })
    expect(checkLatex('   ')).toEqual({ code: 'empty' })
  })

  it('超过长度上限', () => {
    expect(checkLatex('x'.repeat(LATEX_MAX_LENGTH))).toBeNull()
    expect(checkLatex('x'.repeat(LATEX_MAX_LENGTH + 1))).toEqual({
      code: 'tooLong',
      max: LATEX_MAX_LENGTH,
    })
  })

  it('会生成链接、加载图片或改写样式的命令被禁用', () => {
    expect(checkLatex('\\href{https://example.com}{x}')).toEqual({
      code: 'untrusted',
      command: 'href',
    })
    expect(checkLatex('\\includegraphics[width=1em]{a.png}')).toEqual({
      code: 'untrusted',
      command: 'includegraphics',
    })
    expect(checkLatex('\\htmlClass{hidden}{x}')).toEqual({
      code: 'untrusted',
      command: 'htmlClass',
    })
    expect(checkLatex('\\htmlData{a=b}{x}')).toEqual({
      code: 'untrusted',
      command: 'htmlData',
    })
    // 只是被禁用命令加上后缀的自定义名字，不在禁用范围内
    expect(checkLatex('\\hrefExtra{x}')).toEqual({
      code: 'syntax',
      reason: 'Undefined control sequence: \\hrefExtra',
      position: 0,
    })
  })

  it('未知的命令：给出原因与位置（下标从 0 开始）', () => {
    expect(checkLatex('\\foo')).toEqual({
      code: 'syntax',
      reason: 'Undefined control sequence: \\foo',
      position: 0,
    })
    expect(checkLatex('1 + \\foo')).toEqual({
      code: 'syntax',
      reason: 'Undefined control sequence: \\foo',
      position: 4,
    })
  })

  it('输入不完整：位置未知', () => {
    const issue = checkLatex('\\frac{1}{')
    expect(issue).toMatchObject({ code: 'syntax', position: null })
    expect(issue?.code === 'syntax' && issue.reason).toMatch(/^Unexpected end of input/)
  })
})

describe('latexIssueText', () => {
  const text = (latex: string): string => {
    const issue = checkLatex(latex)
    return issue ? latexIssueText(issue) : ''
  }

  it('空公式与长度上限', () => {
    expect(text('')).toBe('公式不能为空')
    expect(text('x'.repeat(LATEX_MAX_LENGTH + 1))).toBe(`公式过长，最多 ${LATEX_MAX_LENGTH} 个字符`)
  })

  it('禁用的命令', () => {
    expect(text('\\href{https://example.com}{x}')).toBe('出于安全考虑，\\href 不可用')
    expect(text('\\htmlId{a}{x}')).toBe('出于安全考虑，\\htmlId 不可用')
  })

  it('常见的语法错误有对应的中文提示', () => {
    expect(text('\\foo')).toBe('未知的命令 \\foo')
    expect(text('$')).toBe('$ 不能这样使用')
    expect(text('a & b')).toBe('“&”只能用于对齐环境（如 aligned、matrix）')
    expect(text('x^')).toBe('上标符号 ^ 后面缺少内容，例如 x^2')
    expect(text('a_')).toBe('下标符号 _ 后面缺少内容，例如 a_1')
    expect(text('x\\limits')).toBe('\\limits 与 \\nolimits 只能跟在 \\sum、\\int 这类运算符后面')
    expect(text('\\begin{matrix}a\\end{aligned}')).toBe(
      '环境不匹配：\\begin 与 \\end 后面的名称要一致（这里是 matrix 和 aligned）',
    )
    expect(text('\\left(x')).toBe('括号不匹配，\\left 与 \\right 需要成对出现')
    expect(text('\\right)')).toBe('括号不匹配，\\left 与 \\right 需要成对出现')
    expect(text('\\sqrt')).toBe('命令后面需要跟一组花括号')
    expect(text('\\frac{1}')).toBe('公式不完整，可能缺少右括号或右花括号')
    expect(text('\\text{abc')).toBe('公式不完整，可能缺少右括号或右花括号')
    expect(text('\\sqrt{')).toBe('公式不完整，可能缺少右括号或右花括号')
    expect(text('a b #')).toBe('# 出现的位置不对')
    expect(text('x \\')).toBe('字符 \\ 不能直接出现在公式里')
  })

  it('其他错误保留 KaTeX 给出的原因', () => {
    expect(text('\\ce{H2O}')).toBe('未知的命令 \\ce')
    expect(latexIssueText({ code: 'syntax', reason: 'Something odd', position: 3 })).toBe(
      '语法有误：Something odd',
    )
  })
})

describe('renderLatex', () => {
  it('输出 KaTeX 标记，其中带 MathML 与 LaTeX 源', () => {
    const { html, issue } = renderLatex('E=mc^2')
    expect(issue).toBeNull()
    expect(html).toContain('class="katex"')
    expect(html).toContain('<math')
    expect(html).toContain('annotation encoding="application/x-tex">E=mc^2<')
  })

  it('块级公式外层带 katex-display', () => {
    expect(renderLatex('x', true).html.startsWith('<span class="katex-display">')).toBe(true)
    expect(renderLatex('x', false).html.startsWith('<span class="katex-display">')).toBe(false)
  })

  it('有问题时 html 为空，issue 说明原因', () => {
    expect(renderLatex('\\foo')).toEqual({
      html: '',
      issue: { code: 'syntax', reason: 'Undefined control sequence: \\foo', position: 0 },
    })
    expect(renderLatex(' \\href{https://example.com}{x}')).toEqual({
      html: '',
      issue: { code: 'untrusted', command: 'href' },
    })
  })

  it('渲染结果里不会出现链接、图片或自定义属性', () => {
    expect(renderLatex('\\href{https://example.com}{x}').html).toBe('')
    for (const latex of ['\\url{https://example.com}', '\\htmlClass{hidden}{x}']) {
      const html = renderLatexLenient(latex)
      expect(html).not.toMatch(/<a |<img |class="[^"]*hidden|style="[^"]*red/)
    }
  })

  it('同样的公式只渲染一次', () => {
    expect(renderLatex('y = kx + b')).toBe(renderLatex('y = kx + b'))
  })
})

describe('renderLatexLenient', () => {
  it('正确的公式与 renderLatex 的结果一致', () => {
    expect(renderLatexLenient('a^2 + b^2 = c^2')).toBe(renderLatex('a^2 + b^2 = c^2').html)
    expect(renderLatexLenient('x', true)).toBe(renderLatex('x', true).html)
  })

  it('语法错误时不抛异常：源码渲染成红色文字，并保留 LaTeX 源', () => {
    const html = renderLatexLenient('\\foo')
    expect(html).toContain('class="katex"')
    expect(html).toContain('annotation encoding="application/x-tex">\\foo<')
    expect(html).toContain('#cc0000')
  })
})
