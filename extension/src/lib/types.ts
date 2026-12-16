export type JsonValue =
  null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }
export type MatchMode = 'exact' | 'prefix' | 'suffix' | 'contains' | 'regex'
export interface MatchRule {
  mode: MatchMode
  pattern: string
  caseSensitive?: boolean
}
export interface Policy {
  id: string
  name: string
  enabled: boolean
  allowWrite?: boolean
  domain: MatchRule
  allowedOrigins: string[]
  path?: MatchRule
  cookieName?: MatchRule
  cookieValue?: MatchRule
  jsonExtract?: {
    decode?: 'none' | 'url' | 'base64' | 'url+base64'
    jsonPath: string
    valueMatch?: MatchRule
  }
  createdAt: number
  updatedAt: number
}
export interface AccessKey {
  id: string
  name: string
  secret: string
  policyIds: string[]
  enabled: boolean
  expiresAt?: number
  createdAt: number
  updatedAt: number
}
export interface Settings {
  connectionMode?: 'local' | 'server'
  localPort?: number
  serverUrl: string
  token: string
  browserId: string
  alias: string
  paused: boolean
}
export interface PullResult {
  policyId: string
  policyName: string
  type: 'cookie' | 'json_extract'
  name: string
  domain: string
  path: string
  value: JsonValue
  expirationDate: number | null
  size: number
  httpOnly: boolean
  secure: boolean
  session: boolean
  hostOnly: boolean
  sameSite: string
  storeId?: string
}
export type AuditSource = 'local' | 'server'
export interface AuditLog {
  id: number
  timestamp: number
  browserAlias?: string
  keyHash?: string
  keyName?: string
  matchedPolicies: string[]
  returnedCookies: string[]
  callerIp: string
  userAgent: string
  status: string
  latencyMs: number
  operation?: 'pull' | 'set'
  /** 记录来自本机 MCP 中继还是远程服务；旧记录可能缺失。 */
  source?: AuditSource
}
export interface RuntimeStatus {
  state: 'unconfigured' | 'connecting' | 'online' | 'offline' | 'auth_error' | 'error'
  message: string
  registered: number
  lastConnected?: number
}
export interface AppState {
  settings: Settings
  policies: Policy[]
  keys: AccessKey[]
  status: RuntimeStatus
}
export interface Cookie {
  name: string
  value: string
  domain: string
  path: string
  secure?: boolean
  storeId?: string
  expirationDate?: number
  httpOnly?: boolean
  session?: boolean
  hostOnly?: boolean
  sameSite?: chrome.cookies.Cookie['sameSite']
}

export interface SetCookieInput {
  url: string
  name: string
  value: string
  domain?: string
  path?: string
  secure?: boolean
  httpOnly?: boolean
  sameSite?: chrome.cookies.Cookie['sameSite']
  expirationDate?: number
}
