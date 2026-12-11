import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const { version } = JSON.parse(await readFile(join(root, 'version.json'), 'utf8'))
const tarball = `cookie-tap-${version}.tgz`
const expected = (await readFile(join(root, 'dist/SHA256SUMS'), 'utf8'))
  .split('\n')
  .find((line) => line.endsWith(`  ${tarball}`))
assert(expected, '校验清单缺少 MCP 安装包，请先运行 make release')
assert.equal(
  createHash('sha256')
    .update(await readFile(join(root, 'dist', tarball)))
    .digest('hex'),
  expected.split('  ')[0],
  'MCP 安装包的 SHA-256 与校验清单不一致',
)
const temp = await mkdtemp(join(tmpdir(), 'cookietap-mcp-smoke-'))
const state = join(temp, 'state')
const key = 'ct_' + randomBytes(32).toString('base64url')
const clients = []
let relayPID

async function waitUntil(check, message) {
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    if (await check()) return
    await delay(100)
  }
  throw new Error(message)
}

class MCP {
  constructor(launcher, port, native = false) {
    this.pending = new Map()
    this.sequence = 0
    this.stderr = ''
    this.child = spawn(native ? launcher : process.execPath, native ? [] : [launcher], {
      env: {
        ...process.env,
        COOKIETAP_KEY: key,
        COOKIETAP_STATE_DIR: state,
        COOKIETAP_RELAY_PORT: String(port),
        COOKIETAP_IDLE_TIMEOUT: '2s',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    this.exited = once(this.child, 'exit')
    this.child.stderr.on('data', (data) => {
      this.stderr += data
    })
    this.child.on('exit', () => {
      for (const call of this.pending.values()) {
        clearTimeout(call.timer)
        call.reject(new Error(`MCP 提前退出：${this.stderr}`))
      }
      this.pending.clear()
    })
    createInterface({ input: this.child.stdout }).on('line', (line) => {
      const value = JSON.parse(line)
      const call = this.pending.get(value.id)
      if (!call) return
      this.pending.delete(value.id)
      clearTimeout(call.timer)
      call.resolve(value)
    })
    clients.push(this)
  }
  call(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.sequence
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`MCP ${method} 超时：${this.stderr}`))
      }, 15000)
      this.pending.set(id, { resolve, reject, timer })
      this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    })
  }
  async initialize() {
    const response = await this.call('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'CookieTap cross-platform smoke', version: '1.0' },
    })
    assert.equal(response.error, undefined)
    assert.equal(response.result.serverInfo.name, 'CookieTap')
    assert.equal(response.result.serverInfo.version, version)
    this.child.stdin.write(
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n',
    )
  }
  async status() {
    const response = await this.call('tools/call', { name: 'get_status', arguments: {} })
    assert.equal(response.error, undefined)
    // 不启动浏览器；虚构密钥应被正确拒绝，同时验证原生程序能访问共享中继。
    assert.equal(response.result.isError, true)
    assert(
      response.result.content.some(
        (item) => item.type === 'text' && item.text.includes('INVALID_KEY'),
      ),
    )
  }
  async close() {
    if (this.child.exitCode !== null || this.child.signalCode !== null) return
    this.child.stdin.end()
    await waitUntil(
      () => this.child.exitCode !== null || this.child.signalCode !== null,
      'MCP 未在 stdin EOF 后退出',
    )
    const [code] = await this.exited
    assert.equal(code, 0, this.stderr)
  }
}

async function checkRelayChildren(parents, relayPID) {
  if (process.platform === 'win32') return
  const parentPIDs = new Set(parents.map((client) => client.child.pid))
  // 保持 MCP 父进程存活，避免父进程退出后由系统代为回收僵尸而掩盖问题。
  await waitUntil(() => {
    const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,stat='], { encoding: 'utf8' })
      .trim()
      .split('\n')
      .map((line) => line.trim().split(/\s+/))
      .filter(([, parent]) => parentPIDs.has(Number(parent)))
    return rows.length === 1 && Number(rows[0][0]) === relayPID && !rows[0][2].startsWith('Z')
  }, '并发启动或重启后出现未回收的 relay 子进程')
}

try {
  // 通过 Node 执行 npm CLI，避免 Windows 的 npm.cmd 需要 shell 转义。
  const npmCLI =
    process.platform === 'win32'
      ? join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')
      : await realpath(join(dirname(process.execPath), 'npm'))
  execFileSync(
    process.execPath,
    [
      npmCLI,
      'install',
      '--prefix',
      join(temp, 'installation'),
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      join(root, 'dist', tarball),
    ],
    {
      env: { ...process.env, npm_config_cache: join(root, '.cache/npm') },
      stdio: 'pipe',
    },
  )
  const installed = join(temp, 'installation/node_modules/cookie-tap')
  const packageInfo = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'))
  assert.equal(packageInfo.name, 'cookie-tap')
  assert.equal(packageInfo.version, version)
  // 比较许可正文，兼容 Windows 工作区或编辑器使用 CRLF 的情况。
  assert.equal(
    (await readFile(join(installed, 'LICENSE'), 'utf8')).replaceAll('\r\n', '\n'),
    (await readFile(join(root, 'LICENSE'), 'utf8')).replaceAll('\r\n', '\n'),
  )
  assert.deepEqual(packageInfo.bin, { 'cookie-tap': 'bin/cookie-tap.mjs' })
  const launcher = join(installed, 'bin/cookie-tap.mjs')
  assert.equal(
    execFileSync(process.execPath, [launcher, '--version'], { encoding: 'utf8' }).trim(),
    version,
  )
  const socket = createServer()
  await new Promise((resolve) => socket.listen(0, '127.0.0.1', resolve))
  const port = socket.address().port
  await new Promise((resolve) => socket.close(resolve))
  const controlFile = join(state, `relay-${port}.json`)
  const first = new MCP(launcher, port)
  await first.initialize()
  const discovery = await first.call('tools/list')
  assert.deepEqual(discovery.result.tools.map((tool) => tool.name).sort(), [
    'get_status',
    'pull_cookies',
    'set_cookie',
  ])
  await first.status()
  relayPID = JSON.parse(await readFile(controlFile, 'utf8')).pid
  const second = new MCP(launcher, port)
  await second.initialize()
  assert.equal(JSON.parse(await readFile(controlFile, 'utf8')).pid, relayPID)
  await first.close()
  await second.status()
  await second.close()
  await waitUntil(async () => {
    try {
      await readFile(controlFile)
      return false
    } catch (error) {
      if (error.code === 'ENOENT') return true
      throw error
    }
  }, '最后一个 MCP 退出后，共享中继未自动回收')
  relayPID = undefined

  const executable = join(
    installed,
    'native',
    `${process.platform}-${process.arch}`,
    `cookie-tap${process.platform === 'win32' ? '.exe' : ''}`,
  )
  // 直接并发启动原生入口，减少 Node 启动时间差，覆盖端口抢占失败的子进程回收。
  const concurrent = Array.from({ length: 12 }, () => new MCP(executable, port, true))
  await Promise.all(concurrent.map((client) => client.initialize()))
  relayPID = JSON.parse(await readFile(controlFile, 'utf8')).pid
  await Promise.all(concurrent.map((client) => client.status()))
  await checkRelayChildren(concurrent, relayPID)

  const previousRelay = relayPID
  process.kill(previousRelay, 'SIGKILL')
  await waitUntil(async () => {
    const current = JSON.parse(await readFile(controlFile, 'utf8'))
    if (current.pid !== previousRelay) return true
    try {
      await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(500) })
      return false
    } catch {
      return true
    }
  }, '旧中继未在终止信号后退出')
  await Promise.all(concurrent.map((client) => client.status()))
  relayPID = JSON.parse(await readFile(controlFile, 'utf8')).pid
  assert.notEqual(relayPID, previousRelay, '中继被终止后未重新启动')
  await checkRelayChildren(concurrent, relayPID)
  await Promise.all(concurrent.map((client) => client.close()))
  await waitUntil(async () => {
    try {
      await readFile(controlFile)
      return false
    } catch (error) {
      if (error.code === 'ENOENT') return true
      throw error
    }
  }, '并发 MCP 全部退出后，共享中继未自动回收')
  relayPID = undefined
  console.log(
    `MCP 冒烟检查通过（${process.platform}/${process.arch}）：包校验、安装与署名许可、stdio、工具发现、共享中继、12 个并发客户端、崩溃恢复和自动退出。`,
  )
} finally {
  for (const client of clients) {
    if (client.child.exitCode === null && client.child.signalCode === null) {
      client.child.kill('SIGTERM')
      await client.exited
    }
  }
  if (relayPID) {
    try {
      process.kill(relayPID, 'SIGTERM')
    } catch {}
  }
  // Windows 可能稍晚释放原生程序或 SQLite 的句柄。
  await rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
}
