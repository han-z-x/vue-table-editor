import { nextTick } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import {
  useTableEditor,
  type SelectionChangePayload,
  type TableEditorContext,
} from '../../src/composables/useTableEditor'
import { setLocale } from '../../src/core/i18n'
import { cellAt, listCells } from '../../src/core/model/table'
import { selectRows } from '../../src/core/selection'

// 第一行是表头；三列依次左对齐、右对齐、居中
const source = [
  '| 名称 | 数值 | 备注 |',
  '| :--- | ---: | :---: |',
  '| 甲 | 1 | a |',
  '| 乙 | 2 | b |',
  '| 丙 | 3 | c |',
].join('\n')

// m 跨第 1、2 行，位于第二列
const withMerged =
  '<table><tr><td>a</td><td rowspan="2">m</td></tr><tr><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>'

function createEditor(
  text = source,
  options: {
    readonly?: boolean
    onSelectionChange?: (payload: SelectionChangePayload) => void
  } = {},
) {
  const changes: string[] = []
  const editor = useTableEditor(
    () => ({ tableClass: '', outputIndent: false, readonly: options.readonly }),
    {
      onChange: (payload) => changes.push(payload.command.type),
      onSelectionChange: options.onSelectionChange,
    },
  )
  editor.load(text)
  return { editor, changes }
}

type Editor = TableEditorContext

/** 每个单元格的 [内容, 对齐, 是否表头]，按行列顺序 */
const cellsOf = (editor: Editor) =>
  listCells(editor.getTable()).map((loc) => [
    loc.cell.content[0]?.type === 'text' ? loc.cell.content[0].text : '',
    loc.cell.align ?? '-',
    loc.cell.header ? 'H' : 'd',
  ])

/** 各行的首列内容，用来看行的顺序 */
const firstColumn = (editor: Editor) =>
  editor
    .getTable()
    .cells.map((line) => (line[0]?.content[0]?.type === 'text' ? line[0].content[0].text : ''))

/** 按内容找到单元格，返回它们的 [内容, 对齐, 是否表头] */
function cellsWithText(editor: Editor, ...texts: string[]) {
  const found = cellsOf(editor).filter(([text]) => texts.includes(text as string))
  expect(found.map(([text]) => text)).toEqual(texts)
  return found
}

function selectBox(
  editor: Editor,
  startRow: number,
  startCol: number,
  endRow: number,
  endCol: number,
) {
  editor.selection.value = {
    mode: 'cells',
    anchor: { row: startRow, col: startCol },
    focus: { row: endRow, col: endCol },
  }
}

describe('对齐', () => {
  it('设置选区内单元格的对齐，并记入历史', () => {
    const { editor, changes } = createEditor()
    selectBox(editor, 1, 0, 2, 0)
    expect(editor.alignSelected('center')).toBe(true)
    expect(cellsWithText(editor, '甲', '乙')).toEqual([
      ['甲', 'center', 'd'],
      ['乙', 'center', 'd'],
    ])
    // 相邻的单元格不受影响
    expect(cellsWithText(editor, '1')[0][1]).toBe('right')
    expect(editor.selectionAlign.value).toBe('center')
    expect(editor.selectionHasAlign.value).toBe(true)
    expect(changes).toEqual(['setAlign'])
  })

  it('对齐没有变化时不产生历史记录', () => {
    const { editor, changes } = createEditor()
    selectBox(editor, 1, 1, 2, 1)
    // 这一列本来就有右对齐
    expect(editor.alignSelected('right')).toBe(false)
    expect(changes).toEqual([])
    expect(editor.canUndo.value).toBe(false)
  })

  it('清除对齐后单元格不再带对齐', () => {
    const { editor, changes } = createEditor()
    selectBox(editor, 1, 1, 2, 1)
    expect(editor.selectionHasAlign.value).toBe(true)
    expect(editor.alignSelected(null)).toBe(true)
    expect(cellsWithText(editor, '1', '2')).toEqual([
      ['1', '-', 'd'],
      ['2', '-', 'd'],
    ])
    // 表头行的对齐没有动
    expect(cellsWithText(editor, '数值')[0]).toEqual(['数值', 'right', 'H'])
    expect(editor.selectionHasAlign.value).toBe(false)
    expect(changes).toEqual(['setAlign'])
  })

  it('选区内的对齐不一致时，没有哪一项处于选中状态', () => {
    const { editor } = createEditor()
    selectBox(editor, 1, 0, 1, 1)
    expect(editor.selectionAlign.value).toBeNull()
    expect(editor.selectionHasAlign.value).toBe(true)
  })

  it('对齐不写入输出：设置对齐后单元格带对齐，输出的 HTML 里没有样式', () => {
    const { editor } = createEditor()
    selectBox(editor, 1, 0, 1, 0)
    expect(editor.alignSelected('right')).toBe(true)
    expect(cellsWithText(editor, '甲')[0]).toEqual(['甲', 'right', 'd'])
    expect(editor.getHtml()).toContain('<td>甲</td>')
    expect(editor.getHtml()).not.toContain('style=')
  })
})

describe('表头', () => {
  it('把选区内的单元格设为表头，输出为 th；再取消后恢复为 td', () => {
    const { editor, changes } = createEditor()
    // 初始选中的是表头单元格 A1
    expect(editor.selectionAllHeader.value).toBe(true)
    editor.selection.value = selectRows(editor.getTable(), 1)
    expect(editor.selectionAllHeader.value).toBe(false)
    expect(editor.setHeaderSelected(true)).toBe(true)
    expect(editor.selectionAllHeader.value).toBe(true)
    // 设为表头后输出为 th；对齐不写入输出
    expect(editor.getHtml()).toContain('<th>甲</th>')
    expect(editor.getHtml()).toContain('<th>1</th>')

    expect(editor.setHeaderSelected(false)).toBe(true)
    expect(editor.selectionAllHeader.value).toBe(false)
    expect(editor.getHtml()).toContain('<td>甲</td>')
    expect(changes).toEqual(['setHeader', 'setHeader'])
  })

  it('表头开关：按“是否全部为表头”取反，状态已一致时不产生历史', () => {
    const { editor, changes } = createEditor()
    const toggle = () => editor.setHeaderSelected(!editor.selectionAllHeader.value)
    // 第一行本来就是表头：取反为“取消表头”
    editor.selection.value = selectRows(editor.getTable(), 0)
    expect(toggle()).toBe(true)
    expect(editor.selectionAllHeader.value).toBe(false)
    expect(toggle()).toBe(true)
    expect(editor.selectionAllHeader.value).toBe(true)
    // 已经全是表头，再设一次没有变化
    editor.setHeaderSelected(true)
    expect(changes).toEqual(['setHeader', 'setHeader'])
  })
})

describe('移动行', () => {
  it('下移、上移各一位，选区保持原来的形状并跟着移动', () => {
    const { editor, changes } = createEditor()
    editor.selectCellAt(1, 1)
    expect(editor.canMoveRowsDown.value).toBe(true)
    expect(editor.moveRowsDown()).toBe(true)
    expect(firstColumn(editor)).toEqual(['名称', '乙', '甲', '丙'])
    // 选中的仍然是“甲”所在的单元格
    expect(editor.selection.value).toEqual({
      mode: 'cells',
      anchor: { row: 2, col: 1 },
      focus: { row: 2, col: 1 },
    })
    expect(editor.activeRef()).toBe('B3')
    expect(editor.rangeText.value).toBe('B3')
    expect(editor.canMoveRowsUp.value).toBe(true)

    expect(editor.moveRowsUp()).toBe(true)
    expect(firstColumn(editor)).toEqual(['名称', '甲', '乙', '丙'])
    expect(editor.rangeText.value).toBe('B2')
    expect(changes).toEqual(['moveRows', 'moveRows'])
  })

  it('选区跨越多行时整体移动', () => {
    const { editor } = createEditor()
    selectBox(editor, 1, 0, 2, 2)
    expect(editor.moveRowsDown()).toBe(true)
    expect(firstColumn(editor)).toEqual(['名称', '丙', '甲', '乙'])
    expect(editor.range.value).toEqual({ startRow: 2, endRow: 3, startCol: 0, endCol: 2 })
  })

  it('已在表格边缘时不能移动，不提示也不记入历史', () => {
    const { editor, changes } = createEditor()
    editor.selection.value = selectRows(editor.getTable(), 0)
    expect(editor.canMoveRowsUp.value).toBe(false)
    expect(editor.moveRowsUp()).toBe(false)
    editor.selection.value = selectRows(editor.getTable(), 3)
    expect(editor.canMoveRowsDown.value).toBe(false)
    expect(editor.moveRowsDown()).toBe(false)
    expect(editor.toast.value).toBeNull()
    expect(changes).toEqual([])
  })

  it('合并单元格伸出到选中的行之外，或占据相邻行时不能移动，并提示原因', () => {
    const { editor, changes } = createEditor(withMerged)
    // 第 2 行里有从上面伸进来的 m：不能上移
    editor.selection.value = selectRows(editor.getTable(), 1)
    expect(editor.canMoveRowsUp.value).toBe(false)
    expect(editor.moveRowsUp()).toBe(false)
    expect(editor.toast.value?.text).toBe('选区或相邻行内有跨行合并的单元格，无法移动行')
    // 第 3 行要与被 m 占据的第 2 行交换：不能上移
    editor.selection.value = selectRows(editor.getTable(), 2)
    expect(editor.canMoveRowsUp.value).toBe(false)
    expect(editor.moveRowsUp()).toBe(false)
    expect(changes).toEqual([])
  })

  it('合并单元格完整落在选中的行里时可以整体移动', () => {
    const { editor, changes } = createEditor(withMerged)
    editor.selection.value = selectRows(editor.getTable(), 0, 1)
    expect(editor.canMoveRowsDown.value).toBe(true)
    expect(editor.moveRowsDown()).toBe(true)
    expect(firstColumn(editor)).toEqual(['c', 'a', 'b'])
    expect(editor.getTable().cells[1][1]).toMatchObject({
      rowSpan: 2,
      content: [{ type: 'text', text: 'm' }],
    })
    expect(changes).toEqual(['moveRows'])
  })

  it('移动可以撤销、重做，选区随之恢复', () => {
    const { editor } = createEditor()
    editor.selectCellAt(3, 0)
    const before = editor.getTable()
    editor.moveRowsUp()
    expect(firstColumn(editor)).toEqual(['名称', '甲', '丙', '乙'])
    expect(editor.rangeText.value).toBe('A3')
    editor.undo()
    expect(editor.getTable()).toBe(before)
    expect(editor.rangeText.value).toBe('A4')
    editor.redo()
    expect(firstColumn(editor)).toEqual(['名称', '甲', '丙', '乙'])
    expect(editor.rangeText.value).toBe('A3')
  })
})

describe('移动列', () => {
  it('左移、右移各一位，选区跟着移动', () => {
    const { editor, changes } = createEditor()
    editor.selectCellAt(1, 0)
    expect(editor.canMoveColsLeft.value).toBe(false)
    expect(editor.canMoveColsRight.value).toBe(true)
    expect(editor.moveColsRight()).toBe(true)
    expect(cellsOf(editor).slice(3, 5)).toEqual([
      ['1', 'right', 'd'],
      ['甲', 'left', 'd'],
    ])
    // 选中的仍然是“甲”所在的单元格，现在在 B 列
    expect(editor.rangeText.value).toBe('B2')
    expect(editor.moveColsLeft()).toBe(true)
    expect(cellsOf(editor).slice(3, 5)).toEqual([
      ['甲', 'left', 'd'],
      ['1', 'right', 'd'],
    ])
    expect(changes).toEqual(['moveCols', 'moveCols'])
  })

  it('已被跨列合并的单元格挡住时不能移动，并提示原因', () => {
    // m 跨第 1、2 列，位于第一行
    const merged = '<table><tr><td colspan="2">m</td></tr><tr><td>a</td><td>b</td></tr></table>'
    const { editor, changes } = createEditor(merged)
    editor.selectCellAt(1, 1)
    expect(editor.canMoveColsLeft.value).toBe(false)
    expect(editor.moveColsLeft()).toBe(false)
    expect(editor.toast.value?.text).toBe('选区或相邻列内有跨列合并的单元格，无法移动列')
    expect(changes).toEqual([])
  })
})

describe('只读', () => {
  it('不能设置对齐、表头，也不能移动行列', () => {
    const { editor, changes } = createEditor(source, { readonly: true })
    const before = editor.getTable()
    expect(editor.alignSelected('center')).toBe(false)
    expect(editor.setHeaderSelected(true)).toBe(false)
    expect(editor.moveRowsDown()).toBe(false)
    expect(editor.moveColsRight()).toBe(false)
    expect(editor.canMoveRowsDown.value).toBe(false)
    expect(editor.canMoveColsLeft.value).toBe(false)
    expect(editor.selectionAlign.value).toBe('left')
    expect(editor.getTable()).toBe(before)
    expect(changes).toEqual([])
  })
})

/** 模拟一次右键；formulaIndex 有值表示点在了单元格里第几个公式上 */
function contextEvent(x: number, y: number, formulaIndex: number | null = null) {
  return {
    clientX: x,
    clientY: y,
    preventDefault: vi.fn(),
    target:
      formulaIndex === null
        ? null
        : { closest: () => ({ getAttribute: () => String(formulaIndex) }) },
  } as unknown as MouseEvent
}

describe('右键菜单', () => {
  const formulaSource =
    '<table><tr><td>位移 <span data-latex="s = vt">$s = vt$</span></td><td>$t$</td></tr><tr><td>c</td><td>d</td></tr></table>'

  it('右键点在选区之外的单元格上：先选中它，再记下菜单位置和目标', () => {
    const { editor } = createEditor()
    editor.selectCellAt(2, 2)
    const target = cellAt(editor.getTable(), { row: 1, col: 1 })
    if (!target) throw new Error('没有找到单元格')
    const event = contextEvent(120, 80)
    editor.onCellContextmenu(event, target)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(editor.selection.value).toEqual({
      mode: 'cells',
      anchor: { row: 1, col: 1 },
      focus: { row: 1, col: 1 },
    })
    expect(editor.contextMenu.value).toEqual({
      x: 120,
      y: 80,
      target: { kind: 'cell', row: 1, col: 1, formulaIndex: null },
    })
    editor.closeContextMenu()
    expect(editor.contextMenu.value).toBeNull()
  })

  it('右键点在已选中的单元格上：保留原来的多格选区', async () => {
    const { editor } = createEditor()
    selectBox(editor, 1, 0, 2, 1)
    // 选中的单元格 id 在下一次更新时才同步
    await nextTick()
    const before = editor.selection.value
    const target = cellAt(editor.getTable(), { row: 2, col: 1 })
    if (!target) throw new Error('没有找到单元格')
    editor.onCellContextmenu(contextEvent(0, 0), target)
    expect(editor.selection.value).toBe(before)
  })

  it('右键前先提交正在编辑的单元格', () => {
    const { editor, changes } = createEditor()
    const first = cellAt(editor.getTable(), { row: 0, col: 0 })
    const second = cellAt(editor.getTable(), { row: 1, col: 0 })
    if (!first || !second) throw new Error('没有找到单元格')
    editor.startEditing(first, { source: '改名' })
    editor.onCellContextmenu(contextEvent(0, 0), second)
    expect(editor.editing.value).toBeNull()
    expect(cellsOf(editor)[0][0]).toBe('改名')
    expect(changes).toEqual(['setCellContent'])
  })

  it('点在公式上时目标里带上它是第几个公式', () => {
    const { editor } = createEditor(formulaSource)
    const target = cellAt(editor.getTable(), { row: 0, col: 1 })
    if (!target) throw new Error('没有找到单元格')
    editor.onCellContextmenu(contextEvent(0, 0), target)
    expect(editor.contextMenu.value?.target).toMatchObject({ formulaIndex: null })
    editor.onCellContextmenu(contextEvent(0, 0, 0), target)
    expect(editor.contextMenu.value?.target).toMatchObject({ kind: 'cell', formulaIndex: 0 })
  })

  it('右键行号、列标：选中对应的行或列', () => {
    const { editor } = createEditor()
    const rowEvent = contextEvent(10, 60)
    editor.onRowContextmenu(rowEvent, 2)
    expect(rowEvent.preventDefault).toHaveBeenCalledTimes(1)
    expect(editor.selection.value).toEqual(selectRows(editor.getTable(), 2))
    expect(editor.contextMenu.value).toEqual({ x: 10, y: 60, target: { kind: 'row', row: 2 } })

    // 已经是多行选区且包含这一行：保留选区
    editor.selection.value = selectRows(editor.getTable(), 1, 2)
    editor.onRowContextmenu(contextEvent(0, 0), 2)
    expect(editor.selection.value).toEqual(selectRows(editor.getTable(), 1, 2))

    editor.onColContextmenu(contextEvent(200, 20), 1)
    expect(editor.selection.value.mode).toBe('cols')
    expect(editor.range.value).toEqual({ startRow: 0, endRow: 3, startCol: 1, endCol: 1 })
    expect(editor.contextMenu.value?.target).toEqual({ kind: 'col', col: 1 })
  })

  it('表格结构变化或重新载入后菜单关闭', async () => {
    const { editor } = createEditor()
    const target = cellAt(editor.getTable(), { row: 1, col: 1 })
    if (!target) throw new Error('没有找到单元格')
    editor.onCellContextmenu(contextEvent(0, 0), target)
    expect(editor.contextMenu.value).not.toBeNull()
    editor.insertRows('below')
    // 菜单在模型变化的下一次更新时关闭
    await nextTick()
    expect(editor.contextMenu.value).toBeNull()

    editor.onCellContextmenu(contextEvent(0, 0), target)
    editor.load(source)
    expect(editor.contextMenu.value).toBeNull()
  })

  it('只读时不弹出菜单', () => {
    const { editor } = createEditor(source, { readonly: true })
    const target = cellAt(editor.getTable(), { row: 1, col: 1 })
    if (!target) throw new Error('没有找到单元格')
    editor.onCellContextmenu(contextEvent(0, 0), target)
    editor.onRowContextmenu(contextEvent(0, 0), 1)
    editor.onColContextmenu(contextEvent(0, 0), 1)
    expect(editor.contextMenu.value).toBeNull()
  })

  it('菜单键 / Shift + F10 在活动单元格上打开菜单，再按一次关闭', () => {
    const { editor } = createEditor()
    editor.selectCellAt(2, 1)
    const press = (init: KeyboardEventInit) =>
      editor.onGridKeydown(new KeyboardEvent('keydown', { cancelable: true, ...init }))
    press({ key: 'F10', shiftKey: true })
    expect(editor.contextMenu.value?.target).toEqual({
      kind: 'cell',
      row: 2,
      col: 1,
      formulaIndex: null,
    })
    // 再次按下：切换为关闭
    press({ key: 'ContextMenu' })
    expect(editor.contextMenu.value).toBeNull()
  })
})

describe('selection-change 事件', () => {
  it('选区变化时触发，带上范围和活动单元格', async () => {
    const payloads: SelectionChangePayload[] = []
    const { editor } = createEditor(source, {
      onSelectionChange: (payload) => payloads.push(payload),
    })
    await nextTick()
    // 载入后的初始选区
    expect(payloads).toEqual([
      { range: { startRow: 0, startCol: 0, endRow: 0, endCol: 0 }, activeCell: { row: 0, col: 0 } },
    ])

    selectBox(editor, 1, 1, 2, 2)
    await nextTick()
    // 方向键把选区收成活动单元格下移一格后的单个单元格
    editor.onGridKeydown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }))
    await nextTick()
    expect(payloads.slice(1)).toEqual([
      { range: { startRow: 1, startCol: 1, endRow: 2, endCol: 2 }, activeCell: { row: 1, col: 1 } },
      { range: { startRow: 2, startCol: 1, endRow: 2, endCol: 1 }, activeCell: { row: 2, col: 1 } },
    ])
  })

  it('命令改变了选区时触发，只改内容、选区不变时不触发', async () => {
    const payloads: SelectionChangePayload[] = []
    const { editor } = createEditor(source, {
      onSelectionChange: (payload) => payloads.push(payload),
    })
    await nextTick()
    payloads.length = 0

    editor.selectCellAt(1, 0)
    await nextTick()
    payloads.length = 0
    const before = editor.selection.value

    // 只改内容：选区对象保持不变
    editor.alignSelected('center')
    await nextTick()
    expect(editor.selection.value).toBe(before)
    expect(payloads).toEqual([])

    // 插入行：选区变成新插入的行
    editor.insertRows('below')
    await nextTick()
    expect(payloads).toEqual([
      { range: { startRow: 2, startCol: 0, endRow: 2, endCol: 2 }, activeCell: { row: 2, col: 0 } },
    ])
  })

  it('范围总是完整包含合并单元格', async () => {
    const payloads: SelectionChangePayload[] = []
    const { editor } = createEditor(withMerged, {
      onSelectionChange: (payload) => payloads.push(payload),
    })
    editor.selectCellAt(1, 1)
    await nextTick()
    expect(payloads.at(-1)?.range).toEqual({ startRow: 0, endRow: 1, startCol: 1, endCol: 1 })
  })
})

describe('界面语言', () => {
  it('提示文字跟随当前语言', () => {
    const { editor } = createEditor()
    editor.mergeSelected()
    expect(editor.toast.value?.text).toBe('请先选中要合并的单元格（至少两个）')

    setLocale('en-US')
    try {
      editor.mergeSelected()
      expect(editor.toast.value?.text).toBe('Select at least two cells to merge')
    } finally {
      setLocale('zh-CN')
    }
  })
})
