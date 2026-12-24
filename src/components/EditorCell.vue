<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import FormulaView from './FormulaView.vue'
import { useEditorContext } from '../composables/useTableEditor'
import { t } from '../core/i18n'
import type { Cell, LocatedCell } from '../core/model/types'
import { colLabel } from '../core/selection'

const props = defineProps<{ cell: Cell; row: number; col: number }>()

const ctx = useEditorContext('EditorCell')

const location = computed<LocatedCell>(() => ({ cell: props.cell, row: props.row, col: props.col }))
const isSelected = computed(() => ctx.selectedIds.has(props.cell.id))
const isActive = computed(() => ctx.activeId.value === props.cell.id)
const isEditing = computed(() => ctx.editingId.value === props.cell.id)
const cellRef = computed(() => colLabel(props.col) + (props.row + 1))

const className = computed(() => [
  {
    'te-cell--selected': isSelected.value,
    'te-cell--active': isActive.value,
    'te-cell--editing': isEditing.value,
    'te-cell--header': props.cell.header,
  },
  props.cell.align ? `te-cell--${props.cell.align}` : '',
])

/** 合并了多列的单元格按列数放宽最大宽度，免得内容在很宽的单元格里挤成窄条 */
const maxWidthStyle = computed(() =>
  props.cell.colSpan > 1 ? { maxWidth: `${props.cell.colSpan * 360}px` } : undefined,
)

/** 每个内容节点是单元格里第几个公式；不是公式的为 -1 */
const formulaIndexes = computed(() => {
  let count = 0
  return props.cell.content.map((node) => {
    if (node.type !== 'formula') return -1
    const index = count
    count += 1
    return index
  })
})

// ---------- 编辑态 ----------
const editorEl = ref<HTMLTextAreaElement | null>(null)
/** 编辑框当前高度，同步给占位元素以撑开行高 */
const editorHeight = ref(0)
let composing = false
// 某些浏览器在输入法确认后仍会紧跟一个 isComposing 为 false 的回车，用时间戳把它挡掉
let compositionEndedAt = Number.NEGATIVE_INFINITY

/** 编辑框高度随内容增长；直接写 DOM，避免与样式绑定互相覆盖 */
function resizeEditor(): void {
  const el = editorEl.value
  if (!el) return
  el.style.height = '0px'
  const height = el.scrollHeight
  el.style.height = `${height}px`
  editorHeight.value = height
}

/** 把编辑框里的选区报告给编辑器，工具栏据此判断光标是否落在公式里 */
function syncCaret(): void {
  const el = editorEl.value
  if (el) ctx.setEditorCaret(el.selectionStart, el.selectionEnd)
}

/** 是否正在监听 document 上的 selectionchange */
let caretTracked = false

/** 只在监听状态变化时访问 document：服务端渲染时没有 document，不能在未监听时去删 */
function trackCaret(track: boolean): void {
  if (track === caretTracked) return
  caretTracked = track
  if (track) document.addEventListener('selectionchange', syncCaret)
  else document.removeEventListener('selectionchange', syncCaret)
}

watch(
  isEditing,
  async (editing) => {
    if (!editing) {
      editorHeight.value = 0
      trackCaret(false)
      return
    }
    await nextTick()
    const el = editorEl.value
    if (!el) return
    resizeEditor()
    el.focus({ preventScroll: true })
    if (ctx.editing.value?.init === 'selectAll') el.select()
    else el.setSelectionRange(el.value.length, el.value.length)
    syncCaret()
    trackCaret(true)
  },
  { immediate: true },
)

onBeforeUnmount(() => trackCaret(false))

// 公式弹窗关闭后，把光标放到公式后面，或恢复成打开弹窗时的选区
watch(
  () => ctx.caretRequest.value,
  async (request) => {
    if (!request || request.cellId !== props.cell.id) return
    await nextTick()
    const el = editorEl.value
    if (!el) return
    el.focus({ preventScroll: true })
    el.setSelectionRange(request.at, request.end)
    syncCaret()
  },
)

function onInput(event: Event): void {
  ctx.setEditorSource((event.target as HTMLTextAreaElement).value)
  resizeEditor()
  syncCaret()
}

function onCompositionEnd(): void {
  composing = false
  compositionEndedAt = performance.now()
}

function isComposing(event: KeyboardEvent): boolean {
  return (
    event.isComposing ||
    event.keyCode === 229 ||
    composing ||
    performance.now() - compositionEndedAt < 80
  )
}

function onKeydown(event: KeyboardEvent): void {
  // 输入法合成过程中的按键（如确认候选词的回车）不当作操作键
  if (isComposing(event)) return
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'e') {
    // 插入公式，或编辑光标所在的公式
    event.preventDefault()
    syncCaret()
    ctx.openFormulaDialog()
  } else if (event.key === 'Escape') {
    // 这次 Esc 只用来取消编辑，不再交给表格（全屏时表格用 Esc 退出全屏）
    event.preventDefault()
    event.stopPropagation()
    ctx.cancelEditing()
  } else if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    ctx.commitEditing(event.ctrlKey || event.metaKey ? 'stay' : 'down', { refocus: true })
  } else if (event.key === 'Tab') {
    event.preventDefault()
    ctx.commitEditing(event.shiftKey ? 'tabPrev' : 'tabNext', { refocus: true })
  }
}
</script>

<template>
  <td
    :rowspan="cell.rowSpan > 1 ? cell.rowSpan : undefined"
    :colspan="cell.colSpan > 1 ? cell.colSpan : undefined"
    role="gridcell"
    class="te-cell"
    :class="className"
    :style="maxWidthStyle"
    :aria-selected="isSelected"
    :aria-colindex="col + 2"
    :aria-readonly="ctx.isReadonly.value || undefined"
    @mousedown="ctx.onCellMousedown($event, location)"
    @mouseenter="ctx.onCellMouseenter(location)"
    @click="ctx.onCellClick($event, location)"
    @dblclick="ctx.onCellDblclick($event, location)"
    @contextmenu="ctx.onCellContextmenu($event, location)"
  >
    <div
      class="te-cell-content"
      :class="{ 'is-hidden': isEditing }"
      :style="isEditing && editorHeight ? { minHeight: `${editorHeight}px` } : undefined"
    >
      <template v-for="(node, index) in cell.content" :key="index">
        <template v-if="node.type === 'text'">{{ node.text }}</template>
        <FormulaView
          v-else
          :latex="node.latex"
          :display="node.display === true"
          :index="formulaIndexes[index] ?? -1"
        />
      </template>
    </div>
    <textarea
      v-if="isEditing"
      ref="editorEl"
      class="te-cell-editor"
      :value="ctx.editing.value?.source"
      :aria-label="t('editor.cellLabel', { ref: cellRef })"
      rows="1"
      spellcheck="false"
      @input="onInput"
      @keydown.stop="onKeydown"
      @keyup="syncCaret"
      @click="syncCaret"
      @select="syncCaret"
      @blur="ctx.commitEditing('stay')"
      @compositionstart="composing = true"
      @compositionend="onCompositionEnd"
      @paste.stop
    />
  </td>
</template>

<style scoped>
.te-cell {
  position: relative;
  min-width: 96px;
  max-width: 360px;
  padding: 0;
  border: 0 solid var(--te-color-border);
  border-right-width: 1px;
  border-bottom-width: 1px;
  vertical-align: top;
  background: var(--te-color-surface);
  cursor: cell;
}

.te-cell--header {
  background: var(--te-color-cell-header-bg);
  font-weight: 600;
  /* 与浏览器对 th 的默认对齐保持一致 */
  text-align: center;
}

.te-cell--left {
  text-align: left;
}

.te-cell--center {
  text-align: center;
}

.te-cell--right {
  text-align: right;
}

.te-cell--selected {
  background: var(--te-color-primary-weak);
}

/* 活动单元格抬到相邻单元格之上，描边不会被盖住 */
.te-cell--active {
  z-index: 1;
  box-shadow: inset 0 0 0 2px var(--te-color-primary);
}

.te-cell-content {
  padding: 4px 8px;
  min-height: calc(1.5em + 8px);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* 编辑时占位元素保留尺寸，列宽与行高不会跳动 */
.te-cell-content.is-hidden {
  visibility: hidden;
}

.te-cell--editing {
  cursor: text;
}

.te-cell-editor {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  min-height: 100%;
  margin: 0;
  padding: 4px 8px;
  border: 0;
  outline: 0;
  resize: none;
  overflow: hidden;
  background: var(--te-color-surface);
  color: inherit;
  font: inherit;
  line-height: inherit;
  text-align: inherit;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  box-shadow: inset 0 0 0 2px var(--te-color-primary);
  cursor: text;
}
</style>
