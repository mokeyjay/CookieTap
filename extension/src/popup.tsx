import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowUpRight, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { ReadingButton } from '@/components/reading-button'
import { BrandLogo } from '@/components/brand-logo'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { EmptyState, ErrorAlert, IconAction } from '@/components/panel-helpers'
import { connectionError, rpc, errorText, statusLabels } from './lib/client'
import type { AppState, AuditLog } from './lib/types'
import { initializeLanguage, t, useLanguage } from './lib/i18n'
import './style.css'

const labels: Record<string, string> = {
  ok: '成功',
  empty: '未命中',
  unauthorized: '未授权',
  offline: '离线',
  timeout: '超时',
  error: '错误',
}
function Popup() {
  const language = useLanguage()
  const [data, setData] = useState<AppState>()
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const sequence = useRef(0)
  async function load() {
    const request = ++sequence.current
    try {
      const value = await rpc<AppState>('state')
      if (request !== sequence.current) return
      setData(value)
      setError('')
      if (value.status.state === 'online') {
        const page = await rpc<{ logs: AuditLog[] }>('audit', { params: { limit: 5 } })
        if (request === sequence.current) setLogs(page.logs)
      } else setLogs([])
    } catch (error) {
      if (request === sequence.current) setError(errorText(error))
    }
  }
  useEffect(() => {
    void load()
    const changed = () => {
      void load()
    }
    chrome.storage.onChanged.addListener(changed)
    return () => {
      sequence.current++
      chrome.storage.onChanged.removeListener(changed)
    }
  }, [])
  async function pause(paused: boolean) {
    setBusy(true)
    try {
      await rpc('pause', { paused })
      await load()
    } catch (error) {
      setError(errorText(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <TooltipProvider>
      <div className="w-90 space-y-4 p-4">
        <header className="flex items-center gap-2">
          <BrandLogo />
          <span className="mr-auto font-semibold">CookieTap</span>
          <Badge
            variant={
              data && ['auth_error', 'error'].includes(data.status.state)
                ? 'destructive'
                : 'secondary'
            }
          >
            {data ? t(statusLabels[data.status.state]) : t('加载中')}
          </Badge>
          <IconAction label={t('刷新最近记录')} onClick={() => void load()}>
            <RefreshCw />
          </IconAction>
        </header>
        <Card className="gap-4 py-4 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between gap-2 px-4">
            <CardTitle
              className="min-w-0 truncate text-sm font-medium"
              title={data?.settings.alias}
            >
              {data?.settings.alias || t('当前浏览器')}
            </CardTitle>
            {data?.settings.paused && <Badge variant="outline">{t('已暂停')}</Badge>}
          </CardHeader>
          {data?.status.state === 'online' && (
            <CardContent className="px-4">
              <ReadingButton
                className="w-full"
                paused={!!data?.settings.paused}
                disabled={!data || busy}
                onChange={(value) => void pause(value)}
              />
            </CardContent>
          )}
        </Card>
        <ErrorAlert error={error || (data ? connectionError(data.status) : '')} />
        <Card className="gap-0 overflow-hidden py-0 shadow-none">
          {logs.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('密钥')}</TableHead>
                  <TableHead>{t('状态')}</TableHead>
                  <TableHead className="text-right">{t('时间')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell>
                      <div className="max-w-32 truncate text-xs" title={log.keyName}>
                        {log.keyName || t('历史密钥')}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{t(labels[log.status] || log.status)}</Badge>
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {new Date(log.timestamp).toLocaleTimeString(
                        language === 'en' ? 'en-US' : 'zh-CN',
                        {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        },
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <EmptyState
              title={data?.status.state === 'online' ? t('暂无记录') : t('服务端未连接')}
            />
          )}
        </Card>
        <Button
          className="w-full"
          onClick={() => {
            void chrome.runtime.openOptionsPage().catch((error) => toast.error(t(errorText(error))))
            window.close()
          }}
        >
          {t('打开管理控制台')}
          <ArrowUpRight />
        </Button>
        <Toaster theme="light" closeButton />
      </div>
    </TooltipProvider>
  )
}
void initializeLanguage()
  .catch(() => {})
  .then(() => createRoot(document.getElementById('root')!).render(<Popup />))
