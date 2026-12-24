import {
  computed,
  getCurrentScope,
  inject,
  nextTick,
  onScopeDispose,
  reactive,
  shallowRef,
  toRaw,
  watch,
  watchEffect,
  type InjectionKey,
} from 'vue'
import { exportHtml, type ExportOptions, type FormulaOutput } from '../core/export/html'
import { t } from '../core/i18n'
import { latexIssueText } from '../core/i18n/latex'
import { importSource, ImportError, type SourceFormat } from '../core/import'
import type { ImportErrorCode, ImportResult, ImportWarning } from '../core/import/html'
import { parseSource, toSource } from '../core/model/content'
import {
  cellAt,
  cellsInRange,
  contentEquals,
  createTable,
  findCell,
  listCells,
  toPositiveInt,
  validateInvariants,
} from '../core/model/table'
import type {
  Align,
  CellRange,
  InlineNode,
  LocatedCell,
  Pos,
  TableModel,
} from '../core/model/types'
import {
  findFormulaAt,
  findFormulaTokens,
  spliceFormula,
  type FormulaToken,
} from '../core/math/inline'
import { checkLatex } from '../core/math/katex'
import { clearContents, setCellContent } from '../core/ops/content'
import { deleteCols, insertCols } from '../core/ops/cols'
import { deleteRows, insertRows } from '../core/ops/rows'
import { checkMerge, mergeCells, type MergeBlock } from '../core/ops/merge'
import { mergedCellsInRange, splitCells } from '../core/ops/split'
import { setAlign, setHeader } from '../core/ops/format'
import { canMoveCols, canMoveRows, moveCols, moveRows, type MoveOffset } from '../core/ops/move'
import {
  CELLS_MIME,
  gridFromHtml,
  gridFromRange,
  gridFromText,
  gridToText,
  parseGrid,
  pasteGrid,
  serializeGrid,
  type CellGrid,
} from '../core/ops/clipboard'
import {
  clampSelection,
  colLabel,
  extendSelection,
  firstCell,
  getRange,
  moveActive,
  moveToEdge,
  rangeLabel,
  sameSelection,
  selectAll,
  selectCell,
  selectCols,
  selectRows,
  tabMove,
} from '../core/selection'
import type { Direction, SelectionState } from '../core/selection'

/** 会改变模型的操作。每次执行产生一条历史记录。 */
export type EditorCommand =
  | { type: 'insertRows'; index: number; count: number }
  | { type: 'deleteRows'; startRow: number; endRow: number }
  | { type: 'insertCols'; index: number; count: number }
  | { type: 'deleteCols'; startCol: number; endCol: number }
  | { type: 'setCellContent'; cellId: string; content: InlineNode[] }
  | { type: 'clearContents'; range: CellRange }
  | { type: 'mergeCells'; range: CellRange }
  | { type: 'splitCells'; range: CellRange }
  | { type: 'setAlign'; range: CellRange; align: Align | null }
  | { type: 'setHeader'; range: CellRange; header: boolean }
  | { type: 'moveRows'; startRow: number; endRow: number; offset: MoveOffset }
  | { type: 'moveCols'; startCol: number; endCol: number; offset: MoveOffset }
  | { type: 'pasteCells'; row: number; col: number; grid: CellGrid }

/** change 事件里的变更来源 */
export type ChangeCause = EditorCommand | { type: 'undo' } | { type: 'redo' }

/** 提交编辑后光标的去向 */
export type EditorMove = 'stay' | 'up' | 'down' | 'left' | 'right' | 'tabNext' | 'tabPrev'

type DragMode = 'cells' | 'rows' | 'cols' | null

export interface TableEditorSettings {
  readonly?: boolean
  historyLimit?: number
  emptyRows?: number
  emptyCols?: number
  tableClass?: string
  formulaOutput?: FormulaOutput
  outputIndent?: number | false
}

export interface ChangePayload {
  html: string
  model: TableModel
  command: ChangeCause
}

export interface LoadPayload {
  rowCount: number
  colCount: number
  warnings: ImportWarning[]
}

export interface ErrorPayload {
  code: ImportErrorCode
  message: string
}

/** selection-change 事件的参数 */
export interface SelectionChangePayload {
  /** 选区范围（始终完整包含其中的合并单元格） */
  range: CellRange
  /** 活动单元格的锚点坐标 */
  activeCell: { row: number; col: number }
}

/** fullscreen-change 事件的参数 */
export interface FullscreenChangePayload {
  fullscreen: boolean
}

export interface TableEditorEvents {
  onChange?: (payload: ChangePayload) => void
  onLoad?: (payload: LoadPayload) => void
  onError?: (payload: ErrorPayload) => void
  onSelectionChange?: (payload: SelectionChangePayload) => void
  onFullscreenChange?: (payload: FullscreenChangePayload) => void
}

/** 右键菜单的目标 */
export type ContextTarget =
  | { kind: 'cell'; row: number; col: number; formulaIndex: number | null }
  | { kind: 'row'; row: number }
  | { kind: 'col'; col: number }

/** 右键菜单的状态。打开期间不变，关闭后置回 null。 */
export interface ContextMenuState {
  x: number
  y: number
  target: ContextTarget
}

export interface EditingState {
  cellId: string
  /** 编辑框中的源码形态 */
  source: string
  /** 进入编辑态时的光标行为 */
  init: 'selectAll' | 'end'
}

export interface ToastMessage {
  id: number
  text: string
  actionLabel?: string
  onAction?: () => void
}

/** 公式弹窗的状态。弹窗打开期间不变，关闭后置回 null。 */
export interface FormulaDialogState {
  mode: 'insert' | 'edit'
  cellId: string
  /** 弹窗里的初始内容：edit 时是被编辑公式的 LaTeX，insert 时为空 */
  latex: string
  /** 是否为独占一行的公式 */
  display: boolean
  /** edit：被编辑的公式在源码中的范围 */
  target: { start: number; end: number } | null
  /**
   * 打开弹窗时编辑框的选区。insert 模式下是插入位置或被替换的文字；
   * 取消时把光标恢复到这里。
   */
  range: { start: number; end: number }
  /**
   * 打开弹窗时单元格原本不在编辑态。关闭弹窗后直接退出编辑态，
   * 让用户看到渲染好的公式，而不是源码。
   */
  holdEditing: boolean
}

/** 语法有误的公式 */
export interface FormulaIssue {
  cellId: string
  row: number
  col: number
  latex: string
  message: string
}

interface Snapshot {
  model: TableModel
  selection: SelectionState
}

export const TableEditorKey: InjectionKey<TableEditorContext> = Symbol('table-editor')

/** 子组件用它取得编辑器上下文；脱离 TableEditor 使用时立即报错 */
export function useEditorContext(component: string): TableEditorContext {
  const context = inject(TableEditorKey)
  if (!context) throw new Error(`${component} 必须放在 TableEditor 内使用`)
  return context
}

const ARROW_KEYS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
}

const TOAST_DURATION = 3000

/**
 * 表格编辑器的状态与交互逻辑。模型不可变：每个操作生成新模型，
 * 界面与 HTML 输出都由模型派生。
 */
export function useTableEditor(
  getSettings: () => TableEditorSettings,
  events: TableEditorEvents = {},
) {
  const initial = getSettings()
  const model = shallowRef<TableModel>(
    createTable(toPositiveInt(initial.emptyRows, 3), toPositiveInt(initial.emptyCols, 3)),
  )
  const selection = shallowRef<SelectionState>(firstCell(model.value))
  /** 选区内单元格的 id。用响应式 Set，成员变化时只有相关单元格会重新渲染 */
  const selectedIds = reactive(new Set<string>())
  const editing = shallowRef<EditingState | null>(null)
  const toast = shallowRef<ToastMessage | null>(null)
  const loadError = shallowRef<ErrorPayload | null>(null)
  const undoStack = shallowRef<Snapshot[]>([])
  const redoStack = shallowRef<Snapshot[]>([])
  const gridEl = shallowRef<HTMLElement | null>(null)
  /** 编辑器的根元素：全屏时由它占满屏幕 */
  const rootEl = shallowRef<HTMLElement | null>(null)
  const isFullscreen = shallowRef(false)
  const dragMode = shallowRef<DragMode>(null)
  const formulaDialog = shallowRef<FormulaDialogState | null>(null)
  /** 编辑框里的选区；光标时起止相同 */
  const editorCaret = shallowRef<{ start: number; end: number } | null>(null)
  /** 请求把编辑框的光标移到指定位置（公式弹窗关闭后使用） */
  const caretRequest = shallowRef<{
    cellId: string
    at: number
    end: number
    seq: number
  } | null>(null)
  /** 鼠标按下时点中的公式，等到 click 事件再打开弹窗 */
  let formulaClick: { cellId: string; index: number } | null = null
  let caretSeq = 0
  let toastTimer: ReturnType<typeof setTimeout> | undefined
  let toastSeq = 0

  // ---------- 派生状态 ----------
  const isReadonly = computed(() => getSettings().readonly === true)
  const canEdit = computed(() => !isReadonly.value && !loadError.value)
  const range = computed<CellRange>(() => getRange(model.value, selection.value))
  const activeCell = computed<LocatedCell | null>(() => cellAt(model.value, selection.value.anchor))
  const activeId = computed<string | null>(() => activeCell.value?.cell.id ?? null)
  const editingId = computed<string | null>(() => editing.value?.cellId ?? null)
  const rowCount = computed(() => model.value.rowCount)
  const colCount = computed(() => model.value.colCount)
  const rangeText = computed(() => rangeLabel(range.value, selection.value.mode))
  const selectedCells = computed(() => cellsInRange(model.value, range.value))
  const selectedCount = computed(() => selectedCells.value.length)
  const canUndo = computed(() => undoStack.value.length > 0)
  const canRedo = computed(() => redoStack.value.length > 0)
  const canDeleteRows = computed(
    () => canEdit.value && range.value.endRow - range.value.startRow + 1 < rowCount.value,
  )
  const canDeleteCols = computed(
    () => canEdit.value && range.value.endCol - range.value.startCol + 1 < colCount.value,
  )
  const canClear = computed(
    () => canEdit.value && selectedCells.value.some((loc) => loc.cell.content.length > 0),
  )
  /** 选区不能合并的原因；可以合并时为 null */
  const mergeBlock = computed<MergeBlock>(() => checkMerge(model.value, range.value))
  const canMerge = computed(() => canEdit.value && mergeBlock.value === null)
  const canSplit = computed(
    () => canEdit.value && mergedCellsInRange(model.value, range.value).length > 0,
  )
  /** 编辑框的光标所在的公式；有值时工具栏的“插入公式”变为“编辑公式” */
  const editingFormula = computed<FormulaToken | null>(() => formulaInEditor())

  // ---------- 对齐、表头、移动行列、剪贴板、右键菜单 ----------
  /** 选中的行（列）能否整体上移 / 下移（左移 / 右移）一位 */
  const canMoveRowsUp = computed(() =>
    canEdit.value ? canMoveRows(model.value, range.value.startRow, range.value.endRow, -1) : false,
  )
  const canMoveRowsDown = computed(() =>
    canEdit.value ? canMoveRows(model.value, range.value.startRow, range.value.endRow, 1) : false,
  )
  const canMoveColsLeft = computed(() =>
    canEdit.value ? canMoveCols(model.value, range.value.startCol, range.value.endCol, -1) : false,
  )
  const canMoveColsRight = computed(() =>
    canEdit.value ? canMoveCols(model.value, range.value.startCol, range.value.endCol, 1) : false,
  )
  /** 选区内全部单元格共用的对齐；各不相同或都没有设置时为 null */
  const selectionAlign = computed<Align | null>(() => {
    let align: Align | null | undefined
    for (const { cell } of selectedCells.value) {
      if (align === undefined) align = cell.align ?? null
      else if ((cell.align ?? null) !== align) return null
    }
    return align ?? null
  })
  /** 选区内是否有设置了对齐的单元格（决定“清除对齐”是否可用） */
  const selectionHasAlign = computed(() => selectedCells.value.some((loc) => loc.cell.align))
  /** 选区内的单元格是否全部是表头 */
  const selectionAllHeader = computed(() => {
    const cells = selectedCells.value
    return cells.length > 0 && cells.every((loc) => loc.cell.header)
  })
  /** 右键菜单的状态；为 null 时菜单关闭 */
  const contextMenu = shallowRef<ContextMenuState | null>(null)

  watch(() => selection.value, notifySelectionChange)
  watch(model, () => {
    // 行列可能已被删除，菜单项的目标不再可信
    contextMenu.value = null
  })

  watchEffect(() => {
    const ids = new Set(selectedCells.value.map((loc) => loc.cell.id))
    const current: Set<string> = toRaw(selectedIds)
    for (const id of Array.from(current)) {
      if (!ids.has(id)) selectedIds.delete(id)
    }
    for (const id of ids) {
      if (!current.has(id)) selectedIds.add(id)
    }
  })

  // ---------- 输出 ----------
  function getExportOptions(): ExportOptions {
    const settings = getSettings()
    return {
      tableClass: settings.tableClass,
      indent: settings.outputIndent,
      formulaOutput: settings.formulaOutput,
    }
  }

  function getHtml(): string {
    return exportHtml(model.value, getExportOptions())
  }

  function getTable(): TableModel {
    return model.value
  }

  function notifyChange(command: ChangeCause): void {
    events.onChange?.({
      html: exportHtml(model.value, getExportOptions()),
      model: model.value,
      command,
    })
  }

  // ---------- 命令与历史 ----------
  function apply(current: TableModel, command: EditorCommand): TableModel {
    switch (command.type) {
      case 'insertRows':
        return insertRows(current, command.index, command.count)
      case 'deleteRows':
        return deleteRows(current, command.startRow, command.endRow)
      case 'insertCols':
        return insertCols(current, command.index, command.count)
      case 'deleteCols':
        return deleteCols(current, command.startCol, command.endCol)
      case 'setCellContent':
        return setCellContent(current, command.cellId, command.content)
      case 'clearContents':
        return clearContents(current, command.range)
      case 'mergeCells':
        return mergeCells(current, command.range) ?? current
      case 'splitCells':
        return splitCells(current, command.range) ?? current
      case 'setAlign':
        return setAlign(current, command.range, command.align) ?? current
      case 'setHeader':
        return setHeader(current, command.range, command.header) ?? current
      case 'moveRows':
        return moveRows(current, command.startRow, command.endRow, command.offset) ?? current
      case 'moveCols':
        return moveCols(current, command.startCol, command.endCol, command.offset) ?? current
      case 'pasteCells':
        return pasteGrid(current, { row: command.row, col: command.col }, command.grid) ?? current
    }
  }

  /** 命令执行后的选区。current 是执行前的模型。 */
  function selectionAfter(
    command: EditorCommand,
    current: TableModel,
    next: TableModel,
  ): SelectionState {
    switch (command.type) {
      case 'insertRows':
        return selectRows(next, command.index, command.index + command.count - 1)
      case 'deleteRows': {
        const last = next.rowCount - 1
        return selectRows(next, Math.min(command.startRow, last), Math.min(command.endRow, last))
      }
      case 'insertCols':
        return selectCols(next, command.index, command.index + command.count - 1)
      case 'deleteCols': {
        const last = next.colCount - 1
        return selectCols(next, Math.min(command.startCol, last), Math.min(command.endCol, last))
      }
      case 'mergeCells': {
        // 活动单元格为新单元格，选区即它的覆盖范围
        const merged = cellAt(next, {
          row: Math.min(command.range.startRow, command.range.endRow),
          col: Math.min(command.range.startCol, command.range.endCol),
        })
        return merged ? selectCell(merged) : clampSelection(next, selection.value)
      }
      case 'splitCells': {
        // 选区为被拆分的单元格原来的覆盖范围，方便再次合并
        const targets = mergedCellsInRange(current, command.range)
        if (!targets.length) return clampSelection(next, selection.value)
        return {
          mode: 'cells',
          anchor: {
            row: Math.min(...targets.map((loc) => loc.row)),
            col: Math.min(...targets.map((loc) => loc.col)),
          },
          focus: {
            row: Math.max(...targets.map((loc) => loc.row + loc.cell.rowSpan - 1)),
            col: Math.max(...targets.map((loc) => loc.col + loc.cell.colSpan - 1)),
          },
        }
      }
      case 'moveRows': {
        // 选区保持原来的形状，跟随移动的行平移
        const current = selection.value
        const shift = (pos: Pos): Pos => ({ row: pos.row + command.offset, col: pos.col })
        return { ...current, anchor: shift(current.anchor), focus: shift(current.focus) }
      }
      case 'moveCols': {
        const current = selection.value
        const shift = (pos: Pos): Pos => ({ row: pos.row, col: pos.col + command.offset })
        return { ...current, anchor: shift(current.anchor), focus: shift(current.focus) }
      }
      case 'pasteCells': {
        // 选区为粘贴出来的区域（超出表格的部分已被丢弃）
        const rows = Math.max(command.grid.length, 1)
        const cols = Math.max(1, ...command.grid.map((line) => line.length))
        return {
          mode: 'cells',
          anchor: { row: command.row, col: command.col },
          focus: {
            row: Math.min(command.row + rows - 1, next.rowCount - 1),
            col: Math.min(command.col + cols - 1, next.colCount - 1),
          },
        }
      }
      default:
        return clampSelection(next, selection.value)
    }
  }

  function execute(command: EditorCommand): boolean {
    const current = model.value
    const next = apply(current, command)
    if (next === current) return false
    if (import.meta.env.DEV) {
      const errors = validateInvariants(next)
      if (errors.length) console.error('[table-editor] 操作后的模型违反了不变量', errors)
    }
    pushUndo({ model: current, selection: selection.value })
    model.value = next
    // 选区没有变化时保留原对象：不触发表格重新渲染，也不触发 selection-change
    const after = selectionAfter(command, current, next)
    if (!sameSelection(after, selection.value)) selection.value = after
    notifyChange(command)
    return true
  }

  function pushUndo(snapshot: Snapshot): void {
    const stack = undoStack.value.concat(snapshot)
    const limit = toPositiveInt(getSettings().historyLimit, 100)
    if (stack.length > limit) stack.splice(0, stack.length - limit)
    undoStack.value = stack
    redoStack.value = []
  }

  function restore(snapshot: Snapshot, cause: 'undo' | 'redo'): void {
    model.value = snapshot.model
    selection.value = snapshot.selection
    notifyChange({ type: cause })
  }

  function undo(): boolean {
    if (editing.value) commitEditing('stay')
    const previous = undoStack.value.at(-1)
    if (!previous) return false
    undoStack.value = undoStack.value.slice(0, -1)
    redoStack.value = redoStack.value.concat({
      model: model.value,
      selection: selection.value,
    })
    restore(previous, 'undo')
    return true
  }

  function redo(): boolean {
    if (editing.value) commitEditing('stay')
    const next = redoStack.value.at(-1)
    if (!next) return false
    redoStack.value = redoStack.value.slice(0, -1)
    undoStack.value = undoStack.value.concat({
      model: model.value,
      selection: selection.value,
    })
    restore(next, 'redo')
    return true
  }

  function clearHistory(): void {
    undoStack.value = []
    redoStack.value = []
  }

  // ---------- 行列操作 ----------
  function insertRowsWhere(where: 'above' | 'below'): boolean {
    if (!canEdit.value) return false
    commitEditing('stay')
    const current = range.value
    const count = current.endRow - current.startRow + 1
    return execute({
      type: 'insertRows',
      index: where === 'above' ? current.startRow : current.endRow + 1,
      count,
    })
  }

  function removeRows(): boolean {
    if (!canDeleteRows.value) return false
    commitEditing('stay')
    const current = range.value
    const count = current.endRow - current.startRow + 1
    const done = execute({ type: 'deleteRows', startRow: current.startRow, endRow: current.endRow })
    if (done) showToast(t('toast.rowsDeleted', { count }), t('toast.undo'), undo)
    return done
  }

  function insertColsWhere(where: 'left' | 'right'): boolean {
    if (!canEdit.value) return false
    commitEditing('stay')
    const current = range.value
    const count = current.endCol - current.startCol + 1
    return execute({
      type: 'insertCols',
      index: where === 'left' ? current.startCol : current.endCol + 1,
      count,
    })
  }

  function removeCols(): boolean {
    if (!canDeleteCols.value) return false
    commitEditing('stay')
    const current = range.value
    const count = current.endCol - current.startCol + 1
    const done = execute({ type: 'deleteCols', startCol: current.startCol, endCol: current.endCol })
    if (done) showToast(t('toast.colsDeleted', { count }), t('toast.undo'), undo)
    return done
  }

  function clearSelected(): boolean {
    if (!canClear.value) return false
    commitEditing('stay')
    return execute({ type: 'clearContents', range: range.value })
  }

  // ---------- 合并与拆分 ----------
  /** 合并选区内的单元格；不能合并时提示原因 */
  function mergeSelected(): boolean {
    if (!canEdit.value) return false
    if (mergeBlock.value === 'fewer-than-two') {
      showToast(t('merge.needSelection'))
      return false
    }
    if (mergeBlock.value) {
      showToast(t('merge.blocked'))
      return false
    }
    commitEditing('stay')
    return execute({ type: 'mergeCells', range: range.value })
  }

  /** 拆分选区内的合并单元格 */
  function splitSelected(): boolean {
    if (!canSplit.value) return false
    commitEditing('stay')
    return execute({ type: 'splitCells', range: range.value })
  }

  // ---------- 对齐与表头 ----------
  /** 设置选区内单元格的对齐；align 为 null 表示清除 */
  function alignSelected(align: Align | null): boolean {
    if (!canEdit.value) return false
    commitEditing('stay')
    return execute({ type: 'setAlign', range: range.value, align })
  }

  /** 把选区内的单元格设为表头，或取消表头 */
  function setHeaderSelected(header: boolean): boolean {
    if (!canEdit.value) return false
    commitEditing('stay')
    return execute({ type: 'setHeader', range: range.value, header })
  }

  // ---------- 移动行列 ----------
  /** 把选中的行整体上移（offset 为 -1）或下移（为 1）一位 */
  function moveRowsBy(offset: MoveOffset): boolean {
    if (!canEdit.value) return false
    const { startRow, endRow } = range.value
    // 已在表格边缘：静默忽略
    if (offset < 0 ? startRow < 1 : endRow >= rowCount.value - 1) return false
    commitEditing('stay')
    if (!canMoveRows(model.value, startRow, endRow, offset)) {
      showToast(t('toast.moveRowsBlocked'))
      return false
    }
    return execute({ type: 'moveRows', startRow, endRow, offset })
  }

  /** 把选中的列整体左移（offset 为 -1）或右移（为 1）一位 */
  function moveColsBy(offset: MoveOffset): boolean {
    if (!canEdit.value) return false
    const { startCol, endCol } = range.value
    if (offset < 0 ? startCol < 1 : endCol >= colCount.value - 1) return false
    commitEditing('stay')
    if (!canMoveCols(model.value, startCol, endCol, offset)) {
      showToast(t('toast.moveColsBlocked'))
      return false
    }
    return execute({ type: 'moveCols', startCol, endCol, offset })
  }

  // ---------- 剪贴板 ----------
  /** 把选区写进剪贴板事件：纯文本，以及供本编辑器原样粘贴的内部格式 */
  function writeClipboard(clipboard: DataTransfer): void {
    const grid = gridFromRange(model.value, range.value)
    clipboard.setData('text/plain', gridToText(grid))
    clipboard.setData(CELLS_MIME, serializeGrid(grid))
  }

  /** 依次尝试内部格式、HTML 表格、制表符分隔的文本；都无法识别时返回 null */
  function gridFromClipboard(clipboard: DataTransfer): CellGrid | null {
    const internal = clipboard.getData(CELLS_MIME)
    if (internal) {
      const grid = parseGrid(internal)
      if (grid) return grid
    }
    const html = clipboard.getData('text/html')
    if (/<table[\s>]/i.test(html)) {
      const grid = gridFromHtml(html)
      if (grid) return grid
    }
    const text = clipboard.getData('text/plain')
    return text ? gridFromText(text) : null
  }

  /** 以活动单元格为左上角粘贴网格 */
  function pasteGridAt(grid: CellGrid): boolean {
    const active = activeCell.value
    if (!canEdit.value || !active) return false
    commitEditing('stay')
    return execute({ type: 'pasteCells', row: active.row, col: active.col, grid })
  }

  /** 只读模式下也能复制：选区、编辑框之外的内容查看不受限制 */
  function onGridCopy(event: ClipboardEvent): void {
    if (editing.value || !event.clipboardData) return
    event.preventDefault()
    writeClipboard(event.clipboardData)
  }

  function onGridCut(event: ClipboardEvent): void {
    if (editing.value || !canClear.value || !event.clipboardData) return
    event.preventDefault()
    writeClipboard(event.clipboardData)
    clearSelected()
  }

  function onGridPaste(event: ClipboardEvent): void {
    if (editing.value || !canEdit.value || !event.clipboardData) return
    const grid = gridFromClipboard(event.clipboardData)
    if (!grid) return
    event.preventDefault()
    pasteGridAt(grid)
  }

  /**
   * 本页面里最近一次复制、剪切的内容。右键菜单粘贴时直接用它，
   * 不必向浏览器申请读取剪贴板。窗口失焦后作废：之后可能在别的程序里复制了别的东西。
   */
  let pageClipboard: { text: string; grid: CellGrid } | null = null

  /** 记下页面上发生的复制、剪切 */
  function rememberClipboard(event: ClipboardEvent): void {
    const clipboard = event.clipboardData
    if (!clipboard) return
    const grid = gridFromClipboard(clipboard)
    if (grid) pageClipboard = { text: clipboard.getData('text/plain'), grid }
  }

  function forgetClipboard(): void {
    pageClipboard = null
  }

  /** 开始 / 停止记录页面上的复制、剪切（组件挂载、卸载时调用） */
  function trackPageClipboard(): void {
    document.addEventListener('copy', rememberClipboard)
    document.addEventListener('cut', rememberClipboard)
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('blur', forgetClipboard)
  }

  function untrackPageClipboard(): void {
    document.removeEventListener('copy', rememberClipboard)
    document.removeEventListener('cut', rememberClipboard)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('blur', forgetClipboard)
    pageClipboard = null
  }

  function onVisibilityChange(): void {
    if (document.hidden) pageClipboard = null
  }

  // ---------- 全屏 ----------
  /**
   * 全屏的实现方式：'browser' 表示用了浏览器的全屏接口（连浏览器界面一起隐藏），
   * 'page' 表示只用样式铺满视口。接口不可用或被页面策略拒绝时（例如嵌在没有授权的 iframe 里）退回 'page'。
   */
  let fullscreenMode: 'browser' | 'page' | null = null

  /** 全屏接口在个别环境里不存在（例如测试用的 DOM 实现），调用前先确认 */
  function requestBrowserFullscreen(element: HTMLElement): Promise<unknown> | null {
    const request = (element as { requestFullscreen?: () => Promise<void> }).requestFullscreen
    return request ? request.call(element) : null
  }

  function exitBrowserFullscreen(): Promise<unknown> | null {
    const exit = (document as { exitFullscreen?: () => Promise<void> }).exitFullscreen
    return exit ? exit.call(document) : null
  }

  function setFullscreen(on: boolean, mode: 'browser' | 'page' | null = null): void {
    if (isFullscreen.value === on) return
    isFullscreen.value = on
    fullscreenMode = on ? mode : null
    events.onFullscreenChange?.({ fullscreen: on })
  }

  /** 浏览器退出全屏时（例如按了 Esc）同步状态；只认编辑器自己用全屏接口进入的全屏 */
  function onFullscreenChange(): void {
    if (fullscreenMode === 'browser') {
      setFullscreen(document.fullscreenElement === rootEl.value)
    }
  }

  /** 开始 / 停止监听浏览器的全屏变化（组件挂载、卸载时调用） */
  function trackFullscreen(): void {
    document.addEventListener('fullscreenchange', onFullscreenChange)
  }

  function untrackFullscreen(): void {
    document.removeEventListener('fullscreenchange', onFullscreenChange)
    // 卸载时如果还处在浏览器全屏里，交还给页面
    if (fullscreenMode === 'browser' && document.fullscreenElement === rootEl.value) {
      void exitBrowserFullscreen()?.catch(() => {})
    }
    setFullscreen(false)
  }

  /**
   * 进入全屏，返回当前是否处于全屏。
   * 浏览器只允许在点击等用户操作中调用全屏接口，所以这个方法要在事件处理函数里直接调用。
   */
  async function enterFullscreen(): Promise<boolean> {
    const element = rootEl.value
    if (isFullscreen.value || !element) return false
    const request = requestBrowserFullscreen(element)
    if (request) {
      try {
        await request
        setFullscreen(true, 'browser')
        return true
      } catch {
        // 被拒绝：改用铺满视口的方式
      }
    }
    setFullscreen(true, 'page')
    return true
  }

  /** 退出全屏 */
  function exitFullscreen(): void {
    if (!isFullscreen.value) return
    const exiting =
      fullscreenMode === 'browser' && document.fullscreenElement === rootEl.value
        ? exitBrowserFullscreen()
        : null
    if (exiting) {
      // 状态由 fullscreenchange 监听同步；接口失败时直接退出
      void exiting.catch(() => setFullscreen(false))
      return
    }
    setFullscreen(false)
  }

  /** 在全屏与普通显示之间切换，返回当前是否处于全屏 */
  function toggleFullscreen(): Promise<boolean> {
    if (!isFullscreen.value) return enterFullscreen()
    exitFullscreen()
    return Promise.resolve(false)
  }

  /**
   * 浏览器弹出剪贴板权限询问时，异步剪贴板接口会一直等到用户回应。
   * 超时按未授权处理，免得点了菜单没有反应。
   */
  function settleIn<T>(
    promise: Promise<T>,
    ms = 1500,
  ): Promise<{ ok: true; value: T } | { ok: false }> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ ok: false }), ms)
      promise.then(
        (value) => {
          clearTimeout(timer)
          resolve({ ok: true, value })
        },
        () => {
          clearTimeout(timer)
          resolve({ ok: false })
        },
      )
    })
  }

  function clipboardDenied(): false {
    showToast(t('toast.clipboardDenied'))
    return false
  }

  /**
   * 右键菜单里的复制。内容记在本页面里，右键粘贴时原样使用（公式保持为公式）；
   * 同时写入系统剪贴板（纯文本，公式以 $…$ 表示），供粘贴到其他程序。
   */
  async function copySelection(): Promise<boolean> {
    const grid = gridFromRange(model.value, range.value)
    pageClipboard = { text: gridToText(grid), grid }
    if (!navigator.clipboard?.writeText) return clipboardDenied()
    const result = await settleIn(navigator.clipboard.writeText(pageClipboard.text))
    return result.ok || clipboardDenied()
  }

  async function cutSelection(): Promise<boolean> {
    if (!canClear.value || !(await copySelection())) return false
    return clearSelected()
  }

  /**
   * 右键菜单里的粘贴。本页面里复制的内容直接用；
   * 来自其他程序的内容要读取系统剪贴板：优先 HTML 表格，其次是文本。
   */
  async function pasteSelection(): Promise<boolean> {
    if (!canEdit.value || !activeCell.value) return false
    if (pageClipboard) return pasteGridAt(pageClipboard.grid)

    const api = navigator.clipboard
    if (!api) return clipboardDenied()
    let grid: CellGrid | null = null
    if (api.read) {
      const items = await settleIn(api.read())
      if (!items.ok) return clipboardDenied()
      for (const item of items.value) {
        if (!item.types.includes('text/html')) continue
        const html = await settleIn(item.getType('text/html').then((blob) => blob.text()))
        if (!html.ok) return clipboardDenied()
        grid = gridFromHtml(html.value)
        if (grid) break
      }
    }
    if (!grid) {
      const text = await settleIn(api.readText())
      if (!text.ok) return clipboardDenied()
      grid = text.value ? gridFromText(text.value) : null
    }
    return grid ? pasteGridAt(grid) : false
  }

  // ---------- 右键菜单 ----------
  function closeContextMenu(): void {
    contextMenu.value = null
  }

  function showContextMenu(x: number, y: number, target: ContextTarget): void {
    if (!canEdit.value) return
    contextMenu.value = { x, y, target }
  }

  /** 右键点在单元格上：目标不在选区内时先选中它 */
  function onCellContextmenu(event: MouseEvent, loc: LocatedCell): void {
    event.preventDefault()
    if (!selectedIds.has(loc.cell.id)) selection.value = selectCell(loc)
    commitEditing('stay')
    showContextMenu(event.clientX, event.clientY, {
      kind: 'cell',
      row: loc.row,
      col: loc.col,
      formulaIndex: formulaIndexUnder(event),
    })
  }

  function onRowContextmenu(event: MouseEvent, row: number): void {
    event.preventDefault()
    const current = range.value
    if (selection.value.mode !== 'rows' || row < current.startRow || row > current.endRow) {
      selection.value = selectRows(model.value, row)
    }
    commitEditing('stay')
    showContextMenu(event.clientX, event.clientY, { kind: 'row', row })
  }

  function onColContextmenu(event: MouseEvent, col: number): void {
    event.preventDefault()
    const current = range.value
    if (selection.value.mode !== 'cols' || col < current.startCol || col > current.endCol) {
      selection.value = selectCols(model.value, col)
    }
    commitEditing('stay')
    showContextMenu(event.clientX, event.clientY, { kind: 'col', col })
  }

  /** 在活动单元格上打开右键菜单（键盘的菜单键 / Shift + F10） */
  function openActiveContextMenu(): void {
    const active = activeCell.value
    const element = gridEl.value?.querySelector<HTMLElement>('.te-cell--active')
    if (!active) return
    const rect = element?.getBoundingClientRect()
    showContextMenu(rect?.left ?? 0, rect?.bottom ?? 0, {
      kind: 'cell',
      row: active.row,
      col: active.col,
      formulaIndex: null,
    })
  }

  // ---------- 单元格编辑 ----------
  function startEditing(
    loc: LocatedCell,
    init: { source?: string; init?: EditingState['init'] } = {},
  ): void {
    if (!canEdit.value) return
    selection.value = selectCell(loc)
    editing.value = {
      cellId: loc.cell.id,
      source: init.source ?? toSource(loc.cell.content),
      init: init.init ?? 'end',
    }
  }

  function setEditorSource(source: string): void {
    if (editing.value) editing.value = { ...editing.value, source }
  }

  function moveSelection(
    current: SelectionState,
    move: Exclude<EditorMove, 'stay'>,
  ): SelectionState {
    switch (move) {
      case 'up':
      case 'down':
      case 'left':
      case 'right':
        return moveActive(model.value, current, move)
      case 'tabNext':
        return tabMove(model.value, current, 1)
      case 'tabPrev':
        return tabMove(model.value, current, -1)
    }
  }

  /** 提交编辑框中的内容。refocus 为 true 时把焦点交还给表格，便于继续用键盘操作。 */
  function commitEditing(move: EditorMove = 'stay', options: { refocus?: boolean } = {}): void {
    // 公式弹窗打开期间编辑框会失焦，这不代表用户结束了编辑；弹窗关闭时会自己提交
    if (formulaDialog.value) return
    const state = editing.value
    if (!state) return
    editing.value = null
    editorCaret.value = null
    const loc = findCell(model.value, state.cellId)
    if (loc) {
      const content = parseSource(state.source)
      if (!contentEquals(content, loc.cell.content)) {
        execute({ type: 'setCellContent', cellId: state.cellId, content })
      }
    }
    if (move !== 'stay') selection.value = moveSelection(selection.value, move)
    if (options.refocus) focusGrid()
  }

  function cancelEditing(): void {
    if (!editing.value) return
    editing.value = null
    editorCaret.value = null
    focusGrid()
  }

  function focusGrid(): void {
    gridEl.value?.focus({ preventScroll: true })
  }

  /** 活动单元格的引用，如 B3 */
  function activeRef(): string {
    const loc = activeCell.value
    return loc ? colLabel(loc.col) + (loc.row + 1) : ''
  }

  // ---------- 公式 ----------
  function setEditorCaret(start: number, end: number): void {
    editorCaret.value = { start, end }
  }

  /** 编辑框当前的选区 */
  function readEditorRange(): { start: number; end: number } | null {
    const el = gridEl.value?.querySelector('textarea.te-cell-editor')
    return el instanceof HTMLTextAreaElement
      ? { start: el.selectionStart, end: el.selectionEnd }
      : null
  }

  /** 编辑框中光标所在的公式。选中了一段文字时，只有正好选中整个公式才算。 */
  function formulaInEditor(): FormulaToken | null {
    const state = editing.value
    const caret = editorCaret.value
    if (!state || !caret) return null
    const token = findFormulaAt(state.source, caret.start)
    if (!token || caret.start === caret.end) return token
    return token.start === caret.start && token.end === caret.end ? token : null
  }

  /**
   * 打开公式弹窗：
   * - 指定 cell 与 tokenIndex：编辑那个公式（点击已渲染的公式、右键菜单）；
   * - 指定 cell 而 tokenIndex 为 null：在那个单元格里插入新公式；
   * - 不指定 target：作用于活动单元格。单元格正在编辑且光标落在某个公式里时编辑该公式，
   *   否则插入新公式。
   */
  function openFormulaDialog(
    target: { cell: LocatedCell; tokenIndex: number | null } | null = null,
  ): void {
    if (!canEdit.value) return
    const cell = target?.cell ?? activeCell.value
    if (!cell) return

    const wasEditing = editing.value?.cellId === cell.cell.id
    if (!wasEditing) startEditing(cell, { init: 'end' })
    const state = editing.value
    if (!state) return

    let token: FormulaToken | null = null
    if (target?.tokenIndex != null) {
      token = findFormulaTokens(state.source)[target.tokenIndex] ?? null
      if (!token) return
    } else if (wasEditing) {
      token = formulaInEditor()
    }

    const atEnd = { start: state.source.length, end: state.source.length }
    // 优先读编辑框里实际的选区；编辑框还没渲染出来时用上次上报的光标位置
    const selection = wasEditing ? (readEditorRange() ?? editorCaret.value ?? atEnd) : atEnd
    if (token) {
      formulaDialog.value = {
        mode: 'edit',
        cellId: cell.cell.id,
        latex: token.latex,
        display: token.display,
        target: { start: token.start, end: token.end },
        range: selection,
        holdEditing: !wasEditing,
      }
    } else {
      formulaDialog.value = {
        mode: 'insert',
        cellId: cell.cell.id,
        latex: '',
        display: false,
        target: null,
        range: selection,
        holdEditing: !wasEditing,
      }
    }
  }

  /** 把弹窗的结果写回编辑框并关闭弹窗。latex 为 null 表示删除公式。 */
  function applyFormula(latex: string | null, display = false): void {
    const dialog = formulaDialog.value
    const state = editing.value
    formulaDialog.value = null
    if (!dialog || !state || state.cellId !== dialog.cellId) return

    const anchor = dialog.target ?? dialog.range
    const result = spliceFormula(state.source, anchor.start, anchor.end, latex, display)
    editing.value = { ...state, source: result.source }

    if (dialog.holdEditing) {
      // 单元格原本不在编辑态：提交后直接显示渲染结果
      commitEditing('stay')
      nextTick(focusGrid)
    } else {
      // 继续编辑，光标停在公式后面。等弹窗卸载后再移动光标，否则焦点会被弹窗拦住
      caretRequest.value = {
        cellId: dialog.cellId,
        at: result.end,
        end: result.end,
        seq: (caretSeq += 1),
      }
    }
  }

  /** 确认弹窗：写入 LaTeX，display 表示是否独占一行 */
  function confirmFormulaDialog(latex: string, display = false): void {
    // 确认按钮在有问题时已禁用，这里再防一次
    if (checkLatex(latex)) return
    applyFormula(latex, display)
  }

  function removeFormula(): void {
    if (formulaDialog.value?.target) applyFormula(null)
  }

  /** 删除单元格里第 tokenIndex 个公式，不经过弹窗（右键菜单） */
  function removeFormulaAt(target: { cell: LocatedCell; tokenIndex: number }): void {
    if (!canEdit.value) return
    commitEditing('stay')
    const source = toSource(target.cell.cell.content)
    const token = findFormulaTokens(source)[target.tokenIndex]
    if (!token) return
    const result = spliceFormula(source, token.start, token.end, null)
    execute({
      type: 'setCellContent',
      cellId: target.cell.cell.id,
      content: parseSource(result.source),
    })
  }

  function cancelFormulaDialog(): void {
    const dialog = formulaDialog.value
    formulaDialog.value = null
    if (!dialog) return
    if (dialog.holdEditing) {
      // 内容没有变化，提交只是退出编辑态
      commitEditing('stay')
      nextTick(focusGrid)
    } else {
      // 焦点回到编辑框后光标会跳到开头，恢复成打开弹窗时的选区
      caretRequest.value = {
        cellId: dialog.cellId,
        at: dialog.range.start,
        end: dialog.range.end,
        seq: (caretSeq += 1),
      }
    }
  }

  /** 找出语法有误的公式 */
  function validate(): FormulaIssue[] {
    const issues: FormulaIssue[] = []
    for (const loc of listCells(model.value)) {
      for (const node of loc.cell.content) {
        if (node.type !== 'formula') continue
        const issue = checkLatex(node.latex)
        if (issue) {
          issues.push({
            cellId: loc.cell.id,
            row: loc.row,
            col: loc.col,
            latex: node.latex,
            message: latexIssueText(issue),
          })
        }
      }
    }
    return issues
  }

  // ---------- 选区设置 ----------
  function selectCellAt(row: number, col: number): void {
    const loc = cellAt(model.value, { row, col })
    if (loc) selection.value = selectCell(loc)
  }

  function selectAllCells(): void {
    selection.value = selectAll(model.value)
  }

  function notifySelectionChange(): void {
    events.onSelectionChange?.({ range: range.value, activeCell: { ...selection.value.anchor } })
  }

  // ---------- 鼠标 ----------
  function beginDrag(event: MouseEvent): void {
    event.preventDefault()
    commitEditing('stay')
    dragMode.value = 'cells'
    focusGrid()
  }

  /** 事件目标是不是单元格里的公式；是的话返回它是单元格里第几个公式 */
  function formulaIndexUnder(event: Event): number | null {
    const formula = (event.target as Element | null)?.closest?.('.te-formula')
    if (!formula) return null
    const index = Number(formula.getAttribute('data-index'))
    return Number.isInteger(index) ? index : null
  }

  function onCellMousedown(event: MouseEvent, loc: LocatedCell): void {
    formulaClick = null
    if (event.button !== 0) return
    // 正在编辑的就是这个单元格：把事件留给编辑框处理光标
    if (editing.value?.cellId === loc.cell.id) return
    beginDrag(event)
    const formulaIndex = formulaIndexUnder(event)
    if (formulaIndex !== null) formulaClick = { cellId: loc.cell.id, index: formulaIndex }
    selection.value = event.shiftKey
      ? { mode: 'cells', anchor: selection.value.anchor, focus: { row: loc.row, col: loc.col } }
      : selectCell(loc)
  }

  /** 点在公式上（按下和抬起都在同一个公式上）时打开公式弹窗；拖拽选区不会走到这里 */
  function onCellClick(event: MouseEvent, loc: LocatedCell): void {
    const pending = formulaClick
    formulaClick = null
    if (!pending || pending.cellId !== loc.cell.id) return
    if (formulaIndexUnder(event) !== pending.index) return
    openFormulaDialog({ cell: loc, tokenIndex: pending.index })
  }

  function onCellMouseenter(loc: LocatedCell): void {
    if (dragMode.value !== 'cells') return
    selection.value = {
      mode: 'cells',
      anchor: selection.value.anchor,
      focus: { row: loc.row, col: loc.col },
    }
  }

  function onCellDblclick(event: MouseEvent, loc: LocatedCell): void {
    if (event.button !== 0) return
    startEditing(loc, { init: 'end' })
  }

  function onRowHeaderMousedown(event: MouseEvent, row: number): void {
    if (event.button !== 0) return
    event.preventDefault()
    commitEditing('stay')
    selection.value =
      event.shiftKey && selection.value.mode === 'rows'
        ? { mode: 'rows', anchor: selection.value.anchor, focus: { row, col: colCount.value - 1 } }
        : selectRows(model.value, row)
    dragMode.value = 'rows'
    focusGrid()
  }

  function onRowHeaderMouseenter(row: number): void {
    if (dragMode.value !== 'rows') return
    selection.value = {
      mode: 'rows',
      anchor: selection.value.anchor,
      focus: { row, col: colCount.value - 1 },
    }
  }

  function onColHeaderMousedown(event: MouseEvent, col: number): void {
    if (event.button !== 0) return
    event.preventDefault()
    commitEditing('stay')
    selection.value =
      event.shiftKey && selection.value.mode === 'cols'
        ? { mode: 'cols', anchor: selection.value.anchor, focus: { row: rowCount.value - 1, col } }
        : selectCols(model.value, col)
    dragMode.value = 'cols'
    focusGrid()
  }

  function onColHeaderMouseenter(col: number): void {
    if (dragMode.value !== 'cols') return
    selection.value = {
      mode: 'cols',
      anchor: selection.value.anchor,
      focus: { row: rowCount.value - 1, col },
    }
  }

  function onCornerMousedown(event: MouseEvent): void {
    if (event.button !== 0) return
    event.preventDefault()
    commitEditing('stay')
    selection.value = selectAll(model.value)
    dragMode.value = null
    focusGrid()
  }

  function endDrag(): void {
    dragMode.value = null
  }

  // ---------- 键盘 ----------
  function onGridKeydown(event: KeyboardEvent): void {
    if (editing.value || event.isComposing) return
    const mod = event.ctrlKey || event.metaKey
    const arrow = ARROW_KEYS[event.key]

    if (arrow && !mod && !event.altKey) {
      event.preventDefault()
      selection.value = event.shiftKey
        ? extendSelection(model.value, selection.value, arrow)
        : moveActive(model.value, selection.value, arrow)
      return
    }
    if (event.key === 'Tab' && !mod) {
      event.preventDefault()
      selection.value = tabMove(model.value, selection.value, event.shiftKey ? -1 : 1)
      return
    }
    if (mod) {
      const key = event.key.toLowerCase()
      if (key === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      } else if (key === 'y') {
        event.preventDefault()
        redo()
      } else if (key === 'a') {
        event.preventDefault()
        selection.value = selectAll(model.value)
      } else if (event.shiftKey && key === 'e') {
        // 插入公式
        event.preventDefault()
        openFormulaDialog()
      } else if (key === 'm') {
        // 合并 / 拆分单元格
        event.preventDefault()
        if (event.shiftKey) splitSelected()
        else mergeSelected()
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault()
        selection.value = moveToEdge(
          model.value,
          selection.value,
          event.key === 'Home' ? 'tableStart' : 'tableEnd',
        )
      }
      return
    }
    if (event.altKey) return

    // 菜单键 / Shift + F10：在活动单元格上打开右键菜单
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault()
      if (contextMenu.value) closeContextMenu()
      else openActiveContextMenu()
      return
    }

    const active = activeCell.value
    if (event.key === 'Escape') {
      // 全屏时 Esc 用来退出全屏（单元格编辑框里的 Esc 只取消编辑，到不了这里）
      if (isFullscreen.value) exitFullscreen()
      else if (active) selection.value = selectCell(active)
      return
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      selection.value = moveToEdge(
        model.value,
        selection.value,
        event.key === 'Home' ? 'rowStart' : 'rowEnd',
      )
      return
    }
    if (!active || !canEdit.value) return

    switch (event.key) {
      case 'Enter':
        event.preventDefault()
        startEditing(active, { init: 'end' })
        return
      case 'F2':
        event.preventDefault()
        startEditing(active, { init: 'selectAll' })
        return
      case 'Delete':
      case 'Backspace':
        event.preventDefault()
        clearSelected()
        return
      case 'Process':
        // 输入法开始合成：打开编辑框，让合成过程落在编辑框里
        startEditing(active, { source: '', init: 'end' })
        return
    }
    if (event.key.length === 1) {
      event.preventDefault()
      startEditing(active, { source: event.key, init: 'end' })
    }
  }

  // ---------- 载入 ----------
  function toErrorPayload(error: unknown): ErrorPayload {
    if (error instanceof ImportError) return { code: error.code, message: error.message }
    return { code: 'invalid-source', message: t('empty.invalidSource') }
  }

  function load(
    source: string | null | undefined,
    format: SourceFormat = 'auto',
    tableIndex = 0,
  ): LoadPayload | null {
    editing.value = null
    editorCaret.value = null
    formulaDialog.value = null
    contextMenu.value = null
    dragMode.value = null
    dismissToast()
    const text = (source ?? '').trim()
    const settings = getSettings()

    let result: ImportResult
    if (!text) {
      result = {
        model: createTable(
          toPositiveInt(settings.emptyRows, 3),
          toPositiveInt(settings.emptyCols, 3),
        ),
        warnings: [],
      }
    } else {
      const index = Number.isInteger(tableIndex) && tableIndex >= 0 ? tableIndex : 0
      try {
        result = importSource(text, format, { tableIndex: index })
      } catch (error) {
        const payload = toErrorPayload(error)
        loadError.value = payload
        events.onError?.(payload)
        return null
      }
    }

    loadError.value = null
    clearHistory()
    model.value = result.model
    selection.value = firstCell(result.model)
    const payload: LoadPayload = {
      rowCount: result.model.rowCount,
      colCount: result.model.colCount,
      warnings: result.warnings,
    }
    events.onLoad?.(payload)
    return payload
  }

  // ---------- 提示条 ----------
  function showToast(text: string, actionLabel?: string, onAction?: () => void): void {
    toast.value = { id: (toastSeq += 1), text, actionLabel, onAction }
    clearTimeout(toastTimer)
    toastTimer = setTimeout(dismissToast, TOAST_DURATION)
  }

  function dismissToast(): void {
    clearTimeout(toastTimer)
    toast.value = null
  }

  function runToastAction(): void {
    const current = toast.value
    dismissToast()
    current?.onAction?.()
  }

  if (getCurrentScope()) {
    onScopeDispose(dismissToast)
  }

  return {
    // 状态
    model,
    selection,
    selectedIds,
    editing,
    editingId,
    activeCell,
    activeId,
    range,
    rangeText,
    rowCount,
    colCount,
    selectedCount,
    canEdit,
    isReadonly,
    canUndo,
    canRedo,
    canDeleteRows,
    canDeleteCols,
    canClear,
    mergeBlock,
    canMerge,
    canSplit,
    canMoveRowsUp,
    canMoveRowsDown,
    canMoveColsLeft,
    canMoveColsRight,
    selectionAlign,
    selectionHasAlign,
    selectionAllHeader,
    contextMenu,
    loadError,
    toast,
    gridEl,
    rootEl,
    isFullscreen,
    formulaDialog,
    editorCaret,
    caretRequest,
    editingFormula,
    // 输出
    getHtml,
    getTable,
    validate,
    // 历史与操作
    undo,
    redo,
    clearHistory,
    insertRows: insertRowsWhere,
    deleteRows: removeRows,
    insertCols: insertColsWhere,
    deleteCols: removeCols,
    clearSelected,
    mergeSelected,
    splitSelected,
    alignSelected,
    setHeaderSelected,
    moveRowsUp: () => moveRowsBy(-1),
    moveRowsDown: () => moveRowsBy(1),
    moveColsLeft: () => moveColsBy(-1),
    moveColsRight: () => moveColsBy(1),
    // 编辑
    startEditing,
    setEditorSource,
    setEditorCaret,
    commitEditing,
    cancelEditing,
    focusGrid,
    activeRef,
    // 公式
    openFormulaDialog,
    confirmFormulaDialog,
    removeFormula,
    removeFormulaAt,
    cancelFormulaDialog,
    // 选区
    selectCellAt,
    selectAllCells,
    // 鼠标
    onCellMousedown,
    onCellMouseenter,
    onCellClick,
    onCellDblclick,
    onCellContextmenu,
    onRowHeaderMousedown,
    onRowHeaderMouseenter,
    onColHeaderMousedown,
    onColHeaderMouseenter,
    onRowContextmenu,
    onColContextmenu,
    onCornerMousedown,
    endDrag,
    // 右键菜单
    openActiveContextMenu,
    closeContextMenu,
    // 键盘与剪贴板
    onGridKeydown,
    onGridPaste,
    onGridCopy,
    onGridCut,
    copySelection,
    cutSelection,
    pasteSelection,
    trackPageClipboard,
    untrackPageClipboard,
    // 全屏
    enterFullscreen,
    exitFullscreen,
    toggleFullscreen,
    trackFullscreen,
    untrackFullscreen,
    // 载入
    load,
    // 提示条
    showToast,
    dismissToast,
    runToastAction,
  }
}

export type TableEditorContext = ReturnType<typeof useTableEditor>
