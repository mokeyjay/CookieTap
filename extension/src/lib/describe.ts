import { listNames, normalizeHost } from './engine'
import { t } from './i18n'
import type { MatchRule, Policy } from './types'

const phrases: Record<string, string> = {
  contains: '包含“{text}”',
  prefix: '以“{text}”开头',
  suffix: '以“{text}”结尾',
  exact: '{text}',
  regex: '符合正则 {text}',
}
/** 通用文本规则的简短描述，例如：以“sess”开头。 */
const ruleText = (rule: MatchRule) => t(phrases[rule.mode], { text: rule.pattern })

const isAddress = (host: string) =>
  host === 'localhost' || host === '[::1]' || /^\d+(?:\.\d+){3}$/.test(host)

export function describeSite(rule: MatchRule): string {
  if (!rule.pattern.trim()) return ''
  if (rule.mode !== 'site' && rule.mode !== 'host') return ruleText(rule)
  const site = normalizeHost(rule.pattern) || rule.pattern.trim()
  // 本机与 IP 地址没有子域名，不必说明。
  if (isAddress(site)) return site
  return t(rule.mode === 'site' ? '{site} 及其所有子域名' : '仅 {site} 这个域名', { site })
}

/** 限定了哪些 Cookie 名称；空数组表示不限。 */
export function describeNames(rule?: MatchRule): string[] {
  if (!rule?.pattern.trim()) return []
  if (rule.mode === 'list') return listNames(rule.pattern)
  return [ruleText(rule)]
}

/** 按策略名称、域名或 Cookie 名称搜索；多个词用空格分隔，需全部出现。 */
export function matchesPolicy(
  policy: Pick<Policy, 'name' | 'domain' | 'cookieName'>,
  query: string,
): boolean {
  const text = [policy.name, policy.domain.pattern, policy.cookieName?.pattern ?? '']
    .join('\n')
    .toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word))
}

/** 高级条件的描述，只包含已设置的项。 */
export function describeExtras(
  policy: Pick<Policy, 'excludeName' | 'path' | 'cookieValue' | 'jsonExtract'>,
): { label: string; text: string }[] {
  const extras: { label: string; text: string }[] = []
  const excluded = describeNames(policy.excludeName)
  if (excluded.length) extras.push({ label: '排除', text: excluded.join(', ') })
  if (policy.path?.pattern) extras.push({ label: '路径', text: ruleText(policy.path) })
  if (policy.cookieValue?.pattern)
    extras.push({ label: 'Cookie 值', text: ruleText(policy.cookieValue) })
  if (policy.jsonExtract) {
    extras.push({ label: '只返回字段', text: policy.jsonExtract.jsonPath })
    if (policy.jsonExtract.valueMatch?.pattern)
      extras.push({ label: '字段值', text: ruleText(policy.jsonExtract.valueMatch) })
  }
  return extras
}

/** 当前规则的即时说明，显示在输入框下方。 */
export function ruleHint(field: 'domain' | 'name' | 'text', rule: MatchRule): string {
  const pattern = rule.pattern.trim()
  if (field === 'domain' && !pattern) return t('填写网站域名，也可以直接粘贴网址')
  if (field === 'domain' && (rule.mode === 'site' || rule.mode === 'host')) {
    const site = normalizeHost(pattern)
    if (!site) return t('填写网站域名，也可以直接粘贴网址')
    if (isAddress(site)) return t('只匹配 {site}', { site })
    return t(
      rule.mode === 'site'
        ? '匹配 {site} 和它的所有子域名，例如 a.{site}'
        : '只匹配 {site} 本身，a.{site} 这样的子域名不算',
      { site },
    )
  }
  if (!pattern) return ''
  const hints: Record<string, string> = {
    list: '多个名称用逗号分隔，命中任意一个即可',
    contains: '含有这段文字就算匹配',
    prefix: '以这段文字开头才算匹配',
    suffix: '以这段文字结尾才算匹配',
    exact: '必须完全相同才算匹配',
    regex: '使用 RE2 正则表达式匹配',
  }
  const hint = t(hints[rule.mode])
  return field === 'domain'
    ? t('{hint}。对照的是 Cookie 自带的域名，开头可能有点，例如 .example.com', { hint })
    : hint
}
