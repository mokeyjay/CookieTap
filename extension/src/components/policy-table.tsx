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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { modes } from '@/lib/engine'
import type { Policy } from '@/lib/types'
import { IconAction } from './panel-helpers'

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
    <Card className="gap-0 overflow-hidden py-0 shadow-none">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('策略')}</TableHead>
            <TableHead>{t('域名')}</TableHead>
            <TableHead>{t('路径')}</TableHead>
            <TableHead>{t('Cookie 名称')}</TableHead>
            <TableHead>{t('授权')}</TableHead>
            <TableHead>{t('启用')}</TableHead>
            <TableHead className="text-right">{t('操作')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {policies.map((policy) => (
            <TableRow key={policy.id}>
              <TableCell>
                <div className="min-w-36 font-medium">{policy.name}</div>
                {policy.jsonExtract && (
                  <code
                    className="mt-1 block max-w-64 truncate text-xs text-muted-foreground"
                    title={policy.jsonExtract.jsonPath}
                  >
                    {policy.jsonExtract.jsonPath}
                  </code>
                )}
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  <code className="max-w-52 truncate text-xs" title={policy.domain.pattern}>
                    {policy.domain.pattern}
                  </code>
                  <Badge variant="outline">{t(modes[policy.domain.mode])}</Badge>
                </div>
              </TableCell>
              <TableCell>
                <code className="block max-w-48 truncate text-xs" title={policy.path?.pattern}>
                  {policy.path?.pattern || '—'}
                </code>
              </TableCell>
              <TableCell>
                <code
                  className="block max-w-48 truncate text-xs"
                  title={policy.cookieName?.pattern}
                >
                  {policy.cookieName?.pattern || '—'}
                </code>
              </TableCell>
              <TableCell>
                {granted[policy.id] ? (
                  <Badge variant="secondary">{t('已授权')}</Badge>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => onGrant(policy)}
                  >
                    {t('授权')}
                  </Button>
                )}
              </TableCell>
              <TableCell>
                <Switch
                  aria-label={t('启用策略：{name}', { name: policy.name })}
                  checked={policy.enabled}
                  disabled={busy}
                  onCheckedChange={(enabled) => onToggle(policy, enabled)}
                />
              </TableCell>
              <TableCell>
                <div className="flex justify-end gap-1">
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
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  )
}
