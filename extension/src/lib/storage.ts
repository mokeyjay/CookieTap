import { validatePolicy } from './engine'
import { defaultBrowserAlias } from './browser'
import { WAITING_FOR_AGENT } from './local-mcp'
import type { AccessKey, AppState, Policy, RuntimeStatus, Settings } from './types'

export const offline: RuntimeStatus = {
  state: 'offline',
  message: WAITING_FOR_AGENT,
  registered: 0,
}
let initializing: Promise<Settings> | undefined
export async function settings(): Promise<Settings> {
  if (initializing) return initializing
  initializing = (async () => {
    const data = await chrome.storage.local.get('settings')
    if (data.settings) {
      const saved = data.settings as Settings
      // 旧版占位别名更新为浏览器信息，用户自定义别名保持原样。
      if (!saved.alias.trim() || saved.alias === '我的浏览器') {
        const updated = { ...saved, alias: await defaultBrowserAlias() }
        await chrome.storage.local.set({ settings: updated })
        return updated
      }
      return saved
    }
    const initial: Settings = {
      connectionMode: 'local',
      localPort: 17877,
      serverUrl: '',
      token: '',
      browserId: crypto.randomUUID(),
      alias: await defaultBrowserAlias(),
      paused: false,
    }
    await chrome.storage.local.set({ settings: initial })
    return initial
  })().finally(() => {
    initializing = undefined
  })
  return initializing
}
export async function state(): Promise<AppState> {
  const config = await settings()
  const [local, session] = await Promise.all([
    chrome.storage.local.get(null),
    chrome.storage.session.get('status'),
  ])
  return {
    settings: config,
    policies: Object.entries(local)
      .filter(([key]) => key.startsWith('policy:'))
      .map(([, value]) => value as Policy)
      .sort((a, b) => b.updatedAt - a.updatedAt),
    keys: Object.entries(local)
      .filter(([key]) => key.startsWith('key:'))
      .map(([, value]) => value as AccessKey)
      .sort((a, b) => b.updatedAt - a.updatedAt),
    status: (session.status as RuntimeStatus) ?? offline,
  }
}
export function serverAddress(input: string): string {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    throw new Error('服务端地址无效，请使用 http(s):// 或 ws(s)://')
  }
  if (
    !['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !['/', '/ws/client', ''].includes(url.pathname)
  )
    throw new Error('请填写服务端根地址，不要包含账号、参数或额外路径')
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (!local && !['https:', 'wss:'].includes(url.protocol))
    throw new Error('远程服务端必须使用 HTTPS 或 WSS')
  url.protocol = url.protocol === 'https:' || url.protocol === 'wss:' ? 'wss:' : 'ws:'
  url.pathname = '/ws/client'
  return url.toString()
}
export function httpAddress(input: string): string {
  const url = new URL(serverAddress(input))
  url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:'
  url.pathname = ''
  return url.origin
}
export function newSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return (
    'ct_' +
    btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
  )
}
export async function hashSecret(secret: string): Promise<string> {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('')
}
export async function savePolicy(policy: Policy): Promise<void> {
  validatePolicy(policy)
  const current = await state()
  if (!current.policies.some((p) => p.id === policy.id) && current.policies.length >= 128)
    throw new Error('最多保存 128 条策略')
  await chrome.storage.local.set({ ['policy:' + policy.id]: policy })
}
export async function saveKey(key: AccessKey): Promise<void> {
  const current = await state()
  if (
    !key.name.trim() ||
    key.name.length > 128 ||
    !/^ct_[A-Za-z0-9_-]{43}$/.test(key.secret) ||
    !key.policyIds.length ||
    key.policyIds.length > 64 ||
    new Set(key.policyIds).size !== key.policyIds.length ||
    key.policyIds.some((id) => !current.policies.some((p) => p.id === id))
  )
    throw new Error('请填写密钥名称，并绑定 1–64 条现有策略')
  if (
    key.expiresAt !== undefined &&
    (!Number.isFinite(key.expiresAt) ||
      (key.expiresAt <= Date.now() &&
        key.expiresAt !== current.keys.find((k) => k.id === key.id)?.expiresAt))
  )
    throw new Error('过期时间必须晚于当前时间')
  if (!current.keys.some((k) => k.id === key.id) && current.keys.length >= 256)
    throw new Error('最多保存 256 个密钥')
  await chrome.storage.local.set({ ['key:' + key.id]: key })
}
