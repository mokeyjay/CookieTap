import { createRequire } from 'node:module'
import { readdir, readFile, stat } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { parseVersion } from './release-version.mjs'
const require = createRequire(new URL('../extension/package.json', import.meta.url))
const { parse } = require('acorn')
const folder = resolve(fileURLToPath(new URL('../dist/extension', import.meta.url)))
const manifest = JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8'))
const release = JSON.parse(await readFile(new URL('../version.json', import.meta.url), 'utf8'))
const version = parseVersion(release.version)
assert.equal(manifest.version, version.extensionVersion, '扩展数字版本必须来自统一版本文件')
assert.equal(manifest.version_name, version.version, '扩展展示版本必须保留完整版本号')
assert.equal(manifest.manifest_version, 3)
assert.equal(manifest.background.type, 'module')
assert.deepEqual(manifest.permissions.sort(), ['activeTab', 'alarms', 'cookies', 'storage'])
assert.equal(manifest.host_permissions, undefined, '生产扩展不能固定申请网站权限')
assert.deepEqual(
  manifest.optional_host_permissions,
  ['*://*/*'],
  '可选权限须覆盖自动生成的通配协议范围',
)
assert(!manifest.content_security_policy.extension_pages.includes('unsafe-eval'))
for (const file of [
  'background.js',
  'options.html',
  'popup.html',
  'logo.png',
  'icon16-alert.png',
  'icon32-alert.png',
  ...Object.values(manifest.icons),
])
  assert((await stat(join(folder, file))).isFile())
let count = 0
async function inspect(dir) {
  for (const name of await readdir(dir)) {
    const path = join(dir, name)
    if ((await stat(path)).isDirectory()) {
      await inspect(path)
      continue
    }
    if (!name.endsWith('.js')) continue
    count++
    const code = await readFile(path, 'utf8')
    const ast = parse(code, { ecmaVersion: 'latest', sourceType: 'module' })
    function visit(node) {
      if (!node || typeof node !== 'object') return
      if (node.type === 'CallExpression' || node.type === 'NewExpression') {
        const expr = node.callee
        const global =
          expr.type === 'Identifier'
            ? expr.name
            : expr.type === 'MemberExpression' &&
                expr.object.type === 'Identifier' &&
                ['globalThis', 'window', 'self'].includes(expr.object.name)
              ? expr.computed
                ? expr.property.value
                : expr.property.name
              : ''
        assert(!['eval', 'Function'].includes(global), `发现动态代码执行：${name}`)
      }
      if (node.type === 'ImportDeclaration')
        assert(!/^https?:/.test(node.source.value), '发现远程代码导入')
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(visit)
        else if (value && typeof value === 'object') visit(value)
      }
    }
    visit(ast)
  }
}
await inspect(folder)
console.log(
  `扩展包检查通过：${count} 个 JS 文件，无全局动态代码执行或远程导入，生产权限为按需申请。`,
)
