import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, stat, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const temp = await mkdtemp(join(tmpdir(), 'cookietap-start-'))
const data = join(temp, 'runtime data')
const socket = createServer()
await new Promise((resolve) => socket.listen(0, '127.0.0.1', resolve))
const address = '127.0.0.1:' + socket.address().port
await new Promise((resolve) => socket.close(resolve))
let child
async function stop() {
  if (child && child.exitCode === null) {
    const exited = once(child, 'exit')
    child.kill('SIGTERM')
    const [code] = await exited
    assert.equal(code, 0)
  }
}
async function launch(token, args = ['--port', address.split(':')[1]]) {
  const env = { ...process.env, COOKIETAP_DATA_DIR: data, TAP_LISTEN: '127.0.0.1:1' }
  delete env.TAP_TOKEN
  delete env.TAP_AUDIT_DB
  if (token) env.TAP_TOKEN = token
  child = spawn(join(root, 'start.sh'), args, {
    cwd: tmpdir(),
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout.on('data', (chunk) => {
    output += chunk
  })
  child.stderr.on('data', () => {})
  for (let i = 0; i < 200; i++) {
    if (child.exitCode !== null) throw new Error('启动脚本提前退出')
    try {
      const response = await fetch('http://' + address + '/healthz', {
        signal: AbortSignal.timeout(300),
      })
      if (response.ok) return output
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('启动脚本健康检查超时')
}
async function authenticate(token) {
  const ws = new WebSocket('ws://' + address + '/ws/client')
  try {
    await once(ws, 'open')
    const response = once(ws, 'message')
    ws.send(
      JSON.stringify({
        type: 'auth',
        token,
        browserId: 'start-script-test',
        browserAlias: '启动脚本验证',
      }),
    )
    const [event] = await response
    assert.equal(JSON.parse(event.data).type, 'auth.ok')
  } finally {
    ws.close()
  }
}
try {
  const first = await launch()
  assert(first.includes('http://' + address))
  const tokenFile = join(data, 'tap-token')
  const token = (await readFile(tokenFile, 'utf8')).trim()
  assert.match(token, /^tap_[A-Za-z0-9_-]{43}$/)
  assert(first.includes(token))
  assert.equal((await stat(tokenFile)).mode & 0o777, 0o600)
  assert((await stat(join(data, 'audit.db'))).isFile())
  await authenticate(token)
  await stop()
  const second = await launch(undefined, [address.split(':')[1]])
  assert(second.includes(token))
  await authenticate(token)
  await stop()
  const override = 'tap_start-script-explicit-token'
  await launch(override, ['--port=' + address.split(':')[1]])
  await authenticate(override)
  assert.equal((await readFile(tokenFile, 'utf8')).trim(), token)
  await stop()
  const blocker = createServer()
  await new Promise((resolve) =>
    blocker.listen(Number(address.split(':')[1]), '127.0.0.1', resolve),
  )
  try {
    const env = { ...process.env, COOKIETAP_DATA_DIR: data, TAP_LISTEN: address }
    delete env.TAP_TOKEN
    delete env.TAP_AUDIT_DB
    const conflict = spawn(join(root, 'start.sh'), [], { env, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    conflict.stdout.on('data', (chunk) => {
      output += chunk
    })
    conflict.stderr.on('data', (chunk) => {
      output += chunk
    })
    const [code] = await once(conflict, 'exit')
    assert.equal(code, 1)
    assert(output.includes('已被占用'))
    assert(output.includes('TAP_LISTEN=127.0.0.1:8788'))
    assert(!output.includes('CookieTap 已启动'))
  } finally {
    await new Promise((resolve) => blocker.close(resolve))
  }
  console.log(
    '启动脚本验收通过：异地启动、路径空格、密码复用、环境覆盖、SQLite、正常停止和端口占用提示。',
  )
} finally {
  await stop()
  await rm(temp, { recursive: true, force: true })
}
