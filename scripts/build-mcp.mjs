import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseVersion } from './release-version.mjs'

const run = promisify(execFile)
const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const destination = join(root, 'dist/npm/cookietap')
const release = JSON.parse(await readFile(join(root, 'version.json'), 'utf8'))
const version = parseVersion(release.version)
await rm(destination, { recursive: true, force: true })
await mkdir(destination, { recursive: true })
await cp(join(root, 'npm/cookietap'), destination, { recursive: true })
await cp(join(root, 'LICENSE'), join(destination, 'LICENSE'))
const manifest = JSON.parse(await readFile(join(destination, 'package.json'), 'utf8'))
manifest.version = version.version
await writeFile(join(destination, 'package.json'), JSON.stringify(manifest, null, 2) + '\n')
await run(process.execPath, ['scripts/licenses.mjs'], { cwd: root, maxBuffer: 4 * 1024 * 1024 })
await cp(
  join(root, 'dist/THIRD_PARTY_NOTICES-server.txt'),
  join(destination, 'THIRD_PARTY_NOTICES.txt'),
)
const targets = [
  ['darwin', 'arm64'],
  ['darwin', 'amd64'],
  ['linux', 'amd64'],
  ['linux', 'arm64'],
  ['windows', 'amd64'],
  ['windows', 'arm64'],
]
for (let index = 0; index < targets.length; index += 2) {
  const results = await Promise.allSettled(
    targets.slice(index, index + 2).map(async ([os, arch]) => {
      const platform = os === 'windows' ? 'win32' : os
      const cpu = arch === 'amd64' ? 'x64' : arch
      const folder = join(destination, 'native', `${platform}-${cpu}`)
      await mkdir(folder, { recursive: true })
      await run(
        'go',
        [
          'build',
          '-trimpath',
          '-ldflags=-s -w',
          '-o',
          join(folder, `cookietap-mcp${os === 'windows' ? '.exe' : ''}`),
          './cmd/cookietap-mcp',
        ],
        {
          cwd: root,
          env: { ...process.env, CGO_ENABLED: '0', GOOS: os, GOARCH: arch },
          maxBuffer: 4 * 1024 * 1024,
        },
      )
      console.log(`已构建 MCP：${platform}/${cpu}`)
    }),
  )
  for (const result of results) if (result.status === 'rejected') throw result.reason
}
const { stdout } = await run(
  'npm',
  ['pack', '--ignore-scripts', '--json', '--pack-destination', join(root, 'dist')],
  {
    cwd: destination,
    env: { ...process.env, npm_config_cache: join(root, '.cache/npm') },
    maxBuffer: 4 * 1024 * 1024,
  },
)
const filename = `cookietap-${version.version}.tgz`
if (JSON.parse(stdout)[0].filename !== filename) throw new Error('npm 安装包版本与项目版本不一致')
console.log(`npm 包已生成：dist/${filename}`)
