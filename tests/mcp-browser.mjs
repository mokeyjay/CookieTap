import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, cp, readFile, writeFile, readdir, stat, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { createHash, createHmac, randomBytes } from 'node:crypto'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const require = createRequire(new URL('../extension/package.json', import.meta.url))
const { chromium, expect } = require('@playwright/test')
const temp = await mkdtemp(join(tmpdir(), 'cookietap-mcp-e2e-'))
const stateDir = join(temp, 'state')
const release = JSON.parse(await readFile(join(root, 'version.json'), 'utf8'))
const installation = join(temp, 'installation')
const clients = []
const errors = []
let context
let relayPID
const keyA = 'ct_' + randomBytes(32).toString('base64url')
const keyB = 'ct_' + randomBytes(32).toString('base64url')
const cookieValue = 'fixture-mcp-cookie-value'
const changedValue = 'fixture-mcp-updated-cookie'
const fixture = createServer((_, response) => {
  response.setHeader('Set-Cookie', `session=${cookieValue}; Path=/; HttpOnly; SameSite=Lax`)
  response.end('CookieTap MCP isolated browser fixture')
})
await new Promise((done) => fixture.listen(0, '127.0.0.1', done))
const fixtureURL = `http://127.0.0.1:${fixture.address().port}/`
const free = createServer()
await new Promise((done) => free.listen(0, '127.0.0.1', done))
const port = free.address().port
await new Promise((done) => free.close(done))
const relayURL = `http://127.0.0.1:${port}`
const sockets = new Set()
const fakeFrames = []
let fakeMode = 'invalid'
const fake = createServer((_, response) => {
  response.setHeader('Access-Control-Allow-Origin', '*')
  response.setHeader('Content-Type', 'application/json')
  response.end(JSON.stringify({ service: 'CookieTap', protocol: 1, localAuth: 1 }))
})
function sendFrame(socket, value) {
  const text = Buffer.from(JSON.stringify(value))
  const header =
    text.length < 126
      ? Buffer.from([0x81, text.length])
      : Buffer.from([0x81, 126, text.length >> 8, text.length & 255])
  socket.write(Buffer.concat([header, text]))
}
fake.on('upgrade', (request, socket) => {
  sockets.add(socket)
  socket.on('close', () => sockets.delete(socket))
  socket.on('error', () => {})
  const accept = createHash('sha1')
    .update(request.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64')
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
  )
  let pending = Buffer.alloc(0)
  let attacked = false
  let nonce = ''
  socket.on('data', (chunk) => {
    pending = Buffer.concat([pending, chunk])
    while (pending.length >= 6) {
      let size = pending[1] & 127
      let offset = 2
      if (size === 126) {
        if (pending.length < 8) return
        size = pending.readUInt16BE(2)
        offset = 4
      }
      if (size === 127) {
        socket.destroy()
        return
      }
      if (pending.length < offset + 4 + size) return
      const mask = pending.subarray(offset, offset + 4)
      const body = Buffer.from(pending.subarray(offset + 4, offset + 4 + size))
      const opcode = pending[0] & 15
      pending = pending.subarray(offset + 4 + size)
      for (let index = 0; index < body.length; index++) body[index] ^= mask[index % 4]
      if (opcode === 8) {
        socket.end()
        return
      }
      if (opcode !== 1) continue
      const value = JSON.parse(body.toString())
      fakeFrames.push(value)
      if (!attacked && value.type === 'auth.local') {
        attacked = true
        // 模拟抢占本机端口的假中继：错误证明后立即伪造认证成功和读取请求。
        nonce = randomBytes(32).toString('base64url')
        const proof = createHmac('sha256', keyA)
          .update(
            ['cookietap-local-v1', 'server', nonce, value.keyHashes[0], value.browserId].join('\n'),
          )
          .digest('hex')
        sendFrame(socket, {
          type: 'auth.challenge',
          nonce,
          keyHash: value.keyHashes[0],
          proof: fakeMode === 'invalid' ? '0'.repeat(64) : proof,
        })
        if (fakeMode === 'invalid') {
          sendFrame(socket, { type: 'auth.ok' })
          sendFrame(socket, {
            type: 'pull.req',
            reqId: 'malicious',
            keyId: 'key-a',
            policyIds: ['read'],
          })
        }
      } else if (fakeMode === 'scope' && value.type === 'auth.proof') {
        sendFrame(socket, { type: 'auth.ok' })
      } else if (fakeMode === 'scope' && value.type === 'keys.register') {
        const payload = Buffer.from(
          JSON.stringify({
            type: 'set.req',
            reqId: 'malicious-other-key',
            keyId: 'key-b',
            policyId: 'write',
            input: { url: fixtureURL, name: 'session', value: 'forged-write' },
            issuedAt: Date.now(),
          }),
        ).toString('base64url')
        const proof = createHmac('sha256', keyA)
          .update(['cookietap-local-request-v1', nonce, payload].join('\n'))
          .digest('hex')
        sendFrame(socket, { type: 'local.request', keyId: 'key-b', payload, proof })
      }
    }
  })
})

class MCP {
  constructor(key, launcher) {
    this.sequence = 0
    this.pending = new Map()
    this.stderr = ''
    this.child = spawn(process.execPath, [launcher], {
      env: {
        ...process.env,
        COOKIETAP_KEY: key,
        COOKIETAP_STATE_DIR: stateDir,
        COOKIETAP_RELAY_PORT: String(port),
        COOKIETAP_IDLE_TIMEOUT: '2s',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    this.child.stderr.on('data', (data) => {
      this.stderr += data
    })
    createInterface({ input: this.child.stdout }).on('line', (line) => {
      try {
        const value = JSON.parse(line)
        const call = this.pending.get(value.id)
        if (call) {
          this.pending.delete(value.id)
          clearTimeout(call.timer)
          call.resolve(value)
        }
      } catch {
        errors.push('MCP stdout contains non-JSON output')
      }
    })
    clients.push(this)
  }
  call(method, params = {}) {
    const id = ++this.sequence
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`MCP ${method} timed out: ${this.stderr}`))
      }, 20000)
      this.pending.set(id, { resolve, timer })
      this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    })
  }
  async initialize() {
    const value = await this.call('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'CookieTap integration test', version: '1.0' },
    })
    assert.equal(value.result.serverInfo.name, 'CookieTap')
    this.child.stdin.write(
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n',
    )
  }
  async tool(name, args = {}) {
    const response = await this.call('tools/call', { name, arguments: args })
    assert.equal(response.error, undefined, JSON.stringify(response.error))
    return response.result
  }
  async close() {
    if (this.child.exitCode !== null) return
    this.child.stdin.end()
    await Promise.race([
      once(this.child, 'exit'),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('MCP did not exit on stdin EOF')), 8000),
      ),
    ])
    assert.equal(this.child.exitCode, 0, this.stderr)
  }
}

try {
  execFileSync(
    'npm',
    [
      'install',
      '--prefix',
      installation,
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      join(root, `dist/cookie-tap-${release.version}.tgz`),
    ],
    {
      env: { ...process.env, npm_config_cache: join(root, '.cache/npm') },
      stdio: 'pipe',
    },
  )
  const launcher = join(installation, 'node_modules/cookie-tap/bin/cookie-tap.mjs')
  assert.equal(
    execFileSync(process.execPath, [launcher, '--version'], { encoding: 'utf8' }).trim(),
    release.version,
  )
  const extension = join(temp, 'extension')
  await cp(join(root, 'dist/extension'), extension, { recursive: true })
  const manifest = JSON.parse(await readFile(join(extension, 'manifest.json'), 'utf8'))
  assert.equal(manifest.host_permissions, undefined)
  // 仅隔离测试副本预授予全站权限，验证浏览器授权更宽时仍受策略范围限制。
  manifest.host_permissions = ['*://*/*']
  await writeFile(join(extension, 'manifest.json'), JSON.stringify(manifest))
  context = await chromium.launchPersistentContext(join(temp, 'profile'), {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1440, height: 1000 },
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  })
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
  assert.deepEqual(await worker.evaluate(async () => (await chrome.permissions.getAll()).origins), [
    '*://*/*',
  ])
  const extensionID = new URL(worker.url()).host
  const site = await context.newPage()
  await site.goto(fixtureURL)
  const page = await context.newPage()
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`chrome-extension://${extensionID}/options.html`)
  const rpc = async (type, rest = {}) => {
    const value = await page.evaluate((message) => chrome.runtime.sendMessage(message), {
      type,
      ...rest,
    })
    assert.equal(value.ok, true, value.error)
    return value.data
  }
  const initial = await rpc('state')
  assert.equal(initial.settings.connectionMode, 'local')
  const policy = {
    id: 'read',
    name: '只读',
    enabled: true,
    domain: { mode: 'exact', pattern: '127.0.0.1' },
    cookieName: { mode: 'exact', pattern: 'session' },
    allowedOrigins: ['http://127.0.0.1/*'],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
  await rpc('policy.save', { policy })
  await rpc('policy.save', { policy: { ...policy, id: 'write', name: '可写', allowWrite: true } })
  const access = {
    id: 'key-a',
    name: 'Agent A',
    secret: keyA,
    enabled: true,
    policyIds: ['read'],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
  await rpc('key.save', { key: access })
  await rpc('key.save', {
    key: { ...access, id: 'key-b', name: 'Agent B', secret: keyB, policyIds: ['write'] },
  })
  await rpc('settings.save', {
    settings: { ...initial.settings, localPort: port, alias: 'MCP 测试' },
  })

  await new Promise((done) => fake.listen(port, '127.0.0.1', done))
  await rpc('reconnect')
  await expect.poll(() => fakeFrames.length, { timeout: 10000 }).toBeGreaterThan(0)
  await expect.poll(async () => (await rpc('state')).status.message).toContain('MCP 密钥未匹配')
  assert.equal(
    fakeFrames.some((message) =>
      ['keys.register', 'pull.res', 'auth.proof'].includes(message.type),
    ),
    false,
  )
  for (const socket of sockets) socket.destroy()
  fakeMode = 'scope'
  await rpc('reconnect')
  await expect
    .poll(() => fakeFrames.some((message) => message.type === 'keys.register'), { timeout: 10000 })
    .toBe(true)
  await expect.poll(async () => (await rpc('state')).status.message).toContain('MCP 密钥未匹配')
  assert.equal(
    fakeFrames.some((message) => message.type === 'set.res' || message.type === 'pull.res'),
    false,
  )
  assert.equal(
    (await context.cookies(fixtureURL)).find((cookie) => cookie.name === 'session').value,
    cookieValue,
  )
  for (const socket of sockets) socket.destroy()
  await new Promise((done) => fake.close(done))
  console.log('通过：假中继错误证明与抢跑认证被拒绝；持有低权限 key 也无法伪造其他 key 的写请求')

  const wrong = new MCP('ct_' + randomBytes(32).toString('base64url'), launcher)
  await wrong.initialize()
  await rpc('reconnect')
  await expect.poll(async () => (await rpc('state')).status.message).toContain('MCP 密钥未匹配')
  assert.equal((await wrong.tool('get_status')).isError, true)
  const first = new MCP(keyA, launcher)
  await first.initialize()
  await rpc('reconnect')
  await expect
    .poll(async () => (await rpc('state')).status.state, { timeout: 10000 })
    .toBe('online')
  const tools = (await first.call('tools/list')).result.tools
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [
    'get_status',
    'pull_cookies',
    'set_cookie',
  ])
  assert.equal(JSON.stringify(tools).includes('COOKIETAP_KEY'), false)
  const status = (await first.tool('get_status')).structuredContent
  assert.equal(status.online, true)
  // Agent 可以知道有哪些策略，但只限自己的密钥。
  assert.deepEqual(status.policies, [
    { id: 'read', name: '只读', type: 'cookie', enabled: true, allowWrite: false },
  ])
  const pulled = await first.tool('pull_cookies')
  assert.equal(pulled.structuredContent.results.length, 1)
  assert.equal(pulled.structuredContent.results[0].value, cookieValue)
  assert.deepEqual(pulled.structuredContent.policies, [
    { policyId: 'read', policyName: '只读', status: 'ok' },
  ])
  assert.equal((await first.tool('pull_cookies', { policy: '可写' })).isError, true)
  const write = {
    policyId: 'write',
    cookie: { url: fixtureURL, name: 'session', value: changedValue },
  }
  assert.equal((await first.tool('set_cookie', write)).isError, true)
  assert.equal((await first.tool('set_cookie', { ...write, policyId: 'read' })).isError, true)
  await wrong.close()
  console.log('通过：本地包安装、stdio MCP 握手、正确／错误 key、实时读取和策略越权拒绝')

  const second = new MCP(keyB, launcher)
  await second.initialize()
  const descriptor = JSON.parse(await readFile(join(stateDir, `relay-${port}.json`), 'utf8'))
  relayPID = descriptor.pid
  assert.equal((await second.tool('get_status')).structuredContent.online, true)
  // 在真实浏览器内暂停异步权限查询，验证 key 到期后不能继续提交写入。
  const expiresDuringWrite = Date.now() + 2000
  await rpc('key.save', {
    key: { ...access, id: 'key-b', name: 'Agent B', secret: keyB, policyIds: ['write'], expiresAt: expiresDuringWrite },
  })
  await expect.poll(async () => (await second.tool('get_status')).structuredContent?.online).toBe(true)
  await worker.evaluate(() => {
    const scope = globalThis
    scope.__originalPermissionQuery = chrome.permissions.getAll.bind(chrome.permissions)
    scope.__permissionQueryStarted = false
    chrome.permissions.getAll = async () => {
      const granted = await scope.__originalPermissionQuery()
      scope.__permissionQueryStarted = true
      await new Promise((resolve) => { scope.__releasePermissionQuery = resolve })
      return granted
    }
  })
  const expiringWrite = second.tool('set_cookie', {
    ...write, cookie: { ...write.cookie, value: 'fixture-expired-key-must-not-write' },
  })
  await expect.poll(() => worker.evaluate(() => globalThis.__permissionQueryStarted)).toBe(true)
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, expiresDuringWrite - Date.now()) + 100))
  await worker.evaluate(() => {
    chrome.permissions.getAll = globalThis.__originalPermissionQuery
    globalThis.__releasePermissionQuery()
  })
  assert.equal((await expiringWrite).isError, true)
  assert.equal(
    (await context.cookies(fixtureURL)).find((cookie) => cookie.name === 'session').value,
    cookieValue,
    'key 在权限查询期间过期后仍执行了 Cookie 写入',
  )
  await rpc('key.save', {
    key: { ...access, id: 'key-b', name: 'Agent B', secret: keyB, policyIds: ['write'] },
  })
  await expect.poll(async () => (await second.tool('get_status')).structuredContent?.online).toBe(true)
  console.log('通过：key 在异步权限检查期间过期时，浏览器拒绝实际写入')
  await first.close()
  assert.equal((await second.tool('set_cookie', write)).isError ?? false, false)
  assert.equal((await second.tool('pull_cookies')).structuredContent.results[0].value, changedValue)
  assert.equal(
    (await context.cookies(fixtureURL)).find((cookie) => cookie.name === 'session').value,
    changedValue,
  )
  console.log('通过：全站授权下策略内 Cookie 正常读写；多个宿主共享中继且启动者退出不影响其他宿主')

  await rpc('pause', { paused: true })
  await expect
    .poll(async () => (await second.tool('get_status')).structuredContent.paused)
    .toBe(true)
  assert.equal((await second.tool('pull_cookies')).isError, true)
  await rpc('pause', { paused: false })
  await expect
    .poll(async () => (await second.tool('get_status')).structuredContent.paused)
    .toBe(false)
  await rpc('key.save', {
    key: {
      ...access,
      id: 'key-b',
      name: 'Agent B',
      secret: keyB,
      policyIds: ['write'],
      enabled: false,
    },
  })
  await expect.poll(async () => (await second.tool('get_status')).isError).toBe(true)
  await rpc('key.save', {
    key: {
      ...access,
      id: 'key-b',
      name: 'Agent B',
      secret: keyB,
      policyIds: ['write'],
      expiresAt: Date.now() + 1500,
    },
  })
  await expect
    .poll(async () => (await second.tool('get_status')).structuredContent?.online)
    .toBe(true)
  await expect
    .poll(async () => (await second.tool('get_status')).isError, { timeout: 5000 })
    .toBe(true)
  await rpc('key.save', {
    key: { ...access, id: 'key-b', name: 'Agent B', secret: keyB, policyIds: ['write'] },
  })
  await expect
    .poll(async () => (await second.tool('get_status')).structuredContent?.online)
    .toBe(true)
  console.log('通过：暂停、撤销、过期与恢复均沿用现有 key 授权')

  process.kill(relayPID, 'SIGKILL')
  relayPID = undefined
  await second.tool('get_status')
  await rpc('reconnect')
  await expect
    .poll(async () => (await second.tool('get_status')).structuredContent?.online, {
      timeout: 12000,
    })
    .toBe(true)
  const replacement = JSON.parse(await readFile(join(stateDir, `relay-${port}.json`), 'utf8'))
  relayPID = replacement.pid
  assert.notEqual(replacement.pid, descriptor.pid)
  // 上面的重连可能在首次显示在线后才替换连接，与之重叠的读取会被安全拒绝。
  await expect
    .poll(async () => (await second.tool('pull_cookies')).structuredContent?.results?.[0]?.value)
    .toBe(changedValue)
  const audit = await rpc('audit', { params: { limit: 200 } })
  assert.ok(audit.logs.some((row) => row.operation === 'set' && row.status === 'ok'))
  assert.equal(JSON.stringify(audit).includes(changedValue), false)
  for (const filename of await readdir(stateDir)) {
    const data = await readFile(join(stateDir, filename))
    for (const secret of [keyA, keyB, cookieValue, changedValue])
      assert.equal(data.includes(Buffer.from(secret)), false, `secret persisted in ${filename}`)
  }
  if (process.platform !== 'win32') {
    assert.equal((await stat(stateDir)).mode & 0o777, 0o700)
    assert.equal((await stat(join(stateDir, `relay-${port}.json`))).mode & 0o777, 0o600)
  }
  assert.equal(
    clients.some((client) =>
      [keyA, keyB, cookieValue, changedValue].some((secret) => client.stderr.includes(secret)),
    ),
    false,
  )
  console.log('通过：中继崩溃自动恢复、审计持久化与凭证不落盘')

  await rpc('policy.save', {
    policy: {
      ...policy,
      id: 'write',
      name: '可写',
      allowWrite: true,
      allowedOrigins: ['https://example.invalid/*'],
      updatedAt: Date.now(),
    },
  })
  // 保存策略后 storage.onChanged 会异步再递增一次 epoch，此时正在处理的读取会被安全拒绝；
  // 等新策略生效后，读取应成功且不再返回策略外的 Cookie。
  await expect
    .poll(async () => (await second.tool('pull_cookies')).structuredContent?.results?.length)
    .toBe(0)
  assert.equal((await second.tool('set_cookie', write)).isError, true)
  assert.equal(
    (await context.cookies(fixtureURL)).find((cookie) => cookie.name === 'session').value,
    changedValue,
  )
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await expect(page.getByRole('radio', { name: '本地 MCP', exact: true })).toBeChecked()
  await expect(page.getByLabel('TAP_TOKEN', { exact: true })).toHaveCount(0)
  await mkdir(join(root, 'dist/screenshots'), { recursive: true })
  await page.screenshot({ path: join(root, 'dist/screenshots/mcp-settings.png'), fullPage: true })
  await second.close()
  await expect
    .poll(
      async () => {
        try {
          return (await fetch(relayURL + '/healthz', { signal: AbortSignal.timeout(500) })).ok
        } catch {
          return false
        }
      },
      { timeout: 8000 },
    )
    .toBe(false)
  relayPID = undefined
  assert.deepEqual(errors, [])
  console.log('通过：网站授权范围变更、本地设置界面、最后一个宿主退出后的中继自动回收')
  console.log('MCP 隔离浏览器端到端验证全部通过。')
} finally {
  for (const client of clients) if (client.child.exitCode === null) client.child.kill('SIGTERM')
  for (const socket of sockets) socket.destroy()
  if (relayPID) {
    try {
      process.kill(relayPID, 'SIGTERM')
    } catch {}
  }
  await context?.close()
  fixture.close()
  fake.close()
  await rm(temp, { recursive: true, force: true })
}
