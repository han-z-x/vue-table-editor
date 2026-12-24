<script setup lang="ts">
import { nextTick, onMounted, ref, useId } from 'vue'
import { Check } from '@lucide/vue'
import type { MenuItem } from './menuItems'

/**
 * 菜单列表。工具栏的下拉菜单与右键菜单共用：
 * 只负责展示和键盘操作，位置与关闭时机由父组件决定。
 */
const props = defineProps<{
  items: MenuItem[]
  label: string
  /** 挂载后是否自动取得焦点。父组件要先定位、后显示菜单时设为 false，改调 focus() */
  autofocus?: boolean
}>()
const emit = defineEmits<{ select: [key: string]; close: [] }>()

const root = ref<HTMLElement | null>(null)
const id = useId()
/** 高亮的项的下标；键盘操作在可用的项之间移动 */
const activeIndex = ref(-1)

function focus(): void {
  root.value?.focus({ preventScroll: true })
}

function edgeEnabled(last: boolean): number {
  const { items } = props
  for (let step = 0; step < items.length; step++) {
    const index = last ? items.length - 1 - step : step
    if (!items[index].disabled) return index
  }
  return -1
}

/** 从 from 出发沿 direction 找下一个可用的项；其余项全部不可用时回到 from */
function nextEnabled(from: number, direction: 1 | -1): number {
  const { items } = props
  const count = items.length
  for (let step = 1; step <= count; step++) {
    const index = (((from + direction * step) % count) + count) % count
    if (!items[index].disabled) return index
  }
  return -1
}

function choose(index: number): void {
  const item = props.items[index]
  if (item && !item.disabled) emit('select', item.key)
}

function onKeydown(event: KeyboardEvent): void {
  const from = activeIndex.value
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (event.key === 'ArrowDown') {
      activeIndex.value = from < 0 ? edgeEnabled(false) : nextEnabled(from, 1)
    } else {
      activeIndex.value = from < 0 ? edgeEnabled(true) : nextEnabled(from, -1)
    }
  } else if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault()
    activeIndex.value = edgeEnabled(event.key === 'End')
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    if (from >= 0) choose(from)
  } else if (event.key === 'Escape' || event.key === 'Tab') {
    // Tab 不在菜单项之间移动，直接关闭
    event.preventDefault()
    emit('close')
  }
}

onMounted(async () => {
  // 以单选项开头的菜单（“对齐”下拉）默认高亮当前选中的项；其余菜单从第一项开始，
  // 免得键盘用户一打开就落在菜单中部的某个单选项上
  const startsWithRadio = props.items[0]?.checked !== undefined
  const checked = startsWithRadio ? props.items.findIndex((item) => item.checked) : -1
  activeIndex.value = checked >= 0 ? checked : edgeEnabled(false)
  if (props.autofocus === false) return
  await nextTick()
  focus()
})

defineExpose({ focus })
</script>

<template>
  <div
    :id="id"
    ref="root"
    class="te-menu"
    role="menu"
    :aria-label="label"
    tabindex="-1"
    :aria-activedescendant="activeIndex >= 0 ? `${id}-${activeIndex}` : undefined"
    @keydown="onKeydown"
  >
    <div
      v-for="(item, index) in items"
      :id="`${id}-${index}`"
      :key="item.key"
      class="te-menu-item"
      :class="{
        'is-active': index === activeIndex,
        'is-disabled': item.disabled,
        'is-danger': item.danger,
        'has-separator': item.separator,
      }"
      :role="item.checked === undefined ? 'menuitem' : 'menuitemradio'"
      :aria-checked="item.checked === undefined ? undefined : item.checked"
      :aria-disabled="item.disabled || undefined"
      :title="item.title"
      @mousemove="activeIndex = index"
      @mousedown.prevent
      @click="choose(index)"
    >
      <span class="te-menu-item__icon">
        <Check v-if="item.checked" />
        <component :is="item.icon" v-else-if="item.icon" />
      </span>
      <span class="te-menu-item__label">{{ item.label }}</span>
      <span v-if="item.hint" class="te-menu-item__hint">{{ item.hint }}</span>
    </div>
  </div>
</template>

<style scoped>
.te-menu {
  min-width: 176px;
  padding: 4px;
  border: 1px solid var(--te-color-border);
  border-radius: var(--te-radius);
  background: var(--te-color-surface);
  box-shadow: 0 6px 20px rgb(0 0 0 / 12%);
  color: var(--te-color-text);
  text-align: left;
  outline: none;
}

.te-menu-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  padding: 0 8px;
  border-radius: 4px;
  font-size: 13px;
  white-space: nowrap;
  user-select: none;
}

.te-menu-item.is-active:not(.is-disabled) {
  background: var(--te-color-header-bg);
}

.te-menu-item.is-disabled {
  color: var(--te-color-muted);
}

.te-menu-item.is-danger:not(.is-disabled) {
  color: var(--te-color-danger);
}

.te-menu-item.has-separator {
  margin-top: 5px;
}

/* 分隔线画在带 margin 的项的上方 */
.te-menu-item.has-separator::before {
  content: '';
  position: absolute;
  top: -3px;
  left: 4px;
  right: 4px;
  height: 1px;
  background: var(--te-color-border);
}

.te-menu-item__icon {
  display: inline-flex;
  width: 16px;
  height: 16px;
  flex: none;
}

.te-menu-item__icon svg {
  width: 16px;
  height: 16px;
}

.te-menu-item__label {
  flex: 1;
}

.te-menu-item__hint {
  color: var(--te-color-muted);
  font-size: 12px;
}
</style>
