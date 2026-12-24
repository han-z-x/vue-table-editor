import { describe, expect, it } from 'vitest'
import { useTableEditor, type TableEditorContext } from '../../src/composables/useTableEditor'
import { cellAt, contentToPlainText, listCells } from '../../src/core/model/table'

// HTML 源码里的公式是 KaTeX 标记或 data-latex 占位元素；$...$ 只是普通文字
const source =
  '<table><tr><td>速度</td><td>位移 <span data-latex="s = vt">$s = vt$</span></td></tr></table>'

function createEditor(settings: { readonly?: boolean } = {}) {
  const changes: string[] = []
  const editor = useTableEditor(() => ({ tableClass: '', outputIndent: false, ...settings }), {
    onChange: (payload) => changes.push(payload.command.type),
  })
  editor.load(source, 'html', 0)
  return { editor, changes }
}

/** B1 单元格的内容 */
const contentOf = (editor: ReturnType<typeof useTableEditor>) =>
  editor.getTable().cells[0][1]?.content

/** 把光标放进 B1 的编辑框并打开公式弹窗 */
function openWhileEditing(editor: ReturnType<typeof useTableEditor>, caret: number) {
  editor.selectCellAt(0, 1)
  const loc = editor.activeCell.value
  if (!loc) throw new Error('没有活动单元格')
  editor.startEditing(loc)
  editor.setEditorCaret(caret, caret)
  editor.openFormulaDialog()
}

describe('公式弹窗：单元格原本不在编辑态', () => {
  it('点击公式打开编辑弹窗，带入原来的 LaTeX', () => {
    const { editor } = createEditor()
    const cell = cellAt(editor.getTable(), { row: 0, col: 1 })
    if (!cell) throw new Error('没有找到单元格')
    editor.openFormulaDialog({ cell, tokenIndex: 0 })
    expect(editor.formulaDialog.value).toMatchObject({
      mode: 'edit',
      latex: 's = vt',
      holdEditing: true,
    })
    // 编辑框里显示的是带 $ 的源码形态
    expect(editor.editing.value?.source).toBe('位移 $s = vt$')
  })

  it('确认后写回公式、退出编辑态并触发 change', () => {
    const { editor, changes } = createEditor()
    const cell = cellAt(editor.getTable(), { row: 0, col: 1 })
    if (!cell) throw new Error('没有找到单元格')
    editor.openFormulaDialog({ cell, tokenIndex: 0 })
    editor.confirmFormulaDialog('\\vec{s} = \\vec{v}t')
    expect(editor.formulaDialog.value).toBeNull()
    expect(editor.editing.value).toBeNull()
    expect(contentOf(editor)).toEqual([
      { type: 'text', text: '位移 ' },
      { type: 'formula', latex: '\\vec{s} = \\vec{v}t' },
    ])
    expect(changes).toEqual(['setCellContent'])
  })

  it('删除公式只去掉公式，文字保留', () => {
    const { editor } = createEditor()
    const cell = cellAt(editor.getTable(), { row: 0, col: 1 })
    if (!cell) throw new Error('没有找到单元格')
    editor.openFormulaDialog({ cell, tokenIndex: 0 })
    editor.removeFormula()
    expect(editor.formulaDialog.value).toBeNull()
    expect(editor.editing.value).toBeNull()
    expect(contentOf(editor)).toEqual([{ type: 'text', text: '位移' }])
  })

  it('取消后内容不变，也不会触发 change', () => {
    const { editor, changes } = createEditor()
    const cell = cellAt(editor.getTable(), { row: 0, col: 1 })
    if (!cell) throw new Error('没有找到单元格')
    editor.openFormulaDialog({ cell, tokenIndex: 0 })
    editor.cancelFormulaDialog()
    expect(editor.formulaDialog.value).toBeNull()
    expect(editor.editing.value).toBeNull()
    expect(contentOf(editor)).toEqual(cell.cell.content)
    expect(changes).toEqual([])
  })

  it('插入公式时，文字与公式之间自动补空格', () => {
    const { editor } = createEditor()
    editor.selectCellAt(0, 1)
    editor.openFormulaDialog()
    // 单元格里已有公式：插入到末尾
    editor.confirmFormulaDialog('t')
    expect(editor.editing.value).toBeNull()
    expect(contentOf(editor)).toEqual([
      { type: 'text', text: '位移 ' },
      { type: 'formula', latex: 's = vt' },
      { type: 'formula', latex: 't' },
    ])
  })

  it('有问题的 LaTeX 不会被写入', () => {
    const { editor, changes } = createEditor()
    const cell = cellAt(editor.getTable(), { row: 0, col: 1 })
    if (!cell) throw new Error('没有找到单元格')
    editor.openFormulaDialog({ cell, tokenIndex: 0 })
    editor.confirmFormulaDialog('\\foo')
    // 弹窗保持打开，等用户修正
    expect(editor.formulaDialog.value?.mode).toBe('edit')
    expect(contentOf(editor)).toEqual(cell.cell.content)
    expect(changes).toEqual([])
  })

  it('公式操作可以撤销和重做', () => {
    const { editor } = createEditor()
    const before = contentOf(editor)
    const cell = cellAt(editor.getTable(), { row: 0, col: 1 })
    if (!cell) throw new Error('没有找到单元格')
    editor.openFormulaDialog({ cell, tokenIndex: 0 })
    editor.removeFormula()
    expect(contentOf(editor)).toEqual([{ type: 'text', text: '位移' }])
    editor.undo()
    expect(contentOf(editor)).toEqual(before)
    editor.redo()
    expect(contentOf(editor)).toEqual([{ type: 'text', text: '位移' }])
  })

  it('只读时不打开弹窗', () => {
    const { editor } = createEditor({ readonly: true })
    editor.selectCellAt(0, 1)
    editor.openFormulaDialog()
    expect(editor.formulaDialog.value).toBeNull()
    expect(editor.editing.value).toBeNull()
  })
})

describe('公式弹窗：单元格正在编辑', () => {
  it('光标在公式里时打开的是编辑弹窗，确认后继续编辑并把光标放到公式后面', () => {
    const { editor } = createEditor()
    // 位移 $s = vt$：公式占 [3, 9)
    openWhileEditing(editor, 5)
    expect(editor.formulaDialog.value).toMatchObject({
      mode: 'edit',
      latex: 's = vt',
      holdEditing: false,
    })
    editor.confirmFormulaDialog('x')
    expect(editor.editing.value?.source).toBe('位移 $x$')
    expect(editor.caretRequest.value).toMatchObject({ at: 6, end: 6 })
  })

  it('弹窗打开期间编辑框失焦不会结束编辑', () => {
    const { editor } = createEditor()
    openWhileEditing(editor, 5)
    // 弹窗夺走焦点时编辑框触发 blur
    editor.commitEditing('stay')
    expect(editor.editing.value?.source).toBe('位移 $s = vt$')
    editor.confirmFormulaDialog('x')
    expect(editor.editing.value?.source).toBe('位移 $x$')
  })

  it('光标在文字里时打开的是插入弹窗，公式插到光标所在的位置', () => {
    const { editor } = createEditor()
    openWhileEditing(editor, 2)
    expect(editor.formulaDialog.value).toMatchObject({
      mode: 'insert',
      holdEditing: false,
      range: { start: 2, end: 2 },
    })
    editor.confirmFormulaDialog('v')
    expect(editor.editing.value?.source).toBe('位移 $v$ $s = vt$')
  })

  it('选中的文字被公式替换', () => {
    const { editor } = createEditor()
    editor.selectCellAt(0, 1)
    const loc = editor.activeCell.value
    if (!loc) throw new Error('没有活动单元格')
    editor.startEditing(loc)
    // 选中开头的“位移”
    editor.setEditorCaret(0, 2)
    editor.openFormulaDialog()
    expect(editor.formulaDialog.value).toMatchObject({
      mode: 'insert',
      range: { start: 0, end: 2 },
    })
    editor.confirmFormulaDialog('l')
    expect(editor.editing.value?.source).toBe('$l$ $s = vt$')
  })

  it('取消后光标恢复到打开弹窗时的位置', () => {
    const { editor } = createEditor()
    openWhileEditing(editor, 1)
    editor.cancelFormulaDialog()
    expect(editor.formulaDialog.value).toBeNull()
    expect(editor.editing.value?.source).toBe('位移 $s = vt$')
    expect(editor.caretRequest.value).toMatchObject({ at: 1, end: 1 })
  })
})

describe('validate', () => {
  it('列出语法有误的公式、所在单元格与中文提示', () => {
    const { editor } = createEditor()
    editor.selectCellAt(0, 0)
    const loc = editor.activeCell.value
    if (!loc) throw new Error('没有活动单元格')
    editor.startEditing(loc)
    editor.setEditorSource('$\\foo$ 与 $x$')
    editor.commitEditing()
    expect(editor.validate()).toEqual([
      { cellId: loc.cell.id, row: 0, col: 0, latex: '\\foo', message: '未知的命令 \\foo' },
    ])
  })
})

describe('合并与拆分', () => {
  const plain = '<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>'
  // m 跨两行，位于第二列
  const withMerged =
    '<table><tr><td>a</td><td rowspan="2">m</td><td>c</td></tr><tr><td>d</td><td>f</td></tr></table>'

  function createEditorOf(source: string, settings: { readonly?: boolean } = {}) {
    const changes: string[] = []
    const editor = useTableEditor(() => ({ tableClass: '', outputIndent: false, ...settings }), {
      onChange: (payload) => changes.push(payload.command.type),
    })
    editor.load(source, 'html', 0)
    return { editor, changes }
  }

  /** 选中一个矩形区域 */
  function selectBox(
    editor: TableEditorContext,
    startRow: number,
    startCol: number,
    endRow: number,
    endCol: number,
  ): void {
    editor.selection.value = {
      mode: 'cells',
      anchor: { row: startRow, col: startCol },
      focus: { row: endRow, col: endCol },
    }
  }

  /** 各单元格的跨度与内容 */
  const outline = (editor: TableEditorContext) =>
    listCells(editor.getTable()).map((loc) => [
      loc.cell.rowSpan,
      loc.cell.colSpan,
      contentToPlainText(loc.cell.content),
    ])

  it('只选中一个单元格时不能合并，用快捷键触发会给出提示', () => {
    const { editor, changes } = createEditorOf(plain)
    expect(editor.mergeBlock.value).toBe('fewer-than-two')
    expect(editor.canMerge.value).toBe(false)
    expect(editor.canSplit.value).toBe(false)
    expect(editor.mergeSelected()).toBe(false)
    expect(editor.toast.value?.text).toBe('请先选中要合并的单元格（至少两个）')
    expect(changes).toEqual([])
  })

  it('合并后活动单元格为新单元格，选区是它的覆盖范围', () => {
    const { editor, changes } = createEditorOf(plain)
    selectBox(editor, 0, 0, 1, 1)
    expect(editor.canMerge.value).toBe(true)
    expect(editor.mergeSelected()).toBe(true)
    const merged = editor.getTable().cells[0][0]
    expect(merged).toMatchObject({
      rowSpan: 2,
      colSpan: 2,
      content: [{ type: 'text', text: 'a\nb\nc\nd' }],
    })
    expect(editor.activeCell.value?.cell.id).toBe(merged?.id)
    expect(editor.range.value).toEqual({ startRow: 0, startCol: 0, endRow: 1, endCol: 1 })
    expect(editor.rangeText.value).toBe('A1:B2')
    expect(editor.canMerge.value).toBe(false)
    expect(editor.canSplit.value).toBe(true)
    expect(changes).toEqual(['mergeCells'])
  })

  it('选区里有合并单元格跨越边界时不能合并，并提示原因', () => {
    const { editor, changes } = createEditorOf(withMerged)
    // 第一行 A 到 C：m 延伸到第二行
    selectBox(editor, 0, 0, 0, 2)
    expect(editor.mergeBlock.value).toBe('not-contained')
    expect(editor.canMerge.value).toBe(false)
    expect(editor.mergeSelected()).toBe(false)
    expect(editor.toast.value?.text).toBe('无法合并：选区未完整包含合并单元格')
    expect(outline(editor)).toEqual([
      [1, 1, 'a'],
      [2, 1, 'm'],
      [1, 1, 'c'],
      [1, 1, 'd'],
      [1, 1, 'f'],
    ])
    expect(changes).toEqual([])
  })

  it('拆分后全部变为 1×1，选区是被拆分单元格原来的范围', () => {
    const { editor, changes } = createEditorOf(plain)
    selectBox(editor, 0, 0, 1, 1)
    editor.mergeSelected()
    expect(editor.splitSelected()).toBe(true)
    // 合并时拼起来的内容留在左上角，其余单元格为空
    expect(outline(editor)).toEqual([
      [1, 1, 'a\nb\nc\nd'],
      [1, 1, ''],
      [1, 1, ''],
      [1, 1, ''],
    ])
    // 选区保持为原来的 2×2，方便再次合并
    expect(editor.selection.value).toEqual({
      mode: 'cells',
      anchor: { row: 0, col: 0 },
      focus: { row: 1, col: 1 },
    })
    expect(editor.canSplit.value).toBe(false)
    expect(editor.canMerge.value).toBe(true)
    expect(changes).toEqual(['mergeCells', 'splitCells'])
  })

  it('快捷键：Ctrl+M 合并，Ctrl+Shift+M 拆分', () => {
    const { editor, changes } = createEditorOf(plain)
    const press = (init: KeyboardEventInit) =>
      editor.onGridKeydown(new KeyboardEvent('keydown', { key: 'm', ctrlKey: true, ...init }))
    selectBox(editor, 0, 0, 0, 1)
    press({})
    expect(outline(editor)).toEqual([
      [1, 2, 'a\nb'],
      [1, 1, 'c'],
      [1, 1, 'd'],
    ])
    press({ shiftKey: true })
    expect(outline(editor)).toEqual([
      [1, 1, 'a\nb'],
      [1, 1, ''],
      [1, 1, 'c'],
      [1, 1, 'd'],
    ])
    expect(changes).toEqual(['mergeCells', 'splitCells'])
  })

  it('合并与拆分都可以撤销、重做，选区随之恢复', () => {
    const { editor } = createEditorOf(withMerged)
    selectBox(editor, 0, 1, 1, 1)
    const before = editor.getTable()
    const selectionBefore = editor.selection.value
    editor.splitSelected()
    expect(editor.getTable().cells[0][1]?.rowSpan).toBe(1)
    editor.undo()
    expect(editor.getTable()).toBe(before)
    expect(editor.selection.value).toEqual(selectionBefore)
    editor.redo()
    expect(editor.getTable().cells[0][1]?.rowSpan).toBe(1)
    expect(editor.selection.value).toEqual({
      mode: 'cells',
      anchor: { row: 0, col: 1 },
      focus: { row: 1, col: 1 },
    })
  })

  it('只读时不能合并、拆分', () => {
    const { editor, changes } = createEditorOf(withMerged, { readonly: true })
    selectBox(editor, 0, 0, 0, 1)
    expect(editor.canMerge.value).toBe(false)
    expect(editor.mergeSelected()).toBe(false)
    selectBox(editor, 0, 1, 1, 1)
    expect(editor.canSplit.value).toBe(false)
    expect(editor.splitSelected()).toBe(false)
    expect(changes).toEqual([])
  })

  it('合并后的单元格在插入、删除行列时正确变化', () => {
    const { editor } = createEditorOf(plain)
    // 把 A1、A2 合并成一个跨两行的单元格
    selectBox(editor, 0, 0, 1, 0)
    editor.mergeSelected()
    editor.insertCols('left')
    expect(outline(editor)).toEqual([
      [1, 1, ''],
      [2, 1, 'a\nc'],
      [1, 1, 'b'],
      [1, 1, ''],
      [1, 1, 'd'],
    ])
    // 通过行号选中第一行再删除：合并单元格收缩为 1×1，内容保留
    editor.selection.value = { mode: 'rows', anchor: { row: 0, col: 0 }, focus: { row: 0, col: 2 } }
    expect(editor.deleteRows()).toBe(true)
    expect(editor.getTable().cells[0][1]).toMatchObject({
      rowSpan: 1,
      colSpan: 1,
      content: [{ type: 'text', text: 'a\nc' }],
    })
  })

  it('合并后输出带 colspan 的 HTML，重新载入结构不变', () => {
    const { editor } = createEditorOf(plain)
    selectBox(editor, 0, 0, 0, 1)
    editor.mergeSelected()
    const html = editor.getHtml()
    expect(html).toContain('<td colspan="2">a<br>b</td>')
    const reloaded = createEditorOf(html)
    expect(outline(reloaded.editor)).toEqual(outline(editor))
  })
})
