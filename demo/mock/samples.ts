import type { SourceFormat } from '@lib/core/import'
import { renderLatexLenient } from '@lib/core/math/katex'

/** 演示用示例。内容全部为虚构数据。 */
export interface Sample {
  id: string
  name: string
  description: string
  format: SourceFormat
  source: string
}

const studentScores = `| 学生 | 语文 | 数学 | 英语 | 备注 |
| :--- | ---: | :---: | ---: | :--- |
| 陈晨 | 92 | 98 | 95 | 三科总分第一 |
| 林晓远 | 88 | 76 | 91 | 数学需加强<br>已安排辅导 |
| 周子墨 | 95 | 89 | 84 |  |
| 吴一帆 | 78 | 92 | 88 | 英语进步明显 |
| 郑知夏 | 90 | 94 | 93 | 英语竞赛入选 |`

const schedule = `<table>
  <caption>高二（3）班课程表</caption>
  <thead>
    <tr>
      <th scope="col">时间</th>
      <th scope="col">周一</th>
      <th scope="col">周二</th>
      <th scope="col">周三</th>
      <th scope="col">周四</th>
      <th scope="col">周五</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <th scope="row">第 1 节</th>
      <td>语文</td>
      <td>数学</td>
      <td>英语</td>
      <td>物理</td>
      <td>化学</td>
    </tr>
    <tr>
      <th scope="row">第 2 节</th>
      <td>数学</td>
      <td>语文</td>
      <td>化学</td>
      <td>英语</td>
      <td>物理</td>
    </tr>
    <tr>
      <th scope="row">第 3 节</th>
      <td>物理</td>
      <td>生物</td>
      <td>数学</td>
      <td>语文</td>
      <td>历史</td>
    </tr>
    <tr>
      <th scope="row">第 4 节</th>
      <td>体育</td>
      <td>音乐</td>
      <td><b>班会</b></td>
      <td>信息技术</td>
      <td>美术</td>
    </tr>
  </tbody>
</table>`

const physicsFormulas = String.raw`| 名称 | 公式 | 说明 |
| :--- | :---: | --- |
| 匀速直线运动 | $s = vt$ | 位移 = 速度 × 时间 |
| 牛顿第二定律 | $F = ma$ | 加速度与合外力成正比 |
| 动能 | $E_k = \frac{1}{2}mv^2$ | 与速度的平方成正比 |
| 万有引力 | $$F = G\frac{m_1 m_2}{r^2}$$ | 其中 $G$ 为引力常量 |
| 欧拉公式 | $e^{i\pi} + 1 = 0$ | 复数与三角函数的联系 |
| 质能方程 | $E = mc^2$ | 狭义相对论 |`

const salesReport = `<table>
  <caption>2025 年度区域销售报表（虚构数据，单位：万元）</caption>
  <thead>
    <tr>
      <th scope="col" rowspan="2">地区</th>
      <th scope="colgroup" colspan="2">上半年</th>
      <th scope="colgroup" colspan="2">下半年</th>
      <th scope="col" rowspan="2" style="text-align:right">全年合计</th>
    </tr>
    <tr>
      <th scope="col">Q1</th>
      <th scope="col">Q2</th>
      <th scope="col">Q3</th>
      <th scope="col">Q4</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <th scope="row">华东</th>
      <td style="text-align:right">1280</td>
      <td style="text-align:right">1455</td>
      <td style="text-align:right">1392</td>
      <td style="text-align:right">1610</td>
      <td style="text-align:right">5737</td>
    </tr>
    <tr>
      <th scope="row">华北</th>
      <td style="text-align:right">986</td>
      <td style="text-align:right">1042</td>
      <td style="text-align:right">1118</td>
      <td style="text-align:right">1205</td>
      <td style="text-align:right">4351</td>
    </tr>
    <tr>
      <th scope="row">华南</th>
      <td style="text-align:right">1104</td>
      <td style="text-align:right">1187</td>
      <td style="text-align:right">1250</td>
      <td style="text-align:right">1336</td>
      <td style="text-align:right">4877</td>
    </tr>
    <tr>
      <th scope="row">西部</th>
      <td style="text-align:right">645</td>
      <td style="text-align:right">712</td>
      <td style="text-align:right">768</td>
      <td style="text-align:right">830</td>
      <td style="text-align:right">2955</td>
    </tr>
    <tr>
      <th scope="row" colspan="5" style="text-align:right">全国总计</th>
      <td style="text-align:right">17920</td>
    </tr>
  </tbody>
</table>`

/** 模拟从已渲染的页面上复制来的公式：KaTeX 的输出里带着 LaTeX 源，载入时据此还原 */
const katex = (latex: string, display = false): string => renderLatexLenient(latex, display)

const calculus = `<table>
  <caption>微积分基本公式对照（教学示例）</caption>
  <thead>
    <tr>
      <th scope="col">函数</th>
      <th scope="col">导数</th>
      <th scope="col">不定积分</th>
      <th scope="col">备注</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>幂函数 ${katex('x^n')}</td>
      <td>${katex("f'(x) = nx^{n-1}")}</td>
      <td>${katex('\\int x^n\\,dx = \\frac{x^{n+1}}{n+1} + C')}</td>
      <td>${katex('n \\neq -1')}</td>
    </tr>
    <tr>
      <td>指数函数 ${katex('e^x')}</td>
      <td>${katex("f'(x) = e^x")}</td>
      <td>${katex('\\int e^x\\,dx = e^x + C')}</td>
      <td>导数与原函数都是它自己</td>
    </tr>
    <tr>
      <td>正弦函数 ${katex('\\sin x')}</td>
      <td>${katex("f'(x) = \\cos x")}</td>
      <td>${katex('\\int \\cos x\\,dx = \\sin x + C')}</td>
      <td></td>
    </tr>
    <tr>
      <td>牛顿-莱布尼茨公式</td>
      <td colspan="2">${katex('\\int_a^b f(x)\\,dx = F(b) - F(a)', true)}</td>
      <td>${katex('F')} 是 ${katex('f')} 的任意一个原函数</td>
    </tr>
  </tbody>
</table>`

const edgeCases = `<p>下面这段 HTML 有两个表格，默认只载入第一个。</p>
<table border="1" width="600">
  <!-- 没写 tbody，浏览器会自动补上 -->
  <tr>
    <td>第 1 行有 3 格</td>
    <td align="right">align 右对齐</td>
    <td><b>加粗</b>、<a href="https://example.com">链接</a>与<code>代码</code>只保留文本</td>
  </tr>
  <tr>
    <td>第 2 行只有 2 格，会自动补空格</td>
    <td style="text-align: center">style 居中</td>
  </tr>
  <tr>
    <td>
      <script>alert('不会执行')</script>
      script 里的内容被忽略
    </td>
    <td>  空白    折叠  <br>第二行<br><br>第四行  </td>
    <td><div>块级元素一</div><div>块级元素二</div></td>
  </tr>
  <tr>
    <td>美元符号 $5 与 $3 是普通文字</td>
    <td><span data-latex="a_1 + b_2">$a_1 + b_2$</span> 带 data-latex 的占位元素</td>
    <td>语法有误的公式 <span class="katex-error" title="ParseError">\\foo</span> 会保留源码</td>
  </tr>
</table>
<table>
  <tr><td>第二个表格</td><td>把“第几个表格”改为 2 可载入它</td></tr>
</table>`

export const samples: Sample[] = [
  {
    id: 'scores',
    name: 'S1 学生成绩表（Markdown）',
    description: 'Markdown 管道表格：三种对齐方式，单元格内用 <br> 换行。',
    format: 'markdown',
    source: studentScores,
  },
  {
    id: 'schedule',
    name: 'S2 课程表（HTML）',
    description: 'HTML 表格：thead / tbody、行表头与列表头、带格式的标签只保留文本。',
    format: 'html',
    source: schedule,
  },
  {
    id: 'physics',
    name: 'S3 物理公式速查（Markdown 公式）',
    description:
      '$...$ 是行内公式，$$...$$ 是块级公式。点击单元格里的公式可以编辑，选中单元格后按 Ctrl + Shift + E 插入。',
    format: 'markdown',
    source: physicsFormulas,
  },
  {
    id: 'sales',
    name: 'S4 季度销售报表（HTML 合并单元格）',
    description:
      '表头用 rowspan 与 colspan 合并成两层，表体末行跨五列。选中几个单元格后点“合并单元格”或按 Ctrl + M，点“拆分单元格”或按 Ctrl + Shift + M 还原。',
    format: 'html',
    source: salesReport,
  },
  {
    id: 'calculus',
    name: 'S5 微积分对照表（HTML 公式）',
    description:
      '公式是 KaTeX 渲染后的标记，所以源码很长；载入时从标记里还原出 LaTeX。最后一行有合并单元格。',
    format: 'html',
    source: calculus,
  },
  {
    id: 'edge',
    name: 'S6 边界与异常（HTML）',
    description:
      '多个表格、短行、script 标签、空白折叠、块级元素、普通美元符号与出错的公式：验证载入的容错。',
    format: 'html',
    source: edgeCases,
  },
  {
    id: 'empty',
    name: 'S7 空表格',
    description: '空源码：生成默认的 3 × 3 空表格。',
    format: 'auto',
    source: '',
  },
]
