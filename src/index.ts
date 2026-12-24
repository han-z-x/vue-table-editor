import './styles/index.css'

export { default as TableEditor } from './components/TableEditor.vue'
export { exportHtml } from './core/export/html'
export type { ExportOptions, FormulaOutput } from './core/export/html'
export { detectFormat, importSource } from './core/import'
export { ImportError, importHtml, importMarkdown, renderMarkdown } from './core/import'
export type {
  ImportErrorCode,
  ImportOptions,
  ImportResult,
  ImportWarning,
  ImportWarningCode,
  SourceFormat,
} from './core/import'
export { checkLatex, renderLatex } from './core/math/katex'
export type { LatexIssue, LatexRender } from './core/math/katex'
export { findFormulaTokens, parseInline, toFormulaSource } from './core/math/inline'
export type { FormulaToken } from './core/math/inline'
export type {
  Align,
  Cell,
  CellRange,
  FormulaNode,
  InlineNode,
  Scope,
  TableModel,
  TextNode,
} from './core/model/types'
export type { EditorCommand } from './composables/useTableEditor'
/** 切换界面语言。页面上所有编辑器共用一种语言。 */
export { setLocale } from './core/i18n'
export type { Locale } from './core/i18n'
export type {
  ChangeCause,
  ChangePayload,
  ErrorPayload,
  FullscreenChangePayload,
  SelectionChangePayload,
} from './composables/useTableEditor'
export type {
  FormulaIssue,
  LoadPayload,
  TableEditorExpose,
  TableEditorProps,
  ToolbarConfig,
} from './types/public'
