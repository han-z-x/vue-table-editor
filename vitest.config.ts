import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

// 与演示页共用 Vue 插件：组件测试要挂载真实的 .vue 文件
export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'happy-dom',
    include: ['tests/unit/**/*.test.ts', 'tests/component/**/*.test.ts'],
  },
})
