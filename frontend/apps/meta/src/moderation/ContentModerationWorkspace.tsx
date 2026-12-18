import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@gamemap/api-core'
import { ArkiveEncyclopediaWorkspace } from '@gamemap/map-shell'
import {
  Button,
  CatalogFacetOption,
  CatalogFacetTrack,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  PageSkeleton,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@gamemap/ui'
import {
  IconBook2,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconFlag,
  IconHistory,
  IconListCheck,
  IconMapPin,
  IconMessage2,
  IconPhoto,
  IconPhotoOff,
  IconRefresh,
  IconTools,
  IconUserCircle,
  IconUserShield,
  IconX,
} from '@tabler/icons-react'
import {
  CONTENT_POLICY,
  type ContentState,
  type ContentType,
  type ModerationGateway,
  type QueueEntry,
  type QueueQuery,
  type ReviewSection,
} from './model'
import {
  getUrgencyInfo,
  localizeSourceContext,
  localizeUnitTitle,
  resolveRowSummary,
  resolveRowThumbnail,
} from './presentation'
import { ReviewDetail } from './ReviewDetail'
import { TierBadge, UrgencyBadge, useModerationCopy } from './shared'

const PAGE_SIZE = 20
const typeIcons = { map: IconMapPin, forum: IconMessage2, profile: IconUserCircle, build: IconTools }
const sectionIcons = { pending: IconListCheck, history: IconHistory, reports: IconFlag, appeals: IconMessage2, trust: IconUserShield, rules: IconBook2, legacy: IconPhoto }
const contentTypes: (ContentType | 'all')[] = ['all', 'map', 'forum', 'profile', 'build']

const DESKTOP_SPLIT_QUERY = '(min-width: 1280px)'
function subscribeDesktopSplit(changed: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const media = window.matchMedia(DESKTOP_SPLIT_QUERY)
  media.addEventListener('change', changed)
  return () => media.removeEventListener('change', changed)
}
function useDesktopSplit() {
  return useSyncExternalStore(
    subscribeDesktopSplit,
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(DESKTOP_SPLIT_QUERY).matches,
    () => false,
  )
}

function entryKey(item: QueueEntry): string {
  return `${item.kind}:${item.value.id}`
}

export function PublicationRules() {
  const m = useModerationCopy()
  const rules = [
    ['promotionTitle', 'promotion', { hours: CONTENT_POLICY.accountAgeHours, count: CONTENT_POLICY.approvals, days: CONTENT_POLICY.cleanDays }],
    ['unitTitle', 'unitRule', {}],
    ['restrictionTitle', 'restriction', { count: CONTENT_POLICY.ordinaryViolations, days: CONTENT_POLICY.cleanDays }],
    ['appealTitle', 'appealRule', { days: CONTENT_POLICY.appealDays }],
    ['timingTitle', 'timingRule', { target: CONTENT_POLICY.reviewTargetHours, overdue: CONTENT_POLICY.overdueHours }],
    ['authorityTitle', 'authorityRule', {}],
  ] as const
  return (
    <section data-testid="publication-rules" className="max-w-prose">
      <h2 className="text-base font-semibold">{m('rulesTitle')}</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{m('rulesScope')}</p>
      <dl className="mt-6 divide-y divide-border">
        {rules.map(([title, text, values]) => (
          <div key={title} className="py-4 first:pt-0">
            <dt className="text-sm font-semibold">{m(title)}</dt>
            <dd className="mt-2 text-sm leading-relaxed text-muted-foreground">{m(text, values)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** Real UI shared by the protected route and its development-only fixture. */
export function ContentModerationWorkspace({
  gateway,
  siteAdministrator,
  legacy,
  initialSection = 'pending',
}: {
  gateway: ModerationGateway | null
  siteAdministrator: boolean
  legacy?: ReactNode
  initialSection?: ReviewSection
}) {
  const m = useModerationCopy()
  const isDesktopSplit = useDesktopSplit()
  const [collapsed, setCollapsed] = useState(false)
  const [section, setSection] = useState<ReviewSection>(initialSection)
  const [type, setType] = useState<ContentType | 'all'>('all')
  const [game, setGame] = useState('all')
  const [state, setState] = useState<ContentState | 'all'>('all')
  const [caseState, setCaseState] = useState<'open' | 'closed'>('open')
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [entries, setEntries] = useState<QueueEntry[]>([])
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(false)
  const [failure, setFailure] = useState<'loadFailed' | 'saveFailed' | 'conflict' | null>(null)
  const [denied, setDenied] = useState(false)
  const [selected, setSelected] = useState<QueueEntry | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(false)
  const [now, setNow] = useState(Date.now)
  const focusOrigin = useRef<HTMLButtonElement | null>(null)
  const queueRef = useRef<HTMLElement | null>(null)
  const writeLock = useRef(false)
  const uncertain = useRef(new Map<string, 'saveFailed' | 'conflict'>())
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(timer)
  }, [])

  const readyGateway = gateway?.policyVersion === CONTENT_POLICY.version ? gateway : null
  const canManageTrust = siteAdministrator && Boolean(readyGateway?.scope.siteAdministrator)
  const queueSection = section !== 'rules' && section !== 'legacy'
  const query = useMemo<QueueQuery | null>(() => !queueSection ? null : ({
    section,
    type: section === 'trust' ? 'all' : type,
    game: section === 'trust' ? 'all' : game,
    state: section === 'pending' ? 'pending' : section === 'history' ? state : 'all',
    caseState,
    page,
    pageSize: PAGE_SIZE,
    order: 'oldest',
  }), [section, queueSection, type, game, state, caseState, page])

  useEffect(() => {
    if (!readyGateway || !query || denied || (query.section === 'trust' && !canManageTrust)) return
    let active = true
    setLoading(true)
    setFailure(null)
    void readyGateway.list(query).then(data => {
      if (!active) return
      const lastPage = Math.max(1, Math.ceil(data.count / PAGE_SIZE))
      if (page > lastPage) { setPage(lastPage); return }
      setEntries(data.entries)
      uncertain.current.clear()
      setCount(data.count)
    }).catch((error: unknown) => {
      if (!active) return
      setEntries([])
      setCount(0)
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        setDenied(true)
        setSelected(null)
      } else setFailure('loadFailed')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [readyGateway, query, refresh, denied, canManageTrust, page])

  const changeFilter = (same: boolean, change: () => void) => {
    if (same || writeLock.current) return
    change()
    setPage(1)
    setEntries([])
    setCount(0)
    setSelected(null)
    setNotice(false)
    setFailure(null)
  }
  const navigate = (next: ReviewSection) => changeFilter(next === section, () => setSection(next))
  const changePage = (next: number) => {
    if (page !== next && !writeLock.current) {
      setEntries([])
      setSelected(null)
      setNotice(false)
      setPage(next)
    }
  }
  const save = async (operation: () => Promise<void>) => {
    if (section === 'history' || !selected || writeLock.current || denied || !readyGateway || uncertain.current.has(entryKey(selected))) return
    writeLock.current = true
    setBusy(true)
    setFailure(null)
    setNotice(false)
    try {
      await operation()
      if (!mounted.current) return
      setSelected(null)
      setEntries([])
      setNotice(true)
      setRefresh(value => value + 1)
    } catch (error) {
      if (!mounted.current) return
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        setDenied(true)
        setEntries([])
        setCount(0)
        setSelected(null)
      } else {
        const message = error instanceof ApiError && error.status === 409 ? 'conflict' : 'saveFailed'
        uncertain.current.set(entryKey(selected), message)
        setFailure(message)
      }
    } finally {
      writeLock.current = false
      if (mounted.current) setBusy(false)
    }
  }

  const entry = (key: ReviewSection) => {
    const Icon = sectionIcons[key]
    return { key, label: m(key), icon: <Icon className="size-5" stroke={1.8} aria-hidden="true" /> }
  }
  const groups = [
    { key: 'work', label: m('work'), entries: ['pending', 'history', 'reports', 'appeals'].map(key => entry(key as ReviewSection)) },
    { key: 'management', label: m('management'), entries: [...(siteAdministrator ? [entry('trust')] : []), entry('rules'), ...(legacy ? [entry('legacy')] : [])] },
  ]

  const { t } = useTranslation()
  const gameName = (key: string) => t(`site.${key}.name`, { defaultValue: key })
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE))
  const reload = () => {
    setSelected(null)
    setEntries([])
    setFailure(null)
    setRefresh(value => value + 1)
  }

  const overdueCount = useMemo(() => {
    if (section !== 'pending') return 0
    return entries.filter(item => {
      if (item.kind !== 'content') return false
      return getUrgencyInfo(item.value.submittedAt, now).level === 'overdue'
    }).length
  }, [entries, section, now])

  const selectedIndex = selected ? entries.findIndex(item => entryKey(item) === entryKey(selected)) : -1
  const selectedTitle = selected
    ? selected.kind === 'content'
      ? localizeUnitTitle(selected.value, m)
      : selected.kind === 'case'
        ? localizeUnitTitle(selected.value.content, m)
        : selected.value.author.name
    : ''

  const selectEntry = (item: QueueEntry, origin?: HTMLButtonElement) => {
    if (origin) focusOrigin.current = origin
    setFailure(uncertain.current.get(entryKey(item)) ?? null)
    setSelected(item)
  }

  return (
    <main className="moderation-workspace arkive-content-column arkive-content-page mx-auto w-full max-w-[var(--arkive-content-wide-data)] flex-1 px-[var(--arkive-page-gutter)] pb-12" data-testid="content-moderation-page">
      <h1 className="sr-only">{m('title')}</h1>
      <div className="mb-4 lg:hidden">
        <Select value={section} onValueChange={value => navigate(value as ReviewSection)} disabled={busy}>
          <SelectTrigger className="min-h-11 w-full rounded-full" aria-label={m('section')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {groups.flatMap(group => group.entries).map(item => (
              <SelectItem key={item.key} value={item.key}>{item.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <ArkiveEncyclopediaWorkspace
        groups={groups}
        active={section}
        label={m('title')}
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
        collapseLabel={m('collapse')}
        expandLabel={m('expand')}
        renderLink={(item, className, children) => (
          <button
            type="button"
            className={cn(className, 'w-full text-left')}
            aria-current={section === item.key ? 'page' : undefined}
            disabled={busy}
            onClick={() => navigate(item.key as ReviewSection)}
          >
            {children}
          </button>
        )}
      >
        {denied ? (
          <p role="alert" className="py-12 text-sm">{m('forbidden')}</p>
        ) : section === 'rules' ? (
          <PublicationRules />
        ) : section === 'legacy' ? (
          legacy
        ) : (
          <section
            ref={queueRef}
            tabIndex={-1}
            aria-label={m(section)}
            aria-busy={loading || busy}
            className="min-w-0 focus-visible:outline-2 focus-visible:outline-ring"
            data-testid="content-review-queue"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3" data-testid="content-review-toolbar">
              {section !== 'trust' ? (
                <div role="group" aria-label={m('all')} className="max-w-full">
                  <CatalogFacetTrack>
                    {contentTypes
                      .filter(key => siteAdministrator || key !== 'profile')
                      .map(key => (
                        <CatalogFacetOption
                          key={key}
                          inline
                          active={type === key}
                          label={m(key)}
                          onClick={() => changeFilter(type === key, () => setType(key))}
                        />
                      ))}
                  </CatalogFacetTrack>
                </div>
              ) : (
                <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{m('trustHint')}</p>
              )}

              <div className="flex min-h-[var(--arkive-catalog-control-height)] max-w-full flex-wrap items-center gap-2">
                {section !== 'trust' ? (
                  <Select value={game} onValueChange={value => changeFilter(game === value, () => setGame(value))} disabled={busy || !readyGateway}>
                    <SelectTrigger className="min-h-11 max-w-full rounded-full" aria-label={m('game')}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{m('allGames')}</SelectItem>
                      {readyGateway?.scope.games.map(key => (
                        <SelectItem key={key} value={key}>{gameName(key)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}

                {section === 'history' ? (
                  <Select value={state} onValueChange={value => changeFilter(state === value, () => setState(value as ContentState | 'all'))} disabled={busy || !readyGateway}>
                    <SelectTrigger className="min-h-11 rounded-full" aria-label={m('status')}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(['all', 'published', 'rejected', 'hidden'] as const).map(value => (
                        <SelectItem value={value} key={value}>{m(value === 'all' ? 'allStates' : value)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}

                {section === 'reports' || section === 'appeals' ? (
                  <Select value={caseState} onValueChange={value => changeFilter(caseState === value, () => setCaseState(value as 'open' | 'closed'))} disabled={busy || !readyGateway}>
                    <SelectTrigger className="min-h-11 rounded-full" aria-label={m('status')}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="open">{m('open')}</SelectItem>
                      <SelectItem value="closed">{m('closed')}</SelectItem>
                    </SelectContent>
                  </Select>
                ) : null}

                <Button variant="ghost" className="min-h-11 rounded-full" disabled={loading || busy || !readyGateway} onClick={reload}>
                  <IconRefresh className={cn('size-4', loading && 'motion-safe:animate-spin')} stroke={1.8} aria-hidden="true" />
                  {m('refresh')}
                </Button>
              </div>
            </div>

            {notice ? (
              <p role="status" className="mb-3 inline-flex items-center gap-2 rounded-full border border-[color:var(--arkive-nav-active)]/30 bg-[color:var(--arkive-filter-active)] px-3 py-1.5 text-xs font-medium text-[color:var(--arkive-nav-active)]">
                <IconCheck className="size-3.5" aria-hidden="true" />
                {m('saved')}
              </p>
            ) : null}

            {!readyGateway ? (
              <div className="max-w-prose py-12" data-testid="moderation-integration-pending">
                <IconListCheck className="mb-4 size-8 text-muted-foreground" stroke={1.5} aria-hidden="true" />
                <p className="text-sm font-medium">{m('integrationTitle')}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{m('integrationBody')}</p>
                {legacy ? (
                  <Button variant="outline" className="mt-4 min-h-11 rounded-full" onClick={() => navigate('legacy')}>
                    {m('legacy')}
                  </Button>
                ) : null}
              </div>
            ) : section === 'trust' && !canManageTrust ? (
              <p role="alert" className="py-12 text-sm">{m('forbidden')}</p>
            ) : (
              <>
                {failure && !selected ? (
                  <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 text-sm">
                    <p className="text-destructive">{m(failure)}</p>
                    <Button variant="outline" className="min-h-11 rounded-full" onClick={reload}>{m('retry')}</Button>
                  </div>
                ) : null}

                {loading && !entries.length ? <div className="min-h-80"><PageSkeleton label={m('loading')} /></div> : null}

                {!loading && !failure && !entries.length ? (
                  <div className="py-12 text-center" data-testid="content-review-empty">
                    <p className="text-sm">{m('empty')}</p>
                    <p className="mx-auto mt-2 max-w-prose text-xs leading-relaxed text-muted-foreground">{m('emptyScope')}</p>
                  </div>
                ) : null}

                {entries.length ? (
                  <div className={cn(isDesktopSplit && 'grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(26rem,32rem)]')}>
                    <div className="min-w-0">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 text-xs text-muted-foreground">
                        <span className="tabular-nums font-medium">{m('queueCount', { count })}</span>
                        {overdueCount > 0 ? (
                          <span className="rounded-full bg-destructive px-2 py-0.5 font-medium text-destructive-foreground tabular-nums">
                            {m('overdueCount', { count: overdueCount })}
                          </span>
                        ) : null}
                      </div>

                      <ul className="divide-y divide-border" aria-label={m(section)}>
                        {entries.map(item => {
                          const value = item.value
                          const unit = item.kind === 'content' ? item.value : item.kind === 'case' ? item.value.content : null
                          const author = item.kind === 'trust' ? item.value.author : unit!.author
                          const title = unit ? localizeUnitTitle(unit, m) : author.name
                          const summary = item.kind === 'case'
                            ? item.value.reason
                            : item.kind === 'content'
                              ? resolveRowSummary(item.value, m)
                              : item.value.holdReason || localizeSourceContext('users', m)
                          const thumb = unit ? resolveRowThumbnail(unit) : null
                          const Icon = unit ? typeIcons[unit.type] : IconUserShield
                          const date = item.kind === 'case' ? item.value.createdAt : unit?.submittedAt
                          const urgency = section === 'pending' || (section === 'reports' || section === 'appeals') && caseState === 'open'
                            ? getUrgencyInfo(date, now)
                            : null
                          const statusLabel = item.kind === 'case'
                            ? m(item.value.kind === 'reports' && item.value.state === 'upheld' ? 'reportUpheld' : item.value.state)
                            : unit
                              ? m(unit.state)
                              : m(author.tier)
                          const isSelected = Boolean(isDesktopSplit && selected && entryKey(selected) === entryKey(item))

                          return (
                            <li key={value.id} data-testid="content-review-row">
                              <button
                                type="button"
                                aria-haspopup={isDesktopSplit ? undefined : 'dialog'}
                                aria-pressed={isDesktopSplit ? isSelected : undefined}
                                aria-label={m('choose', { title })}
                                disabled={busy || loading}
                                onClick={event => selectEntry(item, event.currentTarget)}
                                className={cn(
                                  'grid w-full grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 px-2.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50',
                                  isSelected
                                    ? 'border-l-2 border-l-[color:var(--arkive-nav-active)] bg-[color:var(--arkive-filter-active)]'
                                    : 'hover:bg-muted/60',
                                )}
                              >
                                {thumb?.kind === 'image' ? (
                                  <span className="relative block size-12 shrink-0">
                                    <img
                                      src={thumb.url}
                                      alt=""
                                      className={cn(
                                        'size-12 bg-muted object-cover',
                                        thumb.isAvatar ? 'rounded-full ring-1 ring-border' : 'rounded-[var(--arkive-radius-standard)]',
                                      )}
                                      loading="lazy"
                                    />
                                    {thumb.count > 1 ? (
                                      <span className="absolute -right-1 -bottom-1 rounded-full bg-[color:var(--arkive-map-overlay)] px-1.5 text-xs font-medium tabular-nums text-[color:var(--arkive-map-overlay-foreground)]">
                                        {thumb.count}
                                      </span>
                                    ) : null}
                                  </span>
                                ) : thumb?.kind === 'missingUrl' ? (
                                  <span className="grid size-12 shrink-0 place-items-center rounded-full border border-destructive/40 bg-background text-destructive">
                                    <IconPhotoOff className="size-5" stroke={1.6} aria-hidden="true" />
                                  </span>
                                ) : thumb?.kind === 'reset' ? (
                                  <span className="grid size-12 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                                    <IconUserCircle className="size-6" stroke={1.5} aria-hidden="true" />
                                  </span>
                                ) : (
                                  <span className="grid size-12 shrink-0 place-items-center rounded-[var(--arkive-radius-standard)] bg-muted">
                                    <Icon className="size-5 text-muted-foreground" stroke={1.6} aria-hidden="true" />
                                  </span>
                                )}

                                <span className="min-w-0 space-y-1">
                                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <span className="min-w-0 truncate text-sm font-semibold text-foreground">{title}</span>
                                    {urgency ? (
                                      <UrgencyBadge urgency={urgency} />
                                    ) : (
                                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{statusLabel}</span>
                                    )}
                                  </span>
                                  <span className="line-clamp-1 break-all text-xs text-muted-foreground">{summary}</span>
                                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                    <span className="font-medium text-foreground">{author.name}</span>
                                    <TierBadge author={author} />
                                    <span className="text-muted-foreground">
                                      {unit ? m(unit.type) : m('trust')}
                                      {unit?.games.length ? ` · ${unit.games.map(gameName).join(' / ')}` : ''}
                                    </span>
                                  </span>
                                </span>

                                <IconChevronRight
                                  className={cn(
                                    'size-4 shrink-0',
                                    isSelected ? 'text-[color:var(--arkive-nav-active)]' : 'text-muted-foreground',
                                  )}
                                  stroke={1.8}
                                  aria-hidden="true"
                                />
                              </button>
                            </li>
                          )
                        })}
                      </ul>

                      {count > PAGE_SIZE ? (
                        <nav className="mt-6 flex flex-wrap items-center justify-center gap-3" aria-label={m('pages')}>
                          <Button variant="outline" className="size-11 rounded-full" disabled={loading || busy || page <= 1} onClick={() => changePage(page - 1)} aria-label={m('previous')}>
                            <IconChevronLeft className="size-4" aria-hidden="true" />
                          </Button>
                          <span className="text-sm tabular-nums">{m('pagination', { page, pages })}</span>
                          <Button variant="outline" className="size-11 rounded-full" disabled={loading || busy || page >= pages} onClick={() => changePage(page + 1)} aria-label={m('next')}>
                            <IconChevronRight className="size-4" aria-hidden="true" />
                          </Button>
                        </nav>
                      ) : null}
                    </div>

                    {isDesktopSplit ? (
                      <aside
                        aria-label={m('view')}
                        data-testid="content-review-inspector"
                        className="sticky top-[calc(3.5rem+var(--arkive-content-page-top-space))] max-h-[calc(100dvh-6.5rem)] overflow-y-auto rounded-[var(--arkive-radius-card)] border border-border bg-card p-5"
                      >
                        {selected && !denied ? (
                          <div className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                              <h2 className="min-w-0 flex-1 truncate text-base font-bold">{selectedTitle}</h2>
                              <div className="flex items-center gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="size-9 rounded-full"
                                  aria-label={m('prevItem')}
                                  disabled={busy || selectedIndex <= 0}
                                  onClick={() => { if (selectedIndex > 0) selectEntry(entries[selectedIndex - 1]) }}
                                >
                                  <IconChevronLeft className="size-4" aria-hidden="true" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="size-9 rounded-full"
                                  aria-label={m('nextItem')}
                                  disabled={busy || selectedIndex < 0 || selectedIndex >= entries.length - 1}
                                  onClick={() => { if (selectedIndex >= 0 && selectedIndex < entries.length - 1) selectEntry(entries[selectedIndex + 1]) }}
                                >
                                  <IconChevronRight className="size-4" aria-hidden="true" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="size-9 rounded-full"
                                  aria-label={m('close')}
                                  disabled={busy}
                                  onClick={() => { setSelected(null); setFailure(null) }}
                                >
                                  <IconX className="size-4" aria-hidden="true" />
                                </Button>
                              </div>
                            </div>

                            {failure ? (
                              <div role="alert" className="space-y-2 text-sm text-destructive">
                                <p>{m(failure)}</p>
                                {(failure === 'conflict' || failure === 'saveFailed') ? (
                                  <Button variant="outline" className="min-h-11 rounded-full" onClick={reload}>{m('reload')}</Button>
                                ) : null}
                              </div>
                            ) : null}

                            <ReviewDetail
                              key={`${selected.kind}:${selected.value.id}:${selected.value.revision}`}
                              entry={selected}
                              gateway={readyGateway}
                              disabled={busy || (failure === 'conflict' || failure === 'saveFailed')}
                              busy={busy}
                              onSave={save}
                              now={now}
                            />
                          </div>
                        ) : (
                          <div className="flex min-h-64 flex-col items-center justify-center space-y-3 py-8 text-center">
                            <IconListCheck className="size-8 text-muted-foreground" stroke={1.5} aria-hidden="true" />
                            <div className="space-y-1">
                              <p className="text-sm font-semibold">{m('inspectorEmptyTitle')}</p>
                              <p className="mx-auto max-w-xs text-xs leading-relaxed text-muted-foreground">{m('inspectorEmptyHint')}</p>
                            </div>
                            {entries.length > 0 ? (
                              <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={() => selectEntry(entries[0])}>
                                {m('openFirstPending')}
                              </Button>
                            ) : null}
                          </div>
                        )}
                      </aside>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}
          </section>
        )}
      </ArkiveEncyclopediaWorkspace>

      <Dialog
        open={!isDesktopSplit && selected != null && !denied}
        onOpenChange={open => { if (!open && !writeLock.current) { setSelected(null); setFailure(null) } }}
      >
        {!isDesktopSplit && selected && readyGateway ? (
          <DialogContent
            size="lg"
            className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
            closeButtonProps={{ 'aria-label': m('close'), disabled: busy }}
            onEscapeKeyDown={event => { if (writeLock.current) event.preventDefault() }}
            onInteractOutside={event => { if (writeLock.current) event.preventDefault() }}
            onCloseAutoFocus={event => {
              event.preventDefault()
              const origin = focusOrigin.current
              ;(origin?.isConnected && !origin.disabled ? origin : queueRef.current)?.focus({ preventScroll: true })
            }}
          >
            <DialogHeader>
              <DialogTitle>{m('view')}</DialogTitle>
              <DialogDescription className="sr-only">{m('wholeUnit')}</DialogDescription>
            </DialogHeader>
            {failure ? (
              <div role="alert" className="space-y-2 text-sm text-destructive">
                <p>{m(failure)}</p>
                {(failure === 'conflict' || failure === 'saveFailed') ? (
                  <Button variant="outline" className="min-h-11 rounded-full" onClick={reload}>{m('reload')}</Button>
                ) : null}
              </div>
            ) : null}
            <ReviewDetail
              key={`${selected.kind}:${selected.value.id}:${selected.value.revision}`}
              entry={selected}
              gateway={readyGateway}
              disabled={busy || (failure === 'conflict' || failure === 'saveFailed')}
              busy={busy}
              onSave={save}
              now={now}
            />
          </DialogContent>
        ) : null}
      </Dialog>
    </main>
  )
}
