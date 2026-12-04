import { t } from '@/lib/i18n'
import { useId } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { modes } from '@/lib/engine'
import type { MatchRule } from '@/lib/types'
import { Choice } from './panel-helpers'

export const blankRule = (): MatchRule => ({ mode: 'contains', pattern: '', caseSensitive: true })

export function RuleEditor({
  label,
  rule,
  onChange,
  domain = false,
  placeholder = '不限',
}: {
  label: string
  rule: MatchRule
  onChange: (rule: MatchRule) => void
  domain?: boolean
  placeholder?: string
}) {
  const id = useId()
  return (
    <Field>
      <div className="flex min-h-5 items-center justify-between gap-3">
        <FieldLabel htmlFor={id}>{t(label)}</FieldLabel>
        {!domain && (
          <div className="flex items-center gap-2">
            <Checkbox
              id={id + '-case'}
              checked={rule.caseSensitive !== false}
              onCheckedChange={(checked) => onChange({ ...rule, caseSensitive: checked === true })}
            />
            <FieldLabel
              htmlFor={id + '-case'}
              className="text-xs font-normal text-muted-foreground"
            >
              {t('区分大小写')}
            </FieldLabel>
          </div>
        )}
      </div>
      <div className="flex min-w-0 gap-2">
        <Choice
          label={t('{field}匹配方式', { field: t(label) })}
          value={rule.mode}
          options={modes}
          className="w-36 shrink-0"
          onChange={(mode) => onChange({ ...rule, mode: mode as MatchRule['mode'] })}
        />
        <Input
          id={id}
          aria-label={t(label)}
          className="min-w-0 font-mono"
          placeholder={t(placeholder)}
          maxLength={1024}
          value={rule.pattern}
          onChange={(event) => onChange({ ...rule, pattern: event.target.value })}
        />
      </div>
    </Field>
  )
}
