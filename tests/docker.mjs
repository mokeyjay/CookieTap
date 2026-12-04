import { spawnSync } from 'node:child_process'
import { randomBytes, createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const release = JSON.parse(readFileSync(new URL('../version.json', import.meta.url), 'utf8'))
const suffix = randomBytes(5).toString('hex')
const name = 'cookietap-test-' + suffix,
  volume = name + '-audit'
const token = 'tap_' + randomBytes(32).toString('base64url'),
  secret = 'ct_' + randomBytes(32).toString('base64url')
const hash = createHash('sha256').update(secret).digest('hex')
const docker = (...args) => {
  const child = spawnSync('docker', args, {
    encoding: 'utf8',
    env: { ...process.env, TAP_TOKEN: token },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  if (child.status !== 0) throw new Error(child.stderr || child.stdout || 'Docker 命令失败')
  return (args[0] === 'logs' ? child.stdout + child.stderr : child.stdout).trim()
}
let socket
async function health(base) {
  let last = ''
  for (let i = 0; i < 150; i++) {
    try {
      const response = await fetch(base + '/healthz', { signal: AbortSignal.timeout(1000) })
      if (response.status === 200) return
      last = String(response.status)
    } catch (error) {
      last = error.message + ' ' + error.cause?.code
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('Docker 服务未就绪：' + base + ' ' + last)
}
async function connect(base) {
  const ws = new WebSocket(base.replace(/^http/, 'ws') + '/ws/client')
  socket = ws
  const queue = []
  const waiters = []
  ws.addEventListener('message', (event) => {
    const m = JSON.parse(event.data)
    if (m.type === 'pull.req') {
      ws.send(
        JSON.stringify({
          type: 'pull.res',
          reqId: m.reqId,
          results: [
            {
              policyId: 'p1',
              type: 'json_extract',
              name: 'fixture',
              domain: 'example.com',
              path: '/',
              value: [{ key: 'a', value: 'docker-test-value' }],
            },
          ],
        }),
      )
      return
    }
    const at = waiters.findIndex((w) => w.type === m.type)
    if (at >= 0) {
      const waiter = waiters.splice(at, 1)[0]
      clearTimeout(waiter.timer)
      waiter.resolve(m)
    } else queue.push(m)
  })
  const next = (type) => {
    const at = queue.findIndex((m) => m.type === type)
    if (at >= 0) return Promise.resolve(queue.splice(at, 1)[0])
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Docker WS 响应超时')), 3000)
      waiters.push({ type, resolve, timer })
    })
  }
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true })
    ws.addEventListener('error', reject, { once: true })
  })
  ws.send(
    JSON.stringify({
      type: 'auth',
      token,
      browserId: 'docker-browser',
      browserAlias: 'Docker 测试',
    }),
  )
  await next('auth.ok')
  ws.send(
    JSON.stringify({
      type: 'keys.register',
      keys: [
        {
          keyId: 'k1',
          keyHash: hash,
          policySummary: [{ id: 'p1', name: 'Docker 测试', isJsonExtract: true, updatedAt: 1 }],
        },
      ],
    }),
  )
  assert.deepEqual((await next('keys.registered')).errors, [])
  return { ws, next }
}
try {
  assert.equal(docker('run', '--rm', 'cookietap:local', 'version'), release.version)
  docker('volume', 'create', volume)
  docker(
    'run',
    '-d',
    '--name',
    name,
    '--read-only',
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges:true',
    '-e',
    'TAP_TOKEN',
    '-e',
    'TAP_AUDIT_DB=/data/audit.db',
    '--mount',
    `type=volume,source=${volume},target=/data`,
    '-p',
    '127.0.0.1::8787',
    'cookietap:local',
  )
  const address = () =>
    'http://127.0.0.1:' +
    docker(
      'inspect',
      '--format',
      '{{(index (index .NetworkSettings.Ports "8787/tcp") 0).HostPort}}',
      name,
    )
  let base = address()
  await health(base)
  let client = await connect(base)
  const response = await fetch(base + '/api/v1/pull', {
    headers: { Authorization: 'Bearer ' + secret },
  })
  const result = await response.json()
  assert.equal(response.status, 200)
  assert.equal(result.results.length, 1)
  assert(Array.isArray(result.results[0].value))
  docker('exec', name, '/cookietap', 'healthcheck')
  assert.equal(docker('inspect', '--format', '{{.Config.User}}', name), '65532:65532')
  client.ws.close()
  docker('restart', name)
  base = address()
  await health(base)
  assert.equal(
    (await fetch(base + '/api/v1/status', { headers: { Authorization: 'Bearer ' + secret } }))
      .status,
    401,
  )
  client = await connect(base)
  client.ws.send(JSON.stringify({ type: 'audit.query', reqId: 'history', limit: 50 }))
  const history = await client.next('audit.res')
  assert(history.total >= 1)
  assert(!JSON.stringify(history).includes('docker-test-value'))
  assert(!JSON.stringify(history).includes(secret))
  console.log(
    'Docker 验收通过：scratch 单文件、非 root、只读根目录、真实 WS/HTTP、健康检查、SQLite 卷重启保留、无原值审计。',
  )
} catch (error) {
  try {
    console.error(
      '容器状态：' +
        docker(
          'inspect',
          '--format',
          '{{.State.Status}} / {{.State.ExitCode}} / {{.State.Error}}',
          name,
        ),
    )
    console.error('容器日志：' + docker('logs', name))
  } catch {}
  throw error
} finally {
  socket?.close()
  try {
    docker('rm', '-f', name)
  } catch {}
  try {
    docker('volume', 'rm', volume)
  } catch {}
}
