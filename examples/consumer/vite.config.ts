import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 示例应用自己的配置：根目录就是本目录，不引用 src 下的源码，只引用构建后的包
export default defineConfig({
  root: import.meta.dirname,
  plugins: [vue()],
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
  },
  build: {
    outDir: 'dist-example',
    emptyOutDir: true,
  },
})
