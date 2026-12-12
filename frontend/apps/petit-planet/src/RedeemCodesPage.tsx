import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, Copy, ExternalLink, Gift, Globe, Smartphone } from 'lucide-react'
import { CatalogFacetOption, CatalogFacetTrack, CatalogSearchInput } from '@gamemap/ui'
import { CatalogPagination } from './CatalogPagination'
import type { Language } from './data'
import { useCatalogPagination } from './pagination'
import {
  copyCodeToClipboard,
  filterRedeemCodes,
  formatRedeemCountdown,
  formatRedeemReward,
  officialWebRedeemUrl,
  redeemCodes,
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

export function RedeemCodesPage({
  language,
  entries = redeemCodes,
  now,
}: {
  language: Language
  entries?: readonly RedeemCodeEntry[]
  now?: number
}) {
  const { t } = useTranslation()
  const [server, setServer] = useState<RedeemServer | ''>('')
  const [query, setQuery] = useState('')
  const [copiedCode, setCopiedCode] = useState<string | null>(null)
  const [cnGuideOpen, setCnGuideOpen] = useState(false)
  const [liveNow, setLiveNow] = useState(() => now ?? Date.now())
  const copyTimerRef = useRef<number | null>(null)
  const cnGuideId = useId()

  useEffect(() => () => {
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
  }, [])

  useEffect(() => {
    if (now !== undefined) return
    const timer = window.setInterval(() => {
      setLiveNow(Date.now())
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [now])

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

  const handleCopy = async (code: string) => {
    const ok = await copyCodeToClipboard(code)
    if (!ok) return
    setCopiedCode(code)
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedCode(current => (current === code ? null : current))
    }, 2000)
  }

  const sep = t('separator')
  const cnSteps = t('redeemCodes.cnSteps', { returnObjects: true }) as string[]
  const webRedeemHome = officialWebRedeemUrl(language)
  const hasActiveFilter = Boolean(server || query.trim())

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
      ) : (
        <>
          <ul className="codes-grid" data-testid="codes-grid" data-pagination-anchor>
            {paging.visibleItems.map(entry => {
              const isCopied = copiedCode === entry.code
              const countdown = formatRedeemCountdown(entry, language, nowMs)
              return (
                <li key={`${entry.server}-${entry.code}`} className="min-w-0">
                  <article
                    className="code-card"
                    data-code={entry.code}
                    data-server={entry.server}
                    data-featured={entry.featured ? 'true' : undefined}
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
                        className="code-copy-icon-btn"
                        data-copied={isCopied ? 'true' : undefined}
                        data-testid={`code-copy-${entry.code}`}
                        title={isCopied ? t('redeemCodes.copied') : t('redeemCodes.copy')}
                        aria-label={isCopied
                          ? t('redeemCodes.copiedAria', { code: entry.code })
                          : t('redeemCodes.copyAria', { code: entry.code })}
                        onClick={() => { void handleCopy(entry.code) }}
                      >
                        {isCopied
                          ? <Check className="size-3.5 shrink-0" aria-hidden />
                          : <Copy className="size-3.5 shrink-0" aria-hidden />}
                        {isCopied && (
                          <span className="code-copied-tip" role="status" aria-live="polite">
                            {t('redeemCodes.copied')}
                          </span>
                        )}
                      </button>

                      <span
                        className="code-countdown-badge"
                        data-urgency={countdown.urgency}
                        data-testid={`code-countdown-${entry.code}`}
                        title={countdown.title}
                      >
                        {countdown.label}
                      </span>
                    </div>

                    <div className="code-card-reward">
                      <span className="code-reward-tag">
                        <Gift className="size-3 shrink-0" aria-hidden />
                        <span>{t('redeemCodes.rewardLabel')}</span>
                      </span>
                      <p className="code-reward-text">
                        {entry.rewards.map((reward, index) => (
                          <span key={reward.item} className="handbook-item">
                            {formatRedeemReward(reward, language)}
                            {index < entry.rewards.length - 1 && <span className="handbook-sep">{sep}</span>}
                          </span>
                        ))}
                      </p>
                    </div>
                  </article>
                </li>
              )
            })}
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
    </div>
  )
}
