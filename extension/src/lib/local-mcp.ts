import type { AccessKey, RuntimeStatus, Settings } from './types'

export const WAITING_FOR_AGENT = '等待 Agent 启动 CookieTap MCP'
export const KEY_MISMATCH = 'MCP 密钥未匹配，请确认 Agent 配置了本浏览器中已启用的密钥'
export const DEFAULT_RELAY_PORT = 17877

export function connectionMode(config: Settings): 'local' | 'server' {
  return config.connectionMode ?? (config.serverUrl && config.token ? 'server' : 'local')
}

/**
 * 是否需要用户处理，决定工具栏图标是否显示红点。本地中继随 Agent 启停，断开属于正常待机；
 * 密钥未匹配也可能只是 Agent 正在使用另一个浏览器，仅在状态标签中提示。
 */
export function needsAttention(status: RuntimeStatus, local: boolean): boolean {
  if (status.state === 'offline') return !local
  return ['unconfigured', 'auth_error', 'error'].includes(status.state)
}

export function connectionAddress(config: Settings): string {
  return connectionMode(config) === 'local'
    ? `http://127.0.0.1:${config.localPort ?? DEFAULT_RELAY_PORT}`
    : config.serverUrl
}

export function mcpConfig(key: string, port = DEFAULT_RELAY_PORT): string {
  return JSON.stringify(
    {
      mcpServers: {
        'cookie-tap': {
          command: 'cookie-tap',
          args: [],
          env: {
            COOKIETAP_KEY: key,
            ...(port === DEFAULT_RELAY_PORT ? {} : { COOKIETAP_RELAY_PORT: String(port) }),
          },
        },
      },
    },
    null,
    2,
  )
}

export function activeKeys(keys: AccessKey[]): AccessKey[] {
  return keys.filter(
    (key) =>
      key.enabled && key.policyIds.length > 0 && (!key.expiresAt || key.expiresAt > Date.now()),
  )
}

export async function localProof(
  key: string,
  role: 'server' | 'browser' | 'registration',
  nonce: string,
  hash: string,
  browserId: string,
): Promise<string> {
  return hmacHex(key, ['cookietap-local-v1', role, nonce, hash, browserId].join('\n'))
}

export async function localRequestProof(
  key: string,
  nonce: string,
  payload: string,
): Promise<string> {
  return hmacHex(key, ['cookietap-local-request-v1', nonce, payload].join('\n'))
}

async function hmacHex(key: string, text: string): Promise<string> {
  const encoder = new TextEncoder()
  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', material, encoder.encode(text))
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  )
}
