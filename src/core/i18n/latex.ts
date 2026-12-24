import type { LatexIssue } from '../math/katex'
import { t, type MessageKey } from './index'

interface Hint {
  /** 与 KaTeX 报错的原因部分匹配 */
  pattern: RegExp
  key: MessageKey
  /** 正则里的捕获组依次对应文案中的这些参数 */
  params?: string[]
}

/**
 * 常见错误的中文提示，按顺序取第一个匹配的。
 * 右侧的注释是触发它的 KaTeX 原始报错。
 */
const HINTS: Hint[] = [
  {
    pattern: /^Undefined control sequence: (\S+)/,
    key: 'latex.undefinedCommand',
    params: ['name'],
  }, // Undefined control sequence: \foo
  {
    pattern: /^Can't use function '([^']+)' in (?:text|math) mode/,
    key: 'latex.functionMisused',
    params: ['name'],
  }, // Can't use function '$' in math mode
  {
    pattern: /^(?:Expected 'EOF', got|Misplaced) '&'/,
    key: 'latex.misplacedAmp',
  }, // Misplaced & / Expected 'EOF', got '&'
  {
    pattern: /^Limit controls must follow a math operator/,
    key: 'latex.limitNoOperator',
  }, // Limit controls must follow a math operator
  {
    pattern: /^Mismatch: \\begin\{([^}]+)\} matched by \\end\{([^}]+)\}/,
    key: 'latex.envMismatch',
    params: ['begin', 'end'],
  }, // Mismatch: \begin{matrix} matched by \end{aligned}
  {
    pattern:
      /^(?:Got group of type|Extra \\right|Expected '\\right', got|Expected 'EOF', got '\\right')/,
    key: 'latex.unbalanced',
  }, // Expected '\right', got 'EOF' / Got group of type ordinary at end of input
  {
    pattern: /^Expected group after '\^'/,
    key: 'latex.missingSuperscript',
  }, // Expected group after '^'
  {
    pattern: /^Expected group after '_'/,
    key: 'latex.missingSubscript',
  }, // Expected group after '_'
  {
    pattern: /^Expected group (?:after|as argument to)/,
    key: 'latex.expectedGroup',
  }, // Expected group after '\frac' / Expected group as argument to '\sqrt'
  {
    pattern: /^(?:Unexpected end of input|Expected '[^']+', got 'EOF')/,
    key: 'latex.unexpectedEnd',
  }, // Unexpected end of input in a macro argument / Expected '}', got 'EOF'
  {
    pattern: /^Expected 'EOF', got '([^']+)'/,
    key: 'latex.unexpectedToken',
    params: ['token'],
  }, // Expected 'EOF', got '#'
  {
    pattern: /^Expected '([^']+)', got '([^']+)'/,
    key: 'latex.expectedToken',
    params: ['expected', 'got'],
  }, // Expected '}', got 'x'
  {
    pattern: /^Unexpected character: '(.)'/,
    key: 'latex.unexpectedChar',
    params: ['char'],
  }, // Unexpected character: '\'
]

/** 把 LaTeX 的问题转成给用户看的提示 */
export function latexIssueText(issue: LatexIssue): string {
  switch (issue.code) {
    case 'empty':
      return t('error.empty')
    case 'tooLong':
      return t('error.tooLong', { max: issue.max })
    case 'untrusted':
      return t('error.untrusted', { command: `\\${issue.command}` })
    case 'syntax': {
      const hint = HINTS.find((item) => item.pattern.test(issue.reason))
      if (!hint) return t('latex.other', { detail: issue.reason })
      const match = hint.pattern.exec(issue.reason)
      const params: Record<string, string> = {}
      hint.params?.forEach((name, index) => {
        params[name] = match?.[index + 1] ?? ''
      })
      return t(hint.key, params)
    }
  }
}
