import { describe, expect, it } from 'vitest'
import {
  compileMatch,
  cookieAttributes,
  coversCookie,
  evaluate,
  evaluateWithStatus,
  inferOrigins,
  normalizeHost,
  parentSite,
  validatePolicy,
} from './engine'
import { compileJSONPath } from './jsonpath'
import { hashSecret, httpAddress, newSecret, serverAddress } from './storage'
import type { Cookie, JsonValue, Policy } from './types'

const policy: Policy = {
  id: 'p1',
  name: '测试策略',
  enabled: true,
  domain: { mode: 'suffix', pattern: '.example.com' },
  allowedOrigins: ['*://*.example.com/*'],
  createdAt: 0,
  updatedAt: 0,
}
const cookie: Cookie = {
  name: 'session',
  domain: 'oa.example.com',
  path: '/app',
  value: 'secret',
  secure: true,
}
describe('匹配与域名授权', () => {
  it('JSONPath 超限只让所属策略失败，不影响其他策略，也不返回部分结果', () => {
    const broken = {
      ...policy,
      id: 'p2',
      jsonExtract: { decode: 'none' as const, jsonPath: '$[*]' },
    }
    const cookies = [
      { ...cookie, value: '[1]' },
      { ...cookie, name: 'big', value: JSON.stringify(Array(1200).fill(1)) },
    ]
    const { results, statuses } = evaluateWithStatus(
      [broken, policy],
      cookies,
      policy.allowedOrigins,
    )
    expect(statuses).toEqual([
      { policyId: 'p2', status: 'extract_failed' },
      { policyId: 'p1', status: 'ok' },
    ])
    expect(results.every((item) => item.policyId === 'p1')).toBe(true)
  })
  it('保留 Cookie 属性，JSONPath 大小仍按原始 Cookie 的 UTF-8 字节计算', () => {
    const original = {
      ...cookie,
      value: '{"token":"中文"}',
      httpOnly: true,
      expirationDate: 2000000000,
      sameSite: 'strict' as const,
      hostOnly: true,
      session: false,
    }
    const attributes = cookieAttributes(original)
    expect(attributes).toMatchObject({
      expirationDate: 2000000000,
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      session: false,
      hostOnly: true,
      size: new TextEncoder().encode(original.name + original.value).length,
    })
    const results = evaluate(
      [{ ...policy, jsonExtract: { decode: 'none', jsonPath: '$.token' } }],
      [original],
      policy.allowedOrigins,
    )
    expect(results[0]).toMatchObject({ ...attributes, value: '中文', path: '/app' })
    expect(cookieAttributes(cookie)).toMatchObject({ expirationDate: null, session: true })
  })
  it.each(['exact', 'prefix', 'suffix', 'contains', 'regex'] as const)(
    '%s 在域名、路径、名称字段均可使用',
    (mode) => {
      const pattern =
        mode === 'exact'
          ? 'session'
          : mode === 'prefix'
            ? 'sess'
            : mode === 'suffix'
              ? 'sion'
              : mode === 'contains'
                ? 'essi'
                : '^s.*n$'
      expect(compileMatch({ mode, pattern })('session')).toBe(true)
      expect(compileMatch({ mode, pattern })('other')).toBe(false)
      expect(
        evaluate([{ ...policy, cookieName: { mode, pattern } }], [cookie], policy.allowedOrigins),
      ).toHaveLength(1)
    },
  )
  it('域名忽略大小写，路径和 Cookie 名称默认区分大小写', () => {
    expect(
      compileMatch({ mode: 'exact', pattern: 'OA.EXAMPLE.COM' }, 'domain')(cookie.domain),
    ).toBe(true)
    expect(compileMatch({ mode: 'exact', pattern: 'SESSION' })(cookie.name)).toBe(false)
    expect(compileMatch({ mode: 'exact', pattern: '/APP' })(cookie.path)).toBe(false)
    expect(
      compileMatch({ mode: 'exact', pattern: '/APP', caseSensitive: false })(cookie.path),
    ).toBe(true)
    expect(
      compileMatch({ mode: 'exact', pattern: 'SESSION', caseSensitive: false })(cookie.name),
    ).toBe(true)
  })
  it('字段条件为 AND，范围之外或未授权不读取', () => {
    expect(
      evaluate(
        [{ ...policy, path: { mode: 'exact', pattern: '/other' } }],
        [cookie],
        policy.allowedOrigins,
      ),
    ).toEqual([])
    expect(evaluate([policy], [cookie], [])).toEqual([])
    expect(
      evaluate([policy], [{ ...cookie, domain: 'evil-example.com' }], policy.allowedOrigins),
    ).toEqual([])
    expect(coversCookie('http://*.example.com/*', cookie)).toBe(false)
  })
  it.each(['*://*/*', 'https://*/*', '<all_urls>'])(
    '浏览器全站授权 %s 允许读取，但不扩大策略范围',
    (origin) => {
      expect(evaluate([policy], [cookie], [origin])).toHaveLength(1)
      expect(evaluate([policy], [{ ...cookie, domain: 'outside.test' }], [origin])).toEqual([])
    },
  )
  it('HTTP 全站授权仍然不能读取 Secure Cookie', () => {
    expect(evaluate([policy], [cookie], ['http://*/*'])).toEqual([])
    expect(evaluate([policy], [{ ...cookie, secure: false }], ['http://*/*'])).toHaveLength(1)
  })
  it.each(['*://*/*', 'http://*/*', 'https://*/*', '<all_urls>'])(
    '浏览器支持的全站授权 %s 仍不能作为策略白名单',
    (origin) => {
      expect(() => validatePolicy({ ...policy, allowedOrigins: [origin] })).toThrow()
    },
  )
  it('完整域名可推导授权范围，关键字或正则不推导为全网站权限', () => {
    expect(inferOrigins(policy.domain)).toEqual(policy.allowedOrigins)
    expect(inferOrigins({ mode: 'exact', pattern: 'EXAMPLE.COM' })).toEqual(['*://example.com/*'])
    expect(inferOrigins({ mode: 'suffix', pattern: 'example.com' })).toEqual(policy.allowedOrigins)
    expect(inferOrigins({ mode: 'contains', pattern: 'example.com' })).toEqual(
      policy.allowedOrigins,
    )
    expect(inferOrigins({ mode: 'prefix', pattern: 'api.example.com' })).toEqual([
      '*://api.example.com/*',
    ])
    expect(inferOrigins({ mode: 'suffix', pattern: '127.0.0.1' })).toEqual(['*://127.0.0.1/*'])
    for (const rule of [
      { mode: 'contains', pattern: 'example' },
      { mode: 'prefix', pattern: 'api.' },
      { mode: 'regex', pattern: '^.*example\\.com$' },
    ] as const)
      expect(inferOrigins(rule)).toEqual([])
    expect(() => validatePolicy({ ...policy, allowedOrigins: [] })).toThrow()
  })
  it('RE2 对恶意嵌套量词保持可用，不执行 JS', () => {
    expect(compileMatch({ mode: 'regex', pattern: '^(a+)+$' })('a'.repeat(10000) + '!')).toBe(false)
    expect(() => compileMatch({ mode: 'regex', pattern: '(' })).toThrow()
  })
})
describe('安全 JSONPath', () => {
  const document: JsonValue = {
    data: {
      'access.token': 'abc',
      array: [
        { key: 'a', value: 1 },
        { key: 'b', value: 2 },
      ],
    },
    items: [{ price: 5, active: true }, { price: 15 }, { price: 8, active: false }],
  }
  it('支持点、引号、索引、负索引、联合选择、通配、递归与切片', () => {
    expect(compileJSONPath("$.data['access.token']")(document)).toEqual(['abc'])
    expect(compileJSONPath('$.items[-1].price')(document)).toEqual([8])
    expect(compileJSONPath('$.items[0,2].price')(document)).toEqual([5, 8])
    expect(compileJSONPath('$.items[0:2].price')(document)).toEqual([5, 15])
    expect(compileJSONPath('$.items[::-1].price')(document)).toEqual([8, 15, 5])
    expect(compileJSONPath('$..price')(document)).toEqual([5, 15, 8])
    expect(compileJSONPath('$.data.array[*].key')(document)).toEqual(['a', 'b'])
  })
  it('安全解析比较、逻辑及存在性筛选', () => {
    expect(compileJSONPath('$.items[?(@.price < 10 && @.active == true)].price')(document)).toEqual(
      [5],
    )
    expect(compileJSONPath('$.items[?@.active].price')(document)).toEqual([5, 8])
    expect(compileJSONPath('$.items[?(@.price == 5 || @.price == 15)].price')(document)).toEqual([
      5, 15,
    ])
    expect(compileJSONPath('$.items[?(@.price == 5)||(@.price == 15)].price')(document)).toEqual([
      5, 15,
    ])
    expect(compileJSONPath('$.items[::].price')(document)).toEqual([5, 15, 8])
  })
  it('数组节点为一个值，通配节点为多个值', () => {
    expect(compileJSONPath('$.data.array')(document)).toEqual([
      [
        { key: 'a', value: 1 },
        { key: 'b', value: 2 },
      ],
    ])
    expect(compileJSONPath('$.data.array[*]')(document)).toHaveLength(2)
  })
  it.each([
    '$.items[?(@.price+1)]',
    '$.items[?alert(1)]',
    '$.items[(function(){})()]',
    '$.items[0:2:0]',
    '$.x[',
    '$.items[?@.constructor()]',
  ])('拒绝脚本和不支持语法：%s', (path) => {
    expect(() => compileJSONPath(path)).toThrow()
  })
  it('不读取原型链', () => {
    expect(compileJSONPath('$.constructor')({})).toEqual([])
  })
})
describe('读取结果结构', () => {
  it('原始 Cookie 看起来像 JSON 也保持字符串', () => {
    const value = '[{"key":"a","value":1}]'
    expect(evaluate([policy], [{ ...cookie, value }], policy.allowedOrigins)[0].value).toBe(value)
  })
  it('提取数组不拆散，多个节点不覆盖同名 Cookie', () => {
    const p = { ...policy, jsonExtract: { decode: 'none' as const, jsonPath: '$.tokens' } }
    const input = { ...cookie, value: '{"tokens":[{"key":"a","value":1}]}' }
    expect(evaluate([p], [input], policy.allowedOrigins)).toMatchObject([
      { value: [{ key: 'a', value: 1 }] },
    ])
    expect(
      evaluate(
        [{ ...p, jsonExtract: { decode: 'none', jsonPath: '$.tokens[*]' } }],
        [input, input],
        policy.allowedOrigins,
      ),
    ).toHaveLength(2)
  })
  it.each([null, false, 0, '', [], {}])('有效空值保留：%j', (value) => {
    const p = { ...policy, jsonExtract: { decode: 'none' as const, jsonPath: '$' } }
    expect(
      evaluate([p], [{ ...cookie, value: JSON.stringify(value) }], policy.allowedOrigins),
    ).toMatchObject([{ value }])
  })
  it('解码失败或路径不匹配跳过，URL 与 Base64 正确解码', () => {
    const p = { ...policy, jsonExtract: { jsonPath: '$.token' } }
    expect(evaluate([p], [{ ...cookie, value: '%invalid' }], policy.allowedOrigins)).toEqual([])
    expect(
      evaluate(
        [p],
        [{ ...cookie, value: encodeURIComponent('{"token":"你好"}') }],
        policy.allowedOrigins,
      )[0].value,
    ).toBe('你好')
    expect(
      evaluate(
        [{ ...policy, jsonExtract: { decode: 'base64', jsonPath: '$.token' } }],
        [{ ...cookie, value: btoa('{"token":"abc"}') }],
        policy.allowedOrigins,
      )[0].value,
    ).toBe('abc')
  })
})
describe('凭证与地址', () => {
  it('生成 256 位随机 Key 及稳定 SHA-256', async () => {
    const a = newSecret(),
      b = newSecret()
    expect(a).toMatch(/^ct_[A-Za-z0-9_-]{43}$/)
    expect(a).not.toBe(b)
    expect(await hashSecret(a)).toMatch(/^[a-f0-9]{64}$/)
    expect(await hashSecret(a)).toBe(await hashSecret(a))
  })
  it('仅回环地址允许明文，拒绝用户信息和 URL 中的凭证', () => {
    expect(serverAddress('http://127.0.0.1:8787')).toBe('ws://127.0.0.1:8787/ws/client')
    expect(httpAddress('wss://tap.example.com/ws/client')).toBe('https://tap.example.com')
    for (const input of [
      'ws://192.168.1.1:8787',
      'http://localhost.evil',
      'wss://user:pass@example.com',
      'wss://example.com?token=secret',
    ])
      expect(() => serverAddress(input)).toThrow()
  })
})

describe('网站与名称条件', () => {
  const at = (domain: string, name = 'session') => ({ ...cookie, domain, name })
  const forRule = (domain: Policy['domain'], extra: Partial<Policy> = {}): Policy => ({
    ...policy,
    domain,
    allowedOrigins: inferOrigins(domain),
    ...extra,
  })
  it('网站模式忽略前导点并覆盖子域名，不误中相似域名', () => {
    const domains = ['example.com', '.example.com', 'a.example.com', '.b.a.example.com']
    const others = ['evilexample.com', 'example.com.evil.test', 'com']
    for (const pattern of ['example.com', '.example.com', 'https://Example.com/login?a=1']) {
      const p = forRule({ mode: 'site', pattern })
      expect(p.allowedOrigins).toEqual(['*://*.example.com/*'])
      const hits = evaluate(
        [p],
        [...domains, ...others].map((d) => at(d)),
        ['<all_urls>'],
      )
      expect(hits.map((item) => item.domain)).toEqual(domains)
    }
  })
  it('“仅这个域名”只匹配该域名，本机地址不生成通配范围', () => {
    const p = forRule({ mode: 'host', pattern: 'example.com' })
    expect(p.allowedOrigins).toEqual(['*://example.com/*'])
    const hits = evaluate(
      [p],
      ['example.com', '.example.com', 'a.example.com'].map((d) => at(d)),
      ['<all_urls>'],
    )
    expect(hits.map((item) => item.domain)).toEqual(['example.com', '.example.com'])
    for (const pattern of ['127.0.0.1', 'localhost'])
      expect(inferOrigins({ mode: 'site', pattern })).toEqual([`*://${pattern}/*`])
  })
  it('拒绝无效域名、整个顶级域，以及用错字段的模式', () => {
    for (const pattern of ['com', '.com', 'exa mple.com', 'a_b.com', '*', 'http://'])
      expect(() => compileMatch({ mode: 'site', pattern }, 'domain'), pattern).toThrow()
    expect(() => compileMatch({ mode: 'site', pattern: 'example.com' }, 'name')).toThrow()
    expect(() => compileMatch({ mode: 'list', pattern: 'a' }, 'domain')).toThrow()
    expect(() => compileMatch({ mode: 'list', pattern: 'a' })).toThrow()
    expect(() => compileMatch({ mode: 'list', pattern: ' , ' }, 'name')).toThrow()
  })
  it('规范化输入并给出上级域名建议', () => {
    expect(normalizeHost(' https://App.Example.com:8443/x ')).toBe('app.example.com')
    expect(normalizeHost('*.example.com')).toBe('example.com')
    expect(parentSite('www.example.com')).toBe('example.com')
    for (const host of ['example.com', 'example.co.uk', '127.0.0.1', 'localhost'])
      expect(parentSite(host)).toBe('')
  })
  it('名称列表命中任意一个，排除条件只缩小范围', () => {
    const cookies = ['session', 'token', 'Token', '_ga', '_gid'].map((n) => at('example.com', n))
    const names = (extra: Partial<Policy>) =>
      evaluate([forRule({ mode: 'site', pattern: 'example.com' }, extra)], cookies, [
        '<all_urls>',
      ]).map((item) => item.name)
    expect(names({ cookieName: { mode: 'list', pattern: 'session, token\nmissing' } })).toEqual([
      'session',
      'token',
    ])
    expect(names({ cookieName: { mode: 'list', pattern: 'TOKEN', caseSensitive: false } })).toEqual(
      ['token', 'Token'],
    )
    expect(names({ excludeName: { mode: 'prefix', pattern: '_g' } })).toEqual([
      'session',
      'token',
      'Token',
    ])
    expect(
      names({
        cookieName: { mode: 'list', pattern: 'session token' },
        excludeName: { mode: 'list', pattern: 'token' },
      }),
    ).toEqual(['session'])
  })
  it('说明每条策略为何没有结果', () => {
    const p = forRule({ mode: 'site', pattern: 'example.com' })
    const statuses = (change: Partial<Policy>, unauthorized: string[] = []) =>
      evaluateWithStatus(
        [{ ...p, ...change }],
        [at('example.com')],
        ['<all_urls>'],
        new Set(unauthorized),
      ).statuses[0].status
    const missing = { cookieName: { mode: 'exact' as const, pattern: 'none' } }
    expect(statuses({})).toBe('ok')
    expect(statuses({}, ['p1'])).toBe('ok')
    expect(statuses(missing)).toBe('no_match')
    expect(statuses(missing, ['p1'])).toBe('not_authorized')
    expect(statuses({ enabled: false })).toBe('disabled')
    expect(statuses({ jsonExtract: { jsonPath: '$.a' } })).toBe('extract_failed')
  })
  it('分区 Cookie 带有所属顶级网站，普通 Cookie 不带', () => {
    const partitioned = { ...cookie, partitionKey: { topLevelSite: 'https://host.test' } }
    const results = evaluate([policy], [cookie, partitioned], policy.allowedOrigins)
    expect(results[0]).not.toHaveProperty('partitionKey')
    expect(results[1].partitionKey).toBe('https://host.test')
  })
})
