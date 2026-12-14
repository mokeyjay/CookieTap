import { t } from '@/lib/i18n'
import { ExternalLink, FileText } from 'lucide-react'
import { BrandLogo } from '@/components/brand-logo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { APP_VERSION } from '@/lib/version'
import { dateText, statusLabels } from '@/lib/client'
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
    ['读取状态', t(data.settings.paused ? '已暂停' : online ? '可用' : '不可用')],
    ['服务端地址', server],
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
    <Card className="max-w-xl shadow-none">
      <CardContent className="space-y-5">
        <div className="flex items-center gap-3">
          <BrandLogo className="size-8" />
          <span className="text-xl font-semibold">CookieTap</span>
          <Badge variant="secondary" className="ml-auto">
            v{APP_VERSION}
          </Badge>
        </div>
        <Separator />
        <Table>
          <TableBody>
            <TableRow>
              <TableCell className="text-muted-foreground">{t('连接状态')}</TableCell>
              <TableCell className="text-right">
                <Badge
                  variant={
                    data.status.state === 'auth_error' || data.status.state === 'error'
                      ? 'destructive'
                      : 'secondary'
                  }
                >
                  {t(statusLabels[data.status.state])}
                </Badge>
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
