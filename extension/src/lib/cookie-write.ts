import { cookieAttributes, evaluate } from './engine'
import { parseHostPermission } from './host-permissions'
import type { Cookie, Policy, SetCookieInput } from './types'

export class CookieWriteError extends Error {
  constructor(public code: string) {
    super(code)
  }
}
const fail = (code: string): never => {
  throw new CookieWriteError(code)
}

function containsScope(origin: string, url: URL, cookie: Cookie): boolean {
  const permission = parseHostPermission(origin)
  if (!permission) return false
  const { scheme, host } = permission
  if (scheme !== '*' && scheme + ':' !== url.protocol) return false
  if (host === '*') return true
  const domain = cookie.domain.replace(/^\./, '').toLowerCase()
  const includes = (name: string) =>
    host.startsWith('*.')
      ? name === host.slice(2) || name.endsWith('.' + host.slice(2))
      : name === host
  // 写入 Domain Cookie 会影响其子域，精确主机授权不能据此扩大写入范围。
  return includes(url.hostname) && includes(domain) && (cookie.hostOnly || host.startsWith('*.'))
}

export function prepareCookieWrite(policy: Policy, input: SetCookieInput, granted: string[]) {
  if (!policy.enabled || !policy.allowWrite) fail('POLICY_DENIED')
  let url: URL
  try {
    url = new URL(input.url)
  } catch {
    return fail('INVALID_COOKIE')
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    fail('INVALID_COOKIE')
  if (
    typeof input.value !== 'string' ||
    !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(input.name) ||
    input.name.length > 256
  )
    fail('INVALID_COOKIE')
  if (
    /[\x00-\x1f\x7f;]/.test(input.value) ||
    new TextEncoder().encode(input.name + input.value).length > 4096
  )
    fail('INVALID_COOKIE')
  const path = input.path ?? '/'
  const hostOnly = input.domain === undefined
  const base = (input.domain ?? url.hostname).replace(/^\./, '').toLowerCase()
  if (
    !base ||
    !(url.hostname === base || (!hostOnly && url.hostname.endsWith('.' + base))) ||
    !path.startsWith('/') ||
    path.length > 4096 ||
    /[\x00-\x1f\x7f;]/.test(path)
  )
    fail('INVALID_COOKIE')
  if (
    input.expirationDate !== undefined &&
    (!Number.isFinite(input.expirationDate) || input.expirationDate <= Date.now() / 1000)
  )
    fail('INVALID_COOKIE')
  const secure = input.secure ?? url.protocol === 'https:'
  const sameSite = input.sameSite ?? 'lax'
  if (
    !['lax', 'strict', 'no_restriction', 'unspecified'].includes(sameSite) ||
    (secure && url.protocol !== 'https:') ||
    (sameSite === 'no_restriction' && !secure)
  )
    fail('INVALID_COOKIE')
  const cookie: Cookie = {
    name: input.name,
    value: input.value,
    domain: hostOnly ? base : '.' + base,
    path,
    hostOnly,
    secure,
    httpOnly: input.httpOnly ?? false,
    sameSite,
    expirationDate: input.expirationDate,
  }
  if (!policy.allowedOrigins.some((origin) => containsScope(origin, url, cookie)))
    fail('POLICY_DENIED')
  if (!granted.some((origin) => containsScope(origin, url, cookie)))
    fail('HOST_PERMISSION_REQUIRED')
  // 原值、JSONPath 与二次匹配均参与写入校验。
  if (!evaluate([policy], [cookie], granted).length) fail('POLICY_DENIED')
  return {
    details: {
      url: url.toString(),
      name: cookie.name,
      value: cookie.value,
      path,
      secure,
      httpOnly: cookie.httpOnly,
      sameSite,
      expirationDate: cookie.expirationDate,
      ...(hostOnly ? {} : { domain: cookie.domain }),
    } satisfies chrome.cookies.SetDetails,
    cookie: { ...cookie, ...cookieAttributes(cookie) },
  }
}
