import { evaluate } from './lib/engine'
import { cookieAttributes } from './lib/engine'
import { CookieWriteError, prepareCookieWrite } from './lib/cookie-write'
import { maskPreviewValue } from './lib/preview'
import { APP_VERSION } from './lib/version'
import {
  activeKeys,
  connectionAddress,
  connectionMode,
  DEFAULT_RELAY_PORT,
  localProof,
  localRequestProof,
} from './lib/local-mcp'
import {
  hashSecret,
  httpAddress,
  saveKey,
  savePolicy,
  serverAddress,
  settings,
  state,
} from './lib/storage'
import type { AppState, Policy, PullResult, RuntimeStatus, SetCookieInput } from './lib/types'

let ws: WebSocket | undefined
let authenticatedSocket: WebSocket | undefined
let fingerprint = ''
let epoch = 0
let serial = 0
let retry = 1000
let reconnectTimer: ReturnType<typeof setTimeout> | undefined
let heartbeat: ReturnType<typeof setInterval> | undefined
let currentSync = Promise.resolve()
let authFailed = false
let localConnectionNonce = ''
const queries = new Map<
  string,
  {
    resolve: (data: unknown) => void
    reject: (error: Error) => void
    timer: ReturnType<typeof setTimeout>
  }
>()
const status = async (value: RuntimeStatus) => {
  await chrome.storage.session.set({ status: value })
  await chrome.action.setBadgeText({
    text: value.state === 'online' ? '' : value.state === 'auth_error' ? '!' : '·',
  })
  await chrome.action.setBadgeBackgroundColor({ color: '#42623a' })
}
function send(message: unknown, socket = ws) {
  if (socket?.readyState !== WebSocket.OPEN) throw new Error('浏览器尚未连接服务端')
  socket.send(JSON.stringify(message))
}
function failQueries() {
  for (const pending of queries.values()) {
    clearTimeout(pending.timer)
    pending.reject(new Error('连接已中断'))
  }
  queries.clear()
}
async function register(snapshot: AppState, socket: WebSocket) {
  const before = epoch
  const nonce = connectionMode(snapshot.settings) === 'local' ? localConnectionNonce : ''
  const keys = await Promise.all(
    snapshot.keys
      .filter((key) => key.enabled && (!key.expiresAt || key.expiresAt > Date.now()))
      .map(async (key) => {
        const hash = await hashSecret(key.secret)
        return {
          keyId: key.id,
          keyHash: hash,
          ...(nonce
            ? {
                localProof: await localProof(
                  key.secret,
                  'registration',
                  nonce,
                  hash + ':' + key.id,
                  snapshot.settings.browserId,
                ),
              }
            : {}),
          name: key.name,
          expiresAt: key.expiresAt,
          policySummary: key.policyIds
            .map((id) => snapshot.policies.find((p) => p.id === id))
            .filter((p): p is Policy => !!p)
            .map((p) => ({
              id: p.id,
              name: p.name,
              isJsonExtract: !!p.jsonExtract,
              allowWrite: !!p.allowWrite,
              updatedAt: p.updatedAt,
            })),
        }
      }),
  )
  if (before !== epoch || socket !== ws) return
  send(
    { type: 'browser.state', reqId: crypto.randomUUID(), paused: snapshot.settings.paused },
    socket,
  )
  send(
    {
      type: 'keys.register',
      reqId: crypto.randomUUID(),
      keys: keys.filter((key) => key.policySummary.length),
    },
    socket,
  )
}
function scheduleRetry() {
  if (authFailed || reconnectTimer) return
  reconnectTimer = setTimeout(() => {
    reconnectTimer = undefined
    reconcile()
  }, retry)
  retry = Math.min(retry * 2, 30000)
}
function reconcile() {
  currentSync = currentSync.then(sync).catch(async () => {
    await status({ state: 'error', registered: 0, message: '连接配置或服务端通信异常，请检查设置' })
    scheduleRetry()
  })
}
async function sync() {
  const snapshot = await state()
  const config = snapshot.settings
  const local = connectionMode(config) === 'local'
  const address = connectionAddress(config)
  const next = [local, address, config.token, config.browserId, config.alias].join('\n')
  if (next !== fingerprint) {
    fingerprint = next
    authFailed = false
    localConnectionNonce = ''
    epoch++
    const old = ws
    ws = undefined
    authenticatedSocket = undefined
    old?.close()
    failQueries()
    clearTimeout(reconnectTimer)
    reconnectTimer = undefined
    clearInterval(heartbeat)
  }
  if (!local && (!config.serverUrl || !config.token)) {
    await status({ state: 'unconfigured', registered: 0, message: '请先连接你的 CookieTap 服务端' })
    return
  }
  if (authFailed) return
  if (ws?.readyState === WebSocket.OPEN) {
    if (authenticatedSocket === ws) await register(snapshot, ws)
    return
  }
  if (ws?.readyState === WebSocket.CONNECTING) return
  const checking = epoch
  await status({ state: 'connecting', registered: 0, message: '正在检查服务端…' })
  let reached = false
  try {
    const response = await fetch(httpAddress(address) + '/healthz', {
      cache: 'no-store',
      credentials: 'omit',
      signal: AbortSignal.timeout(2000),
    })
    reached = true
    const health = await response.json()
    if (
      !response.ok ||
      health.service !== 'CookieTap' ||
      health.protocol !== 1 ||
      (local && health.localAuth !== 1)
    )
      throw new Error('INCOMPATIBLE_SERVER')
  } catch {
    if (checking !== epoch) return
    await status({
      state: reached ? 'error' : 'offline',
      registered: 0,
      message: reached
        ? '目标地址不是兼容的 CookieTap 服务，请检查地址、端口和版本；正在重试…'
        : local
          ? '等待 Agent 启动 CookieTap MCP'
          : '无法连接服务端，请检查地址、端口和服务是否已启动；正在重试…',
    })
    scheduleRetry()
    return
  }
  if (checking !== epoch) return
  const localKeys = local
    ? await Promise.all(
        activeKeys(snapshot.keys).map(async (key) => ({ key, hash: await hashSecret(key.secret) })),
      )
    : []
  if (checking !== epoch) return
  const socket = new WebSocket(serverAddress(address))
  ws = socket
  const connection = ++serial
  let authenticated = false
  let challengeReceived = false
  let localVerified = false
  let localNonce = ''
  const localRequests = new Map<string, number>()
  let localAuthError = false
  let authTimedOut = false
  // 必须先同步安装 WS 回调；本地握手可能早于异步 storage 写入完成。
  void status({ state: 'connecting', registered: 0, message: '正在连接服务端…' })
  const authTimeout = setTimeout(() => {
    if (ws === socket && socket.readyState !== WebSocket.CLOSED) {
      authTimedOut = true
      socket.close()
    }
  }, 8000)
  socket.onopen = () =>
    send(
      {
        type: local ? 'auth.local' : 'auth',
        ...(local ? { keyHashes: localKeys.map((item) => item.hash) } : { token: config.token }),
        browserId: config.browserId,
        browserAlias: config.alias,
        version: APP_VERSION,
        paused: config.paused,
      },
      socket,
    )
  socket.onmessage = (event) => {
    if (ws !== socket || connection !== serial) return
    void handle(event.data, socket).catch(() => {
      if (socket === ws) socket.close()
    })
  }
  socket.onerror = () => {
    /* 详细网络错误可能包含地址或凭证，不输出到控制台。 */
  }
  socket.onclose = (event) => {
    clearTimeout(authTimeout)
    if (ws !== socket) return
    epoch++
    ws = undefined
    authenticatedSocket = undefined
    localConnectionNonce = ''
    clearInterval(heartbeat)
    failQueries()
    if (event.code === 1008 && event.reason === 'INVALID_TAP_TOKEN') {
      authFailed = true
      void status({
        state: 'auth_error',
        registered: 0,
        message: 'TAP_TOKEN 错误或已失效，请检查后重新连接',
      })
    }
    if (!authFailed) {
      void status({
        state: 'offline',
        registered: 0,
        message: localAuthError
          ? 'MCP 密钥未匹配，请确认 Agent 配置了本浏览器中启用的 key'
          : authTimedOut
            ? '服务端认证超时，请检查服务端地址和版本；正在重试…'
            : authenticated
              ? '服务端连接已断开，正在重试…'
              : '无法连接服务端，请检查地址、端口和服务是否已启动；正在重试…',
      })
      scheduleRetry()
    }
  }
  async function handle(raw: string, active: WebSocket) {
    const message = JSON.parse(raw)
    if (message.type === 'auth.challenge' && local && !authenticated && !challengeReceived) {
      challengeReceived = true
      const matched = localKeys.find((item) => item.hash === message.keyHash)
      if (
        !matched ||
        !/^[A-Za-z0-9_-]{43}$/.test(message.nonce ?? '') ||
        !/^[a-f0-9]{64}$/.test(message.proof ?? '') ||
        (await localProof(
          matched.key.secret,
          'server',
          message.nonce,
          matched.hash,
          config.browserId,
        )) !== message.proof
      ) {
        localAuthError = true
        active.close()
        return
      }
      if (ws !== active || checking !== epoch) {
        active.close()
        return
      }
      localVerified = true
      localNonce = message.nonce
      localConnectionNonce = message.nonce
      send(
        {
          type: 'auth.proof',
          proof: await localProof(
            matched.key.secret,
            'browser',
            message.nonce,
            matched.hash,
            config.browserId,
          ),
        },
        active,
      )
      return
    }
    if (message.type === 'auth.err') {
      clearTimeout(authTimeout)
      if (local) {
        localAuthError = true
        active.close()
        return
      }
      authFailed = true
      await status({
        state: 'auth_error',
        registered: 0,
        message: 'TAP_TOKEN 错误或已失效，请检查后重新连接',
      })
      active.close()
      return
    }
    if (message.type === 'auth.ok') {
      if (local && !localVerified) {
        localAuthError = true
        active.close()
        return
      }
      authenticated = true
      authenticatedSocket = active
      clearTimeout(authTimeout)
      retry = 1000
      clearInterval(heartbeat)
      heartbeat = setInterval(() => {
        if (ws === active && active.readyState === WebSocket.OPEN) send({ type: 'ping' }, active)
      }, 20000)
      await register(await state(), active)
      return
    }
    if (!authenticated) {
      active.close()
      return
    }
    if (local && message.type === 'local.request') {
      const before = epoch
      const snapshot = await state()
      const key = activeKeys(snapshot.keys).find((key) => key.id === message.keyId)
      if (
        !key ||
        typeof message.payload !== 'string' ||
        message.payload.length > 128 * 1024 ||
        !/^[A-Za-z0-9_-]+$/.test(message.payload) ||
        !/^[a-f0-9]{64}$/.test(message.proof ?? '') ||
        (await localRequestProof(key.secret, localNonce, message.payload)) !== message.proof
      ) {
        localAuthError = true
        active.close()
        return
      }
      if (before !== epoch || ws !== active) return
      const bytes = Uint8Array.from(
        atob(message.payload.replace(/-/g, '+').replace(/_/g, '/')),
        (character) => character.charCodeAt(0),
      )
      const signed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
      const now = Date.now()
      for (const [id, time] of localRequests) if (time < now - 60000) localRequests.delete(id)
      if (
        signed.keyId !== key.id ||
        !['pull.req', 'set.req'].includes(signed.type) ||
        typeof signed.reqId !== 'string' ||
        signed.reqId.length > 128 ||
        !Number.isSafeInteger(signed.issuedAt) ||
        signed.issuedAt < now - 60000 ||
        signed.issuedAt > now + 5000 ||
        localRequests.has(signed.reqId) ||
        localRequests.size >= 4096
      ) {
        active.close()
        return
      }
      localRequests.set(signed.reqId, signed.issuedAt)
      if (signed.type === 'pull.req') await pull(signed, active)
      else await setCookie(signed, active)
      return
    }
    if (local && ['pull.req', 'set.req'].includes(message.type)) {
      localAuthError = true
      active.close()
      return
    }
    if (message.type === 'keys.registered') {
      const errors: string[] = message.errors ?? []
      await status({
        state: errors.length ? 'error' : 'online',
        registered: message.acceptedKeyHashes?.length ?? 0,
        message: errors.length
          ? '密钥注册失败，请检查绑定或重复密钥'
          : '浏览器已连接，等待按需拉取',
        lastConnected: Date.now(),
      })
      return
    }
    if (message.type === 'pull.req') {
      await pull(message, active)
      return
    }
    if (message.type === 'set.req') {
      await setCookie(message, active)
      return
    }
    if (message.type === 'audit.res') {
      const pending = queries.get(message.reqId)
      if (pending) {
        clearTimeout(pending.timer)
        queries.delete(message.reqId)
        if (message.error) pending.reject(new Error('审计日志查询失败'))
        else pending.resolve(message)
      }
      return
    }
  }
}
async function setCookie(
  message: { reqId: string; keyId: string; policyId: string; input: SetCookieInput },
  socket: WebSocket,
) {
  const before = epoch
  const reply = (body: Record<string, unknown>) => {
    if (ws === socket && socket.readyState === WebSocket.OPEN)
      send({ type: 'set.res', reqId: message.reqId, ...body }, socket)
  }
  try {
    const snapshot = await state()
    if (snapshot.settings.paused) throw new CookieWriteError('BROWSER_PAUSED')
    const key = snapshot.keys.find((key) => key.id === message.keyId)
    if (!key?.enabled || (key.expiresAt && key.expiresAt <= Date.now()))
      throw new CookieWriteError('INVALID_KEY')
    const policy = snapshot.policies.find(
      (policy) => policy.id === message.policyId && key.policyIds.includes(policy.id),
    )
    if (!policy) throw new CookieWriteError('POLICY_DENIED')
    const granted = await chrome.permissions.getAll()
    const { details } = prepareCookieWrite(policy, message.input, granted.origins ?? [])
    if (before !== epoch || ws !== socket) throw new CookieWriteError('BROWSER_CHANGED')
    // 异步权限查询期间密钥可能到期，写入前必须复核状态。
    if (!key.enabled || (key.expiresAt && key.expiresAt <= Date.now()))
      throw new CookieWriteError('INVALID_KEY')
    const cookie = await chrome.cookies.set(details)
    if (!cookie) throw new CookieWriteError('SET_FAILED')
    reply({ cookie: { ...cookie, ...cookieAttributes(cookie) } })
  } catch (error) {
    reply({ error: { code: error instanceof CookieWriteError ? error.code : 'SET_FAILED' } })
  }
}
async function runPolicies(policies: Policy[]): Promise<PullResult[]> {
  if (!policies.length) return []
  const permission = await chrome.permissions.getAll()
  const origins = permission.origins ?? []
  if (!origins.length) return []
  const cookies = await chrome.cookies.getAll({})
  const results = evaluate(policies, cookies, origins)
  if (new TextEncoder().encode(JSON.stringify(results)).length > 1024 * 1024)
    throw new Error('命中结果超过 1MB，请缩小策略范围')
  return results
}
async function pull(
  message: { reqId: string; keyId: string; policyIds?: string[] },
  socket: WebSocket,
) {
  const started = epoch
  const error = (code: string) => {
    if (ws === socket && socket.readyState === WebSocket.OPEN)
      send({ type: 'pull.res', reqId: message.reqId, error: { code }, results: [] }, socket)
  }
  try {
    const snapshot = await state()
    const key = snapshot.keys.find((k) => k.id === message.keyId)
    if (snapshot.settings.paused) {
      error('BROWSER_PAUSED')
      return
    }
    if (!key?.enabled || (key.expiresAt && key.expiresAt <= Date.now())) {
      error('INVALID_KEY')
      return
    }
    const ids = message.policyIds ?? key.policyIds
    if (ids.some((id) => !key.policyIds.includes(id))) {
      error('INVALID_KEY')
      return
    }
    const results = await runPolicies(snapshot.policies.filter((p) => ids.includes(p.id)))
    // 读取期间密钥可能到期，交付结果前复核状态。
    if (
      started !== epoch ||
      ws !== socket ||
      !key.enabled ||
      (key.expiresAt && key.expiresAt <= Date.now())
    ) {
      error('INVALID_KEY')
      return
    }
    send({ type: 'pull.res', reqId: message.reqId, results }, socket)
  } catch {
    error('READ_FAILED')
  }
}
async function audit(params: Record<string, unknown>) {
  const reqId = crypto.randomUUID()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      queries.delete(reqId)
      reject(new Error('日志查询超时'))
    }, 5000)
    queries.set(reqId, { resolve, reject, timer })
    try {
      send({ type: 'audit.query', ...params, reqId })
    } catch (error) {
      clearTimeout(timer)
      queries.delete(reqId)
      reject(error)
    }
  })
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL('')))
    return false
  void (async () => {
    switch (message.type) {
      case 'state':
        return state()
      case 'settings.save': {
        const current = await settings()
        const config = message.settings
        const mode = connectionMode(config)
        const localPort = config.localPort ?? DEFAULT_RELAY_PORT
        if (
          !['local', 'server'].includes(mode) ||
          !Number.isInteger(localPort) ||
          localPort < 1 ||
          localPort > 65535
        )
          throw new Error('连接信息无效')
        if (mode === 'server') {
          serverAddress(config.serverUrl)
          if (!config.token?.trim()) throw new Error('请填写 TAP_TOKEN')
        }
        if (
          typeof config.alias !== 'string' ||
          config.alias.length > 128 ||
          typeof config.token !== 'string' ||
          config.token.length > 1024
        )
          throw new Error('连接信息无效')
        epoch++
        authFailed = false
        fingerprint = ''
        await chrome.storage.local.set({
          settings: {
            ...current,
            connectionMode: mode,
            localPort,
            serverUrl: config.serverUrl.trim(),
            token: config.token.trim(),
            alias: config.alias.trim(),
            paused: current.paused,
          },
        })
        reconcile()
        return true
      }
      case 'pause': {
        const current = await settings()
        epoch++
        await chrome.storage.local.set({ settings: { ...current, paused: !!message.paused } })
        return true
      }
      case 'policy.save':
        epoch++
        await savePolicy(message.policy)
        return true
      case 'policy.delete': {
        epoch++
        const snapshot = await state()
        const updates: Record<string, unknown> = {}
        for (const key of snapshot.keys.filter((k) => k.policyIds.includes(message.id))) {
          const policyIds = key.policyIds.filter((id) => id !== message.id)
          updates['key:' + key.id] = {
            ...key,
            policyIds,
            enabled: key.enabled && policyIds.length > 0,
            updatedAt: Date.now(),
          }
        }
        if (Object.keys(updates).length) await chrome.storage.local.set(updates)
        await chrome.storage.local.remove('policy:' + message.id)
        return true
      }
      case 'key.save':
        epoch++
        await saveKey(message.key)
        return true
      case 'key.delete':
        epoch++
        await chrome.storage.local.remove('key:' + message.id)
        return true
      case 'preview': {
        const snapshot = await state()
        if (snapshot.settings.paused) throw new Error('请先恢复当前浏览器，再测试策略')
        const results = await runPolicies([{ ...message.policy, enabled: true }])
        // 在后台完成脱敏，管理页只能收到首尾片段。
        return results.map((item) => ({
          ...item,
          value: maskPreviewValue(item.value),
        }))
      }
      case 'audit':
        return audit(message.params ?? {})
      case 'reconnect':
        authFailed = false
        fingerprint = ''
        reconcile()
        return true
      default:
        throw new Error('未知操作')
    }
  })()
    .then((data) => respond({ ok: true, data }))
    .catch((error) =>
      respond({ ok: false, error: error instanceof Error ? error.message : '操作失败' }),
    )
  return true
})
chrome.storage.onChanged.addListener((changes, area) => {
  if (
    area === 'local' &&
    Object.keys(changes).some(
      (key) => key === 'settings' || key.startsWith('policy:') || key.startsWith('key:'),
    )
  ) {
    epoch++
    reconcile()
  }
})
chrome.permissions.onRemoved.addListener(() => {
  epoch++
})
chrome.permissions.onAdded.addListener(() => {
  epoch++
})
chrome.runtime.onStartup.addListener(reconcile)
chrome.runtime.onInstalled.addListener(() => {
  void chrome.alarms.create('connection-watch', { periodInMinutes: 1 })
  reconcile()
})
chrome.alarms.onAlarm.addListener((alarm) => {
  if (
    alarm.name === 'connection-watch' &&
    !authFailed &&
    (!ws || ws.readyState === WebSocket.CLOSED)
  )
    reconcile()
})
void chrome.alarms.create('connection-watch', { periodInMinutes: 1 })
reconcile()
