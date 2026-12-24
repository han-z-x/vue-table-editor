import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { katexAlias } from './vite.shared.ts'

// 演示页配置：直接引用 src 下的组件源码
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: [
      { find: '@lib', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
      ...katexAlias,
    ],
  },
  build: {
    outDir: 'dist-demo',
    emptyOutDir: true,
  },
})
