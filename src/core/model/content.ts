import { parseInline, toFormulaSource } from '../math/inline'
import type { InlineNode } from './types'

/** 把单元格内容转为编辑框中的源码形态：文本 + $latex$，文本里的 $ 转义为 \$ */
export function toSource(content: InlineNode[]): string {
  let source = ''
  for (const node of content) {
    if (node.type === 'text') source += node.text.replace(/\$/g, '\\$')
    else source += toFormulaSource(node.latex, node.display === true)
  }
  return source
}

/** 把编辑框中的源码形态解析为单元格内容 */
export function parseSource(source: string): InlineNode[] {
  return parseInline(source)
}
