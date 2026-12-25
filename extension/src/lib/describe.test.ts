import { afterEach, describe, expect, it } from 'vitest'
import { describeExtras, describeNames, describeSite, matchesPolicy, ruleHint } from './describe'
import { applyLanguage } from './i18n'

describe('策略说明', () => {
  afterEach(() => applyLanguage('zh-CN'))
  it('说明网站范围是否包含子域名', () => {
    expect(describeSite({ mode: 'site', pattern: 'https://example.com/a' })).toBe(
      'example.com 及其所有子域名',
    )
    expect(describeSite({ mode: 'host', pattern: 'example.com' })).toBe('仅 example.com 这个域名')
    expect(describeSite({ mode: 'site', pattern: '127.0.0.1' })).toBe('127.0.0.1')
    expect(describeSite({ mode: 'suffix', pattern: '.example.com' })).toBe('以“.example.com”结尾')
    expect(describeSite({ mode: 'site', pattern: '' })).toBe('')
  })
  it('名称列表逐个展示，未限定时为空', () => {
    expect(describeNames({ mode: 'list', pattern: 'sid, token' })).toEqual(['sid', 'token'])
    expect(describeNames({ mode: 'exact', pattern: 'a b' })).toEqual(['a b'])
    expect(describeNames({ mode: 'prefix', pattern: 'sess' })).toEqual(['以“sess”开头'])
    expect(describeNames({ mode: 'list', pattern: ' ' })).toEqual([])
    expect(describeNames()).toEqual([])
  })
  it('列出所有已设置的高级条件', () => {
    expect(
      describeExtras({
        excludeName: { mode: 'list', pattern: 'theme' },
        path: { mode: 'exact', pattern: '/' },
        cookieValue: { mode: 'contains', pattern: '' },
        jsonExtract: { jsonPath: '$.token', valueMatch: { mode: 'prefix', pattern: 'ey' } },
      }).map((item) => item.label),
    ).toEqual(['排除', '路径', '只返回字段', '字段值'])
    expect(describeExtras({})).toEqual([])
  })
  it('按名称、域名或 Cookie 搜索策略', () => {
    const policy = {
      name: 'GitHub 登录',
      domain: { mode: 'site', pattern: 'github.com' },
      cookieName: { mode: 'list', pattern: 'user_session' },
    } as const
    for (const query of ['', '  ', 'github', '登录', 'GITHUB.com', 'session', '登录 user_'])
      expect(matchesPolicy(policy, query), query).toBe(true)
    expect(matchesPolicy(policy, 'github gitlab')).toBe(false)
    expect(matchesPolicy({ name: 'a', domain: policy.domain }, 'user_session')).toBe(false)
  })
  it('提示随匹配方式变化，并支持英文', () => {
    expect(ruleHint('domain', { mode: 'host', pattern: 'example.com' })).toContain('子域名不算')
    expect(ruleHint('domain', { mode: 'exact', pattern: '.example.com' })).toContain('开头可能有点')
    expect(ruleHint('text', { mode: 'prefix', pattern: '' })).toBe('')
    applyLanguage('en')
    expect(ruleHint('domain', { mode: 'site', pattern: 'example.com' })).toBe(
      'Matches example.com and all its subdomains, such as a.example.com',
    )
  })
})
