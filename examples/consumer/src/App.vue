<script setup lang="ts">
import { ref, useTemplateRef } from 'vue'
import {
  TableEditor,
  setLocale,
  type ChangePayload,
  type Locale,
  type SelectionChangePayload,
  type TableEditorExpose,
} from 'vue-table-editor'

// Markdown 表格，单元格里的 $…$ 是公式
const source = [
  '| 名称 | 公式 | 说明 |',
  '| :--- | :---: | ---: |',
  '| 质能方程 | $E = mc^2$ | 1905 |',
  '| 勾股定理 | $$a^2 + b^2 = c^2$$ | 几何 |',
].join('\n')

const editor = useTemplateRef<TableEditorExpose>('editor')
const html = ref('')
const lastCommand = ref('—')
const selection = ref('—')
const issueCount = ref(0)
const locale = ref<Locale>('zh-CN')

function refresh(): void {
  html.value = editor.value?.getHtml() ?? ''
  issueCount.value = editor.value?.validate().length ?? 0
}

function onChange(payload: ChangePayload): void {
  lastCommand.value = payload.command.type
  html.value = payload.html
}

function onSelectionChange(payload: SelectionChangePayload): void {
  const { range } = payload
  selection.value = `(${range.startRow}, ${range.startCol}) → (${range.endRow}, ${range.endCol})`
}

// 语言也可以不经属性、直接全局切换
function switchLocale(): void {
  locale.value = locale.value === 'zh-CN' ? 'en-US' : 'zh-CN'
  setLocale(locale.value)
}
</script>

<template>
  <main class="page">
    <h1>vue-table-editor 使用示例</h1>
    <p class="page__desc">
      这个页面通过包的入口引用构建后的产物（dist/），用来验证组件库在实际项目里能正常安装和使用。
    </p>

    <div class="page__bar">
      <button type="button" @click="editor?.undo()">撤销</button>
      <button type="button" @click="editor?.redo()">重做</button>
      <button type="button" @click="refresh()">读取当前 HTML</button>
      <button type="button" @click="switchLocale()">切换语言</button>
      <span>最近操作：{{ lastCommand }}</span>
      <span>选区：{{ selection }}</span>
      <span>有问题的公式：{{ issueCount }}</span>
    </div>

    <TableEditor
      ref="editor"
      :source="source"
      :locale="locale"
      table-class="doc-table"
      @load="refresh"
      @change="onChange"
      @selection-change="onSelectionChange"
    />

    <details class="page__output">
      <summary>输出的 HTML</summary>
      <pre>{{ html }}</pre>
    </details>
  </main>
</template>

<style>
body {
  margin: 0;
  background: #f5f7fa;
  color: #1f2329;
  font-family:
    -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 14px;
}

.page {
  max-width: 860px;
  margin: 0 auto;
  padding: 24px 16px 48px;
}

.page__desc {
  margin: 4px 0 16px;
  color: #646a73;
}

.page__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  margin-bottom: 12px;
  font-size: 13px;
}

.page__bar button {
  height: 28px;
  padding: 0 10px;
  border: 1px solid #d9dee5;
  border-radius: 6px;
  background: #fff;
  color: inherit;
  cursor: pointer;
}

.page__output {
  margin-top: 16px;
}

.page__output pre {
  padding: 8px 10px;
  overflow: auto;
  border: 1px solid #d9dee5;
  border-radius: 6px;
  background: #fff;
  font-size: 12px;
}
</style>
