import { t } from '@/lib/i18n'
import { useId } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ruleHint } from '@/lib/describe'
import { domainModes, modes, nameModes } from '@/lib/engine'
import type { MatchRule } from '@/lib/types'
import { Choice } from './panel-helpers'

export const blankNames = (): MatchRule => ({ mode: 'list', pattern: '', caseSensitive: true })
export const blankRule = (): MatchRule => ({ mode: 'contains', pattern: '', caseSensitive: true })

const { site, host } = domainModes
const { list } = nameModes
const choices = {
  domain: [
    { label: '常用', options: { site, host } },
    { label: '按文本匹配', options: modes },
  ],
  name: [
    { label: '常用', options: { list } },
    { label: '按文本匹配', options: modes },
  ],
  text: modes,
}

export function RuleEditor({
  label,
  rule,
  onChange,
  field = 'text',
  placeholder = '不限',
  description,
}: {
  label: string
  rule: MatchRule
  onChange: (rule: MatchRule) => void
  field?: 'domain' | 'name' | 'text'
  placeholder?: string
  /** 未填写时显示的说明；填写后改为解释当前匹配方式。 */
  description?: string
}) {
  const id = useId()
  const hint = ruleHint(field, rule) || (description ? t(description) : '')
  return (
    <Field className="gap-2">
      <div className="flex min-h-5 items-center justify-between gap-3">
        <FieldLabel htmlFor={id}>{t(label)}</FieldLabel>
        {field !== 'domain' && (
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
          options={choices[field]}
          className="w-36 shrink-0 sm:w-48"
          onChange={(mode) => onChange({ ...rule, mode: mode as MatchRule['mode'] })}
        />
        <Input
          id={id}
          aria-label={t(label)}
          aria-describedby={hint ? id + '-hint' : undefined}
          className="min-w-0 font-mono"
          placeholder={t(placeholder)}
          maxLength={1024}
          value={rule.pattern}
          onChange={(event) => onChange({ ...rule, pattern: event.target.value })}
        />
      </div>
      {hint && (
        <FieldDescription id={id + '-hint'} className="text-xs break-words">
          {hint}
        </FieldDescription>
      )}
    </Field>
  )
}
