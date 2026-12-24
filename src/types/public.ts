import type {
  ChangePayload,
  ErrorPayload,
  FormulaIssue,
  FullscreenChangePayload,
  LoadPayload,
  SelectionChangePayload,
} from '../composables/useTableEditor'
import type { FormulaOutput } from '../core/export/html'
import type { SourceFormat } from '../core/import'
import type { Locale } from '../core/i18n'
import type { TableModel } from '../core/model/types'

/** 工具栏分组显隐。省略的分组默认显示。 */
export interface ToolbarConfig {
  /** 撤销、重做 */
  history?: boolean
  /** “行”菜单：插入行、删除行、上移、下移 */
  rows?: boolean
  /** “列”菜单：插入列、删除列、左移、右移 */
  cols?: boolean
  /** 合并、拆分单元格 */
  merge?: boolean
  /** 对齐菜单、表头开关 */
  align?: boolean
  /** 插入公式 */
  formula?: boolean
  /** 清空内容 */
  clear?: boolean
  /** 全屏开关 */
  fullscreen?: boolean
}

export interface TableEditorProps {
  /** Markdown 或 HTML 源码；变化时重新载入 */
  source?: string
  /** 源码格式，默认 'auto' */
  format?: SourceFormat
  /** 源码中有多个表格时载入第几个（从 0 开始），默认 0 */
  tableIndex?: number
  /** 只读，默认 false */
  readonly?: boolean
  /** 工具栏：true 全部显示，false 隐藏，或传入分组配置；默认 true */
  toolbar?: boolean | ToolbarConfig
  /** 输出 <table> 的 class；空字符串表示不输出；默认 'te-table' */
  tableClass?: string
  /** 公式在输出 HTML 中的形式，默认 'katex'（显示结果的页面需引入 katex.min.css） */
  formulaOutput?: FormulaOutput
  /** 输出 HTML 的缩进空格数；false 表示单行；默认 2 */
  outputIndent?: number | false
  /** 历史记录条数上限，默认 100 */
  historyLimit?: number
  /** 源码为空时的默认行数、列数，默认 3、3 */
  emptyRows?: number
  emptyCols?: number
  /**
   * 界面语言，默认 'zh-CN'。
   * 语言是整个页面共用的：页面上有多个编辑器时，以最后设置的为准。
   */
  locale?: Locale
}

/** 通过模板 ref 拿到的方法 */
export interface TableEditorExpose {
  /** 当前表格的 HTML */
  getHtml(): string
  /** 当前模型的只读快照 */
  getTable(): TableModel
  /** 找出语法有误的公式 */
  validate(): FormulaIssue[]
  /** 重新载入；失败时返回 null 并触发 error 事件 */
  load(
    source: string | null | undefined,
    format?: SourceFormat,
    tableIndex?: number,
  ): LoadPayload | null
  undo(): boolean
  redo(): boolean
  /** 是否有可撤销的记录 */
  canUndo(): boolean
  canRedo(): boolean
  clearHistory(): void
  focus(): void
  selectCell(row: number, col: number): void
  selectAll(): void
  /**
   * 进入全屏，返回当前是否处于全屏。
   * 浏览器只允许在点击等用户操作中进入全屏，所以要在事件处理函数里直接调用。
   */
  enterFullscreen(): Promise<boolean>
  /** 退出全屏 */
  exitFullscreen(): void
  /** 在全屏与普通显示之间切换，返回当前是否处于全屏 */
  toggleFullscreen(): Promise<boolean>
  /** 当前是否处于全屏 */
  isFullscreen(): boolean
}

export type {
  ChangePayload,
  ErrorPayload,
  FormulaIssue,
  FormulaOutput,
  FullscreenChangePayload,
  LoadPayload,
  Locale,
  SelectionChangePayload,
  SourceFormat,
  TableModel,
}
