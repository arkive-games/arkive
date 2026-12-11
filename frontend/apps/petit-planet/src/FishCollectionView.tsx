import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy, RotateCcw } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger, useCatalogFacetTrackMenu } from '@gamemap/ui'

async function copyPlainText(text: string): Promise<boolean> {
  if (!text) return false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall back to execCommand when Clipboard API is blocked or unavailable.
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}

export function FishOwnedButton({
  fishName,
  owned,
  onToggle,
  variant = 'card',
  testId,
}: {
  fishName: string
  owned: boolean
  onToggle: () => void
  variant?: 'card' | 'detail' | 'slot'
  testId?: string
}) {
  const { t } = useTranslation()
  const label = owned
    ? t('fishCollection.owned')
    : t('fishCollection.markOwned')
  const ariaLabel = t(owned ? 'fishCollection.unmarkOwnedAria' : 'fishCollection.markOwnedAria', { name: fishName })
  const className = variant === 'detail'
    ? 'fish-detail-owned-toggle'
    : variant === 'slot'
      ? 'series-slot-owned-btn'
      : 'fish-owned-toggle'
  return (
    <button
      type="button"
      className={className}
      aria-pressed={owned}
      aria-label={ariaLabel}
      title={ariaLabel}
      data-owned={owned ? 'true' : 'false'}
      data-testid={testId}
      onPointerDown={event => event.stopPropagation()}
      onClick={event => {
        event.stopPropagation()
        onToggle()
      }}
    >
      {owned && <Check aria-hidden className={variant === 'slot' ? 'size-2.5 shrink-0' : 'size-3.5 shrink-0'} />}
      <span>{label}</span>
    </button>
  )
}

export function FishCollectionActions({ owned, total, canCopy, getCopyText, onReset, isAccount = false }: {
  owned: number; total: number; canCopy: boolean; getCopyText: () => string; onReset: () => void; isAccount?: boolean
}) {
  const { t } = useTranslation()
  const [confirmReset, setConfirmReset] = useState(false)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    if (copyState === 'idle') return
    const timer = window.setTimeout(() => setCopyState('idle'), 2200)
    return () => window.clearTimeout(timer)
  }, [copyState])

  const safeTotal = Math.max(total, 0)
  const clampedOwned = Math.min(Math.max(owned, 0), safeTotal)
  const missing = Math.max(safeTotal - clampedOwned, 0)
  const rawPercent = safeTotal > 0 ? (clampedOwned / safeTotal) * 100 : 0
  const displayPercent = clampedOwned === 0
    ? 0
    : clampedOwned >= safeTotal && safeTotal > 0
      ? 100
      : Math.min(99, Math.max(1, Math.round(rawPercent)))
  const progressState = clampedOwned === 0
    ? 'empty'
    : clampedOwned >= safeTotal && safeTotal > 0
      ? 'complete'
      : 'partial'

  return <div className="grid max-w-full gap-3 text-sm">
    <div className="grid gap-2">
      <div className="fish-progress-header">
        <span className="font-medium tabular-nums text-foreground">
          {t('fishCollection.progressSummary', { owned: clampedOwned, total: safeTotal, missing })}
        </span>
        <span className="text-xs font-medium tabular-nums text-muted-foreground" data-testid="fish-progress-percent">
          {displayPercent}%
        </span>
      </div>
      <div
        className="fish-progress-track"
        role="progressbar"
        aria-label={t('fishCollection.progress', { owned: clampedOwned, total: safeTotal })}
        aria-valuemin={0}
        aria-valuemax={safeTotal}
        aria-valuenow={clampedOwned}
        data-testid="fish-progress-bar"
        data-state={progressState}
      >
        <div
          className="fish-progress-fill"
          data-testid="fish-progress-fill"
          style={{ width: `${rawPercent}%` }}
        />
      </div>
    </div>
    <div className="grid gap-2">
      <button className="fish-action-btn" type="button" disabled={!canCopy} data-testid="fish-copy-missing"
        onClick={async () => setCopyState(await copyPlainText(getCopyText()) ? 'copied' : 'failed')}>
        <Copy aria-hidden className="size-4" /><span role="status">{t(copyState === 'idle' ? 'fishCollection.copyMissing' : copyState === 'copied' ? 'fishCollection.copiedMissing' : 'fishCollection.copyFailed')}</span>
      </button>
      {clampedOwned > 0 && (confirmReset ? <div className="grid gap-1.5">
        {isAccount && <p className="text-xs text-muted-foreground" data-testid="fish-cloud-reset-notice">{t('fishCollection.cloudResetNotice')}</p>}
        <div className="flex items-center gap-1.5">
          <button className="fish-action-btn flex-1 whitespace-nowrap" type="button" data-testid="fish-reset-confirm"
            onClick={() => { onReset(); setConfirmReset(false) }}>{t('fishCollection.resetConfirm', { count: clampedOwned })}</button>
          <button className="fish-action-btn shrink-0 whitespace-nowrap" type="button" data-testid="fish-reset-cancel" onClick={() => setConfirmReset(false)}>{t('fishCollection.resetCancel')}</button>
        </div>
      </div> : <button className="fish-action-btn" type="button" data-testid="fish-reset-owned" onClick={() => setConfirmReset(true)}>
        <RotateCcw aria-hidden className="size-4" />{t('fishCollection.resetOwned')}
      </button>)}
    </div>
  </div>
}

export function FishUnownedControl({
  scopeLabel,
  active,
  label,
  owned,
  total,
  canCopy,
  isAccount = false,
  onToggleActive,
  getCopyText,
  onReset,
}: {
  active: boolean
  scopeLabel: string
  label: ReactNode
  owned: number
  total: number
  canCopy: boolean
  isAccount?: boolean
  onToggleActive: () => void
  getCopyText: () => string
  onReset: () => void
}) {
  const { t } = useTranslation()
  const { open, restoreFocus, onOpenChange: setTrackOpen } = useCatalogFacetTrackMenu('fish-collection-menu')
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressOrigin = useRef<{ x: number; y: number } | null>(null)
  const longPressTriggered = useRef(false)
  const hoverOpen = useRef(false)
  const preventAutoFocus = useRef(false)
  const skipFocusOpen = useRef(false)
  const focusPointerType = useRef<string | null>(null)
  const clickPointerType = useRef<string | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)

  const cancelClose = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }

  const cancelLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
    longPressOrigin.current = null
  }

  const scheduleHoverClose = () => {
    cancelClose()
    if (hoverOpen.current) {
      closeTimer.current = setTimeout(() => {
        closeTimer.current = null
        hoverOpen.current = false
        setTrackOpen(false)
      }, 200)
    }
  }

  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current)
    if (longPressTimer.current) clearTimeout(longPressTimer.current)
  }, [])

  useEffect(() => {
    if (!open) {
      cancelClose()
      hoverOpen.current = false
      preventAutoFocus.current = false
      return
    }
    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || !hoverOpen.current) return
      const target = event.target as Node | null
      const insideTrigger = Boolean(target && triggerRef.current?.contains(target))
      const insideContent = Boolean(target && contentRef.current?.contains(target))
      if (insideTrigger || insideContent) {
        cancelClose()
      } else if (!closeTimer.current) {
        closeTimer.current = setTimeout(() => {
          closeTimer.current = null
          hoverOpen.current = false
          setTrackOpen(false)
        }, 200)
      }
    }
    document.addEventListener('pointermove', handlePointerMove, { passive: true })
    return () => document.removeEventListener('pointermove', handlePointerMove)
  }, [open, setTrackOpen])

  const handleOpenChange = (nextOpen: boolean) => {
    cancelClose()
    if (!nextOpen) {
      hoverOpen.current = false
      preventAutoFocus.current = false
    }
    setTrackOpen(nextOpen)
  }

  const focusFirstAction = () => {
    setTimeout(() => contentRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus(), 0)
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          className="fish-unowned-trigger"
          aria-pressed={active}
          aria-expanded={open}
          data-active={active ? 'true' : 'false'}
          data-open={open ? 'true' : 'false'}
          data-testid="fish-filter-missing"
          onPointerEnter={event => {
            if (event.pointerType !== 'mouse') return
            cancelClose()
            if (!open) {
              hoverOpen.current = true
              preventAutoFocus.current = true
              setTrackOpen(true)
            }
          }}
          onPointerLeave={event => {
            if (event.pointerType !== 'mouse') return
            scheduleHoverClose()
          }}
          onPointerDown={event => {
            focusPointerType.current = event.pointerType
            clickPointerType.current = event.pointerType
            if (event.pointerType === 'touch' || event.pointerType === 'pen') {
              cancelLongPress()
              longPressTriggered.current = false
              longPressOrigin.current = { x: event.clientX, y: event.clientY }
              longPressTimer.current = setTimeout(() => {
                longPressTimer.current = null
                longPressTriggered.current = true
                cancelClose()
                hoverOpen.current = false
                preventAutoFocus.current = true
                setTrackOpen(true)
              }, 420)
            }
          }}
          onPointerMove={event => {
            if (!longPressOrigin.current) return
            const dx = Math.abs(event.clientX - longPressOrigin.current.x)
            const dy = Math.abs(event.clientY - longPressOrigin.current.y)
            if (dx > 8 || dy > 8) cancelLongPress()
          }}
          onPointerUp={cancelLongPress}
          onPointerCancel={cancelLongPress}
          onContextMenu={event => {
            if (longPressTriggered.current) event.preventDefault()
          }}
          onClick={event => {
            event.preventDefault()
            cancelLongPress()
            const pointerType = clickPointerType.current
            clickPointerType.current = null
            if (longPressTriggered.current) {
              longPressTriggered.current = false
              return
            }
            onToggleActive()
            if (pointerType === 'touch' || pointerType === 'pen') {
              cancelClose()
              hoverOpen.current = false
              preventAutoFocus.current = true
              setTrackOpen(!active)
            }
          }}
          onFocus={event => {
            const recentPointer = focusPointerType.current
            focusPointerType.current = null
            if (skipFocusOpen.current) {
              skipFocusOpen.current = false
              return
            }
            if (recentPointer === 'mouse' || recentPointer === 'touch' || recentPointer === 'pen') return
            if (open || hoverOpen.current) return
            if (!event.currentTarget.matches(':focus-visible')) return
            cancelClose()
            hoverOpen.current = false
            preventAutoFocus.current = true
            setTrackOpen(true)
          }}
          onKeyDown={event => {
            if (event.key !== 'ArrowDown') return
            event.preventDefault()
            cancelClose()
            hoverOpen.current = false
            preventAutoFocus.current = false
            setTrackOpen(true)
            focusFirstAction()
          }}
        >
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent
        ref={contentRef}
        align="start"
        sideOffset={8}
        collisionPadding={16}
        aria-label={t('fishCollection.menuActions')}
        data-testid="fish-collection-popover"
        onPointerEnter={event => {
          if (event.pointerType !== 'mouse') return
          cancelClose()
        }}
        onPointerLeave={event => {
          if (event.pointerType !== 'mouse') return
          scheduleHoverClose()
        }}
        onOpenAutoFocus={event => {
          if (preventAutoFocus.current) event.preventDefault()
        }}
        onCloseAutoFocus={event => {
          if (hoverOpen.current || preventAutoFocus.current || !restoreFocus) event.preventDefault()
          else skipFocusOpen.current = true
        }}
        onPointerDownOutside={event => {
          if (triggerRef.current?.contains(event.target as Node)) event.preventDefault()
        }}
        onFocusOutside={event => {
          if (triggerRef.current?.contains(event.target as Node)) event.preventDefault()
        }}
        className="fish-collection-popover z-[var(--arkive-layer-nested-overlay)] max-h-[min(70dvh,var(--radix-popover-content-available-height))] w-72 max-w-[min(22rem,calc(100vw-2rem))] overflow-y-auto p-4"
      >
        <p className="mb-2 text-sm font-semibold">{scopeLabel}</p>
        <FishCollectionActions
          owned={owned}
          total={total}
          canCopy={canCopy}
          isAccount={isAccount}
          getCopyText={getCopyText}
          onReset={onReset}
        />
      </PopoverContent>
    </Popover>
  )
}
