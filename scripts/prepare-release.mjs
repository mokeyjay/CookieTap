import { readFile, writeFile } from 'node:fs/promises'
import { parseVersion } from './release-version.mjs'

const tag = process.env.RELEASE_TAG
if (!tag) {
  // PR 与分支推送不改变版本，发行版本仍以 version.json 为准。
  console.log('未设置 RELEASE_TAG，保持 version.json 现有版本。')
  process.exit(0)
}
if (!tag.startsWith('v')) throw new Error('发行标签必须以 v 开头')
const release = parseVersion(tag.slice(1))
const path = new URL('../version.json', import.meta.url)
const current = JSON.parse(await readFile(path, 'utf8'))
// CI 以标签决定版本，构建、界面、原生程序和后续原生测试读取同一文件。
await writeFile(path, JSON.stringify({ ...current, version: release.version }, null, 2) + '\n')
console.log(`发行版本：${release.version}${release.prerelease ? '（预发布）' : ''}`)
