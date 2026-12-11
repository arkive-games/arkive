import { useCatalogState } from '../catalog/catalogMemory'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import { CatalogSearchInput, CatalogFacetTrack, CatalogFacetGroup, CatalogFacetChoice, fuzzyFilter } from '@gamemap/ui'
import { EncyclopediaToolbar, ContentPage, ContentPageFilters } from '../../components/ContentPage'
import { MobilePagination, useMobilePagination } from '../../components/MobilePagination'
import { loadQuests, type QuestsBundle } from '../../lib/catalog'
import { CatalogPageLoading, CatalogNoResults } from '../catalog/components'
import { questTypeLabel } from './labels'

export default function QuestListPage() {
  const { t, i18n } = useTranslation()
  const lng = i18n.resolvedLanguage ?? 'en-US'

  const [bundle, setBundle] = useState<QuestsBundle | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [query, setQuery] = useCatalogState<string>('quests', 'query', '')
  const [type, setType] = useCatalogState<string>('quests', 'type', 'all')

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    loadQuests(lng)
      .then((b) => {
        if (!cancelled) setBundle(b)
      })
      .catch((err) => {
        console.error(err)
        if (!cancelled) setLoadError(t('loadError'))
      })
    return () => {
      cancelled = true
    }
  }, [lng, t])

  const types = useMemo(() => {
    if (!bundle) return []
    const seen: string[] = []
    for (const q of bundle.quests) if (!seen.includes(q.type)) seen.push(q.type)
    return seen
  }, [bundle])

  const list = useMemo(() => {
    if (!bundle) return []
    const baseOrder = (a: (typeof bundle.quests)[number], b: (typeof bundle.quests)[number]) =>
      a.order - b.order
    const scoped = bundle.quests
      .filter((quest) => type === 'all' || quest.type === type)
      .sort(baseOrder)
    return fuzzyFilter(
      scoped,
      query,
      (quest) => [
        { text: bundle.text[quest.id]?.title ?? quest.id, weight: 1 },
        { text: quest.id, weight: 0.75 },
      ],
      { tieBreak: baseOrder },
    )
  }, [bundle, query, type])

  const tabs = ['all', ...types]
  const mobilePaging = useMobilePagination(list, { pageSize: 20, resetKey: `${query}|${type}` })

  const filters = (
    <CatalogFacetTrack>
      <CatalogFacetGroup label={t('pal.type')} testId="quest-type-filter" count={Number(type !== 'all')}>
        {tabs.map(tab => <CatalogFacetChoice key={tab} active={type === tab}
          onClick={() => setType(tab)} testId={`quest-type-${tab}`}>
          {tab === 'all' ? t('quest.all') : questTypeLabel(tab, t)}
        </CatalogFacetChoice>)}
      </CatalogFacetGroup>
    </CatalogFacetTrack>
  )
  return (
    <ContentPage browsing={{ section: 'quests', ready: !!bundle, resultsKey: JSON.stringify([query,type]) }}
      active="/quests"
      title={t('quest.title')}
      heading
      filters={filters}
      filtersActive={type !== 'all'}
    >
          <EncyclopediaToolbar search={<CatalogSearchInput
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('quest.searchPlaceholder')}
              className=""
            />}><ContentPageFilters /></EncyclopediaToolbar>

          {loadError ? (
            <div className="mt-8 text-center text-destructive">{loadError}</div>
          ) : !bundle ? (
            <CatalogPageLoading />
          ) : list.length === 0 ? (
            <CatalogNoResults />
          ) : (
            <ul className="divide-y divide-border/60 rounded-lg border border-border bg-card">
              {mobilePaging.visibleItems.map((quest) => (
                <li key={quest.id}>
                  <Link
                    to="/quests/$id"
                    params={{ id: quest.id }}
                    data-testid="quest-row"
                    className="flex items-center gap-3 px-4 py-3 transition hover:bg-accent"
                  >
                    <span
                      className={
                        'shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ' +
                        (quest.type === 'Main'
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          : 'bg-sky-500/15 text-sky-600 dark:text-sky-400')
                      }
                    >
                      {questTypeLabel(quest.type, t)}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {bundle.text[quest.id]?.title ?? quest.id}
                    </span>
                    {quest.rewardExp ? (
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {t('quest.expShort', { count: quest.rewardExp })}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <MobilePagination
            page={mobilePaging.page}
            pageCount={mobilePaging.pageCount}
            onPageChange={mobilePaging.goToPage}
          />
    </ContentPage>
  )
}
