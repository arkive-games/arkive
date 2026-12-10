import { Children, createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from 'react'
import { RotateCcw, X } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { FilterChip } from './filter-controls'
import { cn } from './utils'
import { balanceFacetRows } from './catalog-facet-layout'

export type CatalogFacetPreviewVariant = 'A' | 'B' | 'C' | 'ABC'

const PREVIEW_CHANGE_EVENT = 'arkive:catalog-facet-preview-change'

/** Opt-in URL preview parameter; default popover behavior stays unchanged when absent. */
export function readCatalogFacetPreview(search?: string): CatalogFacetPreviewVariant | null {
  const raw = search ?? (typeof window !== 'undefined' ? window.location.search : '')
  const value = new URLSearchParams(raw).get('facetPreview')?.trim().toUpperCase()
  return value === 'A' || value === 'B' || value === 'C' || value === 'ABC' ? value : null
}

/** True only when the URL explicitly opts into the local facet preview mode. */
export function hasCatalogFacetPreviewParam(search?: string): boolean {
  const raw = search ?? (typeof window !== 'undefined' ? window.location.search : '')
  return new URLSearchParams(raw).has('facetPreview')
}

/** Optional URL parameter to open a real facet menu on initial load for review. */
export function readInitialOpenFacet(search?: string): string | null {
  const raw = search ?? (typeof window !== 'undefined' ? window.location.search : '')
  const value = new URLSearchParams(raw).get('openFacet')?.trim()
  return value ? value : null
}

/** Updates the active opt-in preview variant in-place and notifies mounted facet menus. */
export function setCatalogFacetPreview(variant: CatalogFacetPreviewVariant | null, openFacet?: string): void {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  url.searchParams.set('facetPreview', variant ?? 'default')
  if (openFacet) url.searchParams.set('openFacet', openFacet)
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
  window.dispatchEvent(new CustomEvent<{ variant: CatalogFacetPreviewVariant | null; openFacet?: string }>(
    PREVIEW_CHANGE_EVENT,
    { detail: { variant, openFacet } },
  ))
}

/** Reactive reader for the opt-in URL preview variant; returns null outside preview URLs. */
export function useCatalogFacetPreview(): CatalogFacetPreviewVariant | null {
  const [variant, setVariant] = useState<CatalogFacetPreviewVariant | null>(() => readCatalogFacetPreview())
  useEffect(() => {
    const sync = () => setVariant(readCatalogFacetPreview())
    window.addEventListener(PREVIEW_CHANGE_EVENT, sync)
    window.addEventListener('popstate', sync)
    return () => {
      window.removeEventListener(PREVIEW_CHANGE_EVENT, sync)
      window.removeEventListener('popstate', sync)
    }
  }, [])
  return variant
}

const PREVIEW_POPOVER_PROPS: Record<
  CatalogFacetPreviewVariant,
  Pick<ComponentProps<typeof PopoverContent>, 'align' | 'sideOffset' | 'collisionPadding'>
> = {
  A: { align: 'start', sideOffset: 12, collisionPadding: 12 },
  B: { align: 'start', sideOffset: 4, collisionPadding: 12 },
  C: { align: 'center', sideOffset: 10, collisionPadding: 12 },
  ABC: { align: 'start', sideOffset: 10, collisionPadding: 12 },
}

const TrackElementContext = createContext<RefObject<HTMLDivElement | null> | null>(null)

function isPreviewSwitcherEvent(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('[data-facet-preview-switcher]'))
}

/** Pointer hover opens without stealing input focus; keyboard and touch remain supported. */
export function CatalogFacetMenu({ label, count, testId, open, onOpenChange, restoreFocus = true, contentClassName, popoverProps, children }: {
  label: string; count: number; testId: string; open: boolean;
  onOpenChange: (open: boolean) => void; restoreFocus?: boolean; contentClassName?: string;
  popoverProps?: Pick<ComponentProps<typeof PopoverContent>, 'side' | 'align' | 'sideOffset' | 'alignOffset' | 'collisionPadding' | 'style' | 'onOpenAutoFocus'>;
  children: ReactNode;
}) {
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hoverOpen = useRef(false)
  const initialAutoOpen = useRef(open)
  const skipFocusOpen = useRef(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const trackRef = useContext(TrackElementContext)
  const preview = useCatalogFacetPreview()
  const [trackAlignOffset, setTrackAlignOffset] = useState(0)

  const cancelClose = () => { if (closeTimer.current) clearTimeout(closeTimer.current) }
  const leave = () => {
    cancelClose()
    if (hoverOpen.current) closeTimer.current = setTimeout(() => onOpenChange(false), 160)
  }
  useEffect(() => { if (!open) initialAutoOpen.current = false }, [open])
  useEffect(() => {
    const onPreviewChange = () => {
      if (closeTimer.current) clearTimeout(closeTimer.current)
      hoverOpen.current = false
    }
    window.addEventListener(PREVIEW_CHANGE_EVENT, onPreviewChange)
    return () => window.removeEventListener(PREVIEW_CHANGE_EVENT, onPreviewChange)
  }, [])
  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current) }, [])

  useLayoutEffect(() => {
    if (!open || (preview !== 'B' && preview !== 'C' && preview !== 'ABC')) return
    const syncAnchors = () => {
      const trigger = triggerRef.current
      if (!trigger) return
      if (preview === 'B') {
        const track = trackRef?.current
        if (track) {
          const delta = Math.round(track.getBoundingClientRect().left - trigger.getBoundingClientRect().left)
          setTrackAlignOffset(current => current === delta ? current : delta)
        }
      }
      if (preview === 'C' || preview === 'ABC') {
        const panel = contentRef.current
        if (panel) {
          const triggerRect = trigger.getBoundingClientRect()
          const panelRect = panel.getBoundingClientRect()
          const panelWidth = panel.offsetWidth || panelRect.width
          if (panelWidth <= 0) return
          const scaleX = panelRect.width > 0 ? panelRect.width / panelWidth : 1
          const innerWidth = panel.clientWidth || panelWidth
          const center = (triggerRect.left + triggerRect.width / 2 - panelRect.left) / (scaleX || 1) - panel.clientLeft
          const inset = Math.min(preview === 'ABC' ? 18 : 20, innerWidth / 2)
          const clamped = Math.max(inset, Math.min(innerWidth - inset, center))
          panel.style.setProperty('--facet-caret-x', `${Math.round(clamped * 2) / 2}px`)
        }
      }
    }
    syncAnchors()
    const frame = requestAnimationFrame(syncAnchors)
    const timerFast = setTimeout(syncAnchors, 50)
    const timerSettled = setTimeout(syncAnchors, 180)
    const panel = contentRef.current
    const trigger = triggerRef.current
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncAnchors) : null
    if (resizeObserver) {
      if (panel) resizeObserver.observe(panel)
      if (trigger) resizeObserver.observe(trigger)
    }
    const mutationObserver = typeof MutationObserver !== 'undefined' && panel
      ? new MutationObserver(syncAnchors)
      : null
    if (mutationObserver && panel) {
      mutationObserver.observe(panel, { attributes: true, attributeFilter: ['data-side', 'data-align'] })
      if (panel.parentElement) {
        mutationObserver.observe(panel.parentElement, { attributes: true, attributeFilter: ['style'] })
      }
    }
    panel?.addEventListener('animationend', syncAnchors)
    window.addEventListener('resize', syncAnchors)
    window.addEventListener('scroll', syncAnchors, { capture: true, passive: true })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timerFast)
      clearTimeout(timerSettled)
      resizeObserver?.disconnect()
      mutationObserver?.disconnect()
      panel?.removeEventListener('animationend', syncAnchors)
      window.removeEventListener('resize', syncAnchors)
      window.removeEventListener('scroll', syncAnchors, true)
    }
  }, [open, preview, trackRef])

  const previewAlignOffset = preview === 'B' ? trackAlignOffset : 0

  return <Popover open={open} onOpenChange={onOpenChange}>
    <PopoverTrigger asChild>
      <button ref={triggerRef} type="button" aria-label={label} data-testid={testId}
        onPointerEnter={event => {
          if (event.pointerType !== 'mouse') return
          cancelClose(); hoverOpen.current = true; onOpenChange(true)
        }} onPointerLeave={leave}
        onFocus={event => {
          if (skipFocusOpen.current) { skipFocusOpen.current = false; return }
          if (!event.currentTarget.matches(':focus-visible')) return
          hoverOpen.current = false; onOpenChange(true)
        }}
        onKeyDown={event => {
          if (event.key !== 'ArrowDown') return
          event.preventDefault(); hoverOpen.current = false; onOpenChange(true)
          setTimeout(() => contentRef.current?.querySelector<HTMLElement>('button, input')?.focus(), 0)
        }}
        className={cn('flex min-h-[var(--arkive-catalog-control-inner-height)] items-center justify-center gap-2 rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors hover:!bg-foreground hover:!text-background focus-visible:outline-2 focus-visible:outline-ring data-[state=open]:!bg-foreground data-[state=open]:!text-background',
          count > 0 && 'bg-card text-foreground')}>
        <span className="min-w-0 whitespace-nowrap">{label}</span>
        {count > 0 && <span className="grid size-5 shrink-0 place-items-center rounded-full bg-foreground text-xs tabular-nums text-background">{count}</span>}
      </button>
    </PopoverTrigger>
    <PopoverContent ref={contentRef} data-catalog-facet-panel="" data-facet-preview={preview ?? undefined}
      align="start" sideOffset={8} collisionPadding={16}
      {...(preview ? PREVIEW_POPOVER_PROPS[preview] : undefined)}
      alignOffset={preview ? previewAlignOffset : undefined}
      {...popoverProps}
      onPointerEnter={cancelClose} onPointerLeave={leave}
      onPointerDownOutside={event => {
        if (isPreviewSwitcherEvent(event.target)) event.preventDefault()
      }}
      onInteractOutside={event => {
        if (isPreviewSwitcherEvent(event.target)) event.preventDefault()
      }}
      onOpenAutoFocus={event => {
        popoverProps?.onOpenAutoFocus?.(event)
        if (hoverOpen.current || initialAutoOpen.current) {
          event.preventDefault()
          initialAutoOpen.current = false
        }
      }}
      onCloseAutoFocus={event => {
        if (hoverOpen.current || !restoreFocus) event.preventDefault()
        else skipFocusOpen.current = true
      }}
      className={cn('z-[var(--arkive-layer-nested-overlay)] max-h-[min(70dvh,var(--radix-popover-content-available-height))] w-max max-w-[min(22rem,calc(100vw-2rem))] overflow-y-auto p-4', contentClassName)}
      aria-label={label}>
      {preview === 'ABC' ? (
        <>
          <span className="arkive-facet-preview-caret-hybrid" aria-hidden="true">
            <svg width="14" height="8" viewBox="0 0 14 8" fill="none" focusable="false">
              <path d="M0 8V7L6.2 0.8C6.64 0.36 7.36 0.36 7.8 0.8L14 7V8H0Z" fill="currentColor" />
            </svg>
          </span>
          <div data-catalog-facet-scroll="">{children}</div>
        </>
      ) : (
        <>
          {preview === 'C' && <span className="arkive-facet-preview-caret" aria-hidden="true" />}
          {children}
        </>
      )}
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
  const [openFacet, setOpenFacet] = useState<string | null>(() => readInitialOpenFacet())
  useEffect(() => {
    const onPreviewChange = (event: Event) => {
      const detail = (event as CustomEvent<{ openFacet?: string }>).detail
      if (!detail?.openFacet) return
      setOpenFacet(current => current ?? detail.openFacet ?? null)
    }
    window.addEventListener(PREVIEW_CHANGE_EVENT, onPreviewChange)
    return () => window.removeEventListener(PREVIEW_CHANGE_EVENT, onPreviewChange)
  }, [])
  return (id: string) => ({ open: openFacet === id, restoreFocus: openFacet === null || openFacet === id, onOpenChange: (next: boolean) => {
    setOpenFacet(current => next ? id : current === id ? null : current)
  } })
}

const FacetTrackContext = createContext<ReturnType<typeof useCatalogFacetMenus> | null>(null)

export function CatalogFacetTrack({ children, className }: { children: ReactNode; className?: string }) {
  const menus = useCatalogFacetMenus()
  const trackRef = useRef<HTMLDivElement>(null)
  return <TrackElementContext.Provider value={trackRef}>
    <FacetTrackContext.Provider value={menus}>
      <div ref={trackRef} className={cn('flex w-fit max-w-full min-h-[var(--arkive-catalog-control-height)] flex-wrap items-center gap-1 rounded-2xl bg-muted p-1 lg:rounded-[calc(var(--arkive-catalog-control-height)/2)]', className)}>{children}</div>
    </FacetTrackContext.Provider>
  </TrackElementContext.Provider>
}

export function CatalogFacetGroup({ label, count = 0, testId, children }: {
  label: string; count?: number; testId: string; children: ReactNode;
}) {
  const fallback = useCatalogFacetMenus()
  const menus = useContext(FacetTrackContext) ?? fallback
  return <CatalogFacetMenu {...menus(testId)} label={label} count={count} testId={testId}>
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
  const preview = useCatalogFacetPreview()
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
      const panelPreview = panel.dataset.facetPreview
      if (panelPreview === 'B' || panelPreview === 'C') {
        setLayout(previous => previous === null ? previous : null)
        return
      }
      const style = getComputedStyle(panel)
      const scrollBox = element.closest<HTMLElement>('[data-catalog-facet-scroll]')
      const scrollStyle = scrollBox ? getComputedStyle(scrollBox) : null
      const inset = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
        + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth)
        + (scrollStyle ? parseFloat(scrollStyle.paddingLeft) + parseFloat(scrollStyle.paddingRight) : 0)
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
      const capRem = panelPreview === 'A' || panelPreview === 'ABC' ? 19.5 : 22
      const budget = Math.max(1, Math.min(capRem * rem, window.innerWidth - 2 * rem) - inset)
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
    const observer = new ResizeObserver(measure)
    for (const child of element.children) observer.observe(child)
    observer.observe(document.documentElement)
    window.addEventListener('resize', measure)
    document.fonts?.ready.then(measure)
    return () => { active = false; observer.disconnect(); window.removeEventListener('resize', measure) }
  }, [children, preview])
  const countTier = options.length <= 3 ? 'few' : options.length <= 8 ? 'medium' : 'many'
  return <div ref={root} data-catalog-facet-grid="" data-option-count={options.length} data-option-tier={countTier}
    className="grid max-w-full items-center justify-items-start gap-y-2"
    style={layout ? { width: layout.width } : undefined}>
    {options.map((option, index) => <div key={(option as { key?: string }).key ?? index}
      className="flex w-max min-w-0 max-w-[var(--facet-option-budget)] [&>button]:max-w-full"
      style={layout ? { gridColumn: 1, gridRow: layout.positions[index]?.row ?? index + 1, marginLeft: layout.positions[index]?.left ?? 0 } : undefined}>
      {option}
    </div>)}
  </div>
}
