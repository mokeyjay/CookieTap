import { t } from '@/lib/i18n'
import { useState, type ComponentProps, type ReactNode } from 'react'
import { AlertCircle, CircleQuestionMark } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Alert, AlertTitle } from '@/components/ui/alert'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { connectionStatus } from '@/lib/client'
import { KEY_MISMATCH } from '@/lib/local-mcp'
import type { RuntimeStatus } from '@/lib/types'

const tones = {
  ok: ['bg-success/12 text-success-foreground', 'bg-success'],
  warn: ['bg-warning/18 text-warning-foreground', 'bg-warning'],
  bad: ['bg-destructive/10 text-destructive', 'bg-destructive'],
  idle: ['bg-muted text-muted-foreground', 'bg-muted-foreground/50'],
} as const
export type Tone = keyof typeof tones

/** 带颜色圆点的状态标签；状态始终同时用文字表达，不只依赖颜色。 */
export function StatusPill({
  tone,
  className,
  children,
}: {
  tone: Tone
  className?: string
  children: ReactNode
}) {
  return (
    <span
      className={cn(
        'inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        tones[tone][0],
        className,
      )}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', tones[tone][1])} />
      <span>{children}</span>
    </span>
  )
}

const statusTones: Record<RuntimeStatus['state'], Tone> = {
  unconfigured: 'idle',
  connecting: 'warn',
  online: 'ok',
  offline: 'idle',
  auth_error: 'bad',
  error: 'bad',
}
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

/** 悬停、键盘聚焦或点按触发元素时显示的说明。 */
function InfoTip({ children, tip }: { children: ReactNode; tip: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        asChild
        // 默认点按会关闭提示，触屏上就无法查看；这里改为点按时保持打开。
        onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.preventDefault()
          setOpen(true)
        }}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        align="start"
        collisionPadding={16}
        className="max-w-80 space-y-1.5 px-4 py-3 leading-relaxed text-wrap"
      >
        {tip}
      </TooltipContent>
    </Tooltip>
  )
}

/** 连接状态标签，具体原因和处理方式放在悬停说明里。 */
export function ConnectionPill({ status }: { status: RuntimeStatus }) {
  const { label, detail } = connectionStatus(status)
  const tone =
    status.state === 'offline' && status.message === KEY_MISMATCH
      ? 'warn'
      : statusTones[status.state]
  return (
    <InfoTip tip={t(detail)}>
      <button
        type="button"
        className="cursor-help rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <StatusPill tone={tone}>{t(label)}</StatusPill>
      </button>
    </InfoTip>
  )
}

/** 收起的说明，标题旁的 ? 图标。 */
export function HelpTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <InfoTip tip={children}>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="rounded-full text-muted-foreground"
        aria-label={t(label)}
      >
        <CircleQuestionMark className="size-4" />
      </Button>
    </InfoTip>
  )
}

export function ErrorAlert({ error }: { error: string }) {
  if (!error) return null
  return (
    <Alert variant="destructive">
      <AlertCircle />
      <AlertTitle className="line-clamp-none">{t(error)}</AlertTitle>
    </Alert>
  )
}

export function EmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string
  description?: string
  icon?: ReactNode
  action?: ReactNode
}) {
  return (
    <Empty>
      <EmptyHeader>
        {icon && (
          <EmptyMedia variant="icon" className="size-12 bg-primary/10 text-primary">
            {icon}
          </EmptyMedia>
        )}
        <EmptyTitle>{t(title)}</EmptyTitle>
        {description && <EmptyDescription>{t(description)}</EmptyDescription>}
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
  /** 选项；传入多组时按分组标题展示。 */
  options: Record<string, string> | { label: string; options: Record<string, string> }[]
  className?: string
  disabled?: boolean
}) {
  const items = (entries: Record<string, string>) =>
    Object.entries(entries).map(([key, text]) => (
      <SelectItem value={key} key={key}>
        {t(text)}
      </SelectItem>
    ))
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} aria-label={t(label)} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper">
        {Array.isArray(options)
          ? options.map((group) => (
              <SelectGroup key={group.label}>
                <SelectLabel>{t(group.label)}</SelectLabel>
                {items(group.options)}
              </SelectGroup>
            ))
          : items(options)}
      </SelectContent>
    </Select>
  )
}
