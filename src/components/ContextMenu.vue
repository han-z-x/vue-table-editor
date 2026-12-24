<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  ClipboardPaste,
  Copy,
  Eraser,
  LayoutPanelTop,
  Merge,
  Scissors,
  Sigma,
  Split,
  Trash2,
} from '@lucide/vue'
import EditorMenu from './EditorMenu.vue'
import {
  alignItems,
  runMenuAction,
  runStructureAction,
  structureItems,
  type MenuItem,
} from './menuItems'
import { useEditorContext, type ContextTarget } from '../composables/useTableEditor'
import { t } from '../core/i18n'
import { cellAt } from '../core/model/table'

const ctx = useEditorContext('ContextMenu')

// 组件只在菜单打开时渲染，挂载时状态一定存在
const state = computed(() => ctx.contextMenu.value)
const menu = state.value
if (!menu) throw new Error('ContextMenu 只能在右键菜单打开时渲染')

const root = ref<HTMLElement | null>(null)
const menuEl = ref<InstanceType<typeof EditorMenu> | null>(null)
/** 定位完成之前不显示，避免菜单先出现在视口之外 */
const placed = ref(false)
const style = ref({ left: `${menu.x}px`, top: `${menu.y}px` })

/** 右键点在单元格上：公式、剪贴板、清空、对齐、表头 */
function cellItems(target: Extract<ContextTarget, { kind: 'cell' }>): MenuItem[] {
  const onFormula = target.formulaIndex !== null
  const items: MenuItem[] = [
    {
      key: 'formula',
      label: t(onFormula ? 'toolbar.editFormula' : 'toolbar.insertFormula'),
      icon: Sigma,
      hint: 'Ctrl + Shift + E',
      disabled: !ctx.canEdit.value,
    },
  ]
  if (onFormula) {
    items.push({
      key: 'removeFormula',
      label: t('formula.delete'),
      icon: Trash2,
      danger: true,
      disabled: !ctx.canEdit.value,
    })
  }
  items.push(
    {
      key: 'cut',
      label: t('menu.cut'),
      icon: Scissors,
      hint: 'Ctrl + X',
      disabled: !ctx.canClear.value,
      separator: true,
    },
    { key: 'copy', label: t('menu.copy'), icon: Copy, hint: 'Ctrl + C' },
    {
      key: 'paste',
      label: t('menu.paste'),
      icon: ClipboardPaste,
      hint: 'Ctrl + V',
      disabled: !ctx.canEdit.value,
    },
    {
      key: 'clear',
      label: t('toolbar.clear'),
      icon: Eraser,
      hint: 'Delete',
      disabled: !ctx.canClear.value,
      separator: true,
    },
    {
      key: 'merge',
      label: t('toolbar.merge'),
      icon: Merge,
      hint: 'Ctrl + M',
      disabled: !ctx.canMerge.value,
      title: ctx.mergeBlock.value ? mergeBlockedText() : undefined,
      separator: true,
    },
    {
      key: 'split',
      label: t('toolbar.split'),
      icon: Split,
      hint: 'Ctrl + Shift + M',
      disabled: !ctx.canSplit.value,
      title: !ctx.canSplit.value && ctx.canEdit.value ? t('split.none') : undefined,
    },
  )
  // 对齐菜单的第一项上方要画分隔线
  const [first, ...rest] = alignItems(ctx)
  if (first) items.push({ ...first, separator: true }, ...rest)
  items.push({
    key: 'header',
    label: t(ctx.selectionAllHeader.value ? 'toolbar.unheader' : 'toolbar.header'),
    icon: LayoutPanelTop,
    disabled: !ctx.canEdit.value,
    separator: true,
  })
  return items
}

function mergeBlockedText(): string {
  if (ctx.mergeBlock.value === 'fewer-than-two') return t('merge.needSelection')
  return t('merge.blocked')
}

const items = computed<MenuItem[]>(() => {
  const target = state.value?.target
  if (!target) return []
  if (target.kind === 'row') return structureItems(ctx, 'rows')
  if (target.kind === 'col') return structureItems(ctx, 'cols')
  return cellItems(target)
})

/** 菜单完整显示在视口内：右方、下方放不下时向左、向上收 */
async function place(): Promise<void> {
  const current = state.value
  if (!current) return
  await nextTick()
  const rect = root.value?.getBoundingClientRect()
  const left = Math.max(8, Math.min(current.x, window.innerWidth - (rect?.width ?? 0) - 8))
  const top = Math.max(8, Math.min(current.y, window.innerHeight - (rect?.height ?? 0) - 8))
  style.value = { left: `${left}px`, top: `${top}px` }
  placed.value = true
  // 隐藏状态下 focus() 不起作用，等菜单显示出来再把焦点移过来
  await nextTick()
  menuEl.value?.focus()
}

function close(): void {
  ctx.closeContextMenu()
  ctx.focusGrid()
}

function select(key: string): void {
  const target = state.value?.target
  // 先收起菜单并把焦点交还表格；粘贴等异步操作不依赖菜单是否还在
  close()
  if (!target) return
  if (target.kind === 'row') {
    runStructureAction(ctx, 'rows', key)
  } else if (target.kind === 'col') {
    runStructureAction(ctx, 'cols', key)
  } else if (key === 'formula' || key === 'removeFormula') {
    const cell = cellAt(ctx.model.value, { row: target.row, col: target.col })
    if (!cell) return
    if (target.formulaIndex === null) {
      if (key === 'formula') ctx.openFormulaDialog({ cell, tokenIndex: null })
    } else if (key === 'removeFormula') {
      ctx.removeFormulaAt({ cell, tokenIndex: target.formulaIndex })
    } else {
      ctx.openFormulaDialog({ cell, tokenIndex: target.formulaIndex })
    }
  } else {
    runMenuAction(ctx, key)
  }
}

/** 按下鼠标的位置在菜单之外时关闭 */
function onPointerDown(event: PointerEvent): void {
  if (root.value?.contains(event.target as Node)) return
  ctx.closeContextMenu()
}

onMounted(() => {
  void place()
  document.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('scroll', close, true)
  window.addEventListener('resize', close)
  window.addEventListener('blur', close)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown, true)
  document.removeEventListener('scroll', close, true)
  window.removeEventListener('resize', close)
  window.removeEventListener('blur', close)
})

// 菜单开着时又在别处按下菜单键：位置变了，重新定位
watch(state, (current) => {
  if (current) void place()
})
</script>

<template>
  <div
    ref="root"
    class="te-context"
    :class="{ 'is-placed': placed }"
    :style="style"
    @contextmenu.prevent
  >
    <EditorMenu
      ref="menuEl"
      :items="items"
      :label="t('menu.label')"
      :autofocus="false"
      @select="select"
      @close="close"
    />
  </div>
</template>

<style scoped>
.te-context {
  position: fixed;
  z-index: 40;
}

.te-context:not(.is-placed) {
  visibility: hidden;
}
</style>
