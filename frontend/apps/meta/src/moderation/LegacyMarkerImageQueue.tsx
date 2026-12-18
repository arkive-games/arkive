import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError, listPendingMarkerImages, result, type ApiClient, type MarkerImageRead } from '@gamemap/api-core'
import { Button, PageSkeleton } from '@gamemap/ui'
import { IconExternalLink, IconPhotoOff, IconZoomIn } from '@tabler/icons-react'
import { ImageLightbox, type LightboxItem } from './ImageLightbox'
import { useModerationCopy } from './shared'

/** Historical per-image records are inspectable, never a whole-unit write path. */
export function LegacyMarkerImageQueue({ client }: { client: ApiClient['client'] }) {
  const m = useModerationCopy()
  const { t, i18n } = useTranslation()
  const [images, setImages] = useState<MarkerImageRead[]>([])
  const [page, setPage] = useState(1)
  const [count, setCount] = useState(0)
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [denied, setDenied] = useState(false)
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({})
  const [lightbox, setLightbox] = useState<{ items: LightboxItem[]; index: number } | null>(null)

  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(i18n.resolvedLanguage ?? i18n.language, { dateStyle: 'medium', timeStyle: 'short' }),
    [i18n.resolvedLanguage, i18n.language],
  )
  const gameName = (key: string) => t(`site.${key}.name`, { defaultValue: key })

  useEffect(() => {
    if (denied) return
    let active = true
    setLoading(true)
    setFailed(false)
    void result(listPendingMarkerImages({ client, timeout: 20_000, throwOnError: true, query: { page, pageSize: 20 } })).then(data => {
      if (!active) return
      const lastPage = Math.max(1, Math.ceil(data.count / 20))
      if (page > lastPage) { setPage(lastPage); return }
      setImages(data.results ?? [])
      setCount(data.count)
      setBrokenIds({})
    }).catch((error: unknown) => {
      if (!active) return
      setImages([])
      setCount(0)
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) setDenied(true)
      else setFailed(true)
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [client, page, revision, denied])

  if (denied) return <p role="alert" className="text-sm">{m('forbidden')}</p>

  const lightboxItems: LightboxItem[] = images
    .filter(image => !brokenIds[image.id])
    .map(image => ({
      id: image.id,
      url: image.url,
      alt: `${image.author.name} · ${gameName(image.game)}`,
      label: `${image.author.name} · ${gameName(image.game)} (${image.map} / ${image.marker})`,
    }))

  return (
    <section aria-busy={loading} aria-label={m('legacy')} data-testid="legacy-image-queue">
      <p className="mb-4 text-sm leading-relaxed text-muted-foreground">{m('legacyReadOnly')}</p>
      {loading ? (
        <PageSkeleton label={m('loading')} />
      ) : failed ? (
        <div role="alert" className="space-y-3">
          <p className="text-sm">{m('legacyFailure')}</p>
          <Button variant="outline" className="min-h-11 rounded-full" onClick={() => setRevision(value => value + 1)}>
            {m('retry')}
          </Button>
        </div>
      ) : images.length ? (
        <ul className="divide-y divide-border">
          {images.map(image => {
            const broken = Boolean(brokenIds[image.id])
            return (
              <li key={image.id} className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3 py-3 sm:grid-cols-[4rem_minmax(0,1fr)_auto]">
                {broken ? (
                  <span className="grid aspect-square w-full place-items-center rounded-[var(--arkive-radius-standard)] border border-destructive/40 bg-background text-destructive">
                    <IconPhotoOff className="size-5" stroke={1.8} aria-hidden="true" />
                  </span>
                ) : (
                  <button
                    type="button"
                    aria-label={`${m('zoomImage')} · ${image.author.name}`}
                    onClick={() => {
                      const idx = lightboxItems.findIndex(item => item.id === image.id)
                      if (idx >= 0) setLightbox({ items: lightboxItems, index: idx })
                    }}
                    className="group relative aspect-square w-full overflow-hidden rounded-[var(--arkive-radius-standard)] border border-border bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <img
                      src={image.url}
                      alt=""
                      className="size-full object-cover"
                      loading="lazy"
                      onError={() => setBrokenIds(prev => ({ ...prev, [image.id]: true }))}
                    />
                    <span className="absolute right-1 bottom-1 grid size-5 place-items-center rounded-full bg-[color:var(--arkive-map-overlay)] text-[color:var(--arkive-map-overlay-foreground)] opacity-80 group-hover:opacity-100">
                      <IconZoomIn className="size-3" stroke={2} aria-hidden="true" />
                    </span>
                  </button>
                )}

                <div className="min-w-0 space-y-1">
                  <p className="break-words text-sm font-semibold">{image.author.name}</p>
                  <p className="break-words text-xs text-muted-foreground">
                    {gameName(image.game)} · {image.map} / {image.marker}
                  </p>
                  <time className="block text-xs tabular-nums text-muted-foreground" dateTime={image.createdAt}>
                    {dateFormat.format(new Date(image.createdAt))}
                  </time>
                </div>

                <a
                  href={image.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`${m('fullImage')} · ${image.author.name}`}
                  className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-xs text-[color:var(--arkive-nav-active)] hover:underline"
                >
                  <IconExternalLink className="size-3.5" stroke={1.8} aria-hidden="true" />
                  <span className="hidden sm:inline">{m('fullImage')}</span>
                </a>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="py-12 text-center">
          <p className="text-sm">{m('empty')}</p>
          <p className="mt-2 text-xs text-muted-foreground">{m('emptyScope')}</p>
        </div>
      )}

      {count > 20 ? (
        <nav className="mt-6 flex flex-wrap items-center justify-center gap-3" aria-label={m('pages')}>
          <Button variant="outline" className="min-h-11 rounded-full" disabled={loading || page <= 1} onClick={() => { setImages([]); setPage(value => value - 1) }}>
            {m('previous')}
          </Button>
          <span className="text-sm tabular-nums">{m('pagination', { page, pages: Math.ceil(count / 20) })}</span>
          <Button variant="outline" className="min-h-11 rounded-full" disabled={loading || page * 20 >= count} onClick={() => { setImages([]); setPage(value => value + 1) }}>
            {m('next')}
          </Button>
        </nav>
      ) : null}

      <ImageLightbox
        items={lightbox?.items ?? []}
        initialIndex={lightbox?.index ?? 0}
        open={lightbox !== null}
        onOpenChange={open => { if (!open) setLightbox(null) }}
      />
    </section>
  )
}
