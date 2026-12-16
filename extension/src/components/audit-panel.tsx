import { t } from '@/lib/i18n'
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { dateText, errorText, rpc } from '@/lib/client'
import type { AuditLog } from '@/lib/types'
import { Choice, EmptyState, ErrorAlert } from './panel-helpers'

export const auditLabels: Record<string, string> = {
  ok: '成功',
  empty: '未命中',
  unauthorized: '未授权',
  offline: '离线 / 暂停',
  timeout: '超时',
  error: '错误',
}

const sourceLabels = { local: '本地 MCP', server: '远程服务' } as const

export function AuditPanel() {
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [pending, setPending] = useState(false)
  const [filter, setFilter] = useState('all')
  const [name, setName] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [error, setError] = useState('')
  const sequence = useRef(0)
  async function load(next = 0) {
    const request = ++sequence.current
    setPending(true)
    setError('')
    try {
      const start = from ? new Date(from).getTime() : undefined
      const end = to ? new Date(to).getTime() : undefined
      if (start && end && start >= end) throw new Error('结束时间必须晚于开始时间')
      const page = await rpc<{ total: number; logs: AuditLog[] }>('audit', {
        params: {
          limit: 50,
          offset: next,
          status: filter === 'all' ? undefined : filter,
          keyName: name.trim() || undefined,
          from: start,
          to: end,
        },
      })
      if (request !== sequence.current) return
      setLogs(page.logs)
      setTotal(page.total)
      setOffset(next)
    } catch (error) {
      if (request === sequence.current) setError(errorText(error))
    } finally {
      if (request === sequence.current) setPending(false)
    }
  }
  // 日志保存在扩展本地，无需连接中继即可查看。
  useEffect(() => {
    void load(0)
    return () => {
      sequence.current++
    }
  }, [])
  return (
    <div className="space-y-4">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          void load(0)
        }}
      >
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_160px_auto]">
          <Input
            aria-label={t('密钥名称筛选')}
            placeholder={t('密钥名称')}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={128}
            className="min-w-0"
          />
          <Choice
            label={t('调用状态筛选')}
            value={filter}
            onChange={setFilter}
            options={{ all: '全部状态', ...auditLabels }}
            className="w-full"
          />
          <Button type="submit" disabled={pending}>
            <Search />
            {pending ? t('查询中…') : t('查询')}
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="audit-from">{t('开始时间')}</FieldLabel>
            <Input
              id="audit-from"
              aria-label={t('开始时间')}
              type="datetime-local"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="audit-to">{t('结束时间（不包含）')}</FieldLabel>
            <Input
              id="audit-to"
              aria-label={t('结束时间')}
              type="datetime-local"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </Field>
        </div>
      </form>
      <ErrorAlert error={error} />
      <Card className="gap-0 overflow-hidden py-0 shadow-none">
        {!logs.length ? (
          <EmptyState title={pending ? t('查询中…') : t('暂无记录')} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('时间')}</TableHead>
                <TableHead>{t('密钥')}</TableHead>
                <TableHead>{t('操作')}</TableHead>
                <TableHead>Cookie</TableHead>
                <TableHead>{t('策略')}</TableHead>
                <TableHead>{t('调用方')}</TableHead>
                <TableHead>{t('来源')}</TableHead>
                <TableHead>{t('状态')}</TableHead>
                <TableHead className="text-right">{t('耗时')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.map((log) => (
                <TableRow key={log.id}>
                  <TableCell className="whitespace-nowrap">{dateText(log.timestamp)}</TableCell>
                  <TableCell className="max-w-48 truncate" title={log.keyName}>
                    {log.keyName || t('历史密钥')}
                  </TableCell>
                  <TableCell>{log.operation === 'set' ? t('写入') : t('读取')}</TableCell>
                  <TableCell
                    className="max-w-64 truncate font-mono text-xs"
                    title={log.returnedCookies.join('、')}
                  >
                    {log.returnedCookies.join('、') || '—'}
                  </TableCell>
                  <TableCell className="max-w-64 truncate" title={log.matchedPolicies.join('、')}>
                    {log.matchedPolicies.join('、') || '—'}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{log.callerIp || '—'}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {log.source ? t(sourceLabels[log.source]) : '—'}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        log.status === 'error' || log.status === 'timeout'
                          ? 'destructive'
                          : 'secondary'
                      }
                    >
                      {t(auditLabels[log.status] || log.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap tabular-nums">
                    {log.latencyMs} ms
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      <div className="flex items-center justify-between gap-4">
        <span className="text-sm text-muted-foreground">
          {t('共 {count} 条', { count: total })}
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={t('上一页')}
            disabled={pending || offset === 0}
            onClick={() => void load(Math.max(0, offset - 50))}
          >
            <ChevronLeft />
          </Button>
          <span className="min-w-6 text-center text-sm tabular-nums">
            {Math.floor(offset / 50) + 1}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={t('下一页')}
            disabled={pending || offset + 50 >= total}
            onClick={() => void load(offset + 50)}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  )
}
