import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, CheckCircle2, ChevronDown, Clock, Copy, ExternalLink, Gift, Globe, Plus, Smartphone, Sparkles } from 'lucide-react'
import { useMemory } from '@gamemap/state-memory'
import { CatalogFacetOption, CatalogFacetTrack, CatalogSearchInput } from '@gamemap/ui'
import { CatalogPagination } from './CatalogPagination'
import { collectionMemory, type useCatalogCollection } from './collections'
import { FishOwnedButton } from './FishCollectionView'
import type { Language } from './data'
import { useCatalogPagination } from './pagination'
import { RedeemCodeSubmitDialog } from './RedeemCodeSubmitDialog'
import {
  copyCodeToClipboard,
  filterRedeemCodes,
  formatRedeemCountdown,
  formatRedeemReward,
  officialWebRedeemUrl,
  redeemCodeKey,
  redeemCodes,
  redeemDeadline,
  type RedeemCodeEntry,
  type RedeemServer,
} from './redeemCodes'

function FacetLabel({ label, count }: { label: string; count: number }) {
  return (
    <span className="handbook-facet-label" data-zero={count === 0 ? 'true' : undefined}>
      <span className="handbook-facet-text">{label}</span>
      <span className="handbook-facet-count" data-facet-count={count}>{count}</span>
    </span>
  )
}

function useLocalOwnedCodes(enabled: boolean) {
  const [raw, set] = useMemory(collectionMemory.codes)
  return useMemo(() => {
    const owned = new Set(raw)
    return {
      isOwned: (id: string) => (enabled ? owned.has(id) : false),
      toggleOwned: (id: string) => {
        if (!enabled) return
        set(prev => {
          const next = new Set(prev)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return [...next]
        })
      },
    }
  }, [enabled, raw, set])
}

export function RedeemCodesPage({
  language,
  entries = redeemCodes,
  now,
  collection,
}: {
  language: Language
  entries?: readonly RedeemCodeEntry[]
  now?: number
  collection?: Pick<ReturnType<typeof useCatalogCollection>, 'isOwned' | 'toggleOwned'> & {
    isAuthPrerender?: boolean
    isAuthLoading?: boolean
    isAuthUnknown?: boolean
  }
}) {
  const { t } = useTranslation()
  const localOwned = useLocalOwnedCodes(!collection)
  const ownedStore = collection ?? localOwned
  const isCollectionPrerender = Boolean(collection?.isAuthPrerender)
  const isCollectionLoading = Boolean(collection?.isAuthLoading)
  const isCollectionAuthUnknown = Boolean(collection?.isAuthUnknown)
  const [server, setServer] = useState<RedeemServer | ''>('')
  const [query, setQuery] = useState('')
  const [copiedCode, setCopiedCode] = useState<string | null>(null)
  const [cnGuideOpen, setCnGuideOpen] = useState(false)
  const [submitOpen, setSubmitOpen] = useState(false)
  const [liveNow, setLiveNow] = useState(() => now ?? Date.now())
  const copyTimerRef = useRef<number | null>(null)
  const cnGuideId = useId()

  useEffect(() => () => {
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
  }, [])

  useEffect(() => {
    if (now !== undefined) return
    const current = Date.now()
    let delay = 60_000
    for (const entry of entries) {
      const deadline = redeemDeadline(entry)
      if (deadline !== undefined && deadline > liveNow) delay = Math.min(delay, deadline - current)
    }
    const timer = window.setTimeout(() => setLiveNow(Date.now()), Math.max(0, delay))
    return () => window.clearTimeout(timer)
  }, [entries, liveNow, now])

  const nowMs = now ?? liveNow

  const filtered = useMemo(
    () => filterRedeemCodes(entries, { server, query, language, nowMs }),
    [entries, server, query, language, nowMs],
  )
  const paging = useCatalogPagination(filtered, {
    pageSize: 24,
    desktopPageSize: 60,
    resetKey: `${server}:${query.trim()}`,
  })

  const counts = useMemo(() => {
    const all = filterRedeemCodes(entries, { query, language, nowMs }).length
    const cn = filterRedeemCodes(entries, { server: 'cn', query, language, nowMs }).length
    const global = filterRedeemCodes(entries, { server: 'global', query, language, nowMs }).length
    return { all, cn, global }
  }, [entries, query, language, nowMs])

  const handleCopy = async (entry: RedeemCodeEntry) => {
    const code = entry.code
    const key = redeemCodeKey(entry)
    const ok = await copyCodeToClipboard(code)
    if (!ok) return
    setCopiedCode(key)
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedCode(current => (current === key ? null : current))
    }, 2000)
  }

  const sep = t('separator')
  const cnSteps = t('redeemCodes.cnSteps', { returnObjects: true }) as string[]
  const webRedeemHome = officialWebRedeemUrl(language)
  const hasActiveFilter = Boolean(server || query.trim())
  const defaultSubmitServer: RedeemServer = server || 'cn'

  const submitCardSlot = (
    <li key="submit-new-code" className="min-w-0">
      <button
        type="button"
        disabled={isCollectionPrerender}
        className="code-submit-card"
        data-testid="code-submit-card"
        aria-label={t('redeemCodes.submitCard.aria')}
        onClick={() => setSubmitOpen(true)}
      >
        <span className="code-card-row code-submit-card-row">
          <span className="code-submit-icon" aria-hidden>
            <Plus className="size-3.5 shrink-0" strokeWidth={2.4} />
          </span>
          <span className="code-submit-title">
            {t('redeemCodes.submitCard.title')}
          </span>
          <span className="code-copy-btn code-submit-pill" aria-hidden>
            <Plus className="size-3 shrink-0" />
            <span>{t('redeemCodes.submitCard.action')}</span>
          </span>
        </span>

        <span className="code-card-body code-submit-card-body">
          <span className="code-card-field">
            <span className="code-field-tag code-submit-tag-scope">
              <Sparkles className="size-3 shrink-0" aria-hidden />
              <span>{t('redeemCodes.submitCard.scopeLabel')}</span>
            </span>
            <span className="code-reward-text code-submit-desc">
              {t('redeemCodes.submitCard.scopeValue')}
            </span>
          </span>

          <span className="code-card-field">
            <span className="code-field-tag code-submit-tag-review">
              <CheckCircle2 className="size-3 shrink-0" aria-hidden />
              <span>{t('redeemCodes.submitCard.reviewLabel')}</span>
            </span>
            <span className="code-validity-value code-submit-note">
              {t('redeemCodes.submitCard.reviewValue')}
            </span>
          </span>
        </span>
      </button>
    </li>
  )

  return (
    <div className="codes-page" data-testid="redeem-codes-page">
      <h1 className="mb-4 text-2xl font-bold lg:sr-only">{t('sections.codes')}</h1>

      <div
        className="handbook-tools codes-toolbar-row mb-4"
        data-section="codes"
        data-testid="codes-filter-toolbar"
        role="group"
        aria-label={t('redeemCodes.serverFilterLabel')}
      >
        <CatalogFacetTrack className="handbook-track">
          <CatalogFacetOption
            inline
            active={server === ''}
            testId="codes-filter-all"
            label={<FacetLabel label={t('all')} count={counts.all} />}
            onClick={() => setServer('')}
          />
          <CatalogFacetOption
            inline
            active={server === 'cn'}
            testId="codes-filter-cn"
            label={<FacetLabel label={t('redeemCodes.servers.cn')} count={counts.cn} />}
            onClick={() => setServer(current => (current === 'cn' ? '' : 'cn'))}
          />
          <CatalogFacetOption
            inline
            active={server === 'global'}
            testId="codes-filter-global"
            label={<FacetLabel label={t('redeemCodes.servers.global')} count={counts.global} />}
            onClick={() => setServer(current => (current === 'global' ? '' : 'global'))}
          />
        </CatalogFacetTrack>

        <CatalogSearchInput
          aria-label={t('search.codes')}
          placeholder={t('search.codes')}
          submitLabel={t('submit')}
          clearLabel={t('clearSearch')}
          onClear={() => setQuery('')}
          value={query}
          onChange={event => setQuery(event.target.value)}
        />
      </div>

      <section className="codes-entry-bar mb-4" aria-label={t('redeemCodes.entrySectionLabel')} data-testid="codes-official-entry">
        <div className="codes-entry-main">
          <span className="codes-entry-label">{t('redeemCodes.entryBarTitle')}</span>
          <div className="codes-entry-buttons">
            <button
              type="button"
              className="codes-entry-btn codes-entry-btn-cn"
              data-testid="codes-cn-guide-toggle"
              aria-expanded={cnGuideOpen}
              aria-controls={cnGuideId}
              onClick={() => setCnGuideOpen(open => !open)}
            >
              <Smartphone className="size-3.5 shrink-0" aria-hidden />
              <span>{t('redeemCodes.cnButton')}</span>
              <ChevronDown
                className="codes-entry-chevron size-3.5 shrink-0"
                data-open={cnGuideOpen ? 'true' : undefined}
                aria-hidden
              />
            </button>

            <a
              href={webRedeemHome}
              target="_blank"
              rel="noopener noreferrer"
              className="codes-entry-btn codes-entry-btn-global"
              data-testid="codes-official-portal-link"
            >
              <Globe className="size-3.5 shrink-0" aria-hidden />
              <span>{t('redeemCodes.globalButton')}</span>
              <ExternalLink className="size-3.5 shrink-0" aria-hidden />
            </a>
          </div>
        </div>

        {cnGuideOpen && (
          <div id={cnGuideId} className="codes-cn-guide-panel" data-testid="codes-cn-guide-panel">
            <span className="codes-cn-guide-prefix">{t('redeemCodes.cnGuidePrefix')}</span>
            <ol className="codes-step-trail" aria-label={t('redeemCodes.cnButton')}>
              {cnSteps.map((step, index) => (
                <li key={step} className="codes-step-item">
                  <span className="codes-step-pill">{step}</span>
                  {index < cnSteps.length - 1 && (
                    <span className="codes-step-arrow" aria-hidden>→</span>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
      </section>

      {filtered.length === 0 ? (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground" data-testid="codes-empty-state">
            <p role="status">{t('empty')}</p>
            {hasActiveFilter && (
              <button
                type="button"
                className="font-medium text-[var(--arkive-nav-active)] underline decoration-[var(--arkive-nav-active)]/35 underline-offset-2 transition-colors hover:decoration-current focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
                onClick={() => { setServer(''); setQuery('') }}
              >
                {t('reset')}
              </button>
            )}
          </div>
          <ul className="codes-grid" data-testid="codes-grid" data-pagination-anchor>
            {submitCardSlot}
          </ul>
        </>
      ) : (
        <>
          <ul className="codes-grid" data-testid="codes-grid" data-pagination-anchor>
            {paging.visibleItems.map(entry => {
              const entryKey = redeemCodeKey(entry)
              const isCopied = copiedCode === entryKey
              const isOwned = ownedStore.isOwned(entryKey)
              const countdown = formatRedeemCountdown(entry, language, nowMs)
              return (
                <li key={entryKey} className="min-w-0">
                  <article
                    className="code-card"
                    data-code={entry.code}
                    data-server={entry.server}
                    data-owned={isOwned ? 'true' : undefined}
                  >
                    <div className="code-card-row" data-testid={`code-row-${entry.code}`}>
                      <span
                        className="code-server-badge"
                        data-server={entry.server}
                        data-testid={`code-server-${entry.code}`}
                      >
                        {t('redeemCodes.servers.' + entry.server)}
                      </span>

                      <code className="code-value" data-testid={`code-value-${entry.code}`}>
                        {entry.code}
                      </code>

                      <button
                        type="button"
                        className="code-copy-btn"
                        data-copied={isCopied ? 'true' : undefined}
                        data-testid={`code-copy-${entry.code}`}
                        title={isCopied ? t('redeemCodes.copied') : t('redeemCodes.copy')}
                        aria-label={isCopied
                          ? t('redeemCodes.copiedAria', { code: entry.code })
                          : t('redeemCodes.copyAria', { code: entry.code })}
                        onClick={() => { void handleCopy(entry) }}
                      >
                        {isCopied
                          ? <Check className="size-3 shrink-0" aria-hidden />
                          : <Copy className="size-3 shrink-0" aria-hidden />}
                        <span role={isCopied ? 'status' : undefined} aria-live={isCopied ? 'polite' : undefined}>
                          {isCopied ? t('redeemCodes.copied') : t('redeemCodes.copy')}
                        </span>
                      </button>

                      <FishOwnedButton
                        variant="icon"
                        fishName={entry.code}
                        owned={isOwned}
                        prerender={isCollectionPrerender}
                        loading={isCollectionLoading}
                        authUnknown={isCollectionAuthUnknown}
                        onToggle={() => ownedStore.toggleOwned(entryKey)}
                        testId={`code-owned-${entry.code}`}
                        ariaLabel={isOwned
                          ? t('redeemCodes.unmarkCollectedAria', { code: entry.code })
                          : t('redeemCodes.markCollectedAria', { code: entry.code })}
                      />
                    </div>

                    <dl className="code-card-body">
                      <div className="code-card-field code-card-reward">
                        <dt className="code-field-tag code-reward-tag">
                          <Gift className="size-3 shrink-0" aria-hidden />
                          <span>{t('redeemCodes.rewardLabel')}</span>
                        </dt>
                        <dd className="code-reward-text">
                          {entry.rewards.map((reward, index) => (
                            <span key={reward.item} className="handbook-item">
                              {formatRedeemReward(reward, language)}
                              {index < entry.rewards.length - 1 && <span className="handbook-sep">{sep}</span>}
                            </span>
                          ))}
                        </dd>
                      </div>

                      <div className="code-card-field code-card-validity">
                        <dt className="code-field-tag code-validity-tag">
                          <Clock className="size-3 shrink-0" aria-hidden />
                          <span>{t('redeemCodes.validityLabel')}</span>
                        </dt>
                        <dd
                          className="code-validity-value"
                          data-urgency={countdown.urgency}
                          data-testid={`code-countdown-${entry.code}`}
                          title={countdown.title}
                        >
                          {countdown.label}
                        </dd>
                      </div>
                    </dl>
                  </article>
                </li>
              )
            })}
            {submitCardSlot}
          </ul>
          <CatalogPagination
            page={paging.page}
            pageCount={paging.pageCount}
            rangeStart={paging.rangeStart}
            rangeEnd={paging.rangeEnd}
            totalCount={paging.totalCount}
            isMobile={paging.isMobile}
            onPageChange={paging.goToPage}
          />
        </>
      )}

      <RedeemCodeSubmitDialog
        open={submitOpen}
        onOpenChange={setSubmitOpen}
        defaultServer={defaultSubmitServer}
        entries={entries}
        nowMs={nowMs}
      />
    </div>
  )
}
