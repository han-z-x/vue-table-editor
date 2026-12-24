<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, type ComponentPublicInstance } from 'vue'
import EditorCell from './EditorCell.vue'
import { useEditorContext } from '../composables/useTableEditor'
import { t } from '../core/i18n'
import { getCoverage } from '../core/model/table'
import type { LocatedCell } from '../core/model/types'
import { colLabel } from '../core/selection'

const ctx = useEditorContext('EditorTable')

const rowCount = ctx.rowCount
const colCount = ctx.colCount

/** 把表格元素交给编辑器上下文，键盘事件与焦点都落在它上面 */
function setGridElement(element: Element | ComponentPublicInstance | null): void {
  ctx.gridEl.value = element instanceof HTMLElement ? element : null
}

interface GridRow {
  row: number
  key: string
  cells: LocatedCell[]
}

/** 每一行的锚点单元格。行的 key 取首个单元格的 id，增删行时其余行可以复用 DOM */
const rows = computed<GridRow[]>(() => {
  const current = ctx.model.value
  const coverage = getCoverage(current)
  const result: GridRow[] = []
  for (let row = 0; row < current.rowCount; row++) {
    const cells: LocatedCell[] = []
    const line = coverage[row] ?? []
    for (let col = 0; col < current.colCount; col++) {
      const loc = line[col]
      if (loc && loc.row === row && loc.col === col) cells.push(loc)
    }
    result.push({ row, key: cells[0]?.cell.id ?? `row-${row}`, cells })
  }
  return result
})

const columnIndexes = computed(() => Array.from({ length: colCount.value }, (_, index) => index))

function rowInRange(row: number): boolean {
  return row >= ctx.range.value.startRow && row <= ctx.range.value.endRow
}

function colInRange(col: number): boolean {
  return col >= ctx.range.value.startCol && col <= ctx.range.value.endCol
}

const stopDragging = (): void => ctx.endDrag()

onMounted(() => {
  window.addEventListener('mouseup', stopDragging)
  window.addEventListener('blur', stopDragging)
})

onBeforeUnmount(() => {
  window.removeEventListener('mouseup', stopDragging)
  window.removeEventListener('blur', stopDragging)
})
</script>

<template>
  <div class="te-table-wrap">
    <div v-if="ctx.loadError.value" class="te-empty" role="status">
      <p class="te-empty__title">
        {{
          ctx.loadError.value.code === 'no-table' ? t('empty.noTable') : t('empty.invalidSource')
        }}
      </p>
      <p class="te-empty__detail">{{ ctx.loadError.value.message }}</p>
    </div>

    <template v-else>
      <div class="te-scroll">
        <table
          :ref="setGridElement"
          class="te-grid"
          role="grid"
          tabindex="0"
          :aria-label="t('grid.label')"
          :aria-rowcount="rowCount + 1"
          :aria-colcount="colCount + 1"
          @keydown="ctx.onGridKeydown"
          @copy="ctx.onGridCopy"
          @cut="ctx.onGridCut"
          @paste="ctx.onGridPaste"
          @contextmenu.prevent
          @dragstart.prevent
        >
          <thead class="te-chrome">
            <tr aria-rowindex="1">
              <th
                class="te-corner"
                :title="t('grid.selectAll')"
                :aria-label="t('grid.selectAll')"
                @mousedown="ctx.onCornerMousedown"
              />
              <th
                v-for="col in columnIndexes"
                :key="col"
                scope="col"
                class="te-col-head"
                :class="{ 'is-in-range': colInRange(col) }"
                :aria-colindex="col + 2"
                :aria-label="t('grid.selectCol', { col: colLabel(col) })"
                @mousedown="ctx.onColHeaderMousedown($event, col)"
                @mouseenter="ctx.onColHeaderMouseenter(col)"
                @contextmenu="ctx.onColContextmenu($event, col)"
              >
                {{ colLabel(col) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in rows" :key="item.key" :aria-rowindex="item.row + 2">
              <th
                scope="row"
                class="te-row-head"
                :class="{ 'is-in-range': rowInRange(item.row) }"
                @mousedown="ctx.onRowHeaderMousedown($event, item.row)"
                @mouseenter="ctx.onRowHeaderMouseenter(item.row)"
                @contextmenu="ctx.onRowContextmenu($event, item.row)"
              >
                {{ item.row + 1 }}
              </th>
              <EditorCell
                v-for="loc in item.cells"
                :key="loc.cell.id"
                :cell="loc.cell"
                :row="loc.row"
                :col="loc.col"
              />
            </tr>
          </tbody>
        </table>
      </div>

      <div class="te-status" aria-live="polite">
        <span>{{ t('status.size', { rows: rowCount, cols: colCount }) }}</span>
        <span>{{ t('status.selection', { ref: ctx.rangeText.value }) }}</span>
        <span v-if="ctx.selectedCount.value > 1">
          {{ t('status.cells', { count: ctx.selectedCount.value }) }}
        </span>
        <span v-if="ctx.isReadonly.value" class="te-status__readonly">{{
          t('status.readonly')
        }}</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
.te-table-wrap {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.te-scroll {
  overflow: auto;
  max-height: var(--te-max-height);
  border: 1px solid var(--te-color-border);
  border-radius: var(--te-radius);
  background: var(--te-color-surface);
}

/* 全屏时表格区占满剩余的高度，滚动留在表格区里，不带动后面的页面 */
.te-root--fullscreen .te-table-wrap {
  flex: 1;
  min-height: 0;
}

.te-root--fullscreen .te-scroll {
  flex: 1;
  min-height: 0;
  max-height: none;
  overscroll-behavior: contain;
}

.te-grid {
  border-collapse: separate;
  border-spacing: 0;
  font-size: var(--te-font-size);
  color: var(--te-color-text);
  user-select: none;
  outline: none;
}

.te-grid:focus-visible {
  box-shadow: inset 0 0 0 2px var(--te-color-primary);
}

/* 行号与列标固定在滚动区的边缘 */
.te-corner,
.te-col-head {
  position: sticky;
  top: 0;
  z-index: 3;
}

.te-corner,
.te-row-head {
  position: sticky;
  left: 0;
  z-index: 3;
}

.te-corner {
  z-index: 4;
}

.te-corner,
.te-col-head,
.te-row-head {
  padding: 3px 8px;
  border: 0 solid var(--te-color-border);
  background: var(--te-color-header-bg);
  color: var(--te-color-muted);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
  text-align: center;
  white-space: nowrap;
  cursor: pointer;
}

.te-col-head {
  min-width: 32px;
  border-right-width: 1px;
  border-bottom-width: 1px;
}

.te-row-head {
  min-width: 40px;
  border-right-width: 1px;
  border-bottom-width: 1px;
}

.te-corner {
  width: 40px;
  border-right-width: 1px;
  border-bottom-width: 1px;
}

.te-corner:hover,
.te-col-head:hover,
.te-row-head:hover {
  background: var(--te-color-primary-weak);
}

.te-col-head.is-in-range,
.te-row-head.is-in-range {
  background: var(--te-color-primary-weak);
  color: var(--te-color-primary);
}

.te-status {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  padding: 6px 2px 0;
  font-size: 12px;
  color: var(--te-color-muted);
}

.te-status__readonly {
  color: var(--te-color-primary);
}

.te-empty {
  padding: 48px 16px;
  border: 1px dashed var(--te-color-border);
  border-radius: var(--te-radius);
  background: var(--te-color-surface);
  text-align: center;
}

.te-empty__title {
  margin: 0;
  font-size: 15px;
  color: var(--te-color-text);
}

.te-empty__detail {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--te-color-muted);
}
</style>
