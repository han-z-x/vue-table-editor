import { normalizeContent } from '../model/table'
import type { InlineNode } from '../model/types'

/** 源码中的一个公式：从开定界符到闭定界符 */
export interface FormulaToken {
  /** 开定界符的位置 */
  start: number
  /** 闭定界符之后的位置 */
  end: number
  latex: string
  display: boolean
  /** 是内容里的第几个公式，从 0 开始 */
  index: number
}

/** 文字与数字。公式与它们相邻时中间补一个空格；标点、运算符等不补。 */
const GLUE = /[0-9A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u4E00-\u9FFF\u3400-\u4DBF]/

const isWhitespace = (ch: string | undefined): boolean => ch !== undefined && /\s/.test(ch)
const isDigit = (ch: string | undefined): boolean => ch !== undefined && ch >= '0' && ch <= '9'

function makeToken(
  source: string,
  start: number,
  bodyStart: number,
  closeAt: number,
  display: boolean,
  index: number,
): FormulaToken | null {
  const latex = display ? source.slice(bodyStart, closeAt).trim() : source.slice(bodyStart, closeAt)
  if (!latex) return null
  return { start, end: closeAt + (display ? 2 : 1), latex, display, index }
}

/**
 * 从 start 处的 `$` 或 `$$` 开始读一个公式，读不完整时返回 null。
 * 规则见 PRD 附录 A：
 * - 行内公式的开定界符后不能紧跟空白；
 * - 行内公式的闭定界符前不能是空白，后不能紧跟数字；
 * - `\$` 表示普通的美元符号，不参与配对。
 */
function readToken(source: string, start: number, index: number): FormulaToken | null {
  const display = source[start + 1] === '$'
  const bodyStart = start + (display ? 2 : 1)
  if (bodyStart >= source.length) return null
  if (!display && isWhitespace(source[bodyStart])) return null

  let pos = bodyStart
  while (pos < source.length) {
    const ch = source[pos]
    // 转义序列（如 \$、\{）整体跳过
    if (ch === '\\') {
      pos += 2
      continue
    }
    if (ch === '$') {
      if (display) {
        if (source[pos + 1] === '$') return makeToken(source, start, bodyStart, pos, true, index)
      } else if (!isWhitespace(source[pos - 1]) && !isDigit(source[pos + 1])) {
        return makeToken(source, start, bodyStart, pos, false, index)
      } else {
        // 这个 $ 不能作为闭定界符：本次识别失败，开头的 $ 按普通字符处理
        return null
      }
    }
    pos += 1
  }
  return null
}

/** 找出源码中的全部公式 */
export function findFormulaTokens(source: string): FormulaToken[] {
  const tokens: FormulaToken[] = []
  let pos = 0
  while (pos < source.length) {
    const ch = source[pos]
    if (ch === '\\') {
      pos += 2
      continue
    }
    if (ch === '$') {
      const token = readToken(source, pos, tokens.length)
      if (token) {
        tokens.push(token)
        pos = token.end
        continue
      }
    }
    pos += 1
  }
  return tokens
}

/** 位于 pos 处的公式：光标落在公式内部或紧贴它的两侧时返回该公式 */
export function findFormulaAt(source: string, pos: number): FormulaToken | null {
  for (const token of findFormulaTokens(source)) {
    if (pos < token.start) return null
    if (pos <= token.end) return token
  }
  return null
}

/** 公式在源码中的写法 */
export function toFormulaSource(latex: string, display = false): string {
  return display ? `$$${latex}$$` : `$${latex}$`
}

/** `\$` 还原为 `$` */
function unescapeDollars(text: string): string {
  return text.replace(/\\\$/g, () => '$')
}

/** 把单元格的源码形态解析为内容 */
export function parseInline(source: string): InlineNode[] {
  const nodes: InlineNode[] = []
  let cursor = 0
  for (const token of findFormulaTokens(source)) {
    if (token.start > cursor) {
      nodes.push({ type: 'text', text: unescapeDollars(source.slice(cursor, token.start)) })
    }
    nodes.push({ type: 'formula', latex: token.latex, display: token.display || undefined })
    cursor = token.end
  }
  if (cursor < source.length)
    nodes.push({ type: 'text', text: unescapeDollars(source.slice(cursor)) })
  return normalizeContent(nodes)
}

export interface SpliceResult {
  source: string
  /** 公式在新源码中的范围；删除时 start 与 end 相等 */
  start: number
  end: number
}

/**
 * 把源码中 [start, end) 的内容替换成公式（latex 为 null 表示删除），返回新源码与公式所在范围。
 * 公式与文字、数字相邻时自动补一个空格，既避免粘连，也避免闭定界符后紧跟数字导致无法识别。
 */
export function spliceFormula(
  source: string,
  start: number,
  end: number,
  latex: string | null,
  display = false,
): SpliceResult {
  if (latex === null) {
    // 删除时把公式旁边多出来的空格一并去掉：
    // 左右都是空格 → 留一个；只在末尾或开头有空格 → 不留
    const spaceBefore = source[start - 1] === ' '
    const spaceAfter = source[end] === ' '
    const from = spaceBefore && !spaceAfter ? start - 1 : start
    const to = spaceAfter && (spaceBefore || start === 0) ? end + 1 : end
    return { source: source.slice(0, from) + source.slice(to), start: from, end: from }
  }
  const piece = toFormulaSource(latex, display)
  const prefix = GLUE.test(source[start - 1] ?? '') ? ' ' : ''
  const suffix = GLUE.test(source[end] ?? '') ? ' ' : ''
  return {
    source: source.slice(0, start) + prefix + piece + suffix + source.slice(end),
    start: start + prefix.length,
    end: start + prefix.length + piece.length,
  }
}
