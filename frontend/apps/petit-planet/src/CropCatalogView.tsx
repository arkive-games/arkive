import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronRight, ChevronUp, CookingPot, Flower2, Heart, Leaf, Sprout } from 'lucide-react'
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
  flowers,
  flowerSpeciesLabel,
} from './flowers'
import { cropLabels, cropProfile } from './cropForms'
import type { useCatalogCollection } from './collections'
import { FishOwnedButton } from './FishCollectionView'
import { EntryCorrection } from './EntryCorrection'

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
            <a className={textLink} href={'#recipes/' + r.id}>{nameOf(language, r.key)}</a>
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

function MiniFlowerChip({ id }: { id: string }) {
  const art = flowerArt.get(id)
  const [failed, setFailed] = useState(false)
  const info = flowers.get(id)
  if (!info) return null
  return (
    <a href={'#plants/' + id} className={'inline-flex max-w-full items-center gap-1 align-middle ' + textLink} data-flower={id}>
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
      <span>{info.name}</span>
    </a>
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
  const activeDesc = specimenDescription(activeMember, language)
  const activeStages = activeMember.stages ?? []
  const basePlant = plantEntryOf(group.key)
  const purpleNote = cropProfile(group.key) ? cropLabels(group.key, language) : []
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
        <span
          className="series-progress tabular-nums"
          data-complete={complete ? 'true' : undefined}
          data-testid={`crop-family-progress-${group.key}`}
        >
          {t('cropCatalog.groupProgress', { owned: ownedInGroup, total: group.members.length })}
        </span>
      </header>

      <ul className="series-slot-grid" data-slot-layout="crop">
        {visibleMembers.map(member => {
          const title = specimenName(member.id, language)
          const owned = collection.isOwned(member.route)
          const isSelected = member.route === activeMember.route
          const gradeLabel = member.grade ? t('quality.' + member.grade) : undefined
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
                  aria-label={gradeLabel ? `${title} · ${gradeLabel}` : title}
                  data-testid={`crop-slot-select-${member.route}`}
                  onClick={() => setSelectedRoute(member.route)}
                >
                  <span className="handbook-art-stage">
                    <SeriesThumb src={member.image ?? ''} kind="crop" />
                  </span>
                </button>
                <div className="series-slot-corner-bar">
                  <EntryCorrection section="plants" id={member.route} name={title} variant="slot-corner" />
                  <FishOwnedButton
                    variant="slot"
                    fishName={title}
                    owned={owned}
                    onToggle={() => collection.toggleOwned(member.route)}
                    testId={`fish-owned-toggle-${member.route}`}
                  />
                </div>
              </div>
              <button
                type="button"
                className="series-slot-name"
                aria-pressed={isSelected}
                onClick={() => setSelectedRoute(member.route)}
              >
                {title}
              </button>
            </li>
          )
        })}
      </ul>

      <div className="crop-card-inspector" data-testid={`crop-card-inspector-${group.key}`}>
        <div className="crop-inspector-head">
          <span className="crop-inspector-title-group">
            {activeMember.grade && <span className="crop-quality-dot" data-quality={activeMember.grade} aria-hidden />}
            <strong className="crop-active-name" data-testid={`crop-card-active-name-${group.key}`}>{activeTitle}</strong>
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

      {(basePlant?.obtain || purpleNote.length > 0 || linkedRecipes.length > 0) && (
        <dl className="series-facts">
          {basePlant?.obtain && (
            <div className="series-fact">
              <dt><Sprout aria-hidden />{t('breeding.cardObtain')}</dt>
              <dd>{t(basePlant.obtain)}</dd>
            </div>
          )}
          {purpleNote.length > 0 && (
            <div className="series-fact">
              <dt><Leaf aria-hidden />{t('cropCatalog.purpleFormsShort')}</dt>
              <dd>{purpleNote.join(t('separator'))}</dd>
            </div>
          )}
          {linkedRecipes.length > 0 && (
            <div className="series-fact">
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
}: {
  matchingIds: ReadonlySet<string>
  language: Language
  collection: ReturnType<typeof useCatalogCollection>
}) {
  const visibleGroups = cropFamilies
    .map(group => ({
      group,
      visibleMembers: group.members.filter(member => matchingIds.has(member.route)),
      ownedInGroup: group.members.filter(member => collection.isOwned(member.route)).length,
    }))
    .filter(item => item.visibleMembers.length > 0)

  if (!visibleGroups.length) return null

  return (
    <div className="series-grid" data-series-kind="crop" data-testid="crop-family-list">
      {visibleGroups.map(({ group, visibleMembers, ownedInGroup }) => (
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
  )
}

export function FlowerFamilyList({
  matchingIds,
  language,
  collection,
}: {
  matchingIds: ReadonlySet<string>
  language: Language
  collection: ReturnType<typeof useCatalogCollection>
}) {
  const { t } = useTranslation()

  const visibleGroups = flowerFamilies
    .map(group => ({
      group,
      visibleMembers: group.members.filter(member => matchingIds.has(member.id)),
      ownedInGroup: group.members.filter(member => collection.isOwned(member.id)).length,
    }))
    .filter(item => item.visibleMembers.length > 0)

  if (!visibleGroups.length) return null

  return (
    <div className="series-grid" data-series-kind="flowers" data-testid="flower-family-list">
      {visibleGroups.map(({ group, visibleMembers, ownedInGroup }) => {
        const speciesTitle = flowerSpeciesLabel(group.species, language)
        const complete = ownedInGroup === group.members.length
        const methods = new Set(group.members.map(m => m.method))
        const obtainSummary = methods.has('digPlant') && methods.has('digPlantBreed')
          ? t('cropCatalog.flowerObtainHybrid')
          : [...methods].map(m => t('breeding.methods.' + m)).join(t('separator'))
        const visibleCrosses = group.crosses.filter(c =>
          matchingIds.has(c.result) || matchingIds.has(c.parents[0]) || matchingIds.has(c.parents[1]),
        )

        return (
          <section
            key={group.species}
            className="series-card"
            data-flower-species={group.species}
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
              <span
                className="series-progress tabular-nums"
                data-complete={complete ? 'true' : undefined}
                data-testid={`flower-family-progress-${group.species}`}
              >
                {t('cropCatalog.groupProgress', { owned: ownedInGroup, total: group.members.length })}
              </span>
            </header>

            <ul className="series-slot-grid" data-slot-layout="flowers">
              {visibleMembers.map(member => {
                const quality = plantQuality(member.id)
                const owned = collection.isOwned(member.id)
                const art = flowerArt.get(member.id) ?? ''
                const gradeLabel = quality ? t('quality.' + quality) : undefined
                return (
                  <li
                    key={member.id}
                    className="series-slot"
                    data-record={member.id}
                    data-catalog="plants"
                    data-quality={quality}
                    data-owned={owned ? 'true' : undefined}
                  >
                    <div className="series-slot-frame handbook-image" data-quality={quality}>
                      <a
                        href={'#plants/' + member.id}
                        className="series-slot-art-link"
                        aria-label={gradeLabel ? `${member.name} · ${gradeLabel}` : member.name}
                      >
                        <span className="handbook-art-stage">
                          <SeriesThumb src={art} kind="flower" />
                        </span>
                      </a>
                      <div className="series-slot-corner-bar">
                        <EntryCorrection section="plants" id={member.id} name={member.name} variant="slot-corner" />
                        <FishOwnedButton
                          variant="slot"
                          fishName={member.name}
                          owned={owned}
                          onToggle={() => collection.toggleOwned(member.id)}
                          testId={`fish-owned-toggle-${member.id}`}
                        />
                      </div>
                    </div>
                    <a href={'#plants/' + member.id} className="series-slot-name">{member.name}</a>
                  </li>
                )
              })}
            </ul>

            <dl className="series-facts">
              <div className="series-fact">
                <dt><Leaf aria-hidden />{t('breeding.cardObtain')}</dt>
                <dd>{obtainSummary}</dd>
              </div>
              {visibleCrosses.length > 0 && (
                <div className="series-fact">
                  <dt><Sprout aria-hidden />{t('breeding.cardRoute')}</dt>
                  <dd className="series-cross-list">
                    {visibleCrosses.map(({ parents: [a, b], result }) => (
                      <div key={`${a}:${b}:${result}`} className="series-cross-row">
                        <MiniFlowerChip id={a} />
                        {a === b ? (
                          <span className="font-medium tabular-nums text-muted-foreground">×2</span>
                        ) : (
                          <>
                            <span className="text-muted-foreground">+</span>
                            <MiniFlowerChip id={b} />
                          </>
                        )}
                        <span className="text-muted-foreground" aria-hidden>→</span>
                        <MiniFlowerChip id={result} />
                      </div>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </section>
        )
      })}
    </div>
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

      <dl className="handbook-detail-table mt-6 max-w-2xl divide-y divide-border border-y border-border text-sm">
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
                  <a
                    href={'#plants/' + member.route}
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
                  </a>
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
            {t('cropForms.use')} · <a className={textLink} href={'#recipes/' + dish.id}>{nameOf(language, dish.key)}</a>
          </p>
        </section>
      )}

      {usedRecipes.length > 0 && (
        <section className="mt-6 max-w-2xl">
          <h2 className={subheading}>{t('usedIn')}</h2>
          <ul className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {usedRecipes.map(r => (
              <li key={r.id}>
                <a href={'#recipes/' + r.id} className={textLink}>{nameOf(language, r.key)}</a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
