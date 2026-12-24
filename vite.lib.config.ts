import { fileURLToPath, URL } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import dts from 'vite-plugin-dts'
import { katexAlias } from './vite.shared.ts'

const KATEX_CSS = 'katex/dist/katex.min.css'
const EMPTY_MODULE = '\0table-editor-empty.css'

/**
 * 库模式下 Vite 会把资源内联成 base64：KaTeX 的 60 个字体文件会让样式膨胀到 1.5MB，
 * 浏览器也没法按需加载字体。所以构建时把 KaTeX 样式的引入换成空模块，
 * 样式与字体文件由 scripts/copy-katex-assets.mjs 并入产物。
 */
function stripKatexCss(): Plugin {
  return {
    name: 'table-editor:strip-katex-css',
    // Vite 8 在普通插件之前解析模块路径，必须前置才能拦截到这条导入
    enforce: 'pre',
    resolveId(source) {
      return source === KATEX_CSS ? EMPTY_MODULE : null
    },
    load(id) {
      return id === EMPTY_MODULE ? '' : null
    },
  }
}

/**
 * 库模式配置。产物：
 * - dist/index.js     ES Module（除 vue 外的依赖都已打包进来）
 * - dist/index.d.ts   合并后的类型声明
 * - dist/style.css    组件样式 + KaTeX 样式，字体在 dist/fonts/
 */
export default defineConfig({
  plugins: [
    vue(),
    stripKatexCss(),
    dts({
      include: ['src'],
      tsconfigPath: './tsconfig.json',
      cleanVueFileName: true,
      // 把各文件的声明合并成一个 index.d.ts，不暴露内部目录结构
      bundleTypes: true,
    }),
  ],
  resolve: {
    alias: katexAlias,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    lib: {
      entry: fileURLToPath(new URL('./src/index.ts', import.meta.url)),
      formats: ['es'],
      fileName: 'index',
      cssFileName: 'style',
    },
    rolldownOptions: {
      // vue 由宿主提供，保证组件与宿主用的是同一份 Vue
      external: ['vue'],
      output: {
        // 库模式下 Vite 默认只压缩逻辑、保留排版；发布用的产物完整压缩，调试靠 source map
        minify: true,
      },
    },
  },
})
