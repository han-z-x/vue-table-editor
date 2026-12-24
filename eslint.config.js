import js from '@eslint/js'
import prettierConfig from 'eslint-config-prettier'
import pluginVue from 'eslint-plugin-vue'
import tseslint from 'typescript-eslint'

// 与 typescript-eslint 推荐配置等价的一组规则，供 .vue 文件的 <script lang="ts"> 使用
const tsRules = {
  ...tseslint.configs.eslintRecommended.rules,
  ...tseslint.configs.recommended.at(-1).rules,
}

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'dist-demo/**',
      'node_modules/**',
      'examples/consumer/node_modules/**',
      'examples/consumer/dist-example/**',
      'playwright-report/**',
      'test-results/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginVue.configs['flat/recommended'],
  {
    // 构建、辅助脚本在 Node 里直接运行，没有 import.meta.env，可以用 console
    files: ['scripts/**/*.mjs'],
    languageOptions: { globals: { console: 'readonly' } },
  },
  {
    files: ['**/*.vue'],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
        extraFileExtensions: ['.vue'],
        sourceType: 'module',
      },
    },
    rules: tsRules,
  },
  {
    rules: {
      'vue/multi-word-component-names': 'off',
      'vue/require-default-prop': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      // 模板里使用了没有在 <script setup> 中导入的组件时，Vue 只会渲染成空元素，
      // vue-tsc 默认也不报错，所以由这条规则来拦
      'vue/no-undef-components': 'error',
      'vue/no-unused-components': 'error',
    },
  },
  prettierConfig,
)
