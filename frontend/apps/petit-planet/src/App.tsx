import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowUp, ArrowUpDown, BookOpen, Bug, CalendarDays, CakeSlice, CloudSun, ChevronDown, ChevronLeft, CookingPot, Fish, Flower2, Gift, Heart, HeartCrack, Leaf, Loader2, MapPin, Package, Ruler, RotateCcw, Shell as ShellIcon, Soup, Sparkles, Sprout, Trees, Users, type LucideIcon } from 'lucide-react'
import { AccountDialog, authStringsFor } from '@gamemap/auth'
import { CatalogFacetGroup, CatalogFacetOption, CatalogFacetTrack, CatalogSearchInput, CatalogSelectedFilters, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Popover, PopoverContent, PopoverTrigger } from '@gamemap/ui'
import { trackPageview } from '@gamemap/map-shell'
import { catalogRows, catalogText, creatureName, creatures, dislikedBy, ingredientImage, ingredientQualityLabel, likedBy, nameOf, neighbors, plantEntryOf, preferenceNotes, recipeCategories, recipes, resolvePublicRoute, type Language, type Recipe, type RecipeFilters, type RecipeSort, type Section } from './data'
import { recipeArtworkQuality } from './artworkQuality'
import { cropGrades, cropOrigins, isPlantCategory, plantQuality, specimenByRoute, specimenDescription, specimenDropName, specimenName, type PlantCategory, type SpecimenDrop } from './specimens'
import { useMemory } from '@gamemap/state-memory'
import { crewPortraits, neighborPortraits, recipeIcons } from './artwork'
import { ChangelogPage } from './ChangelogPage'
import { RedeemCodesPage } from './RedeemCodesPage'
import { Contribution } from './Contribution'
import { RouteLink } from './RouteLink'
import { Shell } from './Shell'
import { navigate, parseLocationSnapshot, readLocationSnapshot, routeHref, subscribeRoute } from './router'
import { applyDocumentSeo, resolveRouteSeo } from './seo'
import { flowerArt, flowerFamilies, flowerName, flowers, flowerSpeciesLabel, offspringOf, parentsOf, timelines } from './flowers'
import { conditionFields, creatureById, groupsFor, isCreatureCategory, optionsFor, term, type Conditions, type CreatureCategory } from './creatures'
import { formatMissingFishText, groupMissingFishByRegion, unownedRows } from './fishCollection'
import { useCatalogCollection, selectCollection } from './collections'
import { EntryCorrection } from './EntryCorrection'
import { FishOwnedButton, FishUnownedControl } from './FishCollectionView'
import { creatureFilterScopes, queryLimit } from './creature-filter-memory'
import { cropLabels, cropProfile, cropsForRecipe } from './cropForms'
import { CropDetailContent, CropFamilyList, FlowerFamilyList } from './CropCatalogView'
import { CatalogPagination } from './CatalogPagination'
import { useCatalogPagination } from './pagination'
import { localById } from './locals'
import { Store, Rocket, Landmark, Radio, ClipboardList } from 'lucide-react'
const crewIcons = { local3: Store, local5: Rocket, local7: Landmark, local16: Radio, local1007: ClipboardList }

type PlantListRoute = 'plants' | 'plants/crop' | 'plants/flowers' | 'plants/scenery' | 'plants/forage'
let lastCreatureListRoute: string | undefined
let lastPlantListRoute: PlantListRoute | undefined
function trackListRoutes(rawRoute: string) {
  const resolved = resolvePublicRoute(rawRoute)
  if (resolved === 'creatures' || resolved === 'creatures/water' || resolved === 'creatures/land' || resolved === 'creatures/coast') {
    lastCreatureListRoute = resolved
  }
  if (resolved === 'plants' || resolved === 'plants/crop' || resolved === 'plants/flowers' || resolved === 'plants/scenery' || resolved === 'plants/forage') {
    lastPlantListRoute = resolved
  }
}
trackListRoutes(parseLocationSnapshot(readLocationSnapshot()).route)
const creatureCategoryIcon: Record<CreatureCategory, LucideIcon> = { water: Fish, land: Bug, coast: ShellIcon }
const plantCategoryIcon: Record<PlantCategory, LucideIcon> = { crop: Sprout, flowers: Flower2, scenery: Trees, forage: Leaf }
const textLink = 'font-medium text-[var(--arkive-nav-active)] underline decoration-[var(--arkive-nav-active)]/35 underline-offset-2 transition-colors hover:decoration-current focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring'
const subheading = 'mb-3 text-base font-semibold'
const facetKeys = {
  neighbors: ['taffehT31', 'hexiaH83', 'hexiaH84', 'starfolk'],
  recipes: recipeCategories,
  plants: ['crop', 'flowers', 'scenery', 'forage'],
  creatures: ['water', 'land', 'coast'],
} as const
const recipeCookwares = ['blender', 'oven', 'pot', 'any'] as const
const recipeDifficulties = ['simple', 'signature', 'banquet', 'special'] as const
const sortFields = ['default', 'quality', 'stamina'] as const
const cookingMethod = { pot: 'methodPot', oven: 'methodOven', blender: 'methodBlender', any: 'methodAny' } as const
const conditionLabel = { quality: 'creatureQuality', region: 'creatureRegion', habitat: 'creatureHabitat', season: 'creatureSeason', activeTime: 'creatureTime', weather: 'creatureWeather' } as const
const initialRecipeFilter: RecipeFilters = { cookware: '', difficulty: '', hasEffect: false, sort: 'default' }
const initialCropFilter = { origin: '', grade: '' }
const initialFilter = { query: '', kind: '', missingOnly: false, flowerSpecies: '', conditions: {} as Conditions, recipe: initialRecipeFilter, crop: initialCropFilter }
type Filter = typeof initialFilter

function plantCategoryOfId(id: string): PlantCategory | undefined {
  if (flowers.has(id)) return 'flowers'
  const spec = specimenByRoute.get(id)
  if (spec) return spec.kind
  return plantEntryOf(id)?.plant
}

function CatalogImage({ src, icon: Icon, large = false, quality, missingPortrait }: { quality?: string; src: string; icon: LucideIcon; large?: boolean; missingPortrait?: boolean }) {
  const [failed, setFailed] = useState(false)
  const { t } = useTranslation()
  const fallback = missingPortrait ? <span className="text-center text-xs text-muted-foreground">{t('portraitMissing')}</span> : <Icon className="size-6" strokeWidth={1.5} />
  if (large) {
    return <span aria-hidden data-quality={quality} className="handbook-image handbook-detail-medallion relative grid size-24 shrink-0 place-items-center overflow-hidden p-2 text-muted-foreground">
      <span className="handbook-detail-stage">{failed || !src ? fallback
        : <img src={import.meta.env.BASE_URL + src.slice(1)} alt=""
            className="size-full object-contain"
            referrerPolicy="no-referrer" decoding="async" onError={() => setFailed(true)} />}</span>
    </span>
  }
  return <div
    className="handbook-art handbook-image"
    data-quality={quality}
  >
    <span aria-hidden className="handbook-art-stage">
      {failed || !src ? fallback
        : <img src={import.meta.env.BASE_URL + src.slice(1)} alt=""
            className="size-full object-contain"
            referrerPolicy="no-referrer" decoding="async" onError={() => setFailed(true)} />}
    </span>
  </div>
}

function FlowerIcon({ id, compact = false }: { id: string; compact?: boolean }) {
  const art = flowerArt.get(id)
  const [failedPath, setFailedPath] = useState<string>()
  if (!art || art === failedPath) return null
  return <img src={import.meta.env.BASE_URL + art.slice(1)} alt="" decoding="async" loading="lazy"
    className={compact ? 'size-5 shrink-0 object-contain' : 'size-6 shrink-0 object-contain'}
    onError={() => setFailedPath(art)} />
}

function FlowerLabel({ id, language, compact = false }: { id: string; language: Language; compact?: boolean }) {
  return <span className="inline-flex max-w-full items-center gap-1 align-middle" data-flower={id}>
    <FlowerIcon id={id} compact={compact} /><span>{flowerName(id, language)}</span>
  </span>
}

function PhraseList({ items }: { items: (string | false | undefined)[] }) {
  const parts = items.filter((item): item is string => Boolean(item))
  return <>{parts.map((part, index) => (
    <span key={`${index}-${part}`} className="handbook-phrase">
      {part}{index < parts.length - 1 && <span className="handbook-dot" aria-hidden>{'\u00a0· '}</span>}
    </span>
  ))}</>
}

function FacetLabel({ label, count }: { label: string; count: number }) {
  return (
    <span className="handbook-facet-label" data-zero={count === 0 ? 'true' : undefined}>
      <span className="handbook-facet-text">{label}</span>
      <span className="handbook-facet-count" data-facet-count={count}>{count}</span>
    </span>
  )
}

function filterCropRows(
  rows: ReturnType<typeof catalogRows>,
  origin: string,
  grade: string,
) {
  if (!origin && !grade) return rows
  return rows.filter(row => {
    const spec = specimenByRoute.get(row.id)
    if (!spec) return false
    if (origin && spec.origin !== origin) return false
    if (grade && spec.grade !== grade) return false
    return true
  })
}

function CatalogList({ section, creatureCategory, plantCategory, language, filter, onChange, collection }: {
  section: Section; creatureCategory?: CreatureCategory; plantCategory?: PlantCategory; language: Language; filter: Filter; onChange: (f: Filter) => void
  collection: ReturnType<typeof useCatalogCollection>
}) {
  const { t } = useTranslation()
  const isWaterSection = section === 'creatures' && creatureCategory === 'water'
  const isCropView = section === 'plants' && plantCategory === 'crop'
  const isFlowerView = section === 'plants' && plantCategory === 'flowers'
  const missingOnly = section !== 'neighbors' && filter.missingOnly
  const effectiveKind = section === 'creatures' && creatureCategory
    ? creatureCategory
    : section === 'plants' && plantCategory
      ? plantCategory
      : filter.kind
  const baseMatchingRows = catalogRows(section, language, filter.query, effectiveKind, filter.conditions, filter.recipe)
  const matchingRows = isCropView
    ? filterCropRows(baseMatchingRows, filter.crop.origin, filter.crop.grade)
    : isFlowerView && filter.flowerSpecies
      ? baseMatchingRows.filter(row => flowers.get(row.id)?.species === filter.flowerSpecies)
      : baseMatchingRows
  const missingRows = section !== 'neighbors' ? unownedRows(matchingRows, collection.ownedSet) : []
  const rows = missingOnly ? missingRows : matchingRows
  const allRows = catalogRows(section, language, '', section === 'creatures' && creatureCategory ? creatureCategory : section === 'plants' && plantCategory ? plantCategory : '')
  const creatureGroups = useMemo(
    () => (section === 'creatures' && creatureCategory ? groupsFor(creatureCategory) : []),
    [section, creatureCategory],
  )
  const clearCreatureFilters = () => onChange({ ...filter, kind: '', conditions: {}, missingOnly: false })
  const hasConditions = section === 'creatures' && Object.values(filter.conditions).some(Boolean)
  const hasRecipeFilters = section === 'recipes' && Boolean(filter.kind || filter.recipe.cookware || filter.recipe.difficulty || filter.recipe.hasEffect)
  const hasCropFilters = isCropView && Boolean(filter.crop.origin || filter.crop.grade)
  const hasFlowerFilters = isFlowerView && Boolean(filter.flowerSpecies)
  const hasQuery = filter.query.trim().length > 0
  const recipeSort = filter.recipe.sort ?? 'default'

  // Disjunctive cross-facet counts: every option shows the exact number of matching entries
  // under the current search query and all other active facet dimensions.
  const facetCounts = useMemo(() => {
    const count = (list: ReturnType<typeof catalogRows>) => missingOnly ? unownedRows(list, collection.allOwned).length : list.length
    const countCreatureRows = (query: string, kind: string, conditions: Conditions) => {
      const matched = catalogRows('creatures', language, query, kind, conditions)
      return count(matched)
    }
    const queryAll = section === 'creatures'
      ? count(catalogRows('creatures', language, filter.query, effectiveKind, {}))
      : section === 'plants' && plantCategory
        ? count(catalogRows('plants', language, filter.query, plantCategory))
        : count(catalogRows(section, language, filter.query, '', {}, { ...initialRecipeFilter, sort: recipeSort }))

    if (section === 'creatures') {
      const kind: Record<string, number> = {}
      if (!creatureCategory) {
        for (const key of facetKeys.creatures) {
          kind[key] = countCreatureRows(filter.query, key, filter.conditions)
        }
      }
      const groups: Record<string, number> = {}
      for (const groupKey of creatureGroups) {
        groups[groupKey] = countCreatureRows(filter.query, effectiveKind, { ...filter.conditions, group: groupKey })
      }
      const conditions: Record<string, Record<string, number>> = {}
      for (const field of conditionFields) {
        const counts: Record<string, number> = {}
        for (const key of optionsFor(field, creatureCategory)) {
          counts[key] = countCreatureRows(filter.query, effectiveKind, { ...filter.conditions, [field]: key })
        }
        conditions[field] = counts
      }
      return { all: queryAll, kind, groups, cookware: {} as Record<string, number>, difficulty: {} as Record<string, number>, hasEffect: 0, conditions, cropOrigins: {} as Record<string, number>, cropGrades: {} as Record<string, number>, flowerSpecies: {} as Record<string, number> }
    }
    if (section === 'recipes') {
      const kind: Record<string, number> = {}
      for (const key of facetKeys.recipes) {
        kind[key] = count(catalogRows('recipes', language, filter.query, key, {}, filter.recipe))
      }
      const cookware: Record<string, number> = {}
      for (const key of recipeCookwares) {
        cookware[key] = count(catalogRows('recipes', language, filter.query, filter.kind, {}, { ...filter.recipe, cookware: key }))
      }
      const difficulty: Record<string, number> = {}
      for (const key of recipeDifficulties) {
        difficulty[key] = count(catalogRows('recipes', language, filter.query, filter.kind, {}, { ...filter.recipe, difficulty: key }))
      }
      const hasEffect = count(catalogRows('recipes', language, filter.query, filter.kind, {}, { ...filter.recipe, hasEffect: true }))
      return { all: queryAll, kind, groups: {} as Record<string, number>, cookware, difficulty, hasEffect, conditions: {} as Record<string, Record<string, number>>, cropOrigins: {} as Record<string, number>, cropGrades: {} as Record<string, number>, flowerSpecies: {} as Record<string, number> }
    }
    if (isCropView) {
      const baseCrops = catalogRows('plants', language, filter.query, 'crop')
      const originCounts: Record<string, number> = {}
      for (const origin of cropOrigins) {
        originCounts[origin] = count(filterCropRows(baseCrops, origin, filter.crop.grade))
      }
      const gradeCounts: Record<string, number> = {}
      for (const grade of cropGrades) {
        gradeCounts[grade] = count(filterCropRows(baseCrops, filter.crop.origin, grade))
      }
      return { all: queryAll, kind: {} as Record<string, number>, groups: {} as Record<string, number>, cookware: {} as Record<string, number>, difficulty: {} as Record<string, number>, hasEffect: 0, conditions: {} as Record<string, Record<string, number>>, cropOrigins: originCounts, cropGrades: gradeCounts, flowerSpecies: {} as Record<string, number> }
    }
    if (isFlowerView) {
      const baseFlowers = catalogRows('plants', language, filter.query, 'flowers')
      const speciesCounts: Record<string, number> = {}
      for (const group of flowerFamilies) {
        speciesCounts[group.species] = count(baseFlowers.filter(row => flowers.get(row.id)?.species === group.species))
      }
      return { all: queryAll, kind: {} as Record<string, number>, groups: {} as Record<string, number>, cookware: {} as Record<string, number>, difficulty: {} as Record<string, number>, hasEffect: 0, conditions: {} as Record<string, Record<string, number>>, cropOrigins: {} as Record<string, number>, cropGrades: {} as Record<string, number>, flowerSpecies: speciesCounts }
    }
    const kind: Record<string, number> = {}
    for (const key of facetKeys[section]) {
      kind[key] = count(catalogRows(section, language, filter.query, key))
    }
    return { all: queryAll, kind, groups: {} as Record<string, number>, cookware: {} as Record<string, number>, difficulty: {} as Record<string, number>, hasEffect: 0, conditions: {} as Record<string, Record<string, number>>, cropOrigins: {} as Record<string, number>, cropGrades: {} as Record<string, number>, flowerSpecies: {} as Record<string, number> }
  }, [section, creatureCategory, plantCategory, isCropView, isFlowerView, creatureGroups, effectiveKind, missingOnly, collection.allOwned, language, filter.query, filter.kind, filter.conditions, filter.recipe, filter.crop, recipeSort])

  const creatureChoices = section === 'creatures' ? [
    ...(missingOnly ? [{ key: 'missing', label: t('fishCollection.missing'), onRemove: () => onChange({ ...filter, missingOnly: false }) }] : []),
    ...(!creatureCategory && filter.kind ? [{
      key: `kind-${filter.kind}`,
      label: t('kinds.' + filter.kind),
      onRemove: () => onChange({ ...filter, kind: '' }),
    }] : []),
    ...(filter.conditions.group ? [{
      key: `group-${filter.conditions.group}`,
      label: term(language, filter.conditions.group),
      onRemove: () => onChange({ ...filter, conditions: { ...filter.conditions, group: '' } }),
    }] : []),
    ...conditionFields.flatMap(field => {
      const value = filter.conditions[field]
      if (!value) return []
      return [{
        key: `${field}-${value}`,
        label: term(language, value),
        onRemove: () => onChange({ ...filter, conditions: { ...filter.conditions, [field]: '' } }),
      }]
    }),
  ] : []
  const SortIcon = recipeSort === 'default' ? ArrowUpDown : recipeSort.endsWith('Asc') ? ArrowUp : ArrowDown
  const sortField = sortFields.find(field => recipeSort.startsWith(field)) ?? 'default'
  const recipeChoices = section === 'recipes' ? [
    ...(missingOnly ? [{ key: 'missing', label: t('fishCollection.missing'), onRemove: () => onChange({ ...filter, missingOnly: false }) }] : []),
    ...(filter.kind ? [{
      key: `kind-${filter.kind}`,
      label: t('kinds.' + filter.kind),
      onRemove: () => onChange({ ...filter, kind: '' }),
    }] : []),
    ...(filter.recipe.cookware ? [{
      key: `cookware-${filter.recipe.cookware}`,
      label: nameOf(language, filter.recipe.cookware),
      onRemove: () => onChange({ ...filter, recipe: { ...filter.recipe, cookware: '' } }),
    }] : []),
    ...(filter.recipe.difficulty ? [{
      key: `difficulty-${filter.recipe.difficulty}`,
      label: t('difficulties.' + filter.recipe.difficulty),
      onRemove: () => onChange({ ...filter, recipe: { ...filter.recipe, difficulty: '' } }),
    }] : []),
    ...(filter.recipe.hasEffect ? [{
      key: 'effect-only',
      label: t('hasEffect'),
      onRemove: () => onChange({ ...filter, recipe: { ...filter.recipe, hasEffect: false } }),
    }] : []),
  ] : []
  const cropChoices = isCropView ? [
    ...(missingOnly ? [{ key: 'missing', label: t('fishCollection.missing'), onRemove: () => onChange({ ...filter, missingOnly: false }) }] : []),
    ...(filter.crop.origin ? [{
      key: `origin-${filter.crop.origin}`,
      label: t('cropCatalog.origins.' + filter.crop.origin),
      onRemove: () => onChange({ ...filter, crop: { ...filter.crop, origin: '' } }),
    }] : []),
    ...(filter.crop.grade ? [{
      key: `grade-${filter.crop.grade}`,
      label: t('quality.' + filter.crop.grade),
      onRemove: () => onChange({ ...filter, crop: { ...filter.crop, grade: '' } }),
    }] : []),
  ] : []
  const flowerChoices = isFlowerView ? [
    ...(missingOnly ? [{ key: 'missing', label: t('fishCollection.missing'), onRemove: () => onChange({ ...filter, missingOnly: false }) }] : []),
    ...(filter.flowerSpecies ? [{
      key: `species-${filter.flowerSpecies}`,
      label: flowerSpeciesLabel(filter.flowerSpecies, language),
      onRemove: () => onChange({ ...filter, flowerSpecies: '' }),
    }] : []),
  ] : []
  const multiChoices = section === 'creatures' ? creatureChoices : section === 'recipes' ? recipeChoices : isCropView ? cropChoices : flowerChoices
  const searchKey = section === 'creatures' && creatureCategory
    ? creatureCategory
    : section === 'plants' && plantCategory
      ? plantCategory
      : section
  const searchControl = <CatalogSearchInput aria-label={t('search.' + searchKey)} placeholder={t('search.' + searchKey)}
    maxLength={section === 'creatures' ? queryLimit : undefined}
    submitLabel={t('submit')} clearLabel={t('clearSearch')} onClear={() => onChange({ ...filter, query: '' })}
    value={filter.query} onChange={e => onChange({ ...filter, query: e.target.value })} />
  const scopeName = collection.selection === 'allCreatures' ? t('sections.creatures')
    : collection.selection === 'allPlants' ? t('collectionAllPlants')
    : collection.selection === 'plants' ? t('collectionNonFlowers')
    : collection.selection === 'recipes' ? t('sections.recipes')
    : t('kinds.' + collection.selection)
  const collectionControl = section !== 'neighbors' && <FishUnownedControl
    scopeLabel={scopeName} key={collection.selection} active={missingOnly} label={<FacetLabel label={t('fishCollection.missing')} count={missingRows.length} />}
    owned={collection.ownedCount} total={collection.totalCount} canCopy={missingRows.length > 0} isAccount={!collection.isGuest}
    syncStatus={collection.syncStatus} hasPendingChanges={collection.hasPendingChanges}
    onToggleActive={() => onChange({ ...filter, missingOnly: !filter.missingOnly })}
    onReset={collection.resetOwned}
    getCopyText={() => isWaterSection
      ? formatMissingFishText(groupMissingFishByRegion(missingRows.map(row => creatureById.get(row.id)!), language), language)
      : missingRows.map(row => row.title).join('\n')} />

  const pageHeading = section === 'creatures' && creatureCategory
    ? t('kinds.' + creatureCategory)
    : section === 'plants' && plantCategory
      ? t('kinds.' + plantCategory)
      : t('sections.' + section)

  const matchingRowIdSet = useMemo(() => new Set(rows.map(r => r.id)), [rows])
  const paginationResetKey = useMemo(
    () => JSON.stringify([
      section,
      creatureCategory ?? '',
      plantCategory ?? '',
      filter.query,
      filter.kind,
      filter.missingOnly,
      filter.flowerSpecies,
      filter.conditions,
      filter.recipe,
      filter.crop,
    ]),
    [
      section,
      creatureCategory,
      plantCategory,
      filter.query,
      filter.kind,
      filter.missingOnly,
      filter.flowerSpecies,
      filter.conditions,
      filter.recipe,
      filter.crop,
    ],
  )
  const paging = useCatalogPagination(rows, {
    pageSize: 24,
    desktopPageSize: 60,
    resetKey: paginationResetKey,
  })

  return <>
    <h1 className="mb-4 text-2xl font-bold lg:sr-only">{pageHeading}</h1>
    {section === 'creatures' ? <div className="handbook-tools mb-4 space-y-2.5" data-section="creatures" data-testid="creature-filter-toolbar">
      <div className="recipe-toolbar-row">
        <CatalogFacetTrack className="handbook-track">
          <CatalogFacetOption inline active={(Boolean(creatureCategory) || !filter.kind) && !hasConditions && !missingOnly} testId="creature-filter-all"
            label={<FacetLabel label={t('all')} count={facetCounts.all} />}
            onClick={clearCreatureFilters} />
          {!creatureCategory && <CatalogFacetGroup label={t('category')} count={Number(Boolean(filter.kind))} testId="creature-filter-category">
            {facetKeys.creatures.map(key => <CatalogFacetOption key={key} active={filter.kind === key}
              testId={`creature-category-${key}`} label={<FacetLabel label={t('kinds.' + key)} count={facetCounts.kind[key] ?? 0} />}
              onClick={() => { navigate('creatures/' + key) }} />)}
          </CatalogFacetGroup>}
          {creatureGroups.length > 0 && <CatalogFacetGroup label={t('category')} count={Number(Boolean(filter.conditions.group))} testId="creature-filter-category">
            {creatureGroups.map(key => <CatalogFacetOption key={key} active={filter.conditions.group === key}
              testId={`creature-group-${key}`} label={<FacetLabel label={term(language, key)} count={facetCounts.groups[key] ?? 0} />}
              onClick={() => onChange({ ...filter, conditions: { ...filter.conditions, group: filter.conditions.group === key ? '' : key } })} />)}
          </CatalogFacetGroup>}
          {conditionFields.map(field => {
            const activeValue = filter.conditions[field] ?? ''
            return <CatalogFacetGroup key={field} label={t(conditionLabel[field])} count={Number(Boolean(activeValue))} testId={`creature-filter-${field}`}>
              {optionsFor(field, creatureCategory).map(key => <CatalogFacetOption key={key} active={activeValue === key}
                testId={`creature-${field}-${key}`} label={<FacetLabel label={term(language, key)} count={facetCounts.conditions[field]?.[key] ?? 0} />}
                onClick={() => onChange({ ...filter, conditions: { ...filter.conditions, [field]: activeValue === key ? '' : key } })} />)}
            </CatalogFacetGroup>
          })}
          {collectionControl}
        </CatalogFacetTrack>
        {searchControl}
      </div>
      <CatalogSelectedFilters label={t('filters')} clearLabel={t('reset')} choices={creatureChoices}
        onClear={() => onChange(initialFilter)} />
        {!creatureChoices.length && !!filter.query && <button type="button"
          data-testid="creature-reset-filters" onClick={() => onChange(initialFilter)}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring md:min-h-9">
          <RotateCcw className="size-4" aria-hidden />{t('reset')}
        </button>}
    </div> : section === 'recipes' ? <div className="handbook-tools recipe-tools" data-section="recipes" data-testid="recipe-filter-toolbar">
      <div className="recipe-toolbar-row">
        <CatalogFacetTrack className="handbook-track">
          <CatalogFacetOption inline active={!hasRecipeFilters && !missingOnly} testId="recipe-filter-all"
            label={<FacetLabel label={t('all')} count={facetCounts.all} />}
            onClick={() => onChange({ ...filter, kind: '', missingOnly: false, recipe: { ...initialRecipeFilter, sort: recipeSort } })} />
          {[
            { id: 'category', label: t('category'), options: facetKeys.recipes.map(key => ({ key, label: t('kinds.' + key), count: facetCounts.kind[key] ?? 0, active: filter.kind === key,
              toggle: () => onChange({ ...filter, kind: filter.kind === key ? '' : key }) })) },
            { id: 'cookware', label: t('cookware'), options: recipeCookwares.map(key => ({ key, label: nameOf(language, key), count: facetCounts.cookware[key] ?? 0, active: filter.recipe.cookware === key,
              toggle: () => onChange({ ...filter, recipe: { ...filter.recipe, cookware: filter.recipe.cookware === key ? '' : key } }) })) },
            { id: 'difficulty', label: t('difficultyLabel'), options: recipeDifficulties.map(key => ({ key, label: t('difficulties.' + key), count: facetCounts.difficulty[key] ?? 0, active: filter.recipe.difficulty === key,
              toggle: () => onChange({ ...filter, recipe: { ...filter.recipe, difficulty: filter.recipe.difficulty === key ? '' : key } }) })) },
          ].map(group => <CatalogFacetGroup key={group.id} label={group.label} testId={`recipe-filter-${group.id}`}
            count={Number(group.options.some(option => option.active))}>
            {group.options.map(option => <CatalogFacetOption key={option.key} active={option.active}
              label={<FacetLabel label={option.label} count={option.count} />}
              testId={`recipe-${group.id}-${option.key}`} onClick={option.toggle} />)}
          </CatalogFacetGroup>)}
          <CatalogFacetOption inline active={Boolean(filter.recipe.hasEffect)} testId="recipe-filter-effect"
            label={<FacetLabel label={t('hasEffect')} count={facetCounts.hasEffect} />}
            onClick={() => onChange({ ...filter, recipe: { ...filter.recipe, hasEffect: !filter.recipe.hasEffect } })} />
          {collectionControl}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild><button type="button" className="recipe-sort" data-testid="recipe-result-sort"
              aria-label={t('sortLabel') + ': ' + t('sorts.' + recipeSort)} title={t('sortLabel') + ': ' + t('sorts.' + recipeSort)}>
              <SortIcon aria-hidden /><span>{sortField === 'default' ? t('sortLabel') : t('sortFields.' + sortField)}</span>
            </button></DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="recipe-sort-menu" aria-label={t('sortLabel')}>
              {sortFields.map(field => {
                const next: RecipeSort = field === 'default' ? 'default' : recipeSort === field + 'Asc' ? `${field}Desc` : `${field}Asc`
                return <DropdownMenuItem key={field} data-current={sortField === field} aria-label={t('sorts.' + next)}
                  onSelect={() => onChange({ ...filter, recipe: { ...filter.recipe, sort: next } })}>
                  {t('sortFields.' + field)}{sortField === field && field !== 'default' && <SortIcon aria-hidden />}
                </DropdownMenuItem>
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </CatalogFacetTrack>
        {searchControl}
      </div>
      <CatalogSelectedFilters label={t('filters')} clearLabel={t('reset')} choices={recipeChoices}
        onClear={() => onChange({ ...filter, kind: '', missingOnly: false, recipe: { ...initialRecipeFilter, sort: recipeSort } })} />
    </div> : isCropView ? <div className="handbook-tools mb-4 space-y-2.5" data-section="plants" data-testid="crop-filter-toolbar">
      <div className="recipe-toolbar-row">
        <CatalogFacetTrack className="handbook-track">
          <CatalogFacetOption inline active={!hasCropFilters && !missingOnly} testId="crop-filter-all"
            label={<FacetLabel label={t('all')} count={facetCounts.all} />}
            onClick={() => onChange({ ...filter, missingOnly: false, crop: initialCropFilter })} />
          <CatalogFacetGroup label={t('cropCatalog.origin')} count={Number(Boolean(filter.crop.origin))} testId="crop-filter-origin">
            {cropOrigins.map(origin => <CatalogFacetOption key={origin} active={filter.crop.origin === origin}
              testId={`crop-origin-${origin}`} label={<FacetLabel label={t('cropCatalog.origins.' + origin)} count={facetCounts.cropOrigins[origin] ?? 0} />}
              onClick={() => onChange({ ...filter, crop: { ...filter.crop, origin: filter.crop.origin === origin ? '' : origin } })} />)}
          </CatalogFacetGroup>
          <CatalogFacetGroup label={t('creatureQuality')} count={Number(Boolean(filter.crop.grade))} testId="crop-filter-grade">
            {cropGrades.map(grade => <CatalogFacetOption key={grade} active={filter.crop.grade === grade}
              testId={`crop-grade-${grade}`} label={<FacetLabel label={t('quality.' + grade)} count={facetCounts.cropGrades[grade] ?? 0} />}
              onClick={() => onChange({ ...filter, crop: { ...filter.crop, grade: filter.crop.grade === grade ? '' : grade } })} />)}
          </CatalogFacetGroup>
          {collectionControl}
        </CatalogFacetTrack>
        {searchControl}
      </div>
      <CatalogSelectedFilters label={t('filters')} clearLabel={t('reset')} choices={cropChoices}
        onClear={() => onChange({ ...filter, missingOnly: false, crop: initialCropFilter })} />
    </div> : isFlowerView ? <div className="handbook-tools mb-4 space-y-2.5" data-section="plants" data-testid="flower-filter-toolbar">
      <div className="recipe-toolbar-row">
        <CatalogFacetTrack className="handbook-track">
          <CatalogFacetOption inline active={!hasFlowerFilters && !missingOnly} testId="flower-filter-all"
            label={<FacetLabel label={t('all')} count={facetCounts.all} />}
            onClick={() => onChange({ ...filter, flowerSpecies: '', missingOnly: false })} />
          <CatalogFacetGroup label={t('cropCatalog.flowerSpecies')} count={Number(Boolean(filter.flowerSpecies))} testId="flower-filter-species">
            {flowerFamilies.map(group => <CatalogFacetOption key={group.species} active={filter.flowerSpecies === group.species}
              testId={`flower-species-${group.species}`} label={<FacetLabel label={flowerSpeciesLabel(group.species, language)} count={facetCounts.flowerSpecies[group.species] ?? 0} />}
              onClick={() => onChange({ ...filter, flowerSpecies: filter.flowerSpecies === group.species ? '' : group.species })} />)}
          </CatalogFacetGroup>
          {collectionControl}
        </CatalogFacetTrack>
        {searchControl}
      </div>
      <CatalogSelectedFilters label={t('filters')} clearLabel={t('reset')} choices={flowerChoices}
        onClear={() => onChange({ ...filter, flowerSpecies: '', missingOnly: false })} />
    </div> : section === 'plants' && plantCategory ? <div className="handbook-tools recipe-toolbar-row mb-4" data-section="plants" data-testid={`plant-filter-toolbar-${plantCategory}`}>
      <CatalogFacetTrack className="handbook-track">
        <CatalogFacetOption inline active={!missingOnly} testId={`plants-filter-${plantCategory}-all`}
          label={<FacetLabel label={t('all')} count={facetCounts.all} />}
          onClick={() => onChange({ ...filter, missingOnly: false })} />
        {collectionControl}
      </CatalogFacetTrack>
      {searchControl}
    </div> : <div className="handbook-tools recipe-toolbar-row mb-4" data-section={section} role="group" aria-label={t('category')}>
      <CatalogFacetTrack className="handbook-track">{['', ...facetKeys[section]].map(key =>
        <CatalogFacetOption key={key} inline active={filter.kind === key && !missingOnly}
          testId={`${section}-filter-${key || 'all'}`}
          label={<FacetLabel label={key ? t('kinds.' + key) : t('all')} count={key ? (facetCounts.kind[key] ?? 0) : facetCounts.all} />}
          onClick={() => {
            if (section === 'plants' && key) {
              navigate('plants/' + key)
            } else {
              onChange({ ...filter, kind: key === filter.kind ? '' : key, missingOnly: false })
            }
          }} />)}{collectionControl}</CatalogFacetTrack>
      {searchControl}
    </div>}
    {!rows.length && (hasQuery || hasConditions || hasRecipeFilters || hasCropFilters || hasFlowerFilters || missingOnly) && <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
      <p role="status">{t(missingOnly ? collection.missingCount === 0 ? 'fishCollection.allCollectedTitle' : 'fishCollection.filteredEmpty' : 'empty')}</p>
      {hasQuery && <button type="button" className={textLink}
        onClick={() => onChange(multiChoices.length || !allRows.length || !filter.kind ? { ...filter, query: '' } : initialFilter)}>
        {multiChoices.length || !allRows.length || !filter.kind ? t('clearSearch') : t('reset')}
      </button>}
    </div>}
    {isCropView ? <>
      <CropFamilyList matchingIds={matchingRowIdSet} language={language} collection={collection} resetKey={paginationResetKey} />
      <div className="mt-4 max-w-md"><Contribution section="plants" categories={facetKeys.plants} current="crop" entries={allRows} /></div>
    </> : isFlowerView ? <>
      <FlowerFamilyList matchingIds={matchingRowIdSet} language={language} collection={collection} resetKey={paginationResetKey} />
      <div className="mt-4 max-w-md"><Contribution section="plants" categories={facetKeys.plants} current="flowers" entries={allRows} /></div>
    </> : <>
      <ul className="handbook-grid" data-section={section} data-pagination-anchor>
        {paging.visibleItems.map(row => renderCatalogCard(
          row,
          section,
          language,
          section !== 'neighbors' ? { owned: collection.isOwned(row.id), prerender: collection.isAuthPrerender, loading: collection.isAuthLoading, authUnknown: collection.isAuthUnknown, onToggleOwned: () => collection.toggleOwned(row.id) } : undefined,
        ))}
        {paging.page === paging.pageCount && (
          <li className="handbook-contribute-slot min-w-0"><Contribution section={section} categories={facetKeys[section]} current={effectiveKind} entries={allRows}/></li>
        )}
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
    </>}
  </>
}

function renderCatalogCard(
  row: ReturnType<typeof catalogRows>[number],
  section: Section,
  language: Language,
  ownership?: { owned: boolean; prerender?: boolean; loading?: boolean; authUnknown?: boolean; onToggleOwned: () => void },
) {
  return <CatalogCardEntry key={section + ':' + row.id} row={row} section={section} language={language} ownership={ownership} />
}

function CatalogCardEntry({ row, section, language, ownership }: {
  row: ReturnType<typeof catalogRows>[number]; section: Section; language: Language
  ownership?: { owned: boolean; prerender?: boolean; loading?: boolean; authUnknown?: boolean; onToggleOwned: () => void }
}) {
  const { t } = useTranslation()
  const props = { row, section, ownership }
  if (section === 'neighbors') {
    const local = localById.get(row.id)
    if (local) return <HandbookCard {...props} icon={crewIcons[local.key]} badge={<CardBadge>{t('kinds.starfolk')}</CardBadge>} submeta={<Birthday neighbor={local} language={language} />}>
      <CardField slot="role" icon={Users} label={t('localRole')}>{t('localRoles.' + local.key)}</CardField>
      {'place' in local && <CardField slot="place" icon={MapPin} label={t('localPlace')}>{t('crewPlaces.' + local.place)}</CardField>}
    </HandbookCard>
    const n = neighbors.find(x => x.id === row.id)!
    return <HandbookCard {...props} icon={Users} badge={n.encounterZone ? <CardBadge>{t('neighborZoneBadges.' + n.encounterZone)}</CardBadge> : undefined} submeta={<Birthday neighbor={n} language={language} />}>
      <PreferenceFacts neighbor={n} language={language} />
    </HandbookCard>
  }
  if (section === 'recipes') {
    const r = recipes.find(x => x.id === row.id)!
    return <HandbookCard
      {...props}
      quality={recipeArtworkQuality(r)}
      icon={CookingPot}
      submeta={<span className="handbook-submeta-line"><PhraseList items={[t('kinds.' + r.kind), nameOf(language, r.cookware), r.difficulty && t('difficulties.' + r.difficulty)]} /></span>}
    >
      <CardField slot="ingredients" icon={Soup} label={t('ingredients')}>
        {r.ingredients.length > 0 ? recipeIngredients(r, language) : t('miracleFormula', { kind: t('kinds.' + (r.miracleKind ?? r.kind)) })}
      </CardField>
      {r.unlock && <CardField slot="source" icon={BookOpen} label={t('cardSource')}><CardSource recipe={r} language={language} /></CardField>}
      {r.effect && <CardField slot="effect" icon={Sparkles} label={t('effectLabel')}>{t('recipeEffects.' + r.effect)}</CardField>}
      {r.stamina !== undefined && <CardField slot="stamina" icon={Heart} label={t('cardStamina')}><span className="handbook-stat">+{r.stamina}</span></CardField>}
    </HandbookCard>
  }
  if (section === 'creatures') {
    const c = creatureById.get(row.id)!
    const icon = creatureCategoryIcon[c.category as CreatureCategory] ?? Fish
    return <HandbookCard
      {...props}
      quality={c.quality}
      ownership={ownership}
      icon={icon}
      submeta={<span className="handbook-submeta-line">{term(language, c.group)}</span>}
    >
      <CardField slot="habitat" icon={MapPin} label={t('creatureHabitat')}><PhraseList items={[term(language, c.habitat), term(language, c.region)]} /></CardField>
      <CardField slot="time" icon={CalendarDays} label={t('creatureTime')}><PhraseList items={[term(language, c.season), term(language, c.activeTime)]} /></CardField>
      <CardField slot="weather" icon={CloudSun} label={t('creatureWeather')}>{term(language, c.weather)}</CardField>
      <CardField slot="size" icon={Ruler} label={t('creatureSize')}><PhraseList items={[
        c.lengthLi ? c.lengthLi + '\u00a0' + t('unitLi') : t('lengthUnknown'),
        c.sellPrice !== undefined ? c.sellPrice + '\u00a0' + t('unitDough') : undefined,
      ]} /></CardField>
    </HandbookCard>
  }
  const flower = flowers.get(row.id)
  if (flower) {
    const ways = parentsOf(row.id)
    const offspringIds = [...new Set(offspringOf(row.id).map(c => c.result))]
    const sep = t('separator')
    const methodText = t('breeding.methods.' + flower.method)
    const methodParts = language === 'zh-CN' ? methodText.split(sep) : [methodText]
    return <HandbookCard {...props} quality={plantQuality(row.id)} icon={Flower2} submeta={<span className="handbook-submeta-line">{t('kinds.flowers')}</span>}>
      <CardField slot="obtain" icon={Leaf} label={t('breeding.cardObtain')}>
        {methodParts.map((part, i) => (
          <span key={part} className="handbook-item">
            {part}{i < methodParts.length - 1 && <span className="handbook-sep">{sep}</span>}
          </span>
        ))}
      </CardField>
      {ways.length > 0 && <CardField slot="route" icon={Sprout} label={t('breeding.cardRoute')}>{ways.map(({ parents: [a, b] }) =>
        <div key={a + ':' + b} className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
          <FlowerLabel id={a} language={language} compact />{a === b ? <span className="font-medium tabular-nums">×2</span> : <><span className="text-muted-foreground">+</span><FlowerLabel id={b} language={language} compact /></>}
        </div>)}</CardField>}
      {offspringIds.length > 0 && <CardField slot="offspring" icon={Flower2} label={t('breeding.offspring')}>
        {offspringIds.map((childId, i) => (
          <span key={childId} className="handbook-item">
            <RouteLink className={textLink} to={'plants/' + childId}>{flowerName(childId, language)}</RouteLink>
            {i < offspringIds.length - 1 && <span className="handbook-sep">{sep}</span>}
          </span>
        ))}
      </CardField>}
    </HandbookCard>
  }
  const specimen = specimenByRoute.get(row.id)
  if (specimen && row.id.startsWith('specimen-')) {
    const Icon = plantCategoryIcon[specimen.kind] ?? Sprout
    return <HandbookCard
      {...props}
      quality={specimen.grade}
      icon={Icon}
      submeta={<span className="handbook-submeta-line"><PhraseList items={[t('kinds.' + specimen.kind), specimen.subtype && t('plantSubtypes.' + specimen.subtype)]} /></span>}
    >
      {specimen.drops && specimen.drops.length > 0 ? (
        <CardField slot="drops" icon={Package} label={t('plantDropsLabel')}>
          <SpecimenDropList drops={specimen.drops} language={language} />
        </CardField>
      ) : specimen.subtype === 'shrub' ? (
        <CardField slot="drops" icon={Package} label={t('plantDropsLabel')}>
          <span className="text-muted-foreground">{t('plantDropsNoneShrub')}</span>
        </CardField>
      ) : null}
      {specimen.obtain && <CardField slot="obtain" icon={Sprout} label={t('plantObtainLabel')}>{t('plantObtain.' + specimen.obtain)}</CardField>}
      {specimen.origin && <CardField slot="origin" icon={MapPin} label={t('cropCatalog.origin')}>{t('cropCatalog.origins.' + specimen.origin)}</CardField>}
      {specimen.days !== undefined && <CardField slot="growth" icon={CalendarDays} label={t('specimenMaturity')}>
        <PhraseList items={[
          t('specimenDays', { count: specimen.days }),
          specimen.harvests !== undefined && t('cropCatalog.harvestCount', { count: specimen.harvests }),
        ]} />
      </CardField>}
    </HandbookCard>
  }
  const plant = plantEntryOf(row.id)!
  const plantSpec = specimenByRoute.get(row.id)
  return <HandbookCard
    {...props}
    quality={plantQuality(row.id)}
    icon={plantCategoryIcon[plant.plant!] ?? Sprout}
    submeta={plant.plant ? <span className="handbook-submeta-line">{t('kinds.' + plant.plant)}</span> : undefined}
  >
    {plantSpec?.origin && <CardField slot="origin" icon={MapPin} label={t('cropCatalog.origin')}>{t('cropCatalog.origins.' + plantSpec.origin)}</CardField>}
    {plantSpec?.days !== undefined && <CardField slot="growth" icon={CalendarDays} label={t('specimenMaturity')}>
      <PhraseList items={[
        t('specimenDays', { count: plantSpec.days }),
        plantSpec.harvests !== undefined && t('cropCatalog.harvestCount', { count: plantSpec.harvests }),
      ]} />
    </CardField>}
    {cropProfile(plant.id) && <CardField slot="forms" icon={Leaf} label={t('cropForms.heading')}><PhraseList items={cropLabels(plant.id, language)} /></CardField>}
    <CardField slot="recipes" icon={CookingPot} label={t('usedIn')}><PlantRecipes ids={plant.recipes} language={language} /></CardField>
    {plant.obtain && <CardField slot="obtain" icon={Sprout} label={t('breeding.cardObtain')}>{t(plant.obtain)}</CardField>}
  </HandbookCard>
}

function SpecimenDropList({ drops, language }: { drops: SpecimenDrop[]; language: Language }) {
  const { t } = useTranslation()
  const sep = t('separator')
  return (
    <>
      {drops.map((drop, i) => {
        const label = specimenDropName(drop.key, language)
        return (
          <span key={drop.key} className="handbook-item">
            {drop.route ? <RouteLink className={textLink} to={'plants/' + drop.route}>{label}</RouteLink> : label}
            {i < drops.length - 1 && <span className="handbook-sep">{sep}</span>}
          </span>
        )
      })}
    </>
  )
}

function PlantRecipes({ids,language}: {ids: string[]; language: Language}) {
  const { t } = useTranslation()
  const matched = recipes.filter(r => ids.includes(r.id))
  const preview = matched.slice(0, 3)
  const rest = matched.slice(3)
  const sep = t('separator')
  const link = (r: Recipe) => <RouteLink className={textLink} to={'recipes/' + r.id}>{nameOf(language, r.key)}</RouteLink>
  return <>{preview.map((r, i) => (
    <span key={r.id} className="handbook-item">
      {link(r)}{i < preview.length - 1 && <span className="handbook-sep">{sep}</span>}
    </span>
  ))}{rest.length > 0 && <>{' '}<Popover>
    <PopoverTrigger className="recipe-source-trigger" aria-label={t('usedIn') + ' (+' + rest.length + ')'}>+{rest.length}<ChevronDown aria-hidden /></PopoverTrigger>
    <PopoverContent align="start" aria-label={t('usedIn')} className="max-h-[50dvh] max-w-[90vw] overflow-auto text-sm">
      <ul className="grid gap-2">{rest.map(r => <li key={r.id}>{link(r)}</li>)}</ul>
    </PopoverContent>
  </Popover></>}</>
}

function HandbookCard({ row, section, quality, icon, badge, submeta, ownership, children }: {
  row: ReturnType<typeof catalogRows>[number]; section: Section; quality?: string; icon: LucideIcon
  badge?: React.ReactNode; submeta?: React.ReactNode; ownership?: { owned: boolean; prerender?: boolean; loading?: boolean; authUnknown?: boolean; onToggleOwned: () => void }; children: React.ReactNode
}) {
  return <li data-record={row.id} data-catalog={section} data-owned={ownership?.owned ? 'true' : undefined} className="handbook-card">
    <div className="handbook-plate">
      <div className="handbook-header">
        <CatalogImage
          src={row.image}
          quality={quality}
          icon={icon}
          missingPortrait={localById.has(row.id) && !row.image}
        />
        <div className="handbook-head-meta">
          <h2 className="handbook-title"><RouteLink to={section + '/' + row.id} title={row.title}>{row.title}</RouteLink></h2>
          {submeta && <div className="handbook-submeta">{submeta}</div>}
        </div>
        {(ownership || badge) && (
          <div className="handbook-header-actions" data-has-badge={badge ? 'true' : undefined}>
            {ownership && (
              <FishOwnedButton
                variant="icon"
                fishName={row.title}
                owned={ownership.owned}
                prerender={ownership.prerender}
                loading={ownership.loading}
                authUnknown={ownership.authUnknown}
                onToggle={ownership.onToggleOwned}
                testId={`fish-owned-toggle-${row.id}`}
              />
            )}
            {badge}
          </div>
        )}
      </div>
      <dl className="handbook-copy handbook-fields">{children}</dl>
    </div>
  </li>
}

function CardBadge({ children }: { children: React.ReactNode }) {
  return <span className="handbook-corner-badge">{children}</span>
}

type FieldSlot =
  | 'love' | 'like' | 'dislike' | 'role' | 'place'
  | 'ingredients' | 'cookware' | 'source' | 'effect' | 'stamina'
  | 'group' | 'habitat' | 'time' | 'weather' | 'size'
  | 'category' | 'quality' | 'drops' | 'origin' | 'growth' | 'forms' | 'recipes' | 'obtain' | 'route' | 'offspring'

function CardField({ slot, icon: Icon, label, children }: {
  slot?: FieldSlot; icon: LucideIcon; label: string; children: React.ReactNode
}) {
  return <div className="handbook-field" data-slot={slot}><dt><Icon aria-hidden />{label}</dt><dd>{children}</dd></div>
}

function CardSource({ recipe, language }: { recipe: Recipe; language: Language }) {
  const { t } = useTranslation()
  const neighbor = neighbors.find(n => n.key === recipe.eventNeighbor)
  const label = recipe.unlock === 'friendActivity'
    ? t('friendActivity')
    : neighbor ? t('stoveEvent')
    : recipe.unlock === 'banquet' ? t('difficulties.banquet')
    : recipe.unlock === 'miracle' ? t('miracleBadge')
    : ''
  if (!label) return <RecipeSource recipe={recipe} language={language} />
  return <>{neighbor && <><RouteLink to={'neighbors/' + neighbor.id} className={textLink}>{nameOf(language, neighbor.key)}</RouteLink>{' '}</>}
    <Popover><PopoverTrigger className="recipe-source-trigger">{label}<ChevronDown aria-hidden /></PopoverTrigger>
      <PopoverContent align="start" aria-label={t('cardSource')} className="max-w-[90vw] text-sm"><RecipeSource recipe={recipe} language={language} /></PopoverContent>
    </Popover></>
}

function Birthday({neighbor, language}: {neighbor: { birthday: readonly [number, number] }; language: Language}) {
  const { t } = useTranslation()
  const [month, day] = neighbor.birthday
  const date = new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(Date.UTC(2000, month - 1, day))
  return <span className="handbook-birthday"><CakeSlice aria-hidden className="size-3 shrink-0" /><span className="sr-only">{t('birthday')}: </span><span className="tabular-nums">{date}</span></span>
}
function RecipeSource({recipe, language}: {recipe: Recipe; language: Language}) {
  const { t } = useTranslation()
  const n = neighbors.find(n => n.key === recipe.eventNeighbor)
  if (n) {
    const detail = recipe.unlock === 'friendActivity' ? t('friendActivitySource') : t('eventSource')
    return <><RouteLink to={'neighbors/' + n.id} className={textLink}>{nameOf(language, n.key)}</RouteLink><span> · {detail}</span></>
  }
  if (recipe.unlock === 'miracle') return t('miracleSource', { kind: t('kinds.' + (recipe.miracleKind ?? recipe.kind)) })
  return t(recipe.unlock === 'story' ? 'storySource' : recipe.unlock === 'banquet' ? 'unlockBanquet' : 'unlockFriend')
}
function PreferenceFacts({ neighbor, language }: { neighbor: typeof neighbors[number]; language: Language }) {
  const { t } = useTranslation()
  const { positive, negative, avoid = [] } = preferenceNotes[neighbor.key]
  const sep = t('separator')
  const gifts = (items: typeof neighbor.gifts, trailing = false) => items.map((gift, i) => (
    <span key={gift.key} className="handbook-item">
      {gift.recipe ? <RouteLink className={textLink} to={'recipes/' + gift.recipe}>{nameOf(language, gift.key)}</RouteLink> : nameOf(language, gift.key)}
      {(i < items.length - 1 || trailing) && <span className="handbook-sep">{sep}</span>}
    </span>
  ))
  const tags = (keys: typeof positive) => keys.map((k, i) => (
    <span key={k} className="handbook-item">
      {catalogText[language].prefTags[k]}
      {i < keys.length - 1 && <span className="handbook-sep">{sep}</span>}
    </span>
  ))
  return <>
    <CardField slot="love" icon={Heart} label={t('likedLabel')}>{gifts(neighbor.gifts)}</CardField>
    <CardField slot="like" icon={Leaf} label={t('favorableLabel')}>{tags(positive)}</CardField>
    <CardField slot="dislike" icon={HeartCrack} label={t('dislikedLabel')}>{gifts(avoid, negative.length > 0)}{tags(negative)}</CardField>
  </>
}
function Back({ section, destination = section, label }: { section: Section; destination?: string; label?: string }) {
  const { t } = useTranslation()
  return <RouteLink to={destination} className="mb-4 inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
    <ChevronLeft className="size-4" aria-hidden />{t('backCatalog',{section: label ?? t('sections.'+section)})}
  </RouteLink>
}

function NeighborPage({ id, language }: { id: string; language: Language }) {
  const { t } = useTranslation()
  const local = localById.get(id)
  if (local) return <article className="handbook-detail" data-section="neighbors"><Back section="neighbors" />
    <div className="flex items-center gap-4"><CatalogImage key={local.key} src={crewPortraits[local.key].url} icon={crewIcons[local.key]} large />
      <div className="min-w-0"><h1 className="text-2xl font-bold">{nameOf(language, local.key)}</h1>
        <Birthday neighbor={local} language={language} />
        <p className="mt-2 text-sm">{t('kinds.starfolk')} · {t('localRoles.' + local.key)}</p>
        {'place' in local && <p className="mt-1 text-sm text-muted-foreground">{t('localPlace')} · {t('crewPlaces.' + local.place)}</p>}
      </div></div></article>
  const n = neighbors.find(v => v.id === id)
  if (!n || !nameOf(language, n.key)) return <><Back section="neighbors" /><h1>{t('missing')}</h1></>
  const profile = catalogText[language].profiles[n.key]
  return <article className="handbook-detail" data-section="neighbors"><Back section="neighbors" />
    <div className="flex items-center gap-4">
      <CatalogImage key={n.id} src={neighborPortraits[n.key].url} icon={Users} large />
      <div className="min-w-0"><h1 className="text-2xl font-bold">{nameOf(language, n.key)}</h1>
        <Birthday neighbor={n} language={language} />
        {n.encounterZone && <p className="mt-1 text-xs font-medium text-muted-foreground">{t('encounterLocation')} · {t('kinds.' + n.encounterZone)}</p>}
        <p className="mt-2 text-sm text-muted-foreground">{profile}</p></div>
    </div>
    <section className="mt-6 border-t border-border pt-4">
      <h2 className={subheading}><Gift aria-hidden className="mr-2 inline size-5" />{t('gifts')}</h2>
      <dl className="handbook-fields handbook-detail-fields max-w-2xl" data-section="neighbors"><PreferenceFacts neighbor={n} language={language} /></dl>
    </section></article>
}

function recipeIngredients(recipe: Recipe, language: Language) {
  const slots = new Map<string, { key: Recipe['ingredients'][number]; name: string; grade?: string; quality?: string; count: number }>()
  recipe.ingredients.forEach((key, i) => {
    const quality = recipe.quality?.[i]
    const slotKey = key + ':' + (quality ?? '')
    const prev = slots.get(slotKey)
    if (prev) prev.count++
    else slots.set(slotKey, {
      key,
      name: nameOf(language, key),
      grade: quality && ingredientQualityLabel(language, quality),
      quality,
      count: 1,
    })
  })
  const entries = [...slots.values()]
  const tooltipTemplate = catalogText[language].minQualityTooltip
  return <span className="formula">{entries.map(({ key, name, grade, quality, count }, index) => {
    const plant = plantEntryOf(key)
    const gradeTitle = grade ? tooltipTemplate.replace('{{grade}}', grade) : undefined
    const aria = grade ? `${name} (${gradeTitle})` : undefined
    const inner = (
      <>
        {name}
        {gradeTitle && <span className="sr-only"> ({gradeTitle})</span>}
      </>
    )
    return <span className="formula-slot" key={key + ':' + (quality ?? '')}>
      {plant ? (
        <RouteLink
          className={quality ? 'formula-ingredient ' + textLink : textLink}
          data-quality={quality}
          title={gradeTitle}
          aria-label={aria}
          to={'plants/' + plant.id}
        >
          {inner}
        </RouteLink>
      ) : (
        <span
          className={quality ? 'formula-ingredient' : undefined}
          data-quality={quality}
          title={gradeTitle}
          tabIndex={quality ? 0 : undefined}
        >
          {inner}
        </span>
      )}
      <b className="formula-count">{'\u00a0'}×{count}</b>
      {index < entries.length - 1 ? ' ' : ''}
    </span>
  })}</span>
}
function RecipePage({ id, language }: { id: string; language: Language }) {
  const { t } = useTranslation()
  const r = recipes.find(v => v.id === id)
  if (!r || !nameOf(language, r.key)) return <><Back section="recipes" /><h1>{t('missing')}</h1></>
  const recipients = [[likedBy(r), 'likes'], [dislikedBy(r), 'dislikesDish']] as const
  const facts: [string,React.ReactNode][] = [
    [t('dishType'), t('kinds.' + r.kind)],
    ...(r.dishQuality ? [[t('dishQualityLabel'), t('quality.' + r.dishQuality)] as [string, React.ReactNode]] : []),
    ...(r.difficulty ? [[t('difficultyLabel'), t('difficulties.' + r.difficulty)] as [string, React.ReactNode]] : []),
    ...(r.stamina !== undefined ? [[t('staminaLabel'), <span key="stamina" className="tabular-nums">+{r.stamina}</span>] as [string, React.ReactNode]] : []),
    ...(r.effect ? [[t('effectLabel'), t('recipeEffects.' + r.effect)] as [string, React.ReactNode]] : []),
    [t('ingredients'), r.ingredients.length > 0 ? recipeIngredients(r, language) : t('miracleFormula', { kind: t('kinds.' + (r.miracleKind ?? r.kind)) })],
    ...(cropsForRecipe(r.id).length ? [[t('cropForms.examples'), <span className="flex flex-wrap gap-x-3 gap-y-1">{cropsForRecipe(r.id).map(key =>
      <RouteLink key={key} className={textLink} to={'plants/' + key}>{nameOf(language, key)}</RouteLink>)}</span>] as [string, React.ReactNode]] : []),
    [t('cookware'), nameOf(language, r.cookware)],
    [t('method'), t(cookingMethod[r.cookware])],
  ]
  facts.push([t('unlock'), r.unlock ? <RecipeSource recipe={r} language={language} /> : t('unlockUnknown')])
  return <article className="handbook-detail" data-section="recipes"><Back section="recipes" />
    <div className="handbook-detail-hero">
      <CatalogImage quality={recipeArtworkQuality(r)} key={r.id} src={recipeIcons[r.key].url} icon={CookingPot} large />
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-bold">{nameOf(language, r.key)}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('kinds.' + r.kind)} · {nameOf(language, r.cookware)}</p>
      </div>
    </div>
    <dl className="handbook-detail-table mt-6 max-w-2xl text-sm">
      {facts.map(([label, value]) =>
        <div key={label} className="handbook-detail-row"><dt className="font-semibold">{label}</dt><dd className="min-w-0">{value}</dd></div>)}
    </dl>
    {recipients.map(([group,label]) => group.length > 0 && <section key={label} className="mt-6"><h2 className={subheading}>{t(label)}</h2>
      <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-sm">{group.map(n => <RouteLink key={n.id} className={textLink} to={'neighbors/' + n.id}>{nameOf(language, n.key)}</RouteLink>)}</div></section>)}
  </article>
}

function plantBackTarget(kind?: PlantCategory): { destination: PlantListRoute; labelKey: string; isSection?: boolean } {
  if (lastPlantListRoute === 'plants') return { destination: 'plants', labelKey: 'sections.plants', isSection: true }
  if (kind) return { destination: `plants/${kind}` as PlantListRoute, labelKey: `kinds.${kind}` }
  return { destination: 'plants', labelKey: 'sections.plants', isSection: true }
}

function PlantPage({ id, language }: { id: string; language: Language }) {
  const { t } = useTranslation()
  const flower = flowers.get(id)
  if (flower) {
    const plans = timelines(id)
    const offspringCrosses = offspringOf(id)
    const back = plantBackTarget('flowers')
    const showBreedingSection = plans.length > 0 || flower.method !== 'digPlant'
    const link = (key: string) => <RouteLink to={'plants/' + key} className={textLink}><FlowerLabel id={key} language={language} /></RouteLink>
    const facts: [string, React.ReactNode][] = [
      [t('category'), t('kinds.flowers')],
      [t('obtain'), t('breeding.methods.' + flower.method)],
    ]
    return <article className="handbook-detail" data-section="plants">
      <Back section="plants" destination={back.destination} label={t(back.labelKey)} />
      <div className="flex items-center gap-4">
        <CatalogImage key={id} quality={plantQuality(id)} src={flowerArt.get(id) ?? ''} icon={Flower2} large />
        <div className="min-w-0">
          <h1 className="text-2xl font-bold">{flowerName(id, language)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {`${t('kinds.flowers')} · ${flowerSpeciesLabel(flower.species, language)}`}
          </p>
        </div>
      </div>
      <dl className="handbook-detail-table mt-6 max-w-2xl text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="handbook-detail-row"><dt className="font-semibold">{label}</dt><dd className="min-w-0">{value}</dd></div>
        ))}
      </dl>
      {showBreedingSection && <section className="mt-6 max-w-2xl" data-testid="flower-detail-routes">
        <h2 className={subheading}>{t('breeding.route')}</h2>
        {plans.length ? plans.map((plan, index) => <div key={index} className={index > 0 ? 'mt-4' : undefined}>
          {plans.length > 1 && <h3 className="mb-2 text-sm font-semibold text-muted-foreground">{t('breeding.option', { n: index + 1 })}</h3>}
          <ol className="handbook-detail-table text-sm">{plan.map((cross, i) =>
            <li key={cross.result} className="handbook-detail-row items-center" data-breeding-step>
              <span className="text-xs font-semibold tabular-nums text-muted-foreground">{t('breeding.step', { n: i + 1 })}</span>
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
                {cross.parents[0] === cross.parents[1]
                  ? <span className="inline-flex items-center gap-1">{link(cross.parents[0])}<span className="font-medium tabular-nums">×2</span></span>
                  : <>{link(cross.parents[0])}<span className="text-muted-foreground">+</span>{link(cross.parents[1])}</>}
                <span className="inline-flex max-w-full items-center gap-2"><span className="text-muted-foreground">→</span><strong>
                  {cross.result === id ? <FlowerLabel id={id} language={language} /> : link(cross.result)}
                </strong></span>
              </div>
            </li>)}</ol>
        </div>)
          : <p className="text-sm text-muted-foreground">{t('breeding.unknown')}</p>}
      </section>}
      {offspringCrosses.length > 0 && <section className="mt-6 max-w-2xl" data-testid="flower-detail-offspring">
        <h2 className={subheading}>{t('breeding.offspring')}</h2>
        <ul className="handbook-detail-table text-sm">
          {offspringCrosses.map(({ parents: [a, b], result }) => (
            <li key={`${a}:${b}:${result}`} className="handbook-detail-row flower-offspring-row items-center" data-breeding-offspring>
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
                {a === b ? (
                  <span className="inline-flex items-center gap-1">
                    {a === id ? <strong><FlowerLabel id={a} language={language} /></strong> : link(a)}
                    <span className="font-medium tabular-nums text-muted-foreground">×2</span>
                  </span>
                ) : (
                  <>
                    {a === id ? <strong><FlowerLabel id={a} language={language} /></strong> : link(a)}
                    <span className="text-muted-foreground">+</span>
                    {b === id ? <strong><FlowerLabel id={b} language={language} /></strong> : link(b)}
                  </>
                )}
                <span className="inline-flex max-w-full items-center gap-2">
                  <span className="text-muted-foreground" aria-hidden>→</span>
                  {link(result)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>}
    </article>
  }

  const specimen = specimenByRoute.get(id)
  if (specimen?.kind === 'crop') {
    const back = plantBackTarget('crop')
    return <article className="handbook-detail" data-section="plants">
      <Back section="plants" destination={back.destination} label={t(back.labelKey)} />
      <CropDetailContent specimen={specimen} language={language} />
    </article>
  }

  if (specimen) {
    const back = plantBackTarget(specimen.kind)
    const Icon = plantCategoryIcon[specimen.kind] ?? Sprout
    const desc = specimenDescription(specimen, language)
    return <article className="handbook-detail" data-section="plants">
      <Back section="plants" destination={back.destination} label={t(back.labelKey)} />
      <div className="flex items-center gap-4">
        <CatalogImage quality={specimen.grade} src={specimen.image ?? ''} icon={Icon} large />
        <div className="min-w-0">
          <h1 className="text-2xl font-bold">{specimenName(specimen.id, language)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('kinds.' + specimen.kind)}</p>
          {desc && <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{desc}</p>}
        </div>
      </div>
      <dl className="handbook-detail-table mt-6 max-w-2xl text-sm">
        <div className="handbook-detail-row"><dt className="font-semibold">{t('category')}</dt><dd><PhraseList items={[t('kinds.' + specimen.kind), specimen.subtype && t('plantSubtypes.' + specimen.subtype)]} /></dd></div>
        {specimen.grade && <div className="handbook-detail-row"><dt className="font-semibold">{t('creatureQuality')}</dt><dd>{t('quality.' + specimen.grade)}</dd></div>}
        {specimen.drops && specimen.drops.length > 0 ? (
          <div className="handbook-detail-row">
            <dt className="font-semibold">{t('plantDropsLabel')}</dt>
            <dd><SpecimenDropList drops={specimen.drops} language={language} /></dd>
          </div>
        ) : specimen.subtype === 'shrub' ? (
          <div className="handbook-detail-row">
            <dt className="font-semibold">{t('plantDropsLabel')}</dt>
            <dd className="text-muted-foreground">{t('plantDropsNoneShrub')}</dd>
          </div>
        ) : null}
        {specimen.obtain && <div className="handbook-detail-row"><dt className="font-semibold">{t('plantObtainLabel')}</dt><dd>{t('plantObtain.' + specimen.obtain)}</dd></div>}
        {specimen.origin && <div className="handbook-detail-row"><dt className="font-semibold">{t('cropCatalog.origin')}</dt><dd>{t('cropCatalog.origins.' + specimen.origin)}</dd></div>}
        {specimen.days !== undefined && <div className="handbook-detail-row"><dt className="font-semibold">{t('specimenMaturity')}</dt><dd className="tabular-nums">{t('specimenDays', { count: specimen.days })}</dd></div>}
      </dl>
    </article>
  }

  const item = plantEntryOf(id)
  if (!item) return <><Back section="plants" /><h1>{t('missing')}</h1></>
  const back = plantBackTarget(item.plant)
  const facts: [string, React.ReactNode][] = [
    [t('category'), t('kinds.' + item.plant)],
    ...(item.obtain ? [[t('obtain'), t(item.obtain)] as [string, React.ReactNode]] : []),
  ]
  return <article className="handbook-detail" data-section="plants">
    <Back section="plants" destination={back.destination} label={t(back.labelKey)} />
    <div className="flex items-center gap-4">
      <CatalogImage key={item.id} quality={plantQuality(id)} src={ingredientImage(item.id)} icon={plantCategoryIcon[item.plant!] ?? Leaf} large />
      <div className="min-w-0">
        <h1 className="text-2xl font-bold">{nameOf(language, item.id)}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('kinds.' + item.plant)}</p>
      </div>
    </div>
    <dl className="handbook-detail-table mt-6 max-w-2xl text-sm">
      {facts.map(([label, value]) => (
        <div key={label} className="handbook-detail-row"><dt className="font-semibold">{label}</dt><dd className="min-w-0">{value}</dd></div>
      ))}
    </dl>
    <section className="mt-6 max-w-2xl">
      <h2 className={subheading}>{t('usedIn')}</h2>
      <ul className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {recipes.filter(r => item.recipes.includes(r.id)).map(r =>
          <li key={r.id}><RouteLink to={'recipes/' + r.id} className={textLink}>{nameOf(language, r.key)}</RouteLink></li>)}
      </ul>
    </section>
  </article>
}

function CreaturePage({ id, language }: { id: string; language: Language }) {
  const { t } = useTranslation()
  const creature = creatures.find(value => value.id === id)
  if (!creature) return <><Back section="creatures" /><h1>{t('missing')}</h1></>
  const category = creature.category as CreatureCategory
  const destination = lastCreatureListRoute === 'creatures' ? 'creatures' : `creatures/${category}`
  const backLabel = destination === 'creatures' ? t('sections.creatures') : t('kinds.' + category)
  const facts: [string, React.ReactNode][] = [
    [t('obtain'), t('creatureMethod.'+(creature.id === 'creature-coast-43004' ? 'trueLobster' : creature.category))],
    [t('creatureQuality'), creature.quality ? t('quality.' + creature.quality) : t('gradeUnverified')],
    [t('creatureSize'), creature.lengthLi ? creature.lengthLi + ' ' + t('unitLi') : t('lengthUnknown')],
    ...(creature.sellPrice !== undefined ? [[t('creaturePrice'), <span key="price" className="tabular-nums">{creature.sellPrice + ' ' + t('unitDough')}</span>] as [string, React.ReactNode]] : []),
    [t('creatureGroup'), term(language,creature.group)], [t('creatureRegion'), term(language,creature.region)],
    [t('creatureHabitat'), term(language,creature.habitat)], [t('creatureSeason'), term(language,creature.season)],
    [t('creatureTime'), term(language,creature.activeTime)], [t('creatureWeather'), term(language,creature.weather)],
  ]
  const displayName = creatureName(language, creature)
  return <article className="handbook-detail" data-section="creatures"><Back section="creatures" destination={destination} label={backLabel} />
    <div className="handbook-detail-hero">
      <CatalogImage quality={creature.quality} src={creature.icon ?? ''} icon={creatureCategoryIcon[category] ?? Fish} large />
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-bold">{displayName}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('kinds.' + creature.category)} · {term(language, creature.group)}</p>
      </div>
    </div>
    <dl className="handbook-detail-table mt-6 max-w-2xl text-sm">
      {facts.map(([label, value]) => <div key={label} className="handbook-detail-row"><dt className="font-semibold">{label}</dt><dd className="min-w-0">{value}</dd></div>)}
    </dl>
  </article>
}

function CreatureCatalog({ language, category, collection, missingOnly, setMissingOnly }: {
  missingOnly: boolean; setMissingOnly: (value: boolean) => void
  language: Language; category?: CreatureCategory; collection: ReturnType<typeof useCatalogCollection>
}) {
  const [saved, write, clear] = useMemory(creatureFilterScopes[category ?? 'all'])
  return <CatalogList section="creatures" creatureCategory={category} language={language} collection={collection}
    filter={{ ...saved, missingOnly, flowerSpecies: '', recipe: initialRecipeFilter, crop: initialCropFilter }}
    onChange={({ query, kind, conditions, missingOnly: next }) => {
      setMissingOnly(next)
      if (!query && !kind && !Object.values(conditions).some(Boolean)) clear()
      else write({ query, kind, conditions })
    }} />
}

export function App() {
  const snapshot = useSyncExternalStore(subscribeRoute, readLocationSnapshot)
  const { route, needsReplace } = parseLocationSnapshot(snapshot)
  const [raw, subroute] = route.split('/')
  const section = raw as Section | 'codes' | 'changelog'
  const plantCategory = section === 'plants' && isPlantCategory(subroute) ? subroute : undefined
  const creatureCategory = section === 'creatures' && isCreatureCategory(subroute) ? subroute : undefined
  const id = plantCategory || creatureCategory ? undefined : subroute
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage as Language
  const [filters, setFilters] = useState<Record<string, Filter>>({})
  const filterKey = section === 'creatures'
    ? (creatureCategory ? `creatures/${creatureCategory}` : 'creatures')
    : section === 'plants'
      ? (plantCategory ? `plants/${plantCategory}` : 'plants')
      : section
  const stored = filters[filterKey] ?? initialFilter
  const filter = section === 'plants' && plantCategory ? { ...stored, kind: plantCategory } : stored
  const collection = useCatalogCollection(selectCollection(section, id, creatureCategory ?? plantCategory ?? filter.kind))
  const [syncAuthOpen, setSyncAuthOpen] = useState(false)
  const retryAfterReauth = useRef(false)
  const updateFilter = (next: Filter) => {
    setFilters(f => ({ ...f, [filterKey]: next }))
  }
  const activeNav = section === 'creatures'
    ? (creatureCategory ? `creatures/${creatureCategory}` : id ? `creatures/${creatureById.get(id)?.category ?? ''}`.replace(/\/$/, '') : 'creatures')
    : section === 'plants'
      ? (plantCategory ? `plants/${plantCategory}` : id ? `plants/${plantCategoryOfId(id) ?? ''}`.replace(/\/$/, '') : 'plants')
      : section
  const entry = section !== 'changelog' && section !== 'codes' && id && catalogRows(section,language,'','').find(e=>e.id===id)
  const routeSeo = useMemo(() => resolveRouteSeo({
    route,
    section,
    language,
    plantCategory,
    creatureCategory,
    entryId: id,
    entryTitle: entry ? entry.title : undefined,
  }), [route, section, language, plantCategory, creatureCategory, id, entry])
  useEffect(() => {
    applyDocumentSeo(routeSeo)
  }, [routeSeo])
  useEffect(() => {
    trackListRoutes(route)
  }, [route])
  useEffect(() => {
    if (needsReplace) navigate(route, { replace: true, preserveSearch: true })
  }, [needsReplace, route])
  useEffect(() => { trackPageview(routeHref(route)) }, [route])
  return <Shell section={section} route={route} activeNav={activeNav}>
    {collection.isAuthLoading && section !== 'neighbors' && section !== 'changelog' && (
      <div
        role="status"
        aria-live="polite"
        data-testid="collection-auth-loading"
        className="pointer-events-none fixed bottom-4 start-1/2 z-[var(--arkive-layer-sheet)] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-popover/95 px-3.5 py-2 text-xs font-medium text-foreground shadow-md backdrop-blur-sm"
      >
        <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" aria-hidden />
        <span>{t('fishCollection.checkingAccountBanner')}</span>
      </div>
    )}
    {collection.isAuthUnknown && section !== 'neighbors' && section !== 'changelog' && (
      <div
        role="alert"
        data-testid="collection-auth-unknown"
        className="fixed bottom-4 start-1/2 z-[var(--arkive-layer-sheet)] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-full border border-destructive/35 bg-popover/95 px-3.5 py-2 text-xs font-medium text-foreground shadow-md backdrop-blur-sm"
      >
        <span>{t('fishCollection.unknownAccountBanner')}</span>
        <button
          type="button"
          data-testid="collection-auth-retry"
          className="cursor-pointer font-semibold text-destructive underline underline-offset-4 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
          onClick={collection.retryAuth}
        >
          {t('fishCollection.retryAccountCheck')}
        </button>
      </div>
    )}
    {collection.syncError && (
      <div
        role="alert"
        data-testid="collection-sync-error"
        data-sync-state={collection.syncStatus}
        className="fixed bottom-4 start-1/2 z-[var(--arkive-layer-sheet)] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-md border border-destructive/30 bg-background px-3 py-2 text-sm text-destructive shadow-md"
      >
        <span>
          {t(
            collection.syncStatus === 'auth-required'
              ? 'fishCollection.syncAuthRequired'
              : collection.hasPendingChanges
                ? 'fishCollection.syncLocalPending'
                : 'fishCollection.syncError',
          )}
        </span>
        {collection.syncStatus === 'auth-required' && (
          <button
            type="button"
            data-testid="collection-sync-signin"
            className="font-medium underline underline-offset-4"
            onClick={() => {
              retryAfterReauth.current = true
              setSyncAuthOpen(true)
            }}
          >
            {t('fishCollection.syncSignIn')}
          </button>
        )}
        <button
          type="button"
          data-testid="collection-sync-retry"
          className="font-medium underline underline-offset-4"
          onClick={collection.retrySync}
        >
          {t('fishCollection.syncRetry')}
        </button>
      </div>
    )}
    {syncAuthOpen && (
      <AccountDialog
        open={syncAuthOpen}
        onOpenChange={open => {
          setSyncAuthOpen(open)
          if (!open && retryAfterReauth.current) {
            retryAfterReauth.current = false
            collection.retrySync()
          }
        }}
        strings={authStringsFor(language)}
      />
    )}
    {id && entry && <div className="mb-3 flex flex-wrap items-center justify-end gap-2" data-testid="entry-actions">
      {section !== 'neighbors' && <FishOwnedButton variant="detail" fishName={entry.title} owned={collection.isOwned(id)} prerender={collection.isAuthPrerender} loading={collection.isAuthLoading} authUnknown={collection.isAuthUnknown} onToggle={() => collection.toggleOwned(id)} testId="fish-detail-owned-toggle" />}
      <EntryCorrection key={route} section={section} id={id} name={entry.title} variant="detail" />
    </div>}
    {section === 'changelog' ? <ChangelogPage language={language} />
      : section === 'codes' ? <RedeemCodesPage language={language} collection={collection} />
      : id ? (section === 'neighbors' ? <NeighborPage id={id} language={language} /> : section==='recipes' ? <RecipePage id={id} language={language} /> : section === 'plants' ? <PlantPage id={id} language={language}/> : <CreaturePage id={id} language={language} />)
      : section === 'creatures' ? <CreatureCatalog missingOnly={stored.missingOnly} setMissingOnly={value => setFilters(prev => ({ ...prev, [filterKey]: { ...prev[filterKey] ?? initialFilter, missingOnly: value } }))} key={creatureCategory ?? 'all'} category={creatureCategory} language={language} collection={collection} />
      : <CatalogList section={section} plantCategory={plantCategory} language={language} filter={filter} onChange={updateFilter} collection={collection} />}
  </Shell>
}
