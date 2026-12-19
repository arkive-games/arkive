import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, cn, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@gamemap/ui'
import {
  IconAlertTriangle,
  IconArrowRight,
  IconCheck,
  IconColumns2,
  IconExternalLink,
  IconPhotoOff,
  IconRefresh,
  IconUserCircle,
  IconX,
  IconZoomIn,
} from '@tabler/icons-react'
import { ImageLightbox, type LightboxItem } from './ImageLightbox'
import {
  CONTENT_POLICY,
  type Classification,
  type ContentSnapshot,
  type ContentUnit,
  type ModerationGateway,
  type QueueEntry,
  type ReviewAudit,
  type ReviewAuthor,
  type ReviewCase,
  type ReviewMedia,
  type TrustRecord,
} from './model'
import {
  getUrgencyInfo,
  localizeAuditAction,
  localizeFieldLabel,
  localizeSourceContext,
  localizeUnitTitle,
  resolveAvatarFromSnapshot,
  type ResolvedAvatarState,
} from './presentation'
import { TierBadge, UrgencyBadge, useModerationCopy } from './shared'

function useReviewDate() {
  const { i18n } = useTranslation()
  const format = useMemo(
    () => new Intl.DateTimeFormat(i18n.resolvedLanguage ?? i18n.language, { dateStyle: 'medium', timeStyle: 'short' }),
    [i18n.resolvedLanguage, i18n.language],
  )
  return (value: string) => format.format(new Date(value))
}

function MediaPreview({
  media,
  onReady,
  onZoom,
}: {
  media: ReviewMedia
  onReady?: (id: string, ready: boolean) => void
  onZoom?: (media: ReviewMedia) => void
}) {
  const m = useModerationCopy()
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(media.url ? 'loading' : 'error')
  const [attempt, setAttempt] = useState(0)

  return (
    <figure className="min-w-0">
      <div className="group relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-[var(--arkive-radius-media)] border border-border bg-muted">
        {status === 'error' ? (
          <div role="alert" className="space-y-2 p-4 text-center">
            <IconPhotoOff className="mx-auto size-6 text-muted-foreground" stroke={1.8} aria-hidden="true" />
            <p className="text-xs text-muted-foreground">{m('imageFailed')}</p>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 rounded-full"
              onClick={() => {
                setStatus('loading')
                setAttempt(value => value + 1)
                onReady?.(media.id, false)
              }}
            >
              {m('imageRetry')}
            </Button>
          </div>
        ) : (
          <>
            {media.kind === 'video' ? (
              <video
                key={attempt}
                src={media.url}
                controls
                preload="auto"
                aria-label={media.alt}
                className="size-full object-contain"
                onLoadedData={() => { setStatus('ready'); onReady?.(media.id, true) }}
                onError={() => { setStatus('error'); onReady?.(media.id, false) }}
              />
            ) : (
              <>
                <img
                  key={attempt}
                  src={media.url}
                  alt={media.alt}
                  className={cn(
                    'size-full object-contain transition-opacity',
                    onZoom && status === 'ready' && 'cursor-zoom-in',
                    status !== 'ready' && 'opacity-0',
                  )}
                  onClick={() => { if (status === 'ready') onZoom?.(media) }}
                  onLoad={() => { setStatus('ready'); onReady?.(media.id, true) }}
                  onError={() => { setStatus('error'); onReady?.(media.id, false) }}
                />
                {status === 'ready' && onZoom ? (
                  <button
                    type="button"
                    aria-label={m('zoomImage')}
                    onClick={() => onZoom(media)}
                    className="absolute right-2 bottom-2 inline-flex min-h-11 items-center gap-1 rounded-full bg-[color:var(--arkive-map-overlay)] px-2.5 text-xs font-medium text-[color:var(--arkive-map-overlay-foreground)] opacity-90 transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9"
                  >
                    <IconZoomIn className="size-3.5" stroke={1.9} aria-hidden="true" />
                    <span>{m('zoomImage')}</span>
                  </button>
                ) : null}
              </>
            )}
            {status === 'loading' ? (
              <span role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <IconRefresh className="size-4 motion-safe:animate-spin" aria-hidden="true" />
                {m('imageLoading')}
              </span>
            ) : null}
          </>
        )}
      </div>
      <a
        href={media.url}
        target="_blank"
        rel="noreferrer"
        className="mt-1 inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <IconExternalLink className="size-3.5" stroke={1.8} aria-hidden="true" />
        {m(media.kind === 'video' ? 'fullMedia' : 'fullImage')}
      </a>
    </figure>
  )
}

function AvatarImageCard({
  avatar,
  label,
  trackReady,
  onReady,
  onZoom,
  compareUrl,
  compareLabel,
}: {
  avatar: ResolvedAvatarState
  label: string
  trackReady?: boolean
  onReady?: (id: string, ready: boolean) => void
  onZoom?: (items: LightboxItem[], index: number) => void
  compareUrl?: string
  compareLabel?: string
}) {
  const m = useModerationCopy()
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)


  if (avatar.kind === 'reset') {
    return (
      <div className="flex items-center gap-3 rounded-[var(--arkive-radius-media)] border border-border bg-muted/40 p-3">
        <span className="grid size-14 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
          <IconUserCircle className="size-8" stroke={1.5} aria-hidden="true" />
        </span>
        <div className="min-w-0 text-xs">
          <p className="font-medium text-foreground">{label}</p>
          <p className="mt-0.5 text-muted-foreground">{m('defaultAvatar')}</p>
        </div>
      </div>
    )
  }

  if (avatar.kind === 'missingUrl') {
    return (
      <div role="status" className="space-y-2 rounded-[var(--arkive-radius-media)] border border-destructive/40 bg-background p-3">
        <div className="flex items-start gap-2.5 text-xs">
          <IconPhotoOff className="mt-0.5 size-5 shrink-0 text-destructive" stroke={1.8} aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <p className="font-semibold text-destructive">{m('missingAvatarUrlTitle')}</p>
            <p className="leading-relaxed text-muted-foreground">
              {m('missingAvatarUrlHint', { key: avatar.objectKey })}
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (avatar.kind === 'none') return null

  const openLightbox = () => {
    if (status !== 'ready' || !onZoom) return
    onZoom(
      [{
        id: `avatar-${label}`,
        url: avatar.url,
        alt: label,
        label,
        compareUrl,
        compareLabel,
      }],
      0,
    )
  }

  return (
    <div className="space-y-2 rounded-[var(--arkive-radius-media)] border border-border bg-muted/35 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-foreground">{label}</span>
        {avatar.source === 'preset' && avatar.presetId ? (
          <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">
            {m('presetAvatarSummary', { id: avatar.presetId })}
          </span>
        ) : null}
      </div>

      {status === 'error' ? (
        <div role="alert" className="space-y-2 py-3 text-center">
          <IconPhotoOff className="mx-auto size-6 text-muted-foreground" stroke={1.8} aria-hidden="true" />
          <p className="text-xs text-muted-foreground">{m('imageFailed')}</p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 rounded-full"
            onClick={() => {
              setStatus('loading')
              setAttempt(value => value + 1)
              if (trackReady) onReady?.('avatar-candidate', false)
            }}
          >
            {m('imageRetry')}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          <div className="space-y-1 text-center">
            <button
              type="button"
              onClick={openLightbox}
              disabled={status !== 'ready' || !onZoom}
              aria-label={m('zoomImage')}
              className="group relative block size-20 overflow-hidden rounded-[var(--arkive-radius-media)] border border-border bg-background focus-visible:outline-2 focus-visible:outline-ring"
            >
              <img
                key={attempt}
                src={avatar.url}
                alt={label}
                className={cn('size-full object-cover', status !== 'ready' && 'opacity-0')}
                onLoad={() => {
                  setStatus('ready')
                  if (trackReady) onReady?.('avatar-candidate', true)
                }}
                onError={() => {
                  setStatus('error')
                  if (trackReady) onReady?.('avatar-candidate', false)
                }}
              />
              {status === 'loading' ? (
                <span role="status" className="absolute inset-0 flex items-center justify-center bg-muted">
                  <IconRefresh className="size-4 text-muted-foreground motion-safe:animate-spin" aria-hidden="true" />
                </span>
              ) : null}
              {status === 'ready' && onZoom ? (
                <span className="absolute right-1 bottom-1 grid size-6 place-items-center rounded-full bg-[color:var(--arkive-map-overlay)] text-[color:var(--arkive-map-overlay-foreground)] opacity-85 group-hover:opacity-100">
                  <IconZoomIn className="size-3.5" stroke={1.9} aria-hidden="true" />
                </span>
              ) : null}
            </button>
            <span className="block text-xs text-muted-foreground">{m('avatarSquarePreview')}</span>
          </div>

          <div className="space-y-1 text-center">
            <div className="size-20 overflow-hidden rounded-full border-2 border-border bg-background">
              {status === 'ready' ? (
                <img src={avatar.url} alt="" className="size-full object-cover" />
              ) : (
                <span className="grid size-full place-items-center bg-muted text-muted-foreground">
                  <IconUserCircle className="size-8" stroke={1.5} aria-hidden="true" />
                </span>
              )}
            </div>
            <span className="block text-xs text-muted-foreground">{m('avatarCirclePreview')}</span>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
        {status === 'ready' && onZoom ? (
          <button
            type="button"
            onClick={openLightbox}
            className="inline-flex min-h-11 items-center gap-1 font-medium text-[color:var(--arkive-nav-active)] hover:underline sm:min-h-9"
          >
            <IconZoomIn className="size-3.5" stroke={1.8} aria-hidden="true" />
            {compareUrl ? m('compareZoom') : m('zoomImage')}
          </button>
        ) : null}
        {!avatar.url.startsWith('blob:') && <a
          href={avatar.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center gap-1 text-muted-foreground hover:text-foreground sm:min-h-9"
        >
          <IconExternalLink className="size-3.5" stroke={1.8} aria-hidden="true" />
          {m('fullImage')}
        </a>}
      </div>
    </div>
  )
}

function Snapshot({
  snapshot,
  titleOverride,
  hideAvatarKeyField = false,
  onMediaReady,
  onZoom,
}: {
  snapshot: ContentSnapshot
  titleOverride?: string
  hideAvatarKeyField?: boolean
  onMediaReady?: (id: string, ready: boolean) => void
  onZoom?: (items: LightboxItem[], index: number) => void
}) {
  const m = useModerationCopy()
  const displayTitle = titleOverride ?? snapshot.title
  const fields = (snapshot.fields ?? []).filter(
    field => !(hideAvatarKeyField && (field.label === 'avatarKey' || field.label === 'avatarUrl')),
  )

  const imageItems: LightboxItem[] = snapshot.media
    .filter(item => item.kind !== 'video')
    .map((item, idx) => ({
      id: item.id,
      url: item.url,
      alt: item.alt,
      label: displayTitle ? `${displayTitle} (${idx + 1})` : item.alt,
    }))

  const handleZoomMedia = (media: ReviewMedia) => {
    if (!onZoom) return
    const index = imageItems.findIndex(item => item.id === media.id)
    onZoom(imageItems, index >= 0 ? index : 0)
  }

  return (
    <div className="min-w-0 space-y-3">
      {displayTitle ? <h3 className="break-words text-base font-semibold">{displayTitle}</h3> : null}
      {snapshot.body ? <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{snapshot.body}</p> : null}
      {fields.length ? (
        <dl className="grid gap-2.5 sm:grid-cols-2">
          {fields.map((field, index) => (
            <div key={index} className="rounded-[var(--arkive-radius-standard)] border border-border bg-muted/30 px-3 py-2">
              <dt className="text-xs text-muted-foreground">{localizeFieldLabel(field.label, m)}</dt>
              <dd className="mt-0.5 whitespace-pre-wrap break-all text-sm">{field.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {snapshot.media.length ? (
        <div className={cn('grid min-w-0 gap-3', snapshot.media.length > 1 && 'sm:grid-cols-2')}>
          {snapshot.media.map(media => (
            <MediaPreview
              key={`${media.id}:${media.url}`}
              media={media}
              onReady={onMediaReady}
              onZoom={onZoom && media.kind !== 'video' ? handleZoomMedia : undefined}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function AuthorEligibility({ author }: { author: ReviewAuthor }) {
  const m = useModerationCopy()
  return (
    <section aria-label={m('eligibility')} className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="break-words text-sm font-semibold">{author.name}</h3>
        <TierBadge author={author} />
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 text-xs">
        <div>
          <dt className="text-muted-foreground">{m('accountAge')}</dt>
          <dd className="mt-0.5 font-medium tabular-nums">{m('hours', { count: Math.floor(author.accountAgeHours) })}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{m('credits')}</dt>
          <dd className="mt-0.5 font-medium tabular-nums">{m('creditProgress', { count: author.qualifyingApprovals, required: CONTENT_POLICY.approvals })}</dd>
        </div>
        <div className="col-span-2 flex items-start gap-2">
          {author.emailVerified ? <IconCheck className="size-4 shrink-0 text-[color:var(--arkive-nav-active)]" aria-hidden="true" /> : <IconX className="size-4 shrink-0 text-destructive" aria-hidden="true" />}
          <span>{m(author.emailVerified ? 'verified' : 'unverified')}</span>
        </div>
        <div className="col-span-2 flex items-start gap-2">
          {author.cleanHistory ? <IconCheck className="size-4 shrink-0 text-[color:var(--arkive-nav-active)]" aria-hidden="true" /> : <IconX className="size-4 shrink-0 text-destructive" aria-hidden="true" />}
          <span>{m(author.cleanHistory ? 'clean' : 'notClean')}</span>
        </div>
      </dl>
    </section>
  )
}

function AuditTrail({ records }: { records: ReviewAudit[] }) {
  const m = useModerationCopy()
  const date = useReviewDate()
  return (
    <details className="border-t border-border pt-3">
      <summary className="cursor-pointer text-sm font-medium">{m('audit')}</summary>
      {records.length ? (
        <ol className="mt-3 space-y-2.5">
          {records.map((record, index) => (
            <li key={index} className="space-y-1 rounded-[var(--arkive-radius-standard)] border border-border bg-muted/25 px-3 py-2 text-xs">
              <p className="flex flex-wrap gap-x-2 font-medium">
                <span>{record.actor}</span>
                <span className="text-[color:var(--arkive-nav-active)]">{localizeAuditAction(record.action, m)}</span>
                <time className="text-muted-foreground" dateTime={record.at}>{date(record.at)}</time>
              </p>
              <p className="whitespace-pre-wrap break-words text-muted-foreground">{record.reason}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2.5 text-xs text-muted-foreground">{m('noAudit')}</p>
      )}
    </details>
  )
}

function isAvatarUpdate(unit: ContentUnit) {
  return unit.type === 'profile' && unit.context === 'users' &&
    ['Public avatar update', 'Preset avatar update', 'Reset avatar'].includes(unit.candidate.title)
}

function ContentBody({
  unit,
  privatePreviewStatus,
  onMediaReady,
  onZoom,
  now,
}: {
  unit: ContentUnit
  privatePreviewStatus?: ReactNode
  onMediaReady?: (id: string, ready: boolean) => void
  onZoom?: (items: LightboxItem[], index: number) => void
  now?: number
}) {
  const m = useModerationCopy()
  const { t } = useTranslation()
  const date = useReviewDate()
  const [fallbackNow] = useState(Date.now)
  const currentNow = now ?? fallbackNow
  const gameName = (key: string) => t(`site.${key}.name`, { defaultValue: key })
  const localizedTitle = localizeUnitTitle(unit, m)
  const localizedContext = localizeSourceContext(unit.context, m)
  const urgency = unit.state === 'pending' ? getUrgencyInfo(unit.submittedAt, currentNow) : null

  const pendingAvatar = unit.type === 'profile' ? resolveAvatarFromSnapshot(unit.candidate) : { kind: 'none' as const }
  const previousAvatar = unit.type === 'profile' && unit.previousPublic
    ? resolveAvatarFromSnapshot(unit.previousPublic)
    : { kind: 'none' as const }
  const hasSeparateAvatarCard = unit.type === 'profile' && unit.candidate.media.length === 0 && pendingAvatar.kind !== 'none'

  useEffect(() => {
    if (!hasSeparateAvatarCard || !onMediaReady) return
    if (pendingAvatar.kind === 'missingUrl') {
      onMediaReady('avatar-candidate', false)
    } else if (pendingAvatar.kind === 'reset') {
      onMediaReady('avatar-candidate', true)
    }
  }, [hasSeparateAvatarCard, pendingAvatar.kind, onMediaReady])

  const compareUrl = previousAvatar.kind === 'resolved' ? previousAvatar.url : undefined
  const showSideBySideAvatarComparison = unit.type === 'profile' && unit.previousPublic && (pendingAvatar.kind !== 'none' || previousAvatar.kind !== 'none')

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted-foreground">
        <span className="rounded-full bg-muted px-2.5 py-0.5 font-medium text-foreground">{m(unit.state)}</span>
        <span className="rounded-full bg-muted px-2.5 py-0.5 font-medium text-foreground">{m(unit.type)}</span>
        {unit.games.map(key => (
          <span key={key} className="rounded-full bg-muted px-2.5 py-0.5 text-foreground">{gameName(key)}</span>
        ))}
        {urgency && urgency.level !== 'normal' ? <UrgencyBadge urgency={urgency} /> : null}
        <span>{m(`${unit.reviewReason}Reason`)}</span>
        <time className="tabular-nums" dateTime={unit.submittedAt}>{date(unit.submittedAt)}</time>
      </div>

      <div className={cn('grid min-w-0 gap-5', !isAvatarUpdate(unit) && 'lg:grid-cols-[minmax(0,1fr)_13rem]')}>
        <div className="min-w-0 space-y-4">
          {hasSeparateAvatarCard ? (
            <div className="space-y-3">
              <h3 className="break-words text-base font-semibold">{localizedTitle}</h3>
              {showSideBySideAvatarComparison ? (
                <section aria-label={m('compareTitle')} className="space-y-2.5 rounded-[var(--arkive-radius-media)] border border-border bg-card p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <IconColumns2 className="size-4 text-[color:var(--arkive-nav-active)]" stroke={1.8} aria-hidden="true" />
                      {m('compareTitle')}
                    </h4>
                    {pendingAvatar.kind === 'resolved' && compareUrl && onZoom ? (
                      <button
                        type="button"
                        onClick={() => onZoom([{
                          id: 'avatar-compare',
                          url: pendingAvatar.url,
                          alt: m('pendingAvatar'),
                          label: m('pendingAvatar'),
                          compareUrl,
                          compareLabel: m('currentAvatar'),
                        }], 0)}
                        className="inline-flex min-h-8 items-center gap-1 rounded-full bg-[color:var(--arkive-filter-active)] px-2.5 text-xs font-medium text-[color:var(--arkive-nav-active)] hover:opacity-90"
                      >
                        <IconZoomIn className="size-3.5" stroke={1.8} aria-hidden="true" />
                        {m('compareZoom')}
                      </button>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-3">
                    <AvatarImageCard avatar={previousAvatar} label={m('currentAvatar')} onZoom={onZoom} />
                    {privatePreviewStatus ?? <AvatarImageCard
                      avatar={pendingAvatar}
                      label={m('pendingAvatar')}
                      trackReady
                      onReady={onMediaReady}
                      onZoom={onZoom}
                      compareUrl={compareUrl}
                      compareLabel={m('currentAvatar')}
                    />}
                  </div>
                </section>
              ) : (
                privatePreviewStatus ?? <AvatarImageCard
                  avatar={pendingAvatar}
                  label={m('pendingAvatar')}
                  trackReady
                  onReady={onMediaReady}
                  onZoom={onZoom}
                />
              )}
              <Snapshot
                snapshot={{ ...unit.candidate, title: '' }}
                hideAvatarKeyField={pendingAvatar.kind !== 'missingUrl'}
                onMediaReady={onMediaReady}
                onZoom={onZoom}
              />
            </div>
          ) : (
            <Snapshot
              snapshot={unit.candidate}
              titleOverride={localizedTitle}
              onMediaReady={onMediaReady}
              onZoom={onZoom}
            />
          )}

          {unit.previousPublic && !showSideBySideAvatarComparison ? (
            <section
              aria-label={m('compareTitle')}
              className="space-y-3 rounded-[var(--arkive-radius-media)] border border-border bg-muted/25 p-3.5"
            >
              <div className="space-y-1">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <IconColumns2 className="size-4 text-[color:var(--arkive-nav-active)]" stroke={1.8} aria-hidden="true" />
                  {m('previousPublic')}
                </h4>
                <p className="text-xs leading-relaxed text-muted-foreground">{m('replacement')}</p>
              </div>
              <div className="rounded-[var(--arkive-radius-standard)] border border-border bg-background p-3">
                <Snapshot snapshot={unit.previousPublic} onZoom={onZoom} />
              </div>
            </section>
          ) : null}

          {unit.type === 'profile' && unit.candidate.fields?.some(f => f.label === 'name') && unit.previousPublic?.fields?.some(f => f.label === 'name') ? (
            <section aria-label={m('compareTitle')} className="rounded-[var(--arkive-radius-media)] border border-border bg-muted/25 p-3">
              <h4 className="mb-2 text-xs font-semibold text-foreground">{m('compareTitle')}</h4>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-[var(--arkive-radius-standard)] border border-border bg-background px-2.5 py-1 text-muted-foreground line-through">
                  {unit.previousPublic.fields.find(f => f.label === 'name')?.value}
                </span>
                <IconArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
                <span className="rounded-[var(--arkive-radius-standard)] border border-[color:var(--arkive-nav-active)]/40 bg-[color:var(--arkive-filter-active)]/40 px-2.5 py-1 font-medium text-foreground">
                  {unit.candidate.fields.find(f => f.label === 'name')?.value}
                </span>
              </div>
            </section>
          ) : null}
        </div>

        <aside className="min-w-0 space-y-5 border-t border-border pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
          <AuthorEligibility author={unit.author} />
          <dl className="space-y-2.5 border-t border-border pt-3 text-xs">
            <div>
              <dt className="text-muted-foreground">{m('context')}</dt>
              <dd className="mt-0.5 break-words leading-relaxed font-medium">{localizedContext}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{m('revision')}</dt>
              <dd className="mt-0.5 break-all font-mono text-muted-foreground">{unit.revision}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  )
}

function ReasonField({ value, onChange, evidence = false, disabled, id }: { value: string; onChange: (value: string) => void; evidence?: boolean; disabled: boolean; id: string }) {
  const m = useModerationCopy()
  return (
    <label htmlFor={id} className="block space-y-1.5 text-sm">
      <span className="font-medium">{m(evidence ? 'evidence' : 'reason')}</span>
      <textarea
        id={id}
        required
        value={value}
        disabled={disabled}
        onChange={event => onChange(event.target.value)}
        placeholder={m(evidence ? 'evidencePlaceholder' : 'reasonPlaceholder')}
        className="min-h-20 w-full rounded-[var(--arkive-radius-standard)] border border-input bg-transparent px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
      />
    </label>
  )
}

function useRequiredPreviewState(unit: ContentUnit) {
  const [readyMedia, setReadyMedia] = useState<Record<string, boolean>>({})
  const avatarState = unit.type === 'profile' ? resolveAvatarFromSnapshot(unit.candidate) : { kind: 'none' as const }
  const needsSeparateAvatar = unit.type === 'profile' && unit.candidate.media.length === 0 && (avatarState.kind === 'resolved' || avatarState.kind === 'missingUrl')

  const onMediaReady = useCallback((id: string, ready: boolean) => {
    setReadyMedia(values => (values[id] === ready ? values : { ...values, [id]: ready }))
  }, [])

  const missingAvatarUrl = avatarState.kind === 'missingUrl'
  const mediaAllReady = unit.candidate.media.every(media => readyMedia[media.id])
  const avatarReady = !needsSeparateAvatar || (!missingAvatarUrl && Boolean(readyMedia['avatar-candidate']))

  return {
    onMediaReady,
    previewsReady: mediaAllReady && avatarReady,
    missingAvatarUrl,
  }
}

function PrivateAvatarReview({unit, ...actions}: {unit: ContentUnit} & DetailActions) {
  const m = useModerationCopy()
  const [attempt, setAttempt] = useState(0)
  const [preview, setPreview] = useState<string | false | null>(null)
  const read = actions.gateway.readAvatar
  useEffect(() => {
    const controller = new AbortController()
    let url: string | undefined
    if (read) void read(unit, controller.signal).then(blob => {
      if (!controller.signal.aborted) {
        url = URL.createObjectURL(blob)
        setPreview(url)
      }
    }).catch(() => { if (!controller.signal.aborted) setPreview(false) })
    else setPreview(false)
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [unit, read, attempt])
  const privatePreviewStatus = preview ? undefined : (
    <div className="space-y-3" role="status">
      <p>{m(preview === false ? 'imageFailed' : 'imageLoading')}</p>
      {preview === false ? <Button variant="outline" onClick={() => { setPreview(null); setAttempt(n => n + 1) }}>{m('imageRetry')}</Button> : null}
    </div>
  )
  const fields = preview ? [{ label: 'avatarUrl', value: preview }] : []
  return <ContentReview {...actions} privatePreviewStatus={privatePreviewStatus}
    unit={{ ...unit, candidate: { ...unit.candidate, media: [], fields } }} />
}

function ContentReview({
  unit,
  privatePreviewStatus,
  gateway,
  disabled,
  busy,
  onSave,
  onZoom,
  now,
}: { unit: ContentUnit; privatePreviewStatus?: ReactNode } & DetailActions) {
  const m = useModerationCopy()
  const { onMediaReady, previewsReady, missingAvatarUrl } = useRequiredPreviewState(unit)
  const [action, setAction] = useState<'approve' | 'reject' | null>(null)
  const [credit, setCredit] = useState(unit.canAwardCredit)
  const [classification, setClassification] = useState<Classification>('quality')
  const [reason, setReason] = useState('')
  const [evidence, setEvidence] = useState('')
  const [validation, setValidation] = useState<string | null>(null)
  const canDecide = unit.canReview && unit.state === 'pending'
  const avatar = isAvatarUpdate(unit)
  const [avatarReason, setAvatarReason] = useState<string | null>(null)
  const approvalReason = avatar ? avatarReason ?? '' : reason
  const openApproval = () => {
    const onlyAvatar = !unit.candidate.body.trim() && unit.candidate.media.length === 0 &&
      unit.candidate.fields?.every(f => ['avatarKey', 'avatarUrl', 'privateAvatar'].includes(f.label))
    if (avatar && onlyAvatar && !unit.canAwardCredit && avatarReason === null) {
      setAvatarReason(m(unit.candidate.title === 'Reset avatar' ? 'avatarResetApprovalReason'
        : unit.candidate.title === 'Preset avatar update' ? 'avatarPresetApprovalReason' : 'avatarApprovalReason'))
    }
    setAction('approve')
  }

  const confirm = () => {
    if (!canDecide || !action || disabled || (action === 'approve' && !previewsReady)) return
    const decisionReason = action === 'approve' ? approvalReason : reason
    if ((action === 'reject' || !(unit.canAwardCredit && credit)) && !decisionReason.trim()) {
      setValidation(action === 'approve' ? 'noCreditReason' : 'reasonRequired')
      return
    }
    if (action === 'reject' && classification !== 'quality' && !evidence.trim()) {
      setValidation('evidenceRequired')
      return
    }
    setValidation(null)
    void onSave(() => gateway.decideContent({
      id: unit.id,
      expectedRevision: unit.revision,
      decision: action,
      qualificationCredit: action === 'approve' && unit.canAwardCredit && credit,
      classification: action === 'reject' ? classification : 'quality',
      reason: decisionReason.trim(),
      evidence: action === 'reject' && classification !== 'quality' ? evidence.trim() : '',
    }))
  }

  const exclusion = { self: 'self', profile: 'profileExcluded', revision: 'revisionExcluded', duplicate: 'duplicateExcluded' }

  return (
    <article className="min-w-0 space-y-5" data-testid="content-review-detail">
      <ContentBody unit={unit} privatePreviewStatus={privatePreviewStatus} onMediaReady={onMediaReady} onZoom={onZoom} now={now} />
      <AuditTrail records={unit.audit} />
      {!canDecide ? (
        <p className="text-xs text-muted-foreground">{m('readOnly')}</p>
      ) : (
        <div className={cn('space-y-4 border-t border-border pt-4', avatar && 'pb-4')}>
          {!avatar ? <p className="text-xs text-muted-foreground">{m('wholeUnit')}</p> : null}
          {!previewsReady ? (
            <p className="flex items-start gap-2 rounded-[var(--arkive-radius-standard)] border border-[color:var(--arkive-nav-accent)]/40 bg-background px-3 py-2 text-xs text-[color:var(--arkive-nav-accent)]">
              <IconAlertTriangle className="mt-0.5 size-4 shrink-0" stroke={1.8} aria-hidden="true" />
              <span>{missingAvatarUrl && !privatePreviewStatus ? m('missingAvatarUrlTitle') : m('previewRequiredHint')}</span>
            </p>
          ) : null}
          {action === 'approve' ? (
            <div className="space-y-3">
              {unit.canAwardCredit ? (
                <label className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={credit}
                    disabled={disabled}
                    onChange={event => setCredit(event.target.checked)}
                    className="size-4 shrink-0 accent-primary"
                  />
                  {m('credit')}
                </label>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {m(unit.creditExclusion ? exclusion[unit.creditExclusion] : 'creditExcluded')}
                </p>
              )}
              {!(unit.canAwardCredit && credit) ? (
                <ReasonField id="approval-reason" value={approvalReason} onChange={avatar ? setAvatarReason : setReason} disabled={disabled} />
              ) : null}
            </div>
          ) : null}
          {action === 'reject' ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="decision-classification" className="text-sm font-medium">{m('classification')}</label>
                <Select value={classification} onValueChange={value => setClassification(value as Classification)} disabled={disabled}>
                  <SelectTrigger id="decision-classification" className="min-h-11 max-w-full rounded-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[var(--arkive-layer-nested-overlay)]">
                    {(['quality', 'ordinary', 'serious'] as const).map(value => (
                      <SelectItem key={value} value={value}>{m(value)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {m(classification === 'quality' ? 'qualityHint' : 'violationHint')}
                </p>
              </div>
              <ReasonField id="rejection-reason" value={reason} onChange={setReason} disabled={disabled} />
              {classification !== 'quality' ? (
                <ReasonField id="violation-evidence" value={evidence} onChange={setEvidence} evidence disabled={disabled} />
              ) : null}
            </div>
          ) : null}
          {validation ? <p role="alert" className="text-sm text-destructive">{m(validation)}</p> : null}
          <div className="flex flex-wrap items-center justify-end gap-3">
            {action ? (
              <>
                <Button type="button" variant="outline" className="min-h-11 rounded-full" disabled={disabled} onClick={() => { setAction(null); setValidation(null) }}>
                  {m('cancel')}
                </Button>
                <Button key="confirm-content" type="button" onClick={event => { if (event.detail <= 1) confirm() }} className="arkive-dialog-primary min-h-11 rounded-full" disabled={disabled || (action === 'approve' && !previewsReady)}>
                  {m(busy ? 'saving' : action === 'approve' ? 'confirmApprove' : 'confirmReject')}
                </Button>
              </>
            ) : (
              <>
                <Button type="button" variant="outline" className="min-h-11 rounded-full" disabled={disabled} onClick={() => setAction('reject')}>
                  <IconX className="size-4" aria-hidden="true" />
                  {m('reject')}
                </Button>
                <Button type="button" className="arkive-dialog-primary min-h-11 rounded-full" disabled={disabled || !previewsReady} onClick={openApproval}>
                  <IconCheck className="size-4" aria-hidden="true" />
                  {m('approve')}
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </article>
  )
}

function CaseReview({ item, gateway, disabled, busy, onSave, onZoom, now }: { item: ReviewCase } & DetailActions) {
  const m = useModerationCopy()
  const date = useReviewDate()
  const [outcome, setOutcome] = useState<'upheld' | 'dismissed' | 'overturned'>('upheld')
  const [reason, setReason] = useState('')
  const [validation, setValidation] = useState(false)
  const { onMediaReady, previewsReady } = useRequiredPreviewState(item.content)
  const privateFiles = item.content.candidate.media.some(media => media.privateFile)
  const requiresPreviews = !privateFiles && item.kind === 'appeals' && outcome === 'overturned'

  return (
    <article className="min-w-0 space-y-5" data-testid="case-review-detail">
      <dl className="space-y-3 rounded-[var(--arkive-radius-media)] border border-border bg-muted/30 p-3.5 text-sm">
        <div>
          <dt className="text-xs font-semibold text-muted-foreground">{m('caseReason')}</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words">{item.reason}</dd>
        </div>
        {item.evidence ? (
          <div>
            <dt className="text-xs font-semibold text-muted-foreground">{m('evidence')}</dt>
            <dd className="mt-1 whitespace-pre-wrap break-words">{item.evidence}</dd>
          </div>
        ) : null}
        {item.originalDecision ? (
          <div className="border-t border-border pt-2.5">
            <dt className="text-xs font-semibold text-muted-foreground">{m('originalDecision')}</dt>
            <dd className="mt-1 space-y-1.5">
              <p>
                <span className="font-medium">{localizeAuditAction(item.originalDecision.action, m)}</span>
                {' · '}
                {item.originalDecision.reason}
              </p>
              <time className="block text-xs text-muted-foreground" dateTime={item.originalDecision.at}>{date(item.originalDecision.at)}</time>
              <p className="text-xs text-muted-foreground">
                {m('appealDeadline')} · <time dateTime={item.originalDecision.appealDeadline}>{date(item.originalDecision.appealDeadline)}</time>
              </p>
            </dd>
          </div>
        ) : null}
      </dl>

      {item.resolution ? (
        <div className="space-y-2 border-t border-border pt-4 text-sm">
          <h3 className="font-semibold">{m('audit')}</h3>
          <p>{item.resolution.actor} · {m(item.kind === 'reports' && item.state === 'upheld' ? 'reportUpheld' : item.state)}</p>
          <time dateTime={item.resolution.at} className="block text-xs text-muted-foreground">{date(item.resolution.at)}</time>
          <p className="whitespace-pre-wrap break-words">{item.resolution.reason}</p>
        </div>
      ) : null}

      <ContentBody unit={item.content} onMediaReady={onMediaReady} onZoom={onZoom} now={now} />

      {item.canDecide && item.state === 'open' ? (
        <div className="space-y-4 border-t border-border pt-4">
          <p className="text-xs leading-relaxed text-muted-foreground">{m(item.kind === 'reports' ? 'reportHint' : 'appealHint')}</p>
          <Select value={outcome} onValueChange={value => setOutcome(value as typeof outcome)} disabled={disabled}>
            <SelectTrigger className="min-h-11 rounded-full" aria-label={m('status')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="z-[var(--arkive-layer-nested-overlay)]">
              <SelectItem value="upheld">{m(item.kind === 'reports' ? 'reportUpheld' : 'upheld')}</SelectItem>
              <SelectItem value={item.kind === 'reports' ? 'dismissed' : 'overturned'}>
                {m(item.kind === 'reports' ? 'dismissed' : 'overturned')}
              </SelectItem>
            </SelectContent>
          </Select>
          <ReasonField id="case-decision-reason" value={reason} onChange={setReason} disabled={disabled} />
          {validation ? <p role="alert" className="text-sm text-destructive">{m('reasonRequired')}</p> : null}
          <div className="flex justify-end">
            <Button type="button" className="arkive-dialog-primary min-h-11 rounded-full" disabled={disabled || (requiresPreviews && !previewsReady)} onClick={event => {
              if (event.detail > 1 || disabled || (requiresPreviews && !previewsReady)) return
              if (!reason.trim()) { setValidation(true); return }
              void onSave(() => gateway.decideCase({ id: item.id, expectedRevision: item.revision, outcome, reason: reason.trim(),
                ...(privateFiles && previewsReady && outcome === 'overturned' ? {reviewedContentRevision: item.content.revision} : {}),
              }))
            }}>
              {m(busy ? 'saving' : 'confirmDecision')}
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{m('readOnly')}</p>
      )}
    </article>
  )
}

function TrustReview({ record, gateway, disabled, busy, onSave }: { record: TrustRecord } & DetailActions) {
  const m = useModerationCopy()
  const date = useReviewDate()
  const [action, setAction] = useState(record.allowedActions[0])
  const [reason, setReason] = useState('')
  const [validation, setValidation] = useState(false)

  return (
    <article className="space-y-5" data-testid="trust-review-detail">
      <AuthorEligibility author={record.author} />
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div className="rounded-[var(--arkive-radius-standard)] border border-border bg-muted/30 px-3 py-2">
          <dt className="text-xs text-muted-foreground">{m('ordinaryCount')}</dt>
          <dd className="mt-0.5 font-medium tabular-nums">{record.ordinaryViolations}</dd>
        </div>
        <div className="rounded-[var(--arkive-radius-standard)] border border-border bg-muted/30 px-3 py-2">
          <dt className="text-xs text-muted-foreground">{m('seriousCount')}</dt>
          <dd className="mt-0.5 font-medium tabular-nums">{record.seriousViolations}</dd>
        </div>
        {record.holdReason ? (
          <div className="rounded-[var(--arkive-radius-standard)] border border-destructive/30 bg-background px-3 py-2 sm:col-span-2">
            <dt className="text-xs text-muted-foreground">{m('hold')}</dt>
            <dd className="mt-0.5 break-words">{record.holdReason}</dd>
          </div>
        ) : null}
        {record.recoveryAt ? (
          <div className="rounded-[var(--arkive-radius-standard)] border border-border bg-muted/30 px-3 py-2 sm:col-span-2">
            <dt className="text-xs text-muted-foreground">{m('recovery')}</dt>
            <dd className="mt-0.5 tabular-nums"><time dateTime={record.recoveryAt}>{date(record.recoveryAt)}</time></dd>
          </div>
        ) : null}
      </dl>
      <AuditTrail records={record.audit} />
      {gateway.scope.siteAdministrator && record.allowedActions.length ? (
        <div className="space-y-4 border-t border-border pt-4">
          <Select value={action} onValueChange={value => setAction(value as typeof action)} disabled={disabled}>
            <SelectTrigger className="min-h-11 rounded-full" aria-label={m('trust')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="z-[var(--arkive-layer-nested-overlay)]">
              {record.allowedActions.map(value => (
                <SelectItem value={value} key={value}>{m(value)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <ReasonField id="trust-decision-reason" value={reason} onChange={setReason} disabled={disabled} />
          {validation ? <p role="alert" className="text-sm text-destructive">{m('reasonRequired')}</p> : null}
          <div className="flex justify-end">
            <Button type="button" className="arkive-dialog-primary min-h-11 rounded-full" disabled={disabled} onClick={event => {
              if (event.detail > 1 || disabled || !record.allowedActions.includes(action)) return
              if (!reason.trim()) { setValidation(true); return }
              void onSave(() => gateway.decideTrust({ id: record.id, expectedRevision: record.revision, action, reason: reason.trim() }))
            }}>
              {m(busy ? 'saving' : 'confirmTrust')}
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{m('readOnly')}</p>
      )}
    </article>
  )
}

interface DetailActions {
  gateway: ModerationGateway
  disabled: boolean
  busy: boolean
  onSave: (operation: () => Promise<void>) => Promise<void>
  onZoom?: (items: LightboxItem[], index: number) => void
  now?: number
}

function PrivateAttachmentDetail({ entry, ...actions }: { entry: Exclude<QueueEntry, {kind: 'trust'}> } & DetailActions) {
  const m = useModerationCopy()
  const unit = entry.kind === 'case' ? entry.value.content : entry.value
  const [attempt, setAttempt] = useState(0)
  const [urls, setUrls] = useState<Record<string, string> | null>(null)
  const [failed, setFailed] = useState(false)
  const read = actions.gateway.readAttachment
  useEffect(() => {
    const controller = new AbortController()
    const loaded: Record<string, string> = {}
    setFailed(false)
    setUrls(null)
    const load = async () => {
      if (!read) throw new Error('Private attachment reader unavailable')
      for (const file of unit.candidate.media) {
        const blob = await read(unit, file.id, controller.signal)
        if (controller.signal.aborted) return
        loaded[file.id] = URL.createObjectURL(blob)
      }
      setUrls(loaded)
    }
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => { controller.abort(); Object.values(loaded).forEach(url => URL.revokeObjectURL(url)) }
  }, [unit, read, attempt])
  if (!urls && !failed) return <p role="status">{m('imageLoading')}</p>
  const candidate = { ...unit.candidate, media: unit.candidate.media.map(file => ({ ...file, url: urls?.[file.id] ?? '' })) }
  const loadedUnit = { ...unit, candidate }
  return <>
    {failed && <Button variant="outline" onClick={() => setAttempt(n => n + 1)}>{m('imageFailed')} · {m('imageRetry')}</Button>}
    {entry.kind === 'case' ? <CaseReview item={{...entry.value, content: loadedUnit}} {...actions} />
      : <ContentReview unit={loadedUnit} {...actions} />}
  </>
}

export function ReviewDetail({ entry, ...actions }: { entry: QueueEntry } & DetailActions) {
  const unit = entry.kind === 'case' ? entry.value.content : entry.kind === 'content' ? entry.value : undefined
  const [lightbox, setLightbox] = useState<{ items: LightboxItem[]; index: number } | null>(null)
  const handleZoom = useCallback((items: LightboxItem[], index: number) => {
    setLightbox({ items, index })
  }, [])

  return (
    <>
      {entry.kind !== 'trust' && unit?.candidate.media.some(file => file.privateFile) ? (
        <PrivateAttachmentDetail key={`${entry.kind}:${entry.value.id}:${unit.id}:${unit.revision}`} entry={entry} {...actions} onZoom={handleZoom} />
      ) : entry.kind === 'content' && entry.value.type === 'profile' && entry.value.state === 'pending' &&
        entry.value.candidate.fields?.some(f => f.label === 'privateAvatar' && f.value === 'true') ? (
        <PrivateAvatarReview key={`${entry.value.id}:${entry.value.revision}`} unit={entry.value} {...actions} onZoom={handleZoom} />
      ) : entry.kind === 'content' ? (
        <ContentReview unit={entry.value} {...actions} onZoom={handleZoom} />
      ) : entry.kind === 'case' ? (
        <CaseReview item={entry.value} {...actions} onZoom={handleZoom} />
      ) : (
        <TrustReview record={entry.value} {...actions} onZoom={handleZoom} />
      )}
      <ImageLightbox
        items={lightbox?.items ?? []}
        initialIndex={lightbox?.index ?? 0}
        open={lightbox !== null}
        onOpenChange={open => { if (!open) setLightbox(null) }}
      />
    </>
  )
}
