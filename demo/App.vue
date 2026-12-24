<script setup lang="ts">
import { computed, ref } from 'vue'
import { Copy, Download, RefreshCw } from '@lucide/vue'
import katexCss from 'katex/dist/katex.min.css?inline'
import TableEditor from '@lib/components/TableEditor.vue'
import { detectFormat } from '@lib/core/import'
import type { ImportWarning, SourceFormat } from '@lib/core/import'
import { listCells } from '@lib/core/model/table'
import { colLabel } from '@lib/core/selection'
import type {
  ChangeCause,
  ChangePayload,
  ErrorPayload,
  LoadPayload,
  SelectionChangePayload,
} from '@lib/composables/useTableEditor'
import type { Locale, ToolbarConfig } from '@lib/types/public'
import { samples, type Sample } from './mock/samples'

type OutputTab = 'source' | 'preview' | 'log'
type ToolbarMode = 'all' | 'basic' | 'hidden'

/** 工具栏的三种形态：全部显示、只留常用分组、隐藏 */
const TOOLBAR_PRESETS: Record<Exclude<ToolbarMode, 'hidden'>, ToolbarConfig> = {
  all: {},
  basic: { merge: false, align: false, clear: false },
}

interface LogEntry {
  id: number
  time: string
  type: ChangeCause['type']
}

const tabs: Array<{ id: OutputTab; label: string }> = [
  { id: 'source', label: 'HTML 源码' },
  { id: 'preview', label: '渲染预览' },
  { id: 'log', label: '变更记录' },
]

// 首次载入通过 source 属性触发；之后的重新导入调用组件暴露的 load()
const initialSample = samples[0]
const initialSource = initialSample.source
const initialFormat = initialSample.format

const editor = ref<InstanceType<typeof TableEditor>>()
const draft = ref(initialSource)
const format = ref<SourceFormat>(initialSample.format)
const tableIndex = ref(1)
const readonly = ref(false)
const locale = ref<Locale>('zh-CN')
const toolbarMode = ref<ToolbarMode>('all')
const html = ref('')
const formulaCount = ref(0)
const issueCount = ref(0)
const warnings = ref<ImportWarning[]>([])
const error = ref<ErrorPayload | null>(null)
const outputTab = ref<OutputTab>('source')
const logs = ref<LogEntry[]>([])
const copied = ref(false)
const lastSelection = ref('—')
let logSeq = 0

const activeSample = computed(() => samples.find((sample) => sample.source === draft.value) ?? null)

const toolbarProp = computed<boolean | ToolbarConfig>(() =>
  toolbarMode.value === 'hidden' ? false : TOOLBAR_PRESETS[toolbarMode.value],
)

const detectedFormat = computed(() =>
  format.value === 'auto' ? detectFormat(draft.value) : format.value,
)

const formatLabel = computed(() => (detectedFormat.value === 'html' ? 'HTML' : 'Markdown'))

/** 渲染预览用的文档：输出只有表格和公式，表格样式和 KaTeX 样式只在预览里加上 */
const previewDoc = computed(() => wrapForPreview(html.value))

const PREVIEW_STYLE = `body { margin: 24px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif; font-size: 14px; color: #1f2329; }
table { border-collapse: collapse; }
th, td { border: 1px solid #d9dee5; padding: 6px 10px; }
th { background: #f5f7fa; }`

/** 导出的公式要么是 KaTeX 的标记，要么是带 data-latex 的占位元素 */
function hasFormula(tableHtml: string): boolean {
  return /class="katex|data-latex=/.test(tableHtml)
}

/** 把输出的表格片段放进一个带样式的文档，只用于“渲染预览”：预览把 KaTeX 样式内联进来，离线也能看到效果 */
function wrapForPreview(tableHtml: string): string {
  const katexTag = hasFormula(tableHtml) ? `<style>${katexCss}</style>` : ''
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>表格</title>',
    katexTag,
    `<style>${PREVIEW_STYLE}</style>`,
    '</head>',
    '<body>',
    tableHtml,
    '</body>',
    '</html>',
  ]
    .filter(Boolean)
    .join('\n')
}

// 界面上的“第几个表格”从 1 开始，组件的 tableIndex 从 0 开始
function loadCurrent(): void {
  editor.value?.load(draft.value, format.value, Math.max(1, tableIndex.value || 1) - 1)
}

function pick(sample: Sample): void {
  draft.value = sample.source
  format.value = sample.format
  tableIndex.value = 1
  loadCurrent()
}

function onPick(event: Event): void {
  const sample = samples.find((item) => item.id === (event.target as HTMLSelectElement).value)
  if (sample) pick(sample)
}

function refreshOutput(): void {
  html.value = editor.value?.getHtml() ?? ''
  const table = editor.value?.getTable()
  formulaCount.value = table
    ? listCells(table).reduce(
        (sum, loc) => sum + loc.cell.content.filter((node) => node.type === 'formula').length,
        0,
      )
    : 0
  issueCount.value = editor.value?.validate().length ?? 0
}

function onLoad(payload: LoadPayload): void {
  warnings.value = payload.warnings
  error.value = null
  refreshOutput()
}

function onChange(payload: ChangePayload): void {
  logs.value = [
    { id: (logSeq += 1), time: new Date().toLocaleTimeString(), type: payload.command.type },
    ...logs.value,
  ].slice(0, 20)
  refreshOutput()
}

function onError(payload: ErrorPayload): void {
  warnings.value = []
  error.value = payload
  refreshOutput()
}

/** selection-change 事件：记下最近的选区范围和活动单元格 */
function onSelectionChange(payload: SelectionChangePayload): void {
  const { range, activeCell } = payload
  const label = `${colLabel(range.startCol)}${range.startRow + 1}:${colLabel(range.endCol)}${range.endRow + 1}`
  lastSelection.value = `${label}，活动单元格 (${activeCell.row}, ${activeCell.col})`
}

async function copyHtml(): Promise<void> {
  try {
    await navigator.clipboard.writeText(html.value)
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 1500)
  } catch {
    error.value = { code: 'invalid-source', message: '复制失败：浏览器未授予剪贴板权限' }
  }
}

/** 下载的内容与输出、复制的一致：只有表格和公式，不带样式文件 */
function download(): void {
  const blob = new Blob([html.value], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'table.html'
  link.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <div class="demo">
    <header class="demo__header">
      <h1 class="demo__title">Vue 表格编辑器 · 演示</h1>
      <label class="demo__field">
        <span>示例</span>
        <select :value="activeSample?.id ?? ''" @change="onPick">
          <option v-for="sample in samples" :key="sample.id" :value="sample.id">
            {{ sample.name }}
          </option>
          <option v-if="!activeSample" value="">自定义源码</option>
        </select>
      </label>
      <label class="demo__field">
        <span>格式</span>
        <select v-model="format">
          <option value="auto">自动识别</option>
          <option value="markdown">Markdown</option>
          <option value="html">HTML</option>
        </select>
      </label>
      <label class="demo__field">
        <span>第几个表格</span>
        <input v-model.number="tableIndex" class="demo__number" type="number" min="1" step="1" />
      </label>
      <label class="demo__field demo__check">
        <input v-model="readonly" type="checkbox" />
        <span>只读</span>
      </label>
      <label class="demo__field">
        <span>语言</span>
        <select v-model="locale">
          <option value="zh-CN">中文</option>
          <option value="en-US">English</option>
        </select>
      </label>
      <label class="demo__field">
        <span>工具栏</span>
        <select v-model="toolbarMode">
          <option value="all">全部</option>
          <option value="basic">精简</option>
          <option value="hidden">隐藏</option>
        </select>
      </label>
      <button type="button" class="demo__btn demo__btn--primary" @click="loadCurrent">
        <RefreshCw />
        重新导入
      </button>
    </header>

    <main class="demo__main">
      <section class="demo__pane">
        <h2 class="demo__pane-title">
          源码
          <small>{{ formatLabel }}</small>
        </h2>
        <textarea v-model="draft" class="demo__source" spellcheck="false" />
        <p v-if="activeSample" class="demo__desc">{{ activeSample.description }}</p>
        <ul v-if="warnings.length" class="demo__warnings">
          <li v-for="warning in warnings" :key="warning.code">{{ warning.message }}</li>
        </ul>
      </section>

      <section class="demo__pane demo__pane--editor">
        <h2 class="demo__pane-title">
          表格编辑器
          <small v-if="formulaCount">
            {{ formulaCount }} 个公式<template v-if="issueCount"
              >，{{ issueCount }} 个有误</template
            >
          </small>
        </h2>
        <p v-if="error" class="demo__error">{{ error.message }}</p>
        <TableEditor
          ref="editor"
          :source="initialSource"
          :format="initialFormat"
          :readonly="readonly"
          :toolbar="toolbarProp"
          :locale="locale"
          table-class="te-table"
          @load="onLoad"
          @change="onChange"
          @error="onError"
          @selection-change="onSelectionChange"
        />
        <p class="demo__desc">selection-change：{{ lastSelection }}</p>
      </section>

      <section class="demo__pane">
        <div class="demo__pane-head">
          <div class="demo__tabs" role="tablist">
            <button
              v-for="tab in tabs"
              :key="tab.id"
              type="button"
              class="demo__tab"
              role="tab"
              :aria-selected="outputTab === tab.id"
              @click="outputTab = tab.id"
            >
              {{ tab.label }}
            </button>
          </div>
          <button type="button" class="demo__btn" @click="copyHtml">
            <Copy />
            {{ copied ? '已复制' : '复制' }}
          </button>
          <button type="button" class="demo__btn" @click="download">
            <Download />
            下载
          </button>
        </div>
        <pre v-show="outputTab === 'source'" class="demo__code">{{ html }}</pre>
        <!-- 输出的文本都已转义，且不允许执行脚本；allow-same-origin 只是让预览能加载公式的字体 -->
        <iframe
          v-show="outputTab === 'preview'"
          class="demo__preview"
          sandbox="allow-same-origin"
          :srcdoc="previewDoc"
          title="HTML 渲染预览"
        />
        <ul v-show="outputTab === 'log'" class="demo__log">
          <li v-if="!logs.length" class="demo__log-empty">载入后还没有编辑操作</li>
          <li v-for="entry in logs" :key="entry.id">
            <code>{{ entry.type }}</code>
            <span>{{ entry.time }}</span>
          </li>
        </ul>
      </section>
    </main>
  </div>
</template>

<style scoped>
.demo {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  color: #1f2329;
  font-family:
    -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 14px;
}

.demo__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 20px;
  padding: 12px 16px;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 1px 3px rgb(0 0 0 / 6%);
}

.demo__title {
  margin: 0 12px 0 0;
  font-size: 17px;
}

.demo__field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: #646a73;
}

.demo__field select,
.demo__number {
  height: 30px;
  padding: 0 8px;
  border: 1px solid #d9dee5;
  border-radius: 6px;
  background: #fff;
  color: inherit;
  font-size: 13px;
}

.demo__number {
  width: 64px;
}

.demo__check {
  gap: 4px;
  cursor: pointer;
}

.demo__check input {
  margin: 0;
  accent-color: #2f6fed;
  cursor: pointer;
}

.demo__btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid #d9dee5;
  border-radius: 6px;
  background: #fff;
  color: #1f2329;
  font-size: 13px;
  cursor: pointer;
}

.demo__btn svg {
  width: 14px;
  height: 14px;
}

.demo__btn:hover {
  background: #f5f7fa;
}

.demo__btn--primary {
  border-color: #2f6fed;
  background: #2f6fed;
  color: #fff;
}

.demo__btn--primary:hover {
  background: #2a62d6;
}

.demo__main {
  display: grid;
  grid-template-columns: minmax(240px, 300px) minmax(360px, 1fr) minmax(300px, 420px);
  gap: 12px;
  align-items: start;
}

@media (max-width: 1100px) {
  .demo__main {
    grid-template-columns: 1fr;
  }
}

.demo__pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 12px;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 1px 3px rgb(0 0 0 / 6%);
}

.demo__pane-title {
  margin: 0 0 8px;
  font-size: 14px;
}

.demo__pane-title small {
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 999px;
  background: #eef3ff;
  color: #2f6fed;
  font-size: 11px;
  font-weight: 500;
  vertical-align: 2px;
}

.demo__source {
  height: 420px;
  padding: 8px 10px;
  border: 1px solid #d9dee5;
  border-radius: 6px;
  background: #fafbfc;
  color: #1f2329;
  font-family: ui-monospace, SFMono-Regular, Consolas, 'Courier New', monospace;
  font-size: 12px;
  line-height: 1.6;
  resize: vertical;
}

.demo__desc {
  margin: 8px 0 0;
  font-size: 12px;
  color: #8a919f;
}

.demo__warnings {
  margin: 8px 0 0;
  padding: 8px 8px 8px 24px;
  border-radius: 6px;
  background: #fff7e6;
  color: #ad6800;
  font-size: 12px;
  line-height: 1.7;
}

.demo__error {
  margin: 0 0 8px;
  padding: 8px 10px;
  border-radius: 6px;
  background: #fff1f0;
  color: #cf1322;
  font-size: 12px;
}

.demo__pane-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.demo__tabs {
  display: inline-flex;
  margin-right: auto;
  padding: 2px;
  border-radius: 6px;
  background: #f5f7fa;
}

.demo__tab {
  padding: 4px 10px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: #646a73;
  font-size: 13px;
  cursor: pointer;
}

.demo__tab.is-active,
.demo__tab[aria-selected='true'] {
  background: #fff;
  color: #2f6fed;
}

.demo__code,
.demo__preview {
  height: 480px;
  margin: 0;
  border: 1px solid #d9dee5;
  border-radius: 6px;
}

.demo__code {
  padding: 8px 10px;
  overflow: auto;
  background: #fafbfc;
  font-family: ui-monospace, SFMono-Regular, Consolas, 'Courier New', monospace;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre;
}

.demo__preview {
  width: 100%;
  background: #fff;
}

.demo__log {
  height: 480px;
  margin: 0;
  padding: 8px 8px 8px 28px;
  border: 1px solid #d9dee5;
  border-radius: 6px;
  overflow: auto;
  font-family: ui-monospace, SFMono-Regular, Consolas, 'Courier New', monospace;
  font-size: 12px;
  line-height: 1.9;
}

.demo__log code {
  margin-right: 12px;
  color: #2f6fed;
}

.demo__log span {
  color: #8a919f;
}

.demo__log-empty {
  color: #8a919f;
  list-style: none;
  margin-left: -16px;
}
</style>
