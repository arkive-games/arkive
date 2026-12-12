import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarDays, Check, Copy, ExternalLink, Gift, Globe, Smartphone } from 'lucide-react'
import { CatalogFacetOption, CatalogFacetTrack, CatalogSearchInput } from '@gamemap/ui'
import type { Language } from './data'
import {
  copyCodeToClipboard,
  filterRedeemCodes,
  formatRedeemReward,
  officialWebRedeemUrl,
  redeemCodes,
  type RedeemCodeEntry,
  type RedeemCodeStatus,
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
}: {
  language: Language
  entries?: readonly RedeemCodeEntry[]
}) {
  const { t } = useTranslation()
  const [server, setServer] = useState<RedeemServer | ''>('')
  const [status, setStatus] = useState<RedeemCodeStatus | ''>('')
  const [query, setQuery] = useState('')
  const [copiedCode, setCopiedCode] = useState<string | null>(null)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => () => {
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
  }, [])

  const hasExpired = useMemo(() => entries.some(entry => entry.status === 'expired'), [entries])

  const filtered = useMemo(
    () => filterRedeemCodes(entries, { server, status, query, language }),
    [entries, server, status, query, language],
  )

  const counts = useMemo(() => {
    const all = filterRedeemCodes(entries, { status, query, language }).length
    const cn = filterRedeemCodes(entries, { server: 'cn', status, query, language }).length
    const global = filterRedeemCodes(entries, { server: 'global', status, query, language }).length
    const active = filterRedeemCodes(entries, { server, status: 'active', query, language }).length
    const expired = filterRedeemCodes(entries, { server, status: 'expired', query, language }).length
    return { all, cn, global, active, expired }
  }, [entries, server, status, query, language])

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
  const hasActiveFilter = Boolean(server || status || query.trim())

  return (
    <div className="codes-page" data-testid="redeem-codes-page">
      <h1 className="mb-4 text-2xl font-bold lg:sr-only">{t('sections.codes')}</h1>

      <div
        className="handbook-tools recipe-toolbar-row mb-4"
        data-section="codes"
        data-testid="codes-filter-toolbar"
        role="group"
        aria-label={t('redeemCodes.serverFilterLabel')}
      >
        <CatalogFacetTrack className="handbook-track">
          <CatalogFacetOption
            inline
            active={server === '' && status === ''}
            testId="codes-filter-all"
            label={<FacetLabel label={t('all')} count={counts.all} />}
            onClick={() => { setServer(''); setStatus('') }}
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
          {hasExpired && (
            <>
              <CatalogFacetOption
                inline
                active={status === 'active'}
                testId="codes-filter-active"
                label={<FacetLabel label={t('redeemCodes.statuses.active')} count={counts.active} />}
                onClick={() => setStatus(current => (current === 'active' ? '' : 'active'))}
              />
              <CatalogFacetOption
                inline
                active={status === 'expired'}
                testId="codes-filter-expired"
                label={<FacetLabel label={t('redeemCodes.statuses.expired')} count={counts.expired} />}
                onClick={() => setStatus(current => (current === 'expired' ? '' : 'expired'))}
              />
            </>
          )}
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

      <section className="codes-guide-strip mb-4" aria-label={t('redeemCodes.entrySectionLabel')} data-testid="codes-official-entry">
        <div className="codes-guide-channel" data-channel="global">
          <div className="codes-guide-copy">
            <span className="codes-guide-title">
              <Globe className="size-4 shrink-0" aria-hidden />
              <span>{t('redeemCodes.globalPortalTitle')}</span>
            </span>
            <p className="codes-guide-desc">{t('redeemCodes.globalPortalDesc')}</p>
          </div>
          <a
            href={webRedeemHome}
            target="_blank"
            rel="noopener noreferrer"
            className="codes-portal-cta"
            data-testid="codes-official-portal-link"
          >
            <span>{t('redeemCodes.globalPortalButton')}</span>
            <ExternalLink className="size-3.5 shrink-0" aria-hidden />
          </a>
        </div>

        <div className="codes-guide-divider" aria-hidden />

        <div className="codes-guide-channel" data-channel="cn">
          <div className="codes-guide-copy">
            <span className="codes-guide-title">
              <Smartphone className="size-4 shrink-0" aria-hidden />
              <span>{t('redeemCodes.cnGuideTitle')}</span>
            </span>
            <ol className="codes-step-trail" aria-label={t('redeemCodes.cnGuideTitle')}>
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
        </div>
      </section>

      {filtered.length === 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground" data-testid="codes-empty-state">
          <p role="status">{t('empty')}</p>
          {hasActiveFilter && (
            <button
              type="button"
              className="font-medium text-[var(--arkive-nav-active)] underline decoration-[var(--arkive-nav-active)]/35 underline-offset-2 transition-colors hover:decoration-current focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => { setServer(''); setStatus(''); setQuery('') }}
            >
              {t('reset')}
            </button>
          )}
        </div>
      ) : (
        <ul className="codes-grid" data-testid="codes-grid">
          {filtered.map(entry => {
            const isCopied = copiedCode === entry.code
            const isExpired = entry.status === 'expired'
            const redeemHref = entry.server === 'global' ? officialWebRedeemUrl(language, entry.code) : undefined
            return (
              <li key={`${entry.server}-${entry.code}`} className="min-w-0">
                <article
                  className="code-card"
                  data-code={entry.code}
                  data-server={entry.server}
                  data-status={entry.status}
                  data-featured={entry.featured ? 'true' : undefined}
                >
                  <header className="code-card-head">
                    <div className="code-card-badges">
                      <span className="code-server-badge" data-server={entry.server}>
                        {t('redeemCodes.servers.' + entry.server)}
                      </span>
                      <span className="code-status-badge" data-status={entry.status}>
                        <span className="code-status-dot" aria-hidden />
                        <span>{t('redeemCodes.statuses.' + entry.status)}</span>
                      </span>
                    </div>
                    <div className="code-value-row">
                      <code className="code-value" data-testid={`code-value-${entry.code}`}>{entry.code}</code>
                    </div>
                  </header>

                  <div className="code-card-body">
                    <dl className="handbook-fields code-fields">
                      <div className="handbook-field" data-slot="effect">
                        <dt>
                          <Gift aria-hidden />
                          <span>{t('redeemCodes.rewardLabel')}</span>
                        </dt>
                        <dd>
                          {entry.rewards.map((reward, index) => (
                            <span key={reward.item} className="handbook-item">
                              {formatRedeemReward(reward, language)}
                              {index < entry.rewards.length - 1 && <span className="handbook-sep">{sep}</span>}
                            </span>
                          ))}
                        </dd>
                      </div>
                      <div className="handbook-field" data-slot="time">
                        <dt>
                          <CalendarDays aria-hidden />
                          <span>{t('redeemCodes.expiryLabel')}</span>
                        </dt>
                        <dd className="tabular-nums">
                          {entry.expiresAt ?? t('redeemCodes.noExpiry')}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <footer className="code-card-actions">
                    <button
                      type="button"
                      className="code-copy-btn"
                      data-copied={isCopied ? 'true' : undefined}
                      data-testid={`code-copy-${entry.code}`}
                      disabled={isExpired}
                      aria-label={isCopied
                        ? t('redeemCodes.copiedAria', { code: entry.code })
                        : t('redeemCodes.copyAria', { code: entry.code })}
                      onClick={() => { void handleCopy(entry.code) }}
                    >
                      {isCopied ? <Check className="size-3.5 shrink-0" aria-hidden /> : <Copy className="size-3.5 shrink-0" aria-hidden />}
                      <span>{isCopied ? t('redeemCodes.copied') : t('redeemCodes.copy')}</span>
                    </button>

                    {redeemHref && (
                      <a
                        href={redeemHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="code-redeem-link"
                        data-disabled={isExpired ? 'true' : undefined}
                        data-testid={`code-redeem-${entry.code}`}
                        aria-label={t('redeemCodes.webRedeemAria', { code: entry.code })}
                      >
                        <span>{t('redeemCodes.webRedeem')}</span>
                        <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                      </a>
                    )}
                  </footer>
                </article>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
