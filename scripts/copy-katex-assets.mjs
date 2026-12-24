// 库构建的收尾：把 KaTeX 的样式和字体并入 dist，字体保持为独立文件，由浏览器按需加载。
// KaTeX 样式里引用的是相对路径 fonts/xxx，与 dist/style.css、dist/fonts/ 的布局一致，原样追加即可。
import { copyFile, appendFile, mkdir, readFile, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const katexDir = join(require.resolve('katex/package.json'), '..')
const distDir = join(import.meta.dirname, '..', 'dist')
const styleFile = join(distDir, 'style.css')
const fontsDir = join(distDir, 'fonts')

const cssFile = join(katexDir, 'dist', 'katex.min.css')
await stat(cssFile)
const fonts = (await readdir(join(katexDir, 'dist', 'fonts'))).filter((name) =>
  /\.(woff2?|ttf)$/.test(name),
)

await mkdir(fontsDir, { recursive: true })
await Promise.all(
  fonts.map((name) => copyFile(join(katexDir, 'dist', 'fonts', name), join(fontsDir, name))),
)

const componentCss = await readFile(styleFile, 'utf8')
const katexCss = await readFile(cssFile, 'utf8')
await appendFile(
  styleFile,
  `\n/* ---- KaTeX（${require('katex/package.json').version}）：公式排版，字体在 fonts/ 下按需加载 ---- */\n${katexCss}`,
)

console.log(
  `已并入 KaTeX 样式（${katexCss.length} 字符）和 ${fonts.length} 个字体文件；组件样式 ${componentCss.length} 字符`,
)
