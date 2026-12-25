import { expect, it } from 'vitest'
import { toLocalDateTime, withDay } from './date-time'

it('按本地时间往返转换，不受时区影响', () => {
  const date = new Date(2027, 0, 5, 3, 7)
  expect(toLocalDateTime(date)).toBe('2027-01-05T03:07')
  expect(new Date(toLocalDateTime(date)).getTime()).toBe(date.getTime())
})
it('换日期时保留时间，首次选择使用默认时间', () => {
  const day = new Date(2027, 1, 9)
  expect(withDay('', day, '23:59')).toBe('2027-02-09T23:59')
  expect(withDay('2027-01-05T03:07', day, '23:59')).toBe('2027-02-09T03:07')
})
