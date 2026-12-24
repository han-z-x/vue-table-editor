<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  ChevronDown,
  Columns3,
  Eraser,
  LayoutPanelTop,
  Maximize,
  Merge,
  Minimize,
  Redo2,
  Rows3,
  Sigma,
  Split,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Undo2,
} from '@lucide/vue'
import EditorMenu from './EditorMenu.vue'
import { alignItems, runMenuAction, runStructureAction, structureItems } from './menuItems'
import { useEditorContext } from '../composables/useTableEditor'
import { t } from '../core/i18n'
import type { ToolbarConfig } from '../types/public'

const props = defineProps<{ config?: ToolbarConfig }>()

const ctx = useEditorContext('EditorToolbar')

type Menu = 'rows' | 'cols' | 'align'

const openMenu = ref<Menu | null>(null)
const root = ref<HTMLElement | null>(null)

/** 分组默认显示，配置为 false 时隐藏 */
function shown(group: keyof ToolbarConfig): boolean {
  return props.config?.[group] !== false
}

const rowItems = computed(() => structureItems(ctx, 'rows'))
const colItems = computed(() => structureItems(ctx, 'cols'))
const alignMenuItems = computed(() => alignItems(ctx))

const ALIGN_ICONS = {
  left: TextAlignStart,
  center: TextAlignCenter,
  right: TextAlignEnd,
} as const
// “对齐”按钮的图标跟随选区当前的对齐
const alignIcon = computed(() => ALIGN_ICONS[ctx.selectionAlign.value ?? 'left'])

// 编辑框的光标落在公式里时，“插入公式”变为“编辑公式”
const formulaLabel = computed(() =>
  t(ctx.editingFormula.value ? 'toolbar.editFormula' : 'toolbar.insertFormula'),
)

// 不能合并、拆分时按钮禁用，原因写在悬停提示里
const mergeTitle = computed(() => {
  if (ctx.mergeBlock.value === 'fewer-than-two') return t('merge.needSelection')
  if (ctx.mergeBlock.value) return t('merge.blocked')
  return t('toolbar.mergeHint', { label: t('toolbar.merge') })
})
const splitTitle = computed(() =>
  ctx.canSplit.value || !ctx.canEdit.value
    ? t('toolbar.splitHint', { label: t('toolbar.split') })
    : t('split.none'),
)

const fullscreenTitle = computed(() =>
  t(ctx.isFullscreen.value ? 'toolbar.exitFullscreen' : 'toolbar.fullscreen'),
)

function toggleFullscreen(): void {
  // 进入全屏后把焦点放回表格：之后的 Esc 才能退出全屏
  void ctx.toggleFullscreen().then(() => ctx.focusGrid())
}

function toggle(menu: Menu): void {
  openMenu.value = openMenu.value === menu ? null : menu
}

/** 收起下拉菜单，并把焦点交还给表格 */
function closeMenu(): void {
  openMenu.value = null
  ctx.focusGrid()
}

/** 执行操作后收起菜单，并把焦点交还给表格 */
function run(action: () => boolean | void): void {
  openMenu.value = null
  action()
  ctx.focusGrid()
}

function onRowsSelect(key: string): void {
  run(() => runStructureAction(ctx, 'rows', key))
}

function onColsSelect(key: string): void {
  run(() => runStructureAction(ctx, 'cols', key))
}

function onAlignSelect(key: string): void {
  run(() => runMenuAction(ctx, key))
}

function closeOnOutside(event: MouseEvent): void {
  if (root.value && !root.value.contains(event.target as Node)) openMenu.value = null
}

onMounted(() => document.addEventListener('mousedown', closeOnOutside))
onBeforeUnmount(() => document.removeEventListener('mousedown', closeOnOutside))
</script>

<template>
  <div ref="root" class="te-toolbar" role="toolbar" :aria-label="t('toolbar.label')">
    <div v-if="shown('history')" class="te-toolbar__group">
      <button
        type="button"
        class="te-btn te-btn--icon"
        :disabled="!ctx.canUndo.value"
        :title="t('toolbar.undo')"
        :aria-label="t('toolbar.undo')"
        @click="run(ctx.undo)"
      >
        <Undo2 />
      </button>
      <button
        type="button"
        class="te-btn te-btn--icon"
        :disabled="!ctx.canRedo.value"
        :title="t('toolbar.redo')"
        :aria-label="t('toolbar.redo')"
        @click="run(ctx.redo)"
      >
        <Redo2 />
      </button>
    </div>

    <div v-if="shown('rows')" class="te-toolbar__group">
      <div class="te-dropdown">
        <button
          type="button"
          class="te-btn"
          aria-haspopup="menu"
          :aria-expanded="openMenu === 'rows'"
          @click="toggle('rows')"
          @keydown.down.prevent="openMenu = 'rows'"
        >
          <Rows3 />
          <span>{{ t('toolbar.row') }}</span>
          <ChevronDown class="te-caret" />
        </button>
        <EditorMenu
          v-if="openMenu === 'rows'"
          class="te-dropdown__menu"
          :items="rowItems"
          :label="t('toolbar.row')"
          @select="onRowsSelect"
          @close="closeMenu"
        />
      </div>
    </div>

    <div v-if="shown('cols')" class="te-toolbar__group">
      <div class="te-dropdown">
        <button
          type="button"
          class="te-btn"
          aria-haspopup="menu"
          :aria-expanded="openMenu === 'cols'"
          @click="toggle('cols')"
          @keydown.down.prevent="openMenu = 'cols'"
        >
          <Columns3 />
          <span>{{ t('toolbar.col') }}</span>
          <ChevronDown class="te-caret" />
        </button>
        <EditorMenu
          v-if="openMenu === 'cols'"
          class="te-dropdown__menu"
          :items="colItems"
          :label="t('toolbar.col')"
          @select="onColsSelect"
          @close="closeMenu"
        />
      </div>
    </div>

    <div v-if="shown('merge')" class="te-toolbar__group">
      <button
        type="button"
        class="te-btn"
        :disabled="!ctx.canMerge.value"
        :title="mergeTitle"
        @click="run(ctx.mergeSelected)"
      >
        <Merge />
        <span>{{ t('toolbar.merge') }}</span>
      </button>
      <button
        type="button"
        class="te-btn"
        :disabled="!ctx.canSplit.value"
        :title="splitTitle"
        @click="run(ctx.splitSelected)"
      >
        <Split />
        <span>{{ t('toolbar.split') }}</span>
      </button>
    </div>

    <div v-if="shown('align')" class="te-toolbar__group">
      <div class="te-dropdown">
        <button
          type="button"
          class="te-btn"
          aria-haspopup="menu"
          :aria-expanded="openMenu === 'align'"
          @click="toggle('align')"
          @keydown.down.prevent="openMenu = 'align'"
        >
          <component :is="alignIcon" />
          <span>{{ t('toolbar.align') }}</span>
          <ChevronDown class="te-caret" />
        </button>
        <EditorMenu
          v-if="openMenu === 'align'"
          class="te-dropdown__menu"
          :items="alignMenuItems"
          :label="t('toolbar.align')"
          @select="onAlignSelect"
          @close="closeMenu"
        />
      </div>
      <button
        type="button"
        class="te-btn"
        :disabled="!ctx.canEdit.value"
        :title="t('toolbar.headerTitle')"
        :aria-pressed="ctx.selectionAllHeader.value"
        @click="run(() => runMenuAction(ctx, 'header'))"
      >
        <LayoutPanelTop />
        <span>{{ t('toolbar.headerToggle') }}</span>
      </button>
    </div>

    <div v-if="shown('formula')" class="te-toolbar__group">
      <!-- mousedown 不抢焦点：单元格正在编辑时，编辑框里的光标位置得以保留 -->
      <button
        type="button"
        class="te-btn"
        :disabled="!ctx.canEdit.value"
        :title="t('toolbar.formulaHint', { label: formulaLabel })"
        @mousedown.prevent
        @click="ctx.openFormulaDialog()"
      >
        <Sigma />
        <span>{{ formulaLabel }}</span>
      </button>
    </div>

    <div v-if="shown('clear')" class="te-toolbar__group">
      <button
        type="button"
        class="te-btn"
        :disabled="!ctx.canClear.value"
        :title="t('toolbar.clear')"
        @click="run(ctx.clearSelected)"
      >
        <Eraser />
        <span>{{ t('toolbar.clear') }}</span>
      </button>
    </div>

    <div v-if="shown('fullscreen')" class="te-toolbar__group te-toolbar__group--end">
      <button
        type="button"
        class="te-btn te-btn--icon"
        :title="fullscreenTitle"
        :aria-label="fullscreenTitle"
        :aria-pressed="ctx.isFullscreen.value"
        @click="toggleFullscreen"
      >
        <Minimize v-if="ctx.isFullscreen.value" />
        <Maximize v-else />
      </button>
    </div>
  </div>
</template>

<style scoped>
.te-toolbar {
  position: relative;
  z-index: 30;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  margin-bottom: -1px;
  padding: 6px 8px;
  border: 1px solid var(--te-color-border);
  border-radius: var(--te-radius) var(--te-radius) 0 0;
  background: var(--te-color-surface);
}

.te-toolbar__group {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

/* 分组之间画分隔线；被隐藏的分组不占位 */
.te-toolbar__group + .te-toolbar__group {
  padding-left: 8px;
  margin-left: 6px;
  border-left: 1px solid var(--te-color-border);
}

/* 全屏开关靠右，与前面的分组隔开 */
.te-toolbar__group.te-toolbar__group--end {
  margin-left: auto;
}

.te-caret {
  width: 14px !important;
  color: var(--te-color-muted);
}

.te-dropdown {
  position: relative;
  display: inline-flex;
}

.te-dropdown__menu {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 1;
}
</style>
