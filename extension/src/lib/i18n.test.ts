import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyLanguage, getLanguage, initializeLanguage, saveLanguage, t } from './i18n'

beforeEach(() => applyLanguage('zh-CN'))
afterEach(() => vi.unstubAllGlobals())

describe('界面语言', () => {
  it('默认中文；未知的已存语言回落中文', () => {
    expect(t('设置')).toBe('设置')
    applyLanguage('en')
    expect(t('设置')).toBe('Settings')
    applyLanguage('fr')
    expect(getLanguage()).toBe('zh-CN')
  })
  it('翻译动态文案时保留用户名称和数值', () => {
    applyLanguage('en')
    expect(t('编辑策略：{name}', { name: '我的 {token} 策略' })).toBe(
      'Edit policy: 我的 {token} 策略',
    )
    expect(t('命中 {count} 项', { count: 0 })).toBe('Matches: 0')
    expect(t('JSONPath 字符串未闭合')).toBe('Unterminated JSONPath string')
    expect(t('TAP_TOKEN 错误或已失效，请检查后重新连接')).toContain('TAP_TOKEN is incorrect')
  })
  it('语言保存失败时保持当前选择，不假装已保存', async () => {
    vi.stubGlobal('chrome', {
      storage: { local: { set: vi.fn().mockRejectedValue(new Error('failed')) } },
    })
    await expect(saveLanguage('en')).rejects.toThrow('failed')
    expect(getLanguage()).toBe('zh-CN')
  })
  it('切换期间到达的旧初值不会覆盖新语言', async () => {
    let changed: (changes: Record<string, unknown>, area: string) => void = () => {}
    let resolve: (value: unknown) => void = () => {}
    vi.stubGlobal('chrome', {
      storage: {
        onChanged: {
          addListener: (callback: typeof changed) => {
            changed = callback
          },
        },
        local: {
          get: () =>
            new Promise((done) => {
              resolve = done
            }),
        },
      },
    })
    const pending = initializeLanguage()
    changed({ language: { newValue: 'en' } }, 'local')
    resolve({ language: 'zh-CN' })
    await pending
    expect(getLanguage()).toBe('en')
    changed({ language: { newValue: 'zh-CN' } }, 'session')
    expect(getLanguage()).toBe('en')
    changed({ language: { newValue: undefined } }, 'local')
    expect(getLanguage()).toBe('zh-CN')
  })
})
