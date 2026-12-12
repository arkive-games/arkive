import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy, RotateCcw } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger, useCatalogFacetHover, useCatalogFacetTrackMenu } from '@gamemap/ui'
import type { AccountSyncStatus } from './collections'

/* Hand-crafted Petit Planet scalloped botanical wax-seal stamp (8 plump petals + stitched inner ring + star sparkle). */
const STAMP_ROSETTE_PATH =
  'M23.42 17.90 Q23.55 23.55 17.90 23.42 Q14.00 27.50 10.10 23.42 Q4.45 23.55 4.58 17.90 Q0.50 14.00 4.58 10.10 Q4.45 4.45 10.10 4.58 Q14.00 0.50 17.90 4.58 Q23.55 4.45 23.42 10.10 Q27.50 14.00 23.42 17.90 Z'
const STAMP_CHECK_PATH = 'M9.3 14.3 Q11.4 16.5 12.6 17.8 Q15.3 13.7 19.1 10.4'
const STAMP_SPARKLE_PATH = 'M22.2 2.2 Q22.5 5.3 25.6 5.8 Q22.5 6.3 22.2 9.4 Q21.9 6.3 18.8 5.8 Q21.9 5.3 22.2 2.2 Z'

function CollectionStampIcon({ owned }: { owned: boolean }) {
  const uid = useId().replace(/:/g, '')
  const fillGradId = `pp-stamp-grad-${uid}`
  return (
    <svg
      aria-hidden
      viewBox="0 0 28 28"
      className="pp-stamp-svg"
      data-owned={owned ? 'true' : 'false'}
    >
      <defs>
        <linearGradient id={fillGradId} x1="4" y1="3" x2="24" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--pp-stamp-on-top)" />
          <stop offset="56%" stopColor="var(--pp-stamp-on-mid)" />
          <stop offset="100%" stopColor="var(--pp-stamp-on-bot)" />
        </linearGradient>
      </defs>
      <path
        d={STAMP_ROSETTE_PATH}
        className="pp-stamp-body"
        fill={owned ? `url(#${fillGradId})` : 'var(--pp-stamp-idle-bg)'}
        stroke={owned ? 'var(--pp-stamp-on-rim)' : 'var(--pp-stamp-idle-rim)'}
        strokeWidth={owned ? 1.05 : 1.2}
      />
      {owned ? (
        <circle
          cx="14"
          cy="14"
          r="8.4"
          fill="none"
          stroke="rgb(255 253 240 / 0.42)"
          strokeWidth="1"
        />
      ) : (
        <circle
          cx="14"
          cy="14"
          r="8.1"
          fill="none"
          className="pp-stamp-stitch"
          stroke="var(--pp-stamp-idle-stitch)"
          strokeWidth="1"
          strokeDasharray="1.4 2.2"
          strokeLinecap="round"
        />
      )}
      {owned && (
        <path
          d={STAMP_CHECK_PATH}
          fill="none"
          stroke="rgb(15 58 38 / 0.28)"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          transform="translate(0 0.75)"
        />
      )}
      <path
        d={STAMP_CHECK_PATH}
        className="pp-stamp-check"
        fill="none"
        stroke={owned ? '#FFFDF5' : 'var(--pp-stamp-idle-mark)'}
        strokeWidth={owned ? 2.55 : 1.85}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={STAMP_SPARKLE_PATH}
        className="pp-stamp-sparkle"
        fill="var(--pp-stamp-sparkle-fill)"
        stroke="var(--pp-stamp-sparkle-rim)"
        strokeWidth="0.65"
        strokeLinejoin="round"
      />
    </svg>
  )
}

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
  ariaLabel: customAriaLabel,
  prerender = false,
  loading = false,
  authUnknown = false,
}: {
  fishName: string
  owned: boolean
  onToggle: () => void
  variant?: 'card' | 'detail' | 'slot' | 'icon'
  testId?: string
  ariaLabel?: string
  prerender?: boolean
  loading?: boolean
  authUnknown?: boolean
}) {
  const { t } = useTranslation()
  const isDisabled = prerender || loading || authUnknown
  const label = loading
    ? t('fishCollection.checkingAccountShort')
    : authUnknown
      ? t('fishCollection.unknownAccountShort')
      : owned
        ? t('fishCollection.owned')
        : t('fishCollection.markOwned')
  const ariaLabel = loading
    ? t('fishCollection.checkingAccountAria')
    : authUnknown
      ? t('fishCollection.unknownAccountAria')
      : customAriaLabel
        ?? t(owned ? 'fishCollection.unmarkOwnedAria' : 'fishCollection.markOwnedAria', { name: fishName })
  const className = variant === 'detail'
    ? 'fish-detail-owned-toggle'
    : variant === 'icon'
      ? 'fish-icon-owned-btn'
      : variant === 'slot'
        ? 'series-slot-owned-btn'
        : 'fish-owned-toggle'
  return (
    <button
      type="button"
      disabled={isDisabled}
      aria-busy={loading || undefined}
      data-loading={loading ? 'true' : undefined}
      data-auth-unknown={authUnknown ? 'true' : undefined}
      className={className}
      aria-pressed={owned}
      aria-label={ariaLabel}
      title={ariaLabel}
      data-owned={owned ? 'true' : 'false'}
      data-testid={testId}
      onPointerDown={event => event.stopPropagation()}
      onClick={event => {
        event.stopPropagation()
        if (isDisabled) return
        onToggle()
      }}
    >
      {variant === 'icon' ? (
        <CollectionStampIcon owned={owned} />
      ) : (
        <>
          {!isDisabled && owned && <Check aria-hidden className={variant === 'slot' ? 'size-2.5 shrink-0' : 'size-3.5 shrink-0'} />}
          <span>{label}</span>
        </>
      )}
    </button>
  )
}

function syncStatusTextKey(syncStatus: AccountSyncStatus, hasPendingChanges: boolean): string | null {
  if (syncStatus === 'loading') return 'fishCollection.checkingAccountBanner'
  if (syncStatus === 'auth-unknown') return 'fishCollection.unknownAccountBanner'
  if (syncStatus === 'synced') return 'fishCollection.syncStateSynced'
  if (syncStatus === 'syncing') return 'fishCollection.syncStateSyncing'
  if (syncStatus === 'auth-required') return 'fishCollection.syncStateAuthRequired'
  if (syncStatus === 'local-only') {
    return hasPendingChanges ? 'fishCollection.syncStateLocalPending' : 'fishCollection.syncStateLocalUnavailable'
  }
  return null
}

export function FishCollectionActions({
  owned,
  total,
  canCopy,
  getCopyText,
  onReset,
  isAccount = false,
  syncStatus = isAccount ? 'synced' : 'guest',
  hasPendingChanges = false,
}: {
  owned: number
  total: number
  canCopy: boolean
  getCopyText: () => string
  onReset: () => void
  isAccount?: boolean
  syncStatus?: AccountSyncStatus
  hasPendingChanges?: boolean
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
  const statusKey = isAccount ? syncStatusTextKey(syncStatus, hasPendingChanges) : null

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
      {statusKey && (
        <p
          className={syncStatus === 'local-only' || syncStatus === 'auth-required' ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}
          data-testid="fish-sync-status"
          data-sync-state={syncStatus}
        >
          {t(statusKey)}
        </p>
      )}
    </div>
    <div className="grid gap-2">
      <button className="fish-action-btn" type="button" disabled={!canCopy} data-testid="fish-copy-missing"
        onClick={async () => setCopyState(await copyPlainText(getCopyText()) ? 'copied' : 'failed')}>
        <Copy aria-hidden className="size-4" /><span role="status">{t(copyState === 'idle' ? 'fishCollection.copyMissing' : copyState === 'copied' ? 'fishCollection.copiedMissing' : 'fishCollection.copyFailed')}</span>
      </button>
      {clampedOwned > 0 && syncStatus !== 'prerender' && syncStatus !== 'loading' && syncStatus !== 'auth-unknown' && (confirmReset ? <div className="grid gap-1.5">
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
  syncStatus = isAccount ? 'synced' : 'guest',
  hasPendingChanges = false,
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
  syncStatus?: AccountSyncStatus
  hasPendingChanges?: boolean
  onToggleActive: () => void
  getCopyText: () => string
  onReset: () => void
}) {
  const { t } = useTranslation()
  const { open, restoreFocus, onOpenChange: setTrackOpen } = useCatalogFacetTrackMenu('fish-collection-menu')
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressOrigin = useRef<{ x: number; y: number } | null>(null)
  const longPressTriggered = useRef(false)
  const preventAutoFocus = useRef(false)
  const skipFocusOpen = useRef(false)
  const focusPointerType = useRef<string | null>(null)
  const clickPointerType = useRef<string | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)

  const hover = useCatalogFacetHover({
    open,
    onOpenChange: setTrackOpen,
    closeDelayMs: 200,
    onHoverOpen: () => {
      preventAutoFocus.current = true
    },
  })

  const cancelLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
    longPressOrigin.current = null
  }

  useEffect(() => () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current)
  }, [])

  useEffect(() => {
    if (!open) {
      preventAutoFocus.current = false
    }
  }, [open])

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      preventAutoFocus.current = false
    }
    hover.handleOpenChange(nextOpen)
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
          disabled={syncStatus === 'prerender'}
          className="fish-unowned-trigger"
          aria-pressed={active}
          aria-expanded={open}
          data-active={active ? 'true' : 'false'}
          data-open={open ? 'true' : 'false'}
          data-testid="fish-filter-missing"
          onPointerEnter={hover.handleTriggerPointerEnter}
          onPointerLeave={hover.handleTriggerPointerLeave}
          onPointerDown={event => {
            hover.handleTriggerPointerDown(event)
            focusPointerType.current = event.pointerType
            clickPointerType.current = event.pointerType
            if (event.pointerType === 'touch' || event.pointerType === 'pen') {
              cancelLongPress()
              longPressTriggered.current = false
              longPressOrigin.current = { x: event.clientX, y: event.clientY }
              longPressTimer.current = setTimeout(() => {
                longPressTimer.current = null
                longPressTriggered.current = true
                hover.cancelClose()
                hover.hoverOpen.current = false
                preventAutoFocus.current = true
                setTrackOpen(true)
              }, 420)
            }
          }}
          onPointerMove={event => {
            hover.handleTriggerPointerMove(event)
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
            hover.cancelDwellOpen()
            const pointerType = clickPointerType.current
            clickPointerType.current = null
            if (longPressTriggered.current) {
              longPressTriggered.current = false
              return
            }
            onToggleActive()
            if (pointerType === 'touch' || pointerType === 'pen') {
              hover.cancelClose()
              hover.hoverOpen.current = false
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
            if (open || hover.hoverOpen.current) return
            if (!event.currentTarget.matches(':focus-visible')) return
            hover.cancelClose()
            hover.cancelDwellOpen()
            hover.hoverOpen.current = false
            preventAutoFocus.current = true
            setTrackOpen(true)
          }}
          onKeyDown={event => {
            if (event.key !== 'ArrowDown') return
            event.preventDefault()
            hover.cancelClose()
            hover.cancelDwellOpen()
            hover.hoverOpen.current = false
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
        aria-label={scopeLabel ? `${scopeLabel} · ${t('fishCollection.menuActions')}` : t('fishCollection.menuActions')}
        data-testid="fish-collection-popover"
        onPointerEnter={hover.handleContentPointerEnter}
        onPointerLeave={hover.handleContentPointerLeave}
        onOpenAutoFocus={event => {
          if (preventAutoFocus.current || hover.hoverOpen.current) event.preventDefault()
        }}
        onCloseAutoFocus={event => {
          if (hover.hoverOpen.current || preventAutoFocus.current || !restoreFocus) event.preventDefault()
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
        <FishCollectionActions
          owned={owned}
          total={total}
          canCopy={canCopy}
          isAccount={isAccount}
          syncStatus={syncStatus}
          hasPendingChanges={hasPendingChanges}
          getCopyText={getCopyText}
          onReset={onReset}
        />
      </PopoverContent>
    </Popover>
  )
}
