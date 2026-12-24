import katex from 'katex'

/** LaTeX 的问题：弹窗据此禁用确认按钮，并给出提示 */
export type LatexIssue =
  | { code: 'empty' }
  | { code: 'tooLong'; max: number }
  | { code: 'untrusted'; command: string }
  | {
      code: 'syntax'
      /** KaTeX 给出的原因（英文） */
      reason: string
      /** 出错处的下标（从 0 开始）；无法确定时为 null */
      position: number | null
    }

export interface LatexRender {
  /** 渲染结果；有问题时为空字符串 */
  html: string
  issue: LatexIssue | null
}

export const LATEX_MAX_LENGTH = 2000

/** 渲染缓存的上限 */
const CACHE_LIMIT = 500

/**
 * 出于安全考虑禁用的命令：会生成链接、加载外部资源或改写样式。
 * KaTeX 在 trust: false 下会把这些命令渲染成红色的文字而不报错，这里提前拦下并说明原因。
 */
const UNTRUSTED = /\\(href|url|includegraphics|htmlClass|htmlId|htmlStyle|htmlData)\b/

function optionsFor(display: boolean, throwOnError: boolean): katex.KatexOptions {
  return {
    displayMode: display,
    throwOnError,
    trust: false,
    // 不对非 LaTeX 标准的写法（如公式里直接出现中文）报警告
    strict: 'ignore',
    // 同时输出 MathML 与其中的 LaTeX 源，便于回读与无障碍朗读
    output: 'htmlAndMathml',
  }
}

/**
 * 把 KaTeX 的报错整理成“原因 + 出错位置”。
 * 原始信息形如 "KaTeX parse error: Undefined control sequence: \\foo at position 5: ..."
 */
function describeParseError(error: unknown): LatexIssue {
  const message = error instanceof Error ? error.message : String(error)
  const body = message.replace(/^.*?KaTeX parse error:\s*/, '')
  const match = /^(.*)\s+at (?:position (\d+)|end of input):[\s\S]*$/s.exec(body)
  if (!match) return { code: 'syntax', reason: body, position: null }
  // KaTeX 报的位置从 1 开始，换成字符串下标
  return {
    code: 'syntax',
    reason: match[1].trim(),
    position: match[2] ? Number(match[2]) - 1 : null,
  }
}

/** 校验 LaTeX（不使用缓存），没有问题时返回 null */
function inspectLatex(latex: string): LatexIssue | null {
  if (!latex.trim()) return { code: 'empty' }
  if (latex.length > LATEX_MAX_LENGTH) return { code: 'tooLong', max: LATEX_MAX_LENGTH }
  const untrusted = UNTRUSTED.exec(latex)
  if (untrusted) return { code: 'untrusted', command: untrusted[1] }
  try {
    katex.renderToString(latex, optionsFor(false, true))
  } catch (error) {
    return describeParseError(error)
  }
  return null
}

/** 校验 LaTeX，没有问题时返回 null。同样的源码只校验一次。 */
export function checkLatex(latex: string): LatexIssue | null {
  // 过长的源码不进缓存，避免占着内存
  if (latex.length > LATEX_MAX_LENGTH) return { code: 'tooLong', max: LATEX_MAX_LENGTH }
  return cached(`C|${latex}`, () => ({ html: '', issue: inspectLatex(latex) })).issue
}

const cache = new Map<string, LatexRender>()

/** 简单的 LRU：命中时移到末尾，超出上限时淘汰最早的 */
function cached(key: string, build: () => LatexRender): LatexRender {
  const hit = cache.get(key)
  if (hit) {
    cache.delete(key)
    cache.set(key, hit)
    return hit
  }
  const value = build()
  cache.set(key, value)
  if (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  return value
}

/** 渲染公式。有问题时 html 为空字符串，issue 说明原因。 */
export function renderLatex(latex: string, display = false): LatexRender {
  return cached(`${display ? 'D' : 'I'}|${latex}`, () => {
    const issue = inspectLatex(latex)
    if (issue) return { html: '', issue }
    return { html: katex.renderToString(latex, optionsFor(display, false)), issue: null }
  })
}

/** 导出 HTML 时使用：有问题时不抛异常，由 KaTeX 渲染成红色的源码文字 */
export function renderLatexLenient(latex: string, display = false): string {
  return cached(`${display ? 'D' : 'I'}|lenient|${latex}`, () => ({
    html: katex.renderToString(latex, optionsFor(display, false)),
    issue: null,
  })).html
}
