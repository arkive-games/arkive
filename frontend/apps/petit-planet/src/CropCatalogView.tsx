import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, ChevronRight, ChevronUp, CookingPot, Flower2, Heart, Leaf, Sprout } from 'lucide-react'
import { nameOf, plantEntryOf, recipes, type Language, type Recipe } from './data'
import {
  cropFamilies,
  cropFamilyByKey,
  plantQuality,
  specimenDescription,
  specimenName,
  type CropFamilyGroup,
  type PlantSpecimen,
} from './specimens'
import {
  flowerArt,
  flowerFamilies,
  flowerName,
  flowers,
  flowerSpeciesLabel,
  offspringOf,
  timelines,
  type Cross,
  type FlowerFamilyGroup,
  type FlowerFamilyMember,
} from './flowers'
import { cropLabels, cropProfile } from './cropForms'
import type { useCatalogCollection } from './collections'
import { FishOwnedButton } from './FishCollectionView'
import { RouteLink } from './RouteLink'
import { CatalogPagination } from './CatalogPagination'
import { useCatalogPagination } from './pagination'

const textLink = 'font-medium text-[var(--arkive-nav-active)] underline decoration-[var(--arkive-nav-active)]/35 underline-offset-2 transition-colors hover:decoration-current focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring'
const subheading = 'mb-3 text-base font-semibold'

function SeriesThumb({
  src,
  kind,
  alt = '',
  className = 'size-full object-contain',
}: {
  src: string
  kind: 'crop' | 'flower'
  alt?: string
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return kind === 'flower'
      ? <Flower2 className="size-5 text-muted-foreground" strokeWidth={1.5} aria-hidden />
      : <Sprout className="size-5 text-muted-foreground" strokeWidth={1.5} aria-hidden />
  }
  return (
    <img
      src={import.meta.env.BASE_URL + src.slice(1)}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
}

function SeriesRecipeLinks({
  matched,
  language,
  familyKey,
}: {
  matched: Recipe[]
  language: Language
  familyKey: string
}) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const sep = t('separator')

  useLayoutEffect(() => {
    const el = bodyRef.current
    if (!el || expanded) return
    const measure = () => {
      setOverflows(el.scrollHeight > el.clientHeight + 2)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [expanded, matched.length, language])

  return (
    <div className="series-recipes">
      <div
        ref={bodyRef}
        className="series-recipes-body"
        data-expanded={expanded ? 'true' : 'false'}
        data-testid={`crop-recipes-body-${familyKey}`}
      >
        {matched.map((r, i) => (
          <span key={r.id} className="handbook-item">
            <RouteLink className={textLink} to={'recipes/' + r.id}>{nameOf(language, r.key)}</RouteLink>
            {i < matched.length - 1 && <span className="handbook-sep">{sep}</span>}
          </span>
        ))}
      </div>
      {(overflows || expanded) && (
        <button
          type="button"
          className="series-recipes-toggle"
          aria-expanded={expanded}
          data-testid={`crop-recipes-toggle-${familyKey}`}
          onClick={() => setExpanded(prev => !prev)}
        >
          <span>
            {expanded
              ? t('cropCatalog.collapseRecipes')
              : t('cropCatalog.expandRecipes', { count: matched.length })}
          </span>
          {expanded ? <ChevronUp aria-hidden className="size-3.5 shrink-0" /> : <ChevronDown aria-hidden className="size-3.5 shrink-0" />}
        </button>
      )}
    </div>
  )
}

function MiniFlowerChip({ id, language, onSelect }: { id: string; language: Language; onSelect?: (id: string) => void }) {
  const art = flowerArt.get(id)
  const [failed, setFailed] = useState(false)
  const info = flowers.get(id)
  if (!info) return null
  const label = flowerName(id, language)
  const content = (
    <>
      {art && !failed && (
        <img
          src={import.meta.env.BASE_URL + art.slice(1)}
          alt=""
          decoding="async"
          loading="lazy"
          className="size-4 shrink-0 object-contain"
          onError={() => setFailed(true)}
        />
      )}
      <span>{label}</span>
    </>
  )
  if (onSelect) {
    return (
      <button
        type="button"
        onClick={() => onSelect(id)}
        className={'inline-flex max-w-full cursor-pointer items-center gap-1 border-0 bg-transparent p-0 align-middle ' + textLink}
        data-flower={id}
      >
        {content}
      </button>
    )
  }
  return (
    <RouteLink to={'plants/' + id} className={'inline-flex max-w-full items-center gap-1 align-middle ' + textLink} data-flower={id}>
      {content}
    </RouteLink>
  )
}

function recipesUsingCrop(familyKey: string) {
  return recipes.filter(r => r.ingredients.some(ing => ing === familyKey))
}

function CropFamilyCard({
  group,
  visibleMembers,
  ownedInGroup,
  language,
  collection,
}: {
  group: CropFamilyGroup
  visibleMembers: PlantSpecimen[]
  ownedInGroup: number
  language: Language
  collection: ReturnType<typeof useCatalogCollection>
}) {
  const { t } = useTranslation()
  const defaultMember = visibleMembers.find(m => m.slot === 2) ?? visibleMembers[0]
  const [selectedRoute, setSelectedRoute] = useState(defaultMember.route)
  const activeMember = visibleMembers.find(m => m.route === selectedRoute) ?? defaultMember

  const familyLabel = nameOf(language, group.key as Parameters<typeof nameOf>[1])
  const originLabel = t('cropCatalog.origins.' + group.origin)
  const complete = ownedInGroup === group.members.length
  const activeTitle = specimenName(activeMember.id, language)
  const activeOwned = collection.isOwned(activeMember.route)
  const activeDesc = specimenDescription(activeMember, language)
  const activeStages = activeMember.stages ?? []
  const basePlant = plantEntryOf(group.key)
  const linkedRecipes = recipesUsingCrop(group.key)

  return (
    <section
      className="series-card"
      data-crop-family={group.key}
      data-selected-crop={activeMember.route}
      aria-label={familyLabel}
    >
      <header className="series-header">
        <div className="series-heading">
          <h2 className="series-title">{familyLabel}</h2>
          <span className="series-meta">
            <span>{originLabel}</span>
            <span className="handbook-dot" aria-hidden>·</span>
            <span className="tabular-nums">{t('specimenDays', { count: group.days })}</span>
            <span className="handbook-dot" aria-hidden>·</span>
            <span className="tabular-nums">{t('cropCatalog.harvestCount', { count: group.harvests })}</span>
          </span>
        </div>
        <span className="series-rule" aria-hidden />
        <div className="series-header-actions">
          <span
            className="series-progress tabular-nums"
            data-complete={complete ? 'true' : undefined}
            data-testid={`crop-family-progress-${group.key}`}
          >
            {t('cropCatalog.groupProgress', { owned: ownedInGroup, total: group.members.length })}
          </span>
        </div>
      </header>

      <ul className="series-slot-grid" data-slot-layout="crop">
        {visibleMembers.map(member => {
          const title = specimenName(member.id, language)
          const owned = collection.isOwned(member.route)
          const isSelected = member.route === activeMember.route
          const gradeLabel = member.grade ? t('quality.' + member.grade) : undefined
          const slotLabel = gradeLabel ? `${title} · ${gradeLabel}` : title
          return (
            <li
              key={member.route}
              className="series-slot"
              data-record={member.route}
              data-catalog="plants"
              data-quality={member.grade}
              data-owned={owned ? 'true' : undefined}
              data-selected={isSelected ? 'true' : undefined}
            >
              <div className="series-slot-frame handbook-image" data-quality={member.grade}>
                <button
                  type="button"
                  className="series-slot-art-btn"
                  aria-pressed={isSelected}
                  aria-label={slotLabel}
                  title={slotLabel}
                  data-testid={`crop-slot-select-${member.route}`}
                  onClick={() => setSelectedRoute(member.route)}
                >
                  <span className="handbook-art-stage">
                    <SeriesThumb src={member.image ?? ''} kind="crop" />
                  </span>
                </button>
                {owned && (
                  <span
                    className="crop-slot-owned-mark"
                    aria-hidden="true"
                    data-testid={`crop-slot-owned-mark-${member.route}`}
                  >
                    <Check aria-hidden className="size-2.5" strokeWidth={3} />
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      <div className="crop-card-inspector" data-testid={`crop-card-inspector-${group.key}`}>
        <div className="crop-inspector-head">
          <span className="crop-inspector-title-group">
            {activeMember.grade && <span className="crop-quality-dot" data-quality={activeMember.grade} aria-hidden />}
            <strong className="crop-active-name" data-testid={`crop-card-active-name-${group.key}`}>{activeTitle}</strong>
            <FishOwnedButton
              variant="icon"
              fishName={activeTitle}
              owned={activeOwned}
              prerender={collection.isAuthPrerender}
              loading={collection.isAuthLoading}
              authUnknown={collection.isAuthUnknown}
              onToggle={() => collection.toggleOwned(activeMember.route)}
              testId={`fish-owned-toggle-${activeMember.route}`}
            />
          </span>
          {activeMember.score !== undefined && (
            <span className="crop-inline-score tabular-nums" data-testid={`crop-card-score-${group.key}`}>
              <Heart aria-hidden className="size-3 shrink-0" />
              <span>{t('cropCatalog.score')} +{activeMember.score}</span>
            </span>
          )}
        </div>

        {activeDesc && (
          <p className="crop-active-desc" data-testid={`crop-card-desc-${group.key}`}>{activeDesc}</p>
        )}

        {activeStages.length > 0 && (
          <ol
            className="crop-inline-stages"
            aria-label={t('cropCatalog.growthStages')}
            data-testid={`crop-card-stages-${group.key}`}
          >
            {activeStages.map((stage, index) => (
              <li key={`${activeMember.route}-${stage.kind}`} className="crop-inline-stage-item">
                <div className="crop-inline-stage-chip">
                  <span className="crop-inline-stage-art">
                    <SeriesThumb src={stage.image} kind="crop" />
                  </span>
                  <span className="crop-inline-stage-label">{t('cropCatalog.stageLabels.' + stage.kind)}</span>
                </div>
                {index < activeStages.length - 1 && (
                  <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground/70" />
                )}
              </li>
            ))}
          </ol>
        )}
      </div>

      {(basePlant?.obtain || linkedRecipes.length > 0) && (
        <dl className="series-facts">
          {basePlant?.obtain && (
            <div className="series-fact" data-slot="obtain">
              <dt><Sprout aria-hidden />{t('breeding.cardObtain')}</dt>
              <dd>{t(basePlant.obtain)}</dd>
            </div>
          )}
          {linkedRecipes.length > 0 && (
            <div className="series-fact" data-slot="recipes">
              <dt><CookingPot aria-hidden />{t('usedIn')}</dt>
              <dd><SeriesRecipeLinks matched={linkedRecipes} language={language} familyKey={group.key} /></dd>
            </div>
          )}
        </dl>
      )}
    </section>
  )
}

export function CropFamilyList({
  matchingIds,
  language,
  collection,
  resetKey = '',
}: {
  matchingIds: ReadonlySet<string>
  language: Language
  collection: ReturnType<typeof useCatalogCollection>
  resetKey?: string
}) {
  const visibleGroups = cropFamilies
    .map(group => ({
      group,
      visibleMembers: group.members.filter(member => matchingIds.has(member.route)),
      ownedInGroup: group.members.filter(member => collection.isOwned(member.route)).length,
    }))
    .filter(item => item.visibleMembers.length > 0)
  const paging = useCatalogPagination(visibleGroups, {
    pageSize: 6,
    desktopPageSize: 18,
    resetKey,
  })

  if (!visibleGroups.length) return null

  return (
    <>
      <div className="series-grid" data-series-kind="crop" data-testid="crop-family-list" data-pagination-anchor>
        {paging.visibleItems.map(({ group, visibleMembers, ownedInGroup }) => (
          <CropFamilyCard
            key={group.key}
            group={group}
            visibleMembers={visibleMembers}
            ownedInGroup={ownedInGroup}
            language={language}
            collection={collection}
          />
        ))}
      </div>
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
  )
}

function FlowerFamilyCard({
  group,
  visibleMembers,
  ownedInGroup,
  language,
  collection,
}: {
  group: FlowerFamilyGroup
  visibleMembers: FlowerFamilyMember[]
  ownedInGroup: number
  language: Language
  collection: ReturnType<typeof useCatalogCollection>
}) {
  const { t } = useTranslation()
  const [selectedId, setSelectedId] = useState(visibleMembers[0].id)
  const activeMember = visibleMembers.find(m => m.id === selectedId) ?? visibleMembers[0]
  const visibleIdSet = new Set(visibleMembers.map(m => m.id))

  const speciesTitle = flowerSpeciesLabel(group.species, language)
  const complete = ownedInGroup === group.members.length
  const activeQuality = plantQuality(activeMember.id)
  const activePlans = timelines(activeMember.id)
  const activeOffspringCrosses = offspringOf(activeMember.id)
  const crossKey = (c: Cross) => {
    const [a, b] = c.parents[0] <= c.parents[1] ? c.parents : [c.parents[1], c.parents[0]]
    return `${a}+${b}->${c.result}`
  }
  const seenCardKeys = new Set<string>()
  const uniqueRouteCrosses: Cross[] = []
  for (const plan of activePlans) {
    for (const step of plan) {
      const key = crossKey(step)
      if (!seenCardKeys.has(key)) {
        seenCardKeys.add(key)
        uniqueRouteCrosses.push(step)
      }
    }
  }
  const uniqueOffspringCrosses = activeOffspringCrosses.filter(c => {
    const key = crossKey(c)
    if (seenCardKeys.has(key)) return false
    seenCardKeys.add(key)
    return true
  })
  const otherFamilyCrosses = group.crosses.filter(c => {
    const key = crossKey(c)
    if (seenCardKeys.has(key)) return false
    seenCardKeys.add(key)
    return true
  })
  const showLinearStepNumbers = activePlans.length === 1 && uniqueRouteCrosses.length > 1
  const selectIfVisible = (id: string) => (visibleIdSet.has(id) ? () => setSelectedId(id) : undefined)

  return (
    <section
      className="series-card"
      data-flower-species={group.species}
      data-selected-flower={activeMember.id}
      aria-label={speciesTitle}
    >
      <header className="series-header">
        <div className="series-heading">
          <h2 className="series-title">{speciesTitle}</h2>
          <span className="series-meta">
            <span className="tabular-nums">{t('cropCatalog.cultivarCount', { count: group.members.length })}</span>
            {group.crosses.length > 0 && (
              <>
                <span className="handbook-dot" aria-hidden>·</span>
                <span className="tabular-nums">{t('cropCatalog.crossCount', { count: group.crosses.length })}</span>
              </>
            )}
          </span>
        </div>
        <span className="series-rule" aria-hidden />
        <div className="series-header-actions">
          <span
            className="series-progress tabular-nums"
            data-complete={complete ? 'true' : undefined}
            data-testid={`flower-family-progress-${group.species}`}
          >
            {t('cropCatalog.groupProgress', { owned: ownedInGroup, total: group.members.length })}
          </span>
        </div>
      </header>

      <ul className="series-slot-grid" data-slot-layout="flowers">
        {visibleMembers.map(member => {
          const quality = plantQuality(member.id)
          const owned = collection.isOwned(member.id)
          const isSelected = member.id === activeMember.id
          const art = flowerArt.get(member.id) ?? ''
          const gradeLabel = quality ? t('quality.' + quality) : undefined
          const memberLabel = flowerName(member.id, language)
          return (
            <li
              key={member.id}
              className="series-slot"
              data-record={member.id}
              data-catalog="plants"
              data-quality={quality}
              data-owned={owned ? 'true' : undefined}
              data-selected={isSelected ? 'true' : undefined}
            >
              <div className="series-slot-frame handbook-image" data-quality={quality}>
                <button
                  type="button"
                  className="series-slot-art-btn"
                  aria-pressed={isSelected}
                  aria-label={gradeLabel ? `${memberLabel} · ${gradeLabel}` : memberLabel}
                  data-testid={`flower-slot-select-${member.id}`}
                  onClick={() => setSelectedId(member.id)}
                >
                  <span className="handbook-art-stage">
                    <SeriesThumb src={art} kind="flower" />
                  </span>
                </button>
              </div>
              <button
                type="button"
                className="series-slot-name"
                aria-pressed={isSelected}
                onClick={() => setSelectedId(member.id)}
              >
                {memberLabel}
              </button>
              <div className="series-slot-actions">
                <FishOwnedButton
                  variant="icon"
                  fishName={memberLabel}
                  owned={owned}
                  prerender={collection.isAuthPrerender}
                  loading={collection.isAuthLoading}
                  authUnknown={collection.isAuthUnknown}
                  onToggle={() => collection.toggleOwned(member.id)}
                  testId={`fish-owned-toggle-${member.id}`}
                />
              </div>
            </li>
          )
        })}
      </ul>

      <div className="crop-card-inspector" data-testid={`flower-card-inspector-${group.species}`}>
        <div className="crop-inspector-head">
          <span className="crop-inspector-title-group">
            {activeQuality && <span className="crop-quality-dot" data-quality={activeQuality} aria-hidden />}
            <RouteLink
              to={'plants/' + activeMember.id}
              className="crop-active-name crop-active-name-link"
              data-testid={`flower-card-active-name-${group.species}`}
            >
              {flowerName(activeMember.id, language)}
            </RouteLink>
          </span>
          <span className="flower-inline-method" data-testid={`flower-card-method-${group.species}`}>
            {t('breeding.methods.' + activeMember.method)}
          </span>
        </div>

        <dl className="series-facts series-facts-inline">
          {uniqueRouteCrosses.length > 0 && (
            <div className="series-fact" data-slot="route">
              <dt><Sprout aria-hidden />{t('breeding.cardRoute')}</dt>
              <dd className="series-cross-list" data-testid={`flower-card-routes-${group.species}`}>
                {uniqueRouteCrosses.map((cross, stepIdx) => {
                  const { parents: [a, b], result } = cross
                  const key = crossKey(cross)
                  return (
                    <div key={`route:${key}`} className="series-cross-row" data-cross-key={key}>
                      {showLinearStepNumbers && (
                        <span className="text-xs font-medium tabular-nums text-muted-foreground">
                          {t('breeding.step', { n: stepIdx + 1 })}
                        </span>
                      )}
                      <MiniFlowerChip id={a} language={language} onSelect={selectIfVisible(a)} />
                      {a === b ? (
                        <span className="font-medium tabular-nums text-muted-foreground">×2</span>
                      ) : (
                        <>
                          <span className="text-muted-foreground">+</span>
                          <MiniFlowerChip id={b} language={language} onSelect={selectIfVisible(b)} />
                        </>
                      )}
                      <span className="text-muted-foreground" aria-hidden>→</span>
                      {result === activeMember.id
                        ? <strong className="font-semibold text-foreground">{flowerName(result, language)}</strong>
                        : <MiniFlowerChip id={result} language={language} onSelect={selectIfVisible(result)} />}
                    </div>
                  )
                })}
              </dd>
            </div>
          )}

          {uniqueOffspringCrosses.length > 0 && (
            <div className="series-fact" data-slot="offspring">
              <dt><Leaf aria-hidden />{t('breeding.offspring')}</dt>
              <dd className="series-cross-list" data-testid={`flower-card-offspring-${group.species}`}>
                {uniqueOffspringCrosses.map(cross => {
                  const { parents: [a, b], result } = cross
                  const key = crossKey(cross)
                  return (
                    <div key={`off:${key}`} className="series-cross-row" data-cross-key={key}>
                      {a === activeMember.id
                        ? <strong className="font-semibold text-foreground">{flowerName(a, language)}</strong>
                        : <MiniFlowerChip id={a} language={language} onSelect={selectIfVisible(a)} />}
                      {a === b ? (
                        <span className="font-medium tabular-nums text-muted-foreground">×2</span>
                      ) : (
                        <>
                          <span className="text-muted-foreground">+</span>
                          {b === activeMember.id
                            ? <strong className="font-semibold text-foreground">{flowerName(b, language)}</strong>
                            : <MiniFlowerChip id={b} language={language} onSelect={selectIfVisible(b)} />}
                        </>
                      )}
                      <span className="text-muted-foreground" aria-hidden>→</span>
                      <MiniFlowerChip id={result} language={language} onSelect={selectIfVisible(result)} />
                    </div>
                  )
                })}
              </dd>
            </div>
          )}

          {otherFamilyCrosses.length > 0 && (
            <div className="series-fact" data-slot="family-crosses">
              <dt><Flower2 aria-hidden />{t('breeding.otherCrosses')}</dt>
              <dd className="series-cross-list" data-testid={`flower-card-family-crosses-${group.species}`}>
                {otherFamilyCrosses.map(cross => {
                  const { parents: [a, b], result } = cross
                  const key = crossKey(cross)
                  return (
                    <div key={`fam:${key}`} className="series-cross-row" data-cross-key={key}>
                      <MiniFlowerChip id={a} language={language} onSelect={selectIfVisible(a)} />
                      {a === b ? (
                        <span className="font-medium tabular-nums text-muted-foreground">×2</span>
                      ) : (
                        <>
                          <span className="text-muted-foreground">+</span>
                          <MiniFlowerChip id={b} language={language} onSelect={selectIfVisible(b)} />
                        </>
                      )}
                      <span className="text-muted-foreground" aria-hidden>→</span>
                      <MiniFlowerChip id={result} language={language} onSelect={selectIfVisible(result)} />
                    </div>
                  )
                })}
              </dd>
            </div>
          )}

          {uniqueRouteCrosses.length === 0 && uniqueOffspringCrosses.length === 0 && otherFamilyCrosses.length === 0 && (
            <div className="series-fact" data-slot="route">
              <dt><Sprout aria-hidden />{t('breeding.cardRoute')}</dt>
              <dd className="text-muted-foreground" data-testid={`flower-card-unknown-${group.species}`}>
                {t('breeding.unknown')}
              </dd>
            </div>
          )}
        </dl>
      </div>
    </section>
  )
}

export function FlowerFamilyList({
  matchingIds,
  language,
  collection,
  resetKey = '',
}: {
  matchingIds: ReadonlySet<string>
  language: Language
  collection: ReturnType<typeof useCatalogCollection>
  resetKey?: string
}) {
  const visibleGroups = flowerFamilies
    .map(group => ({
      group,
      visibleMembers: group.members.filter(member => matchingIds.has(member.id)),
      ownedInGroup: group.members.filter(member => collection.isOwned(member.id)).length,
    }))
    .filter(item => item.visibleMembers.length > 0)
  const paging = useCatalogPagination(visibleGroups, {
    pageSize: 6,
    desktopPageSize: 18,
    resetKey,
  })

  if (!visibleGroups.length) return null

  return (
    <>
      <div className="series-grid" data-series-kind="flowers" data-testid="flower-family-list" data-pagination-anchor>
        {paging.visibleItems.map(({ group, visibleMembers, ownedInGroup }) => (
          <FlowerFamilyCard
            key={group.species}
            group={group}
            visibleMembers={visibleMembers}
            ownedInGroup={ownedInGroup}
            language={language}
            collection={collection}
          />
        ))}
      </div>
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
  )
}

export function CropDetailContent({
  specimen,
  language,
}: {
  specimen: PlantSpecimen
  language: Language
}) {
  const { t } = useTranslation()
  const title = specimenName(specimen.id, language)
  const description = specimenDescription(specimen, language)
  const family = specimen.family ? cropFamilyByKey.get(specimen.family) : undefined
  const basePlant = specimen.family ? plantEntryOf(specimen.family) : plantEntryOf(specimen.route)
  const profile = specimen.family ? cropProfile(specimen.family) : cropProfile(specimen.route)
  const dish = profile && recipes.find(r => r.id === profile.recipe)
  const usedRecipes = specimen.family ? recipesUsingCrop(specimen.family) : basePlant ? recipes.filter(r => basePlant.recipes.includes(r.id)) : []

  const facts: [string, React.ReactNode][] = [
    [t('category'), t('kinds.crop')],
    ...(specimen.grade ? [[t('creatureQuality'), t('quality.' + specimen.grade)] as [string, React.ReactNode]] : []),
    ...(specimen.origin ? [[t('cropCatalog.origin'), t('cropCatalog.origins.' + specimen.origin)] as [string, React.ReactNode]] : []),
    ...(specimen.days !== undefined ? [[t('specimenMaturity'), <span key="days" className="tabular-nums">{t('specimenDays', { count: specimen.days })}</span>] as [string, React.ReactNode]] : []),
    ...(specimen.harvests !== undefined ? [[t('cropCatalog.harvests'), <span key="harvests" className="tabular-nums">{t('cropCatalog.harvestCount', { count: specimen.harvests })}</span>] as [string, React.ReactNode]] : []),
    ...(basePlant?.obtain ? [[t('obtain'), t(basePlant.obtain)] as [string, React.ReactNode]] : []),
  ]

  return (
    <>
      <div className="crop-detail-hero">
        <span
          aria-hidden
          data-quality={specimen.grade}
          className="handbook-image crop-detail-portrait relative grid size-28 shrink-0 place-items-center overflow-hidden rounded-xl border border-border/70 p-2.5 text-muted-foreground"
        >
          <span className="handbook-detail-stage">
            <SeriesThumb src={specimen.image ?? ''} kind="crop" />
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="crop-detail-badges">
            {specimen.number && (
              <span className="crop-detail-number tabular-nums" data-testid="crop-detail-number">
                {specimen.number}
              </span>
            )}
            {specimen.grade && (
              <span className="crop-detail-grade-pill" data-quality={specimen.grade}>
                {t('quality.' + specimen.grade)}
              </span>
            )}
            {specimen.score !== undefined && (
              <span className="crop-detail-score tabular-nums" data-testid="crop-detail-score">
                <Heart aria-hidden className="size-3.5 shrink-0" />
                {t('cropCatalog.score')} +{specimen.score}
              </span>
            )}
          </div>
          <h1 className="mt-1.5 text-2xl font-bold">{title}</h1>
          {description && (
            <p className="crop-detail-desc mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground" data-testid="crop-detail-desc">
              {description}
            </p>
          )}
        </div>
      </div>

      <dl className="handbook-detail-table mt-6 max-w-2xl text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="handbook-detail-row">
            <dt className="font-semibold">{label}</dt>
            <dd className="min-w-0">{value}</dd>
          </div>
        ))}
      </dl>

      {specimen.stages && specimen.stages.length > 0 && (
        <section className="mt-6 max-w-2xl" data-testid="crop-growth-stages">
          <h2 className={subheading}>{t('cropCatalog.growthStages')}</h2>
          <ol className="crop-stages-track">
            {specimen.stages.map((stage, index) => (
              <li key={stage.kind} className="crop-stage-item">
                <div className="crop-stage-card">
                  <span className="crop-stage-art">
                    <SeriesThumb src={stage.image} kind="crop" />
                  </span>
                  <span className="crop-stage-label">{t('cropCatalog.stageLabels.' + stage.kind)}</span>
                </div>
                {index < specimen.stages!.length - 1 && (
                  <ChevronRight aria-hidden className="crop-stage-arrow size-4 shrink-0 text-muted-foreground" />
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {family && (
        <section className="mt-6 max-w-3xl" data-testid="crop-family-variants">
          <h2 className={subheading}>{t('cropCatalog.familyMembers')}</h2>
          <ul className="crop-variant-strip">
            {family.members.map(member => {
              const current = member.route === specimen.route
              const label = specimenName(member.id, language)
              return (
                <li key={member.route}>
                  <RouteLink
                    to={'plants/' + member.route}
                    aria-current={current ? 'page' : undefined}
                    className="crop-variant-pill"
                    data-quality={member.grade}
                  >
                    <span className="crop-variant-thumb handbook-image" data-quality={member.grade}>
                      <span className="handbook-art-stage">
                        <SeriesThumb src={member.image ?? ''} kind="crop" />
                      </span>
                    </span>
                    <span className="crop-variant-info">
                      {member.number && <span className="crop-variant-num tabular-nums">{member.number}</span>}
                      <span className="crop-variant-name">{label}</span>
                    </span>
                  </RouteLink>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {profile && dish && specimen.family && (
        <section className="mt-6 max-w-2xl">
          <h2 className={subheading}>{t('cropForms.heading')}</h2>
          <ul className="space-y-3">
            {profile.forms.map((form, i) => (
              <li key={form.item} className="text-sm">
                <strong>{cropLabels(specimen.family!, language)[i]}</strong>
                <p>{t('cropForms.' + form.kind + 'Tip')}</p>
                {form.observation ? (
                  <a className={textLink} href={'https://www.miyoushe.com/planet/article/' + form.observation} target="_blank" rel="noreferrer">
                    {t('cropForms.record')}
                  </a>
                ) : (
                  <p className="text-muted-foreground">{t('cropForms.listed')}</p>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm">
            {t('cropForms.use')} · <RouteLink className={textLink} to={'recipes/' + dish.id}>{nameOf(language, dish.key)}</RouteLink>
          </p>
        </section>
      )}

      {usedRecipes.length > 0 && (
        <section className="mt-6 max-w-2xl">
          <h2 className={subheading}>{t('usedIn')}</h2>
          <ul className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {usedRecipes.map(r => (
              <li key={r.id}>
                <RouteLink to={'recipes/' + r.id} className={textLink}>{nameOf(language, r.key)}</RouteLink>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
