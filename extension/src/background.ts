import { cookieAttributes, evaluateWithStatus, ResultLimitError } from './lib/engine'
import { CookieWriteError, prepareCookieWrite } from './lib/cookie-write'
import { maskPreviewValue } from './lib/preview'
import { APP_VERSION } from './lib/version'
import { normalizeAuditLog } from './lib/audit-log'
import { appendAuditLog, auditLimit, queryAuditLogs, setAuditLimit } from './lib/audit-store'
import {
  activeKeys,
  connectionAddress,
  connectionMode,
  DEFAULT_RELAY_PORT,
  KEY_MISMATCH,
  localProof,
  localRequestProof,
  needsAttention,
  WAITING_FOR_AGENT,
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
import type {
  AppState,
  Cookie,
  Policy,
  PolicyStatus,
  PullResult,
  RuntimeStatus,
  SetCookieInput,
} from './lib/types'

let ws: WebSocket | undefined
let authenticatedSocket: WebSocket | undefined
let fingerprint = ''
let epoch = 0
let serial = 0
let retry = 1000
// 本地中继随 Agent 启停，需短间隔探测，否则 Agent 首次调用会早于扩展连接。
const LOCAL_RETRY_LIMIT = 5000
const SERVER_RETRY_LIMIT = 30000
let retryLimit = LOCAL_RETRY_LIMIT
let localMode = true
let reconnectTimer: ReturnType<typeof setTimeout> | undefined
let heartbeat: ReturnType<typeof setInterval> | undefined
let currentSync = Promise.resolve()
let authFailed = false
let localConnectionNonce = ''
// 最近一次写入的状态；后台重启后从会话存储恢复。
let lastStatus: RuntimeStatus | undefined
// 用户主动保存设置或重新连接时，才显示“连接中”。
let announceConnecting = true
const status = async (value: RuntimeStatus) => {
  if (value.state === 'connecting') {
    // 自动重试期间保留原有提示，避免页面与图标在错误和“连接中”之间反复闪动。
    if (
      !announceConnecting &&
      lastStatus &&
      ['offline', 'error', 'auth_error'].includes(lastStatus.state)
    )
      return
  } else announceConnecting = false
  if (JSON.stringify(value) === JSON.stringify(lastStatus)) return
  lastStatus = value
  await chrome.storage.session.set({ status: value })
  const suffix = needsAttention(value, localMode) ? '-alert' : ''
  await chrome.action.setIcon({
    path: { 16: `/icon16${suffix}.png`, 32: `/icon32${suffix}.png` },
  })
}
function send(message: unknown, socket = ws) {
  if (socket?.readyState !== WebSocket.OPEN) throw new Error('尚未连接服务端')
  socket.send(JSON.stringify(message))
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
              disabled: !p.enabled,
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
  reconnectTimer = setTimeout(
    () => {
      reconnectTimer = undefined
      reconcile()
    },
    Math.min(retry, retryLimit),
  )
  retry = Math.min(retry * 2, retryLimit)
}
function reconcile() {
  currentSync = currentSync.then(sync).catch(async () => {
    await status({ state: 'error', registered: 0, message: '连接异常，请检查设置或服务状态' })
    scheduleRetry()
  })
}
async function sync() {
  if (!lastStatus) {
    const saved = (await chrome.storage.session.get('status')).status as RuntimeStatus | undefined
    if (saved && !lastStatus) {
      lastStatus = saved
      announceConnecting = false
    }
  }
  const snapshot = await state()
  const config = snapshot.settings
  const local = connectionMode(config) === 'local'
  localMode = local
  retryLimit = local ? LOCAL_RETRY_LIMIT : SERVER_RETRY_LIMIT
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
    clearTimeout(reconnectTimer)
    reconnectTimer = undefined
    clearInterval(heartbeat)
  }
  if (!local && (!config.serverUrl || !config.token)) {
    await status({ state: 'unconfigured', registered: 0, message: '请先配置服务端连接' })
    return
  }
  if (authFailed) return
  if (ws?.readyState === WebSocket.OPEN) {
    if (authenticatedSocket === ws) await register(snapshot, ws)
    return
  }
  if (ws?.readyState === WebSocket.CONNECTING) return
  const checking = epoch
  await status({ state: 'connecting', registered: 0, message: '正在检查服务…' })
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
        ? '目标地址不是兼容的 CookieTap 服务，请检查地址、端口和版本，正在重试…'
        : local
          ? WAITING_FOR_AGENT
          : '无法连接服务端，请检查地址、端口和服务是否已启动，正在重试…',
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
  void status({ state: 'connecting', registered: 0, message: '正在连接…' })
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
    if (event.code === 1008 && event.reason === 'INVALID_TAP_TOKEN') {
      authFailed = true
      void status({
        state: 'auth_error',
        registered: 0,
        message: 'TAP_TOKEN 错误或已失效，请检查后重连',
      })
    }
    if (!authFailed) {
      void status({
        state: 'offline',
        registered: 0,
        message: localAuthError
          ? KEY_MISMATCH
          : authTimedOut
            ? '认证超时，请检查服务端地址和版本，正在重试…'
            : authenticated
              ? '连接已断开，正在重试…'
              : '无法连接服务端，请检查地址、端口和服务是否已启动，正在重试…',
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
        message: 'TAP_TOKEN 错误或已失效，请检查后重连',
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
    if (message.type === 'audit.append') {
      // 调用记录由中继生成，扩展统一保存在本地，与连接方式无关。
      const row = normalizeAuditLog(message.log, local ? 'local' : 'server')
      if (row) void appendAuditLog(row).catch(() => undefined)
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
        message: errors.length ? '密钥注册失败，请检查策略绑定或重复密钥' : '已连接，等待调用',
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
async function readCookies(): Promise<Cookie[]> {
  let cookies: chrome.cookies.Cookie[]
  try {
    // 空 partitionKey 同时返回普通 Cookie 与分区（CHIPS）Cookie。
    cookies = await chrome.cookies.getAll({ partitionKey: {} })
  } catch {
    // Chrome 119 之前不支持 partitionKey 参数。
    cookies = await chrome.cookies.getAll({})
  }
  // 普通 Cookie 在前，只取第一条结果的调用方不受分区 Cookie 影响。
  return cookies.sort((a, b) => Number(!!a.partitionKey) - Number(!!b.partitionKey))
}
async function runPolicies(
  policies: Policy[],
): Promise<{ results: PullResult[]; statuses: PolicyStatus[] }> {
  if (!policies.length) return { results: [], statuses: [] }
  const permission = await chrome.permissions.getAll()
  const origins = permission.origins ?? []
  const unauthorized = new Set<string>()
  await Promise.all(
    policies.map(async (policy) => {
      if (!(await chrome.permissions.contains({ origins: policy.allowedOrigins })))
        unauthorized.add(policy.id)
    }),
  )
  const cookies = origins.length ? await readCookies() : []
  const { results, statuses } = evaluateWithStatus(policies, cookies, origins, unauthorized)
  if (new TextEncoder().encode(JSON.stringify(results)).length > 1024 * 1024)
    throw new ResultLimitError('命中结果超过 1MB，请缩小策略范围')
  return { results, statuses }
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
    const { results, statuses } = await runPolicies(
      snapshot.policies.filter((p) => ids.includes(p.id)),
    )
    // 读取期间密钥可能到期，交付结果前复核状态。
    if (key.expiresAt && key.expiresAt <= Date.now()) {
      error('INVALID_KEY')
      return
    }
    if (started !== epoch || ws !== socket) {
      // 旧结果一律丢弃；按最新状态说明原因，策略修改后可直接重试。
      const latest = await state()
      const valid = activeKeys(latest.keys).some(
        (item) => item.id === key.id && item.secret === key.secret,
      )
      error(latest.settings.paused ? 'BROWSER_PAUSED' : valid ? 'BROWSER_CHANGED' : 'INVALID_KEY')
      return
    }
    send({ type: 'pull.res', reqId: message.reqId, results, policies: statuses }, socket)
  } catch (reason) {
    error(reason instanceof ResultLimitError ? 'RESULT_LIMIT' : 'READ_FAILED')
  }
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
          throw new Error('连接配置无效')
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
          throw new Error('连接配置无效')
        epoch++
        authFailed = false
        announceConnecting = true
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
        const { results, statuses } = await runPolicies([{ ...message.policy, enabled: true }])
        // 在后台完成脱敏，管理页只能收到首尾片段。
        return {
          results: results.map((item) => ({ ...item, value: maskPreviewValue(item.value) })),
          status: statuses[0].status,
        }
      }
      case 'cookies.list': {
        const snapshot = await state()
        if (snapshot.settings.paused) throw new Error('请先恢复当前浏览器，再测试策略')
        const { id, name, domain, allowedOrigins } = message.policy as Policy
        const { results } = await runPolicies([
          { id, name, domain, allowedOrigins, enabled: true, createdAt: 0, updatedAt: 0 },
        ])
        // 供界面勾选名称，不返回任何 Cookie 值。
        const names = new Map<string, Set<string>>()
        for (const item of results)
          names.set(item.name, (names.get(item.name) ?? new Set()).add(item.domain))
        return [...names]
          .map(([name, domains]) => ({ name, domains: [...domains].sort() }))
          .sort((a, b) => a.name.localeCompare(b.name))
      }
      case 'audit':
        return queryAuditLogs(message.params ?? {})
      case 'audit.limit.get':
        return auditLimit()
      case 'audit.limit.set':
        await setAuditLimit(message.limit)
        return true
      case 'reconnect':
        authFailed = false
        announceConnecting = true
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
