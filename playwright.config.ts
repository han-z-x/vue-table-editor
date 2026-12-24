import { defineConfig } from '@playwright/test'

/**
 * 端到端测试在演示页上进行。Vite 8 不允许同一个项目同时跑两个开发服务器，
 * 所以直接使用 5173：已经启动的话直接复用，否则由这里启动。
 */
export default defineConfig({
  testDir: './tests/e2e',
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5173 --strictPort',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [{ name: 'chromium' }],
})
