import { DEFAULT_AUDIT_LIMIT, filterAuditLogs, validAuditLimit, type AuditQuery } from './audit-log'
import type { AuditLog } from './types'

// 调用日志保存在扩展本地 IndexedDB：本地 MCP 与远程服务的记录写入同一处，
// 切换连接方式或中继未运行时仍可查看。
const DB_NAME = 'cookietap-audit'
const STORE = 'logs'
const LIMIT_KEY = 'auditLimit'

let opening: Promise<IDBDatabase> | undefined
function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true })
      store.createIndex('timestamp', 'timestamp')
    }
    request.onsuccess = () => {
      const db = request.result
      db.onclose = () => {
        opening = undefined
      }
      resolve(db)
    }
    request.onerror = () => reject(request.error ?? new Error('无法打开日志库'))
  }).catch((error) => {
    opening = undefined
    throw error
  })
  return opening
}
function done(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('日志写入失败'))
    transaction.onabort = () => reject(transaction.error ?? new Error('日志写入已中止'))
  })
}

export async function auditLimit(): Promise<number> {
  const data = await chrome.storage.local.get(LIMIT_KEY)
  return validAuditLimit(data[LIMIT_KEY]) ? data[LIMIT_KEY] : DEFAULT_AUDIT_LIMIT
}

/** 超出上限时按写入顺序从最老的记录开始删除。 */
function trim(store: IDBObjectStore, limit: number) {
  const count = store.count()
  count.onsuccess = () => {
    let excess = count.result - limit
    if (excess <= 0) return
    const cursor = store.openCursor()
    cursor.onsuccess = () => {
      const current = cursor.result
      if (!current || excess <= 0) return
      current.delete()
      excess--
      current.continue()
    }
  }
}

// 串行写入，避免并发追加与裁剪交错导致超出上限。
let queue = Promise.resolve()
function serial<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task)
  queue = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

export function appendAuditLog(row: Omit<AuditLog, 'id'>): Promise<void> {
  return serial(async () => {
    const [db, limit] = await Promise.all([open(), auditLimit()])
    const transaction = db.transaction(STORE, 'readwrite')
    const store = transaction.objectStore(STORE)
    store.add(row)
    trim(store, limit)
    await done(transaction)
  })
}

export function setAuditLimit(limit: number): Promise<void> {
  if (!validAuditLimit(limit)) return Promise.reject(new Error('最大日志数量无效'))
  return serial(async () => {
    await chrome.storage.local.set({ [LIMIT_KEY]: limit })
    const db = await open()
    const transaction = db.transaction(STORE, 'readwrite')
    trim(transaction.objectStore(STORE), limit)
    await done(transaction)
  })
}

export async function queryAuditLogs(query: AuditQuery) {
  const db = await open()
  const transaction = db.transaction(STORE, 'readonly')
  const range =
    query.from || query.to
      ? IDBKeyRange.bound(query.from ?? 0, query.to ?? Number.MAX_SAFE_INTEGER, false, !!query.to)
      : undefined
  const request = transaction.objectStore(STORE).index('timestamp').getAll(range)
  const logs = await new Promise<AuditLog[]>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as AuditLog[])
    request.onerror = () => reject(request.error ?? new Error('日志查询失败'))
  })
  // 索引按时间升序；同一毫秒内再按写入顺序，统一转为最新在前。
  logs.sort((a, b) => b.timestamp - a.timestamp || b.id - a.id)
  return filterAuditLogs(logs, query)
}
