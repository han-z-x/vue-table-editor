import type { Cell, FormulaNode, InlineNode, TableModel } from '../model/types'
import { rowAnchors } from '../model/table'
import { renderLatexLenient } from '../math/katex'

/** 公式在输出 HTML 中的形式：KaTeX 渲染结果（默认），或只输出 LaTeX 源码 */
export type FormulaOutput = 'katex' | 'latex'

export interface ExportOptions {
  /** 输出 <table> 的 class；空字符串表示不输出 class */
  tableClass?: string
  /** 缩进的空格数；false 表示压缩为单行 */
  indent?: number | false
  /** 默认 'katex'。显示 KaTeX 渲染结果的页面需要引入 katex.min.css */
  formulaOutput?: FormulaOutput
}

const DEFAULT_INDENT = 2

/**
 * 把模型导出为 HTML。输出只取决于模型：同样的模型永远得到同样的字符串。
 * 输出只有表格结构和公式：不带样式文件，也不带内联样式（对齐只在编辑器里显示）。
 */
export function exportHtml(model: TableModel, options: ExportOptions = {}): string {
  const pretty = options.indent !== false
  const width =
    typeof options.indent === 'number' ? Math.max(0, Math.floor(options.indent)) : DEFAULT_INDENT
  const unit = pretty ? ' '.repeat(width) : ''
  const formulaOutput = options.formulaOutput ?? 'katex'
  const lines: string[] = []
  const write = (depth: number, text: string): void => {
    lines.push(unit.repeat(depth) + text)
  }

  const className = options.tableClass?.trim()
  write(0, className ? `<table class="${escapeAttribute(className)}">` : '<table>')

  const headRows = countHeadRows(model)
  const writeRows = (from: number, to: number): void => {
    for (let row = from; row < to; row++) {
      write(2, '<tr>')
      for (const loc of rowAnchors(model, row)) write(3, renderCell(loc.cell, formulaOutput))
      write(2, '</tr>')
    }
  }
  if (headRows > 0) {
    write(1, '<thead>')
    writeRows(0, headRows)
    write(1, '</thead>')
  }
  write(1, '<tbody>')
  writeRows(headRows, model.rowCount)
  write(1, '</tbody>')

  write(0, '</table>')
  return lines.join(pretty ? '\n' : '')
}

/** 开头连续的“所有单元格都是表头”的行数；全部都是表头时不单独分出 thead */
function countHeadRows(model: TableModel): number {
  let count = 0
  while (count < model.rowCount && rowAnchors(model, count).every((loc) => loc.cell.header))
    count += 1
  return count === model.rowCount ? 0 : count
}

function renderCell(cell: Cell, formulaOutput: FormulaOutput): string {
  const tag = cell.header ? 'th' : 'td'
  const attrs: string[] = []
  if (cell.scope) attrs.push(`scope="${cell.scope}"`)
  if (cell.colSpan > 1) attrs.push(`colspan="${cell.colSpan}"`)
  if (cell.rowSpan > 1) attrs.push(`rowspan="${cell.rowSpan}"`)
  return `<${tag}${attrs.length ? ` ${attrs.join(' ')}` : ''}>${renderContent(cell.content, formulaOutput)}</${tag}>`
}

function renderContent(content: InlineNode[], formulaOutput: FormulaOutput): string {
  let html = ''
  for (const node of content) {
    if (node.type === 'text') html += escapeHtml(node.text).replace(/\n/g, '<br>')
    else html += renderFormula(node, formulaOutput)
  }
  return html
}

function renderFormula(node: FormulaNode, formulaOutput: FormulaOutput): string {
  // KaTeX 的输出里带有 MathML，其中的 annotation 保留了 LaTeX 源，导出后可以原样载入
  if (formulaOutput === 'katex') return renderLatexLenient(node.latex, node.display === true)
  const latex = escapeHtml(node.latex)
  const delimiter = node.display ? '$$' : '$'
  return `<span data-latex="${escapeAttribute(node.latex)}">${delimiter}${latex}${delimiter}</span>`
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeAttribute(value: string): string {
  return escapeHtml(value).replace(/"/g, '&quot;')
}
