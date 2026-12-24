# Vue 表格编辑器组件 PRD

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v0.6 |
| 更新日期 | 2026-12-24 |
| 工作名 | `vue-table-editor`（组件 `TableEditor`，CSS 类前缀 `te-`，变量前缀 `--te-`） |
| 状态 | 阶段 1–4 已按本文档实现并确认（阶段 1、2 明确确认；阶段 3、4 完成后需求方各回复“继续”）。v0.5：按需求方在确认阶段 4 时的反馈，输出去掉了样式文件和单元格上的内联样式。v0.6：新增全屏显示（需求方在阶段 4 确认后提出），待确认 |

## 0. 已确认的决策

| 决策项 | 结论 | 备注 |
| --- | --- | --- |
| 目标框架 | **Vue 3** | Composition API + `<script setup>` + TypeScript |
| 单元格内容类型 | **纯文本 + 公式** | 不支持加粗、链接等富文本格式 |
| 公式交互 | **弹窗编辑 + 实时预览** | 左侧输入 LaTeX，右侧 KaTeX 实时渲染 |
| 交付形态 | **可复用组件 + 演示页** | 组件库方式封装，演示页承载虚假数据 |
| 数据来源 | **虚假数据** | 暂不对接后端，解析与导出全部在浏览器内完成 |
| 块级公式 | **已完整支持** | 载入、显示、编辑、导出，以及弹窗里的“独占一行”开关 |
| 弹窗内的 Tab 键 | **不拦截** | LaTeX 很少用到缩进；拦截 Tab 会影响键盘操作的无障碍 |
| 粘贴的范围 | **只替换内容** | 不改变目标单元格的对齐、表头属性（见 CL-2） |
| 界面语言 | **`locale` 属性，另有全局 `setLocale()`** | 语言是页面级设置：同一页面上的编辑器共用一种语言，以最后设置的为准 |
| 行 / 列能否移动 | **按合并单元格是否跨出选区判断** | 见 R-8 |
| 库产物 | **ES Module + 合并后的 `index.d.ts` + `style.css`** | 除 `vue` 外的依赖全部打包；`vue` 是 peerDependency（见 §10.2） |
| 输出附带的内容 | **仅表格与公式，不含样式文件，单元格上也没有内联样式** | 需求方在确认阶段 4 时提出（2026-12-24）：先去掉样式文件，随后要求不保留单元格的 `style` 属性。对齐只在编辑器里显示，不写入输出。`getHtml()`、`change` 事件、演示页的“复制”和“下载”给出的内容相同；显示页面自带表格样式与 `katex.min.css`（见 OUT-12、DM-4） |
| 全屏 | **优先用浏览器的全屏接口，不可用时铺满视口** | 工具栏右侧的按钮切换，Esc 退出。需求方在阶段 4 确认后提出（2026-12-24），见 7.16 |

## 1. 背景与目标

### 1.1 背景

需要在 Web 端提供一个可嵌入的表格编辑器：读取已有的 Markdown / HTML 表格，完成结构与内容编辑（含数学公式），并输出 HTML 表格，供文档、题库、报表等场景使用。

### 1.2 目标

| 编号 | 目标 | 衡量方式 |
| --- | --- | --- |
| G1 | 输入兼容：GFM 管道表格与带 `rowspan`/`colspan` 的 HTML 表格都能载入 | 两类样例均可载入并正确还原网格结构 |
| G2 | 结构编辑：行/列增删、单元格合并/拆分，全部可撤销 | 对应验收标准全部通过 |
| G3 | 内容编辑：单元格文本编辑，操作习惯接近电子表格 | 对应验收标准全部通过 |
| G4 | 公式能力：单元格内可添加、编辑、删除 LaTeX 公式，带实时预览 | 对应验收标准全部通过 |
| G5 | 可复用：Vue 3 项目引入一个包、写一行模板即可接入，主题可定制 | 全新 Vue 项目按 README 5 分钟内接入成功 |
| G6 | 输出稳定：输出 HTML 结构干净且确定 | 同一数据多次导出结果逐字节一致 |

### 1.3 非目标（本期不做）

- 富文本单元格（加粗、斜体、链接、列表、图片）
- 嵌套表格
- 导出 Markdown / Excel / CSV
- 多人协同、后端持久化
- 公式计算（电子表格函数）、公式编号、交叉引用
- 可视化公式编辑器（点击按钮拼装公式树）；本期符号栏只做 LaTeX 片段插入
- 虚拟滚动（超大数据量）
- 移动端专项优化

### 1.4 名词定义

| 名词 | 含义 |
| --- | --- |
| 网格坐标 | `(行, 列)` 从 0 开始的整数坐标 |
| 锚点 | 单元格左上角所在的网格坐标；合并单元格只在锚点位置存储一份 |
| 覆盖范围 | 单元格占据的矩形区域，由锚点、`rowSpan`、`colSpan` 决定 |
| 选区 | 当前选中的矩形网格范围（闭区间） |
| 活动单元格 | 选区的起始单元格，键盘导航的基准 |
| 结构操作 | 改变行列数量或合并方式的操作（增删行列、合并、拆分） |
| 源码形态 | 单元格内容在编辑框中显示的字符串：文本 + `$…$` 公式（见附录 A） |

## 2. 用户与使用场景

### 2.1 目标用户

- **内容编辑者**（教师、教研、文档作者）：维护带公式的表格。
- **前端开发者**：在 Vue 3 项目中集成组件并取回 HTML。

### 2.2 核心用户故事

| 编号 | 角色 | 用户故事 |
| --- | --- | --- |
| US-01 | 内容编辑者 | 我想粘贴一段 Markdown 表格后直接编辑 |
| US-02 | 内容编辑者 | 我想把表头的两列合并成一个"合计"表头 |
| US-03 | 内容编辑者 | 我想在单元格里插入一个分式，并在插入前看到渲染效果 |
| US-04 | 内容编辑者 | 我想点一下已有公式就能修改或删除它 |
| US-05 | 内容编辑者 | 我误删了一行后希望能撤销 |
| US-06 | 内容编辑者 | 我想拿到干净的 HTML，放到其它系统里也能正常显示公式 |
| US-07 | 前端开发者 | 我想通过 props / events 接入，并用 CSS 变量换成产品的主题色 |

## 3. 需求范围与优先级总览

优先级定义：**P0** 首个可用版本必须具备；**P1** 紧随其后的迭代；**P2** 后续规划。

| 模块 | 需求 | 优先级 |
| --- | --- | --- |
| 输入 | Markdown 表格载入 | P0 |
| 输入 | HTML 表格载入（`rowspan`/`colspan`、`thead`、`th`、对齐） | P0 |
| 输入 | HTML 中已渲染的 KaTeX 公式回读 | P0 |
| 输入 | 格式自动识别 | P0 |
| 输入 | 保留 `<caption>`、`<tfoot>` | P1 |
| 输入 | MathJax 源码式公式（`<script type="math/tex">`）回读 | P1 |
| 输出 | HTML 输出（`thead`/`tbody`、`rowspan`/`colspan`、KaTeX 公式） | P0 |
| 输出 | 公式输出格式可切换（原始 LaTeX 已实现；MathJax 为 P1） | P1 |
| 选择 | 单元格 / 矩形选区 / 整行 / 整列 / 全表 | P0 |
| 行列 | 插入行（上 / 下）、删除行 | P0 |
| 行列 | 插入列（左 / 右）、删除列 | P0 |
| 行列 | 移动行 / 列 | P1（已实现） |
| 合并 | 将选区合并为一个单元格 | P0 |
| 拆分 | 完全拆分合并单元格 | P0 |
| 拆分 | 按方向拆分（只拆行 / 只拆列 / 指定行列数） | P1 |
| 内容 | 单元格编辑（进入 / 提交 / 取消） | P0 |
| 内容 | 清空选区内容 | P0 |
| 内容 | 单元格对齐设置 | P1（已实现） |
| 内容 | 表头单元格切换（`th` / `td`） | P1（已实现） |
| 内容 | 复制 / 剪切 / 粘贴（含与 Excel 的 TSV 互通） | P1（已实现） |
| 公式 | 单元格内公式渲染 | P0 |
| 公式 | 公式弹窗：添加 / 编辑 / 删除 + 实时预览 + 错误提示 | P0 |
| 公式 | 基础符号栏（常用 LaTeX 片段插入） | P0 |
| 公式 | 编辑态双击 `$…$` 片段进入弹窗 | P1 |
| 公式 | 块级公式（`$$…$$`，独占一行，含新建入口） | P1（已实现） |
| 公式 | 分类的完整符号面板 | P1 |
| 公式 | 编辑态 `$…$` 高亮、实时渲染预览条 | P1 |
| 历史 | 撤销 / 重做 | P0 |
| 交互 | 工具栏 | P0 |
| 交互 | 键盘导航与快捷键 | P0 |
| 交互 | 行号 / 列标（用于选择整行整列） | P0 |
| 交互 | 右键菜单 | P1（已实现） |
| 交互 | 列宽拖拽调整 | P1 |
| 组件 | Props / Events / Expose API | P0 |
| 组件 | 只读模式 | P0 |
| 组件 | 国际化（zh-CN / en-US） | P1（已实现） |
| 组件 | `toolbar` 按分组显隐、`selection-change` 事件 | P1（已实现） |
| 组件 | 全屏显示 | 需求方追加（已实现） |
| 组件 | 自定义插槽 | P1 |
| 演示 | 演示页 + 虚假数据 | P0 |
| 交付 | 库模式打包（ES Module + 类型声明 + 样式）、组件测试、端到端测试 | 阶段 4（已实现） |

## 4. 技术选型

### 4.1 推荐技术栈

| 层次 | 选型 | 说明 |
| --- | --- | --- |
| 框架 | Vue 3.5+（Composition API + `<script setup>`） | 已确认 |
| 语言 | TypeScript 5.x，`strict: true` | 数据模型与操作层全程类型化 |
| 构建 | Vite（演示页 dev server + 库模式打包） | 产物：ES Module + `.d.ts` + `style.css` |
| 类型声明 | `vite-plugin-dts` | 库模式构建时生成 `.d.ts` |
| 表格引擎 | **自研数据模型**（`core/model`） | 对比见 4.2 |
| Markdown 解析 | `markdown-it`（CommonMark + GFM 表格） | 同步、轻量、插件生态成熟 |
| Markdown 公式识别 | `@vscode/markdown-it-katex`（搭建时验证兼容性；备选：自研 `$…$` 保护预处理） | 避免 LaTeX 中的 `_`、`*` 被误解析为强调语法 |
| HTML 解析 | 浏览器原生 `DOMParser` | 无需额外依赖 |
| 公式渲染 | `katex` | 速度快、同步渲染，输出内含 LaTeX 源，可回读 |
| 单元格编辑控件 | 原生 `<textarea>`（自行封装） | 纯文本 + `$…$`，不需要富文本引擎 |
| 弹窗 | 原生 `<dialog>` | 位于 top layer、自带焦点管理、零依赖 |
| 图标 | `@lucide/vue` | 可按需 tree-shaking（`lucide-vue-next` 已被官方弃用） |
| 样式 | Scoped CSS + CSS Variables | 主题可定制，不绑定任何 UI 框架 |
| 状态管理 | 组件内 composables | 不引入 Pinia / Vuex |
| 单元测试 | Vitest + `@vue/test-utils` + `happy-dom` | 与 Vite 共用配置 |
| 端到端测试 | Playwright | 真实浏览器验证合并、拆分、公式弹窗 |
| 代码质量 | ESLint（flat config）+ `eslint-plugin-vue` + Prettier + `vue-tsc` | — |
| 包管理器 | npm | 环境已具备（Node 24 / npm 11） |

### 4.2 表格引擎方案对比

| 方案 | 优势 | 不作为首选的原因 |
| --- | --- | --- |
| **自研表格模型（推荐）** | 体积小、输出完全可控、核心逻辑可单测、贴合"纯文本 + 公式"的定位 | 需要自己实现选区、合并拆分、撤销（核心代码约 3 千行） |
| Tiptap / ProseMirror（table + mathematics 扩展） | 表格编辑逻辑成熟，合并拆分、单元格选区、撤销开箱即用；可平滑扩展到富文本与协同 | 体积大（300KB 以上）、学习曲线陡；输出 HTML 需要二次清洗；公式交互默认不是弹窗，仍需定制；对"纯文本"场景过重。**若未来升级为富文本或协同编辑，可切换到此方案** |
| Element Plus `el-table` / Ant Design Vue `Table` | 开箱即用的表格 UI | 面向数据展示，`span-method` 只能决定显示时的合并，不支持用户编辑合并与拆分 |
| TanStack Table (Vue) | headless、灵活 | 面向排序 / 筛选 / 分组的数据网格，没有可编辑的 `rowspan`/`colspan` 模型 |
| Handsontable / Univer / Luckysheet | 完整的电子表格能力 | 体量大，定位是完整产品而非可嵌入组件；Handsontable 商用需授权；公式能力是"计算"而非"排版" |

### 4.3 选型说明

- **KaTeX 而非 MathJax**：KaTeX 同步渲染、速度快、体积小，适合表格内大量公式；其输出中自带 `application/x-tex` 注解，天然支持"导出后再载入"的往返。
- **markdown-it**：同步 API，GFM 表格开箱即用；Markdown 先转 HTML，再复用 HTML 载入逻辑，保证两条输入路径只有一套解析规则。
- **不引入 DOMPurify**：载入时只提取文本、对齐、表头属性与公式，输出完全由数据模型重新生成，所有文本都会转义，不存在原始 HTML 透传。
- **原生 `<dialog>`**：省去自己实现遮罩、层级与焦点陷阱。
- **不引入 Pinia**：状态局限在组件内部，composables 足够。
- **版本策略**：各依赖安装时取最新稳定版并锁定（`package-lock.json`）；表中的次版本号仅表示最低要求。

## 5. 总体架构

### 5.1 分层结构

```
+-----------------------------------------------------------------------+
|  UI 层 (Vue SFC, src/components)                                      |
|  TableEditor.vue                                                      |
|   |- EditorToolbar.vue      |- EditorTable.vue > EditorCell.vue       |
|   |- CellEditor.vue         |- FormulaDialog.vue > SymbolPalette.vue  |
|   |- RowHeader / ColHeader  |- Toast.vue                             |
+----------------------+--------------------------+---------------------+
                       | props / emits / expose   | render
+----------------------v--------------------------v---------------------+
|  状态编排层 (src/composables)                                          |
|  useTableEditor = useModel + useSelection + useHistory + useKeyboard  |
|                   + useFormulaDialog                                  |
+----------------------+--------------------------+---------------------+
                       | command                   | read
+----------------------v--------------------------v---------------------+
|  核心层 core (纯 TypeScript，不依赖 Vue / DOM，可单测)                   |
|  model/   类型、TableModel、不变量校验                                 |
|  ops/     rows.ts  cols.ts  merge.ts  split.ts  content.ts            |
|  import/  html.ts  markdown.ts (+ 公式保护)                            |
|  export/  html.ts                                                     |
|  math/    inline.ts ($...$ 分词)  katex.ts (渲染 + LRU 缓存)            |
|  history/ history.ts        i18n/ zh-CN.ts  en-US.ts                  |
+-----------------------------------------------------------------------+
```

### 5.2 数据流

```
source (markdown / html)
   |  import: markdown-it -> HTML -> DOMParser -> TableModel
   v
TableModel  --- ops(command) ---> TableModel'  --- history ---> undo / redo
   |                                        |
   | render (Vue)                           | export: serialize + KaTeX
   v                                        v
编辑器界面                                 HTML 字符串 (change 事件 / getHtml())
```

### 5.3 关键设计原则

1. **单一数据源**：`TableModel` 是唯一事实来源，界面与 HTML 输出都由它派生。
2. **核心层纯净**：所有编辑逻辑放在 `core`（纯函数），Vue 层只负责渲染与事件绑定。
3. **命令式修改**：任何修改都必须通过命令执行（见 6.3），从而保证撤销重做与 `change` 事件行为一致。
4. **输出确定性**：序列化结果只取决于模型，属性顺序、缩进固定。

## 6. 数据模型

### 6.1 类型定义

```ts
export type Align = 'left' | 'center' | 'right'
export type Scope = 'row' | 'col' | 'rowgroup' | 'colgroup'

/** 单元格内容 = 有序的行内节点序列 */
export type InlineNode =
  | { type: 'text'; text: string }                          // 文本，可含换行符
  | { type: 'formula'; latex: string; display?: boolean }   // 公式；display 为 true 时独占一行

export interface Cell {
  id: string            // 稳定唯一，用作 Vue key 与选区定位
  rowSpan: number       // >= 1
  colSpan: number       // >= 1
  header: boolean       // true 输出为 <th>
  scope?: Scope         // 仅保留输入中已有的值
  align?: Align
  content: InlineNode[]
}

export interface TableModel {
  rowCount: number
  colCount: number
  /** 锚点矩阵：cells[r][c] 为锚点在 (r,c) 的单元格；被合并覆盖的位置为 null */
  cells: (Cell | null)[][]
}
```

辅助函数（`core/model` 提供）：`cellAt(r, c)` 返回覆盖该坐标的单元格；`anchorOf(cell)` 返回锚点坐标；`boundsOf(cell)` 返回覆盖范围的闭区间。

### 6.2 核心不变量

任何命令执行后都必须满足（单测中对每个操作做断言）：

- INV-1 `rowCount ≥ 1` 且 `colCount ≥ 1`。
- INV-2 每个单元格的 `rowSpan ≥ 1`、`colSpan ≥ 1`，覆盖范围不超出表格。
- INV-3 每个网格坐标恰好被一个单元格覆盖（不重叠、无空洞）。
- INV-4 单元格 `id` 在表内唯一。

### 6.3 命令（Command）

所有修改以命令描述，由 `execute(command)` 统一执行：生成新模型 → 校验不变量 → 写入历史 → 触发 `change`。

| 命令 | 参数 | 说明 |
| --- | --- | --- |
| `InsertRows` | `index, count` | 在 `index` 前插入 `count` 行 |
| `DeleteRows` | `startRow, endRow` | 删除闭区间内的行 |
| `InsertCols` / `DeleteCols` | 同上 | 列的对应操作 |
| `MergeCells` | `range` | 合并选区 |
| `SplitCells` | `range` | 拆分选区内的合并单元格 |
| `SetCellContent` | `cellId, content` | 设置单元格内容 |
| `ClearContents` | `range` | 清空选区内容 |
| `SetAlign` | `range, align` | 设置与选区相交的单元格的对齐；`align` 为 `null` 表示清除 |
| `SetHeader` | `range, header` | 把与选区相交的单元格设为表头，或取消表头 |
| `MoveRows` / `MoveCols` | `start, end, offset` | 选中的行（列）整体移动一位，`offset` 为 -1 或 1 |
| `PasteCells` | `row, col, grid` | 把剪贴板里的单元格网格粘贴到以 `(row, col)` 为左上角的位置 |

载入（`load()`）不走命令：整体替换模型并清空历史，不触发 `change`。

## 7. 功能需求

### 7.1 数据载入

#### 7.1.1 格式识别

| `format` 取值 | 行为 |
| --- | --- |
| `'html'` | 按 HTML 载入 |
| `'markdown'` | 按 Markdown 载入；Markdown 中内嵌的原生 `<table>` 也能被识别 |
| `'auto'`（默认） | 去除 DOCTYPE 与 HTML 注释后，首个非空白字符为 `<` 则按 HTML，否则按 Markdown |

#### 7.1.2 Markdown 载入规则

- MD-1 用 markdown-it 解析为 HTML，再走 HTML 载入规则；区别仅在于文本中的 `$…$` 会被识别为公式（附录 A）。
- MD-2 分隔行之上的第一行为表头行，所有单元格 `header: true`。
- MD-3 分隔行的 `:---`、`:---:`、`---:` 映射为该列全部单元格（含表头）的 `align`。
- MD-4 单元格内的 `<br>` 转为换行；行内 Markdown 语法（粗体、链接、行内代码等）解析后只保留文本。
- MD-5 GFM 管道表格无法表达合并单元格，因此 Markdown 载入的表格不含合并；需要合并的表格请用 HTML 输入，或载入后在编辑器中合并。
- MD-6 存在多个表格时载入第 `tableIndex` 个（默认第 1 个），非表格内容忽略。
- MD-7 已知限制：公式里的竖线须写成转义形式 `\|`，否则会被当作列分隔符。

#### 7.1.3 HTML 载入规则

- HT-1 使用 `DOMParser` 解析，取文档顺序中的第 `tableIndex` 个顶层 `<table>`（不含嵌套在其它表格内的表格）。
- HT-2 支持 `thead` / `tbody` / `tfoot` 中的 `tr`，`th` / `td`，`rowspan` / `colspan`，`scope`，`align` 属性与 `style` 中的 `text-align`。
- HT-3 已渲染的 KaTeX 标记（`.katex`）还原为公式节点，LaTeX 取自 `annotation[encoding="application/x-tex"]`；带 `.katex-display` 的还原为块级公式。
- HT-4 容错规则见附录 B：越界、重叠、缺行等情况自动修正并给出警告，不中断载入。

#### 7.1.4 载入警告与错误

警告（不中断，通过 `load` 事件返回）：

| code | 含义 |
| --- | --- |
| `multiple-tables` | 检测到多个表格，已载入第 N 个 |
| `structure-clamped` | `rowspan` / `colspan` 越界或单元格重叠，已自动修正 |
| `formatting-dropped` | 单元格内的格式标签（`b`、`i`、`a` 等）已转为纯文本 |
| `nested-table-flattened` | 单元格内的嵌套表格已转为纯文本 |
| `caption-dropped` | `<caption>` 已忽略（P1 改为保留） |
| `formula-error` | 公式 LaTeX 无法解析，已按原文保留 |

错误（中断，通过 `error` 事件返回，界面显示空状态，不抛异常）：

| code | 含义 | 界面表现 |
| --- | --- | --- |
| `no-table` | 源码非空但未找到表格 | 空状态提示"未找到表格" |
| `invalid-source` | 源码无法解析 | 空状态提示解析失败 |

源码为空或仅含空白时，不报错，直接生成 `emptyRows × emptyCols` 的空表格。

### 7.2 HTML 输出

- OUT-1 根节点为 `<table class="{tableClass}">`，`tableClass` 默认 `te-table`。
- OUT-2 从第 1 行起，连续的"所有单元格均为表头"的行输出到 `<thead>`，其余行输出到 `<tbody>`；两者都存在时才输出 `<thead>`。
- OUT-3 `header: true` 的单元格输出为 `<th>`，否则为 `<td>`。
- OUT-4 `scope` 仅在模型中存在时输出；`rowspan` / `colspan` 仅在大于 1 时输出。
- OUT-5 单元格（`<td>`、`<th>`）上不输出任何内联样式：`align` 只用于编辑器里的显示，不写入输出；公式内部的 KaTeX 标记自带布局用的 `style`，属于公式的一部分；表格的对齐、边框等外观由显示页面的样式表决定（v0.5 调整）。
- OUT-6 属性顺序固定：`scope` → `colspan` → `rowspan`。
- OUT-7 文本经过 HTML 转义（`&`、`<`、`>`），换行输出为 `<br>`。
- OUT-8 公式输出 KaTeX 渲染结果（`output: 'htmlAndMathml'`，`throwOnError: false`，`trust: false`），不含外层包装；显示该 HTML 的页面需引入 `katex.min.css`。
- OUT-9 默认格式化输出：每个 `<tr>`、每个单元格独占一行，缩进 2 空格；`outputIndent: false` 时压缩为单行。
- OUT-10 输出不包含任何编辑器痕迹（行号、列标、选中样式、单元格 `id` 等）。
- OUT-11 `formulaOutput`：`'katex'`（默认，见 OUT-8）或 `'latex'`（输出 `<span data-latex="…">$…$</span>`，由宿主决定如何渲染）。`'mathjax'`（`<script type="math/tex">`）为 P1。
- OUT-12 输出只有表格和公式：是一个 `<table>` 片段，不含样式文件（`<link>`、`<style>`）、内联样式、脚本和文档外壳；演示页的“下载”得到的也是同样的内容。显示页面需要自带表格样式，并按 OUT-8 引入 `katex.min.css`。

### 7.3 选择模型

- SEL-1 编辑区左侧显示行号（1、2、3…），顶部显示列标（A、B、…、Z、AA…），左上角为全选角标。它们只属于编辑器界面，不会出现在输出中。
- SEL-2 选区用网格坐标的闭区间矩形表示：`{ startRow, startCol, endRow, endCol }`，并记录活动单元格。
- SEL-3 选择方式：
  - 单击单元格：活动单元格为该单元格，选区等于其覆盖范围。
  - 拖拽、Shift + 单击、Shift + 方向键：从活动单元格扩展出矩形选区。
  - 焦点落在合并单元格内时，选区自动扩展到该单元格的完整范围。
  - 单击行号 / 列标：选中整行 / 整列；拖拽可选中多行 / 多列；单击角标：全选。
- SEL-4 "选区内的单元格"指所有与选区矩形相交的单元格（去重）。
- SEL-5 视觉：活动单元格显示 2px 主色外框；选区其余部分显示半透明主色底色；对应行号、列标高亮。
- SEL-6 状态栏显示选区引用，如 `B2`、`B2:C4`、`2:4`（整行）、`B:C`（整列）。

### 7.4 行操作

| 操作 | 入口 | 优先级 |
| --- | --- | --- |
| 上方插入行 / 下方插入行 | 工具栏"行"菜单、右键菜单 | P0 |
| 删除行 | 工具栏"行"菜单、右键菜单 | P0 |
| 上移 / 下移行 | 工具栏"行"菜单、右键菜单 | P1（已实现） |

- R-1 插入行数 N = 选区覆盖的行数（最少 1）。
- R-2 位置：上方插入在 `startRow` 之前，下方插入在 `endRow + 1` 之前。
- R-3 新行的每个单元格为空、非表头、无对齐设置。
- R-4 覆盖范围跨越插入位置（`top < i ≤ bottom`）的合并单元格，`rowSpan` 加 N。
- R-5 删除行时删除选区覆盖的全部行：
  - 完全位于被删行内的单元格随行删除。
  - 部分重叠的合并单元格 `rowSpan` 减去被删的行数，内容保留；锚点行被删时锚点移到剩余区域的首行。
- R-6 表格最少保留 1 行；只剩 1 行时"删除行"禁用。
- R-7 操作后选区：插入后选中新插入的行；删除后选中被删位置处的行（删的是最后一行时选中最末行）。
- R-8 上移 / 下移：把选区覆盖的连续整行作为一块，与相邻的一行交换位置。移动时选区保持原来的形状并随行平移。
  - 以下两种情况禁用，悬停提示或 Toast 说明原因：
    - 合并单元格伸出到选中的行之外（锚点在选区上方，或覆盖范围超出选区底行）；
    - 要与选区交换位置的相邻行内有跨行合并单元格。
  - 完整落在选中范围内的合并单元格随整块一起移动，不受影响（例如两行表头里跨两行的单元格）。
  - 已在表格边缘时（第 1 行不能再上移、最后一行不能再下移）静默禁用，不提示。
- R-9 所有行操作可撤销。

### 7.5 列操作

与行操作完全对称：

- C-1 插入列数 N = 选区覆盖的列数（最少 1）。
- C-2 位置：左侧插入在 `startCol` 之前，右侧插入在 `endCol + 1` 之前。
- C-3 ~ C-9 对应 R-3 ~ R-9（`colSpan`、列数下限、左移 / 右移）。

### 7.6 合并单元格

- M-1 前置条件（须同时满足）：
  - 选区内单元格数 ≥ 2；
  - 选区内每个单元格的覆盖范围完全落在选区矩形内。
- M-2 结果：
  - 新单元格锚点为选区左上角，`rowSpan` = 选区行数，`colSpan` = 选区列数；
  - `header`、`scope`、`align` 取原左上角单元格；
  - `content` 为选区内所有单元格按行优先顺序的内容，相邻两项之间插入一个换行，空内容单元格跳过；全部为空时 `content` 为空数组。
- M-3 不满足前置条件时操作不生效：选区内有合并单元格跨越选区边界时，Toast 提示"无法合并：选区未完整包含合并单元格"；选区内不足两个单元格时，提示"请先选中要合并的单元格（至少两个）"。工具栏按钮在这两种情况下禁用，悬停提示显示同样的原因。
- M-4 合并后活动单元格为新单元格，选区为其覆盖范围。
- M-5 可撤销。入口：工具栏按钮、快捷键 Ctrl+M、右键菜单，三者结果一致。

### 7.7 拆分单元格

- S-1 前置条件：选区内至少有一个 `rowSpan > 1` 或 `colSpan > 1` 的单元格；否则按钮禁用。
- S-2 本期为"完全拆分"：每个合并单元格拆成 `rowSpan × colSpan` 个 1×1 单元格；原内容保留在左上角单元格，其余为空；`header`、`scope`、`align` 继承原单元格。
- S-3 拆分后选区为原合并单元格的覆盖范围，方便再次合并；同时拆分多个时，为它们覆盖范围的外接矩形。
- S-4 可撤销。入口：工具栏按钮、快捷键 Ctrl+Shift+M、右键菜单。
- S-5 P1：按方向拆分，或拆分为指定的行列数。

### 7.8 单元格内容编辑

- E-1 进入编辑态的方式：Enter、F2、双击单元格、直接键入可打印字符（替换原内容）、粘贴（替换原内容）。只读模式下不可进入。
- E-2 编辑控件为自动增高的 `<textarea>`：从 1 行起，最高约 10 行后内部滚动；宽度撑满单元格，内边距与展示态一致。
- E-3 编辑态显示内容的源码形态（见附录 A）。
- E-4 提交方式：Enter（提交并下移）、Tab / Shift+Tab（提交并右移 / 左移）、Ctrl+Enter（提交并停留）、点击其它单元格或表格外区域、触发任一工具栏操作（先提交再执行）。
- E-5 取消：Esc 还原内容并退出编辑态。
- E-6 换行：Shift+Enter 在单元格内换行。
- E-7 提交时内容与编辑前相同，不产生历史记录，不触发 `change`。
- E-8 合并单元格的编辑框覆盖整个合并区域。
- E-9 编辑态下 Ctrl+Z / Ctrl+Y 作用于文本框输入，不触发表格级撤销；提交后整体作为一条历史记录。
- E-10 编辑框失焦（点击表格外、切换窗口）时，未提交的内容按提交处理。
- E-11 P1：编辑框下方显示实时渲染预览条（公式按 KaTeX 渲染）。
- E-12 P1：编辑框中的 `$…$` 片段高亮显示。

### 7.9 数学公式

#### 7.9.1 渲染

- FR-1 非编辑态下，公式节点用 KaTeX 渲染，外层包裹可点击的 `<span class="te-formula">`。
- FR-2 渲染结果按 `(latex, display)` 做 LRU 缓存（500 条），避免重复渲染。
- FR-3 LaTeX 有问题的公式节点（来自编辑态直接键入，或载入时语法有误的公式）以红色显示原始 LaTeX 并带“!”标记，悬停显示中文错误信息，点击可打开弹窗修正。
- FR-4 允许公式中出现中文（KaTeX 的 `unicodeTextInMathMode` 严格检查不报错）。
- FR-5 表头单元格内同样可以有公式。

#### 7.9.2 添加、编辑、删除

| 操作 | 入口 | 行为 |
| --- | --- | --- |
| 添加 | 工具栏"插入公式"、Ctrl+Shift+E、右键菜单 | 单元格不在编辑态时，活动单元格先进入编辑态再打开弹窗（插入模式），确认后直接提交并退出编辑态，显示渲染结果，焦点回到表格。单元格在编辑态时，确认后在光标处插入 `$latex$`（有文字选区则替换选中文字），光标移到公式之后，继续编辑。右键菜单里的"插入公式"作用于右键所在的单元格 |
| 编辑 | 非编辑态单击单元格内的公式；编辑态下光标位于某个 `$…$` 内时点击"插入公式"（此时按钮文案为"编辑公式"）；右键公式 | 弹窗为编辑模式并载入该公式的 LaTeX；确认后替换原 `$…$` |
| 删除 | 弹窗"删除公式"按钮（仅编辑模式显示）；编辑态选中 `$…$` 后按 Backspace / Delete；右键公式 → "删除公式" | 移除对应公式节点，旁边多出来的空格一并去掉 |

- FM-1 编辑态下光标位于 `$…$` 内 → 编辑该公式；光标在普通文本处 → 插入新公式；编辑态有文字选区 → 插入并替换选中文字。
- FM-2 添加、编辑、删除均可撤销。
- FM-3 弹窗关闭后的焦点：单元格原本在编辑态的，回到编辑框（确认后光标在公式之后，取消后恢复原来的选区）；原本不在编辑态的，回到表格。
- FM-4 单元格在编辑态时打开弹窗，编辑框失焦不会结束编辑，也不会丢失未提交的内容。
- FM-5 弹窗是模态的：打开期间表格的其他操作不可用。

#### 7.9.3 公式弹窗规格

```
+-- 编辑公式 --------------------------------------------+
| [常用] [代数] [希腊字母] [关系] [箭头] [矩阵]   (P1 分类) |
| frac  ^{}  _{}  sqrt  sum  int  lim  pi  alpha  beta     |
| +-  xx  !=  <=  >=  infty  ->  ( )                       |
+------------------------------+--------------------------+
| LaTeX                        | 预览                     |
| \frac{-b \pm \sqrt{b^2-4ac}} |     -b +- V(b^2-4ac)     |
|                              {2a}     -------------     |
|                              |             2a           |
+------------------------------+--------------------------+
| (i) 解析错误信息（仅出错时）              [删除] [取消] [确认] |
+---------------------------------------------------------+
```

| 编号 | 规格项 | 要求 |
| --- | --- | --- |
| D-1 | 标题 | 插入模式为"插入公式"，编辑模式为"编辑公式" |
| D-2 | 尺寸 | 默认宽 720px（视口更窄时左右各留 16px）；视口宽度不大于 720px 时全屏 |
| D-3 | LaTeX 输入框 | 等宽字体，多行，自动换行；Tab 键不拦截，按浏览器默认行为移动焦点 |
| D-4 | 实时预览 | 输入即渲染（同步渲染，按 `(latex, display)` 缓存结果）；字号为正文 1.15 倍 |
| D-5 | 错误提示 | LaTeX 有问题时，输入框下方显示中文提示（如"未知的命令 \foo""公式不完整，可能缺少右括号或右花括号"），预览区显示占位文字。在输入框中标出出错位置为 P1（`checkLatex()` 返回的 `LatexIssue` 里已带出错下标） |
| D-6 | 按钮状态 | LaTeX 为空或有问题时"确认"禁用；"删除公式"仅在编辑模式显示 |
| D-7 | 键盘 | Ctrl+Enter 确认，Esc 取消 |
| D-8 | 关闭方式 | 点击遮罩关闭，等同于取消 |
| D-9 | 打开时焦点 | 编辑模式：聚焦输入框并全选；插入模式：聚焦输入框 |
| D-10 | 安全 | KaTeX `trust: false`；`\href`、`\url`、`\includegraphics`、`\htmlClass`、`\htmlId`、`\htmlStyle`、`\htmlData` 在输入时即被拦下，提示"出于安全考虑，… 不可用"。KaTeX 在 `trust: false` 下并不报错，只把这些命令渲染成红色文字，所以需要提前拦截 |
| D-11 | 长度 | LaTeX 超过 2000 字符时提示"公式过长，最多 2000 个字符" |
| D-12 | 块级公式 | `$$…$$` 可以载入、显示、编辑、导出。输入框下方的"独占一行"复选框（悬停提示"块级公式：独占一行并居中"）决定公式是否独占一行，预览随之切换为块级样式；编辑已有公式时复选框反映它当前的状态 |

#### 7.9.4 源码形态与识别规则

编辑框中的内容是"源码形态"：文本原样显示，公式显示为 `$latex$`，文本中的 `$` 转义为 `\$`。提交时按附录 A 的规则切分为行内节点。该规则只处理 `$` 定界，不解析 Markdown 语法（星号、下划线等按字面处理）。

#### 7.9.5 符号栏

- SY-1 位于弹窗顶部，点击即把 LaTeX 片段插入输入框光标处；片段里有空的花括号时，光标移到第一个空花括号里。
- SY-2 P0 片段（共 31 个）：分数 `\frac{}{}`、上标 `^{}`、下标 `_{}`、根式 `\sqrt{}`、求和 `\sum_{}^{}`、积分 `\int_{}^{}`、极限 `\lim_{}`、括号 `\left( \right)`、`\left[ \right]`、`\{ \}`、`\pi`、`\infty`、常用希腊字母（`\alpha` `\beta` `\gamma` `\theta` `\lambda` `\mu` `\varphi` `\omega`）、运算符（`\pm` `\times` `\div` `\ne` `\le` `\ge` `\approx` `\in` `\to` `\Rightarrow`）、省略号 `\cdots`。
- SY-3 P1：按类别分页；Tab 在占位之间跳转；输入 `\` 时弹出命令自动补全。

### 7.10 撤销与重做

- H-1 每个命令产生一条历史记录；历史记录同时保存执行前的选区。
- H-2 快捷键：Ctrl+Z 撤销；Ctrl+Y 或 Ctrl+Shift+Z 重做。编辑态下见 E-9。
- H-3 历史栈深度默认 100（`historyLimit`），超出时丢弃最早记录。
- H-4 撤销 / 重做后选区恢复为对应记录的选区。
- H-5 `load()` 清空历史。
- H-6 工具栏按钮的可用状态由 `canUndo` / `canRedo` 决定。

### 7.11 键盘操作

| 按键 | 非编辑态 | 编辑态 |
| --- | --- | --- |
| ↑ ↓ ← → | 移动活动单元格（合并单元格视为一个整体） | 文本框内移动光标 |
| Shift + 方向键 | 扩展 / 收缩选区 | 选中文本 |
| Tab / Shift+Tab | 移到下一个 / 上一个单元格（到行尾换行，到表格末尾循环） | 提交并移到下一个 / 上一个单元格 |
| Enter | 进入编辑态，光标在末尾 | 提交并下移 |
| Shift+Enter | 进入编辑态，光标在末尾 | 换行 |
| F2 | 进入编辑态，全选内容 | 无 |
| Delete / Backspace | 清空选区内所有单元格内容 | 文本框内删除 |
| Ctrl+Enter | 无 | 提交并停留 |
| Esc | 全屏时退出全屏，否则选区收缩为活动单元格 | 取消编辑（不会退出全屏） |
| Ctrl+Z | 撤销 | 文本框原生撤销 |
| Ctrl+Y / Ctrl+Shift+Z | 重做 | 文本框原生重做 |
| Ctrl+A | 全选表格 | 全选文本 |
| Ctrl+M | 合并单元格 | 无 |
| Ctrl+Shift+M | 拆分单元格 | 无 |
| Ctrl+Shift+E | 插入公式 | 插入 / 编辑公式 |
| Home / End | 当前行首 / 末单元格 | 光标到行首 / 末 |
| Ctrl+Home / Ctrl+End | 表格首 / 末单元格 | 光标到文首 / 末 |
| Ctrl+X / Ctrl+C / Ctrl+V | 剪切 / 复制 / 粘贴选区（见 7.14） | 文本框内原生的剪切 / 复制 / 粘贴 |
| 菜单键 / Shift+F10 | 在活动单元格上打开右键菜单；菜单已打开时再按一次关闭 | 无 |
| 可打印字符 | 进入编辑态并替换内容 | 输入字符 |

说明：为避开 macOS 的系统快捷键（如 Cmd+M 最小化窗口），表格级快捷键在所有平台统一使用 Ctrl 键。快捷键可在 P1 做成可配置（`shortcuts` 属性，未实现）。

右键菜单与工具栏的下拉菜单打开期间，焦点在菜单上：↑ ↓ 在可用的菜单项之间循环移动，Enter / 空格 执行高亮的项，Home / End 跳到第一项 / 最后一项，Esc 或 Tab 关闭菜单并把焦点交还表格。鼠标移过的项随之高亮。

### 7.12 工具栏

| 分组 | 按钮 | 禁用条件 |
| --- | --- | --- |
| 历史 | 撤销、重做 | 无可撤销 / 可重做记录 |
| 行 ▾ | 上方插入行、下方插入行、删除行、上移、下移 | 只读；删除行在仅剩 1 行时禁用；上移 / 下移在已到表格边缘、或被跨行合并单元格挡住（R-8）时禁用，后者悬停提示原因 |
| 列 ▾ | 左侧插入列、右侧插入列、删除列、左移、右移 | 只读；删除列在仅剩 1 列时禁用；左移 / 右移的规则与上移 / 下移对称 |
| 合并 | 合并单元格 | 只读；选区不满足 M-1（悬停提示原因） |
| 拆分 | 拆分单元格 | 只读；选区内没有合并单元格 |
| 对齐 ▾ | 左对齐、居中、右对齐（单选项，当前对齐前显示对勾）、清除对齐 | 只读；清除对齐在选区内没有设置了对齐的单元格时禁用。选区内的对齐不一致时没有哪一项带对勾。对齐只影响编辑器里的显示，不写入输出 |
| 表头 | "表头"开关（按下状态表示选区内的单元格全部是表头） | 只读 |
| 公式 | 插入公式 / 编辑公式 | 只读 |
| 清空 | 清空内容 | 只读；选区内容全部为空 |
| 全屏 | 全屏 / 退出全屏（最右侧的图标按钮，全屏时图标切换） | 无。只读模式下整个工具栏都不显示 |

- TB-1 每个按钮带图标与文字，悬停提示含快捷键。
- TB-2 触发工具栏操作前先提交正在编辑的单元格。
- TB-3 `toolbar: false` 时隐藏工具栏；`toolbar` 传入 `ToolbarConfig` 时按分组显隐，省略的分组默认显示（分组的 key 见 §8.1）。
- TB-4 只读模式下隐藏全部编辑类按钮。
- TB-5 "对齐"按钮的图标跟随选区当前的对齐。
- TB-6 “全屏”按钮位于工具栏最右侧，只有图标；全屏时图标与悬停提示切换为“退出全屏（Esc）”，按钮带 `aria-pressed`。

### 7.13 右键菜单

在单元格、行号、列标上点击右键打开；只读模式下不打开。菜单出现在鼠标位置，放不下时自动向左、向上收，完整显示在视口内。

| 目标 | 菜单项 |
| --- | --- |
| 单元格 | 插入公式、剪切、复制、粘贴、清空内容、合并单元格、拆分单元格、左对齐 / 居中 / 右对齐 / 清除对齐（单选项）、设为表头 / 取消表头 |
| 公式 | 编辑公式、删除公式，其后是单元格菜单的其余各项 |
| 行号 | 上方插入行、下方插入行、删除行、上移、下移 |
| 列标 | 左侧插入列、右侧插入列、删除列、左移、右移 |

- CM-1 右键的目标不在选区内时，先选中它（行号、列标同理，变为整行 / 整列选区）；已在选区内时保留原选区，菜单操作作用于整个选区。
- CM-2 右键前先提交正在编辑的单元格。
- CM-3 菜单项的可用状态与工具栏一致；不可用时悬停显示原因。
- CM-4 关闭方式：执行一项操作；Esc / Tab；在菜单之外按下鼠标；窗口失焦、缩放或页面滚动；表格结构发生变化（增删行列等）或重新载入。关闭后焦点回到表格。
- CM-5 "设为表头 / 取消表头"按选区内的单元格是否全部为表头来切换。
- CM-6 键盘：菜单键 / Shift+F10 在活动单元格上打开菜单；菜单内的按键见 §7.11。

### 7.14 剪贴板

- CL-1 复制（Ctrl+C，非编辑态）：选区内的内容写入剪贴板，同时写出两种格式：
  - `text/plain`：制表符分隔单元格、换行分隔行；行内公式写作 `$latex$`，块级公式写作 `$$latex$$`；含制表符、换行或双引号的单元格用双引号包起来（字段内的双引号写成两个）。可以直接粘贴到 Excel 等表格软件。合并单元格的内容放在它的锚点位置，被覆盖的位置为空。
  - `application/x-te-cells`（内部格式）：`{ "version": 1, "grid": … }`，逐格保存内容节点，供本编辑器原样粘贴。
  - 只读模式下也可以复制。
- CL-2 粘贴（Ctrl+V，非编辑态）：以活动单元格为左上角写入，依次尝试三种来源，取第一个能识别的：
  - 内部格式：内容原样写入，公式保持为公式（含"独占一行"）。源位置被合并单元格覆盖的格子记为"空"，粘贴到普通单元格上会清空它。
  - 含 `<table>` 的 HTML：按 HTML 载入规则解析（KaTeX 结果还原为公式；`$…$` 视为普通文字）。
  - 纯文本：按制表符 / 换行切分，每个单元格按附录 A 的规则识别 `$…$`。
  - 超出表格右边、下边的部分丢弃；目标位置被合并单元格覆盖的格子跳过。
  - **粘贴只替换内容**，不改变目标单元格的对齐、表头属性，也不增减行列。
  - 粘贴后选区为粘贴出来的区域；一次粘贴对应一条撤销记录。
- CL-3 剪切（Ctrl+X，非编辑态）= 复制 + 清空内容。选区内容全部为空时不处理。
- CL-4 编辑态下不拦截剪贴板事件，编辑框按普通文本处理。
- CL-5 右键菜单里的复制 / 剪切 / 粘贴：浏览器只允许网页在复制、剪切事件里写入自定义格式，读剪贴板则需要异步接口和用户授权，所以：
  - 页面内发生过的复制、剪切会被编辑器记下，右键粘贴时直接使用，不需要授权；窗口失焦（可能去别的程序复制了别的内容）后作废。
  - 右键菜单的复制 / 剪切在记下的同时，把纯文本写入系统剪贴板。
  - 需要读取系统剪贴板（内容来自其他程序）时，优先取 HTML 表格，其次取纯文本；接口被拒绝，或因权限询问而超过约 1.5 秒没有返回时，Toast 提示改用快捷键。
- CL-6 剪贴板里没有可识别的内容时不处理，交给浏览器。

### 7.15 只读模式

`readonly: true` 时：隐藏编辑类工具栏按钮，不能进入编辑态，点击公式不打开弹窗，不弹出右键菜单，剪切、粘贴不生效；仍可选中单元格、复制内容与查看内容。

### 7.16 全屏

全屏让编辑器占满整个屏幕，便于编辑行列很多的表格。进入与退出都会触发 `fullscreen-change` 事件。

- FS-1 工具栏右侧的“全屏”按钮进入全屏；全屏时按钮变为“退出全屏（Esc）”，再点一次退出。`toolbar` 传 `{ fullscreen: false }` 时不显示该按钮。
- FS-2 优先调用浏览器的全屏接口（`requestFullscreen()`），连浏览器界面一起隐藏；接口不可用或被页面策略拒绝时（例如编辑器嵌在没有授权的 iframe 里），改用样式铺满浏览器视口，两种方式的布局相同。
- FS-3 全屏时工具栏在顶部，状态栏在底部，表格区占满剩余高度并在内部滚动，不再受默认的最大高度（`--te-max-height`）限制；鼠标滚轮不会带动后面的页面。
- FS-4 退出方式：再点按钮，或在表格上按 Esc。单元格正在编辑时按 Esc 只取消编辑，不退出全屏；右键菜单或公式弹窗打开时按 Esc 只关闭它们。用浏览器接口全屏时，浏览器自己会在按 Esc 时退出全屏，这是浏览器行为。
- FS-5 状态同步：用浏览器接口进入后，用户按 Esc 或用浏览器自己的方式退出时，编辑器同步结束全屏状态。组件在全屏状态下被卸载时，退出浏览器全屏。
- FS-6 宿主可以通过暴露的方法进入、退出、切换全屏，并用 `isFullscreen()` 查询。浏览器只允许在点击等用户操作里进入全屏，所以这些方法要在事件处理函数里直接调用。
- FS-7 全屏只是显示方式的变化：不产生历史记录，不影响 HTML 输出。

## 8. 组件 API

### 8.1 Props

```ts
export type SourceFormat = 'auto' | 'markdown' | 'html'

export interface TableEditorProps {
  /** Markdown 或 HTML 源码；变化时重新载入 */
  source?: string
  /** 源码格式，默认 'auto' */
  format?: SourceFormat
  /** 源码中有多个表格时载入第几个（从 0 开始），默认 0 */
  tableIndex?: number
  /** 只读，默认 false */
  readonly?: boolean
  /** 工具栏：true 全部显示，false 隐藏，或传入分组配置；默认 true */
  toolbar?: boolean | ToolbarConfig
  /** 输出 <table> 的 class，默认 'te-table'；空字符串表示不输出 class */
  tableClass?: string
  /** 公式在输出 HTML 中的形式：'katex'（默认，KaTeX 渲染结果）或 'latex'（带 data-latex 的占位元素）；MathJax 为 P1 */
  formulaOutput?: 'katex' | 'latex'
  /** 输出 HTML 的缩进空格数；false 表示单行，默认 2 */
  outputIndent?: number | false
  /** 历史记录条数上限，默认 100 */
  historyLimit?: number
  /** 源码为空时的默认行数、列数，默认 3、3 */
  emptyRows?: number
  emptyCols?: number
  /** 界面语言，默认 'zh-CN'。语言是页面级设置：同一页面上的编辑器共用，以最后设置的为准 */
  locale?: Locale
}

export type Locale = 'zh-CN' | 'en-US'

/** 工具栏分组显隐；省略的分组默认显示 */
export interface ToolbarConfig {
  /** 撤销、重做 */
  history?: boolean
  /** “行”菜单 */
  rows?: boolean
  /** “列”菜单 */
  cols?: boolean
  /** 合并、拆分单元格 */
  merge?: boolean
  /** “对齐”菜单、“表头”开关 */
  align?: boolean
  /** 插入公式 */
  formula?: boolean
  /** 清空内容 */
  clear?: boolean
  /** 全屏开关 */
  fullscreen?: boolean
}
```

`shortcuts`（快捷键覆盖）为 P1，未实现。

除组件本身，包的入口还导出：`exportHtml`、`importSource` / `importHtml` / `importMarkdown` / `renderMarkdown` / `detectFormat`、`checkLatex` / `renderLatex`、`findFormulaTokens` / `parseInline` / `toFormulaSource`、`setLocale(locale)`，以及 §6.1、§8 中的全部类型。

### 8.2 Events

| 事件 | 参数 | 触发时机 |
| --- | --- | --- |
| `change` | `{ html, model, command }` | 每个命令提交之后，以及撤销、重做之后（`command.type` 为 `undo` / `redo`）；载入不触发 |
| `load` | `{ rowCount, colCount, warnings }` | 载入完成。首次载入在组件挂载后触发，回调里可以直接调用暴露的方法 |
| `error` | `{ code, message }` | 载入失败 |
| `selection-change` | `{ range, activeCell }` | 选区变化。`range` 为闭区间矩形（始终完整包含其中的合并单元格），`activeCell` 为活动单元格的锚点坐标 `{ row, col }`。载入后的初始选区也会触发；只改变内容、选区不变的命令不触发 |
| `fullscreen-change` | `{ fullscreen }` | 进入或退出全屏时触发，`fullscreen` 为当前是否处于全屏。用户按 Esc 让浏览器退出全屏时也会触发 |

### 8.3 Expose 方法

| 方法 | 返回 | 说明 |
| --- | --- | --- |
| `getHtml()` | `string` | 当前表格的 HTML |
| `getTable()` | `Readonly<TableModel>` | 当前模型的只读快照 |
| `load(source, format?, tableIndex?)` | `LoadPayload` | 重新载入；失败时返回 `null` 并触发 `error` 事件 |
| `undo()` / `redo()` | `boolean` | 撤销 / 重做，返回是否执行了操作 |
| `canUndo()` / `canRedo()` | `boolean` | 历史可用状态 |
| `clearHistory()` | `void` | 清空历史 |
| `focus()` | `void` | 聚焦编辑区 |
| `selectCell(row, col)` | `void` | 选中指定坐标处的单元格 |
| `selectAll()` | `void` | 全选 |
| `enterFullscreen()` / `toggleFullscreen()` | `Promise<boolean>` | 进入全屏 / 在全屏与普通显示之间切换，返回当前是否处于全屏。浏览器只允许在点击等用户操作中进入全屏 |
| `exitFullscreen()` | `void` | 退出全屏 |
| `isFullscreen()` | `boolean` | 当前是否处于全屏 |
| `validate()` | `FormulaIssue[]` | 返回 LaTeX 有问题的公式清单：`{ cellId, row, col, latex, message }`，`message` 为中文错误提示 |

### 8.4 插槽（P1，未实现）

| 插槽 | 用途 |
| --- | --- |
| `toolbar-prepend` / `toolbar-append` | 在工具栏前后插入自定义按钮 |
| `cell` | 自定义单元格展示态的内容 |
| `empty` | 自定义空状态 |

### 8.5 使用示例

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { TableEditor } from 'vue-table-editor'
// 样式需要单独引入：组件样式与 KaTeX 样式都在这一个文件里
import 'vue-table-editor/style.css'

const source = ref([
  '| 项目 | 公式 |',
  '| :--- | :---: |',
  '| 质能方程 | $E = mc^2$ |',
].join('\n'))
const html = ref('')

function onChange(e: { html: string }) {
  html.value = e.html
}
</script>

<template>
  <TableEditor :source="source" table-class="doc-table" @change="onChange" />
</template>
```

包的入口是 ES Module（`"type": "module"`），需要宿主用支持 ES Module 的构建工具（Vite、webpack 5 等）。完整、可直接运行的例子见仓库的 `examples/consumer`。

### 8.6 主题定制

组件根节点 `.te-root` 上定义 CSS 变量，宿主覆盖即可换肤：

| 变量 | 用途 |
| --- | --- |
| `--te-color-primary` | 主色（活动单元格外框、选区底色、按钮） |
| `--te-color-border` | 单元格边框 |
| `--te-color-header-bg` | 行号、列标背景 |
| `--te-color-cell-header-bg` | 表头单元格背景 |
| `--te-color-text` | 文本颜色 |
| `--te-color-danger` | 错误、非法公式 |
| `--te-font-family` | 字体 |
| `--te-font-size` | 字号，默认 14px |
| `--te-radius` | 圆角 |

## 9. 演示页需求

### 9.1 页面布局

```
+----------------------------------------------------------------------+
| Vue 表格编辑器 · 演示  [示例 v]  格式: 自动识别   重新导入  复制 HTML  下载 |
+---------------+--------------------------------------+---------------+
| 源码          | 表格编辑器                           | HTML 输出      |
| (textarea)    | (工具栏 + 表格 + 状态栏)             | [源码] [预览]  |
|               |                                      | [变更记录]     |
+---------------+--------------------------------------+---------------+
```

### 9.2 虚假数据（示例集）

| 编号 | 名称 | 格式 | 覆盖点 | 引入阶段 |
| --- | --- | --- | --- | --- |
| S1 | 学生成绩表 | Markdown | 基础表格、三种对齐、单元格内换行 | 1 |
| S2 | 课程表 | HTML | `thead` / `tbody`、行表头与列表头、`caption` 警告、格式标签转为纯文本 | 1 |
| S3 | 物理公式速查 | Markdown | 多个行内公式（分式、上标、希腊字母）与一个块级公式，验证 `_`、`^`、`\` 不被误解析 | 2 |
| S4 | 季度销售报表 | HTML | `rowspan` + `colspan` 合并成两层表头、行表头 `th scope="row"`、对齐、表体末行跨五列的合计行 | 3 |
| S5 | 微积分对照表 | HTML（KaTeX 已渲染） | 带对齐样式的 HTML：验证载入时读取对齐、从 KaTeX 标记还原公式（输出不再带这些样式）；含跨两列的块级公式 | 2 |
| S6 | 边界与异常 | HTML | 多个表格、缺少 `tbody`、短行、单元格内含 `<script>`、空白折叠、块级元素、普通美元符号、`data-latex` 占位元素、语法有误的公式（阶段 3 补充越界 `colspan`、重叠单元格、末行 `rowspan` 溢出、嵌套表格） | 1、2 |
| S7 | 空表格 | 空 | 空源码生成默认 3×3 表格 | 1 |

示例数据放在 `demo/mock/samples.ts`，内容全部为虚构。

### 9.3 演示页功能

- DM-1 从示例集切换载入；也可在源码框中自行粘贴 Markdown / HTML 后点击"重新导入"。
- DM-2 显示识别出的格式（Markdown / HTML）。
- DM-3 HTML 输出提供两个视图："源码"（格式化文本，可一键复制）与"预览"（沙箱 iframe 渲染，只为预览加上表格样式和 KaTeX 样式，不属于输出；`sandbox` 只放行同源以便加载公式字体，不允许执行脚本）。
- DM-4 "下载 HTML"得到 `.html` 文件，内容与输出一致：只有表格和公式，不带样式文件和文档外壳（v0.5 调整）。
- DM-5 编辑器状态栏显示行数 × 列数与选区引用；演示页在编辑器标题旁显示公式数量与有问题的公式数量，在源码框下方列出载入警告。
- DM-6 变更记录：列出最近 20 次 `change` 的命令类型与时间。
- DM-7 顶部提供"语言"（中文 / English）与"工具栏"（全部 / 精简 / 隐藏）两个开关，对应 `locale` 与 `toolbar` 属性。
- DM-8 编辑器下方显示最近一次 `selection-change` 事件的选区范围与活动单元格。

## 10. 非功能需求

### 10.1 性能

| 指标 | 目标（中端笔记本，Chrome） |
| --- | --- |
| 载入 200 行 × 30 列的 HTML 表格 | ≤ 150ms |
| 导出 200 行 × 30 列表格 | ≤ 50ms |
| 100 行 × 20 列表格中方向键移动选区 | 单次交互到绘制完成 ≤ 16ms，不整表重渲染 |
| 200 行 × 30 列表格上的结构操作 | ≤ 50ms |
| 公式渲染 | 命中缓存 ≤ 1ms；未命中的典型公式 ≤ 5ms |

实现约束：单元格以 `id` 为 key 渲染，内容未变的单元格不重新渲染。

### 10.2 包体积

- 组件核心 JS ≤ 60KB gzip（不含 KaTeX）。
- KaTeX（JS 约 70KB gzip、CSS 约 23KB、字体文件按需加载）作为直接依赖随组件引入；P1 优化为首次出现公式时动态加载。

实测（`npm run build`，2026-12-24）：

| 组成 | 压缩后 | gzip |
| --- | --- | --- |
| 组件自身（模型、操作、界面、图标） | 86 KB | 28.9 KB |
| Markdown 解析（markdown-it 及其依赖、公式插件） | 约 105 KB | — |
| KaTeX | 约 270 KB | — |
| `dist/index.js` 合计 | 456 KB | 151 KB |
| `dist/style.css`（组件样式 12 KB + KaTeX 样式 24 KB） | 36 KB | 约 11 KB |
| `dist/fonts/`（KaTeX 字体，60 个文件） | 1.2 MB | 浏览器按需加载其中的 woff2 |

组件自身的体积满足 ≤ 60KB gzip 的目标。构建方式：

- 除 `vue`（peerDependency，必须与宿主共用一份）外的依赖全部打包进 `index.js`，使用方不需要再安装 KaTeX、markdown-it。
- `@vscode/markdown-it-katex` 是 CommonJS，它 `require('katex')` 会解析到 CommonJS 版的 `katex.js`，与源码里 `import 'katex'` 解析到的 `katex.mjs` 是两个文件，打包后会出现两份 KaTeX。构建配置里用别名把两者统一到 `katex.mjs`（`vite.shared.ts`）。
- 库模式下 Vite 8 会把资源内联成 base64，KaTeX 的字体会全部进入 `style.css`（约 1.5 MB），浏览器也无法按需加载。所以构建时把 KaTeX 样式的引入替换成空模块，由 `scripts/copy-katex-assets.mjs` 把 KaTeX 样式追加到 `style.css`、字体复制到 `dist/fonts/`；样式里的引用路径是相对的 `fonts/…`，与这个目录布局一致。使用方必须让 `dist/fonts/` 与 `style.css` 一起发布（交给 Vite 等构建工具处理时会自动完成）。
- 类型声明由 `vite-plugin-dts` 生成并用 api-extractor 合并成单个 `dist/index.d.ts`。

### 10.3 可访问性

- A-1 表格区使用 `role="grid"`，行、单元格带逻辑序号的 `aria-rowindex` / `aria-colindex`，容器带 `aria-rowcount` / `aria-colcount`。
- A-2 所有功能可仅用键盘完成；焦点样式清晰可见。
- A-3 公式弹窗带 `aria-labelledby`；Toast 使用 `aria-live="polite"`。
- A-4 KaTeX 输出包含 MathML，屏幕阅读器可朗读公式。
- A-5 界面文字对比度 ≥ 4.5:1。
- A-6 菜单容器为 `role="menu"`、带 `aria-label`，用 `aria-activedescendant` 指向高亮的项；普通项为 `menuitem`，单选项为 `menuitemradio` 并带 `aria-checked`；不可用的项带 `aria-disabled`。

### 10.4 国际化

界面文案集中在 `core/i18n`，内置 `zh-CN`（默认）与 `en-US`。切换方式：给组件传 `locale` 属性，或在应用里调用 `setLocale('en-US')`。

限制：语言是页面级设置，不是每个编辑器一份。同一页面上有多个编辑器且语言不同时，以最后设置（挂载或修改 `locale`）的为准。错误提示（`validate()` 返回的 `message`、载入警告）会跟随界面语言。

### 10.5 浏览器兼容

Chrome、Edge、Firefox、Safari 的最近两个大版本；依赖 `<dialog>`（Safari ≥ 15.4）；不支持 IE。

### 10.6 安全

- SEC-1 输出文本全部转义；载入时不透传任何原始标签、属性或事件。
- SEC-2 KaTeX `trust: false`，禁止注入链接与外部资源；`\href`、`\url`、`\includegraphics`、`\htmlClass` 等命令在输入时即被拒绝。
- SEC-3 载入时忽略 `<script>`、`<style>`、`<template>`、`<noscript>`、`<iframe>` 的内容。
- SEC-4 演示页预览使用 `sandbox` iframe：只放行同源（用于加载公式字体），不允许执行脚本。
- SEC-5 剪贴板内容按不可信数据处理：内部格式只保留认识的内容节点（文本、公式），其余字段丢弃；粘贴的 HTML 走与载入相同的规则（SEC-1、SEC-3）；粘贴的公式在渲染和导出时同样受 SEC-2 约束。

### 10.7 服务端渲染

组件在 `setup` 与渲染阶段不访问 `window` / `document`；依赖 `DOMParser` 的载入只在浏览器环境执行。P1 支持在 SSR 阶段输出表格静态 HTML（KaTeX `renderToString` 可在 Node 中运行）。

阶段 4 的验证结果：在没有 `window` / `document` 的 Node 环境里用 `renderToString` 渲染 `TableEditor`，输出工具栏和默认的空表格（3 行 × 3 列），没有错误和警告。验证时发现 `EditorCell` 里一个立即执行的 watcher 在没有进入编辑时也会调用 `document.removeEventListener`，服务端渲染因此对每个单元格抛出一个 `ReferenceError`；已改为只在监听状态变化时访问 `document`，并加了回归测试（`tests/component/serverRender.test.ts`）。源码仍在挂载后才载入，所以服务端不会输出表格内容。

## 11. 工程结构

```
table-editor/
+- package.json
+- vite.config.ts          # 演示页（dev 与 build:demo）
+- vite.lib.config.ts      # 库模式（build）
+- vite.shared.ts          # 两份构建配置共用：统一 KaTeX 入口的别名
+- vitest.config.ts        # 单元测试与组件测试
+- playwright.config.ts    # 端到端测试
+- tsconfig.json
+- eslint.config.js
+- .prettierrc
+- index.html              # 演示页入口
+- scripts/
|  +- copy-katex-assets.mjs  # 库构建收尾：并入 KaTeX 样式与字体
|  +- link-example.mjs       # 把包链接到示例应用的 node_modules
+- src/                    # 组件库源码
|  +- index.ts             # 库入口
|  +- components/
|  |  +- TableEditor.vue   # 根组件：组装各部分，对外暴露方法
|  |  +- EditorToolbar.vue # 工具栏与下拉菜单
|  |  +- ContextMenu.vue   # 右键菜单
|  |  +- EditorMenu.vue    # 菜单列表（下拉菜单与右键菜单共用）
|  |  +- menuItems.ts      # 菜单项与菜单操作的分发
|  |  +- EditorTable.vue
|  |  +- EditorCell.vue    # 单元格：展示态与编辑态
|  |  +- FormulaView.vue   # 单个公式的渲染与错误提示
|  |  +- FormulaDialog.vue # 公式弹窗
|  |  +- SymbolPalette.vue # 符号栏
|  |  +- ToastHost.vue
|  +- composables/
|  |  +- useTableEditor.ts # 编辑器状态：选区、编辑、历史、命令分发、公式弹窗、剪贴板、右键菜单
|  +- core/                # 纯函数，不依赖 Vue
|  |  +- model/        types.ts  table.ts  content.ts
|  |  +- ops/          rows.ts  cols.ts  merge.ts  split.ts  content.ts
|  |  |               format.ts（对齐、表头）  move.ts（移动行列）  clipboard.ts
|  |  +- selection.ts
|  |  +- import/       html.ts  markdown.ts  index.ts
|  |  +- export/       html.ts
|  |  +- math/         inline.ts  katex.ts
|  |  +- i18n/         index.ts  latex.ts
|  +- styles/index.css     # 主题变量与公共样式
|  +- types/public.ts      # 对外的类型
+- demo/                  # 演示页（不打进库产物）
|  +- main.ts  App.vue  demo.css
|  +- mock/samples.ts      # 虚假数据 S1 - S7
+- examples/consumer/     # 使用方示例：通过包的 exports 引用构建产物，验证库可用
|  +- index.html  vite.config.ts  tsconfig.json  src/
+- tests/
|  +- unit/                # core 与编辑器状态层的单元测试
|  +- component/           # 组件测试（挂载真实的 TableEditor）
|  +- e2e/                 # 端到端测试（Playwright，在演示页上运行）
+- docs/
   +- PRD.md
```

npm scripts：

| 脚本 | 作用 |
| --- | --- |
| `dev` | 演示页开发服务器 |
| `build` | 库产物（`dist/`） |
| `build:demo` | 演示页构建（`dist-demo/`） |
| `preview` | 预览演示页构建结果 |
| `test` / `test:watch` | 单元测试与组件测试 |
| `test:e2e` | 端到端测试（需要先 `npx playwright install chromium`） |
| `typecheck` | `vue-tsc` 类型检查 |
| `lint` / `lint:fix` / `format` | ESLint 与 Prettier |
| `example:link` → `example:dev` | 把库链接进示例应用并启动（先执行 `build`） |
| `example:typecheck` | 以使用方的身份检查类型声明 |

`package.json` 的 `exports`：`.` 指向 `dist/index.js` 与类型声明，`./style.css` 指向 `dist/style.css`；`files` 只发布 `dist/`。

发布前的试用方式：`npm pack` 生成压缩包（只含 `dist/`、`package.json`、README），在目标项目里 `npm install <压缩包路径>`。阶段 4 已验证：压缩包安装后入口、`style.css`、60 个字体文件与 `index.d.ts` 都在包内，样式里的 `url()` 全部指向同一个包的 `fonts/` 目录。`examples/consumer` 在开发时通过目录链接引用本项目，不经过安装。

## 12. 测试策略

### 12.1 测试分层

| 层级 | 工具 | 覆盖范围 | 规模 |
| --- | --- | --- | --- |
| 单元测试（core 与状态层） | Vitest + happy-dom | 模型、操作、导入导出、分词、历史；对齐 / 表头、移动行列、剪贴板、右键菜单状态、`selection-change` | 267 |
| 组件测试 | Vitest + `@vue/test-utils` + happy-dom | 挂载真实的 `TableEditor`：渲染与事件、编辑态、键盘导航、工具栏下拉、右键菜单（鼠标与键盘）、公式弹窗、剪贴板事件、属性、编辑态下的光标监听、对齐不写入输出、全屏（按钮、Esc、接口被拒绝时的退路、状态同步、卸载清理）；另有一个在 Node 环境（没有 `document`）下的服务端渲染测试 | 36 |
| 端到端测试 | Playwright（Chromium） | 在演示页上跑通关键用户流程 | 14 |

### 12.2 关键测试用例

- **不变量**：每个命令执行后断言 INV-1 ~ INV-4。
- **往返**：`html → model → html' → model'`，断言 `model` 与 `model'` 结构相等（对齐除外：对齐只在编辑器里显示，不参与往返）；覆盖 S3、S4 以及编辑器自身的输出。
- **分词规则**：附录 A 的每条规则至少 1 个正例、1 个反例。
- **合并 / 拆分**：前置条件通过与拒绝、内容拼接、撤销恢复。
- **行列操作**：与合并单元格交叉的场景（R-4、R-5 及列的对应规则）；移动行 / 列时合并单元格位于选区内部、伸出选区、占据相邻行的各种组合（R-8）。
- **对齐 / 表头**：合并单元格只要与选区相交就被设置；对齐不写入输出，输出的 HTML 里没有 `style`；取消表头时去掉 `scope`；没有变化时不产生历史记录。
- **剪贴板**：TSV 的引号转义；内部格式与文本、HTML 三种来源的粘贴；越界丢弃；被合并覆盖的位置；公式在复制粘贴后保持为公式（含块级）；右键菜单的复制 / 剪切 / 粘贴与无权限时的提示。
- **状态层**：选区跟随移动的行平移；`selection-change` 只在选区变化时触发；右键菜单的打开、关闭与目标；界面语言。
- **组件**：编辑态进入 / 提交 / 取消；键盘越过合并单元格；公式添加 / 编辑 / 删除（含块级公式）；右键菜单的焦点与键盘操作；`toolbar` 分组、`locale`、只读模式；暴露的方法；编辑态下光标进入公式时工具栏切换为“编辑公式”，且只在编辑期间监听 `selectionchange`；服务端渲染（没有 `document` 的环境里渲染，不产生错误和警告）；全屏：按钮切换、Esc 退出、编辑时 Esc 只取消编辑、浏览器接口被拒绝时退回铺满视口、接口可用时与浏览器状态同步、卸载时退出。
- **端到端**：依次载入 S1 ~ S5；合并表头后撤销；插入公式后导出含 `.katex`；下载的内容只有表格和公式；右键菜单（单元格、行号、列标、公式）；用键盘操作菜单；剪贴板（真实的 Ctrl+C / X / V）；移动行、设置对齐、切换表头；全屏（浏览器接口与铺满视口两种方式）；英文界面；只读模式。
- **库产物**：`examples/consumer` 通过包的 `exports` 引用 `dist/`，`example:typecheck` 以使用方的身份检查类型声明；`npm pack` 生成的压缩包安装到临时项目后，入口、样式、字体与类型声明可用。

## 13. 验收标准

### 13.1 载入

| 编号 | 验收标准 |
| --- | --- |
| AC-IN-01 | Given GFM Markdown 表格，When 载入，Then 表头行全部为表头单元格，对齐与分隔行一致，非表格内容被忽略 |
| AC-IN-02 | Given Markdown 单元格含 `$…$`，When 载入，Then 对应位置为公式节点，LaTeX 中的下划线、星号不被当作强调语法 |
| AC-IN-03 | Given 含 `rowspan`、`colspan`、`thead`、`scope` 的 HTML，When 载入后立即导出，Then 每个单元格的锚点、跨度、表头属性、`scope` 与输入一致（对齐读入模型用于显示，但不再导出） |
| AC-IN-04 | Given HTML 中含 KaTeX 渲染结果，When 载入，Then 还原为公式节点，LaTeX 与注解一致 |
| AC-IN-05 | Given 未指定 `format`，When 载入，Then 按 7.1.1 的规则自动识别 |
| AC-IN-06 | Given 源码含多个表格，When 载入，Then 载入第 `tableIndex` 个并返回 `multiple-tables` 警告 |
| AC-IN-07 | Given 空源码，When 载入，Then 得到 `emptyRows × emptyCols` 的空表格 |
| AC-IN-08 | Given 非空源码但不含表格，When 载入，Then 触发 `error`（`no-table`），显示空状态，不抛异常 |

### 13.2 行列操作

| 编号 | 验收标准 |
| --- | --- |
| AC-RC-01 | 上方 / 下方插入行：新行单元格全部为空且非表头，插入行数等于选区覆盖的行数，位置符合 R-2 |
| AC-RC-02 | 合并单元格跨越插入位置时，其跨度加 N |
| AC-RC-03 | 删除行：删除选区覆盖的全部行；部分重叠的合并单元格跨度缩小且内容保留；完全位于被删行的单元格一并删除 |
| AC-RC-04 | 只剩 1 行（或 1 列）时，对应的删除按钮禁用 |
| AC-RC-05 | 任一行列操作都可通过 Ctrl+Z 完整恢复，包括其它单元格的内容 |
| AC-RC-06 | 列操作满足与 AC-RC-01 ~ 05 对称的标准 |
| AC-RC-07 | 上移 / 下移：选中的一行（或多行）与相邻行交换位置，选区保持形状并跟随移动，可撤销 |
| AC-RC-08 | 移动遇到合并单元格：完整落在选中的行内时可以整体移动且合并区域保持不变；伸出到选区之外、或与要交换的相邻行相交时禁用并提示原因；已在表格边缘时静默禁用 |

### 13.3 合并与拆分

| 编号 | 验收标准 |
| --- | --- |
| AC-MG-01 | Given 选区含至少 2 个单元格且全部完整位于选区内，When 合并，Then 得到一个跨整个选区的单元格，属性与内容符合 M-2 |
| AC-MG-02 | Given 选区内有合并单元格跨越选区边界，When 合并，Then 表格不变并提示 |
| AC-MG-03 | 合并后活动单元格为新单元格，且可撤销 |
| AC-SP-01 | Given 选区含合并单元格，When 拆分，Then 全部变为 1×1，内容留在左上角，其余为空，且可撤销 |
| AC-SP-02 | Given 选区不含合并单元格，When 查看拆分按钮，Then 为禁用状态 |

### 13.4 内容编辑

| 编号 | 验收标准 |
| --- | --- |
| AC-ED-01 | Enter、F2、双击、直接键入字符均可进入编辑态；直接键入字符会替换原内容 |
| AC-ED-02 | Enter 提交并下移；Tab / Shift+Tab 提交并右移 / 左移；Ctrl+Enter 提交并停留；Esc 取消并还原；点击其它单元格提交 |
| AC-ED-03 | Shift+Enter 产生的换行在导出时为 `<br>` |
| AC-ED-04 | 文本中的 `$` 在源码形态中显示为 `\$`，提交后还原为普通 `$` |
| AC-ED-05 | 编辑态下 Ctrl+Z 只影响文本框；提交后成为一条表格级历史记录 |
| AC-ED-06 | 非编辑态按 Delete / Backspace 清空选区内容，不改变表格结构 |

### 13.5 公式

| 编号 | 验收标准 |
| --- | --- |
| AC-FM-01 | 载入的公式在表格中以 KaTeX 渲染，不出现原始 LaTeX |
| AC-FM-02 | Given 工具栏"插入公式"或 Ctrl+Shift+E，When 在弹窗输入合法 LaTeX 并确认，Then 公式插入单元格：编辑态下在光标处（选中文字时替换选中内容），非编辑态下追加到内容末尾并直接显示渲染结果 |
| AC-FM-03 | 弹窗打开时预览随输入实时更新 |
| AC-FM-04 | Given 单元格内已有公式，When 单击该公式，Then 弹窗为编辑模式并载入原 LaTeX，确认后被替换 |
| AC-FM-05 | 弹窗"删除公式"按钮、编辑态删除 `$…$` 片段均能移除公式 |
| AC-FM-06 | Given LaTeX 有问题或为空，When 查看确认按钮，Then 为禁用状态，且输入框下方显示中文错误提示 |
| AC-FM-07 | 点击符号栏把对应片段插入输入框光标处 |
| AC-FM-08 | 添加、编辑、删除公式均可撤销 |
| AC-FM-09 | 导出 HTML 中的公式为 KaTeX 渲染结果并包含 LaTeX 源，重新载入可还原 |
| AC-FM-10 | `\href`、`\url`、`\includegraphics` 不可用，显示错误而非生成链接或图片 |

### 13.6 输出

| 编号 | 验收标准 |
| --- | --- |
| AC-OUT-01 | 输出为合法 HTML，结构符合 OUT-2 ~ OUT-6 |
| AC-OUT-02 | 文本被正确转义，换行输出为 `<br>` |
| AC-OUT-03 | 同一模型多次导出，结果逐字节一致 |
| AC-OUT-04 | 输出中不含行号、列标、选中样式、单元格 `id` 等编辑器痕迹 |
| AC-OUT-05 | 输出不包含样式文件（`<link>`、`<style>`）、脚本和文档外壳，`<td>` / `<th>` 上没有 `style`、`align` 等内联样式属性；演示页“下载”到的文件内容与“HTML 源码”面板一致 |

### 13.7 组件与历史

| 编号 | 验收标准 |
| --- | --- |
| API-01 | `getHtml()` 同步返回当前 HTML；每个命令提交后触发 `change` |
| API-02 | `readonly` 时不能进入编辑态，公式只读渲染 |
| API-03 | `source` 变化时重新载入并触发 `load` |
| HS-01 | 每个命令对应一条历史记录；栈深度符合 `historyLimit` |
| HS-02 | 撤销 / 重做后选区恢复，工具栏按钮状态同步 |
| HS-03 | `load()` 后历史清空 |

### 13.8 格式、剪贴板、右键菜单与库（阶段 4）

| 编号 | 验收标准 |
| --- | --- |
| AC-P4-01 | Given 选中若干单元格，When 在“对齐”里选左对齐 / 居中 / 右对齐，Then 这些单元格在编辑器里按所选方式对齐；“清除对齐”后恢复默认；对齐不写入输出的 HTML；对齐没有变化时不产生撤销记录 |
| AC-P4-02 | Given 选中若干单元格，When 点击“表头”开关，Then 单元格在 `<th>` 与 `<td>` 之间切换，取消表头时 `scope` 一并去掉；选区内全部是表头时开关显示为按下状态 |
| AC-P4-03 | 行 / 列的移动满足 AC-RC-07、AC-RC-08（列的版本把“行”换成“列”） |
| AC-P4-04 | Given 选中一片单元格，When 按 Ctrl+C，Then 剪贴板的纯文本是制表符分隔的内容（公式为 `$latex$`、块级为 `$$latex$$`），可粘贴进 Excel；同时写入内部格式；只读模式下也能复制 |
| AC-P4-05 | Given 剪贴板里有本编辑器复制的内容 / 含 `<table>` 的 HTML / 制表符分隔的文本，When 在非编辑态按 Ctrl+V，Then 内容以活动单元格为左上角写入，公式保持为公式（文本按 `$…$` 识别），超出表格的部分丢弃，目标单元格的对齐与表头属性不变，一次粘贴可整体撤销 |
| AC-P4-06 | Given 选中一片非空单元格，When 按 Ctrl+X，Then 剪贴板内容与复制时相同，选区内容被清空 |
| AC-P4-07 | Given 非只读，When 在单元格 / 行号 / 列标 / 公式上点击右键，Then 弹出 7.13 所列的菜单，菜单完整显示在视口内；执行菜单项得到与工具栏相同的结果；Esc、点击菜单外部、页面滚动都会关闭菜单并把焦点交还表格；菜单键 / Shift+F10 可打开菜单，方向键与回车可以操作 |
| AC-P4-08 | Given 公式弹窗，When 勾选“独占一行”并确认，Then 公式独占一行居中显示，预览同步切换，输出 HTML 含 `katex-display`；编辑已有的块级公式时复选框为选中状态 |
| AC-P4-09 | Given `locale="en-US"` 或调用 `setLocale('en-US')`，Then 工具栏、菜单、状态栏、提示文字全部为英文；默认为中文 |
| AC-P4-10 | Given `toolbar` 传入分组配置，Then 为 `false` 的分组不显示且不留分隔线；选区变化时触发 `selection-change`，参数为 `{ range, activeCell }`，只改内容时不触发 |
| AC-P4-11 | `npm run build` 产出 `dist/index.js`（ES Module，只依赖 `vue`）、合并后的 `dist/index.d.ts`、`dist/style.css` 与 `dist/fonts/`；使用方只安装本包与 `vue`，引入 `vue-table-editor` 和 `vue-table-editor/style.css` 即可使用，类型提示完整 |
| AC-P4-12 | 单元 / 组件 / 端到端测试全部通过；`vue-tsc`、ESLint、Prettier 检查无错误 |
| AC-P4-13 | Given 没有 `window` / `document` 的环境（服务端渲染），When 渲染 `TableEditor`，Then 输出工具栏与默认的空表格，过程中不产生错误和警告（见 10.7） |

### 13.9 全屏

| 编号 | 验收标准 |
| --- | --- |
| AC-FS-01 | Given 工具栏可见，Then 最右侧有全屏按钮；When 点击，Then 编辑器占满屏幕，表格区撑满剩余高度，按钮变为“退出全屏（Esc）”，触发 `fullscreen-change`（`fullscreen: true`）；When 再点一次，Then 恢复原状并触发 `fullscreen-change`（`fullscreen: false`） |
| AC-FS-02 | Given 浏览器提供全屏接口且允许使用，When 进入全屏，Then `document.fullscreenElement` 是编辑器的根元素；When 用户按 Esc 让浏览器退出全屏，Then 编辑器的全屏状态同步结束 |
| AC-FS-03 | Given 浏览器没有全屏接口或拒绝了请求，When 进入全屏，Then 编辑器铺满浏览器视口（位置与大小等于视口），按 Esc 退出 |
| AC-FS-04 | Given 全屏且单元格正在编辑，When 按 Esc，Then 只取消编辑，仍在全屏；When 焦点在表格上再按 Esc，Then 退出全屏 |
| AC-FS-05 | Given `toolbar: { fullscreen: false }`，Then 没有全屏按钮；全屏不产生历史记录，HTML 输出不变 |

## 14. 实施阶段

按需求方确定的顺序分 4 个阶段实施，每个阶段完成后由需求方确认效果，再进入下一阶段。

| 阶段 | 内容 | 对应验收标准 | 状态 |
| --- | --- | --- | --- |
| 1 行列增删与单元格编辑 | 工程骨架、`TableModel`、Markdown / HTML 载入、HTML 输出、表格渲染、选择模型、行列增删、内容编辑、撤销重做、工具栏、键盘导航、演示页与虚假数据 | AC-IN、AC-RC、AC-ED、AC-OUT、HS、API | 已完成，已确认 |
| 2 数学公式 | KaTeX 渲染、公式弹窗（增删改、实时预览、错误提示）、符号栏、Markdown 公式识别、输出 KaTeX 结果 | AC-FM | 已完成，已确认 |
| 3 合并与拆分 | 合并、拆分，以及与之相关的选区规则和行列操作规则 | AC-MG、AC-SP | 已完成；需求方查看后回复“继续”，进入阶段 4 |
| 4 其余目标 | 库模式打包与 `.d.ts`、右键菜单、剪贴板、对齐与表头、移动行列、块级公式开关、国际化、`toolbar` 分组与 `selection-change`、组件测试与端到端测试 | AC-RC-07 ~ 08、AC-P4 | 已完成，已确认（需求方查看后回复“继续”；逐项见下表） |
| 追加：全屏显示 | 需求方在确认阶段 4 后提出：工具栏按钮、浏览器接口与铺满视口两种方式、Esc 退出、事件与暴露方法 | AC-FS | 已完成，待确认 |

阶段 4 逐项状态：

| 项 | 内容 | 状态 |
| --- | --- | --- |
| 4.1 | 国际化：`zh-CN` / `en-US`，`locale` 属性与 `setLocale()` | 已完成 |
| 4.2 | 对齐（左 / 居中 / 右 / 清除，只影响编辑器里的显示）、表头开关 | 已完成 |
| 4.3 | 移动行 / 列（含合并单元格的判断规则） | 已完成 |
| 4.4 | 剪贴板：复制、剪切、粘贴；内部格式、HTML、文本三种来源；右键菜单里的复制 / 剪切 / 粘贴 | 已完成 |
| 4.5 | 块级公式开关（弹窗里的“独占一行”） | 已完成 |
| 4.6 | 右键菜单（单元格、公式、行号、列标），支持键盘操作 | 已完成 |
| 4.7 | `toolbar` 分组显隐、`selection-change` 事件 | 已完成 |
| 4.8 | 库模式打包：`index.js` + `index.d.ts` + `style.css` + 字体；`package.json` 的 `exports` / `peerDependencies`；使用方示例应用 | 已完成 |
| 4.9 | 测试：状态层单元测试、组件测试（`@vue/test-utils`）、端到端测试（Playwright） | 已完成 |

阶段 4 未做的 P1 项（可在后续迭代中安排）：

| 项 | 说明 |
| --- | --- |
| 按方向拆分（只拆行 / 只拆列 / 指定行列数） | 见 S-5 |
| 列宽拖拽调整 | 目前列宽由内容决定 |
| 编辑态的公式高亮、实时预览条 | 见 E-11、E-12 |
| 编辑态双击 `$…$` 进入弹窗 | 目前用快捷键或点击公式 |
| 快捷键配置（`shortcuts` 属性） | 快捷键固定 |
| 自定义插槽（`toolbar-prepend` / `toolbar-append` / `cell` / `empty`） | 见 8.4 |
| 保留 `<caption>`、`<tfoot>`；MathJax 源码式公式回读；公式输出为 MathJax | 见 §3 |
| 分类的完整符号面板 | 见 SY-3 |
| SSR 阶段输出静态 HTML | 见 10.7 |
| KaTeX 按需加载 | 目前随组件一起加载 |

## 15. 风险与应对

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| Markdown 中 LaTeX 的 `_`、`*`、竖线被误解析 | 公式损坏 | 由 `@vscode/markdown-it-katex` 识别公式；规则写入附录 A；用样例 S3 做回归 |
| 选区与合并单元格的交互复杂（键盘越过合并区域、合并前置判断） | 交互缺陷 | 选区逻辑全部放在 core 纯函数中并做单测，Vue 层只做渲染 |
| KaTeX 样式与字体在宿主项目中加载不到 | 公式显示错乱 | 库构建时把 KaTeX 的 CSS 并入 `style.css` 产物，字体作为独立文件放在 `dist/fonts/`（相对路径引用），使用方连同目录一起发布即可；README 写明引入方式；使用方示例应用里已验证字体按需加载 |
| 编辑态用 textarea，公式以源码显示，观感不如所见即所得 | 体验 | P1 增加高亮与实时预览条；仍不满足时再评估 contenteditable 方案 |
| `<dialog>` 在旧版 Safari 不可用 | 无法打开公式弹窗 | 明确支持范围（Safari ≥ 15.4），确有需要再做降级 |
| `@vscode/markdown-it-katex` 与 markdown-it 版本不兼容 | 载入失败 | 阶段 2 已验证兼容；备选为自研的保护预处理 |
| KaTeX 被插件重复打包，或与根依赖的版本不一致 | 包体积翻倍、渲染结果不一致 | 根依赖与插件使用同一个 KaTeX 版本（已锁定 0.16.47）。阶段 4 发现插件以 CommonJS 方式引入 `katex.js`、源码引入 `katex.mjs`，仍会打进两份；已用别名统一到 `katex.mjs`（`vite.shared.ts`），构建后约 456 KB |
| 库模式下 Vite 8 把资源内联成 base64 | `style.css` 因字体膨胀到约 1.5 MB | 构建时剥离 KaTeX 样式的引入，由脚本把样式与字体并入产物（见 10.2） |
| 网页读取系统剪贴板需要用户授权 | 右键菜单里的“粘贴”可能没有反应 | 优先使用页面内记录的复制内容；读取接口加超时，未授权时提示改用 Ctrl+V（见 CL-5） |
| 输出不带样式文件，直接打开时公式显示错乱 | 使用方以为导出结果有问题 | README 与 PRD 写明显示页面需要引入 `katex.min.css`；演示页的“渲染预览”带样式，可供对照 |
| 编辑器里设置了对齐，输出里却没有 | 使用方以为对齐丢失 | README 与 PRD 写明对齐只影响编辑器里的显示；不需要时用 `toolbar: { align: false }` 隐藏“对齐”分组 |
| 需求蔓延到富文本或协同编辑 | 现有架构不适用 | 已列为非目标；若升级则切换到 Tiptap / ProseMirror 方案 |
| 浏览器的全屏接口要求用户手势，且可能被嵌入页面的策略禁用 | 点了全屏没有反应 | 只在点击事件里调用；接口不存在或被拒绝时退回用样式铺满视口（FS-2） |

## 16. 待确认事项

以下各项文档中已采用默认处理，不阻塞开发，可随时调整。

| # | 问题 | 文档采用的默认 |
| --- | --- | --- |
| Q1 | Enter 键的行为 | Enter 提交并下移，Shift+Enter 换行（电子表格习惯） |
| Q2 | 删除行 / 列遇到合并单元格 | 合并区域收缩，内容保留（Excel、Google Sheets 的行为） |
| Q3 | 插入行 / 列遇到跨界的合并单元格 | 合并区域随之扩展 |
| Q4 | 合并时的内容拼接方式 | 按行优先顺序以换行拼接，跳过空单元格 |
| Q5 | 源码含多个表格 | 只载入第 `tableIndex` 个，默认第 1 个 |
| Q6 | 表格级快捷键 | 合并 Ctrl+M、拆分 Ctrl+Shift+M、公式 Ctrl+Shift+E；macOS 也用 Ctrl |
| Q7 | 块级公式（`$$…$$`） | 已完整支持：载入、显示、编辑、导出，以及弹窗里的“独占一行”开关 |
| Q8 | 输出是否保留输入中的样式（class、width、border 等） | 不保留，输出干净的结构化 HTML |
| Q9 | 与 Excel 复制粘贴互通 | 已实现：复制出的纯文本是制表符分隔的；从 Excel 粘贴时读取剪贴板里的 HTML 表格，其次纯文本。粘贴只替换内容，不带格式 |
| Q10 | 英文界面 | 已实现（`locale` 属性、`setLocale`）。语言是页面级设置，见 10.4 |
| Q11 | 组件包名 | 工作名 `vue-table-editor`，发布前需查重；`package.json` 暂为 `private: true` |
| Q12 | 粘贴是否改变目标单元格的对齐、表头 | 不改变，只替换内容（CL-2）。如需连同格式一起粘贴，可扩展内部格式 |
| Q13 | 界面语言的作用范围 | 页面级：同一页面上的编辑器共用一种语言。如需每个编辑器各自一种语言，需要把文案改为经组件上下文获取 |
| Q14 | 输出是否附带样式文件、内联样式 | 都不附带。需求方要求输出只有表格和公式：采用 `<table>` 标签，公式是 KaTeX 标记，由页面的 `katex.min.css` 显示（2026-12-24）；对齐只影响编辑器里的显示 |
| Q15 | “全屏”指哪一种 | 优先用浏览器的全屏接口（连浏览器界面一起隐藏）；不可用时铺满浏览器视口。如需固定为其中一种，可以增加属性区分（2026-12-24） |

## 附录 A：公式识别规则

适用于编辑态源码形态的切分；Markdown 载入时的规则与此保持一致，并用同一组用例做回归。

| 编号 | 规则 | 示例 |
| --- | --- | --- |
| A-1 | `\$` 表示普通字符 `$` | `\$5` → 文本 `$5` |
| A-2 | 行内公式以 `$` 开头、`$` 结尾 | `$E=mc^2$` → 公式 `E=mc^2` |
| A-3 | 开头的 `$` 后不能紧跟空白字符 | `$ x$` 不识别为公式 |
| A-4 | 结尾的 `$` 前不能是空白字符，且后面不能紧跟数字 | `$x $5` 不识别为公式 |
| A-5 | 未配对的 `$` 按普通文本处理 | `价格 $5` → 文本 |
| A-6 | 公式与文本之间不自动增减空格，按原样保留 | `面积$S$` → 文本 `面积` + 公式 `S` |
| A-7 | 规则只识别 `$` 定界，不解析其它 Markdown 语法 | `a_1 * b` 原样保留 |
| A-8 | `$$…$$` 为块级公式，定界符内侧的空白忽略 | `$$ x = 1 $$` → `display: true` 的 `x = 1` |
| A-9 | 通过弹窗插入公式时，若与文字或数字（含中文）相邻，自动补一个空格；与标点相邻时不补 | 在“面积”后插入 `S` → `面积 $S$`；在“（”后插入 → `（$S$` |
| A-10 | 删除公式时，旁边多出来的空格一并去掉 | `a $x$ b` 删除后为 `a b`；`a $x$` 删除后为 `a` |

从模型生成源码形态时执行逆过程：文本节点中的 `$` 写成 `\$`，公式节点写成 `$latex$`。

说明：

- Markdown 载入时由 `@vscode/markdown-it-katex` 识别公式，规则与上表基本一致。
- HTML 载入不识别 `$…$`，只识别 KaTeX 标记与 `data-latex` 占位元素（附录 B-6）；HTML 源码里的 `$` 一律按普通文字处理。
- 已知限制：按 A-4，行内公式的闭定界符后不能紧跟数字，`$x$2` 不被识别。通过弹窗插入时会自动补空格避免这种情况；手工输入源码时需要自己加空格。

## 附录 B：HTML 载入容错规则

| 编号 | 场景 | 处理 | 警告 |
| --- | --- | --- | --- |
| B-1 | `rowspan` / `colspan` 不是正整数 | 按 1 处理；超过 1000 截断为 1000（与浏览器一致） | `structure-clamped` |
| B-2 | 单元格的起点被上方跨行单元格占住 | 属于表格的正常排布：向右移到第一个空位 | 无 |
| B-3 | 单元格的合并范围与已有单元格冲突 | 整体向右移动，直到整个区域能放下；列数以最宽的行为准，不截断 `colspan` | `structure-clamped` |
| B-4 | 某行列数少于其它行 | 行尾补空单元格 | 无 |
| B-5 | 末尾行的 `rowspan` 超出行数 | 自动补足行数（与浏览器行为一致） | 无 |
| B-6 | 单元格内含 KaTeX 标记（`.katex`、`.katex-error`）或带 `data-latex` 的占位元素 | 还原为公式节点，不计入文本；位于 `.katex-display` 内的为块级公式 | 无 |
| B-7 | 单元格内含格式标签（`b`、`i`、`a`、`code` 等） | 只保留文本 | `formatting-dropped` |
| B-8 | 单元格内含块级子元素或 `<br>` | 子元素之间、`<br>` 处转为换行 | 无 |
| B-9 | 单元格内连续空白 | 折叠为单个空格，首尾空白去掉 | 无 |
| B-10 | 单元格内含嵌套表格 | 转为纯文本（内层单元格以制表符分隔，行以换行分隔） | `nested-table-flattened` |
| B-11 | 单元格内含 `<script>`、`<style>`、`<template>`、`<noscript>`、`<iframe>` | 整体忽略 | 无 |
| B-12 | 存在 `<caption>`、`<colgroup>`、`width`、`border`、`bgcolor` 等 | 忽略 | `<caption>` 触发 `caption-dropped` |
| B-13 | 文档中有多个顶层表格 | 取第 `tableIndex` 个 | `multiple-tables` |
| B-14 | 公式里的 LaTeX 语法有误（如 `katex-error`），或含不可用的命令 | 保留为公式节点并保留原始 LaTeX；编辑器中以红色源码提示，可点击修正；导出时由 KaTeX 渲染成红色文字 | `formula-error` |
| B-15 | 公式元素里读不出 LaTeX（如没有注解的空 `.katex`） | 忽略该元素 | `formula-error` |

## 附录 C：输出 HTML 示例

输入（Markdown）：

```markdown
| 项目 | 公式 | 备注 |
| :--- | :---: | ---: |
| 质能方程 | $E = mc^2$ | 1905 |
```

输出（KaTeX 渲染部分省略；对齐不写入输出）：

```html
<table class="te-table">
  <thead>
    <tr>
      <th>项目</th>
      <th>公式</th>
      <th>备注</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>质能方程</td>
      <td><span class="katex">…</span></td>
      <td>1905</td>
    </tr>
  </tbody>
</table>
```

合并单元格的输出形式：

```html
<table class="te-table">
  <thead>
    <tr>
      <th scope="col" rowspan="2">地区</th>
      <th scope="col" colspan="2">销售额（万元）</th>
    </tr>
    <tr>
      <th scope="col">Q3</th>
      <th scope="col">Q4</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <th scope="row">华东</th>
      <td>1,280</td>
      <td>1,455</td>
    </tr>
  </tbody>
</table>
```

## 附录 D：界面文案（zh-CN）

| key | 文案 |
| --- | --- |
| `toolbar.undo` / `toolbar.redo` | 撤销 / 重做 |
| `toolbar.row` / `toolbar.col` | 行 / 列 |
| `toolbar.insertRowAbove` / `insertRowBelow` | 上方插入行 / 下方插入行 |
| `toolbar.deleteRow` / `deleteCol` | 删除行 / 删除列 |
| `toolbar.insertColLeft` / `insertColRight` | 左侧插入列 / 右侧插入列 |
| `toolbar.moveRowUp` / `moveRowDown` / `moveColLeft` / `moveColRight` | 上移 / 下移 / 左移 / 右移 |
| `toolbar.align` / `alignLeft` / `alignCenter` / `alignRight` / `alignNone` | 对齐 / 左对齐 / 居中 / 右对齐 / 清除对齐 |
| `toolbar.header` / `unheader` / `headerToggle` / `headerTitle` | 设为表头 / 取消表头 / 表头（工具栏开关）/ 切换选区内的单元格是否为表头（悬停提示） |
| `menu.label` / `menu.cut` / `menu.copy` / `menu.paste` | 表格操作菜单 / 剪切 / 复制 / 粘贴 |
| `toolbar.merge` / `toolbar.split` | 合并单元格 / 拆分单元格（悬停提示带快捷键“Ctrl + M”“Ctrl + Shift + M”） |
| `toolbar.insertFormula` / `editFormula` | 插入公式 / 编辑公式（悬停提示带快捷键“Ctrl + Shift + E”） |
| `toolbar.clear` | 清空内容 |
| `toolbar.fullscreen` / `exitFullscreen` | 全屏 / 退出全屏（Esc） |
| `merge.blocked` | 无法合并：选区未完整包含合并单元格 |
| `merge.needSelection` / `split.none` | 请先选中要合并的单元格（至少两个） / 选区内没有合并单元格 |
| `formula.insertTitle` / `editTitle` | 插入公式 / 编辑公式 |
| `formula.latexLabel` / `previewLabel` | LaTeX 源码 / 预览 |
| `formula.emptyPreview` | 在左侧输入 LaTeX，这里会实时显示效果 |
| `formula.errorPreview` | 公式有误，修正后这里会显示效果 |
| `formula.delete` / `cancel` / `confirm` | 删除公式 / 取消 / 确认 |
| `formula.display` / `displayHint` | 独占一行 / 块级公式：独占一行并居中（悬停提示） |
| `error.empty` / `error.tooLong` / `error.untrusted` | 公式不能为空 / 公式过长，最多 2000 个字符 / 出于安全考虑，\href 不可用 |
| `latex.undefinedCommand` / `unexpectedEnd` / `missingSuperscript` | 未知的命令 \foo / 公式不完整，可能缺少右括号或右花括号 / 上标符号 ^ 后面缺少内容，例如 x^2 |
| `empty.noTable` | 未找到表格 |
| `empty.invalidSource` | 源码无法解析 |
| `toast.moveRowsBlocked` / `moveColsBlocked` | 选区或相邻行内有跨行合并的单元格，无法移动行 / 选区或相邻列内有跨列合并的单元格，无法移动列 |
| `toast.clipboardDenied` | 浏览器没有授予剪贴板权限，请改用快捷键（Ctrl + C / X / V） |

全部 key（含 `en-US` 文案）以 `src/core/i18n/index.ts` 为准；`enUS` 必须包含 `zhCN` 的全部 key，由类型检查保证。
