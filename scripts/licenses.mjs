import { execFileSync } from 'node:child_process'
import { readFile, writeFile, readdir, stat, mkdir, cp } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
async function notice(packages) {
  const groups = new Map()
  for (const { name, dir } of packages) {
    for (const filename of await readdir(dir)) {
      if (!/^(licen[sc]e|copying|notice)([.-].*)?$/i.test(filename)) continue
      const path = join(dir, filename)
      if (!(await stat(path)).isFile()) continue
      const text = (await readFile(path, 'utf8')).replace(/\r\n/g, '\n').trim()
      const names = groups.get(text) || []
      names.push(name)
      groups.set(text, names)
    }
  }
  return [...groups]
    .map(([text, names]) => `Software: ${[...new Set(names)].join(', ')}\n\n${text}\n`)
    .join('\n' + '='.repeat(72) + '\n\n')
}
const modules = execFileSync('npm', ['ls', '--omit=dev', '--all', '--parseable'], {
  cwd: join(root, 'extension'),
  encoding: 'utf8',
})
  .trim()
  .split('\n')
  .slice(1)
const packages = await Promise.all(
  modules.map(async (dir) => {
    const p = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))
    return { name: `${p.name}@${p.version}`, dir }
  }),
)
const shadcn = (await readFile(join(root, 'extension/node_modules/re2js/LICENSE'), 'utf8')).replace(
  'Copyright (c) 2023 Oleksii Vasyliev',
  'Copyright (c) 2023 shadcn',
)
await writeFile(
  join(root, 'extension/public/THIRD_PARTY_NOTICES.txt'),
  `CookieTap extension third-party notices\n\nSoftware: shadcn/ui components (https://github.com/shadcn-ui/ui)\n\n${shadcn}\n${await notice(packages)}`,
)
const goModules = execFileSync('go', ['list', '-m', '-f', '{{.Path}}|{{.Dir}}', 'all'], {
  cwd: root,
  encoding: 'utf8',
})
  .trim()
  .split('\n')
  .slice(1)
  .map((line) => {
    const [name, dir] = line.split('|')
    return { name, dir }
  })
  .filter((p) => p.dir)
const goRoot = execFileSync('go', ['env', 'GOROOT'], { encoding: 'utf8' }).trim()
await mkdir(join(root, 'dist'), { recursive: true })
await cp(join(root, 'LICENSE'), join(root, 'dist/LICENSE'))
const serverNotice = `CookieTap server third-party notices\n\n${await notice([{ name: 'Go standard library', dir: goRoot }, ...goModules])}`
await writeFile(join(root, 'dist/THIRD_PARTY_NOTICES-server.txt'), serverNotice)
await writeFile(join(root, 'docs/third-party-server.txt'), serverNotice)
console.log('第三方许可声明已整理，随扩展与服务端产物提供。')
