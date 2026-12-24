# Vue 表格编辑器

可嵌入 Vue 3 项目的表格编辑器组件：载入 Markdown 或 HTML 表格，编辑行列与单元格内容（含数学公式），输出 HTML。

需求与设计见 [docs/PRD.md](docs/PRD.md)。

## 当前进度

按 4 个阶段实施，每个阶段完成后确认效果再进入下一阶段。

| 阶段 | 内容                                                                   | 状态             |
| ---- | ---------------------------------------------------------------------- | ---------------- |
| 1    | 行列增删、单元格编辑、撤销重做、Markdown / HTML 载入、HTML 输出        | 已完成（已确认） |
| 2    | 数学公式的添加 / 编辑 / 删除、KaTeX 渲染、符号栏、Markdown 公式载入    | 已完成（已确认） |
| 3    | 单元格合并、拆分                                                       | 已完成（已确认） |
| 4    | 库打包、右键菜单、剪贴板、对齐与表头、移动行列、块级公式、国际化、测试 | 已完成，已确认   |
| 追加 | 全屏显示（阶段 4 确认后提出）                                          | 已完成，待确认   |

## 运行

需要 Node.js 20.19 或 22.12 以上。

```bash
npm install
npm run dev        # 演示页，默认 http://localhost:5173
```

## 常用命令

| 命令                        | 作用                                                           |
| --------------------------- | -------------------------------------------------------------- |
| `npm run dev`               | 启动演示页（含虚假数据）                                       |
| `npm test`                  | 单元测试与组件测试                                             |
| `npm run test:e2e`          | 端到端测试（首次使用先执行 `npx playwright install chromium`） |
| `npm run typecheck`         | 类型检查                                                       |
| `npm run lint`              | 代码规范检查                                                   |
| `npm run build`             | 构建组件库（`dist/`）                                          |
| `npm run build:demo`        | 构建演示页                                                     |
| `npm run example:link`      | 把构建好的库链接进示例应用（先执行 `npm run build`）           |
| `npm run example:dev`       | 启动使用方示例应用，http://127.0.0.1:5174                      |
| `npm run example:typecheck` | 以使用方的身份检查类型声明                                     |

## 在项目中使用

```bash
# 在本项目里
npm run build
npm pack # 生成 vue-table-editor-0.1.0.tgz

# 在你的项目里
npm install <压缩包的路径>
```

包名 `vue-table-editor` 是工作名，尚未发布到 npm，所以先用压缩包安装；发布后改为 `npm install vue-table-editor`。`examples/consumer` 在开发时通过目录链接引用本项目（`npm run example:link`）。

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { TableEditor, type ChangePayload } from 'vue-table-editor'
// 样式需要单独引入：组件样式与 KaTeX 样式都在这一个文件里
import 'vue-table-editor/style.css'

const source = ref(['| 名称 | 公式 |', '| :--- | :---: |', '| 质能方程 | $E = mc^2$ |'].join('\n'))
const html = ref('')

function onChange(payload: ChangePayload) {
  html.value = payload.html
}
</script>

<template>
  <TableEditor :source="source" table-class="doc-table" locale="zh-CN" @change="onChange" />
</template>
```

- 包只依赖 `vue`（3.5 以上，需要与应用共用同一份）；KaTeX、Markdown 解析等已经打包进去。
- 常用属性：`source`、`format`、`tableIndex`、`readonly`、`toolbar`（`false` 隐藏，或传 `{ merge: false, fullscreen: false, … }` 按分组显隐）、`locale`（`'zh-CN'` / `'en-US'`）、`formulaOutput`。
- 全屏：优先用浏览器的全屏接口；接口不可用或被页面策略拒绝时（例如嵌在没有授权的 iframe 里），改为铺满浏览器视口。
- 事件：`change`、`load`、`error`、`selection-change`、`fullscreen-change`。
- 通过模板 ref 调用的方法：`getHtml()`、`getTable()`、`validate()`、`load()`、`undo()`、`redo()`、`focus()`、`selectCell()`、`selectAll()`、`toggleFullscreen()` 等，完整列表见 PRD §8。
- 完整的可运行例子在 `examples/consumer`。

## 操作方式

| 操作                      | 方式                                                                                            |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| 选中单元格 / 区域         | 单击、拖拽、Shift + 单击、Shift + 方向键                                                        |
| 选中整行 / 整列 / 全表    | 单击行号、列标、左上角；全表也可以按 Ctrl + A                                                   |
| 跳到行首 / 行尾、表格首尾 | Home、End；Ctrl + Home、Ctrl + End 分别跳到表格左上角、右下角                                   |
| 进入编辑                  | 双击、Enter、F2（全选内容）、直接输入字符                                                       |
| 提交编辑                  | Enter（下移）、Tab / Shift+Tab、Ctrl + Enter（停留）、点击别处                                  |
| 取消编辑                  | Esc（没有在编辑时按 Esc，则把选区收回到活动单元格）                                             |
| 单元格内换行              | Shift + Enter                                                                                   |
| 清空选区内容              | Delete / Backspace                                                                              |
| 撤销 / 重做               | Ctrl + Z、Ctrl + Y、Ctrl + Shift + Z，或工具栏                                                  |
| 全屏                      | 工具栏右侧的全屏按钮；再点一次或按 Esc 退出。编辑单元格时的 Esc 只取消编辑                      |
| 插入 / 删除行列           | 工具栏的“行”“列”菜单，或在行号、列标上点右键                                                    |
| 移动行 / 列               | “行”“列”菜单里的上移 / 下移 / 左移 / 右移；合并单元格跨出选区或挡在相邻位置时不可用             |
| 合并单元格                | 选中至少两个单元格后点工具栏“合并单元格”，或按 Ctrl + M；选区里的合并单元格必须完整落在选区内   |
| 拆分单元格                | 选中合并单元格后点工具栏“拆分单元格”，或按 Ctrl + Shift + M；内容留在左上角，其余为空           |
| 对齐                      | 工具栏“对齐”：左对齐 / 居中 / 右对齐 / 清除对齐；只影响编辑器里的显示，不写入输出               |
| 设为 / 取消表头           | 工具栏“表头”开关，或右键菜单                                                                    |
| 复制 / 剪切 / 粘贴        | Ctrl + C、Ctrl + X、Ctrl + V；按 Excel 的剪贴板格式与外部互通，粘贴只替换内容，不改变对齐与表头 |
| 右键菜单                  | 在单元格、公式、行号、列标上点右键；键盘用菜单键或 Shift + F10 打开，方向键选择，Enter 执行     |
| 插入公式                  | 选中单元格后点工具栏“插入公式”，或按 Ctrl + Shift + E；编辑状态下插到光标处                     |
| 块级公式                  | 在公式弹窗里勾选“独占一行”                                                                      |
| 编辑公式                  | 单击单元格里的公式，或右键公式选“编辑公式”；编辑状态下把光标放进公式，再点工具栏“编辑公式”      |
| 删除公式                  | 右键公式选“删除公式”，在公式弹窗里点“删除公式”，或在编辑状态下删除对应的 `$…$`                  |
| 公式弹窗                  | 左边输入 LaTeX，右边实时预览；Ctrl + Enter 确认，Esc 或点击遮罩取消                             |

编辑状态下公式显示为 `$…$` 源码，提交后渲染成公式；文本里的美元符号写作 `\$`。

## 输出的 HTML

输出的 HTML 只有一个 `<table>`：表格结构和公式，不附带样式文件，单元格上也没有 `style` 这类内联样式。`getHtml()`、`change` 事件、演示页的“复制”和“下载”给出的都是同样的内容。

- 单元格上只会有结构属性（`scope`、`colspan`、`rowspan`）。在编辑器里设置的对齐只影响编辑器里的显示，不会写进输出；表格的对齐、边框等外观由显示页面的样式表决定。
- `<table>` 的 class 由 `tableClass` 决定，传空字符串就不输出 class。
- 公式默认是 KaTeX 的渲染结果（同时带 MathML 和 LaTeX 源，可以重新载入）。显示这段 HTML 的页面需要引入 `katex.min.css`，否则公式会显示错乱。公式标记内部自带布局用的 `style`，属于公式的一部分。
- 把 `formulaOutput` 设为 `'latex'` 时输出 `<span data-latex="…">$…$</span>`，由页面自己决定怎么渲染。

演示页的“渲染预览”会另外加上表格样式和 KaTeX 样式，这些只用于预览，不在输出里。

## 已知限制

- 粘贴只替换单元格内容，不改变目标单元格的对齐和表头。
- 与 Excel 等表格软件的互通按通用的剪贴板格式实现（HTML 表格、制表符分隔的文本）。自动化测试覆盖了这两种格式的解析，没有在真实的 Excel 里实测。
- 右键菜单里的“粘贴”需要浏览器允许网页读取剪贴板；未授权时会提示改用 Ctrl + V。
- 界面语言是页面级的：同一页面上的多个编辑器共用一种语言，以最后设置的为准。
- 编辑时公式显示为 `$…$` 源码，没有高亮和实时预览；列宽由内容决定，不能拖拽调整。
- 服务端渲染不会报错，但不会输出表格内容：源码在组件挂载后才载入（在 Node 里用 `renderToString` 验证过，没有在 Nuxt 等框架里实测）。
- 目前只在 Chromium 内核的浏览器里实测过。公式弹窗依赖 `<dialog>`，Safari 需要 15.4 以上。
- 包名发布前需要查重，目前 `package.json` 仍是 `private: true`。

## 目录

```
src/
  core/         与界面无关的纯逻辑：模型、操作、选区、导入导出、公式识别与渲染、文案
  components/   Vue 组件
  composables/  状态与交互逻辑
demo/           演示页与虚假数据
examples/       使用方示例应用（通过包的入口引用构建产物）
scripts/        构建收尾、链接示例应用
tests/unit/     单元测试
tests/component/ 组件测试
tests/e2e/      端到端测试
docs/PRD.md     需求文档
```
