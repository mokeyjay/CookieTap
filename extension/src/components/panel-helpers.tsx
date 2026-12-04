import { t } from '@/lib/i18n'
import type { ComponentProps, ReactNode } from 'react'
import { AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Alert, AlertTitle } from '@/components/ui/alert'
import { Empty, EmptyHeader, EmptyTitle, EmptyContent } from '@/components/ui/empty'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export function IconAction({
  label,
  children,
  ...props
}: ComponentProps<typeof Button> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t(label)} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{t(label)}</TooltipContent>
    </Tooltip>
  )
}

export function ErrorAlert({ error }: { error: string }) {
  if (!error) return null
  return (
    <Alert variant="destructive">
      <AlertCircle />
      <AlertTitle>{t(error)}</AlertTitle>
    </Alert>
  )
}

export function EmptyState({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>{t(title)}</EmptyTitle>
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  )
}

export function Choice({
  id,
  label,
  value,
  onChange,
  options,
  className,
  disabled,
}: {
  id?: string
  label: string
  value: string
  onChange: (value: string) => void
  options: Record<string, string>
  className?: string
  disabled?: boolean
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} aria-label={t(label)} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper">
        {Object.entries(options).map(([key, text]) => (
          <SelectItem value={key} key={key}>
            {t(text)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
