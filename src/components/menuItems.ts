import type { Component } from 'vue'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  MoveDown,
  MoveLeft,
  MoveRight,
  MoveUp,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Trash2,
  X,
} from '@lucide/vue'
import type { TableEditorContext } from '../composables/useTableEditor'
import { t } from '../core/i18n'

/** 菜单项。工具栏的下拉菜单与右键菜单共用。 */
export interface MenuItem {
  key: string
  label: string
  icon?: Component
  /** 右侧的按键提示 */
  hint?: string
  /** 悬停提示，通常是不可用时的原因 */
  title?: string
  disabled?: boolean
  /** 单选项：true 表示当前选中；不是单选项时为 undefined */
  checked?: boolean
  danger?: boolean
  /** 在这一项上方画分隔线 */
  separator?: boolean
}

/** “行”“列”菜单，以及右键行号、列标时的菜单 */
export function structureItems(ctx: TableEditorContext, group: 'rows' | 'cols'): MenuItem[] {
  const rows = group === 'rows'
  const range = ctx.range.value
  const start = rows ? range.startRow : range.startCol
  const end = rows ? range.endRow : range.endCol
  const last = (rows ? ctx.rowCount.value : ctx.colCount.value) - 1
  const canBefore = rows ? ctx.canMoveRowsUp.value : ctx.canMoveColsLeft.value
  const canAfter = rows ? ctx.canMoveRowsDown.value : ctx.canMoveColsRight.value
  // 已在表格边缘时静默禁用；被合并单元格挡住时提示原因
  const reasonBlocked = t(rows ? 'toast.moveRowsBlocked' : 'toast.moveColsBlocked')
  return [
    {
      key: 'insertBefore',
      label: t(rows ? 'toolbar.insertRowAbove' : 'toolbar.insertColLeft'),
      icon: rows ? ArrowUp : ArrowLeft,
      disabled: !ctx.canEdit.value,
    },
    {
      key: 'insertAfter',
      label: t(rows ? 'toolbar.insertRowBelow' : 'toolbar.insertColRight'),
      icon: rows ? ArrowDown : ArrowRight,
      disabled: !ctx.canEdit.value,
    },
    {
      key: 'delete',
      label: t(rows ? 'toolbar.deleteRow' : 'toolbar.deleteCol'),
      icon: Trash2,
      danger: true,
      disabled: rows ? !ctx.canDeleteRows.value : !ctx.canDeleteCols.value,
    },
    {
      key: 'moveBefore',
      label: t(rows ? 'toolbar.moveRowUp' : 'toolbar.moveColLeft'),
      icon: rows ? MoveUp : MoveLeft,
      disabled: !canBefore,
      title: !canBefore && start > 0 ? reasonBlocked : undefined,
      separator: true,
    },
    {
      key: 'moveAfter',
      label: t(rows ? 'toolbar.moveRowDown' : 'toolbar.moveColRight'),
      icon: rows ? MoveDown : MoveRight,
      disabled: !canAfter,
      title: !canAfter && end < last ? reasonBlocked : undefined,
    },
  ]
}

/** 对齐菜单：左对齐、居中、右对齐是单选项，另有一项清除对齐 */
export function alignItems(ctx: TableEditorContext): MenuItem[] {
  const disabled = !ctx.canEdit.value
  const current = ctx.selectionAlign.value
  const option = (key: string, label: string, icon: Component, align: string): MenuItem => ({
    key,
    label,
    icon,
    checked: current === align,
    disabled,
  })
  return [
    option('alignLeft', t('toolbar.alignLeft'), TextAlignStart, 'left'),
    option('alignCenter', t('toolbar.alignCenter'), TextAlignCenter, 'center'),
    option('alignRight', t('toolbar.alignRight'), TextAlignEnd, 'right'),
    {
      key: 'alignNone',
      label: t('toolbar.alignNone'),
      icon: X,
      disabled: disabled || !ctx.selectionHasAlign.value,
      separator: true,
    },
  ]
}

/** 执行“行”“列”菜单里的操作 */
export function runStructureAction(
  ctx: TableEditorContext,
  group: 'rows' | 'cols',
  key: string,
): void {
  if (group === 'rows') {
    if (key === 'insertBefore') ctx.insertRows('above')
    else if (key === 'insertAfter') ctx.insertRows('below')
    else if (key === 'delete') ctx.deleteRows()
    else if (key === 'moveBefore') ctx.moveRowsUp()
    else if (key === 'moveAfter') ctx.moveRowsDown()
    return
  }
  if (key === 'insertBefore') ctx.insertCols('left')
  else if (key === 'insertAfter') ctx.insertCols('right')
  else if (key === 'delete') ctx.deleteCols()
  else if (key === 'moveBefore') ctx.moveColsLeft()
  else if (key === 'moveAfter') ctx.moveColsRight()
}

/**
 * 执行与行列无关的菜单操作：对齐、表头、合并拆分、清空、剪贴板。
 * 剪贴板操作是异步的，这里不等待结果。
 */
export function runMenuAction(ctx: TableEditorContext, key: string): void {
  switch (key) {
    case 'alignLeft':
      ctx.alignSelected('left')
      return
    case 'alignCenter':
      ctx.alignSelected('center')
      return
    case 'alignRight':
      ctx.alignSelected('right')
      return
    case 'alignNone':
      ctx.alignSelected(null)
      return
    case 'header':
      ctx.setHeaderSelected(!ctx.selectionAllHeader.value)
      return
    case 'merge':
      ctx.mergeSelected()
      return
    case 'split':
      ctx.splitSelected()
      return
    case 'clear':
      ctx.clearSelected()
      return
    case 'cut':
      void ctx.cutSelection()
      return
    case 'copy':
      void ctx.copySelection()
      return
    case 'paste':
      void ctx.pasteSelection()
  }
}
