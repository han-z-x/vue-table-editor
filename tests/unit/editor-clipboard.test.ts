import { afterEach, describe, expect, it } from 'vitest'
import { useTableEditor, type TableEditorContext } from '../../src/composables/useTableEditor'
import { toSource } from '../../src/core/model/content'
import { CELLS_MIME } from '../../src/core/ops/clipboard'

const source = [
  '| 名称 | 公式 | 备注 |',
  '| :--- | :---: | :--- |',
  '| 面积 | $a^2$ | x |',
  '| 体积 | $$abc$$ | y |',
].join('\n')

type Editor = TableEditorContext

function createEditor(text = source, settings: { readonly?: boolean } = {}) {
  const changes: string[] = []
  const editor = useTableEditor(() => ({ tableClass: '', outputIndent: false, ...settings }), {
    onChange: (payload) => changes.push(payload.command.type),
  })
  editor.load(text)
  return { editor, changes }
}

/** 各行的单元格内容，公式按源码形态显示（$…$ 或 $$…$$） */
const outline = (editor: Editor) =>
  editor
    .getTable()
    .cells.map((line) => line.map((cell) => toSource(cell?.content ?? [])).join(' | '))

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

/** 构造带剪贴板数据的 copy / cut / paste 事件；返回的 data 可以读出事件处理中写入的内容 */
function clipboardEvent(type: 'copy' | 'cut' | 'paste', data: Record<string, string> = {}) {
  const clipboardData = new DataTransfer()
  for (const [mime, value] of Object.entries(data)) clipboardData.setData(mime, value)
  const event = new ClipboardEvent(type, { clipboardData, bubbles: true, cancelable: true })
  return { event, data: clipboardData }
}

/** 用选区内容生成一次复制的剪贴板数据，供粘贴测试使用 */
function copiedData(editor: Editor) {
  const { event, data } = clipboardEvent('copy')
  editor.onGridCopy(event)
  return { text: data.getData('text/plain'), internal: data.getData(CELLS_MIME) }
}

describe('复制', () => {
  it('把选区写成制表符分隔的文本，同时写入内部格式，并接管浏览器的默认行为', () => {
    const { editor } = createEditor()
    selectBox(editor, 1, 0, 1, 1)
    const { event, data } = clipboardEvent('copy')
    editor.onGridCopy(event)
    expect(event.defaultPrevented).toBe(true)
    expect(data.getData('text/plain')).toBe('面积\t$a^2$')
    expect(JSON.parse(data.getData(CELLS_MIME))).toEqual({
      version: 1,
      grid: [[[{ type: 'text', text: '面积' }], [{ type: 'formula', latex: 'a^2' }]]],
    })
  })

  it('块级公式在文本里写作 $$…$$', () => {
    const { editor } = createEditor()
    selectBox(editor, 2, 1, 2, 1)
    expect(copiedData(editor).text).toBe('$$abc$$')
  })

  it('只读模式下也能复制', () => {
    const { editor } = createEditor(source, { readonly: true })
    editor.selectCellAt(1, 2)
    const { event, data } = clipboardEvent('copy')
    editor.onGridCopy(event)
    expect(event.defaultPrevented).toBe(true)
    expect(data.getData('text/plain')).toBe('x')
  })

  it('单元格正在编辑时不拦截，让编辑框按普通文本复制', () => {
    const { editor } = createEditor()
    const loc = editor.activeCell.value
    if (!loc) throw new Error('没有活动单元格')
    editor.startEditing(loc)
    const { event } = clipboardEvent('copy')
    editor.onGridCopy(event)
    expect(event.defaultPrevented).toBe(false)
  })
})

describe('粘贴', () => {
  it('内部格式原样粘贴到活动单元格，公式保持为公式', async () => {
    const { editor, changes } = createEditor()
    selectBox(editor, 1, 0, 1, 1)
    const copied = copiedData(editor)

    editor.selectCellAt(2, 0)
    const { event } = clipboardEvent('paste', {
      'text/plain': copied.text,
      [CELLS_MIME]: copied.internal,
    })
    editor.onGridPaste(event)
    expect(event.defaultPrevented).toBe(true)
    expect(outline(editor)).toEqual(['名称 | 公式 | 备注', '面积 | $a^2$ | x', '面积 | $a^2$ | y'])
    // 选区是粘贴出来的区域
    expect(editor.selection.value).toEqual({
      mode: 'cells',
      anchor: { row: 2, col: 0 },
      focus: { row: 2, col: 1 },
    })
    expect(changes).toEqual(['pasteCells'])

    // 一次粘贴对应一条撤销记录
    editor.undo()
    expect(outline(editor)[2]).toBe('体积 | $$abc$$ | y')
  })

  it('内部格式里被合并覆盖的位置，粘贴到普通单元格上会清空它', () => {
    // m 占 B1:B2
    const merged = [
      '<table>',
      '<tr><td>a</td><td rowspan="2">m</td><td>c</td></tr>',
      '<tr><td>b</td><td>d</td></tr>',
      '<tr><td>e</td><td>f</td><td>g</td></tr>',
      '</table>',
    ].join('')
    const { editor, changes } = createEditor(merged)
    selectBox(editor, 0, 0, 1, 1)
    const copied = copiedData(editor)
    expect(JSON.parse(copied.internal).grid[1][1]).toBeNull()

    // 粘贴到 A2：B2 仍被 m 覆盖（跳过），B3 对应的是被覆盖的位置（清空）
    editor.selectCellAt(1, 0)
    const { event } = clipboardEvent('paste', { [CELLS_MIME]: copied.internal })
    editor.onGridPaste(event)
    expect(outline(editor)).toEqual(['a | m | c', 'a |  | d', 'b |  | g'])
    expect(changes).toEqual(['pasteCells'])
  })

  it('制表符分隔的文本按 $…$ 规则识别公式，超出表格的部分丢弃', () => {
    const { editor, changes } = createEditor()
    editor.selectCellAt(2, 0)
    const { event } = clipboardEvent('paste', {
      'text/plain': '甲\t$x^2$\t乙\n丙\t丁\t戊\n己\t庚\t辛',
    })
    editor.onGridPaste(event)
    expect(outline(editor)).toEqual(['名称 | 公式 | 备注', '面积 | $a^2$ | x', '甲 | $x^2$ | 乙'])
    expect(editor.rangeText.value).toBe('A3:C3')
    expect(changes).toEqual(['pasteCells'])
  })

  it('含表格的 HTML 按载入规则解析，优先于纯文本：$…$ 只是文字，KaTeX 结果还原为公式', () => {
    const { editor } = createEditor()
    editor.selectCellAt(1, 0)
    const html =
      '<table><tr><td>$x$</td><td><span data-latex="y">$y$</span></td></tr><tr><td>乙</td><td>丙</td></tr></table>'
    const { event } = clipboardEvent('paste', { 'text/html': html, 'text/plain': '忽略我' })
    editor.onGridPaste(event)
    // HTML 里的 $x$ 是普通文字，按源码形态显示时 $ 被转义
    expect(outline(editor)).toEqual(['名称 | 公式 | 备注', '\\$x\\$ | $y$ | x', '乙 | 丙 | y'])
    expect(editor.rangeText.value).toBe('A2:B3')
  })

  it('粘贴只替换内容，不改变目标单元格的对齐和表头属性', () => {
    const { editor } = createEditor()
    editor.selectCellAt(0, 1)
    const { event } = clipboardEvent('paste', { 'text/plain': '标题' })
    editor.onGridPaste(event)
    const header = editor.getTable().cells[0][1]
    expect(header).toMatchObject({
      header: true,
      align: 'center',
      content: [{ type: 'text', text: '标题' }],
    })
  })

  it('只读或单元格正在编辑时不处理', () => {
    const readonly = createEditor(source, { readonly: true })
    readonly.editor.selectCellAt(1, 0)
    const denied = clipboardEvent('paste', { 'text/plain': '甲' })
    readonly.editor.onGridPaste(denied.event)
    expect(denied.event.defaultPrevented).toBe(false)
    expect(outline(readonly.editor)[1]).toBe('面积 | $a^2$ | x')

    const { editor, changes } = createEditor()
    const loc = editor.activeCell.value
    if (!loc) throw new Error('没有活动单元格')
    editor.startEditing(loc)
    const ignored = clipboardEvent('paste', { 'text/plain': '甲' })
    editor.onGridPaste(ignored.event)
    expect(ignored.event.defaultPrevented).toBe(false)
    expect(changes).toEqual([])
  })

  it('剪贴板里没有可识别的内容时交给浏览器处理', () => {
    const { editor, changes } = createEditor()
    const { event } = clipboardEvent('paste')
    editor.onGridPaste(event)
    expect(event.defaultPrevented).toBe(false)
    expect(changes).toEqual([])
  })
})

describe('剪切', () => {
  it('剪切 = 复制 + 清空内容', () => {
    const { editor, changes } = createEditor()
    selectBox(editor, 1, 0, 1, 1)
    const { event, data } = clipboardEvent('cut')
    editor.onGridCut(event)
    expect(event.defaultPrevented).toBe(true)
    expect(data.getData('text/plain')).toBe('面积\t$a^2$')
    expect(data.getData(CELLS_MIME)).not.toBe('')
    expect(outline(editor)).toEqual(['名称 | 公式 | 备注', ' |  | x', '体积 | $$abc$$ | y'])
    expect(changes).toEqual(['clearContents'])
    editor.undo()
    expect(outline(editor)[1]).toBe('面积 | $a^2$ | x')
  })

  it('选区内容为空或只读时不处理', () => {
    const withEmpty = [
      '| 名称 | 公式 | 备注 |',
      '| :--- | :---: | :--- |',
      '| 面积 | $a^2$ | |',
    ].join('\n')
    const { editor } = createEditor(withEmpty)
    editor.selectCellAt(1, 2)
    expect(editor.canClear.value).toBe(false)
    const empty = clipboardEvent('cut')
    editor.onGridCut(empty.event)
    expect(empty.event.defaultPrevented).toBe(false)

    const readonly = createEditor(source, { readonly: true })
    const denied = clipboardEvent('cut')
    readonly.editor.onGridCut(denied.event)
    expect(denied.event.defaultPrevented).toBe(false)
  })
})

/** 替换浏览器的异步剪贴板接口；返回的 restore 恢复原状 */
function stubClipboard(value: unknown): () => void {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true })
  return () => {
    if (original) Object.defineProperty(navigator, 'clipboard', original)
    else delete (navigator as { clipboard?: unknown }).clipboard
  }
}

describe('右键菜单里的复制、剪切、粘贴', () => {
  const restoreFns: Array<() => void> = []
  afterEach(() => {
    restoreFns.splice(0).forEach((restore) => restore())
  })

  it('页面上复制过的内容直接用于粘贴，不经过浏览器的剪贴板接口', async () => {
    const { editor, changes } = createEditor()
    editor.trackPageClipboard()
    const restore = stubClipboard(undefined)
    restoreFns.push(restore)

    selectBox(editor, 1, 0, 1, 1)
    const copied = clipboardEvent('copy')
    editor.onGridCopy(copied.event)
    // 模拟事件冒泡到 document
    document.dispatchEvent(copied.event)

    editor.selectCellAt(2, 0)
    expect(await editor.pasteSelection()).toBe(true)
    expect(outline(editor)[2]).toBe('面积 | $a^2$ | y')
    expect(changes).toEqual(['pasteCells'])

    // 页面里别处复制的普通文字也能粘贴
    const text = clipboardEvent('copy', { 'text/plain': '来自页面其他地方' })
    document.dispatchEvent(text.event)
    editor.selectCellAt(2, 2)
    expect(await editor.pasteSelection()).toBe(true)
    expect(outline(editor)[2]).toBe('面积 | $a^2$ | 来自页面其他地方')
    editor.untrackPageClipboard()
  })

  it('窗口失焦后不再使用记下的内容，改读系统剪贴板', async () => {
    const { editor } = createEditor()
    editor.trackPageClipboard()
    document.dispatchEvent(clipboardEvent('copy', { 'text/plain': '旧内容' }).event)
    // 用户切换到别的程序复制了新东西
    window.dispatchEvent(new Event('blur'))

    const html = '<table><tr><td>新内容</td><td><span data-latex="x">$x$</span></td></tr></table>'
    restoreFns.push(
      stubClipboard({
        read: async () => [
          { types: ['text/html', 'text/plain'], getType: async () => new Blob([html]) },
        ],
        readText: async () => '不会用到',
      }),
    )
    editor.selectCellAt(2, 0)
    expect(await editor.pasteSelection()).toBe(true)
    expect(outline(editor)[2]).toBe('新内容 | $x$ | y')
    editor.untrackPageClipboard()
  })

  it('系统剪贴板里只有文本时按文本粘贴', async () => {
    const { editor } = createEditor()
    restoreFns.push(
      stubClipboard({
        read: async () => [{ types: ['text/plain'], getType: async () => new Blob(['']) }],
        readText: async () => '甲\t$y_1$',
      }),
    )
    editor.selectCellAt(2, 0)
    expect(await editor.pasteSelection()).toBe(true)
    expect(outline(editor)[2]).toBe('甲 | $y_1$ | y')
  })

  it('没有读取权限或接口一直不返回时提示改用快捷键，内容不变', async () => {
    const { editor, changes } = createEditor()
    restoreFns.push(
      stubClipboard({
        read: () => Promise.reject(new DOMException('denied', 'NotAllowedError')),
        readText: () => new Promise(() => {}),
      }),
    )
    editor.selectCellAt(2, 0)
    expect(await editor.pasteSelection()).toBe(false)
    expect(editor.toast.value?.text).toBe(
      '浏览器没有授予剪贴板权限，请改用快捷键（Ctrl + C / X / V）',
    )
    expect(changes).toEqual([])
  })

  it('菜单里的复制：写入系统剪贴板的是纯文本，同时记下内容供菜单粘贴', async () => {
    const { editor } = createEditor()
    const written: string[] = []
    restoreFns.push(
      stubClipboard({
        writeText: async (text: string) => {
          written.push(text)
        },
      }),
    )
    editor.selectCellAt(1, 1)
    expect(await editor.copySelection()).toBe(true)
    expect(written).toEqual(['$a^2$'])
    expect(editor.toast.value).toBeNull()
    // 没有页面内记录时才读系统剪贴板；这里已有记录，直接粘贴
    editor.selectCellAt(2, 2)
    expect(await editor.pasteSelection()).toBe(true)
    expect(outline(editor)[2]).toBe('体积 | $$abc$$ | $a^2$')
  })

  it('菜单里的剪切：复制成功后才清空；复制失败时内容保持不变', async () => {
    const { editor, changes } = createEditor()
    restoreFns.push(
      stubClipboard({
        writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')),
      }),
    )
    editor.selectCellAt(1, 0)
    expect(await editor.cutSelection()).toBe(false)
    expect(outline(editor)[1]).toBe('面积 | $a^2$ | x')
    expect(editor.toast.value?.text).toContain('剪贴板权限')
    expect(changes).toEqual([])
  })

  it('只读时菜单里的剪切、粘贴都不起作用', async () => {
    const { editor } = createEditor(source, { readonly: true })
    restoreFns.push(stubClipboard({ writeText: async () => {}, readText: async () => '甲' }))
    expect(await editor.cutSelection()).toBe(false)
    expect(await editor.pasteSelection()).toBe(false)
    expect(outline(editor)[1]).toBe('面积 | $a^2$ | x')
  })
})
