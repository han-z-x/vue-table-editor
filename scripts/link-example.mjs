// 把根目录的包链接到示例应用的 node_modules 里，示例应用就能像真实的使用方一样，
// 通过 package.json 的 exports 引用构建产物（不用另外安装依赖，vue 也与根项目共用一份）。
import { mkdir, lstat, rm, symlink } from 'node:fs/promises'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const target = join(root, 'examples', 'consumer', 'node_modules', 'vue-table-editor')

async function isLink(path) {
  try {
    return (await lstat(path)).isSymbolicLink()
  } catch {
    return false
  }
}

await mkdir(join(target, '..'), { recursive: true })
if (!(await isLink(target))) {
  // 已存在同名普通目录（例如之前 npm install 装过）时先移除
  await rm(target, { recursive: true, force: true }).catch(() => {})
  // Windows 上创建目录符号链接需要管理员权限，junction 不需要
  await symlink(root, target, 'junction')
}
console.log(`已链接 ${target} -> ${root}`)
