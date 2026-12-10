import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowUp, ArrowUpDown, BookOpen, Bug, CalendarDays, CakeSlice, ChefHat, CloudSun, ChevronDown, ChevronLeft, CookingPot, Fish, Gift, Heart, HeartCrack, Leaf, MapPin, Ruler, Shell as ShellIcon, Soup, Sparkles, Sprout, Users, type LucideIcon } from 'lucide-react'
import { CatalogFacetGroup, CatalogFacetOption, CatalogFacetTrack, CatalogSearchInput, CatalogSelectedFilters, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Popover, PopoverContent, PopoverTrigger, useDocumentTitle } from '@gamemap/ui'
import { trackPageview } from '@gamemap/map-shell'
import { catalogRows, catalogText, creatureName, creatures, dislikedBy, ingredientLabel, likedBy, nameOf, neighbors, plantEntryOf, preferenceNotes, recipes, resolvePublicRoute, type Language, type Recipe, type RecipeFilters, type RecipeSort, type Section } from './data'
import { ingredientIcons, neighborPortraits, recipeIcons } from './artwork'
import { ChangelogPage } from './ChangelogPage'
import { Contribution } from './Contribution'
import { Shell } from './Shell'
import { flowerArt, flowers, offspringOf, parentsOf, timelines } from './flowers'
import { conditionFields, creatureById, groupsFor, isCreatureCategory, optionsFor, term, type Conditions, type CreatureCategory } from './creatures'

let lastCreatureListRoute: string | undefined
function trackCreatureListRoute(rawRoute: string) {
  const resolved = resolvePublicRoute(rawRoute)
  if (resolved === 'creatures' || resolved === 'creatures/water' || resolved === 'creatures/land' || resolved === 'creatures/coast') {
    lastCreatureListRoute = resolved
  }
}
function listen(fn: () => void) {
  const onHashChange = () => {
    trackCreatureListRoute(location.hash.slice(1).replace(/^\//, '') || 'neighbors')
    fn()
  }
  window.addEventListener('hashchange', onHashChange)
  return () => window.removeEventListener('hashchange', onHashChange)
}
const readRoute = () => location.hash.slice(1).replace(/^\//, '') || 'neighbors'
trackCreatureListRoute(readRoute())
const creatureCategoryIcon: Record<CreatureCategory, LucideIcon> = { water: Fish, land: Bug, coast: ShellIcon }
const textLink = 'font-medium text-[var(--arkive-nav-active)] underline decoration-[var(--arkive-nav-active)]/35 underline-offset-2 transition-colors hover:decoration-current focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring'
const subheading = 'mb-3 text-base font-semibold'
type CardTone = 'rose' | 'teal' | 'violet' | 'accent' | 'muted' | 'effect'
const facetKeys = {
  neighbors: ['taffehT31', 'hexiaH83', 'hexiaH84'],
  recipes: ['main', 'soup', 'stirFry', 'stew', 'fried', 'bbq', 'dessert', 'drink'],
  plants: ['crop','flowers','scenery','forage'], creatures: ['water','land','coast'],
} as const
const recipeCookwares = ['blender', 'oven', 'pot', 'any'] as const
const recipeDifficulties = ['simple', 'signature', 'banquet', 'special'] as const
const sortFields = ['default', 'quality', 'stamina'] as const
const cookingMethod = { pot: 'methodPot', oven: 'methodOven', blender: 'methodBlender', any: 'methodAny' } as const
const conditionLabel = { region: 'creatureRegion', habitat: 'creatureHabitat', season: 'creatureSeason', activeTime: 'creatureTime', weather: 'creatureWeather' } as const
const initialRecipeFilter: RecipeFilters = { cookware: '', difficulty: '', hasEffect: false, sort: 'default' }
const initialFilter = { query: '', kind: '', conditions: {} as Conditions, recipe: initialRecipeFilter }
type Filter = typeof initialFilter

function CatalogImage({ src, icon: Icon, large = false, badge }: { src: string; icon: LucideIcon; large?: boolean; badge?: React.ReactNode }) {
  const [failed, setFailed] = useState(false)
  if (large) {
    return <span aria-hidden className="relative grid size-24 shrink-0 place-items-center overflow-hidden rounded-lg border border-border/70 bg-[radial-gradient(circle_at_50%_45%,var(--arkive-filter-active)_0%,var(--card)_78%)] p-2 text-muted-foreground">
      {failed || !src ? <Icon className="size-6" strokeWidth={1.5} />
        : <img src={import.meta.env.BASE_URL + src.slice(1)} alt=""
            className="size-full object-contain"
            referrerPolicy="no-referrer" decoding="async" onError={() => setFailed(true)} />}
    </span>
  }
  return <div className="handbook-art" data-has-badge={badge ? 'true' : undefined}>
    <span aria-hidden className="handbook-art-stage">
      {failed || !src ? <Icon className="size-6" strokeWidth={1.5} />
        : <img src={import.meta.env.BASE_URL + src.slice(1)} alt=""
            className="size-full object-contain"
            referrerPolicy="no-referrer" decoding="async" onError={() => setFailed(true)} />}
    </span>
    {badge}
  </div>
}

function FlowerIcon({ id, card = false }: { id: string; card?: boolean }) {
  const art = flowerArt.get(id)
  const [failedPath, setFailedPath] = useState<string>()
  if (!art || art === failedPath) return card ? <span className="mx-auto size-12" aria-hidden /> : null
  return <img src={import.meta.env.BASE_URL + art.slice(1)} alt="" decoding="async" loading="lazy"
    className={card ? 'mx-auto size-12 object-contain' : 'size-6 shrink-0 object-contain'}
    onError={() => setFailedPath(art)} />
}

function FlowerLabel({ id }: { id: string }) {
  return <span className="inline-flex max-w-full items-center gap-1 align-middle" data-flower={id}>
    <FlowerIcon id={id}/><span>{flowers.get(id)!.name}</span>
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

function CatalogList({ section, creatureCategory, language, filter, onChange }: {
  section: Section; creatureCategory?: CreatureCategory; language: Language; filter: Filter; onChange: (f: Filter) => void
}) {
  const { t } = useTranslation()
  const effectiveKind = section === 'creatures' && creatureCategory ? creatureCategory : filter.kind
  const rows = catalogRows(section, language, filter.query, effectiveKind, filter.conditions, filter.recipe)
  const allRows = catalogRows(section, language, '', section === 'creatures' && creatureCategory ? creatureCategory : '')
  const creatureGroups = useMemo(
    () => (section === 'creatures' && creatureCategory ? groupsFor(creatureCategory) : []),
    [section, creatureCategory],
  )
  const hasConditions = section === 'creatures' && Object.values(filter.conditions).some(Boolean)
  const hasRecipeFilters = section === 'recipes' && Boolean(filter.kind || filter.recipe.cookware || filter.recipe.difficulty || filter.recipe.hasEffect)
  const hasQuery = filter.query.trim().length > 0
  const recipeSort = filter.recipe.sort ?? 'default'

  // Disjunctive cross-facet counts: every option shows the exact number of matching entries
  // under the current search query and all other active facet dimensions.
  const facetCounts = useMemo(() => {
    const queryAll = section === 'creatures'
      ? catalogRows('creatures', language, filter.query, effectiveKind, {}).length
      : catalogRows(section, language, filter.query, '', {}, { ...initialRecipeFilter, sort: recipeSort }).length
    if (section === 'creatures') {
      const kind: Record<string, number> = {}
      if (!creatureCategory) {
        for (const key of facetKeys.creatures) {
          kind[key] = catalogRows('creatures', language, filter.query, key, filter.conditions).length
        }
      }
      const groups: Record<string, number> = {}
      for (const groupKey of creatureGroups) {
        groups[groupKey] = catalogRows('creatures', language, filter.query, effectiveKind, { ...filter.conditions, group: groupKey }).length
      }
      const conditions: Record<string, Record<string, number>> = {}
      for (const field of conditionFields) {
        const counts: Record<string, number> = {}
        for (const key of optionsFor(field, creatureCategory)) {
          counts[key] = catalogRows('creatures', language, filter.query, effectiveKind, { ...filter.conditions, [field]: key }).length
        }
        conditions[field] = counts
      }
      return { all: queryAll, kind, groups, cookware: {} as Record<string, number>, difficulty: {} as Record<string, number>, hasEffect: 0, conditions }
    }
    if (section === 'recipes') {
      const kind: Record<string, number> = {}
      for (const key of facetKeys.recipes) {
        kind[key] = catalogRows('recipes', language, filter.query, key, {}, filter.recipe).length
      }
      const cookware: Record<string, number> = {}
      for (const key of recipeCookwares) {
        cookware[key] = catalogRows('recipes', language, filter.query, filter.kind, {}, { ...filter.recipe, cookware: key }).length
      }
      const difficulty: Record<string, number> = {}
      for (const key of recipeDifficulties) {
        difficulty[key] = catalogRows('recipes', language, filter.query, filter.kind, {}, { ...filter.recipe, difficulty: key }).length
      }
      const hasEffect = catalogRows('recipes', language, filter.query, filter.kind, {}, { ...filter.recipe, hasEffect: true }).length
      return { all: queryAll, kind, groups: {} as Record<string, number>, cookware, difficulty, hasEffect, conditions: {} as Record<string, Record<string, number>> }
    }
    const kind: Record<string, number> = {}
    for (const key of facetKeys[section]) {
      kind[key] = catalogRows(section, language, filter.query, key).length
    }
    return { all: queryAll, kind, groups: {} as Record<string, number>, cookware: {} as Record<string, number>, difficulty: {} as Record<string, number>, hasEffect: 0, conditions: {} as Record<string, Record<string, number>> }
  }, [section, creatureCategory, creatureGroups, effectiveKind, language, filter.query, filter.kind, filter.conditions, filter.recipe, recipeSort])

  const creatureChoices = section === 'creatures' ? [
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
  const multiChoices = section === 'creatures' ? creatureChoices : recipeChoices
  const searchKey = section === 'creatures' && creatureCategory ? creatureCategory : section
  const searchControl = <CatalogSearchInput aria-label={t('search.' + searchKey)} placeholder={t('search.' + searchKey)}
    submitLabel={t('submit')} clearLabel={t('clearSearch')} onClear={() => onChange({ ...filter, query: '' })}
    value={filter.query} onChange={e => onChange({ ...filter, query: e.target.value })} />
  return <>
    <h1 className="mb-4 text-2xl font-bold lg:sr-only">{section === 'creatures' && creatureCategory ? t('kinds.' + creatureCategory) : t('sections.' + section)}</h1>
    {section === 'creatures' ? <div className="handbook-tools mb-4 space-y-3" data-section="creatures" data-testid="creature-filter-toolbar">
      <div className="recipe-toolbar-row">
        <CatalogFacetTrack className="handbook-track">
          <CatalogFacetOption inline active={(Boolean(creatureCategory) || !filter.kind) && !hasConditions} testId="creature-filter-all"
            label={<FacetLabel label={t('all')} count={facetCounts.all} />}
            onClick={() => onChange({ ...filter, kind: '', conditions: {} })} />
          {!creatureCategory && <CatalogFacetGroup label={t('category')} count={Number(Boolean(filter.kind))} testId="creature-filter-category">
            {facetKeys.creatures.map(key => <CatalogFacetOption key={key} active={filter.kind === key}
              testId={`creature-category-${key}`} label={<FacetLabel label={t('kinds.' + key)} count={facetCounts.kind[key] ?? 0} />}
              onClick={() => { location.hash = 'creatures/' + key }} />)}
          </CatalogFacetGroup>}
          {conditionFields.map(field => {
            const activeValue = filter.conditions[field] ?? ''
            return <CatalogFacetGroup key={field} label={t(conditionLabel[field])} count={Number(Boolean(activeValue))} testId={`creature-filter-${field}`}>
              {optionsFor(field, creatureCategory).map(key => <CatalogFacetOption key={key} active={activeValue === key}
                testId={`creature-${field}-${key}`} label={<FacetLabel label={term(language, key)} count={facetCounts.conditions[field]?.[key] ?? 0} />}
                onClick={() => onChange({ ...filter, conditions: { ...filter.conditions, [field]: activeValue === key ? '' : key } })} />)}
            </CatalogFacetGroup>
          })}
        </CatalogFacetTrack>
        {searchControl}
      </div>
      {creatureGroups.length > 0 && <div className="creature-group-strip" role="group" aria-label={t('creatureGroup')} data-testid="creature-group-filters">
        {creatureGroups.map(groupKey => {
          const active = filter.conditions.group === groupKey
          return <button key={groupKey} type="button" aria-pressed={active}
            data-testid={`creature-group-${groupKey}`}
            onClick={() => onChange({ ...filter, conditions: { ...filter.conditions, group: active ? '' : groupKey } })}>
            <FacetLabel label={term(language, groupKey)} count={facetCounts.groups[groupKey] ?? 0} />
          </button>
        })}
      </div>}
      <CatalogSelectedFilters label={t('filters')} clearLabel={t('reset')} choices={creatureChoices}
        onClear={() => onChange({ ...filter, kind: '', conditions: {} })} />
    </div> : section === 'recipes' ? <div className="handbook-tools recipe-tools" data-testid="recipe-filter-toolbar">
      <div className="recipe-toolbar-row">
        <CatalogFacetTrack className="handbook-track">
          <CatalogFacetOption inline active={!hasRecipeFilters} testId="recipe-filter-all"
            label={<FacetLabel label={t('all')} count={facetCounts.all} />}
            onClick={() => onChange({ ...filter, kind: '', recipe: { ...initialRecipeFilter, sort: recipeSort } })} />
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
        </CatalogFacetTrack>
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
        {searchControl}
      </div>
      <CatalogSelectedFilters label={t('filters')} clearLabel={t('reset')} choices={recipeChoices}
        onClear={() => onChange({ ...filter, kind: '', recipe: { ...initialRecipeFilter, sort: recipeSort } })} />
    </div> : <div className="handbook-tools recipe-toolbar-row mb-4" role="group" aria-label={t(section === 'neighbors' ? 'encounterLocation' : 'category')}>
        <CatalogFacetTrack className="handbook-track">{['', ...facetKeys[section]].map(key =>
          <CatalogFacetOption key={key} inline active={filter.kind === key}
            testId={`${section}-filter-${key || 'all'}`}
            label={<FacetLabel label={key ? t('kinds.' + key) : t('all')} count={key ? (facetCounts.kind[key] ?? 0) : facetCounts.all} />}
            onClick={() => onChange({ ...filter, kind: key === filter.kind ? '' : key })} />)}</CatalogFacetTrack>
      {searchControl}
    </div>}
    {!rows.length && (hasQuery || hasConditions || hasRecipeFilters) && <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
      <p role="status">{t('empty')}</p>
      {hasQuery && <button type="button" className={textLink}
        onClick={() => onChange(multiChoices.length || !allRows.length || !filter.kind ? { ...filter, query: '' } : initialFilter)}>
        {multiChoices.length || !allRows.length || !filter.kind ? t('clearSearch') : t('reset')}
      </button>}
    </div>}
    <ul className="handbook-grid" data-section={section}>{rows.map(row => renderCatalogCard(row, section, language))}<li className="handbook-contribute-slot min-w-0"><Contribution section={section} categories={facetKeys[section]} current={effectiveKind} entries={allRows}/></li></ul>
  </>
}

function renderCatalogCard(row: ReturnType<typeof catalogRows>[number], section: Section, language: Language) {
  return <CatalogCardEntry key={section + ':' + row.id} row={row} section={section} language={language} />
}

function CatalogCardEntry({ row, section, language }: {
  row: ReturnType<typeof catalogRows>[number]; section: Section; language: Language
}) {
  const { t } = useTranslation()
  const props = { row, section }
  if (section === 'neighbors') {
    const n = neighbors.find(x => x.id === row.id)!
    return <HandbookCard {...props} icon={Users} submeta={<Birthday neighbor={n} language={language} />}>
      <PreferenceFacts neighbor={n} language={language} />
    </HandbookCard>
  }
  if (section === 'recipes') {
    const r = recipes.find(x => x.id === row.id)!
    return <HandbookCard {...props} icon={CookingPot} badge={<CardBadge>{t('kinds.' + r.kind)}</CardBadge>}>
      <CardField tone="accent" icon={Soup} label={t('ingredients')}>
        {r.ingredients.length > 0 ? recipeIngredients(r, language, true) : t('miracleFormula', { kind: t('kinds.' + r.kind) })}
      </CardField>
      <CardField tone="muted" icon={ChefHat} label={t('cookware')}><PhraseList items={[nameOf(language, r.cookware),
        r.difficulty && t('difficulties.' + r.difficulty), r.dishQuality && t('dishQualities.' + r.dishQuality)]} /></CardField>
      {r.unlock && <CardField slot="source" tone="muted" icon={BookOpen} label={t('cardSource')}><CardSource recipe={r} language={language} /></CardField>}
      {r.effect && <CardField slot="effect" tone="effect" icon={Sparkles} label={t('effectLabel')}>{t('recipeEffects.' + r.effect)}</CardField>}
      {r.stamina !== undefined && <CardField slot="stamina" tone="muted" icon={Heart} label={t('cardStamina')}><span className="handbook-stat">+{r.stamina}</span></CardField>}
    </HandbookCard>
  }
  if (section === 'creatures') {
    const c = creatureById.get(row.id)!
    const icon = creatureCategoryIcon[c.category as CreatureCategory] ?? Fish
    return <HandbookCard {...props} icon={icon} badge={<CardBadge>{t('kinds.' + c.category)}</CardBadge>}>
      <CardField tone="accent" icon={BookOpen} label={t('creatureGroup')}>{term(language, c.group)}</CardField>
      <CardField tone="muted" icon={MapPin} label={t('creatureHabitat')}><PhraseList items={[term(language, c.habitat), term(language, c.region)]} /></CardField>
      <CardField tone="muted" icon={CalendarDays} label={t('creatureTime')}><PhraseList items={[term(language, c.season), term(language, c.activeTime)]} /></CardField>
      <CardField tone="muted" icon={CloudSun} label={t('creatureWeather')}>{term(language, c.weather)}</CardField>
      <CardField tone="muted" icon={Ruler} label={t('creatureSize')}><span className="tabular-nums">{c.lengthLi ? c.lengthLi + '\u00a0' + t('unitLi') : t('lengthUnknown')}</span></CardField>
    </HandbookCard>
  }
  const flower = flowers.get(row.id)
  if (flower) {
    const ways = parentsOf(row.id)
    return <HandbookCard {...props} art={<FlowerIcon id={row.id} card/>}
      submeta={<span className="text-xs text-muted-foreground">{t('kinds.flowers')}</span>}>
      <CardField tone="accent" icon={Leaf} label={t('breeding.listedMethods')}>{t('breeding.methods.' + flower.method)}</CardField>
      {ways.length > 0 && <CardField tone="muted" icon={Sprout} label={t('breeding.route')}>{ways.map(({ parents: [a, b] }) =>
        <div key={a + ':' + b} className="flex flex-wrap items-center gap-1">
          <FlowerLabel id={a}/>{a === b ? '×2' : <>+ <FlowerLabel id={b}/></>}
        </div>)}</CardField>}
    </HandbookCard>
  }
  const plant = plantEntryOf(row.id)!
  return <HandbookCard {...props} icon={Sprout} badge={<CardBadge>{t('kinds.' + plant.plant)}</CardBadge>}>
    <CardField tone="accent" icon={CookingPot} label={t('usedIn')}><PlantRecipes ids={plant.recipes} language={language} /></CardField>
    {plant.obtain && <CardField tone="muted" icon={Sprout} label={t('obtain')}>{t(plant.obtain)}</CardField>}
  </HandbookCard>
}

function PlantRecipes({ids,language}: {ids: string[]; language: Language}) {
  const { t } = useTranslation()
  const matched = recipes.filter(r => ids.includes(r.id))
  const preview = matched.slice(0, 3)
  const rest = matched.slice(3)
  const sep = t('separator')
  const link = (r: Recipe) => <a className={textLink} href={'#recipes/' + r.id}>{nameOf(language, r.key)}</a>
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

function HandbookCard({ row, section, icon, art, badge, submeta, children }: {
  row: ReturnType<typeof catalogRows>[number]; section: Section; icon?: LucideIcon; art?: React.ReactNode
  badge?: React.ReactNode; submeta?: React.ReactNode; children: React.ReactNode
}) {
  return <li data-record={row.id} data-catalog={section} className="handbook-card">
    <div className="handbook-plate" data-flower-plate={art ? true : undefined}>
      {icon ? <CatalogImage src={row.image} icon={icon} badge={badge} /> : art}
      <div className="handbook-foot">
        <h2 className="handbook-title"><a href={'#' + section + '/' + row.id}>{row.title}</a></h2>
        {submeta}
      </div>
    </div>
    <dl className="handbook-copy handbook-fields">{children}</dl>
  </li>
}

function CardBadge({ children }: { children: React.ReactNode }) {
  return <span className="handbook-corner-badge">{children}</span>
}

function CardField({ tone, slot, icon: Icon, label, children }: {
  tone: CardTone; slot?: 'stamina' | 'source' | 'effect'; icon: LucideIcon; label: string; children: React.ReactNode
}) {
  return <div className="handbook-field" data-tone={tone} data-slot={slot}><dt><Icon aria-hidden />{label}</dt><dd>{children}</dd></div>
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
  return <>{neighbor && <><a href={'#neighbors/' + neighbor.id} className={textLink}>{nameOf(language, neighbor.key)}</a>{' '}</>}
    <Popover><PopoverTrigger className="recipe-source-trigger">{label}<ChevronDown aria-hidden /></PopoverTrigger>
      <PopoverContent align="start" aria-label={t('cardSource')} className="max-w-[90vw] text-sm"><RecipeSource recipe={recipe} language={language} /></PopoverContent>
    </Popover></>
}

function Fact({label,children,muted=false}:{label:string;children:React.ReactNode;muted?:boolean}) {
  return <div className="contents">
    <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
    <dd className={`min-w-0 break-words ${muted ? 'text-muted-foreground' : 'text-foreground'}`}>{children}</dd></div>
}
function Birthday({neighbor, language}: {neighbor: typeof neighbors[number]; language: Language}) {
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
    return <><a href={'#neighbors/' + n.id} className={textLink}>{nameOf(language, n.key)}</a><span> · {detail}</span></>
  }
  if (recipe.unlock === 'miracle') return t('miracleSource', { kind: t('kinds.' + recipe.kind) })
  return t(recipe.unlock === 'story' ? 'storySource' : recipe.unlock === 'banquet' ? 'unlockBanquet' : 'unlockFriend')
}
function PreferenceFacts({ neighbor, language }: { neighbor: typeof neighbors[number]; language: Language }) {
  const { t } = useTranslation()
  const { positive, negative, avoid = [] } = preferenceNotes[neighbor.key]
  const sep = t('separator')
  const gifts = (items: typeof neighbor.gifts, trailing = false) => items.map((gift, i) => (
    <span key={gift.key} className="handbook-item">
      {gift.recipe ? <a className={textLink} href={'#recipes/' + gift.recipe}>{nameOf(language, gift.key)}</a> : nameOf(language, gift.key)}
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
    <CardField tone="rose" icon={Heart} label={t('likedLabel')}>{gifts(neighbor.gifts)}</CardField>
    <CardField tone="teal" icon={Leaf} label={t('favorableLabel')}>{tags(positive)}</CardField>
    <CardField tone="violet" icon={HeartCrack} label={t('dislikedLabel')}>{gifts(avoid, negative.length > 0)}{tags(negative)}</CardField>
  </>
}
function Back({ section, destination = section, label }: { section: Section; destination?: string; label?: string }) {
  const { t } = useTranslation()
  return <a href={'#' + destination} className="mb-4 inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
    <ChevronLeft className="size-4" aria-hidden />{t('backCatalog',{section: label ?? t('sections.'+section)})}
  </a>
}

function NeighborPage({ id, language }: { id: string; language: Language }) {
  const { t } = useTranslation()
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

function recipeIngredients(recipe: Recipe, language: Language, compact = false) {
  const slots = new Map<string, {key: Recipe['ingredients'][number]; label:string; count:number}>()
  const firstGrade = recipe.quality?.[0]
  const commonGrade = compact && firstGrade && recipe.ingredients.length > 1 &&
    recipe.ingredients.every((_, index) => recipe.quality?.[index] === firstGrade) ? firstGrade : undefined
  recipe.ingredients.forEach((key,i)=>{
    const label = ingredientLabel(language, key, commonGrade ? undefined : recipe.quality?.[i])
    const prev=slots.get(label)
    if(prev) prev.count++; else slots.set(label,{key,label,count:1})
  })
  const entries = [...slots.values()]
  return <span className="formula">{commonGrade && <><span className="formula-grade">{catalogText[language].quality[commonGrade]}:</span>{' '}</>}{entries.map(({key,label,count}, index)=>{
    const plant = plantEntryOf(key)
    return <span className="formula-slot" key={key+label}>
      {plant ? <a className={textLink} href={'#plants/'+plant.id}>{label}</a> : <span>{label}</span>}<b className="formula-count">{'\u00a0'}×{count}</b>{index < entries.length - 1 ? ' ' : ''}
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
    [t('ingredients'), r.ingredients.length > 0 ? recipeIngredients(r, language) : t('miracleFormula', { kind: t('kinds.' + r.kind) })],
    [t('cookware'), nameOf(language, r.cookware)],
    [t('method'), t(cookingMethod[r.cookware])],
  ]
  facts.push([t('unlock'), r.unlock ? <RecipeSource recipe={r} language={language} /> : t('unlockUnknown')])
  return <article><Back section="recipes" />
    <div className="flex items-center gap-4">
      <CatalogImage key={r.id} src={recipeIcons[r.key].url} icon={CookingPot} large />
      <h1 className="min-w-0 text-2xl font-bold">{nameOf(language, r.key)}</h1>
    </div>
    <dl className="mt-6 max-w-2xl divide-y divide-border border-y border-border text-sm">
      {facts.map(([label, value]) =>
        <div key={label} className="grid grid-cols-[5rem_1fr] gap-4 py-3"><dt className="font-semibold">{label}</dt><dd>{value}</dd></div>)}
    </dl>
    {recipients.map(([group,label]) => group.length > 0 && <section key={label} className="mt-6"><h2 className={subheading}>{t(label)}</h2>
      {group.map(n => <a key={n.id} className={textLink} href={'#neighbors/' + n.id}>{nameOf(language, n.key)}</a>)}</section>)}
  </article>
}

function PlantPage({id,language}:{id:string;language:Language}) {
  const {t}=useTranslation()
  const flower = flowers.get(id)
  if (flower) {
    const plans = timelines(id)
    const children = [...new Set(offspringOf(id).map(c => c.result))]
    const link = (key: string) => <a href={'#plants/' + key} className={textLink}><FlowerLabel id={key}/></a>
    return <article className="max-w-2xl"><Back section="plants" destination="plants/flowers"/>
      <h1 className="text-2xl font-bold"><FlowerLabel id={id}/></h1>
      <dl className="mt-4 text-sm"><Fact label={t('breeding.listedMethods')}>{t('breeding.methods.' + flower.method)}</Fact></dl>
      <h2 className="mt-6 mb-3 text-lg font-semibold">{t('breeding.route')}</h2>
      {plans.length ? plans.map((plan, index) => <section key={index}>
        {plans.length > 1 && <h3>{t('breeding.option', { n: index + 1 })}</h3>}
        <ol className="divide-y divide-border border-y border-border">{plan.map((cross, i) =>
          <li key={cross.result} className="flex items-baseline gap-3 py-3 text-sm" data-breeding-step>
            <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">{t('breeding.step', { n: i + 1 })}</span>
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
              {cross.parents[0] === cross.parents[1]
                ? <span className="inline-flex items-center gap-1">{link(cross.parents[0])}<span>×2</span></span>
                : <>{link(cross.parents[0])}<span>+</span>{link(cross.parents[1])}</>}
              <span className="inline-flex max-w-full items-center gap-2"><span>→</span><strong>
                {cross.result === id ? <FlowerLabel id={id}/> : link(cross.result)}
              </strong></span>
            </div>
          </li>)}</ol></section>)
        : <p className="text-sm text-muted-foreground">{t('breeding.unknown')}</p>}
      {children.length > 0 && <section className="mt-6"><h2 className={subheading}>{t('breeding.offspring')}</h2>
        <ul className="space-y-2 text-sm">{children.map(k => <li key={k}>{link(k)}</li>)}</ul></section>}
    </article>
  }
  const item=plantEntryOf(id)
  if(!item) return <><Back section="plants"/><h1>{t('missing')}</h1></>
  return <article><Back section="plants"/><div className="flex items-center gap-4"><CatalogImage src={ingredientIcons[item.id].url} icon={Sprout} large/>
    <h1 className="text-2xl font-bold">{nameOf(language,item.id)}</h1></div>
    <dl className="my-4 grid max-w-2xl grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-2 text-sm"><Fact label={t('category')}>{t('kinds.'+item.plant)}</Fact>
    {item.obtain && <Fact label={t('obtain')}>{t(item.obtain)}</Fact>}</dl>
    <h2 className={subheading}>{t('usedIn')}</h2><ul className="space-y-1">{recipes.filter(r=>item.recipes.includes(r.id)).map(r=>
      <li key={r.id}><a href={'#recipes/'+r.id} className={textLink}>{nameOf(language,r.key)}</a></li>)}</ul></article>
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
    [t('creatureQuality'), t('quality.' + creature.quality)],
    [t('creatureSize'), creature.lengthLi ? creature.lengthLi + ' ' + t('unitLi') : t('lengthUnknown')],
    [t('creatureGroup'), term(language,creature.group)], [t('creatureRegion'), term(language,creature.region)],
    [t('creatureHabitat'), term(language,creature.habitat)], [t('creatureSeason'), term(language,creature.season)],
    [t('creatureTime'), term(language,creature.activeTime)], [t('creatureWeather'), term(language,creature.weather)],
  ]
  return <article><Back section="creatures" destination={destination} label={backLabel} />
    <div className="flex items-center gap-4">
      <CatalogImage src={creature.icon ?? ''} icon={creatureCategoryIcon[category] ?? Fish} large />
      <div className="min-w-0"><h1 className="text-2xl font-bold">{creatureName(language, creature)}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('kinds.' + creature.category)} · {term(language, creature.group)}</p></div>
    </div>
    <dl className="mt-6 max-w-2xl divide-y divide-border border-y border-border text-sm">
      {facts.map(([label, value]) => <div key={label} className="grid grid-cols-[6rem_1fr] gap-4 py-3"><dt className="font-semibold">{label}</dt><dd>{value}</dd></div>)}
    </dl>
  </article>
}

export function App() {
  const requestedRoute = useSyncExternalStore(listen, readRoute)
  const route = resolvePublicRoute(requestedRoute)
  const [raw, subroute] = route.split('/')
  const section = raw as Section | 'changelog'
  const flowerList = route === 'plants/flowers'
  const creatureCategory = section === 'creatures' && isCreatureCategory(subroute) ? subroute : undefined
  const id = flowerList || creatureCategory ? undefined : subroute
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage as Language
  const [filters, setFilters] = useState<Record<string, Filter>>({})
  const filterKey = section === 'creatures' ? (creatureCategory ? `creatures/${creatureCategory}` : 'creatures') : section
  const stored = filters[filterKey] ?? initialFilter
  const filter = section === 'plants' ? { ...stored, kind: flowerList ? 'flowers' : stored.kind === 'flowers' ? '' : stored.kind } : stored
  const updateFilter = (next: Filter) => {
    setFilters(f => ({ ...f, [filterKey]: next }))
    if (section === 'plants' && (next.kind === 'flowers') !== flowerList) {
      location.hash = next.kind === 'flowers' ? 'plants/flowers' : 'plants'
    }
  }
  const activeNav = section === 'creatures'
    ? (creatureCategory ? `creatures/${creatureCategory}` : id ? `creatures/${creatureById.get(id)?.category ?? ''}`.replace(/\/$/, '') : 'creatures')
    : section
  const entry = section !== 'changelog' && id && catalogRows(section,language,'','').find(e=>e.id===id)
  const title = section === 'changelog'
    ? t('history.title')
    : entry
      ? entry.title
      : section === 'creatures' && creatureCategory
        ? t('kinds.' + creatureCategory)
        : t('sections.' + section)
  useDocumentTitle(title + ' · ' + t('site'))
  useEffect(() => {
    if (requestedRoute !== route) history.replaceState(null, '', '#' + route)
  }, [requestedRoute, route])
  useEffect(() => { trackPageview(import.meta.env.BASE_URL + route) }, [route])
  return <Shell section={section} route={route} activeNav={activeNav}>
    {section === 'changelog' ? <ChangelogPage language={language} /> : id ? (section === 'neighbors' ? <NeighborPage id={id} language={language} /> : section==='recipes' ? <RecipePage id={id} language={language} /> : section === 'plants' ? <PlantPage id={id} language={language}/> : <CreaturePage id={id} language={language}/>)
      : <CatalogList section={section} creatureCategory={creatureCategory} language={language} filter={filter} onChange={updateFilter} />}
  </Shell>
}
