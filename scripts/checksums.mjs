import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { parseVersion } from './release-version.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const { version } = JSON.parse(await readFile(join(root, 'version.json'), 'utf8'))
parseVersion(version)
// 显式列出本版本的交付文件，避免混入历史版本、测试截图或 npm 构建目录。
const files = [
  'LICENSE',
  'THIRD_PARTY_NOTICES-server.txt',
  'cookietap',
  'cookietap-darwin-arm64',
  'cookietap-linux-amd64',
  'cookietap-linux-arm64',
  'cookietap-windows-amd64.exe',
  `cookietap-extension-${version}.zip`,
  `cookie-tap-${version}.tgz`,
].sort()
const lines = []
for (const file of files) {
  const data = await readFile(join(root, 'dist', file))
  lines.push(`${createHash('sha256').update(data).digest('hex')}  ${file}`)
}
await writeFile(join(root, 'dist/SHA256SUMS'), lines.join('\n') + '\n')
console.log(`发行校验文件已生成：${files.length} 个文件，dist/SHA256SUMS`)
