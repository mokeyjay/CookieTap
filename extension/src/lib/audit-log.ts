import type { AuditLog, AuditSource } from './types'

export const DEFAULT_AUDIT_LIMIT = 1000
export const MIN_AUDIT_LIMIT = 100
export const MAX_AUDIT_LIMIT = 100000
const STATUSES = new Set(['ok', 'empty', 'unauthorized', 'offline', 'timeout', 'error'])

export function validAuditLimit(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_AUDIT_LIMIT &&
    value <= MAX_AUDIT_LIMIT
  )
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '')
const list = (value: unknown) =>
  Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string')
        .slice(0, 1000)
        .map((item) => item.slice(0, 256))
    : []

/**
 * 把中继推送的记录规整为可保存的日志；字段缺失或格式异常时返回 undefined。
 * 中继已通过认证，这里只防止异常数据撑爆存储或破坏界面。
 */
export function normalizeAuditLog(
  input: unknown,
  source: AuditSource,
): Omit<AuditLog, 'id'> | undefined {
  if (!input || typeof input !== 'object') return undefined
  const row = input as Record<string, unknown>
  if (
    !Number.isSafeInteger(row.timestamp) ||
    (row.timestamp as number) <= 0 ||
    typeof row.status !== 'string' ||
    !STATUSES.has(row.status) ||
    !['pull', 'set'].includes(row.operation as string)
  )
    return undefined
  const latency = row.latencyMs
  return {
    timestamp: row.timestamp as number,
    browserAlias: text(row.browserAlias, 128) || undefined,
    keyHash: text(row.keyHash, 64) || undefined,
    keyName: text(row.keyName, 128) || undefined,
    matchedPolicies: list(row.matchedPolicies),
    returnedCookies: list(row.returnedCookies),
    callerIp: text(row.callerIp, 64),
    userAgent: text(row.userAgent, 512),
    status: row.status,
    latencyMs:
      typeof latency === 'number' && Number.isFinite(latency) && latency >= 0
        ? Math.round(latency)
        : 0,
    operation: row.operation as AuditLog['operation'],
    source,
  }
}

export interface AuditQuery {
  status?: string
  keyName?: string
  from?: number
  to?: number
  limit?: number
  offset?: number
}

/** 按时间倒序筛选并分页；logs 需已按时间倒序排列。 */
export function filterAuditLogs(logs: AuditLog[], query: AuditQuery) {
  const keyName = query.keyName?.trim().toLowerCase()
  const matched = logs.filter(
    (log) =>
      (!query.status || log.status === query.status) &&
      (!keyName || (log.keyName ?? '').toLowerCase().includes(keyName)) &&
      (!query.from || log.timestamp >= query.from) &&
      (!query.to || log.timestamp < query.to),
  )
  const limit = Math.min(Math.max(query.limit ?? 50, 1), 200)
  const offset = Math.max(query.offset ?? 0, 0)
  return { total: matched.length, logs: matched.slice(offset, offset + limit) }
}
