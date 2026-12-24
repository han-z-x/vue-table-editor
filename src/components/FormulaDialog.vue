<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { X } from '@lucide/vue'
import SymbolPalette from './SymbolPalette.vue'
import { useEditorContext } from '../composables/useTableEditor'
import { t } from '../core/i18n'
import { latexIssueText } from '../core/i18n/latex'
import { checkLatex, renderLatex } from '../core/math/katex'

const ctx = useEditorContext('FormulaDialog')

// 弹窗存在期间状态不变，挂载时取一次快照即可
const state = ctx.formulaDialog.value
if (!state) throw new Error('FormulaDialog 只能在公式弹窗打开时渲染')

const titleId = useId()
const inputId = useId()
const dialogEl = ref<HTMLDialogElement | null>(null)
const inputEl = ref<HTMLTextAreaElement | null>(null)
const draft = ref(state.latex)
/** 是否独占一行（块级公式） */
const display = ref(state.display)

const issue = computed(() => checkLatex(draft.value))
const errorText = computed(() => (issue.value ? latexIssueText(issue.value) : ''))
const previewHtml = computed(() =>
  issue.value ? '' : renderLatex(draft.value.trim(), display.value).html,
)
const title = computed(() => t(state.mode === 'edit' ? 'formula.editTitle' : 'formula.insertTitle'))

onMounted(async () => {
  // showModal 把弹窗放到顶层，弹窗之外的内容不可交互
  const dialog = dialogEl.value
  if (dialog && !dialog.open) dialog.showModal()
  await nextTick()
  const input = inputEl.value
  if (!input) return
  input.focus()
  if (state.mode === 'edit') input.select()
})

onBeforeUnmount(() => {
  const dialog = dialogEl.value
  if (dialog?.open) dialog.close()
})

function confirm(): void {
  if (!issue.value) ctx.confirmFormulaDialog(draft.value.trim(), display.value)
}

/** 点击遮罩（事件目标是 dialog 自身）等同于取消 */
function onBackdropClick(event: MouseEvent): void {
  if (event.target === dialogEl.value) ctx.cancelFormulaDialog()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing) return
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    confirm()
  }
}

/** 在光标处插入片段，并把光标移进第一个 {} 里 */
function insertSymbol(latex: string): void {
  const input = inputEl.value
  if (!input) return
  const start = input.selectionStart
  const end = input.selectionEnd
  draft.value = draft.value.slice(0, start) + latex + draft.value.slice(end)
  const brace = latex.indexOf('{}')
  const caret = brace >= 0 ? start + brace + 1 : start + latex.length
  nextTick(() => {
    input.focus()
    input.setSelectionRange(caret, caret)
  })
}
</script>

<template>
  <dialog
    ref="dialogEl"
    class="te-dialog"
    :aria-labelledby="titleId"
    @cancel.prevent="ctx.cancelFormulaDialog()"
    @click="onBackdropClick"
    @keydown="onKeydown"
  >
    <header class="te-dialog__header">
      <h2 :id="titleId" class="te-dialog__title">{{ title }}</h2>
      <button
        type="button"
        class="te-dialog__close"
        :aria-label="t('formula.close')"
        @click="ctx.cancelFormulaDialog()"
      >
        <X />
      </button>
    </header>

    <SymbolPalette :label="t('formula.symbols')" @insert="insertSymbol" />

    <div class="te-dialog__body">
      <div class="te-dialog__field">
        <label class="te-dialog__label" :for="inputId">{{ t('formula.latexLabel') }}</label>
        <textarea
          :id="inputId"
          ref="inputEl"
          v-model="draft"
          class="te-dialog__input"
          spellcheck="false"
          autocomplete="off"
          :aria-invalid="!!issue"
          :aria-describedby="issue ? `${inputId}-error` : undefined"
          @keydown="onKeydown"
        />
        <p v-if="errorText" :id="`${inputId}-error`" class="te-dialog__error" role="alert">
          {{ errorText }}
        </p>
        <label class="te-dialog__check" :title="t('formula.displayHint')">
          <input v-model="display" type="checkbox" />
          <span>{{ t('formula.display') }}</span>
        </label>
      </div>

      <div class="te-dialog__field">
        <div class="te-dialog__label">{{ t('formula.previewLabel') }}</div>
        <div class="te-dialog__preview">
          <span v-if="!draft.trim()" class="te-dialog__hint">{{ t('formula.emptyPreview') }}</span>
          <!-- eslint-disable-next-line vue/no-v-html -- 内容是 KaTeX 根据 LaTeX 生成的，已关闭不受信任的命令 -->
          <span v-else-if="previewHtml" v-html="previewHtml" />
          <span v-else class="te-dialog__hint te-dialog__hint--error">{{
            t('formula.errorPreview')
          }}</span>
        </div>
      </div>
    </div>

    <footer class="te-dialog__footer">
      <button
        v-if="state.mode === 'edit'"
        type="button"
        class="te-btn te-btn--danger"
        @click="ctx.removeFormula()"
      >
        {{ t('formula.delete') }}
      </button>
      <span class="te-dialog__spacer" />
      <button type="button" class="te-btn" @click="ctx.cancelFormulaDialog()">
        {{ t('formula.cancel') }}
      </button>
      <button type="button" class="te-btn te-btn--primary" :disabled="!!issue" @click="confirm">
        {{ t('formula.confirm') }}
      </button>
    </footer>
  </dialog>
</template>

<style scoped>
.te-dialog {
  width: min(720px, calc(100vw - 32px));
  max-height: calc(100vh - 32px);
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: var(--te-color-surface);
  color: var(--te-color-text);
  box-shadow: 0 16px 48px rgb(0 0 0 / 24%);
}

.te-dialog::backdrop {
  background: rgb(0 0 0 / 35%);
}

.te-dialog__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px 10px 16px;
}

.te-dialog__title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.te-dialog__close {
  display: inline-flex;
  padding: 4px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: var(--te-color-muted);
  cursor: pointer;
}

.te-dialog__close:hover {
  background: var(--te-color-header-bg);
  color: var(--te-color-text);
}

.te-dialog__close svg {
  width: 18px;
  height: 18px;
}

.te-dialog__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 12px;
  padding: 12px 16px;
}

.te-dialog__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.te-dialog__label {
  font-size: 12px;
  color: var(--te-color-muted);
}

.te-dialog__input {
  min-height: 176px;
  padding: 8px 10px;
  border: 1px solid var(--te-color-border);
  border-radius: var(--te-radius);
  background: #fafbfc;
  color: inherit;
  font-family: ui-monospace, SFMono-Regular, Consolas, 'Courier New', monospace;
  font-size: 13px;
  line-height: 1.6;
  resize: vertical;
}

.te-dialog__input:focus {
  border-color: var(--te-color-primary);
  outline: none;
  box-shadow: 0 0 0 3px var(--te-color-primary-weak);
}

.te-dialog__error {
  margin: 0;
  color: var(--te-color-danger);
  font-size: 12px;
}

.te-dialog__check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--te-color-muted);
  font-size: 12px;
  cursor: pointer;
}

.te-dialog__check input {
  margin: 0;
  accent-color: var(--te-color-primary);
}

.te-dialog__preview {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 176px;
  padding: 12px;
  border: 1px dashed var(--te-color-border);
  border-radius: var(--te-radius);
  overflow: auto;
  font-size: 1.15em;
}

.te-dialog__hint {
  color: var(--te-color-muted);
  font-size: 13px;
  text-align: center;
}

.te-dialog__hint--error {
  color: var(--te-color-danger);
}

.te-dialog__footer {
  display: flex;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--te-color-border);
}

.te-dialog__spacer {
  flex: 1;
}

/* 窄屏改为上下布局 */
@media (max-width: 720px) {
  .te-dialog {
    width: 100vw;
    max-width: none;
    max-height: 100vh;
    margin: 0;
    border-radius: 0;
  }

  .te-dialog__body {
    grid-template-columns: minmax(0, 1fr);
  }

  .te-dialog__preview {
    min-height: 96px;
  }
}
</style>
