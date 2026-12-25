import { useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { enUS } from 'react-day-picker/locale/en-US'
import { zhCN } from 'react-day-picker/locale/zh-CN'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { withDay, type LocalDateTime } from '@/lib/date-time'
import { t, useLanguage } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Choice } from './panel-helpers'

const numbers = (count: number) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => String(index).padStart(2, '0')).map((text) => [
      // 前缀避免 "10" 这类整数键被提前排序。
      't' + text,
      text,
    ]),
  )
const hours = numbers(24)
const minutes = numbers(60)

export function DateTimePicker({
  id,
  label,
  value,
  onChange,
  placeholder = '选择日期和时间',
  defaultTime = '00:00',
  minDate,
}: {
  id?: string
  label: string
  value: LocalDateTime
  onChange: (value: LocalDateTime) => void
  placeholder?: string
  /** 首次选择日期时填入的时间。 */
  defaultTime?: string
  minDate?: Date
}) {
  const language = useLanguage()
  const [open, setOpen] = useState(false)
  const selected = value ? new Date(value) : undefined
  const text = value.replace('T', ' ')
  const setTime = (hour: string, minute: string) =>
    onChange(value.slice(0, 11) + hour + ':' + minute)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          aria-label={value ? t('{label}：{text}', { label: t(label), text }) : t(label)}
          className={cn(
            'w-full min-w-0 justify-between border-input px-3 font-normal tabular-nums',
            !value && 'text-muted-foreground',
          )}
        >
          <span className="truncate">{text || t(placeholder)}</span>
          <CalendarDays className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={t(label)} collisionPadding={8}>
        <Calendar
          mode="single"
          autoFocus
          locale={language === 'en' ? enUS : zhCN}
          selected={selected}
          defaultMonth={selected}
          disabled={minDate && { before: minDate }}
          onSelect={(day) => {
            // 再次点击已选日期时 day 为空，保持原值；清除由专门的按钮完成。
            if (day) onChange(withDay(value, day, defaultTime))
          }}
        />
        <div className="flex items-center gap-2 border-t p-3 text-sm">
          <span className="mr-auto text-muted-foreground">{t('时间')}</span>
          <Choice
            label="小时"
            className="w-18 tabular-nums"
            disabled={!value}
            value={'t' + (value || 'T' + defaultTime).split('T')[1].slice(0, 2)}
            options={hours}
            onChange={(hour) => setTime(hour.slice(1), value.slice(14))}
          />
          <span aria-hidden>:</span>
          <Choice
            label="分钟"
            className="w-18 tabular-nums"
            disabled={!value}
            value={'t' + (value || 'T' + defaultTime).split('T')[1].slice(3)}
            options={minutes}
            onChange={(minute) => setTime(value.slice(11, 13), minute.slice(1))}
          />
        </div>
        <div className="flex justify-between border-t p-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!value}
            onClick={() => {
              onChange('')
              setOpen(false)
            }}
          >
            {t('清除')}
          </Button>
          <Button type="button" size="sm" onClick={() => setOpen(false)}>
            {t('完成')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
