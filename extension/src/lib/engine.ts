import { RE2JS } from 're2js'
import { compileJSONPath, JSONPathLimitError } from './jsonpath'
import { parseHostPermission } from './host-permissions'
import type { Cookie, JsonValue, MatchRule, Policy, PolicyStatus, PullResult } from './types'

export const modes = {
  contains: '包含',
  prefix: '前缀',
  suffix: '后缀',
  exact: '精确',
  regex: '正则',
} as const
export const domainModes = {
  site: '网站及子域名',
  host: '仅这个域名',
  ...modes,
} as const
export const nameModes = { list: '指定名称', ...modes } as const

/** 把用户输入（可含协议、路径、前导点）规范为主机名；无效时返回空字符串。 */
export function normalizeHost(input: string): string {
  const text = input.trim().replace(/^\*?\.+/, '')
  if (!text) return ''
  try {
    const url = new URL(text.includes('://') ? text : 'http://' + text)
    const host = url.hostname.replace(/^\*?\.+/, '')
    return /^(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[::1\])$/.test(host) ? host : ''
  } catch {
    return ''
  }
}
const isLocalHost = (host: string) =>
  host === 'localhost' || host === '[::1]' || /^\d+(?:\.\d+){3}$/.test(host)
/** 单段名称（如 com）作为“网站及子域名”会覆盖整个顶级域，只允许用于“仅这个域名”。 */
function ruleHost(rule: MatchRule): string {
  const host = normalizeHost(rule.pattern)
  return rule.mode === 'site' && !host.includes('.') && !isLocalHost(host) ? '' : host
}
export const listNames = (pattern: string) => pattern.split(/[\s,]+/).filter(Boolean)
/** 去掉最左一段得到上级域名，仅用于界面建议；看起来像公共后缀时不建议。 */
export function parentSite(input: string): string {
  const host = normalizeHost(input)
  const parts = host.split('.')
  if (isLocalHost(host) || parts.length < 3) return ''
  const parent = parts.slice(1)
  if (
    parent.length === 2 &&
    parent[1].length === 2 &&
    /^(?:com|net|org|gov|edu|co|ac|or|ne|go)$/.test(parent[0])
  )
    return ''
  return parent.join('.')
}

export function cookieAttributes(cookie: Cookie) {
  return {
    expirationDate: cookie.expirationDate ?? null,
    size: new TextEncoder().encode(cookie.name + cookie.value).length,
    httpOnly: cookie.httpOnly ?? false,
    secure: cookie.secure ?? false,
    session: cookie.session ?? cookie.expirationDate === undefined,
    hostOnly: cookie.hostOnly ?? !cookie.domain.startsWith('.'),
    sameSite: cookie.sameSite ?? 'unspecified',
    storeId: cookie.storeId,
    ...(cookie.partitionKey?.topLevelSite
      ? { partitionKey: cookie.partitionKey.topLevelSite }
      : {}),
  }
}
export function compileMatch(
  rule: MatchRule,
  field: 'domain' | 'name' | 'text' = 'text',
): (value: string) => boolean {
  const domain = field === 'domain'
  const allowed = domain ? domainModes : field === 'name' ? nameModes : modes
  if (!Object.hasOwn(allowed, rule.mode) || !rule.pattern || rule.pattern.length > 1024)
    throw new Error('匹配内容不能为空，且不超过 1024 个字符')
  const sensitive = !domain && rule.caseSensitive !== false
  if (rule.mode === 'regex') {
    const re = RE2JS.compile(rule.pattern, sensitive ? 0 : RE2JS.CASE_INSENSITIVE)
    return (value) => re.test(value)
  }
  if (rule.mode === 'site' || rule.mode === 'host') {
    const host = ruleHost(rule)
    if (!host) throw new Error('请填写完整域名，例如 example.com')
    // Cookie 域名的前导点只表示是否对子域生效，不属于网站名称。
    return (input) => {
      const value = input.replace(/^\./, '').toLowerCase()
      return (
        value === host || (rule.mode === 'site' && !isLocalHost(host) && value.endsWith('.' + host))
      )
    }
  }
  if (rule.mode === 'list') {
    const names = new Set(
      listNames(rule.pattern).map((name) => (sensitive ? name : name.toLowerCase())),
    )
    if (!names.size) throw new Error('匹配内容不能为空，且不超过 1024 个字符')
    return (value) => names.has(sensitive ? value : value.toLowerCase())
  }
  const pattern = sensitive ? rule.pattern : rule.pattern.toLowerCase()
  return (input) => {
    const value = sensitive ? input : input.toLowerCase()
    switch (rule.mode) {
      case 'exact':
        return value === pattern
      case 'prefix':
        return value.startsWith(pattern)
      case 'suffix':
        return value.endsWith(pattern)
      case 'contains':
        return value.includes(pattern)
      default:
        return false
    }
  }
}
export function validateOrigin(pattern: string): boolean {
  const permission = parseHostPermission(pattern)
  return !!permission && permission.host !== '*'
}
export function inferOrigins(rule: MatchRule): string[] {
  if (rule.mode === 'site' || rule.mode === 'host') {
    const host = ruleHost(rule)
    if (!host) return []
    return [`*://${rule.mode === 'site' && !isLocalHost(host) ? '*.' : ''}${host}/*`]
  }
  const host = rule.pattern.replace(/^\./, '').toLowerCase()
  if (!/^(?:localhost|[a-z0-9-]+(?:\.[a-z0-9-]+)+|\[::1\])$/.test(host)) return []
  if (rule.mode === 'exact') return [`*://${host}/*`]
  if (['suffix', 'contains'].includes(rule.mode))
    return [`*://${isLocalHost(host) ? '' : '*.'}${host}/*`]
  if (rule.mode === 'prefix') return [`*://${host}/*`]
  return []
}
export function coversCookie(origin: string, cookie: Cookie): boolean {
  const permission = parseHostPermission(origin)
  if (!permission) return false
  const { scheme, host } = permission
  if (scheme === 'http' && cookie.secure) return false
  if (host === '*') return true
  const domain = cookie.domain.replace(/^\./, '').toLowerCase()
  if (host.startsWith('*.')) return domain === host.slice(2) || domain.endsWith('.' + host.slice(2))
  return host === domain || (cookie.domain.startsWith('.') && host.endsWith('.' + domain))
}
export function validatePolicy(policy: Policy): void {
  if (!policy.id || !policy.name.trim() || policy.name.length > 128)
    throw new Error('策略名称须为 1–128 个字符')
  compileMatch(policy.domain, 'domain')
  for (const rule of [policy.cookieName, policy.excludeName]) if (rule) compileMatch(rule, 'name')
  for (const rule of [policy.path, policy.cookieValue, policy.jsonExtract?.valueMatch])
    if (rule) compileMatch(rule)
  if (
    !policy.allowedOrigins.length ||
    policy.allowedOrigins.length > 32 ||
    policy.allowedOrigins.some((origin) => !validateOrigin(origin))
  )
    throw new Error('请填写有效的授权网站范围，例如 https://example.com/*')
  if (policy.jsonExtract) compileJSONPath(policy.jsonExtract.jsonPath)
}
function decode(value: string, mode: string): string {
  let result = mode === 'url' || mode === 'url+base64' ? decodeURIComponent(value) : value
  if (mode === 'base64' || mode === 'url+base64') {
    result = result.replace(/-/g, '+').replace(/_/g, '/')
    result = new TextDecoder('utf-8', { fatal: true }).decode(
      Uint8Array.from(atob(result), (c) => c.charCodeAt(0)),
    )
  }
  return result
}
export function evaluate(
  policies: Policy[],
  cookies: Cookie[],
  grantedOrigins: string[],
): PullResult[] {
  return evaluateWithStatus(policies, cookies, grantedOrigins).results
}
export class ResultLimitError extends Error {}
/**
 * 执行策略并说明每条策略的结果，便于区分“没有 Cookie”与“配置有问题”。
 * unauthorized 为浏览器尚未完整授权的策略 ID：此时读不到 Cookie，不能断言未命中。
 */
export function evaluateWithStatus(
  policies: Policy[],
  cookies: Cookie[],
  grantedOrigins: string[],
  unauthorized: ReadonlySet<string> = new Set(),
): { results: PullResult[]; statuses: PolicyStatus[] } {
  const results: PullResult[] = []
  const statuses: PolicyStatus[] = []
  for (const policy of policies) {
    if (!policy.enabled) {
      statuses.push({ policyId: policy.id, status: 'disabled' })
      continue
    }
    const before = results.length
    let candidates = 0
    validatePolicy(policy)
    const domain = compileMatch(policy.domain, 'domain')
    const path = policy.path && compileMatch(policy.path)
    const name = policy.cookieName && compileMatch(policy.cookieName, 'name')
    const excluded = policy.excludeName && compileMatch(policy.excludeName, 'name')
    const valueMatch = policy.cookieValue && compileMatch(policy.cookieValue)
    const query = policy.jsonExtract && compileJSONPath(policy.jsonExtract.jsonPath)
    const extractedMatch =
      policy.jsonExtract?.valueMatch && compileMatch(policy.jsonExtract.valueMatch)
    for (const cookie of cookies) {
      if (
        !policy.allowedOrigins.some((o) => coversCookie(o, cookie)) ||
        !grantedOrigins.some((o) => coversCookie(o, cookie)) ||
        !domain(cookie.domain) ||
        (path && !path(cookie.path)) ||
        (name && !name(cookie.name)) ||
        excluded?.(cookie.name) ||
        (valueMatch && !valueMatch(cookie.value))
      )
        continue
      candidates++
      let values: JsonValue[] = [cookie.value]
      if (query && policy.jsonExtract) {
        let document: JsonValue
        try {
          document = JSON.parse(decode(cookie.value, policy.jsonExtract.decode ?? 'url'))
        } catch {
          continue
        }
        try {
          values = query(document)
        } catch (error) {
          if (!(error instanceof JSONPathLimitError)) throw error
          // 只让本策略失败，且不返回被截断的部分结果。
          results.length = before
          break
        }
      }
      for (const value of values) {
        if (
          extractedMatch &&
          !extractedMatch(typeof value === 'string' ? value : JSON.stringify(value))
        )
          continue
        results.push({
          policyId: policy.id,
          policyName: policy.name,
          type: query ? 'json_extract' : 'cookie',
          name: cookie.name,
          domain: cookie.domain,
          path: cookie.path,
          value,
          ...cookieAttributes(cookie),
        })
        if (results.length > 1000)
          throw new ResultLimitError('命中结果超过 1000 条，请缩小策略范围')
      }
    }
    statuses.push({
      policyId: policy.id,
      status:
        results.length > before
          ? 'ok'
          : candidates
            ? 'extract_failed'
            : unauthorized.has(policy.id)
              ? 'not_authorized'
              : 'no_match',
    })
  }
  return { results, statuses }
}
