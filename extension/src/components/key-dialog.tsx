import { t } from '@/lib/i18n'
import { useState, type FormEvent } from 'react'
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
import { ScrollArea } from '@/components/ui/scroll-area'
import { errorText, rpc } from '@/lib/client'
import { newSecret } from '@/lib/storage'
import type { AccessKey, Policy } from '@/lib/types'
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
    editing && initial.expiresAt
      ? new Date(initial.expiresAt - new Date(initial.expiresAt).getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16)
      : '',
  )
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
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        showCloseButton={!pending}
      >
        <DialogHeader>
          <DialogTitle>{editing ? t('编辑密钥') : t('创建访问密钥')}</DialogTitle>
        </DialogHeader>
        <form className="space-y-5" onSubmit={submit}>
          <Field>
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
          <Field>
            <FieldLabel>{t('绑定策略')}</FieldLabel>
            <ScrollArea className="max-h-60 rounded-md border [&_[data-slot=scroll-area-viewport]]:max-h-60">
              <div className="divide-y">
                {policies.map((policy) => (
                  <Field orientation="horizontal" key={policy.id} className="gap-3 p-3">
                    <Checkbox
                      id={'bind-' + policy.id}
                      checked={ids.includes(policy.id)}
                      onCheckedChange={(checked) =>
                        setIds(
                          checked === true
                            ? [...ids, policy.id]
                            : ids.filter((id) => id !== policy.id),
                        )
                      }
                    />
                    <FieldLabel
                      htmlFor={'bind-' + policy.id}
                      className="min-w-0 flex-1 font-normal"
                    >
                      <span className="truncate">{policy.name}</span>
                      <code className="text-xs text-muted-foreground">{policy.domain.pattern}</code>
                    </FieldLabel>
                    {!policy.enabled && <Badge variant="outline">{t('已禁用')}</Badge>}
                  </Field>
                ))}
              </div>
            </ScrollArea>
          </Field>
          <Field>
            <FieldLabel htmlFor="key-expiry">{t('过期时间（可选）')}</FieldLabel>
            <Input
              id="key-expiry"
              aria-label={t('过期时间')}
              type="datetime-local"
              value={expiry}
              onChange={(event) => setExpiry(event.target.value)}
            />
          </Field>
          <ErrorAlert error={error} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              {t('取消')}
            </Button>
            <Button disabled={pending || !ids.length} type="submit">
              {pending ? t('保存中…') : editing ? t('保存修改') : t('生成密钥')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
