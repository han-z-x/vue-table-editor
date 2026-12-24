<script setup lang="ts">
import { computed } from 'vue'
import { useEditorContext } from '../composables/useTableEditor'
import { t } from '../core/i18n'
import { latexIssueText } from '../core/i18n/latex'
import { renderLatex } from '../core/math/katex'

const props = defineProps<{ latex: string; display?: boolean; index: number }>()

const ctx = useEditorContext('FormulaView')

const result = computed(() => renderLatex(props.latex, props.display === true))
const errorText = computed(() => (result.value.issue ? latexIssueText(result.value.issue) : ''))

const tooltip = computed(() => {
  if (result.value.issue) return errorText.value
  return ctx.isReadonly.value
    ? t('formula.clickToView', { latex: props.latex })
    : t('formula.clickToEdit')
})
</script>

<template>
  <!-- data-index 用来在点击时定位是单元格里的第几个公式 -->
  <span
    class="te-formula"
    :class="{ 'te-formula--display': display, 'te-formula--error': !!result.issue }"
    :data-index="index"
    :title="tooltip"
  >
    <template v-if="errorText"
      >{{ `$${latex}$` }}<span class="te-formula__warn" aria-hidden="true">!</span></template
    >
    <!-- eslint-disable-next-line vue/no-v-html -- 内容是 KaTeX 根据 LaTeX 生成的，已关闭不受信任的命令 -->
    <span v-else class="te-formula__render" v-html="result.html" />
  </span>
</template>

<style scoped>
.te-formula {
  position: relative;
  display: inline-block;
  max-width: 100%;
  border-radius: 4px;
  cursor: pointer;
}

.te-formula__render {
  display: inline-block;
  max-width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  vertical-align: bottom;
}

/* 行间公式独占一行 */
.te-formula--display {
  display: block;
  margin: 0.35em 0;
  text-align: center;
}

.te-formula:hover {
  background: var(--te-color-primary-weak);
  box-shadow: 0 0 0 2px var(--te-color-primary-weak);
}

/* 语法有误的公式：显示原始 LaTeX，并用颜色和标记提示；点击可以修正 */
.te-formula--error {
  padding: 0 2px;
  color: var(--te-color-danger);
  font-family: ui-monospace, SFMono-Regular, Consolas, 'Courier New', monospace;
  font-size: 0.92em;
  text-decoration: underline dotted;
}

.te-formula__warn {
  display: inline-block;
  margin-left: 2px;
  font-family: sans-serif;
  font-size: 0.75em;
  font-weight: 700;
  text-decoration: none;
  vertical-align: 0.25em;
}
</style>
