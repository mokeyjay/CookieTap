import { describe, expect, it } from 'vitest'
import { filterAuditLogs, normalizeAuditLog, validAuditLimit } from './audit-log'
import type { AuditLog } from './types'

const pushed = {
  timestamp: 1700000000000,
  browserId: 'browser-a',
  browserAlias: 'Chrome',
  keyHash: 'a'.repeat(64),
  keyName: '测试密钥',
  matchedPolicies: ['策略'],
  returnedCookies: ['session'],
  callerIp: '127.0.0.1',
  userAgent: 'curl/8',
  status: 'ok',
  latencyMs: 12,
  operation: 'pull',
}

describe('调用日志', () => {
  it('规整中继推送的记录并标记来源', () => {
    const row = normalizeAuditLog(pushed, 'server')
    expect(row).toMatchObject({ keyName: '测试密钥', status: 'ok', source: 'server' })
    expect(row).not.toHaveProperty('browserId')
    expect(
      normalizeAuditLog({ ...pushed, matchedPolicies: 'x' }, 'local')?.matchedPolicies,
    ).toEqual([])
  })
  it('拒绝格式异常的记录', () => {
    for (const bad of [
      null,
      'x',
      { ...pushed, status: 'hacked' },
      { ...pushed, operation: 'delete' },
      { ...pushed, timestamp: -1 },
      { ...pushed, timestamp: '1' },
    ])
      expect(normalizeAuditLog(bad, 'local')).toBeUndefined()
  })
  it('按状态、密钥名称、时间筛选并分页', () => {
    const logs: AuditLog[] = Array.from({ length: 120 }, (_, index) => ({
      ...(normalizeAuditLog(pushed, 'local') as Omit<AuditLog, 'id'>),
      id: 120 - index,
      timestamp: 2000 - index,
      status: index % 2 ? 'empty' : 'ok',
    }))
    expect(filterAuditLogs(logs, { status: 'ok' }).total).toBe(60)
    expect(filterAuditLogs(logs, { keyName: '测试' }).total).toBe(120)
    expect(filterAuditLogs(logs, { keyName: '其他' }).total).toBe(0)
    expect(filterAuditLogs(logs, { from: 1990, to: 2000 }).total).toBe(10)
    const page = filterAuditLogs(logs, { limit: 50, offset: 100 })
    expect(page).toMatchObject({ total: 120 })
    expect(page.logs).toHaveLength(20)
  })
  it('最大日志数量须在范围内的整数', () => {
    expect(validAuditLimit(1000)).toBe(true)
    expect(validAuditLimit(99)).toBe(false)
    expect(validAuditLimit(100001)).toBe(false)
    expect(validAuditLimit(1000.5)).toBe(false)
    expect(validAuditLimit('1000')).toBe(false)
  })
})
