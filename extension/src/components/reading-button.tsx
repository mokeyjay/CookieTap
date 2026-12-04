import { t } from '@/lib/i18n'
import { Pause, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function ReadingButton({
  paused,
  disabled,
  compactOnMobile = false,
  className,
  onChange,
}: {
  paused: boolean
  disabled?: boolean
  compactOnMobile?: boolean
  className?: string
  onChange: (paused: boolean) => void
}) {
  const Icon = paused ? Play : Pause
  const label = paused ? t('继续') : t('暂停')
  return (
    <Button
      type="button"
      size="lg"
      variant={paused ? 'default' : 'outline'}
      aria-label={label}
      disabled={disabled}
      className={cn('h-11 rounded-full', compactOnMobile && 'max-sm:size-11 max-sm:p-0', className)}
      onClick={() => onChange(!paused)}
    >
      <Icon className="size-5" />
      <span className={compactOnMobile ? 'hidden sm:inline' : undefined}>{label}</span>
    </Button>
  )
}
