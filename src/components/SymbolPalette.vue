<script setup lang="ts">
const emit = defineEmits<{ insert: [latex: string] }>()

interface SymbolItem {
  label: string
  latex: string
}

/** 常用的 LaTeX 片段。带 {} 的片段插入后，光标会落在第一个 {} 里。 */
const symbols: SymbolItem[] = [
  { label: 'frac', latex: '\\frac{}{}' },
  { label: 'xⁿ', latex: '^{}' },
  { label: 'xₙ', latex: '_{}' },
  { label: '√', latex: '\\sqrt{}' },
  { label: '∑', latex: '\\sum_{}^{}' },
  { label: '∫', latex: '\\int_{}^{}' },
  { label: 'lim', latex: '\\lim_{}' },
  { label: '( )', latex: '\\left( \\right)' },
  { label: '[ ]', latex: '\\left[ \\right]' },
  { label: '{ }', latex: '\\{ \\}' },
  { label: 'π', latex: '\\pi' },
  { label: 'α', latex: '\\alpha' },
  { label: 'β', latex: '\\beta' },
  { label: 'γ', latex: '\\gamma' },
  { label: 'θ', latex: '\\theta' },
  { label: 'λ', latex: '\\lambda' },
  { label: 'μ', latex: '\\mu' },
  { label: 'φ', latex: '\\varphi' },
  { label: 'ω', latex: '\\omega' },
  { label: '∞', latex: '\\infty' },
  { label: '±', latex: '\\pm' },
  { label: '×', latex: '\\times' },
  { label: '÷', latex: '\\div' },
  { label: '≠', latex: '\\ne' },
  { label: '≤', latex: '\\le' },
  { label: '≥', latex: '\\ge' },
  { label: '≈', latex: '\\approx' },
  { label: '∈', latex: '\\in' },
  { label: '→', latex: '\\to' },
  { label: '⇒', latex: '\\Rightarrow' },
  { label: '⋯', latex: '\\cdots' },
]

defineProps<{ label: string }>()
</script>

<template>
  <!-- mousedown 不抢焦点，输入框里的光标位置得以保留 -->
  <div class="te-symbols" role="group" :aria-label="label">
    <button
      v-for="item in symbols"
      :key="item.latex"
      type="button"
      class="te-symbol"
      :title="item.latex"
      :aria-label="item.label"
      @mousedown.prevent
      @click="emit('insert', item.latex)"
    >
      {{ item.label }}
    </button>
  </div>
</template>

<style scoped>
.te-symbols {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--te-color-border);
  background: var(--te-color-header-bg);
}

.te-symbol {
  min-width: 28px;
  height: 26px;
  padding: 0 6px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: var(--te-color-surface);
  color: var(--te-color-text);
  font-family: 'Times New Roman', 'STIX Two Math', serif;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
}

.te-symbol:hover,
.te-symbol:focus-visible {
  border-color: var(--te-color-primary);
  outline: none;
}
</style>
