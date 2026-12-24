import { checkLatex } from '../math/katex'
import { createCell, normalizeContent } from '../model/table'
import type { Align, Cell, FormulaNode, InlineNode, Scope, TableModel } from '../model/types'

export type ImportWarningCode =
  | 'multiple-tables'
  | 'structure-clamped'
  | 'formatting-dropped'
  | 'nested-table-flattened'
  | 'caption-dropped'
  | 'formula-error'

export interface ImportWarning {
  code: ImportWarningCode
  message: string
}

export type ImportErrorCode = 'no-table' | 'invalid-source'

/** 载入失败；code 供宿主程序判断原因 */
export class ImportError extends Error {
  readonly code: ImportErrorCode

  constructor(code: ImportErrorCode, message: string) {
    super(message)
    this.name = 'ImportError'
    this.code = code
  }
}

export interface ImportOptions {
  /** 源码中有多个表格时载入第几个（从 0 开始），默认 0 */
  tableIndex?: number
}

export interface ImportResult {
  model: TableModel
  warnings: ImportWarning[]
}

/** 单个单元格合并范围的上限，与浏览器一致 */
const MAX_SPAN = 1000
/** 单个单元格覆盖的网格数上限，防止异常输入拖慢载入 */
const MAX_CELL_AREA = 10_000
/** 整张表格的网格数上限 */
const MAX_TABLE_CELLS = 200_000

const ELEMENT_NODE = 1
const TEXT_NODE = 3

const SCOPE_VALUES: readonly Scope[] = ['row', 'col', 'rowgroup', 'colgroup']

/** 自身独占一行的元素：进入与离开时各产生一个换行 */
const BLOCK_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'CENTER',
  'DD',
  'DETAILS',
  'DIV',
  'DL',
  'DT',
  'FIELDSET',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'FORM',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LEGEND',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'SUMMARY',
  'UL',
])

/** 带格式的行内元素：只保留文本，并给出警告 */
const FORMATTING_TAGS = new Set([
  'A',
  'B',
  'BIG',
  'CODE',
  'DEL',
  'EM',
  'FONT',
  'I',
  'INS',
  'KBD',
  'MARK',
  'S',
  'SAMP',
  'SMALL',
  'STRIKE',
  'STRONG',
  'SUB',
  'SUP',
  'U',
  'VAR',
])

/** 内容整体忽略的元素 */
const SKIPPED_TAGS = new Set([
  'AUDIO',
  'CANVAS',
  'EMBED',
  'IFRAME',
  'MATH',
  'NOSCRIPT',
  'OBJECT',
  'PICTURE',
  'SCRIPT',
  'STYLE',
  'SVG',
  'TEMPLATE',
  'VIDEO',
])

const DEFAULT_MESSAGES: Record<ImportWarningCode, string> = {
  'multiple-tables': '检测到多个表格，已载入第一个',
  'structure-clamped': '存在越界或位置重叠的合并单元格，已自动修正',
  'formatting-dropped': '单元格内的格式标签（加粗、链接等）已转为纯文本',
  'nested-table-flattened': '单元格内的嵌套表格已转为纯文本',
  'caption-dropped': '表格标题（caption）已忽略',
  'formula-error':
    '存在有问题的公式：无法识别的已忽略，语法错误的已保留原始 LaTeX，可在编辑器里修正',
}

/** 同一种警告只报告一次 */
class WarningBag {
  private readonly codes = new Set<ImportWarningCode>()
  readonly list: ImportWarning[] = []

  add(code: ImportWarningCode, message: string = DEFAULT_MESSAGES[code]): void {
    if (this.codes.has(code)) return
    this.codes.add(code)
    this.list.push({ code, message })
  }
}

interface Placement {
  row: number
  col: number
  rows: number
  cols: number
  header: boolean
  scope?: Scope
  align?: Align
  content: InlineNode[]
}

/**
 * 解析 HTML 表格。解析结果与浏览器渲染该表格时的网格一致：
 * 位置重叠的单元格右移，行数不足时补行，列数以最宽的行为准。
 */
export function importHtml(html: string, options: ImportOptions = {}): ImportResult {
  const warnings = new WarningBag()
  const parsed = new DOMParser().parseFromString(typeof html === 'string' ? html : '', 'text/html')
  const tables = Array.from(parsed.querySelectorAll('table')).filter(
    (table) => !table.parentElement?.closest('table'),
  )

  const requested = options.tableIndex
  const tableIndex =
    typeof requested === 'number' && Number.isInteger(requested) && requested >= 0 ? requested : 0
  const table = tables[tableIndex]
  if (!table) {
    throw new ImportError(
      'no-table',
      tables.length > 0
        ? `未找到第 ${tableIndex + 1} 个表格（共 ${tables.length} 个）`
        : '未找到表格',
    )
  }

  if (tables.length > 1) {
    warnings.add('multiple-tables', `检测到 ${tables.length} 个表格，已载入第 ${tableIndex + 1} 个`)
  }
  if (Array.from(table.children).some((child) => child.tagName === 'CAPTION')) {
    warnings.add('caption-dropped')
  }

  const occupied = new Set<string>()
  const placements: Placement[] = []
  let maxRow = 0
  let maxCol = 0

  Array.from(table.rows).forEach((tr, row) => {
    let col = 0
    for (const element of Array.from(tr.cells)) {
      const rows = clampSpan(element.getAttribute('rowspan'), warnings)
      const cols = clampSpan(element.getAttribute('colspan'), warnings)
      const limitedCols =
        rows * cols > MAX_CELL_AREA ? Math.max(1, Math.floor(MAX_CELL_AREA / rows)) : cols
      if (limitedCols !== cols) warnings.add('structure-clamped')

      // 上方 rowspan 单元格占住的位置：光标自然右移，这是表格的正常排布
      while (occupied.has(`${row}:${col}`)) col += 1
      // 整个矩形放不下（与已有单元格冲突）：继续右移，并报告已修正
      while (!isFree(occupied, row, col, rows, limitedCols)) {
        col += 1
        warnings.add('structure-clamped')
      }
      for (let r = row; r < row + rows; r++) {
        for (let c = col; c < col + limitedCols; c++) occupied.add(`${r}:${c}`)
      }
      maxRow = Math.max(maxRow, row + rows)
      maxCol = Math.max(maxCol, col + limitedCols)
      placements.push({
        row,
        col,
        rows,
        cols: limitedCols,
        ...readCell(element, warnings),
      })
      col += limitedCols
    }
  })

  const rowCount = Math.max(table.rows.length, maxRow)
  const colCount = Math.max(1, maxCol)
  if (rowCount * colCount > MAX_TABLE_CELLS) {
    throw new ImportError(
      'invalid-source',
      `表格规模过大（${rowCount} 行 × ${colCount} 列），无法载入`,
    )
  }

  // 先放锚点，再把未被覆盖的位置补成空单元格
  const cells: (Cell | null)[][] = Array.from({ length: rowCount }, () =>
    new Array<Cell | null>(colCount).fill(null),
  )
  for (const item of placements) {
    cells[item.row][item.col] = createCell({
      rowSpan: item.rows,
      colSpan: item.cols,
      header: item.header,
      scope: item.scope,
      align: item.align,
      content: item.content,
    })
  }
  // occupied 记录了被合并单元格覆盖的位置，这些位置不补空单元格
  for (let row = 0; row < rowCount; row++) {
    for (let col = 0; col < colCount; col++) {
      if (!cells[row][col] && !occupied.has(`${row}:${col}`)) cells[row][col] = createCell()
    }
  }
  return { model: { rowCount, colCount, cells }, warnings: warnings.list }
}

function isFree(
  occupied: Set<string>,
  row: number,
  col: number,
  rows: number,
  cols: number,
): boolean {
  for (let r = row; r < row + rows; r++) {
    for (let c = col; c < col + cols; c++) {
      if (occupied.has(`${r}:${c}`)) return false
    }
  }
  return true
}

/** rowspan / colspan：非法或非正数按 1 处理，超过上限时截断 */
function clampSpan(raw: string | null, warnings: WarningBag): number {
  const parsed = Number.parseInt(raw ?? '', 10)
  const value = Number.isFinite(parsed) && parsed >= 1 ? parsed : 1
  const limited = Math.min(value, MAX_SPAN)
  if (raw !== null && limited !== parsed) warnings.add('structure-clamped')
  return limited
}

function readCell(
  element: HTMLTableCellElement,
  warnings: WarningBag,
): Omit<Placement, 'row' | 'col' | 'rows' | 'cols'> {
  const scopeValue = (element.getAttribute('scope') ?? '').toLowerCase()
  return {
    header: element.tagName === 'TH',
    scope: SCOPE_VALUES.find((value) => value === scopeValue),
    align: readAlign(element),
    content: extractContent(element, warnings),
  }
}

function readAlign(element: HTMLElement): Align | undefined {
  const value = (element.style?.textAlign || element.getAttribute('align') || '').toLowerCase()
  return value === 'left' || value === 'center' || value === 'right' ? value : undefined
}

/** 公式相关的元素：已渲染的 KaTeX 标记、语法错误的占位元素，或带 data-latex 的占位元素 */
function isFormulaElement(element: Element): boolean {
  return (
    element.classList.contains('katex') ||
    element.classList.contains('katex-error') ||
    element.hasAttribute('data-latex')
  )
}

/** 取出公式元素里的 LaTeX 源 */
function readLatex(element: Element): string {
  if (element.hasAttribute('data-latex')) return element.getAttribute('data-latex') ?? ''
  if (element.classList.contains('katex-error')) {
    // 语法错误时 KaTeX 不输出 MathML，只把原始 LaTeX 作为文字显示出来
    return element.textContent ?? ''
  }
  return element.querySelector('annotation[encoding="application/x-tex"]')?.textContent ?? ''
}

function readFormula(element: Element): FormulaNode | null {
  const latex = readLatex(element)
  if (!latex.trim()) return null
  const display = element.classList.contains('katex-display') || !!element.closest('.katex-display')
  return display ? { type: 'formula', latex, display: true } : { type: 'formula', latex }
}

function isHidden(element: HTMLElement): boolean {
  return element.hidden || element.style.display === 'none' || element.style.visibility === 'hidden'
}

/** 提取单元格内容：文本、换行与公式 */
function extractContent(root: Element, warnings: WarningBag): InlineNode[] {
  const buffer = new ContentBuffer()
  const state = { formatting: false, nested: false, math: false }
  walkChildren(root, buffer, state)
  if (state.formatting) warnings.add('formatting-dropped')
  if (state.nested) warnings.add('nested-table-flattened')
  if (state.math) warnings.add('formula-error')
  return buffer.finish()
}

function walkChildren(parent: Node, buffer: ContentBuffer, state: WalkState): void {
  for (const child of Array.from(parent.childNodes)) walkNode(child, buffer, state)
}

interface WalkState {
  formatting: boolean
  nested: boolean
  math: boolean
}

function walkNode(node: Node, buffer: ContentBuffer, state: WalkState): void {
  if (node.nodeType === TEXT_NODE) {
    buffer.addText((node.textContent ?? '').replace(/\t/g, ' '))
    return
  }
  if (node.nodeType !== ELEMENT_NODE) return

  const element = node as HTMLElement
  if (isHidden(element)) return
  const tag = element.tagName.toUpperCase()
  if (SKIPPED_TAGS.has(tag)) return

  if (isFormulaElement(element)) {
    const formula = readFormula(element)
    if (formula) buffer.addFormula(formula)
    // 有问题的公式（读不出源码，或语法有误）提示用户修正
    if (!formula || checkLatex(formula.latex)) state.math = true
    return
  }
  if (tag === 'TABLE') {
    buffer.addBreak('hard')
    flattenTable(element as HTMLTableElement, buffer)
    buffer.addBreak('hard')
    state.nested = true
    return
  }
  if (tag === 'BR') {
    buffer.addBreak('hard')
    return
  }
  if (tag === 'IMG') {
    state.formatting = true
    return
  }
  if (FORMATTING_TAGS.has(tag) || (tag === 'SPAN' && element.hasAttribute('style'))) {
    state.formatting = true
  }

  const block = BLOCK_TAGS.has(tag)
  if (block) buffer.addBreak('soft')
  walkChildren(element, buffer, state)
  if (block) buffer.addBreak('soft')
}

/** 嵌套表格转成纯文本：内层单元格以制表符分隔，行以换行分隔 */
function flattenTable(table: HTMLTableElement, buffer: ContentBuffer): void {
  Array.from(table.rows).forEach((tr, index) => {
    if (index > 0) buffer.addBreak('hard')
    const cells = Array.from(tr.cells).map((cell) =>
      (cell.textContent ?? '').replace(/\s+/g, ' ').trim(),
    )
    buffer.addText(cells.join('\t'))
  })
}

/**
 * 按浏览器规则折叠空白：连续空白并为一个空格，首尾空白去掉；
 * 块级元素之间的多个换行合并为一个，`<br>` 的换行逐个保留。
 */
class ContentBuffer {
  private readonly nodes: InlineNode[] = []
  /** 排队中的 `<br>` 换行数 */
  private pendingNewlines = 0
  /** 排队中的块级边界换行，多个合并为一个 */
  private pendingSoftBreak = false
  private pendingSpace = false

  get isEmpty(): boolean {
    return this.nodes.length === 0
  }

  addText(value: string): void {
    let text = value.replace(/[ \r\n\f]+/g, ' ')
    if (text === ' ') {
      if (!this.isEmpty && this.pendingNewlines === 0 && !this.pendingSoftBreak)
        this.pendingSpace = true
      return
    }
    if (!this.isEmpty) {
      if (this.pendingSpace) this.pushText(' ')
      this.flushBreaks()
    }
    this.pendingSpace = false
    if (this.isEmpty) text = text.replace(/^ +/, '')
    this.pushText(text)
  }

  addFormula(node: FormulaNode): void {
    if (!this.isEmpty) this.flushBreaks()
    this.nodes.push({ ...node })
  }

  addBreak(kind: 'soft' | 'hard'): void {
    if (this.isEmpty) return
    this.pendingSpace = false
    // 换行前的空格在渲染时不可见，直接去掉
    const last = this.nodes.at(-1)
    if (last?.type === 'text') last.text = last.text.replace(/ +$/, '')
    if (!last || (last.type === 'text' && !last.text)) {
      this.nodes.pop()
      return
    }
    if (kind === 'hard') {
      this.pendingNewlines += 1
      this.pendingSoftBreak = false
    } else {
      this.pendingSoftBreak = true
    }
  }

  private flushBreaks(): void {
    if (this.pendingNewlines > 0) this.pushText('\n'.repeat(this.pendingNewlines))
    else if (this.pendingSoftBreak) this.pushText('\n')
    this.pendingNewlines = 0
    this.pendingSoftBreak = false
    this.pendingSpace = false
  }

  private pushText(text: string): void {
    const last = this.nodes.at(-1)
    if (last?.type === 'text') {
      last.text += /[ \n]$/.test(last.text) ? text.replace(/^ +/, '') : text
    } else {
      this.nodes.push({ type: 'text', text })
    }
  }

  finish(): InlineNode[] {
    const last = this.nodes.at(-1)
    if (last?.type === 'text') {
      last.text = last.text.replace(/[ \n]+$/, '')
      if (!last.text) this.nodes.pop()
    }
    return normalizeContent(this.nodes)
  }
}
