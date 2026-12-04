import type { JsonValue } from './types'

export function maskPreviewValue(value: JsonValue): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  const characters = Array.from(text)
  // 短值整体屏蔽，避免首尾片段重叠后泄露完整值。
  if (characters.length <= 10) return '*****'
  return characters.slice(0, 5).join('') + '*****' + characters.slice(-5).join('')
}
