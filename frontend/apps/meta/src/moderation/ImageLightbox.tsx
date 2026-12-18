import { useEffect, useState } from 'react'
import { Button, cn, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@gamemap/ui'
import { IconChevronLeft, IconChevronRight, IconColumns2, IconExternalLink, IconZoomIn, IconZoomOut } from '@tabler/icons-react'
import { useModerationCopy } from './shared'

export interface LightboxItem {
  id: string
  url: string
  alt: string
  label?: string
  compareUrl?: string
  compareLabel?: string
}

export function ImageLightbox({
  items,
  initialIndex = 0,
  open,
  onOpenChange,
}: {
  items: LightboxItem[]
  initialIndex?: number
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const m = useModerationCopy()
  const [index, setIndex] = useState(initialIndex)
  const [zoomed, setZoomed] = useState(false)
  const [compare, setCompare] = useState(false)

  useEffect(() => {
    if (open) {
      setIndex(Math.min(Math.max(0, initialIndex), Math.max(0, items.length - 1)))
      setZoomed(false)
      setCompare(Boolean(items[initialIndex]?.compareUrl))
    }
  }, [open, initialIndex, items])

  const current = items[index]

  useEffect(() => {
    if (!open || items.length <= 1) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') setIndex(value => (value > 0 ? value - 1 : items.length - 1))
      if (event.key === 'ArrowRight') setIndex(value => (value + 1 < items.length ? value + 1 : 0))
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, items.length])

  if (!current) return null
  const hasCompare = Boolean(current.compareUrl)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        overlayClassName="z-[var(--arkive-layer-nested-overlay)]"
        className="z-[var(--arkive-layer-nested-overlay)] max-h-[calc(100dvh-2rem)] overflow-hidden p-4 sm:p-6"
        closeButtonProps={{ 'aria-label': m('close') }}
      >
        <DialogHeader className="pr-10">
          <DialogTitle className="text-base font-semibold">
            {current.label ?? current.alt}
          </DialogTitle>
          <DialogDescription className="sr-only">{m('zoomImage')}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {!compare ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 rounded-full px-3 text-xs sm:min-h-9"
                onClick={() => setZoomed(value => !value)}
              >
                {zoomed ? <IconZoomOut className="size-4" aria-hidden="true" /> : <IconZoomIn className="size-4" aria-hidden="true" />}
                {m(zoomed ? 'zoomOut' : 'zoomIn')}
              </Button>
            ) : null}
            {hasCompare ? (
              <Button
                type="button"
                variant={compare ? 'default' : 'outline'}
                className="min-h-11 rounded-full px-3 text-xs sm:min-h-9"
                onClick={() => { setCompare(value => !value); setZoomed(false) }}
              >
                <IconColumns2 className="size-4" aria-hidden="true" />
                {m('compareZoom')}
              </Button>
            ) : null}
            {items.length > 1 ? (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-11 rounded-full sm:size-9"
                  aria-label={m('previous')}
                  onClick={() => setIndex(value => (value > 0 ? value - 1 : items.length - 1))}
                >
                  <IconChevronLeft className="size-4" aria-hidden="true" />
                </Button>
                <span className="px-2 tabular-nums text-muted-foreground">
                  {m('imageIndex', { current: index + 1, total: items.length })}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-11 rounded-full sm:size-9"
                  aria-label={m('next')}
                  onClick={() => setIndex(value => (value + 1 < items.length ? value + 1 : 0))}
                >
                  <IconChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            ) : null}
          </div>

          <a
            href={current.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-xs text-[color:var(--arkive-nav-active)] hover:underline sm:min-h-9"
          >
            <IconExternalLink className="size-3.5" stroke={1.8} aria-hidden="true" />
            {m('fullImage')}
          </a>
        </div>

        {compare && current.compareUrl ? (
          <div className="grid max-h-[calc(100dvh-13rem)] gap-4 overflow-y-auto sm:grid-cols-2">
            <figure className="space-y-2 rounded-[var(--arkive-radius-media)] border border-border bg-muted/40 p-3">
              <figcaption className="text-xs font-medium text-muted-foreground">
                {current.compareLabel ?? m('currentVersionLabel')}
              </figcaption>
              <div className="flex aspect-square items-center justify-center overflow-hidden rounded-[var(--arkive-radius-standard)] bg-background">
                <img src={current.compareUrl} alt={current.compareLabel ?? m('currentAvatar')} className="size-full object-contain" />
              </div>
            </figure>
            <figure className="space-y-2 rounded-[var(--arkive-radius-media)] border border-[color:var(--arkive-nav-active)]/40 bg-[color:var(--arkive-filter-active)]/35 p-3">
              <figcaption className="text-xs font-semibold text-[color:var(--arkive-nav-active)]">
                {current.label ?? m('pendingVersionLabel')}
              </figcaption>
              <div className="flex aspect-square items-center justify-center overflow-hidden rounded-[var(--arkive-radius-standard)] bg-background">
                <img src={current.url} alt={current.alt} className="size-full object-contain" />
              </div>
            </figure>
          </div>
        ) : (
          <div className="max-h-[calc(100dvh-13rem)] overflow-auto rounded-[var(--arkive-radius-media)] border border-border bg-muted/50 p-2">
            <img
              src={current.url}
              alt={current.alt}
              className={cn(
                'mx-auto block rounded-[var(--arkive-radius-standard)] transition-transform',
                zoomed ? 'w-[180%] max-w-none cursor-zoom-out object-contain' : 'max-h-[calc(100dvh-15rem)] w-auto max-w-full cursor-zoom-in object-contain',
              )}
              onClick={() => setZoomed(value => !value)}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
