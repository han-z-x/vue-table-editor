import MarkdownIt from 'markdown-it'
import * as katexPluginModule from '@vscode/markdown-it-katex'
import { importHtml } from './html'
import type { ImportOptions, ImportResult } from './html'

type MarkdownKatexPlugin = typeof import('@vscode/markdown-it-katex').default

/**
 * 取得公式插件函数本身。这个包是 CommonJS 产物，函数挂在 exports.default 上；
 * 打包器与 Node 对它的默认导出处理不一样，这里统一兼容两种形态。
 */
function resolveKatexPlugin(module: unknown): MarkdownKatexPlugin {
  const candidate = (module as { default?: unknown }).default ?? module
  const plugin =
    typeof candidate === 'function' ? candidate : (candidate as { default?: unknown }).default
  if (typeof plugin !== 'function') throw new Error('无法加载 Markdown 公式插件')
  return plugin as MarkdownKatexPlugin
}

// 允许内联 HTML（例如单元格里的 <br>）；载入时只提取文本，原始标签不会透传
// 公式插件把 $…$ 与 $$…$$ 渲染成 KaTeX 标记，并保护其中的 _ 和 * 不被当作 Markdown 语法
const renderer = new MarkdownIt({ html: true, linkify: false, typographer: false }).use(
  resolveKatexPlugin(katexPluginModule),
  // 语法错误的公式不中断整篇载入，交给导入器识别为出错的公式
  { throwOnError: false },
)

/** 把 Markdown 渲染为 HTML */
export function renderMarkdown(source: string): string {
  return renderer.render(source)
}

/** 载入 Markdown 源码中的表格 */
export function importMarkdown(source: string, options: ImportOptions = {}): ImportResult {
  return importHtml(renderMarkdown(source), options)
}
