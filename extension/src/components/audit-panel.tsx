import { t } from '@/lib/i18n'
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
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
import { auditTones, dateText, errorText, rpc } from '@/lib/client'
import type { AuditLog } from '@/lib/types'
import { DateTimePicker } from './date-time-picker'
import { Choice, EmptyState, ErrorAlert, StatusPill } from './panel-helpers'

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
      <Card className="px-4 py-4 shadow-xs">
        <form
          className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_9rem_12.5rem_12.5rem_auto]"
          onSubmit={(event) => {
            event.preventDefault()
            void load(0)
          }}
        >
          <Field className="gap-1.5">
            <FieldLabel htmlFor="audit-key" className="text-xs">
              {t('密钥名称')}
            </FieldLabel>
            <Input
              id="audit-key"
              aria-label={t('密钥名称筛选')}
              placeholder={t('不限')}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={128}
              className="min-w-0"
            />
          </Field>
          <Field className="gap-1.5">
            <FieldLabel htmlFor="audit-status" className="text-xs">
              {t('状态')}
            </FieldLabel>
            <Choice
              id="audit-status"
              label={t('调用状态筛选')}
              value={filter}
              onChange={setFilter}
              options={{ all: '全部状态', ...auditLabels }}
              className="w-full"
            />
          </Field>
          <Field className="gap-1.5">
            <FieldLabel htmlFor="audit-from" className="text-xs">
              {t('开始时间')}
            </FieldLabel>
            <DateTimePicker
              id="audit-from"
              label="开始时间"
              placeholder="不限"
              value={from}
              onChange={setFrom}
            />
          </Field>
          <Field className="gap-1.5">
            <FieldLabel htmlFor="audit-to" className="text-xs">
              {t('结束时间（不包含）')}
            </FieldLabel>
            <DateTimePicker
              id="audit-to"
              label="结束时间"
              placeholder="不限"
              value={to}
              onChange={setTo}
            />
          </Field>
          <Button type="submit" disabled={pending}>
            <Search />
            {pending ? t('查询中…') : t('查询')}
          </Button>
        </form>
      </Card>
      <ErrorAlert error={error} />
      <Card className="gap-0 overflow-hidden py-0 shadow-xs">
        {!logs.length ? (
          <EmptyState
            title={pending ? '查询中…' : '暂无记录'}
            description={pending ? undefined : 'Agent 或脚本调用后，记录会出现在这里'}
          />
        ) : (
          <Table className="[&_td]:py-2.5 [&_td:first-child]:pl-5 [&_td:last-child]:pr-5 [&_th]:text-xs [&_th]:text-muted-foreground [&_th:first-child]:pl-5 [&_th:last-child]:pr-5">
            <TableHeader className="bg-muted/50">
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
                  <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums">
                    {dateText(log.timestamp)}
                  </TableCell>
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
                    <StatusPill tone={auditTones[log.status] ?? 'idle'}>
                      {t(auditLabels[log.status] || log.status)}
                    </StatusPill>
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
