<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  provide,
  watch,
  watchEffect,
  type ComponentPublicInstance,
} from 'vue'
import 'katex/dist/katex.min.css'
import EditorTable from './EditorTable.vue'
import EditorToolbar from './EditorToolbar.vue'
import FormulaDialog from './FormulaDialog.vue'
import ContextMenu from './ContextMenu.vue'
import ToastHost from './ToastHost.vue'
import {
  TableEditorKey,
  useTableEditor,
  type ChangePayload,
  type ErrorPayload,
  type FullscreenChangePayload,
  type LoadPayload,
  type SelectionChangePayload,
} from '../composables/useTableEditor'
import { setLocale } from '../core/i18n'
import type { TableEditorProps, ToolbarConfig } from '../types/public'

const props = withDefaults(defineProps<TableEditorProps>(), {
  source: '',
  format: 'auto',
  tableIndex: 0,
  readonly: false,
  toolbar: true,
  tableClass: 'te-table',
  formulaOutput: 'katex',
  outputIndent: 2,
  historyLimit: 100,
  emptyRows: 3,
  emptyCols: 3,
  locale: 'zh-CN',
})

const emit = defineEmits<{
  change: [payload: ChangePayload]
  load: [payload: LoadPayload]
  error: [payload: ErrorPayload]
  selectionChange: [payload: SelectionChangePayload]
  fullscreenChange: [payload: FullscreenChangePayload]
}>()

const editor = useTableEditor(
  () => ({
    readonly: props.readonly,
    historyLimit: props.historyLimit,
    emptyRows: props.emptyRows,
    emptyCols: props.emptyCols,
    tableClass: props.tableClass,
    formulaOutput: props.formulaOutput,
    outputIndent: props.outputIndent,
  }),
  {
    onChange: (payload) => emit('change', payload),
    onLoad: (payload) => emit('load', payload),
    onError: (payload) => emit('error', payload),
    onSelectionChange: (payload) => emit('selectionChange', payload),
    onFullscreenChange: (payload) => emit('fullscreenChange', payload),
  },
)

provide(TableEditorKey, editor)

/** 把根元素交给编辑器上下文：全屏时由它占满屏幕 */
function setRootElement(element: Element | ComponentPublicInstance | null): void {
  editor.rootEl.value = element instanceof HTMLElement ? element : null
}

// 界面语言跟着 locale 属性
watchEffect(() => setLocale(props.locale))

// 首次载入放在挂载之后：此时宿主的模板 ref 已经就绪，load 回调里可以直接调用暴露的方法
onMounted(() => {
  editor.trackPageClipboard()
  editor.trackFullscreen()
  editor.load(props.source, props.format, props.tableIndex)
})

onBeforeUnmount(() => {
  editor.untrackPageClipboard()
  editor.untrackFullscreen()
})

watch(
  () => [props.source, props.format, props.tableIndex] as const,
  ([source, format, tableIndex]) => {
    editor.load(source, format, tableIndex)
  },
)

const showToolbar = computed(() => props.toolbar !== false && !props.readonly)
// toolbar 为 true 时全部显示，为对象时按分组显隐
const toolbarConfig = computed<ToolbarConfig>(() =>
  typeof props.toolbar === 'object' ? props.toolbar : {},
)

defineExpose({
  getHtml: editor.getHtml,
  getTable: editor.getTable,
  validate: editor.validate,
  load: editor.load,
  undo: editor.undo,
  redo: editor.redo,
  canUndo: () => editor.canUndo.value,
  canRedo: () => editor.canRedo.value,
  clearHistory: editor.clearHistory,
  focus: editor.focusGrid,
  selectCell: editor.selectCellAt,
  selectAll: editor.selectAllCells,
  enterFullscreen: editor.enterFullscreen,
  exitFullscreen: editor.exitFullscreen,
  toggleFullscreen: editor.toggleFullscreen,
  isFullscreen: () => editor.isFullscreen.value,
})
</script>

<template>
  <div
    :ref="setRootElement"
    class="te-root"
    :class="{ 'te-root--fullscreen': editor.isFullscreen.value }"
  >
    <EditorToolbar v-if="showToolbar" :config="toolbarConfig" />
    <EditorTable />
    <ContextMenu v-if="editor.contextMenu.value" />
    <FormulaDialog v-if="editor.formulaDialog.value" />
    <ToastHost />
  </div>
</template>
