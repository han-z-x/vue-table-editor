import { importHtml } from './html'
import type { ImportOptions, ImportResult } from './html'
import { importMarkdown } from './markdown'

export type SourceFormat = 'auto' | 'markdown' | 'html'

/** 识别源码格式：去掉 DOCTYPE 与注释后以 `<` 开头的按 HTML，否则按 Markdown */
export function detectFormat(source: string): 'html' | 'markdown' {
  const stripped = source.replace(/^(?:\s|<!doctype[^>]*>|<!--[\s\S]*?-->)*/i, '')
  return stripped.startsWith('<') ? 'html' : 'markdown'
}

/**
 * 载入 Markdown 或 HTML 源码中的表格。
 * Markdown 先渲染为 HTML，再复用 HTML 的载入规则，两条路径只有一套解析逻辑。
 */
export function importSource(
  source: string,
  format: SourceFormat = 'auto',
  options: ImportOptions = {},
): ImportResult {
  const resolved = format === 'auto' ? detectFormat(source) : format
  return resolved === 'html' ? importHtml(source, options) : importMarkdown(source, options)
}

export { ImportError, importHtml } from './html'
export { importMarkdown, renderMarkdown } from './markdown'
export type {
  ImportErrorCode,
  ImportOptions,
  ImportResult,
  ImportWarning,
  ImportWarningCode,
} from './html'
