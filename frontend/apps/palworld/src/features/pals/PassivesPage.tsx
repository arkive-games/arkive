import { CatalogNoResults } from '../catalog/components'
import { useCatalogState } from '../catalog/catalogMemory'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import { CatalogFacetChoice, CatalogFacetGroup, CatalogFacetTrack, CatalogSelectedFilters, Hint, CatalogSearchInput, fuzzyFilter, toggleValue, TooltipProvider } from '@gamemap/ui'
import { ArrowRight, Coins, Dna, Dices, PawPrint, Sparkles, Stethoscope, TreePine } from 'lucide-react'
import { EncyclopediaToolbar, ContentPage, ContentPageFilters } from '../../components/ContentPage'
import { MobilePagination, useMobilePagination } from '../../components/MobilePagination'
import {
  loadPals,
  passiveCategories,
  passiveDescription,
  stripPassiveTags,
  PASSIVE_CATEGORIES,
  type PalsBundle,
  type PassiveCategory,
  type PassiveSource,
} from '../../lib/pals'
import { palIconUrl } from '../../lib/assets'
import { filterStrings } from './filterStrings'
import { CatalogDataProvider, ItemGlyph, ItemHover, PalHover } from '../catalog/components'
import { PalPageLoading, PassiveRarity, PassiveText, PassiveTitleBar } from './components'

/** Pals that innately carry a given passive, keyed by passive id. */
type PalRef = { id: string; name: string; icon: string }

const SOURCE_ICON =
  'relative z-10 inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-card text-primary'

function PoolSourceRoute({ kind }: { kind: Exclude<PassiveSource['kind'], 'innatePals' | 'operatingTable'> }) {
  const { t } = useTranslation()
  const Icon =
    kind === 'worldTreePal' ? TreePine
      : kind === 'mutationPal' ? Dna
        : kind === 'rarePal' ? Sparkles
          : Dices
  return (
    <div className="flex min-w-0 items-center gap-2" data-testid={`passive-source-${kind}`}>
      <span className={SOURCE_ICON}>
        <Icon className="size-3.5" aria-hidden="true" />
      </span>
      <span className="min-w-0 text-xs font-medium text-foreground">{t(`passive.source.${kind}`)}</span>
    </div>
  )
}

function PassiveSources({
  sources,
  pals,
  bundle,
}: {
  sources: PassiveSource[]
  pals: PalRef[]
  bundle: PalsBundle
}) {
  const { t, i18n } = useTranslation()
  const pools = sources.filter(
    (source): source is Extract<PassiveSource, { kind: 'randomPal' | 'rarePal' | 'worldTreePal' | 'mutationPal' }> =>
      !['innatePals', 'operatingTable'].includes(source.kind),
  )
  const operating = sources.find(
    (source): source is Extract<PassiveSource, { kind: 'operatingTable' }> => source.kind === 'operatingTable',
  )
  if (!pools.length && !pals.length && !operating) return null

  return (
    <div className="space-y-2" data-testid="passive-sources">
      <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
        <span>{t('passive.source.title')}</span>
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
      </div>
      <div className="relative space-y-1.5 before:absolute before:bottom-3 before:left-3 before:top-3 before:w-px before:bg-border">
        {pools.map((source) => <PoolSourceRoute key={source.kind} kind={source.kind} />)}
        {pals.length ? (
          <div className="flex min-w-0 items-start gap-2" data-testid="passive-source-innatePals">
            <span className={SOURCE_ICON}>
              <PawPrint className="size-3.5" aria-hidden="true" />
            </span>
            <div className="flex min-w-0 flex-wrap items-center gap-1 pt-0.5">
              <span className="mr-1 text-xs font-medium text-foreground">{t('passive.source.innatePals')}</span>
              {pals.map((pal) => (
                <PalHover key={pal.id} id={pal.id}>
                  <Link
                    to="/pals/$id"
                    params={{ id: pal.id }}
                    title={pal.name}
                    data-testid="passive-pal"
                    className="shrink-0 rounded-full border border-border bg-secondary/40 transition hover:border-primary/60 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <img
                      src={palIconUrl(pal.icon)}
                      alt={pal.name}
                      width={24}
                      height={24}
                      loading="lazy"
                      className="size-6 rounded-full object-contain"
                    />
                  </Link>
                </PalHover>
              ))}
            </div>
          </div>
        ) : null}
        {operating ? (
          <div className="flex min-w-0 items-start gap-2" data-testid="passive-source-operatingTable">
            <span className={SOURCE_ICON}>
              <Stethoscope className="size-3.5" aria-hidden="true" />
            </span>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 pt-0.5 text-xs">
              <span className="font-medium text-foreground">{t('passive.source.operatingTable')}</span>
              {operating.item ? (
                <>
                  <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <ItemHover id={operating.item}>
                    <Link
                      to="/items/$id"
                      params={{ id: operating.item }}
                      title={bundle.items[operating.item] ?? operating.item}
                      data-testid="passive-source-item"
                      className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-md bg-secondary/60 px-1.5 py-0.5 font-medium text-foreground transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {bundle.itemIcon[operating.item] ? (
                        <ItemGlyph icon={bundle.itemIcon[operating.item]} size={16} />
                      ) : null}
                      <span className="truncate">{bundle.items[operating.item] ?? operating.item}</span>
                    </Link>
                  </ItemHover>
                </>
              ) : operating.price > 0 ? (
                <span className="inline-flex items-center gap-1 font-medium tabular-nums text-muted-foreground">
                  <Coins className="size-3.5" aria-hidden="true" />
                  {new Intl.NumberFormat(i18n.resolvedLanguage ?? 'en-US').format(operating.price)}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}

/** A passive's rarity bucket key — its signed rank, e.g. "+4" / "+1" / "-3".
 *  Arrows show abs(rank) chevrons, so each rank is its own bucket and the
 *  filter lines up with what cards show. */
function rarityKey(rank: number): string {
  if (!rank) return '0'
  return rank > 0 ? `+${rank}` : `${rank}`
}
/** The rank a bucket key stands for, for rendering its arrows in the filter. */
function repRank(key: string): number {
  return Number(key)
}
/** Signed rank score for sorting buckets best → worst (+5 … -3). */
function rarityScore(key: string): number {
  return Number(key)
}

export default function PassivesPage() {
  const { t, i18n } = useTranslation()
  const lng = i18n.resolvedLanguage ?? 'en-US'
  const fs = filterStrings(lng)

  const [bundle, setBundle] = useState<PalsBundle | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [query, setQuery] = useCatalogState<string>('passives', 'query', '')
  const [raritySel, setRaritySel] = useCatalogState<string[]>('passives', 'raritySel', [])
  const [categorySel, setCategorySel] = useCatalogState<string[]>('passives', 'categorySel', [])
  const [mutationOnly, setMutationOnly] = useCatalogState<boolean>('passives', 'mutationOnly', false)
  const [innateOnly, setInnateOnly] = useCatalogState<boolean>('passives', 'innateOnly', false)

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    loadPals(lng)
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

  // All actual Pal passives from gameplay metadata, each with a
  // display description (real or synthesized), its rank, categories, and the
  // pals that innately carry it (reverse of each pal's `passives` list). The
  // locale file also contains equipment-only effects with no Pal-passive
  // metadata; those must not leak into this catalog as empty rank-0 entries.
  const all = useMemo(() => {
    if (!bundle) return []
    const palsByPassive = new Map<string, PalRef[]>()
    for (const p of bundle.pals) {
      for (const pid of p.passives) {
        const list = palsByPassive.get(pid) ?? []
        list.push({ id: p.id, name: bundle.text[p.id]?.name ?? p.id, icon: p.icon })
        palsByPassive.set(pid, list)
      }
    }
    return bundle.passives.map((passive) => {
      const id = passive.id
      const description = passiveDescription(id, bundle)
      return {
        id,
        name: bundle.passiveText[id]?.name ?? id,
        description,
        // Plain text (tags stripped) for case-insensitive search matching.
        search: stripPassiveTags(description).toLowerCase(),
        rank: passive.rank,
        mutation: passive.mutation ?? false,
        invoke: passive.invoke ?? [],
        rareRoll: (passive.lotteryWeight ?? 100) < 100,
        sources: passive.sources ?? (
          passive.mutation ? [{ kind: 'mutationPal' as const }] : []
        ),
        categories: passiveCategories(id, bundle),
        pals: palsByPassive.get(id) ?? [],
      }
    })
  }, [bundle])

  // Rarity buckets present, best → worst, for the filter dropdown.
  const rarities = useMemo(() => {
    const keys = new Set<string>()
    for (const p of all) keys.add(rarityKey(p.rank))
    return [...keys].sort((a, b) => rarityScore(b) - rarityScore(a))
  }, [all])

  // Categories present, in fixed order, for the category filter.
  const categories = useMemo(() => {
    const present = new Set<PassiveCategory>()
    for (const p of all) for (const c of p.categories) present.add(c)
    return PASSIVE_CATEGORIES.filter((c) => present.has(c))
  }, [all])

  // Whether any mutation-pool passive is present — drives the "Mutation" chip.
  const hasMutation = useMemo(() => all.some((p) => p.mutation), [all])

  // Whether any passive is innately carried by a pal — drives the "Innate" chip.
  const hasInnate = useMemo(() => all.some((p) => p.pals.length > 0), [all])

  const list = useMemo(() => {
    const baseOrder = (a: (typeof all)[number], b: (typeof all)[number]) =>
      b.rank - a.rank || a.id.localeCompare(b.id)
    const scoped = all
      .filter((r) => raritySel.length === 0 || raritySel.includes(rarityKey(r.rank)))
      .filter(
        (r) =>
          categorySel.length === 0 ||
          categorySel.some((c) => r.categories.includes(c as PassiveCategory)),
      )
      .filter((r) => !mutationOnly || r.mutation)
      .filter((r) => !innateOnly || r.pals.length > 0)
      // Best rarity first, then by id so the order is identical in every
      // language (localized names would reshuffle per locale).
      .sort(baseOrder)
    return fuzzyFilter(
      scoped,
      query,
      (r) => [
        { text: r.name, weight: 1 },
        { text: r.id, weight: 0.75 },
        { text: r.search, weight: 0.5 },
      ],
      { tieBreak: baseOrder },
    )
  }, [all, query, raritySel, categorySel, mutationOnly, innateOnly])
  const mobilePaging = useMobilePagination(list, {
    pageSize: 18,
    resetKey: `${query}|${raritySel.join(',')}|${categorySel.join(',')}|${mutationOnly}|${innateOnly}`,
  })

  // Rarity + category chips — inline on desktop, behind the mobile header's
  // filter icon (see ContentPage). The search box stays on the page: it is not a
  // filter. The explained chips use `mobileTrigger="icon"`: their tap already
  // toggles the filter, so the hint gets its own ⓘ button instead of stealing it.
  // The desktop tooltips stay lifted above the filter sheet's stacking context.
  const filters = bundle ? (
    <>
    <CatalogFacetTrack>
      <CatalogFacetGroup label={t('filters.rarity')} testId="passive-rarity-filter" count={raritySel.length}>
        {rarities.map((key) => (
          <CatalogFacetChoice
            key={key}
            active={raritySel.includes(key)}
            onClick={() => setRaritySel((s) => toggleValue(s, key))}
            testId={`rarity-${key}`}
          >
            <PassiveRarity rank={repRank(key)} />
          </CatalogFacetChoice>
        ))}
      </CatalogFacetGroup>
      <CatalogFacetGroup label={t('filters.category')} testId="passive-category-filter" count={categorySel.length + Number(innateOnly) + Number(mutationOnly)}>
        {categories.map((c) => (
          <CatalogFacetChoice
            key={c}
            active={categorySel.includes(c)}
            onClick={() => setCategorySel((s) => toggleValue(s, c))}
            testId={`category-${c}`}
          >
            {t(`passive.category.${c}`)}
          </CatalogFacetChoice>
        ))}
        {hasInnate ? (
          <Hint
            title={t('passive.innate')}
            content={t('passive.innateTip')}
            contentClassName="z-[var(--arkive-layer-nested-overlay)] max-w-xs"
            mobileTrigger="icon"
            iconTestId="category-innate-hint"
          >
            <span className="inline-flex">
              <CatalogFacetChoice
                active={innateOnly}
                onClick={() => setInnateOnly((v) => !v)}
                testId="category-innate"
              >
                <span className="inline-block size-1.5 rounded-full bg-emerald-500" />
                {t('passive.innate')}
              </CatalogFacetChoice>
            </span>
          </Hint>
        ) : null}
        {hasMutation ? (
          <Hint
            title={t('passive.mutation')}
            content={t('passive.mutationTip')}
            contentClassName="z-[var(--arkive-layer-nested-overlay)] max-w-xs"
            mobileTrigger="icon"
            iconTestId="category-mutation-hint"
          >
            <span className="inline-flex">
              <CatalogFacetChoice
                active={mutationOnly}
                onClick={() => setMutationOnly((v) => !v)}
                testId="category-mutation"
              >
                <span className="inline-block size-1.5 rounded-full bg-violet-500" />
                {t('passive.mutation')}
              </CatalogFacetChoice>
            </span>
          </Hint>
        ) : null}
      </CatalogFacetGroup>
    </CatalogFacetTrack>
    <CatalogSelectedFilters label={fs.filters} clearLabel={fs.clear} choices={[
      ...raritySel.map(value => ({ key: `rarity-${value}`, label: value, onRemove: () => setRaritySel(current => current.filter(item => item !== value)) })),
      ...categorySel.map(value => ({ key: `category-${value}`, label: t(`passive.category.${value}`), onRemove: () => setCategorySel(current => current.filter(item => item !== value)) })),
      ...(innateOnly ? [{ key: 'innate', label: t('passive.innate'), onRemove: () => setInnateOnly(false) }] : []),
      ...(mutationOnly ? [{ key: 'mutation', label: t('passive.mutation'), onRemove: () => setMutationOnly(false) }] : []),
    ]} onClear={() => { setRaritySel([]); setCategorySel([]); setInnateOnly(false); setMutationOnly(false) }} />
    </>
  ) : undefined

  return (
    <TooltipProvider delayDuration={200}>
    <CatalogDataProvider pals={bundle ?? undefined}>
    <ContentPage browsing={{ section: 'passives', ready: !!bundle, resultsKey: JSON.stringify([query,raritySel,categorySel,mutationOnly,innateOnly]) }}
      active="/passives"
      title={t('pal.section.passives')}
      heading
      filters={filters}
      filtersActive={
        raritySel.length > 0 || categorySel.length > 0 || innateOnly || mutationOnly
      }
    >
      <EncyclopediaToolbar search={<div className="flex flex-wrap items-center gap-3">
        <CatalogSearchInput
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('search')}
          className=""
          data-testid="passive-search"
        />

      </div>}>
        <ContentPageFilters />
      </EncyclopediaToolbar>

      {loadError ? (
        <div className="mt-8 text-center text-destructive">{loadError}</div>
      ) : !bundle ? (
        <PalPageLoading />
      ) : list.length === 0 ? (
        <CatalogNoResults />
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {mobilePaging.visibleItems.map((r) => (
            <div
              key={r.id}
              data-testid="passive-row"
              className="flex flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm"
            >
              <PassiveTitleBar name={r.name} rank={r.rank} />
              <div className="flex flex-1 flex-col p-3">
              {r.description ? (
                <p className="text-xs leading-snug whitespace-pre-line text-muted-foreground">
                  <PassiveText text={r.description} />
                </p>
              ) : null}
              {r.sources.length || r.pals.length || r.categories.length || r.mutation || r.invoke.length || r.rareRoll ? (
                <div className="mt-auto space-y-2 pt-2">
                  <PassiveSources sources={r.sources} pals={r.pals} bundle={bundle} />
                  {/* `r.invoke.length` belongs in this guard: the branch below
                      renders the same invoke badges WITHOUT their hint, so a
                      passive whose only badge is an invoke scope lost the
                      explanation entirely. */}
                  {r.categories.length || r.mutation || r.rareRoll || r.invoke.length ? (
                    <div className="flex flex-wrap gap-1">
                      {r.mutation ? (
                        <Hint
                          title={t('passive.mutation')}
                          content={t('passive.mutationTip')}
                          contentClassName="max-w-xs"
                        >
                          <span
                            data-testid="passive-mutation-badge"
                            className="inline-flex cursor-help items-center gap-1 rounded bg-violet-500/15 px-1.5 py-0.5 text-xs font-medium text-violet-600 ring-1 ring-inset ring-violet-500/30 dark:text-violet-300"
                          >
                            <span className="inline-block size-1.5 rounded-full bg-violet-500" />
                            {t('passive.mutation')}
                          </span>
                        </Hint>
                      ) : null}
                      {r.categories.map((c) => (
                        <span
                          key={c}
                          className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-xs text-foreground"
                        >
                          {t(`passive.category.${c}`)}
                        </span>
                      ))}
                      {/* These two carried their explanation in a native `title`,
                          which a touch screen can never show. Same treatment as
                          the mutation badge next to them, so all three badges in
                          this row now explain themselves the same way. */}
                      {r.invoke.map((scope) => (
                        <Hint
                          key={scope}
                          title={t(`passive.invoke.${scope}`, { defaultValue: scope })}
                          content={t('passive.invokeTip')}
                          contentClassName="max-w-xs"
                        >
                          <span className="cursor-help rounded bg-amber-500/15 px-1.5 py-0.5 text-xs font-medium text-amber-600 ring-1 ring-inset ring-amber-500/30 dark:text-amber-300">
                            {t(`passive.invoke.${scope}`, { defaultValue: scope })}
                          </span>
                        </Hint>
                      ))}
                      {r.rareRoll ? (
                        <Hint
                          title={t('passive.rareRoll')}
                          content={t('passive.rareRollTip')}
                          contentClassName="max-w-xs"
                        >
                          <span className="cursor-help rounded bg-fuchsia-500/15 px-1.5 py-0.5 text-xs font-medium text-fuchsia-600 ring-1 ring-inset ring-fuchsia-500/30 dark:text-fuchsia-300">
                            {t('passive.rareRoll')}
                          </span>
                        </Hint>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
      <MobilePagination
        page={mobilePaging.page}
        pageCount={mobilePaging.pageCount}
        onPageChange={mobilePaging.goToPage}
      />
    </ContentPage>
    </CatalogDataProvider>
    </TooltipProvider>
  )
}
