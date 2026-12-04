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
import { Badge } from '@/components/ui/badge'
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { dateText } from '@/lib/client'
import type { AccessKey, Policy } from '@/lib/types'
import { IconAction } from './panel-helpers'

function Secret({ item, onCopy }: { item: AccessKey; onCopy: (value: string) => void }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    setVisible(false)
  }, [item.secret])
  return (
    <InputGroup className="min-w-64">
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
    <Card className="gap-0 overflow-hidden py-0 shadow-none">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('名称')}</TableHead>
            <TableHead>{t('密钥')}</TableHead>
            <TableHead>{t('策略')}</TableHead>
            <TableHead>{t('过期时间')}</TableHead>
            <TableHead>{t('启用')}</TableHead>
            <TableHead className="text-right">{t('操作')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {keys.map((item) => {
            const expired = !!item.expiresAt && item.expiresAt <= Date.now()
            return (
              <TableRow key={item.id}>
                <TableCell>
                  <div className="min-w-28 font-medium">{item.name}</div>
                  {expired && (
                    <Badge variant="outline" className="mt-1">
                      {t('已过期')}
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Secret item={item} onCopy={onCopy} />
                </TableCell>
                <TableCell>
                  <div className="flex min-w-32 max-w-64 flex-wrap gap-1">
                    {item.policyIds.map((id) => (
                      <Badge key={id} variant="secondary">
                        {policies.find((policy) => policy.id === id)?.name || t('已删除')}
                      </Badge>
                    ))}
                  </div>
                </TableCell>
                <TableCell className="whitespace-nowrap text-xs">
                  {item.expiresAt ? dateText(item.expiresAt) : t('不限')}
                </TableCell>
                <TableCell>
                  <Switch
                    aria-label={t('启用密钥：{name}', { name: item.name })}
                    checked={item.enabled}
                    disabled={busy || expired || !item.policyIds.length}
                    onCheckedChange={(enabled) => onToggle(item, enabled)}
                  />
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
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
                        <DropdownMenuItem onSelect={() => onMcp(item)}>
                          <Copy />
                          {t('复制 MCP 配置')}
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onCurl(item)}>
                          <Terminal />
                          {t('复制 curl')}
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
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </Card>
  )
}
