import { t } from '@/lib/i18n'
import { useState, type FormEvent } from 'react'
import { Search } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Switch } from '@/components/ui/switch'
import { errorText, rpc } from '@/lib/client'
import { toLocalDateTime } from '@/lib/date-time'
import { describeNames, describeSite, matchesPolicy } from '@/lib/describe'
import { newSecret } from '@/lib/storage'
import type { AccessKey, Policy } from '@/lib/types'
import { cn } from '@/lib/utils'
import { DateTimePicker } from './date-time-picker'
import { ErrorAlert } from './panel-helpers'

export function KeyDialog({
  initial,
  policies,
  onClose,
  onSaved,
}: {
  initial: AccessKey | 'new'
  policies: Policy[]
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const editing = initial !== 'new'
  const [name, setName] = useState(editing ? initial.name : '')
  const [ids, setIds] = useState<string[]>(editing ? initial.policyIds : [])
  const [expiry, setExpiry] = useState(
    editing && initial.expiresAt ? toLocalDateTime(new Date(initial.expiresAt)) : '',
  )
  const [today] = useState(() => new Date())
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    try {
      const now = Date.now()
      const key: AccessKey = {
        id: editing ? initial.id : crypto.randomUUID(),
        name: name.trim(),
        secret: editing ? initial.secret : newSecret(),
        policyIds: ids,
        enabled: editing ? initial.enabled : true,
        expiresAt: expiry ? new Date(expiry).getTime() : undefined,
        createdAt: editing ? initial.createdAt : now,
        updatedAt: now,
      }
      await rpc('key.save', { key })
      await onSaved()
    } catch (error) {
      setError(errorText(error))
    } finally {
      setPending(false)
    }
  }
  // 仅在打开时把已绑定的排到前面，勾选过程中保持顺序不变，避免列表跳动。
  const [ordered] = useState(() => [
    ...policies.filter((policy) => ids.includes(policy.id)),
    ...policies.filter((policy) => !ids.includes(policy.id)),
  ])
  const [query, setQuery] = useState('')
  const [onlySelected, setOnlySelected] = useState(false)
  const many = policies.length > 5
  const shown = ordered.filter(
    (policy) => (!onlySelected || ids.includes(policy.id)) && matchesPolicy(policy, query),
  )
  const unselected = shown.filter((policy) => !ids.includes(policy.id))
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden bg-card p-0 sm:max-w-2xl"
        showCloseButton={!pending}
      >
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>{editing ? t('编辑密钥') : t('创建访问密钥')}</DialogTitle>
        </DialogHeader>
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={submit}>
          <div className="relative min-h-0 flex-1 space-y-6 overflow-y-auto p-6">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field className="gap-2">
                <FieldLabel htmlFor="key-name">{t('密钥名称')}</FieldLabel>
                <Input
                  id="key-name"
                  aria-label={t('密钥名称')}
                  autoFocus
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={128}
                  required
                />
              </Field>
              <Field className="gap-2">
                <FieldLabel htmlFor="key-expiry">{t('过期时间（可选）')}</FieldLabel>
                <DateTimePicker
                  id="key-expiry"
                  label="过期时间"
                  placeholder="永不过期"
                  // 选某天过期，默认当天结束时才失效。
                  defaultTime="23:59"
                  minDate={today}
                  value={expiry}
                  onChange={setExpiry}
                />
              </Field>
            </div>
            <div role="group" aria-labelledby="key-policies" className="space-y-3">
              <div className="space-y-1">
                <div className="flex min-h-6 items-center gap-2">
                  <span id="key-policies" className="text-sm font-medium">
                    {t('绑定策略')}
                  </span>
                  <span aria-live="polite" className="text-xs text-muted-foreground tabular-nums">
                    {t('已选 {count} / {total}', { count: ids.length, total: policies.length })}
                  </span>
                  {ids.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      className="ml-auto"
                      onClick={() => setIds([])}
                    >
                      {t('清空已选')}
                    </Button>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('使用该密钥时，只能访问这里勾选的策略')}
                </p>
              </div>
              {many && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <InputGroup className="min-w-0 flex-1 basis-56">
                    <InputGroupAddon>
                      <Search />
                    </InputGroupAddon>
                    <InputGroupInput
                      type="search"
                      aria-label={t('搜索策略')}
                      placeholder={t('搜索策略名称、域名或 Cookie')}
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      onKeyDown={(event) => {
                        // 回车只用于搜索，不提交整个表单。
                        if (event.key === 'Enter') event.preventDefault()
                      }}
                    />
                  </InputGroup>
                  <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <Switch
                      aria-label={t('只看已选')}
                      checked={onlySelected}
                      onCheckedChange={setOnlySelected}
                    />
                    {t('只看已选')}
                  </label>
                </div>
              )}
              <div className={cn('relative overflow-y-auto rounded-lg border', many && 'h-80')}>
                {query.trim() && shown.length > 0 && (
                  <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-muted px-3 py-1.5 text-xs text-muted-foreground">
                    {t('找到 {count} 条', { count: shown.length })}
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      className="text-primary hover:text-primary"
                      disabled={!unselected.length}
                      onClick={() => setIds([...ids, ...unselected.map((policy) => policy.id)])}
                    >
                      {t('全部勾选')}
                    </Button>
                  </div>
                )}
                {shown.length ? (
                  <ul className="divide-y">
                    {shown.map((policy) => (
                      <li key={policy.id}>
                        <label
                          htmlFor={'bind-' + policy.id}
                          className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-muted/60 has-data-[state=checked]:bg-primary/5"
                        >
                          <Checkbox
                            id={'bind-' + policy.id}
                            aria-label={policy.name}
                            checked={ids.includes(policy.id)}
                            onCheckedChange={(checked) =>
                              setIds(
                                checked === true
                                  ? [...ids, policy.id]
                                  : ids.filter((id) => id !== policy.id),
                              )
                            }
                          />
                          <span className="min-w-0 flex-1">
                            <span
                              className="block truncate text-sm font-medium"
                              title={policy.name}
                            >
                              {policy.name}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {describeSite(policy.domain)}
                              {' · '}
                              {describeNames(policy.cookieName).join(', ') || t('全部 Cookie')}
                            </span>
                          </span>
                          {policy.allowWrite && <Badge variant="outline">{t('可写')}</Badge>}
                          {!policy.enabled && <Badge variant="outline">{t('已禁用')}</Badge>}
                        </label>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-4 py-10 text-center text-sm text-muted-foreground">
                    {t(query.trim() ? '没有找到匹配的策略' : '还没有勾选策略')}
                  </p>
                )}
              </div>
            </div>
          </div>
          <div className="space-y-3 border-t px-6 py-4">
            <ErrorAlert error={error} />
            <DialogFooter className="flex-row justify-end">
              <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
                {t('取消')}
              </Button>
              <Button disabled={pending || !ids.length} type="submit">
                {pending ? t('保存中…') : editing ? t('保存修改') : t('生成密钥')}
              </Button>
            </DialogFooter>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
