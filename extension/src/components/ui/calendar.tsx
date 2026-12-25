import * as React from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { DayPicker } from 'react-day-picker'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

function Calendar({ className, classNames, ...props }: React.ComponentProps<typeof DayPicker>) {
  const nav = cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }), 'aria-disabled:opacity-40')
  return (
    <DayPicker
      showOutsideDays
      className={cn('p-3', className)}
      classNames={{
        months: 'relative',
        month: 'space-y-3',
        month_caption: 'flex h-8 items-center justify-center text-sm font-medium',
        nav: 'absolute inset-x-0 top-0 z-10 flex items-center justify-between',
        button_previous: nav,
        button_next: nav,
        month_grid: 'border-collapse',
        weekday: 'size-9 text-xs font-normal text-muted-foreground',
        day: 'group/day size-9 p-0 text-center text-sm',
        day_button:
          'inline-flex size-8 cursor-pointer items-center justify-center rounded-md tabular-nums outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none group-aria-selected/day:bg-primary group-aria-selected/day:text-primary-foreground',
        today: 'font-semibold text-primary',
        outside: 'text-muted-foreground/60',
        disabled: 'text-muted-foreground/40',
        hidden: 'invisible',
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation }) => {
          const Icon = orientation === 'left' ? ChevronLeft : ChevronRight
          return <Icon className="size-4" />
        },
      }}
      {...props}
    />
  )
}

export { Calendar }
