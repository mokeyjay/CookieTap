import { t } from '@/lib/i18n'
import { useEffect, useState } from 'react'
import {
  Copy,
  Eye,
  EyeOff,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Terminal,
  Trash2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Switch } from '@/components/ui/switch'
import { dateText } from '@/lib/client'
import type { AccessKey, Policy } from '@/lib/types'
import { IconAction, StatusPill } from './panel-helpers'

const maxPolicies = 6

function Secret({ item, onCopy }: { item: AccessKey; onCopy: (value: string) => void }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    setVisible(false)
  }, [item.secret])
  return (
    <InputGroup className="min-w-0 flex-1 basis-64 bg-muted/50">
      <InputGroupInput
        aria-label={t('密钥：{name}', { name: item.name })}
        type={visible ? 'text' : 'password'}
        value={item.secret}
        readOnly
        className="font-mono text-xs"
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          type="button"
          size="icon-sm"
          aria-label={t(visible ? '隐藏密钥：{name}' : '显示密钥：{name}', { name: item.name })}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </InputGroupButton>
        <InputGroupButton
          type="button"
          size="icon-sm"
          aria-label={t('复制密钥：{name}', { name: item.name })}
          onClick={() => onCopy(item.secret)}
        >
          <Copy />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}
export function KeyTable({
  keys,
  policies,
  local,
  busy,
  onCopy,
  onEdit,
  onToggle,
  onCurl,
  onMcp,
  onReset,
  onDelete,
}: {
  keys: AccessKey[]
  policies: Policy[]
  /** 本地 MCP 模式下优先展示 MCP 配置，否则优先展示 curl。 */
  local: boolean
  busy: boolean
  onCopy: (value: string) => void
  onEdit: (key: AccessKey) => void
  onToggle: (key: AccessKey, enabled: boolean) => void
  onCurl: (key: AccessKey) => void
  onMcp: (key: AccessKey) => void
  onReset: (key: AccessKey) => void
  onDelete: (key: AccessKey) => void
}) {
  return (
    <ul className="space-y-4">
      {keys.map((item) => {
        const expired = !!item.expiresAt && item.expiresAt <= Date.now()
        const usage = [
          { label: '复制 MCP 配置', icon: Copy, action: () => onMcp(item) },
          { label: '复制 curl', icon: Terminal, action: () => onCurl(item) },
        ]
        // 按当前连接方式把最常用的一种放在外面。
        const [main, other] = local ? usage : usage.reverse()
        return (
          <li key={item.id}>
            <Card className="gap-4 px-4 py-4 shadow-xs sm:px-5">
              <div className="flex items-center gap-3">
                <span className="min-w-0 truncate text-base font-semibold" title={item.name}>
                  {item.name}
                </span>
                {expired ? (
                  <StatusPill tone="bad">{t('已过期')}</StatusPill>
                ) : (
                  !item.enabled && <StatusPill tone="idle">{t('已禁用')}</StatusPill>
                )}
                <div className="ml-auto flex items-center gap-1">
                  <Switch
                    className="mr-2"
                    aria-label={t('启用密钥：{name}', { name: item.name })}
                    checked={item.enabled}
                    disabled={busy || expired || !item.policyIds.length}
                    onCheckedChange={(enabled) => onToggle(item, enabled)}
                  />
                  <IconAction
                    label={t('编辑密钥：{name}', { name: item.name })}
                    disabled={busy}
                    onClick={() => onEdit(item)}
                  >
                    <Pencil />
                  </IconAction>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('密钥操作：{name}', { name: item.name })}
                        disabled={busy}
                      >
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={other.action}>
                        <other.icon />
                        {t(other.label)}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={() => onReset(item)}>
                        <RefreshCw />
                        {t('重新生成')}
                      </DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onSelect={() => onDelete(item)}>
                        <Trash2 />
                        {t('删除')}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Secret item={item} onCopy={onCopy} />
                <Button type="button" variant="outline" onClick={main.action}>
                  <main.icon />
                  {t(main.label)}
                </Button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t pt-3 text-xs text-muted-foreground">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span>{t('可访问')}</span>
                  {item.policyIds.length ? (
                    item.policyIds.slice(0, maxPolicies).map((id) => {
                      const policy = policies.find((policy) => policy.id === id)
                      return (
                        <span
                          key={id}
                          className="max-w-56 truncate rounded-md bg-muted px-1.5 py-0.5 text-foreground"
                          title={policy?.name}
                        >
                          {policy?.name || t('已删除')}
                          {policy?.allowWrite && ' · ' + t('可写')}
                        </span>
                      )
                    })
                  ) : (
                    <span>{t('未绑定策略')}</span>
                  )}
                  {item.policyIds.length > maxPolicies && (
                    <span
                      title={item.policyIds
                        .slice(maxPolicies)
                        .map((id) => policies.find((policy) => policy.id === id)?.name)
                        .join(', ')}
                    >
                      +{item.policyIds.length - maxPolicies}
                    </span>
                  )}
                </div>
                <span>
                  {item.expiresAt
                    ? t('{time} 过期', { time: dateText(item.expiresAt) })
                    : t('永不过期')}
                </span>
              </div>
            </Card>
          </li>
        )
      })}
    </ul>
  )
}
