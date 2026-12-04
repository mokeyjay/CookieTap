import { readFile, readdir, stat } from 'node:fs/promises'
import { dirname, resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const chinese = [
  'README.md',
  ...(await readdir(join(root, 'docs')))
    .filter((name) => name.endsWith('.md'))
    .map((name) => 'docs/' + name),
]
const pairs = chinese.map((name) => [
  name,
  name === 'README.md' ? 'README.en.md' : name.replace('docs/', 'docs/en/'),
])
const files = pairs.flat()
const contents = new Map(
  await Promise.all(files.map(async (file) => [file, await readFile(join(root, file), 'utf8')])),
)
for (const [zh, en] of pairs) {
  assert(contents.get(zh).includes('English'), `${zh} 缺少英文入口`)
  assert(contents.get(en).includes('简体中文'), `${en} 缺少中文入口`)
  for (const [source, target] of [
    [zh, en],
    [en, zh],
  ]) {
    const linked = [...contents.get(source).matchAll(/\[[^\]]*\]\(([^)]+)\)/g)].some(
      (match) => resolve(dirname(join(root, source)), match[1]) === join(root, target),
    )
    assert(linked, `${source} 缺少对应语言互链：${target}`)
  }
}
let links = 0
let examples = 0
const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[`*_]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s/g, '-')
for (const [file, text] of contents) {
  const withoutCode = text.replace(/```[^\n]*\n[\s\S]*?```/g, '')
  for (const match of withoutCode.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const href = match[1]
    if (/^[a-z][a-z\d+.-]*:/i.test(href)) continue
    const [target, anchor] = decodeURI(href).split('#')
    const absolute = resolve(dirname(join(root, file)), target || '')
    const destination = target ? absolute : join(root, file)
    assert((await stat(destination)).isFile(), `${file} 链接不是文件：${href}`)
    if (anchor && destination.endsWith('.md')) {
      const source = await readFile(destination, 'utf8')
      const headings = [...source.matchAll(/^#{1,6}\s+(.+)$/gm)].map((entry) => slug(entry[1]))
      assert(headings.includes(anchor), `${file} 锚点不存在：${href}`)
    }
    links++
  }
  for (const match of text.matchAll(/```json\s*\n([\s\S]*?)```/g)) {
    JSON.parse(match[1])
    examples++
  }
  for (const match of text.matchAll(/--data(?:-raw)? '([^']+)'/g)) {
    JSON.parse(match[1])
    examples++
  }
}
for (const file of ['docs/api.md', 'docs/en/api.md']) {
  for (const path of ['/healthz', '/api/v1/pull', '/api/v1/status', '/api/v1/set']) {
    assert(contents.get(file).includes(path), `${file} 缺少接口 ${path}`)
  }
}
console.log(
  `双语文档检查通过：${pairs.length} 对文档、${links} 个本地链接、${examples} 个 JSON 示例。`,
)
