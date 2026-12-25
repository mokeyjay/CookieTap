import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowUpRight, Plus, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ReadingButton } from '@/components/reading-button'
import { BrandLogo } from '@/components/brand-logo'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ConnectionPill, ErrorAlert, IconAction, StatusPill } from '@/components/panel-helpers'
import { cn } from '@/lib/utils'
import { normalizeHost } from './lib/engine'
import { auditTones, connectionError, connectionStatus, errorText, rpc } from './lib/client'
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
  const [site, setSite] = useState('')
  const sequence = useRef(0)
  async function load() {
    const request = ++sequence.current
    try {
      const value = await rpc<AppState>('state')
      if (request !== sequence.current) return
      // 状态与日志一起更新，避免弹窗先显示空列表再跳动。
      // 日志保存在扩展本地，未连接时也能查看。
      const page = await rpc<{ logs: AuditLog[] }>('audit', { params: { limit: 5 } }).catch(
        () => undefined,
      )
      if (request !== sequence.current) return
      setData(value)
      setError(page ? '' : '日志查询失败')
      if (page) setLogs(page.logs)
    } catch (error) {
      if (request === sequence.current) setError(errorText(error))
    }
  }
  useEffect(() => {
    // activeTab 只在用户点开弹窗时提供当前标签页地址。
    void chrome.tabs
      .query({ active: true, currentWindow: true })
      .then(([tab]) => {
        if (/^https?:/.test(tab?.url ?? '')) setSite(normalizeHost(tab.url!))
      })
      .catch(() => {})
  }, [])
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
  const online = data?.status.state === 'online'
  const paused = !!data?.settings.paused
  return (
    <TooltipProvider>
      <div className="w-90">
        <header className="flex items-center gap-2 border-b bg-card px-4 py-3">
          <BrandLogo />
          <span className="mr-auto text-base font-semibold">CookieTap</span>
          {data ? (
            <ConnectionPill status={data.status} />
          ) : (
            <StatusPill tone="idle">{t('加载中')}</StatusPill>
          )}
          <IconAction label={t('刷新最近记录')} onClick={() => void load()}>
            <RefreshCw />
          </IconAction>
        </header>
        <div className="space-y-4 p-4">
          <section
            className={cn(
              'space-y-4 rounded-xl border bg-card p-4 shadow-xs',
              paused && 'border-warning/50 bg-warning/10',
            )}
          >
            <div className="space-y-0.5">
              <h1 className="text-base font-semibold">
                {t(
                  paused
                    ? '已暂停，Agent 无法访问 Cookie'
                    : online
                      ? 'Agent 可以访问已授权的 Cookie'
                      : '尚未连接',
                )}
              </h1>
              {data?.status.state === 'offline' && !paused && (
                <p className="pb-1 text-sm leading-relaxed text-muted-foreground">
                  {t(connectionStatus(data.status).detail)}
                </p>
              )}
              <p className="truncate text-sm text-muted-foreground" title={data?.settings.alias}>
                {data?.settings.alias || t('当前浏览器')}
              </p>
            </div>
            {online && (
              <ReadingButton
                className="w-full"
                paused={paused}
                disabled={busy}
                onChange={(value) => void pause(value)}
              />
            )}
          </section>
          <ErrorAlert error={error || (data ? connectionError(data.status) : '')} />
          <section className="space-y-2">
            <h2 className="text-xs font-medium text-muted-foreground">{t('最近调用')}</h2>
            {logs.length ? (
              <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-xs">
                {logs.map((log) => (
                  <li key={log.id} className="flex items-center gap-3 px-3 py-2 text-xs">
                    <span className="min-w-0 flex-1 truncate font-medium" title={log.keyName}>
                      {log.keyName || t('历史密钥')}
                    </span>
                    <StatusPill tone={auditTones[log.status] ?? 'idle'}>
                      {t(labels[log.status] || log.status)}
                    </StatusPill>
                    <time className="text-muted-foreground tabular-nums">
                      {new Date(log.timestamp).toLocaleTimeString(
                        language === 'en' ? 'en-US' : 'zh-CN',
                        { hour: '2-digit', minute: '2-digit', hour12: false },
                      )}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                {t('暂无记录')}
              </p>
            )}
          </section>
          <div className="space-y-2">
            {site && (
              <Button
                variant="outline"
                className="w-full"
                title={site}
                onClick={() => {
                  void chrome.tabs
                    .create({
                      url: chrome.runtime.getURL('options.html#new=' + encodeURIComponent(site)),
                    })
                    .then(() => window.close())
                    .catch((error) => toast.error(t(errorText(error))))
                }}
              >
                <Plus />
                <span className="truncate">{t('为 {site} 新建策略', { site })}</span>
              </Button>
            )}
            <Button
              className="w-full"
              onClick={() => {
                void chrome.runtime
                  .openOptionsPage()
                  .catch((error) => toast.error(t(errorText(error))))
                window.close()
              }}
            >
              {t('打开控制台')}
              <ArrowUpRight />
            </Button>
          </div>
        </div>
        <Toaster theme="light" closeButton />
      </div>
    </TooltipProvider>
  )
}
void initializeLanguage()
  .catch(() => {})
  .then(() => createRoot(document.getElementById('root')!).render(<Popup />))
