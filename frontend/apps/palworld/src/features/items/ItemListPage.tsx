import { useCatalogState } from '../catalog/catalogMemory'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import { CatalogFacetOption, CatalogFacetTrack, HoverCard, CatalogSearchInput, fuzzyFilter, toggleValue } from '@gamemap/ui'
import { CatalogHoverTrigger } from '../catalog/components/CatalogHoverTrigger'
import { EncyclopediaToolbar, ContentPage, ContentPageFilters } from '../../components/ContentPage'
import { MobilePagination, useMobilePagination } from '../../components/MobilePagination'
import {
  loadItems,
  loadBuildings,
  loadTech,
  type ItemsBundle,
  type BuildingsBundle,
  type TechBundle,
} from '../../lib/catalog'
import { loadPals, type PalsBundle } from '../../lib/pals'
import { itemTypeLabel, typeOrder } from '../catalog/labels'
import {
  CatalogDataProvider,
  CatalogPageLoading, CatalogNoResults,
  HoverCardBody,
  ItemGlyph,
  ItemSummary,
  rarityBorderClass,
} from '../catalog/components'
import { RevealFooter } from '../catalog/RevealFooter'
import { useIncrementalList } from '../catalog/useIncrementalList'

interface Bundles {
  items: ItemsBundle
  buildings: BuildingsBundle
  tech: TechBundle
  pals: PalsBundle
}

export default function ItemListPage() {
  const { t, i18n } = useTranslation()
  const lng = i18n.resolvedLanguage ?? 'en-US'

  const [bundles, setBundles] = useState<Bundles | null>(null)
  const bundle = bundles?.items ?? null
  const [loadError, setLoadError] = useState<string | null>(null)
  const [query, setQuery] = useCatalogState<string>('items', 'query', '')
  const [cats, setCats] = useCatalogState<string[]>('items', 'cats', [])
  // "No known source" blueprint filter — only offered (and only applies) while
  // the Blueprint category is selected. The matching items are hidden dead
  // data (`illegal`), so this chip is the one place that reveals them.
  const [noSourceOnly, setNoSourceOnly] = useCatalogState<boolean>('items', 'noSourceOnly', false)

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    // Buildings + tech + pals feed the item hover cards (crafted-at /
    // unlock-tech / dropped-by / element labels).
    Promise.all([loadItems(lng), loadBuildings(lng), loadTech(lng), loadPals(lng)])
      .then(([items, buildings, tech, pals]) => {
        if (!cancelled) setBundles({ items, buildings, tech, pals })
      })
      .catch((err) => {
        console.error(err)
        if (!cancelled) setLoadError(t('loadError'))
      })
    return () => {
      cancelled = true
    }
  }, [lng, t])

  // Distinct categories (TypeA) present, in the game's category order (the
  // labels.json key order — identical across languages). Derived from the
  // visible set so categories that only hold illegal (never-shown) items
  // don't appear.
  const categories = useMemo(() => {
    if (!bundle) return []
    const set = new Set(bundle.items.filter((i) => !i.illegal).map((i) => i.typeA))
    return [...set].sort(
      (a, b) => typeOrder(a, bundle.typeLabels) - typeOrder(b, bundle.typeLabels) || a.localeCompare(b),
    )
  }, [bundle])

  const noSourceActive = noSourceOnly && cats.includes('Blueprint')
  const list = useMemo(() => {
    if (!bundle) return []
    const baseOrder = (a: (typeof bundle.items)[number], b: (typeof bundle.items)[number]) =>
      a.sortId - b.sortId || a.id.localeCompare(b.id)
    const scoped = bundle.items
      // bLegalInGame=false dead data (deprecated dupes, debug rows) is never
      // shown — except through the no-source blueprint filter, whose matches
      // are exactly such rows; real specials (effigies, Key Spheres) arrive
      // unflagged.
      .filter((i) => (noSourceActive ? i.noSource : !i.illegal))
      .filter((i) => cats.length === 0 || cats.includes(i.typeA))
      // Stable game order (SortId), identical across languages, rather than by
      // localized name which would reshuffle per locale.
      .sort(baseOrder)
    return fuzzyFilter(
      scoped,
      query,
      (i) => [
        { text: bundle.text[i.id]?.name ?? i.id, weight: 1 },
        { text: i.id, weight: 0.75 },
      ],
      { tieBreak: baseOrder },
    )
  }, [bundle, query, cats, noSourceActive])

  // Auto-scroll reveal: the full list is in memory, but mounting ~1,900
  // HoverCard tiles at once is a DOM-size problem, not a data one.
  const { shown, remaining, showMore, sentinelRef } = useIncrementalList(list, 'items',
    query || cats.length || noSourceActive ? JSON.stringify([query, cats, noSourceActive]) : '')
  const mobilePaging = useMobilePagination(list, {
    pageSize: 24,
    resetKey: `${query}|${cats.join(',')}|${noSourceActive}`,
  })
  const displayed = mobilePaging.isMobile ? mobilePaging.visibleItems : shown

  // Category chips — inline on desktop, behind the mobile header's filter icon
  // (see ContentPage). The search box stays on the page: it is not a filter.
  const filters = bundle ? (
    <CatalogFacetTrack>
      {categories.map((c) => (
        <CatalogFacetOption
          key={c}
          active={cats.includes(c)}
          onClick={() => setCats((s) => toggleValue(s, c))}
          testId={`item-cat-${c}`} inline
          label={itemTypeLabel(c, bundle.typeLabels)}
        />
      ))}
      {cats.includes('Blueprint') ? (
        <CatalogFacetOption
          active={noSourceOnly}
          onClick={() => setNoSourceOnly((v) => !v)}
          testId="item-nosource-filter" inline
          label={t('bp.noSourceFilter')}
        />
      ) : null}
    </CatalogFacetTrack>
  ) : undefined

  return (
    <ContentPage browsing={{ section: 'items', ready: !!bundle, resultsKey: JSON.stringify([query,cats,noSourceActive]) }}
      active="/items"
      title={t('item.title')}
      heading
      filters={filters}
      filtersActive={cats.length > 0 || noSourceActive}
      hideMobileFooter
    >
          <EncyclopediaToolbar search={<div className="flex flex-wrap items-center gap-3">
            <CatalogSearchInput
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('item.searchPlaceholder')}
              className=""
            />

          </div>}>
        <ContentPageFilters  />
      </EncyclopediaToolbar>

          {loadError ? (
            <div className="mt-8 text-center text-destructive">{loadError}</div>
          ) : !bundle ? (
            <CatalogPageLoading />
          ) : list.length === 0 ? (
            <CatalogNoResults />
          ) : (
            <CatalogDataProvider
              items={bundle}
              buildings={bundles?.buildings}
              tech={bundles?.tech}
              pals={bundles?.pals}
            >
              <div className="grid grid-cols-3 gap-2 min-[480px]:grid-cols-4 sm:grid-cols-6 md:grid-cols-8">
                {displayed.map((i) => (
                  <HoverCard key={i.id} openDelay={120} closeDelay={120}>
                    <CatalogHoverTrigger>
                      <Link
                        to="/items/$id"
                        params={{ id: i.id }}
                        data-testid="item-card"
                        title={bundle.text[i.id]?.name ?? i.id}
                        className={`group flex aspect-square w-full flex-col overflow-hidden rounded-md border bg-card shadow-sm transition hover:border-primary/60 hover:bg-accent ${rarityBorderClass(i.rarity)}`}
                      >
                        <span className="flex items-center gap-2 bg-muted px-2 py-0.5 text-xs font-medium uppercase text-muted-foreground">
                          <span className="min-w-0 flex-1 truncate text-left">
                            {itemTypeLabel(i.typeA, bundle.typeLabels)}
                          </span>
                          <span className="shrink-0 normal-case tabular-nums text-muted-foreground/70">
                            #{i.sortId}
                          </span>
                        </span>
                        <span className="flex min-h-0 flex-1 items-center justify-center p-2">
                          {i.icon ? (
                            <ItemGlyph icon={i.icon} size={72} />
                          ) : (
                            <span className="size-16 rounded bg-secondary" aria-hidden />
                          )}
                        </span>
                        <span className="block truncate px-2 pb-1.5 text-center text-xs font-medium leading-tight">
                          {bundle.text[i.id]?.name ?? i.id}
                        </span>
                      </Link>
                    </CatalogHoverTrigger>
                    <HoverCardBody className="w-72">
                      <ItemSummary item={i} />
                    </HoverCardBody>
                  </HoverCard>
                ))}
              </div>
              {mobilePaging.isMobile ? (
                <MobilePagination
                  page={mobilePaging.page}
                  pageCount={mobilePaging.pageCount}
                  onPageChange={mobilePaging.goToPage}
                />
              ) : (
                <RevealFooter
                  shownCount={shown.length}
                  remaining={remaining}
                  showMore={showMore}
                  sentinelRef={sentinelRef}
                  testId="item-show-more"
                />
              )}
            </CatalogDataProvider>
          )}
    </ContentPage>
  )
}
