import { describe, expect, it } from 'vitest'
import { maskPreviewValue } from './preview'

describe('测试预览脱敏', () => {
  it('长值只展示前后各五个字符', () => {
    expect(maskPreviewValue('ct-live-cookie-browser-a')).toBe('ct-li*****ser-a')
    expect(maskPreviewValue('abcdefghijk')).toBe('abcde*****ghijk')
  })
  it.each(['', 'secret', '0123456789', true, false, null, 12345])(
    '短值不因首尾重叠而泄露：%j',
    (value) => {
      expect(maskPreviewValue(value)).toBe('*****')
    },
  )
  it('按 Unicode 字符截取，保留完整的 emoji', () => {
    expect(maskPreviewValue('😀😁😂😃😄中间需要隐藏😅😆😉😊😋')).toBe('😀😁😂😃😄*****😅😆😉😊😋')
  })
  it('对象和数组序列化后同样脱敏', () => {
    const value = [{ token: 'PRIVATE_MIDDLE_VALUE' }]
    const result = maskPreviewValue(value)
    expect(result).toBe('[{"to*****UE"}]')
    expect(result).not.toContain('PRIVATE_MIDDLE_VALUE')
  })
})
