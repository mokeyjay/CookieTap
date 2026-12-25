import { t } from '@/lib/i18n'
import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { describeExtras, describeNames, describeSite } from '@/lib/describe'
import type { Policy } from '@/lib/types'
import { cn } from '@/lib/utils'
import { IconAction, StatusPill } from './panel-helpers'

const maxNames = 4

export function CookieNames({ policy }: { policy: Pick<Policy, 'cookieName'> }) {
  const names = describeNames(policy.cookieName)
  if (!names.length) return <StatusPill tone="warn">{t('全部 Cookie')}</StatusPill>
  return (
    <>
      {names.slice(0, maxNames).map((name) => (
        <code
          key={name}
          title={name}
          className="max-w-48 truncate rounded-md bg-muted px-1.5 py-0.5 text-xs"
        >
          {name}
        </code>
      ))}
      {names.length > maxNames && (
        <span className="text-xs text-muted-foreground" title={names.slice(maxNames).join(', ')}>
          +{names.length - maxNames}
        </span>
      )}
    </>
  )
}

export function PolicyTable({
  policies,
  granted,
  busy,
  onEdit,
  onDelete,
  onToggle,
  onGrant,
}: {
  policies: Policy[]
  granted: Record<string, boolean>
  busy: boolean
  onEdit: (policy: Policy) => void
  onDelete: (policy: Policy) => void
  onToggle: (policy: Policy, enabled: boolean) => void
  onGrant: (policy: Policy) => void
}) {
  return (
    <Card className="gap-0 overflow-hidden py-0 shadow-xs">
      <ul className="divide-y">
        {policies.map((policy) => {
          const extras = describeExtras(policy)
          return (
            <li
              key={policy.id}
              className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4 sm:flex-nowrap sm:px-5"
            >
              <div
                className={cn(
                  'min-w-0 basis-full space-y-2 sm:flex-1 sm:basis-0',
                  !policy.enabled && 'opacity-55',
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 truncate text-base font-semibold" title={policy.name}>
                    {policy.name}
                  </span>
                  {policy.allowWrite && <Badge variant="outline">{t('可写')}</Badge>}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
                  <span className="min-w-0 break-all">{describeSite(policy.domain)}</span>
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <CookieNames policy={policy} />
                  </span>
                </div>
                {extras.length > 0 && (
                  <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs break-all text-muted-foreground">
                    {extras.map((extra) => (
                      <span key={extra.label}>
                        {t('{label}：{text}', { label: t(extra.label), text: extra.text })}
                      </span>
                    ))}
                  </p>
                )}
              </div>
              {granted[policy.id] ? (
                <StatusPill tone="ok">{t('已授权')}</StatusPill>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  title={t('浏览器还没有允许扩展读取这个网站')}
                  className="border-warning/50 bg-warning/10 text-warning-foreground hover:bg-warning/20 hover:text-warning-foreground"
                  onClick={() => onGrant(policy)}
                >
                  {t('授权')}
                </Button>
              )}
              <div className="ml-auto flex items-center gap-1 sm:ml-0">
                <Switch
                  className="mr-2"
                  aria-label={t('启用策略：{name}', { name: policy.name })}
                  checked={policy.enabled}
                  disabled={busy}
                  onCheckedChange={(enabled) => onToggle(policy, enabled)}
                />
                <IconAction
                  label={t('编辑策略：{name}', { name: policy.name })}
                  disabled={busy}
                  onClick={() => onEdit(policy)}
                >
                  <Pencil />
                </IconAction>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('策略操作：{name}', { name: policy.name })}
                      disabled={busy}
                    >
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem variant="destructive" onSelect={() => onDelete(policy)}>
                      <Trash2 />
                      {t('删除')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
