import { RE2JS } from 're2js'
import { compileJSONPath } from './jsonpath'
import { parseHostPermission } from './host-permissions'
import type { Cookie, JsonValue, MatchRule, Policy, PullResult } from './types'

export const modes = {
  contains: '关键字包含',
  prefix: '前缀匹配',
  suffix: '后缀匹配',
  exact: '精确匹配',
  regex: '正则匹配',
} as const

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
  }
}
export function compileMatch(rule: MatchRule, domain = false): (value: string) => boolean {
  if (!Object.hasOwn(modes, rule.mode) || !rule.pattern || rule.pattern.length > 1024)
    throw new Error('匹配内容不能为空且不能超过 1024 字符')
  const sensitive = !domain && rule.caseSensitive !== false
  if (rule.mode === 'regex') {
    const re = RE2JS.compile(rule.pattern, sensitive ? 0 : RE2JS.CASE_INSENSITIVE)
    return (value) => re.test(value)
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
  const host = rule.pattern.replace(/^\./, '').toLowerCase()
  if (!/^(?:localhost|[a-z0-9-]+(?:\.[a-z0-9-]+)+|\[::1\])$/.test(host)) return []
  if (rule.mode === 'exact') return [`*://${host}/*`]
  const local = host === 'localhost' || host === '[::1]' || /^\d+(?:\.\d+){3}$/.test(host)
  if (['suffix', 'contains'].includes(rule.mode)) return [`*://${local ? '' : '*.'}${host}/*`]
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
    throw new Error('策略名称须为 1–128 字符')
  compileMatch(policy.domain, true)
  for (const rule of [
    policy.path,
    policy.cookieName,
    policy.cookieValue,
    policy.jsonExtract?.valueMatch,
  ])
    if (rule) compileMatch(rule)
  if (
    !policy.allowedOrigins.length ||
    policy.allowedOrigins.length > 32 ||
    policy.allowedOrigins.some((origin) => !validateOrigin(origin))
  )
    throw new Error('请填写有效的授权域名范围，例如 https://example.com/*')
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
  const results: PullResult[] = []
  for (const policy of policies.filter((p) => p.enabled)) {
    validatePolicy(policy)
    const domain = compileMatch(policy.domain, true)
    const path = policy.path && compileMatch(policy.path)
    const name = policy.cookieName && compileMatch(policy.cookieName)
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
        (valueMatch && !valueMatch(cookie.value))
      )
        continue
      let values: JsonValue[] = [cookie.value]
      if (query && policy.jsonExtract) {
        let document: JsonValue
        try {
          document = JSON.parse(decode(cookie.value, policy.jsonExtract.decode ?? 'url'))
        } catch {
          continue
        }
        values = query(document)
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
        if (results.length > 1000) throw new Error('结果超过 1000 条，请缩小策略范围')
      }
    }
  }
  return results
}
