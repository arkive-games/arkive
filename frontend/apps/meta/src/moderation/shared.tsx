import { useTranslation } from 'react-i18next'
import { cn } from '@gamemap/ui'
import { IconAlertTriangle, IconClock, IconShieldCheck } from '@tabler/icons-react'
import type { ReviewAuthor } from './model'
import type { UrgencyInfo } from './presentation'

export function useModerationCopy() {
  const { t } = useTranslation()
  return (key: string, options?: Record<string, string | number>) => t(`contentModeration.${key}`, options)
}

export function TierBadge({ author }: { author: ReviewAuthor }) {
  const m = useModerationCopy()
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
        author.tier === 'restricted'
          ? 'border border-destructive/40 bg-background text-destructive'
          : author.tier === 'trusted'
            ? 'bg-[color:var(--arkive-filter-active)] text-[color:var(--arkive-nav-active)]'
            : 'bg-muted text-muted-foreground',
      )}
    >
      {author.tier === 'trusted' ? <IconShieldCheck className="size-3.5" aria-hidden="true" stroke={1.8} /> : null}
      {m(author.tier)}
    </span>
  )
}

export function UrgencyBadge({ urgency }: { urgency: UrgencyInfo }) {
  const m = useModerationCopy()
  if (urgency.level === 'normal') {
    return (
      <span className="text-xs tabular-nums text-muted-foreground">
        {urgency.hours < 1 ? m('justNow') : m('freshHours', { hours: urgency.hours })}
      </span>
    )
  }
  const isOverdue = urgency.level === 'overdue'
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
        isOverdue
          ? 'bg-destructive text-destructive-foreground'
          : 'border border-[color:var(--arkive-nav-accent)]/50 bg-background text-[color:var(--arkive-nav-accent)]',
      )}
    >
      {isOverdue ? (
        <IconAlertTriangle className="size-3.5 shrink-0" stroke={1.9} aria-hidden="true" />
      ) : (
        <IconClock className="size-3.5 shrink-0" stroke={1.9} aria-hidden="true" />
      )}
      {m(isOverdue ? 'overdueHours' : 'targetHours', { hours: urgency.hours })}
    </span>
  )
}
