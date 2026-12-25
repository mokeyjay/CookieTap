import { t } from '@/lib/i18n'
import { ExternalLink, FileText } from 'lucide-react'
import { BrandLogo } from '@/components/brand-logo'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { APP_VERSION } from '@/lib/version'
import { ConnectionPill } from '@/components/panel-helpers'
import { dateText } from '@/lib/client'
import { httpAddress } from '@/lib/storage'
import { connectionAddress, connectionMode } from '@/lib/local-mcp'
import type { AppState } from '@/lib/types'
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table'

export function AboutPanel({
  data,
  granted,
}: {
  data: AppState
  granted: Record<string, boolean>
}) {
  const online = data.status.state === 'online'
  let server = t('未配置')
  if (connectionAddress(data.settings)) {
    try {
      server = httpAddress(connectionAddress(data.settings))
    } catch {
      /* 不展示可能含凭证的无效地址。 */
    }
  }
  const rows = [
    ['连接方式', t(connectionMode(data.settings) === 'local' ? '本地 MCP' : 'HTTP / 远程服务')],
    ['访问状态', t(data.settings.paused ? '已暂停' : online ? '可用' : '不可用')],
    ['连接地址', server],
    ['浏览器别名', data.settings.alias || '—'],
    [
      '已启用策略',
      `${data.policies.filter((policy) => policy.enabled).length} / ${data.policies.length}`,
    ],
    [
      '已授权策略',
      `${data.policies.filter((policy) => granted[policy.id]).length} / ${data.policies.length}`,
    ],
    ['密钥', String(data.keys.length)],
    ['已注册密钥', online ? String(data.status.registered) : '—'],
    ['最近连接', data.status.lastConnected ? dateText(data.status.lastConnected) : t('从未连接')],
  ]
  return (
    <Card className="max-w-2xl overflow-hidden pt-0 shadow-xs">
      <div className="flex items-center gap-4 border-b bg-muted/60 px-6 py-6">
        <BrandLogo className="size-14" />
        <div className="space-y-1">
          <p className="text-xl font-semibold">CookieTap</p>
          <p className="text-sm text-muted-foreground">{t('让 Agent 按策略使用浏览器的 Cookie')}</p>
        </div>
        <span className="ml-auto self-start text-sm text-muted-foreground">v{APP_VERSION}</span>
      </div>
      <CardContent className="space-y-5">
        <Table>
          <TableBody>
            <TableRow>
              <TableCell className="text-muted-foreground">{t('连接状态')}</TableCell>
              <TableCell className="flex justify-end">
                <ConnectionPill status={data.status} />
              </TableCell>
            </TableRow>
            {rows.map(([label, value]) => (
              <TableRow key={label}>
                <TableCell className="text-muted-foreground">{t(label)}</TableCell>
                <TableCell className="max-w-64 whitespace-normal break-all text-right">
                  {value}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <a
              href="https://github.com/mokeyjay/CookieTap"
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink />
              {t('开源仓库')}
            </a>
          </Button>
          <Button variant="outline" asChild>
            <a href="THIRD_PARTY_NOTICES.txt" target="_blank" rel="noopener noreferrer">
              <FileText />
              {t('第三方许可')}
            </a>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
