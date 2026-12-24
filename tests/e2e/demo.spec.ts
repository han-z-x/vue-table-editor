import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

/** 各行单元格的文字 */
function gridText(page: Page): Promise<string[][]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('.te-grid tbody tr')).map((tr) =>
      Array.from(tr.querySelectorAll('td.te-cell .te-cell-content')).map(
        (el) => el.textContent?.trim() ?? '',
      ),
    ),
  )
}

/** 第 row 行、第 col 列的单元格（从 0 开始） */
const cell = (page: Page, row: number, col: number) =>
  page.locator(`.te-grid tbody tr:nth-child(${row + 1}) td.te-cell:nth-child(${col + 2})`)

const grid = (page: Page) => page.locator('table.te-grid')

/** 右侧“HTML 源码”面板里的内容 */
const htmlOutput = (page: Page) => page.locator('.demo__code').innerText()

/** 通过顶部的“示例”下拉框载入示例（按下拉框里的顺序） */
async function pickSample(page: Page, index: number): Promise<void> {
  await page.getByRole('combobox', { name: '示例' }).selectOption({ index })
  await expect(page.locator('.te-grid tbody tr')).not.toHaveCount(0)
}

const statusText = (page: Page) => page.locator('.te-status').innerText()

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('table.te-grid')).toBeVisible()
})

test('依次载入 S1 ~ S5', async ({ page }) => {
  // S1 学生成绩表（Markdown）：三种对齐方式
  await pickSample(page, 0)
  expect(await gridText(page)).toEqual([
    ['学生', '语文', '数学', '英语', '备注'],
    ['陈晨', '92', '98', '95', '三科总分第一'],
    ['林晓远', '88', '76', '91', '数学需加强\n已安排辅导'],
    ['周子墨', '95', '89', '84', ''],
    ['吴一帆', '78', '92', '88', '英语进步明显'],
    ['郑知夏', '90', '94', '93', '英语竞赛入选'],
  ])
  await expect(cell(page, 0, 0)).toHaveCSS('text-align', 'left')
  await expect(cell(page, 0, 1)).toHaveCSS('text-align', 'right')
  await expect(cell(page, 0, 2)).toHaveCSS('text-align', 'center')

  // S2 课程表（HTML）、S4 销售报表（HTML，带合并单元格）、S5 微积分对照表（HTML，带公式）
  for (const index of [1, 3, 4]) {
    await pickSample(page, index)
    expect(await statusText(page)).toMatch(/^\d+ 行 × \d+ 列/)
    await expect(page.locator('.te-empty')).toHaveCount(0)
  }
  // S4：地区、全年合计跨两行，上/下半年各跨两列，全国总计跨五列
  await pickSample(page, 3)
  await expect(cell(page, 0, 0)).toHaveAttribute('rowspan', '2')
  await expect(cell(page, 0, 1)).toHaveAttribute('colspan', '2')
  await expect(cell(page, 6, 0)).toHaveAttribute('colspan', '5')

  // S3 物理公式速查（Markdown 公式）：7 个公式全部渲染
  await pickSample(page, 2)
  await expect(page.locator('.te-grid .katex')).toHaveCount(7)
  await expect(page.getByRole('heading', { name: '表格编辑器 7 个公式' })).toBeVisible()
})

test('合并表头后撤销', async ({ page }) => {
  await cell(page, 0, 0).click()
  await cell(page, 0, 1).click({ modifiers: ['Shift'] })
  await page.getByRole('button', { name: '合并单元格' }).click()

  const merged = cell(page, 0, 0)
  await expect(merged).toHaveAttribute('colspan', '2')
  await expect(merged.locator('.te-cell-content')).toHaveText('学生\n语文')
  // 输出的 HTML 同步更新
  expect(await htmlOutput(page)).toContain('colspan="2"')

  await page.getByRole('button', { name: '撤销' }).click()
  await expect(cell(page, 0, 0)).not.toHaveAttribute('colspan', /.*/)
  expect((await gridText(page))[0]).toEqual(['学生', '语文', '数学', '英语', '备注'])
})

test('插入公式后导出含 KaTeX 结果', async ({ page }) => {
  await cell(page, 4, 4).click()
  await grid(page).press('Control+Shift+e')

  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('textbox', { name: 'LaTeX 源码' }).fill('\\sum_{i=1}^n i')
  await expect(dialog.locator('.te-dialog__preview .katex')).toBeVisible()
  await dialog.getByRole('button', { name: '确认' }).click()

  await expect(dialog).toBeHidden()
  await expect(cell(page, 4, 4).locator('.katex')).toBeVisible()
  const html = await htmlOutput(page)
  expect(html).toContain('class="katex"')
  expect(html).toContain('\\sum_{i=1}^n i')
})

test('下载的内容只有表格和公式，不含样式文件', async ({ page }) => {
  await pickSample(page, 2)
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载' }).click()
  const download = await downloadPromise

  expect(download.suggestedFilename()).toBe('table.html')
  const path = await download.path()
  if (!path) throw new Error('下载没有生成文件')
  const content = await readFile(path, 'utf8')
  // 与“HTML 源码”面板里的内容一致
  expect(content.trim()).toBe((await htmlOutput(page)).trim())
  expect(content).toContain('<table class="te-table">')
  expect(content).toContain('class="katex"')
  // 没有样式文件、脚本，也没有文档外壳；单元格上没有内联样式
  // （公式里的 KaTeX 标记自带布局用的 style，那是公式的一部分）
  expect(content).not.toMatch(/<link\b|<style\b|<script\b|<!doctype|<html/i)
  expect(content).not.toMatch(/<t[dh]\b[^>]*\s(?:style|align)=/)
})

test('右键菜单：清空内容、插入行、删除公式', async ({ page }) => {
  const menu = page.getByRole('menu')

  // 单元格
  await cell(page, 1, 4).click({ button: 'right' })
  await expect(menu).toBeVisible()
  await expect(menu).toContainText('剪切')
  await expect(menu).toContainText('设为表头')
  await menu.getByRole('menuitem', { name: '清空内容' }).click()
  await expect(menu).toBeHidden()
  expect((await gridText(page))[1][4]).toBe('')

  // 行号
  await page.locator('.te-row-head').nth(2).click({ button: 'right' })
  await menu.getByRole('menuitem', { name: '上方插入行' }).click()
  await expect(page.locator('.te-grid tbody tr')).toHaveCount(7)
  expect((await gridText(page))[2]).toEqual(['', '', '', '', ''])

  // 列标
  await page.locator('.te-col-head').nth(2).click({ button: 'right' })
  await menu.getByRole('menuitem', { name: '删除列' }).click()
  await expect(page.locator('.te-grid tbody tr')).toHaveCount(7)
  expect((await gridText(page))[0]).toEqual(['学生', '语文', '英语', '备注'])

  // 公式
  await pickSample(page, 2)
  await cell(page, 1, 1).locator('.te-formula').click({ button: 'right' })
  await expect(menu.getByRole('menuitem', { name: '删除公式' })).toBeVisible()
  await menu.getByRole('menuitem', { name: '删除公式' }).click()
  await expect(page.locator('.te-grid .katex')).toHaveCount(6)
})

test('用键盘操作右键菜单', async ({ page }) => {
  await cell(page, 1, 0).click()
  await grid(page).press('Shift+F10')

  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  // 焦点在菜单上，方向键在菜单项之间移动
  await expect(menu.getByRole('menuitem', { name: /插入公式/ })).toHaveClass(/is-active/)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('menuitem', { name: /复制/ })).toHaveClass(/is-active/)
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  // 焦点回到表格：方向键仍然移动单元格
  await page.keyboard.press('ArrowDown')
  await expect(cell(page, 2, 0)).toHaveClass(/te-cell--active/)
})

test.describe('剪贴板', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

  test('复制后粘贴到别处，剪切后粘贴', async ({ page }) => {
    // 单个单元格
    await cell(page, 1, 0).click()
    await page.keyboard.press('Control+c')
    await cell(page, 4, 2).click()
    await page.keyboard.press('Control+v')
    expect((await gridText(page))[4][2]).toBe('陈晨')

    // 整块剪切：B2:B3 → 粘贴到 D5
    await cell(page, 1, 1).click()
    await cell(page, 2, 1).click({ modifiers: ['Shift'] })
    await page.keyboard.press('Control+x')
    expect((await gridText(page)).slice(1, 3).map((row) => row[1])).toEqual(['', ''])
    await cell(page, 4, 3).click()
    await page.keyboard.press('Control+v')
    const text = await gridText(page)
    expect([text[4][3], text[5][3]]).toEqual(['92', '88'])
    // 粘贴后选区是粘贴出来的区域
    await expect(page.locator('.te-status')).toContainText('D5:D6')
  })

  test('公式在复制粘贴后保持为公式', async ({ page }) => {
    await pickSample(page, 2)
    // 用键盘选中公式单元格，避免点在公式上打开弹窗
    await cell(page, 1, 0).click()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Control+c')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Control+v')
    await expect(cell(page, 1, 2).locator('.katex')).toBeVisible()

    // 粘贴到表格之外是纯文本，公式写作 $latex$
    const text = await page.evaluate(() => navigator.clipboard.readText())
    expect(text).toBe('$s = vt$')
  })

  test('从外部粘贴文本：$…$ 识别为公式，越界部分丢弃', async ({ page }) => {
    await page.evaluate(() =>
      navigator.clipboard.writeText('甲\t$x^2$\t乙\n丙\t丁\t戊\n己\t庚\t辛'),
    )
    await cell(page, 5, 0).click()
    await page.keyboard.press('Control+v')
    // 最后一行只放得下第一行内容；右边的两列保持不变
    const text = await gridText(page)
    expect(text.slice(5)).toEqual([['甲', 'x2x^2x2', '乙', '93', '英语竞赛入选']])
    await expect(cell(page, 5, 1).locator('.katex')).toBeVisible()
  })
})

test('移动行、设置对齐、切换表头', async ({ page }) => {
  // 移动行
  await page.locator('.te-row-head').nth(2).click()
  await page.getByRole('button', { name: '行' }).click()
  await page.getByRole('menuitem', { name: '上移' }).click()
  expect((await gridText(page)).map((row) => row[0])).toEqual([
    '学生',
    '林晓远',
    '陈晨',
    '周子墨',
    '吴一帆',
    '郑知夏',
  ])

  // 对齐只影响编辑器里的显示，输出的 HTML 里单元格上没有内联样式
  await cell(page, 1, 0).click()
  await cell(page, 2, 0).click({ modifiers: ['Shift'] })
  await page.getByRole('button', { name: '对齐' }).click()
  await page.getByRole('menuitemradio', { name: '居中' }).click()
  await expect(cell(page, 1, 0)).toHaveCSS('text-align', 'center')
  expect(await htmlOutput(page)).not.toMatch(/<t[dh]\b[^>]*\s(?:style|align)=/)
  expect(await htmlOutput(page)).toContain('<td>林晓远</td>')

  // 表头
  await page.getByRole('button', { name: '表头' }).click()
  await expect(cell(page, 1, 0)).toHaveClass(/te-cell--header/)
  expect(await htmlOutput(page)).toContain('<th>林晓远</th>')
})

test('全屏：按钮进入与退出，表格区占满窗口', async ({ page }) => {
  const root = page.locator('.te-root')
  await page.getByRole('button', { name: '全屏' }).click()
  await expect(root).toHaveClass(/te-root--fullscreen/)
  // 用了浏览器的全屏接口
  expect(
    await page.evaluate(() => document.fullscreenElement === document.querySelector('.te-root')),
  ).toBe(true)
  // 表格区撑满剩余的高度，不再受默认的最大高度限制
  const scroll = (await page.locator('.te-scroll').boundingBox())!
  const rootBox = (await root.boundingBox())!
  expect(scroll.height).toBeGreaterThan(600)
  expect(scroll.y + scroll.height).toBeLessThanOrEqual(rootBox.y + rootBox.height)

  await page.getByRole('button', { name: '退出全屏（Esc）' }).click()
  await expect(root).not.toHaveClass(/te-root--fullscreen/)
  expect(await page.evaluate(() => document.fullscreenElement === null)).toBe(true)
})

test('全屏接口不可用时铺满页面，Esc 退出', async ({ page }) => {
  // 模拟嵌在没有授权的 iframe 里：全屏接口被禁用
  await page.addInitScript(() => {
    Object.defineProperty(Element.prototype, 'requestFullscreen', {
      value: undefined,
      configurable: true,
    })
  })
  await page.reload()
  await expect(page.locator('table.te-grid')).toBeVisible()

  await page.getByRole('button', { name: '全屏' }).click()
  const root = page.locator('.te-root')
  await expect(root).toHaveClass(/te-root--fullscreen/)
  expect(await page.evaluate(() => document.fullscreenElement === null)).toBe(true)
  const box = (await root.boundingBox())!
  expect(box).toEqual({ x: 0, y: 0, ...page.viewportSize()! })

  // 点击按钮后焦点回到表格，Esc 退出全屏
  await page.keyboard.press('Escape')
  await expect(root).not.toHaveClass(/te-root--fullscreen/)
})

test('切换英文界面', async ({ page }) => {
  await page.getByRole('combobox', { name: '语言' }).selectOption('en-US')
  await expect(page.getByRole('button', { name: 'Row' })).toBeVisible()
  await expect(page.locator('.te-status')).toContainText('rows')
  await page.getByRole('button', { name: 'Column' }).click()
  await expect(page.getByRole('menuitem', { name: 'Delete column' })).toBeVisible()
})

test('只读模式', async ({ page }) => {
  await page.getByRole('checkbox', { name: '只读' }).check()
  await expect(page.locator('.te-toolbar')).toHaveCount(0)
  await expect(page.locator('.te-status')).toContainText('只读')

  await cell(page, 1, 0).dblclick()
  await expect(page.locator('textarea.te-cell-editor')).toHaveCount(0)
  await cell(page, 1, 0).click({ button: 'right' })
  await expect(page.getByRole('menu')).toHaveCount(0)
})
