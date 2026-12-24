// @vitest-environment node
import { createSSRApp, h, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import TableEditor from '../../src/components/TableEditor.vue'

// 服务端渲染时没有 window 和 document：组件的 setup 与渲染阶段不能依赖它们
describe('服务端渲染', () => {
  it('没有 document 的环境里可以渲染出编辑器的外壳，并且没有错误和警告', async () => {
    expect(typeof document).toBe('undefined')
    const errors: unknown[] = []
    const warnings: string[] = []
    const app = createSSRApp({
      render: () => h(TableEditor, { source: '| 名称 | 数值 |\n| :--- | ---: |\n| 甲 | $x^2$ |' }),
    })
    app.config.errorHandler = (error) => {
      errors.push(error)
    }
    app.config.warnHandler = (message) => {
      warnings.push(message)
    }

    const html = await renderToString(app)
    // 回调是异步的，错误在渲染结束之后才报出来
    await nextTick()

    expect(errors).toEqual([])
    expect(warnings).toEqual([])
    expect(html).toContain('te-toolbar')
    // 源码在挂载后才载入，服务端输出的是默认的空表格
    expect(html).toContain('te-grid')
    expect(html).not.toContain('名称')
  })
})
