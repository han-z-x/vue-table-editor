import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TableEditor from '../../src/components/TableEditor.vue'
import { setLocale } from '../../src/core/i18n'
import type { TableEditorProps } from '../../src/types/public'

const source = [
  '| 名称 | 数值 | 备注 |',
  '| :--- | ---: | :---: |',
  '| 甲 | 1 | a |',
  '| 乙 | 2 | b |',
].join('\n')

/** 挂载到 document.body 上：焦点、activeElement、dialog 都需要元素在文档里 */
function mountEditor(props: Partial<TableEditorProps> = {}) {
  return mount(TableEditor, {
    props: { source, tableClass: '', outputIndent: false, ...props },
    attachTo: document.body,
  })
}

type Wrapper = ReturnType<typeof mountEditor>

const mounted: Wrapper[] = []
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  vi.restoreAllMocks()
  setLocale('zh-CN')
})

/** 表格里的单元格，按锚点位置（被合并覆盖的位置没有元素） */
function cell(wrapper: Wrapper, row: number, col: number) {
  const cells = wrapper.findAll('tbody tr')[row]?.findAll('td.te-cell')
  const element = cells?.[col]
  if (!element) throw new Error(`没有找到单元格 (${row}, ${col})`)
  return element
}

/** 各行单元格的文字 */
const gridText = (wrapper: Wrapper) =>
  wrapper
    .findAll('tbody tr')
    .map((tr) => tr.findAll('td.te-cell .te-cell-content').map((el) => el.text()))

const toolbarButtons = (wrapper: Wrapper) =>
  wrapper.findAll('.te-toolbar button').map((button) => button.text())

const menuItemTexts = (wrapper: Wrapper) =>
  wrapper.findAll('[role="menu"] [role^="menuitem"]').map((item) => item.text())

function clickMenuItem(wrapper: Wrapper, name: RegExp) {
  const item = wrapper
    .findAll('[role="menu"] [role^="menuitem"]')
    .find((el) => name.test(el.text()))
  if (!item) throw new Error(`菜单里没有 ${name}`)
  return item.trigger('click')
}

const key = (wrapper: Wrapper, init: KeyboardEventInit) =>
  wrapper.find('table.te-grid').trigger('keydown', { cancelable: true, ...init })

async function typeIntoActive(wrapper: Wrapper, text: string) {
  await key(wrapper, { key: 'Enter' })
  const editor = wrapper.find('textarea.te-cell-editor')
  if (!editor.exists()) throw new Error('单元格没有进入编辑态')
  await editor.setValue(text)
  await editor.trigger('keydown', { key: 'Enter' })
}

describe('渲染', () => {
  it('挂载后载入源码：工具栏、行号列标、单元格、状态栏', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    expect(toolbarButtons(wrapper)).toEqual([
      '',
      '',
      '行',
      '列',
      '合并单元格',
      '拆分单元格',
      '对齐',
      '表头',
      '插入公式',
      '清空内容',
      // 右侧的全屏按钮只有图标
      '',
    ])
    expect(wrapper.findAll('thead .te-col-head').map((el) => el.text())).toEqual(['A', 'B', 'C'])
    expect(wrapper.findAll('tbody .te-row-head').map((el) => el.text())).toEqual(['1', '2', '3'])
    expect(gridText(wrapper)).toEqual([
      ['名称', '数值', '备注'],
      ['甲', '1', 'a'],
      ['乙', '2', 'b'],
    ])
    // 表头行输出为 th
    expect(wrapper.findAll('tbody tr')[0].findAll('td.te-cell--header')).toHaveLength(3)
    expect(wrapper.find('.te-status').text()).toContain('3 行 × 3 列')
    // Markdown 分隔行的对齐作用到了单元格
    expect(cell(wrapper, 1, 1).classes()).toContain('te-cell--right')
  })

  it('触发 load 事件；源码变化后重新载入', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()
    expect(wrapper.emitted('load')?.[0]?.[0]).toEqual({
      rowCount: 3,
      colCount: 3,
      warnings: [],
    })

    await wrapper.setProps({ source: '| a | b |\n| --- | --- |\n| 1 | 2 |' })
    expect(wrapper.emitted('load')).toHaveLength(2)
    expect(gridText(wrapper)).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ])
  })

  it('源码无法解析时显示错误并触发 error 事件', async () => {
    const wrapper = mountEditor({ source: '<p>没有表格</p>' })
    mounted.push(wrapper)
    await flush()
    expect(wrapper.find('.te-empty').text()).toContain('未找到表格')
    expect(wrapper.emitted('error')?.[0]?.[0]).toMatchObject({ code: 'no-table' })
  })
})

describe('单元格编辑', () => {
  it('回车进入编辑态，输入后回车提交并下移，触发 change', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    await cell(wrapper, 1, 0).trigger('mousedown')
    await typeIntoActive(wrapper, '丙')
    expect(gridText(wrapper)[1][0]).toBe('丙')
    expect(wrapper.emitted('change')?.[0]?.[0]).toMatchObject({
      command: { type: 'setCellContent' },
    })
    // 提交后活动单元格下移
    expect(cell(wrapper, 2, 0).classes()).toContain('te-cell--active')
    // 输出的 HTML 同步更新
    expect(wrapper.vm.getHtml()).toContain('<td>丙</td>')
  })

  it('Esc 取消编辑，内容不变', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    await cell(wrapper, 1, 0).trigger('mousedown')
    await key(wrapper, { key: 'Enter' })
    await wrapper.find('textarea.te-cell-editor').setValue('改了')
    await wrapper.find('textarea.te-cell-editor').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('textarea.te-cell-editor').exists()).toBe(false)
    expect(gridText(wrapper)[1][0]).toBe('甲')
    expect(wrapper.emitted('change')).toBeUndefined()
  })

  it('方向键移动活动单元格，Delete 清空', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    await cell(wrapper, 0, 0).trigger('mousedown')
    await key(wrapper, { key: 'ArrowDown' })
    await key(wrapper, { key: 'ArrowRight' })
    expect(cell(wrapper, 1, 1).classes()).toContain('te-cell--active')
    await key(wrapper, { key: 'Delete' })
    expect(gridText(wrapper)[1][1]).toBe('')
  })
})

describe('工具栏', () => {
  it('“行”菜单：插入行后菜单收起', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    await cell(wrapper, 1, 0).trigger('mousedown')
    await wrapper.findAll('.te-toolbar button')[2].trigger('click')
    expect(menuItemTexts(wrapper)).toEqual(['上方插入行', '下方插入行', '删除行', '上移', '下移'])
    await clickMenuItem(wrapper, /^下方插入行$/)
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(wrapper.findAll('tbody tr')).toHaveLength(4)
    expect(gridText(wrapper)[2]).toEqual(['', '', ''])
  })

  it('撤销按钮在有了历史记录后才可用', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()
    const undo = () => wrapper.find<HTMLButtonElement>('.te-toolbar button')

    expect(undo().element.disabled).toBe(true)
    await cell(wrapper, 1, 2).trigger('mousedown')
    await typeIntoActive(wrapper, 'z')
    expect(undo().element.disabled).toBe(false)
    await undo().trigger('click')
    expect(gridText(wrapper)[1][2]).toBe('a')
    expect(undo().element.disabled).toBe(true)
  })

  it('“行”菜单：上移、下移', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    await cell(wrapper, 2, 0).trigger('mousedown')
    await wrapper.findAll('.te-toolbar button')[2].trigger('click')
    await clickMenuItem(wrapper, /^上移/)
    expect(gridText(wrapper).map((row) => row[0])).toEqual(['名称', '乙', '甲'])
    // 选中的单元格跟着移动
    expect(cell(wrapper, 1, 0).classes()).toContain('te-cell--active')

    await wrapper.findAll('.te-toolbar button')[2].trigger('click')
    await clickMenuItem(wrapper, /^下移/)
    expect(gridText(wrapper).map((row) => row[0])).toEqual(['名称', '甲', '乙'])
  })

  it('“对齐”下拉：默认高亮当前对齐，键盘选择后应用到选区', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    // B 列来自 Markdown 的 ---:，是右对齐
    await cell(wrapper, 1, 1).trigger('mousedown')
    await wrapper.findAll('.te-toolbar button')[6].trigger('click')
    expect(
      wrapper.findAll('[role="menuitemradio"][aria-checked="true"]').map((el) => el.text()),
    ).toEqual(['右对齐'])
    expect(wrapper.find('.te-menu-item.is-active').text()).toBe('右对齐')

    const menu = wrapper.find('[role="menu"]')
    await menu.trigger('keydown', { key: 'ArrowDown' })
    expect(wrapper.find('.te-menu-item.is-active').text()).toBe('清除对齐')
    await menu.trigger('keydown', { key: 'Enter' })
    expect(cell(wrapper, 1, 1).classes()).not.toContain('te-cell--right')
    expect(wrapper.vm.getHtml()).toContain('<td>1</td>')
  })

  it('对齐只影响编辑器里的显示，输出的 HTML 里没有任何样式', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()
    const before = wrapper.vm.getHtml()
    expect(before).not.toContain('style=')

    await cell(wrapper, 1, 0).trigger('mousedown')
    await wrapper.findAll('.te-toolbar button')[6].trigger('click')
    await clickMenuItem(wrapper, /^居中$/)
    expect(cell(wrapper, 1, 0).classes()).toContain('te-cell--center')
    expect(wrapper.vm.getHtml()).toBe(before)
  })

  it('“表头”开关把选区设为表头，再点一次取消', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    await cell(wrapper, 1, 0).trigger('mousedown')
    const toggle = () => wrapper.findAll('.te-toolbar button')[7]
    await toggle().trigger('click')
    expect(cell(wrapper, 1, 0).classes()).toContain('te-cell--header')
    expect(wrapper.vm.getHtml()).toContain('<th>甲</th>')
    expect(toggle().attributes('aria-pressed')).toBe('true')

    await toggle().trigger('click')
    expect(cell(wrapper, 1, 0).classes()).not.toContain('te-cell--header')
    expect(wrapper.vm.getHtml()).toContain('<td>甲</td>')
  })

  it('toolbar 传分组配置时只显示需要的分组', async () => {
    const wrapper = mountEditor({ toolbar: { history: false, merge: false, align: false } })
    mounted.push(wrapper)
    await flush()
    expect(toolbarButtons(wrapper)).toEqual(['行', '列', '插入公式', '清空内容', ''])
    expect(wrapper.findAll('.te-toolbar__group')).toHaveLength(5)
  })

  it('toolbar 为 false 时没有工具栏', async () => {
    const wrapper = mountEditor({ toolbar: false })
    mounted.push(wrapper)
    await flush()
    expect(wrapper.find('.te-toolbar').exists()).toBe(false)
    expect(wrapper.find('table.te-grid').exists()).toBe(true)
  })
})

describe('右键菜单', () => {
  it('右键单元格弹出菜单，选择“清空内容”后生效并关闭', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    await cell(wrapper, 1, 2).trigger('contextmenu', { clientX: 120, clientY: 80 })
    const items = menuItemTexts(wrapper)
    expect(items[0]).toMatch(/^插入公式/)
    expect(items).toContain('清空内容Delete')
    expect(items.at(-1)).toBe('设为表头')
    // 点在选区之外：右键的同时选中了这个单元格
    expect(cell(wrapper, 1, 2).classes()).toContain('te-cell--active')

    await clickMenuItem(wrapper, /^清空内容/)
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(gridText(wrapper)[1][2]).toBe('')
    expect(wrapper.emitted('change')?.[0]?.[0]).toMatchObject({
      command: { type: 'clearContents' },
    })
  })

  it('Esc 关闭菜单并把焦点交还表格', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    await cell(wrapper, 1, 1).trigger('contextmenu', { clientX: 50, clientY: 50 })
    const menu = wrapper.find('[role="menu"]')
    expect(menu.exists()).toBe(true)
    // 菜单先定位、再取得焦点
    await flush()
    expect(document.activeElement).toBe(menu.element)
    await menu.trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.find('table.te-grid').element)
  })

  it('在菜单之外按下鼠标时关闭', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    await cell(wrapper, 1, 1).trigger('contextmenu', { clientX: 50, clientY: 50 })
    expect(wrapper.find('[role="menu"]').exists()).toBe(true)
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await flush()
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
  })

  it('右键行号、列标得到行列菜单', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    await wrapper
      .findAll('tbody .te-row-head')[2]
      .trigger('contextmenu', { clientX: 10, clientY: 60 })
    expect(menuItemTexts(wrapper)).toEqual(['上方插入行', '下方插入行', '删除行', '上移', '下移'])
    await clickMenuItem(wrapper, /^删除行/)
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)

    await wrapper
      .findAll('thead .te-col-head')[2]
      .trigger('contextmenu', { clientX: 200, clientY: 20 })
    expect(menuItemTexts(wrapper)).toEqual(['左侧插入列', '右侧插入列', '删除列', '左移', '右移'])
    await clickMenuItem(wrapper, /^左移/)
    expect(gridText(wrapper)[1]).toEqual(['甲', 'a', '1'])
  })

  it('用键盘操作菜单：方向键移动高亮，回车执行', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    await cell(wrapper, 1, 0).trigger('contextmenu', { clientX: 50, clientY: 50 })
    const menu = wrapper.find('[role="menu"]')
    // 打开后焦点在菜单上，高亮第一项
    await flush()
    expect(document.activeElement).toBe(menu.element)
    expect(wrapper.find('.te-menu-item.is-active').text()).toMatch(/^插入公式/)

    await menu.trigger('keydown', { key: 'ArrowDown' })
    await menu.trigger('keydown', { key: 'ArrowDown' })
    // 第二项“剪切”之后是“复制”
    expect(wrapper.find('.te-menu-item.is-active').text()).toBe('复制Ctrl + C')
    await menu.trigger('keydown', { key: 'Enter' })
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
  })

  it('菜单键（Shift + F10）在活动单元格上打开菜单', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    await cell(wrapper, 2, 1).trigger('mousedown')
    await key(wrapper, { key: 'F10', shiftKey: true })
    expect(wrapper.find('[role="menu"]').exists()).toBe(true)
    expect(cell(wrapper, 2, 1).classes()).toContain('te-cell--active')
  })
})

describe('公式', () => {
  const formulaSource = ['| 名称 | 公式 |', '| :--- | :---: |', '| 面积 | $a^2$ |'].join('\n')

  it('公式渲染为 KaTeX；Ctrl+Shift+E 打开弹窗，勾选“独占一行”后插入块级公式', async () => {
    const wrapper = mountEditor({ source: formulaSource })
    mounted.push(wrapper)
    await flush()
    expect(cell(wrapper, 1, 1).find('.te-formula .katex').exists()).toBe(true)

    await cell(wrapper, 1, 0).trigger('mousedown')
    await key(wrapper, { key: 'e', ctrlKey: true, shiftKey: true })
    const dialog = wrapper.find('dialog.te-dialog')
    expect(dialog.exists()).toBe(true)
    // showModal() 之后带有 open 属性
    expect(dialog.attributes('open')).toBeDefined()
    expect(dialog.find('.te-dialog__title').text()).toBe('插入公式')

    await dialog.find('textarea').setValue('\\int_0^1 x\\,dx')
    await dialog.find('input[type="checkbox"]').setValue(true)
    // 预览切换为块级
    expect(dialog.find('.te-dialog__preview .katex-display').exists()).toBe(true)

    await dialog.findAll('footer button').at(-1)!.trigger('click')
    expect(wrapper.find('dialog.te-dialog').exists()).toBe(false)
    expect(cell(wrapper, 1, 0).find('.te-formula--display').exists()).toBe(true)
    expect(wrapper.vm.getHtml()).toContain('class="katex-display"')
  })

  it('右键公式：编辑、删除', async () => {
    const wrapper = mountEditor({ source: formulaSource })
    mounted.push(wrapper)
    await flush()

    await cell(wrapper, 1, 1)
      .find('.te-formula')
      .trigger('contextmenu', { clientX: 80, clientY: 60 })
    expect(menuItemTexts(wrapper).slice(0, 2)).toEqual(['编辑公式Ctrl + Shift + E', '删除公式'])
    await clickMenuItem(wrapper, /^删除公式/)
    expect(cell(wrapper, 1, 1).find('.te-formula').exists()).toBe(false)

    await wrapper.find('.te-toolbar button[title^="撤销"]').trigger('click')
    await cell(wrapper, 1, 1)
      .find('.te-formula')
      .trigger('contextmenu', { clientX: 80, clientY: 60 })
    await clickMenuItem(wrapper, /^编辑公式/)
    const dialog = wrapper.find('dialog.te-dialog')
    expect(dialog.find('.te-dialog__title').text()).toBe('编辑公式')
    expect((dialog.find('textarea').element as HTMLTextAreaElement).value).toBe('a^2')
    await dialog.find('.te-dialog__close').trigger('click')
    expect(wrapper.find('dialog.te-dialog').exists()).toBe(false)
  })

  it('编辑态下光标进入公式时工具栏变为“编辑公式”；只有编辑时才监听光标', async () => {
    const text = '边长为 $a^2$ 的正方形'
    const add = vi.spyOn(document, 'addEventListener')
    const remove = vi.spyOn(document, 'removeEventListener')
    const tracked = (spy: { mock: { calls: readonly unknown[][] } }) =>
      spy.mock.calls.filter(([type]) => type === 'selectionchange').length
    const formulaLabel = () =>
      wrapper
        .findAll('.te-toolbar button')
        .find((button) => button.text().includes('公式'))!
        .text()

    const wrapper = mountEditor({
      source: ['| 名称 | 说明 |', '| :--- | :--- |', `| 面积 | ${text} |`].join('\n'),
    })
    mounted.push(wrapper)
    await flush()
    // 没有进入编辑时不碰 document（服务端渲染的环境里没有 document）
    expect(tracked(add)).toBe(0)
    expect(tracked(remove)).toBe(0)

    await cell(wrapper, 1, 1).trigger('mousedown')
    await key(wrapper, { key: 'Enter' })
    await flush()
    expect(tracked(add)).toBe(1)
    // 光标在末尾，不在公式里
    expect(formulaLabel()).toBe('插入公式')

    const editor = wrapper.find('textarea.te-cell-editor').element as HTMLTextAreaElement
    const inside = text.indexOf('a^2')
    editor.setSelectionRange(inside, inside)
    document.dispatchEvent(new Event('selectionchange'))
    await flush()
    expect(formulaLabel()).toBe('编辑公式')

    await wrapper.find('textarea.te-cell-editor').trigger('keydown', { key: 'Escape' })
    await flush()
    expect(tracked(remove)).toBe(1)
    expect(formulaLabel()).toBe('插入公式')
  })
})

describe('剪贴板事件', () => {
  /** 在表格元素上派发剪贴板事件，返回事件对象（可以读出写入的数据） */
  function fire(
    wrapper: Wrapper,
    type: 'copy' | 'cut' | 'paste',
    data: Record<string, string> = {},
  ) {
    const clipboardData = new DataTransfer()
    for (const [mime, value] of Object.entries(data)) clipboardData.setData(mime, value)
    const event = new ClipboardEvent(type, { clipboardData, bubbles: true, cancelable: true })
    wrapper.find('table.te-grid').element.dispatchEvent(event)
    return event
  }

  it('复制后粘贴：公式保持为公式', async () => {
    const wrapper = mountEditor({
      source: ['| a | b |', '| --- | --- |', '| $x^2$ | y |'].join('\n'),
    })
    mounted.push(wrapper)
    await flush()

    await cell(wrapper, 1, 0).trigger('mousedown')
    const copy = fire(wrapper, 'copy')
    expect(copy.defaultPrevented).toBe(true)
    expect(copy.clipboardData?.getData('text/plain')).toBe('$x^2$')

    await cell(wrapper, 1, 1).trigger('mousedown')
    fire(wrapper, 'paste', {
      'text/plain': copy.clipboardData?.getData('text/plain') ?? '',
      'application/x-te-cells': copy.clipboardData?.getData('application/x-te-cells') ?? '',
    })
    await flush()
    expect(cell(wrapper, 1, 1).find('.te-formula').exists()).toBe(true)
  })

  it('剪切清空选区', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    await cell(wrapper, 1, 0).trigger('mousedown')
    const cut = fire(wrapper, 'cut')
    expect(cut.defaultPrevented).toBe(true)
    await flush()
    expect(gridText(wrapper)[1][0]).toBe('')
  })
})

describe('属性与事件', () => {
  it('selection-change：点击单元格和执行命令时触发', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()
    const events = () => wrapper.emitted('selectionChange') ?? []
    // 挂载后初始选区的事件
    expect(events()).toHaveLength(1)

    await cell(wrapper, 1, 2).trigger('mousedown')
    await flush()
    expect(events().at(-1)?.[0]).toEqual({
      range: { startRow: 1, endRow: 1, startCol: 2, endCol: 2 },
      activeCell: { row: 1, col: 2 },
    })

    await key(wrapper, { key: 'ArrowDown' })
    await flush()
    expect(events()).toHaveLength(3)
  })

  it('locale 属性切换界面语言', async () => {
    const wrapper = mountEditor({ locale: 'en-US' })
    mounted.push(wrapper)
    await flush()
    expect(toolbarButtons(wrapper)).toEqual([
      '',
      '',
      'Row',
      'Column',
      'Merge cells',
      'Unmerge cells',
      'Align',
      'Header',
      'Insert formula',
      'Clear contents',
      '',
    ])
    await wrapper.setProps({ locale: 'zh-CN' })
    expect(toolbarButtons(wrapper)[2]).toBe('行')
  })

  it('只读：没有工具栏，不能进入编辑态，不弹右键菜单', async () => {
    const wrapper = mountEditor({ readonly: true })
    mounted.push(wrapper)
    await flush()

    expect(wrapper.find('.te-toolbar').exists()).toBe(false)
    expect(wrapper.find('.te-status').text()).toContain('只读')
    await cell(wrapper, 1, 0).trigger('mousedown')
    await cell(wrapper, 1, 0).trigger('dblclick')
    await key(wrapper, { key: 'Enter' })
    expect(wrapper.find('textarea.te-cell-editor').exists()).toBe(false)
    await cell(wrapper, 1, 0).trigger('contextmenu', { clientX: 50, clientY: 50 })
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    // 仍然可以选中、复制
    expect(cell(wrapper, 1, 0).classes()).toContain('te-cell--active')
    const copy = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), cancelable: true })
    wrapper.find('table.te-grid').element.dispatchEvent(copy)
    expect(copy.defaultPrevented).toBe(true)
  })

  it('暴露的方法：getHtml、getTable、undo、selectCell', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()

    expect(wrapper.vm.getHtml()).toContain('<td>甲</td>')
    expect(wrapper.vm.getTable().rowCount).toBe(3)
    wrapper.vm.selectCell(2, 1)
    await flush()
    expect(cell(wrapper, 2, 1).classes()).toContain('te-cell--active')
    await typeIntoActive(wrapper, '9')
    expect(wrapper.vm.getHtml()).toContain('<td>9</td>')
    expect(wrapper.vm.undo()).toBe(true)
    await flush()
    expect(gridText(wrapper)[2][1]).toBe('2')
    expect(wrapper.vm.validate()).toEqual([])
  })
})

describe('全屏', () => {
  const fullscreenButton = (wrapper: Wrapper) => wrapper.find('.te-toolbar__group--end button')
  const isFullscreen = (wrapper: Wrapper) => wrapper.find('.te-root').classes('te-root--fullscreen')

  /**
   * happy-dom 没有实现浏览器的全屏接口。这里模拟出 document.fullscreenElement、exitFullscreen
   * 和根元素上的 requestFullscreen；exitBrowser 表示用户按 Esc 让浏览器自己退出了全屏。
   */
  function stubBrowserFullscreen(wrapper: Wrapper) {
    const state = { element: null as Element | null }
    Object.defineProperty(document, 'fullscreenElement', {
      get: () => state.element,
      configurable: true,
    })
    const exit = vi.fn(async () => {
      state.element = null
      document.dispatchEvent(new Event('fullscreenchange'))
    })
    Object.defineProperty(document, 'exitFullscreen', { value: exit, configurable: true })
    const request = vi.fn(async () => {
      state.element = wrapper.find('.te-root').element
      document.dispatchEvent(new Event('fullscreenchange'))
    })
    Object.defineProperty(wrapper.find('.te-root').element, 'requestFullscreen', {
      value: request,
      configurable: true,
    })
    return {
      request,
      exit,
      exitBrowser: () => {
        state.element = null
        document.dispatchEvent(new Event('fullscreenchange'))
      },
    }
  }

  afterEach(() => {
    Reflect.deleteProperty(document, 'fullscreenElement')
    Reflect.deleteProperty(document, 'exitFullscreen')
  })

  it('工具栏右侧有全屏按钮：点击后占满视口，再点一次退出，并触发 fullscreen-change', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()
    const html = wrapper.vm.getHtml()
    expect(fullscreenButton(wrapper).attributes('aria-label')).toBe('全屏')
    expect(isFullscreen(wrapper)).toBe(false)

    await fullscreenButton(wrapper).trigger('click')
    await flush()
    expect(isFullscreen(wrapper)).toBe(true)
    expect(fullscreenButton(wrapper).attributes('aria-label')).toBe('退出全屏（Esc）')
    expect(fullscreenButton(wrapper).attributes('aria-pressed')).toBe('true')
    expect(wrapper.emitted('fullscreenChange')).toEqual([[{ fullscreen: true }]])
    // 焦点回到表格：之后的 Esc 才能退出全屏
    expect(document.activeElement).toBe(wrapper.find('table.te-grid').element)

    await fullscreenButton(wrapper).trigger('click')
    await flush()
    expect(isFullscreen(wrapper)).toBe(false)
    expect(fullscreenButton(wrapper).attributes('aria-pressed')).toBe('false')
    expect(wrapper.emitted('fullscreenChange')?.[1]).toEqual([{ fullscreen: false }])
    // 全屏只是显示方式的变化：不产生历史记录，输出不变
    expect(wrapper.vm.canUndo()).toBe(false)
    expect(wrapper.vm.getHtml()).toBe(html)
  })

  it('全屏时 Esc 退出；编辑单元格时的 Esc 只取消编辑', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()
    await wrapper.vm.toggleFullscreen()
    await flush()
    expect(wrapper.vm.isFullscreen()).toBe(true)

    await cell(wrapper, 1, 0).trigger('mousedown')
    await key(wrapper, { key: 'Enter' })
    await wrapper.find('textarea.te-cell-editor').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('textarea.te-cell-editor').exists()).toBe(false)
    expect(wrapper.vm.isFullscreen()).toBe(true)

    await key(wrapper, { key: 'Escape' })
    expect(wrapper.vm.isFullscreen()).toBe(false)
  })

  it('浏览器拒绝全屏请求时（例如嵌在没有授权的 iframe 里）改用样式铺满视口', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()
    const request = vi.fn(() =>
      Promise.reject(new TypeError('Permissions policy blocked fullscreen')),
    )
    Object.defineProperty(wrapper.find('.te-root').element, 'requestFullscreen', {
      value: request,
      configurable: true,
    })
    await wrapper.vm.enterFullscreen()
    expect(request).toHaveBeenCalledTimes(1)
    expect(wrapper.vm.isFullscreen()).toBe(true)
  })

  it('浏览器全屏接口可用时由它接管；浏览器退出全屏后状态跟着变', async () => {
    const wrapper = mountEditor()
    mounted.push(wrapper)
    await flush()
    const { request, exit, exitBrowser } = stubBrowserFullscreen(wrapper)

    await wrapper.vm.enterFullscreen()
    expect(request).toHaveBeenCalledTimes(1)
    expect(wrapper.vm.isFullscreen()).toBe(true)

    // 用户按了 Esc：浏览器自己退出了全屏
    exitBrowser()
    expect(wrapper.vm.isFullscreen()).toBe(false)
    expect(wrapper.emitted('fullscreenChange')?.at(-1)).toEqual([{ fullscreen: false }])

    // 再进入一次，从编辑器退出时调用浏览器的退出接口
    await wrapper.vm.enterFullscreen()
    wrapper.vm.exitFullscreen()
    await flush()
    expect(exit).toHaveBeenCalledTimes(1)
    expect(wrapper.vm.isFullscreen()).toBe(false)
  })

  it('全屏状态下卸载组件：退出浏览器全屏', async () => {
    const wrapper = mountEditor()
    await flush()
    const { exit } = stubBrowserFullscreen(wrapper)
    await wrapper.vm.enterFullscreen()
    wrapper.unmount()
    expect(exit).toHaveBeenCalledTimes(1)
  })

  it('toolbar 配置可以隐藏全屏按钮；英文界面下按钮名称随之切换', async () => {
    const hidden = mountEditor({ toolbar: { fullscreen: false } })
    mounted.push(hidden)
    await flush()
    expect(fullscreenButton(hidden).exists()).toBe(false)

    const english = mountEditor({ locale: 'en-US' })
    mounted.push(english)
    await flush()
    expect(fullscreenButton(english).attributes('aria-label')).toBe('Fullscreen')
    await fullscreenButton(english).trigger('click')
    await flush()
    expect(fullscreenButton(english).attributes('aria-label')).toBe('Exit fullscreen (Esc)')
  })
})

/** 等待 watch、异步渲染完成 */
function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}
