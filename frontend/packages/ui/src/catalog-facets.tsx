import { Children, createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { RotateCcw, X } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { FilterChip } from './filter-controls'
import { cn } from './utils'
import { balanceFacetRows } from './catalog-facet-layout'

const FACET_OPEN_EVENT = 'arkive:catalog-facet-open'
const SUPPRESSED_HOVER_DWELL_MS = 80

type PointerPoint = { x: number; y: number }

let mountedFacetMenus = 0
let lastMousePointer: PointerPoint | null = null
let mouseMovedSinceReset = false
let resetMovedFrame: number | null = null
const pendingHoverCancellers = new Set<() => void>()

const isSamePointerPoint = (a: PointerPoint, x: number, y: number) =>
  Math.abs(a.x - x) < 0.5 && Math.abs(a.y - y) < 0.5

function clearMouseMoved() {
  mouseMovedSinceReset = false
  if (resetMovedFrame !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(resetMovedFrame)
    resetMovedFrame = null
  }
}

function cancelPendingHovers() {
  for (const cancel of pendingHoverCancellers) cancel()
}

function handleWindowPointerMove(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  const x = event.clientX
  const y = event.clientY
  if (lastMousePointer && isSamePointerPoint(lastMousePointer, x, y)) return
  lastMousePointer = { x, y }
  mouseMovedSinceReset = true
  if (resetMovedFrame !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(resetMovedFrame)
  }
  if (typeof requestAnimationFrame === 'function') {
    resetMovedFrame = requestAnimationFrame(() => {
      resetMovedFrame = null
      mouseMovedSinceReset = false
    })
  }
}

function handleWindowPointerButton(event: PointerEvent) {
  cancelPendingHovers()
  if (event.pointerType !== 'mouse') return
  lastMousePointer = { x: event.clientX, y: event.clientY }
  clearMouseMoved()
}

function handleWindowStaticInteraction() {
  clearMouseMoved()
  cancelPendingHovers()
}

function subscribeMousePointerTracker(onCancelPendingHover: () => void) {
  if (typeof window === 'undefined') return () => {}
  if (mountedFacetMenus === 0) {
    window.addEventListener('pointermove', handleWindowPointerMove, { capture: true, passive: true })
    window.addEventListener('pointerdown', handleWindowPointerButton, { capture: true, passive: true })
    window.addEventListener('pointerup', handleWindowPointerButton, { capture: true, passive: true })
    window.addEventListener('click', handleWindowStaticInteraction, { capture: true, passive: true })
    window.addEventListener('keydown', handleWindowStaticInteraction, { capture: true, passive: true })
    window.addEventListener('wheel', handleWindowStaticInteraction, { capture: true, passive: true })
    window.addEventListener('scroll', handleWindowStaticInteraction, { capture: true, passive: true })
    window.addEventListener('resize', handleWindowStaticInteraction, { capture: true, passive: true })
    window.addEventListener('blur', handleWindowStaticInteraction)
  }
  mountedFacetMenus += 1
  pendingHoverCancellers.add(onCancelPendingHover)
  return () => {
    pendingHoverCancellers.delete(onCancelPendingHover)
    mountedFacetMenus = Math.max(0, mountedFacetMenus - 1)
    if (mountedFacetMenus === 0) {
      window.removeEventListener('pointermove', handleWindowPointerMove, true)
      window.removeEventListener('pointerdown', handleWindowPointerButton, true)
      window.removeEventListener('pointerup', handleWindowPointerButton, true)
      window.removeEventListener('click', handleWindowStaticInteraction, true)
      window.removeEventListener('keydown', handleWindowStaticInteraction, true)
      window.removeEventListener('wheel', handleWindowStaticInteraction, true)
      window.removeEventListener('scroll', handleWindowStaticInteraction, true)
      window.removeEventListener('resize', handleWindowStaticInteraction, true)
      window.removeEventListener('blur', handleWindowStaticInteraction)
      clearMouseMoved()
      lastMousePointer = null
    }
  }
}

function hasMovedMousePointer(x: number, y: number): boolean {
  if (lastMousePointer === null) return true
  if (mouseMovedSinceReset) return true
  return !isSamePointerPoint(lastMousePointer, x, y)
}

export interface UseCatalogFacetHoverOptions {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Delay before mouse-leave closes a hover-opened popover (default 160ms). */
  closeDelayMs?: number
  /** Invoked right before a mouse hover opens the popover. */
  onHoverOpen?: () => void
}

/**
 * Shared hover-open controller for catalog facet menus and custom track popovers:
 * suppresses synthetic pointerenter under a stationary cursor after layout shifts,
 * requires an 80ms dwell after real movement inside a suppressed trigger, cancels
 * pending timers on Escape or static interactions, and enforces cross-track mutex.
 */
export function useCatalogFacetHover({
  open,
  onOpenChange,
  closeDelayMs = 160,
  onHoverOpen,
}: UseCatalogFacetHoverOptions) {
  const menuId = useId()
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dwellTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const suppressedEnter = useRef<PointerPoint | null>(null)
  const hoverOpen = useRef(false)
  const onOpenChangeRef = useRef(onOpenChange)
  const onHoverOpenRef = useRef(onHoverOpen)
  onOpenChangeRef.current = onOpenChange
  onHoverOpenRef.current = onHoverOpen

  const cancelClose = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }

  const cancelDwellOpen = () => {
    if (dwellTimer.current) {
      clearTimeout(dwellTimer.current)
      dwellTimer.current = null
    }
  }

  const clearSuppressedHover = () => {
    cancelDwellOpen()
    suppressedEnter.current = null
  }

  const scheduleClose = (pointerType?: string) => {
    if (pointerType && pointerType !== 'mouse') return
    cancelClose()
    if (hoverOpen.current) {
      closeTimer.current = setTimeout(() => {
        closeTimer.current = null
        hoverOpen.current = false
        onOpenChangeRef.current(false)
      }, closeDelayMs)
    }
  }

  useEffect(() => subscribeMousePointerTracker(() => {
    cancelDwellOpen()
    if (suppressedEnter.current && lastMousePointer) {
      suppressedEnter.current = { ...lastMousePointer }
    }
  }), [])

  // Enforce mutual exclusion even when a page renders multiple independent facet tracks.
  useEffect(() => {
    if (!open || typeof window === 'undefined') return
    clearSuppressedHover()
    window.dispatchEvent(new CustomEvent<string>(FACET_OPEN_EVENT, { detail: menuId }))
    const onOtherOpen = (event: Event) => {
      if ((event as CustomEvent<string>).detail === menuId) return
      cancelClose()
      clearSuppressedHover()
      hoverOpen.current = false
      onOpenChangeRef.current(false)
    }
    window.addEventListener(FACET_OPEN_EVENT, onOtherOpen)
    return () => window.removeEventListener(FACET_OPEN_EVENT, onOtherOpen)
  }, [open, menuId])

  useEffect(() => () => {
    cancelClose()
    cancelDwellOpen()
  }, [])

  const openByHover = () => {
    cancelClose()
    clearSuppressedHover()
    hoverOpen.current = true
    onHoverOpenRef.current?.()
    onOpenChangeRef.current(true)
  }

  const handleOpenChange = (next: boolean) => {
    cancelClose()
    clearSuppressedHover()
    if (!next) hoverOpen.current = false
    onOpenChangeRef.current(next)
  }

  const handleTriggerPointerEnter = (event: { pointerType: string; clientX: number; clientY: number }) => {
    if (event.pointerType !== 'mouse') return
    cancelClose()
    if (open) return
    if (!hasMovedMousePointer(event.clientX, event.clientY)) {
      suppressedEnter.current = { x: event.clientX, y: event.clientY }
      return
    }
    openByHover()
  }

  const handleTriggerPointerMove = (event: { pointerType: string; clientX: number; clientY: number }) => {
    if (event.pointerType !== 'mouse' || open || !suppressedEnter.current) return
    if (Math.abs(event.clientX - suppressedEnter.current.x) < 1 && Math.abs(event.clientY - suppressedEnter.current.y) < 1) return
    if (dwellTimer.current) return
    dwellTimer.current = setTimeout(() => {
      dwellTimer.current = null
      openByHover()
    }, SUPPRESSED_HOVER_DWELL_MS)
  }

  const handleTriggerPointerLeave = (event: { pointerType: string }) => {
    clearSuppressedHover()
    scheduleClose(event.pointerType)
  }

  const handleTriggerPointerDown = (event: { pointerType: string }) => {
    clearSuppressedHover()
    if (event.pointerType !== 'mouse') {
      cancelClose()
      hoverOpen.current = false
    }
  }

  const handleContentPointerEnter = (event: { pointerType: string }) => {
    if (event.pointerType === 'mouse') cancelClose()
  }

  const handleContentPointerLeave = (event: { pointerType: string }) => {
    scheduleClose(event.pointerType)
  }

  return {
    hoverOpen,
    cancelClose,
    cancelDwellOpen: clearSuppressedHover,
    scheduleClose,
    handleOpenChange,
    handleTriggerPointerEnter,
    handleTriggerPointerMove,
    handleTriggerPointerLeave,
    handleTriggerPointerDown,
    handleContentPointerEnter,
    handleContentPointerLeave,
  }
}

/** Pointer hover opens without stealing input focus; keyboard and touch remain supported. */
export function CatalogFacetMenu({ label, count, testId, open, onOpenChange, restoreFocus = true, contentClassName, children }: {
  label: string; count: number; testId: string; open: boolean;
  onOpenChange: (open: boolean) => void; restoreFocus?: boolean; contentClassName?: string; children: ReactNode;
}) {
  const skipFocusOpen = useRef(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const hover = useCatalogFacetHover({ open, onOpenChange, closeDelayMs: 160 })

  useLayoutEffect(() => {
    if (!open) return
    const syncCaret = () => {
      const trigger = triggerRef.current
      const panel = contentRef.current
      if (!trigger || !panel) return
      const triggerRect = trigger.getBoundingClientRect()
      const panelRect = panel.getBoundingClientRect()
      const panelWidth = panel.offsetWidth || panelRect.width
      if (panelWidth <= 0) return
      const scaleX = panelRect.width > 0 ? panelRect.width / panelWidth : 1
      const innerWidth = panel.clientWidth || panelWidth
      const center = (triggerRect.left + triggerRect.width / 2 - panelRect.left) / (scaleX || 1) - panel.clientLeft
      const inset = Math.min(18, innerWidth / 2)
      const clamped = Math.max(inset, Math.min(innerWidth - inset, center))
      panel.style.setProperty('--facet-caret-x', `${Math.round(clamped * 2) / 2}px`)
    }
    syncCaret()
    const frame = requestAnimationFrame(syncCaret)
    const timerFast = setTimeout(syncCaret, 50)
    const timerSettled = setTimeout(syncCaret, 180)
    const panel = contentRef.current
    const trigger = triggerRef.current
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncCaret) : null
    if (resizeObserver) {
      if (panel) resizeObserver.observe(panel)
      if (trigger) resizeObserver.observe(trigger)
    }
    const mutationObserver = typeof MutationObserver !== 'undefined' && panel
      ? new MutationObserver(syncCaret)
      : null
    if (mutationObserver && panel) {
      mutationObserver.observe(panel, { attributes: true, attributeFilter: ['data-side', 'data-align'] })
      if (panel.parentElement) {
        mutationObserver.observe(panel.parentElement, { attributes: true, attributeFilter: ['style'] })
      }
    }
    panel?.addEventListener('animationend', syncCaret)
    window.addEventListener('resize', syncCaret)
    window.addEventListener('scroll', syncCaret, { capture: true, passive: true })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timerFast)
      clearTimeout(timerSettled)
      resizeObserver?.disconnect()
      mutationObserver?.disconnect()
      panel?.removeEventListener('animationend', syncCaret)
      window.removeEventListener('resize', syncCaret)
      window.removeEventListener('scroll', syncCaret, true)
    }
  }, [open])

  return <Popover open={open} onOpenChange={hover.handleOpenChange}>
    <PopoverTrigger asChild>
      <button ref={triggerRef} type="button" aria-label={label} data-testid={testId}
        onPointerEnter={hover.handleTriggerPointerEnter}
        onPointerMove={hover.handleTriggerPointerMove}
        onPointerLeave={hover.handleTriggerPointerLeave}
        onPointerDown={hover.handleTriggerPointerDown}
        onFocus={event => {
          if (skipFocusOpen.current) { skipFocusOpen.current = false; return }
          if (!event.currentTarget.matches(':focus-visible')) return
          hover.cancelClose(); hover.hoverOpen.current = false; onOpenChange(true)
        }}
        onKeyDown={event => {
          if (event.key !== 'ArrowDown') return
          event.preventDefault(); hover.cancelClose(); hover.hoverOpen.current = false; onOpenChange(true)
          setTimeout(() => contentRef.current?.querySelector<HTMLElement>('button, input')?.focus(), 0)
        }}
        className={cn('flex min-h-[var(--arkive-catalog-control-inner-height)] items-center justify-center gap-2 rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors hover:!bg-foreground hover:!text-background focus-visible:outline-2 focus-visible:outline-ring data-[state=open]:!bg-foreground data-[state=open]:!text-background',
          count > 0 && 'bg-card text-foreground')}>
        <span className="min-w-0 whitespace-nowrap">{label}</span>
        {count > 0 && <span className="grid size-5 shrink-0 place-items-center rounded-full bg-foreground text-xs tabular-nums text-background">{count}</span>}
      </button>
    </PopoverTrigger>
    <PopoverContent ref={contentRef} data-catalog-facet-panel=""
      align="start" sideOffset={10} collisionPadding={12}
      onPointerEnter={hover.handleContentPointerEnter}
      onPointerLeave={hover.handleContentPointerLeave}
      onOpenAutoFocus={event => { if (hover.hoverOpen.current) event.preventDefault() }}
      onCloseAutoFocus={event => {
        if (hover.hoverOpen.current || !restoreFocus) event.preventDefault()
        else skipFocusOpen.current = true
      }}
      className={cn('z-[var(--arkive-layer-nested-overlay)] w-max p-0', contentClassName)}
      aria-label={label}>
      <span className="arkive-facet-caret" aria-hidden="true">
        <svg width="14" height="8" viewBox="0 0 14 8" fill="none" focusable="false">
          <path d="M0 8V7L6.2 0.8C6.64 0.36 7.36 0.36 7.8 0.8L14 7V8H0Z" fill="currentColor" />
        </svg>
      </span>
      <div data-catalog-facet-scroll="">{children}</div>
    </PopoverContent>
  </Popover>
}

export function CatalogFacetOption({ active, label, icon, onClick, testId, inline = false }: {
  active: boolean; label: ReactNode; icon?: ReactNode; onClick: () => void; testId?: string; inline?: boolean;
}) {
  return <FilterChip variant="tile" active={active} onClick={onClick} testId={testId}
    className={cn('min-h-11 max-w-full gap-2 rounded-full px-3 text-sm', inline ? 'w-max shrink-0 border-0' : 'border-border/70 shadow-xs', active
      ? 'bg-foreground text-background'
      : inline
        ? 'bg-transparent text-foreground hover:!bg-[color:var(--foreground)] hover:!text-[color:var(--background)]'
        : 'bg-secondary text-foreground hover:!border-foreground hover:!bg-[color:var(--foreground)] hover:!text-[color:var(--background)]')}>
    {icon}<span className="min-w-0 break-words text-left">{label}</span>
  </FilterChip>
}

/** One open selector across the whole track, including delayed pointer dismissal. */
export function useCatalogFacetMenus() {
  const [openFacet, setOpenFacet] = useState<string | null>(null)
  return (id: string) => ({ open: openFacet === id, restoreFocus: openFacet === null || openFacet === id, onOpenChange: (next: boolean) => {
    setOpenFacet(current => next ? id : current === id ? null : current)
  } })
}

const FacetTrackContext = createContext<ReturnType<typeof useCatalogFacetMenus> | null>(null)

export function CatalogFacetTrack({ children, className }: { children: ReactNode; className?: string }) {
  const menus = useCatalogFacetMenus()
  return <FacetTrackContext.Provider value={menus}>
    <div className={cn('flex w-fit max-w-full min-h-[var(--arkive-catalog-control-height)] flex-wrap items-center gap-1 rounded-2xl bg-muted p-1 lg:rounded-[calc(var(--arkive-catalog-control-height)/2)]', className)}>{children}</div>
  </FacetTrackContext.Provider>
}

/** Bind a custom popover control inside CatalogFacetTrack to the track's single-open state. */
export function useCatalogFacetTrackMenu(id: string) {
  const fallback = useCatalogFacetMenus()
  const menus = useContext(FacetTrackContext) ?? fallback
  return menus(id)
}

export function CatalogFacetGroup({ label, count = 0, testId, children }: {
  label: string; count?: number; testId: string; children: ReactNode;
}) {
  return <CatalogFacetMenu {...useCatalogFacetTrackMenu(testId)} label={label} count={count} testId={testId}>
    <CatalogFacetGrid>{children}</CatalogFacetGrid>
  </CatalogFacetMenu>
}

export function CatalogFacetChoice({ children, ...props }: {
  active: boolean; onClick: () => void; testId?: string; children: ReactNode;
}) {
  return <CatalogFacetOption {...props} label={children} />
}

/** Selected tickets have a warm leading edge and a distinct removal area. */
export function CatalogSelectedFilters({ label, clearLabel, choices, onClear }: {
  label: string; clearLabel: string; onClear: () => void;
  choices: { key: string; label: string; icon?: ReactNode; onRemove: () => void }[];
}) {
  if (!choices.length) return null
  return <div role="group" aria-label={label} data-testid="catalog-selected-filters"
    className="flex flex-wrap items-center gap-2 py-1">
      {choices.map(choice => <button key={choice.key} type="button"
        aria-label={`${clearLabel}: ${choice.label}`} onClick={choice.onRemove}
        data-testid={`catalog-selected-${choice.key}`}
        className="group inline-flex min-h-11 max-w-full items-stretch overflow-hidden rounded-md border border-border border-l-2 border-l-[var(--arkive-nav-accent)] bg-card text-sm font-semibold text-foreground shadow-xs transition-colors hover:border-foreground/40 hover:border-l-[var(--arkive-nav-accent)] focus-visible:outline-2 focus-visible:outline-ring md:min-h-9">
        <span className="flex min-w-0 items-center gap-2 py-1 pl-3 pr-3">
          {choice.icon && <span className="flex size-5 shrink-0 items-center justify-center">{choice.icon}</span>}
          <span className="min-w-0 break-words text-left">{choice.label}</span>
        </span>
        <span className="grid w-8 shrink-0 place-items-center border-l border-dashed border-border bg-muted/35 text-muted-foreground transition-colors group-hover:bg-foreground group-hover:text-background group-focus-visible:bg-foreground group-focus-visible:text-background">
          <X className="size-3.5" aria-hidden />
        </span>
      </button>)}
    <button type="button" onClick={onClear} data-testid="catalog-clear-filters"
      className="ml-2 inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring md:min-h-9">
      <RotateCcw className="size-4" aria-hidden />{clearLabel}
    </button>
  </div>
}

export function CatalogFacetGrid({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  const options = Children.toArray(children)
  const [layout, setLayout] = useState<{ width: number; positions: { row: number; left: number }[] } | null>(null)
  useLayoutEffect(() => {
    const element = root.current
    if (!element) return
    let active = true
    const measure = () => {
      if (!active) return
      const panel = element.closest<HTMLElement>('[data-slot="popover-content"]')
      if (!panel) return
      const style = getComputedStyle(panel)
      const scrollBox = element.closest<HTMLElement>('[data-catalog-facet-scroll]')
      const scrollStyle = scrollBox ? getComputedStyle(scrollBox) : null
      const inset = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
        + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth)
        + (scrollStyle ? parseFloat(scrollStyle.paddingLeft) + parseFloat(scrollStyle.paddingRight) : 0)
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
      const budget = Math.max(1, Math.min(19.5 * rem, window.innerWidth - 2 * rem) - inset)
      element.style.setProperty('--facet-option-budget', `${budget}px`)
      const nodes = Array.from(element.children) as HTMLElement[]
      // Computed widths ignore the popover's opening scale animation.
      const widths = nodes.map(node => parseFloat(getComputedStyle(node).width) || 0)
      const gap = parseFloat(getComputedStyle(element).rowGap) || 0
      const rows = balanceFacetRows(widths, budget, gap)
      let width = 0
      const positions: { row: number; left: number }[] = []
      rows.forEach((row, index) => {
        let left = 0
        row.forEach(item => { positions[item] = { row: index + 1, left }; left += widths[item] + gap })
        width = Math.max(width, left - gap)
      })
      const next = { width: Math.max(0, width), positions }
      setLayout(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next)
    }
    measure()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    if (observer) {
      for (const child of element.children) observer.observe(child)
      observer.observe(document.documentElement)
    }
    window.addEventListener('resize', measure)
    document.fonts?.ready.then(measure)
    return () => { active = false; observer?.disconnect(); window.removeEventListener('resize', measure) }
  }, [children])
  return <div ref={root} data-catalog-facet-grid=""
    className="grid max-w-full items-center justify-items-start gap-y-2"
    style={layout ? { width: layout.width } : undefined}>
    {options.map((option, index) => <div key={(option as { key?: string }).key ?? index}
      className="flex w-max min-w-0 max-w-[var(--facet-option-budget)] [&>button]:max-w-full"
      style={layout ? { gridColumn: 1, gridRow: layout.positions[index]?.row ?? index + 1, marginLeft: layout.positions[index]?.left ?? 0 } : undefined}>
      {option}
    </div>)}
  </div>
}
