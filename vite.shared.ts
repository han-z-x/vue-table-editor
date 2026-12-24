import type { Alias } from 'vite'

/**
 * 统一 KaTeX 的入口。
 * @vscode/markdown-it-katex 是 CommonJS，它 require('katex') 会解析到 katex.js（CommonJS 版），
 * 而源码里 import 'katex' 解析到 katex.mjs，打包时会出现两份 KaTeX。
 */
export const katexAlias: readonly Alias[] = [
  { find: /^katex$/, replacement: 'katex/dist/katex.mjs' },
]
