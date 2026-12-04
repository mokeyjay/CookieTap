import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserAlias, defaultBrowserAlias } from './browser'
import { settings } from './storage'

const chromeUA = 'Mozilla/5.0 AppleWebKit/537.36 Chrome/147.0.0.0 Safari/537.36'
const edgeUA = chromeUA + ' Edg/147.0.1'

describe('浏览器默认别名', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    [edgeUA, 'Edge 147.0.1'],
    [chromeUA, 'Chrome 147.0.0.0'],
    [chromeUA + ' OPR/131.0.1', 'Opera 131.0.1'],
    ['Mozilla/5.0 Firefox/147.0.1', 'Firefox 147.0.1'],
    ['Mozilla/5.0 Version/26.1 Safari/605.1.15', 'Safari 26.1'],
  ])('从 UA 识别 %s', (ua, expected) => {
    expect(browserAlias(ua)).toBe(expected)
  })

  it('完整版本优先，Edge 不会误用 Chromium 版本', async () => {
    expect(
      await defaultBrowserAlias({
        userAgent: edgeUA,
        userAgentData: {
          getHighEntropyValues: async () => ({
            fullVersionList: [
              { brand: 'Not A Brand', version: '99' },
              { brand: 'Chromium', version: '147.0.7000.10' },
              { brand: 'Microsoft Edge', version: '147.0.1.25' },
            ],
          }),
        },
      }),
    ).toBe('Edge 147.0.1.25')
  })

  it('Client Hints 被拒绝时回退到 UA', async () => {
    expect(
      await defaultBrowserAlias({
        userAgent: edgeUA,
        userAgentData: {
          getHighEntropyValues: async () => {
            throw new Error('denied')
          },
        },
      }),
    ).toBe('Edge 147.0.1')
  })

  it('并发首次初始化共用同一浏览器身份和默认别名', async () => {
    const saved: unknown[] = []
    vi.stubGlobal('navigator', { userAgent: edgeUA })
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: async () => ({}),
          set: async (value: unknown) => {
            saved.push(value)
          },
        },
      },
    })
    const [a, b] = await Promise.all([settings(), settings()])
    expect(a.browserId).toBe(b.browserId)
    expect(a.alias).toBe('Edge 147.0.1')
    expect(saved).toEqual([{ settings: a }])
  })

  it.each(['我的浏览器', '工作专用'])('只替换旧占位别名，保留自定义别名：%s', async (alias) => {
    const saved = { browserId: 'original-id', alias, serverUrl: '', token: '', paused: true }
    const write = vi.fn(async () => {})
    vi.stubGlobal('navigator', { userAgent: edgeUA })
    vi.stubGlobal('chrome', {
      storage: { local: { get: async () => ({ settings: saved }), set: write } },
    })
    const result = await settings()
    expect(result).toEqual({ ...saved, alias: alias === '我的浏览器' ? 'Edge 147.0.1' : alias })
    expect(write).toHaveBeenCalledTimes(alias === '我的浏览器' ? 1 : 0)
  })
})
