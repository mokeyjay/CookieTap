import { describe, expect, it } from 'vitest'
import { prepareCookieWrite } from './cookie-write'
import type { Policy, SetCookieInput } from './types'

const policy: Policy = {
  id: 'p',
  name: '写入测试',
  enabled: true,
  allowWrite: true,
  domain: { mode: 'suffix', pattern: '.example.com' },
  allowedOrigins: ['https://*.example.com/*'],
  cookieName: { mode: 'exact', pattern: 'session' },
  path: { mode: 'exact', pattern: '/' },
  createdAt: 0,
  updatedAt: 0,
}
const input: SetCookieInput = {
  url: 'https://app.example.com/',
  name: 'session',
  value: 'test-value',
  httpOnly: true,
}

describe('按策略写入 Cookie', () => {
  it('返回受限的原生写入参数和属性', () => {
    const result = prepareCookieWrite(policy, input, policy.allowedOrigins)
    expect(result.details).toMatchObject({
      url: input.url,
      name: 'session',
      value: 'test-value',
      secure: true,
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
    })
    expect(result.details).not.toHaveProperty('domain')
    expect(result.cookie).toMatchObject({ hostOnly: true, session: true, expirationDate: null })
  })
  it('默认不授予写权限，暂停或撤销由调用侧检查', () => {
    for (const change of [{ allowWrite: false }, { allowWrite: undefined }, { enabled: false }])
      expect(() =>
        prepareCookieWrite({ ...policy, ...change }, input, policy.allowedOrigins),
      ).toThrow('POLICY_DENIED')
  })
  it.each([{ name: 'other' }, { path: '/outside' }, { url: 'https://other.test/' }])(
    '禁止越过策略条件：%j',
    (change) => {
      expect(() =>
        prepareCookieWrite(policy, { ...input, ...change }, [
          'https://*.example.com/*',
          'https://other.test/*',
        ]),
      ).toThrow('POLICY_DENIED')
    },
  )
  it('写入同样遵守名称列表与排除条件', () => {
    const listed: Policy = {
      ...policy,
      domain: { mode: 'site', pattern: 'example.com' },
      cookieName: { mode: 'list', pattern: 'session, token' },
      excludeName: { mode: 'exact', pattern: 'token' },
    }
    expect(prepareCookieWrite(listed, input, policy.allowedOrigins).details.name).toBe('session')
    for (const name of ['token', 'other'])
      expect(() => prepareCookieWrite(listed, { ...input, name }, policy.allowedOrigins)).toThrow(
        'POLICY_DENIED',
      )
  })
  it('没有已授予网站权限时明确拒绝', () => {
    expect(() => prepareCookieWrite(policy, input, [])).toThrow('HOST_PERMISSION_REQUIRED')
  })
  it.each(['*://*/*', 'https://*/*', '<all_urls>'])(
    '浏览器全站授权 %s 支持策略内的 HostOnly 与 Domain Cookie 写入',
    (origin) => {
      expect(prepareCookieWrite(policy, input, [origin]).details.value).toBe(input.value)
      expect(
        prepareCookieWrite(policy, { ...input, domain: 'example.com' }, [origin]).details.domain,
      ).toBe('.example.com')
    },
  )
  it('全站授权仍区分 HTTP 与 HTTPS', () => {
    const eitherScheme = { ...policy, allowedOrigins: ['*://*.example.com/*'] }
    const plainInput = { ...input, url: 'http://app.example.com/' }
    expect(() => prepareCookieWrite(eitherScheme, input, ['http://*/*'])).toThrow(
      'HOST_PERMISSION_REQUIRED',
    )
    expect(() => prepareCookieWrite(eitherScheme, plainInput, ['https://*/*'])).toThrow(
      'HOST_PERMISSION_REQUIRED',
    )
    expect(prepareCookieWrite(eitherScheme, plainInput, ['http://*/*']).details.secure).toBe(false)
  })
  it('浏览器全站授权不能扩大精确主机策略的 Domain Cookie 写入范围', () => {
    const restricted = { ...policy, allowedOrigins: ['https://app.example.com/*'] }
    expect(() =>
      prepareCookieWrite(restricted, { ...input, domain: 'example.com' }, ['*://*/*']),
    ).toThrow('POLICY_DENIED')
    expect(() =>
      prepareCookieWrite(restricted, { ...input, url: 'https://other.example.com/' }, ['*://*/*']),
    ).toThrow('POLICY_DENIED')
  })
  it('精确主机授权不能设置影响父域及其其他子域的 Domain Cookie', () => {
    const restricted = { ...policy, allowedOrigins: ['https://app.example.com/*'] }
    expect(() =>
      prepareCookieWrite(restricted, { ...input, domain: 'example.com' }, policy.allowedOrigins),
    ).toThrow('POLICY_DENIED')
    const result = prepareCookieWrite(
      policy,
      { ...input, domain: 'example.com' },
      policy.allowedOrigins,
    )
    expect(result.details.domain).toBe('.example.com')
  })
  it('JSONPath 与提取条件同样限制原始 Cookie 写入', () => {
    const jsonPolicy: Policy = {
      ...policy,
      jsonExtract: {
        decode: 'none',
        jsonPath: '$.token',
        valueMatch: { mode: 'prefix', pattern: 'allowed-' },
      },
    }
    expect(() =>
      prepareCookieWrite(
        jsonPolicy,
        { ...input, value: '{"token":"denied"}' },
        policy.allowedOrigins,
      ),
    ).toThrow('POLICY_DENIED')
    expect(
      prepareCookieWrite(
        jsonPolicy,
        { ...input, value: '{"token":"allowed-value"}' },
        policy.allowedOrigins,
      ).details.value,
    ).toContain('allowed-value')
  })
  it.each([
    { expirationDate: 1 },
    { url: 'file:///tmp/test' },
    { secure: true, url: 'http://app.example.com/' },
    { value: 'x'.repeat(4096) },
    { value: 'x\r\nCookie: invalid' },
  ])('拒绝非法属性：%j', (change) => {
    expect(() =>
      prepareCookieWrite(policy, { ...input, ...change }, policy.allowedOrigins),
    ).toThrow('INVALID_COOKIE')
  })
})
