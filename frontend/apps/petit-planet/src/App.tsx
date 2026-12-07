import { useEffect, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowUp, ArrowUpDown, CakeSlice, ChevronLeft, CookingPot, Fish, Gift, Heart, HeartCrack, Leaf, Sprout, Users, type LucideIcon } from 'lucide-react'
import { CatalogFacetGroup, CatalogFacetOption, CatalogFacetTrack, CatalogSearchInput, CatalogSelectedFilters, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, useDocumentTitle } from '@gamemap/ui'
import { trackPageview } from '@gamemap/map-shell'
import { catalogRows, catalogText, creatureName, creatures, dislikedBy, likedBy, nameOf, neighbors, plantEntryOf, preferenceNotes, recipes, resolvePublicRoute, type Language, type Recipe, type RecipeFilters, type RecipeSort, type Section } from './data'
import { ingredientIcons, neighborPortraits, recipeIcons } from './artwork'
import { ChangelogPage } from './ChangelogPage'
import { Contribution } from './Contribution'
import { Shell } from './Shell'
import { conditionFields, creatureById, optionsFor, term, type Conditions } from './creatures'

function listen(fn: () => void) {
  window.addEventListener('hashchange', fn)
  return () => window.removeEventListener('hashchange', fn)
}
const readRoute = () => location.hash.slice(1).replace(/^\//, '') || 'neighbors'
const textLink = 'font-medium text-[var(--arkive-nav-active)] underline decoration-[var(--arkive-nav-active)]/35 underline-offset-2 transition-colors hover:decoration-current focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring'
const subheading = 'mb-3 text-base font-semibold'
const metaPill = 'inline-flex items-center rounded-sm bg-secondary px-1.5 py-0.5 text-xs font-medium leading-snug text-secondary-foreground ring-1 ring-inset ring-border/60'
const facetKeys = {
  neighbors: ['taffehT31', 'hexiaH83', 'hexiaH84'],
  recipes: ['main', 'soup', 'stirFry', 'stew', 'fried', 'bbq', 'dessert', 'drink'],
  plants: ['crop','flowers','scenery','forage'], creatures: ['water','land','coast'],
} as const
const recipeCookwares = ['blender', 'oven', 'pot'] as const
const recipeDifficulties = ['simple', 'signature', 'banquet', 'special'] as const
const sortFields = ['default', 'quality', 'stamina'] as const
const cookingMethod = { pot: 'methodPot', oven: 'methodOven', blender: 'methodBlender' } as const
const conditionLabel = { region: 'creatureRegion', habitat: 'creatureHabitat', season: 'creatureSeason', activeTime: 'creatureTime', weather: 'creatureWeather' } as const
const initialRecipeFilter: RecipeFilters = { cookware: '', difficulty: '', hasEffect: false, sort: 'default' }
const initialFilter = { query: '', kind: '', conditions: {} as Conditions, recipe: initialRecipeFilter }
type Filter = typeof initialFilter

function CatalogImage({ src, icon: Icon, large = false }: { src: string; icon: LucideIcon; large?: boolean }) {
  const [failed, setFailed] = useState(false)
  return <span aria-hidden className={`relative grid shrink-0 place-items-center overflow-hidden text-muted-foreground ${large ? 'size-24 rounded-lg border border-border/70 bg-[radial-gradient(circle_at_50%_45%,var(--arkive-filter-active)_0%,var(--card)_78%)] p-2' : 'handbook-art'}`}>
    {failed || !src ? <Icon className="size-6" strokeWidth={1.5} />
      : <img src={import.meta.env.BASE_URL + src.slice(1)} alt=""
          className="size-full rounded-sm object-contain"
          referrerPolicy="no-referrer" decoding="async" onError={() => setFailed(true)} />}
  </span>
}

function CatalogList({ section, language, filter, onChange }: {
  section: Section; language: Language; filter: Filter; onChange: (f: Filter) => void
}) {
  const { t } = useTranslation()
  const rows = catalogRows(section, language, filter.query, filter.kind, filter.conditions, filter.recipe)
  const allRows = catalogRows(section, language, '', '')
  const hasConditions = section === 'creatures' && Object.values(filter.conditions).some(Boolean)
  const hasRecipeFilters = section === 'recipes' && Boolean(filter.kind || filter.recipe.cookware || filter.recipe.difficulty || filter.recipe.hasEffect)
  const hasQuery = filter.query.trim().length > 0
  const creatureChoices = section === 'creatures' ? [
    ...(filter.kind ? [{
      key: `kind-${filter.kind}`,
      label: t('kinds.' + filter.kind),
      onRemove: () => onChange({ ...filter, kind: '' }),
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
  const recipeSort = filter.recipe.sort ?? 'default'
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
  const searchControl = <CatalogSearchInput aria-label={t('search.' + section)} placeholder={t('search.' + section)}
    submitLabel={t('submit')} clearLabel={t('clearSearch')} onClear={() => onChange({ ...filter, query: '' })}
    value={filter.query} onChange={e => onChange({ ...filter, query: e.target.value })} />
  return <>
    <h1 className="mb-4 text-2xl font-bold lg:sr-only">{t('sections.' + section)}</h1>
    {section === 'creatures' ? <div className="handbook-tools mb-4 space-y-3" data-testid="creature-filter-toolbar">
      <div className="recipe-toolbar-row">
        <CatalogFacetTrack className="handbook-track"><CatalogFacetOption inline active={!filter.kind && !hasConditions} label={t('all')} onClick={() => onChange({ ...filter, kind: '', conditions: {} })} />
          <CatalogFacetGroup label={t('category')} count={Number(Boolean(filter.kind))} testId="creature-filter-category">
            {facetKeys.creatures.map(key => <CatalogFacetOption key={key} active={filter.kind === key}
              testId={`creature-category-${key}`} label={t('kinds.' + key)}
              onClick={() => onChange({ ...filter, kind: filter.kind === key ? '' : key })} />)}
          </CatalogFacetGroup>
          {conditionFields.map(field => {
            const activeValue = filter.conditions[field] ?? ''
            return <CatalogFacetGroup key={field} label={t(conditionLabel[field])} count={Number(Boolean(activeValue))} testId={`creature-filter-${field}`}>
              {optionsFor(field).map(key => <CatalogFacetOption key={key} active={activeValue === key}
                testId={`creature-${field}-${key}`} label={term(language, key)}
                onClick={() => onChange({ ...filter, conditions: { ...filter.conditions, [field]: activeValue === key ? '' : key } })} />)}
            </CatalogFacetGroup>
          })}
        </CatalogFacetTrack>
        {searchControl}
      </div>
      <CatalogSelectedFilters label={t('category')} clearLabel={t('reset')} choices={creatureChoices}
        onClear={() => onChange({ ...filter, kind: '', conditions: {} })} />
    </div> : section === 'recipes' ? <div className="handbook-tools recipe-tools" data-testid="recipe-filter-toolbar">
      <div className="recipe-toolbar-row">
        <CatalogFacetTrack className="handbook-track">
          <CatalogFacetOption inline active={!hasRecipeFilters} label={t('all')} testId="recipe-filter-all"
            onClick={() => onChange({ ...filter, kind: '', recipe: { ...initialRecipeFilter, sort: recipeSort } })} />
          {[
            { id: 'category', label: t('category'), options: facetKeys.recipes.map(key => ({ key, label: t('kinds.' + key), active: filter.kind === key,
              toggle: () => onChange({ ...filter, kind: filter.kind === key ? '' : key }) })) },
            { id: 'cookware', label: t('cookware'), options: recipeCookwares.map(key => ({ key, label: nameOf(language, key), active: filter.recipe.cookware === key,
              toggle: () => onChange({ ...filter, recipe: { ...filter.recipe, cookware: filter.recipe.cookware === key ? '' : key } }) })) },
            { id: 'difficulty', label: t('difficultyLabel'), options: recipeDifficulties.map(key => ({ key, label: t('difficulties.' + key), active: filter.recipe.difficulty === key,
              toggle: () => onChange({ ...filter, recipe: { ...filter.recipe, difficulty: filter.recipe.difficulty === key ? '' : key } }) })) },
          ].map(group => <CatalogFacetGroup key={group.id} label={group.label} testId={`recipe-filter-${group.id}`}
            count={Number(group.options.some(option => option.active))}>
            {group.options.map(option => <CatalogFacetOption key={option.key} active={option.active} label={option.label}
              testId={`recipe-${group.id}-${option.key}`} onClick={option.toggle} />)}
          </CatalogFacetGroup>)}
          <CatalogFacetOption inline active={Boolean(filter.recipe.hasEffect)} label={t('hasEffect')} testId="recipe-filter-effect"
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
          <CatalogFacetOption key={key} inline active={filter.kind === key} label={key ? t('kinds.' + key) : t('all')}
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
    <ul className={section === 'recipes' ? 'recipe-grid' : 'handbook-grid'}>{rows.map(row => {
      const n = section === 'neighbors' && neighbors.find(x => x.id === row.id)
      const r = section === 'recipes' && recipes.find(x => x.id === row.id)
      const c = section === 'creatures' && creatureById.get(row.id)
      const plant = !n && !r && !c && plantEntryOf(row.id)
      const url = '#' + section + '/' + row.id
      if (r) return <RecipeCard key={r.id} recipe={r} language={language} image={row.image} title={row.title} />
      return <li key={row.id} data-record={row.id} data-catalog={section} className="handbook-card">
        <div className="handbook-plate">
          <CatalogImage src={row.image} icon={n ? Users : c ? Fish : Sprout} />
          <h2 className="handbook-title"><a href={url}>{row.title}</a></h2>
          {n && <Birthday neighbor={n} language={language} />}
        </div>
        <div className="handbook-copy">
        <dl className={n ? 'preference-list' : 'entry-facts'}>
          {n && <PreferenceFacts neighbor={n} language={language} />}
          {plant && <><Fact label={t('category')}><span className={metaPill}>{t('kinds.'+plant.plant)}</span></Fact>
            {plant.obtain && <Fact label={t('obtain')} muted>{t(plant.obtain)}</Fact>}
            <Fact label={t('usedIn')}>{plant.recipes.map((recipeId, i) => {
              const recipe = recipes.find(value => value.id === recipeId)
              if (!recipe) return null
              return <span key={recipe.id}>{i > 0 && t('separator')}<a className={textLink} href={'#recipes/' + recipe.id}>{nameOf(language, recipe.key)}</a></span>
            })}</Fact></>}
          {c && <>
            <Fact label={t('category')}>{t('kinds.' + c.category)}</Fact>
            <Fact label={t('creatureSize')}><strong className="tabular-nums">{c.lengthLi ? c.lengthLi + ' ' + t('unitLi') : t('lengthUnknown')}</strong></Fact>
            <Fact label={t('creatureHabitat')}>{term(language,c.habitat)} · {term(language,c.region)}</Fact>
            <Fact label={t('creatureSeason')}>{term(language,c.season)}</Fact>
            <Fact label={t('creatureTime')}>{term(language,c.activeTime)}</Fact>
            <Fact label={t('creatureWeather')}>{term(language,c.weather)}</Fact>
          </>}
        </dl></div>
      </li>
    })}<li className="min-w-0"><Contribution section={section} categories={facetKeys[section]} current={filter.kind} entries={allRows}/></li></ul>
  </>
}

function RecipeCard({recipe: r, language, title, image}: {recipe: Recipe; language: Language; title: string; image: string}) {
  const { t } = useTranslation()
  const url = '#recipes/' + r.id
  return <li className="recipe-card" data-record={r.id} data-catalog="recipes">
    <div className="recipe-heading">
      <a href={url} className="recipe-art" aria-label={title} tabIndex={-1}><CatalogImage src={image} icon={CookingPot} /></a>
      <h2><a href={url}>{title}</a> <small>{t('kinds.' + r.kind)}</small></h2>
    </div>
    <div className="recipe-formula"><span className="recipe-label">{t('recipeLabel')}</span>{recipeIngredients(r, language)}</div>
    <dl className="recipe-facts">
      <div><dt>{t('cookware')}</dt><dd>{nameOf(language, r.cookware)}
        {r.difficulty && <> · {t('difficulties.' + r.difficulty)}</>}
        {r.dishQuality && <> · <span className={`quality-${r.dishQuality}`}>{t('dishQualities.' + r.dishQuality)}</span></>}
      </dd></div>
      {r.stamina !== undefined && <div><dt>{t('cardStamina')}</dt><dd><b className="tabular-nums">+{r.stamina}</b></dd></div>}
      {r.effect && <div><dt>{t('effectLabel')}</dt><dd>{t('recipeEffects.' + r.effect)}</dd></div>}
      {r.unlock && <div><dt>{t('cardSource')}</dt><dd><RecipeSource recipe={r} language={language} /></dd></div>}
    </dl>
  </li>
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
  return <span className="birthday"><CakeSlice aria-hidden className="size-3.5" /><span className="sr-only">{t('birthday')}: </span>{date}</span>
}
function RecipeSource({recipe, language}: {recipe: Recipe; language: Language}) {
  const { t } = useTranslation()
  const n = neighbors.find(n => n.key === recipe.eventNeighbor)
  if (n) return <><a href={'#neighbors/' + n.id} className={textLink}>{nameOf(language, n.key)}</a><span> · {t('eventSource')}</span></>
  return t(recipe.unlock === 'story' ? 'storySource' : recipe.unlock === 'banquet' ? 'unlockBanquet' : 'unlockFriend')
}
function PreferenceFacts({ neighbor, language }: { neighbor: typeof neighbors[number]; language: Language }) {
  const { t } = useTranslation()
  const { positive, negative, avoid = [] } = preferenceNotes[neighbor.key]
  const gifts = (items: typeof neighbor.gifts) => items.map((gift, i) => <span key={gift.key}>{i > 0 && t('separator')}{gift.recipe
    ? <a className={textLink} href={'#recipes/' + gift.recipe}>{nameOf(language, gift.key)}</a>
    : nameOf(language, gift.key)}</span>)
  const tags = (keys: typeof positive) => keys.map(k => catalogText[language].prefTags[k]).join(t('separator'))
  return <>
    <div className="preference love"><dt><Heart aria-hidden />{t('likedLabel')}</dt><dd>{gifts(neighbor.gifts)}</dd></div>
    <div className="preference like"><dt><Leaf aria-hidden />{t('favorableLabel')}</dt><dd>{tags(positive)}</dd></div>
    <div className="preference dislike"><dt><HeartCrack aria-hidden />{t('dislikedLabel')}</dt><dd>{gifts(avoid)}{avoid.length > 0 && negative.length > 0 && t('separator')}{tags(negative)}</dd></div>
  </>
}
function Back({ section }: { section: Section }) {
  const { t } = useTranslation()
  return <a href={'#' + section} className="mb-4 inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
    <ChevronLeft className="size-4" aria-hidden />{t('backCatalog',{section:t('sections.'+section)})}
  </a>
}

function NeighborPage({ id, language }: { id: string; language: Language }) {
  const { t } = useTranslation()
  const n = neighbors.find(v => v.id === id)
  if (!n || !nameOf(language, n.key)) return <><Back section="neighbors" /><h1>{t('missing')}</h1></>
  const profile = catalogText[language].profiles[n.key]
  return <article><Back section="neighbors" />
    <div className="flex items-center gap-4">
      <CatalogImage key={n.id} src={neighborPortraits[n.key].url} icon={Users} large />
      <div className="min-w-0"><h1 className="text-2xl font-bold">{nameOf(language, n.key)}</h1>
        <Birthday neighbor={n} language={language} />
        {n.encounterZone && <p className="mt-1 text-xs font-medium text-muted-foreground">{t('encounterLocation')} · {t('kinds.' + n.encounterZone)}</p>}
        <p className="mt-2 text-sm text-muted-foreground">{profile}</p></div>
    </div>
    <section className="mt-6 border-t border-border pt-4">
      <h2 className={subheading}><Gift aria-hidden className="mr-2 inline size-5" />{t('gifts')}</h2>
      <dl className="preference-list max-w-2xl"><PreferenceFacts neighbor={n} language={language} /></dl>
    </section></article>
}

function recipeIngredients(recipe: Recipe, language: Language, linked = true) {
  const slots = new Map<string, {key: Recipe['ingredients'][number]; label:string; count:number}>()
  recipe.ingredients.forEach((key,i)=>{
    const q=recipe.quality?.[i], name=nameOf(language,key)
    const label=q ? (language==='zh-CN' ? catalogText[language].quality[q]+name : catalogText[language].quality[q]+' '+name.toLowerCase()) : name
    const prev=slots.get(label)
    if(prev) prev.count++; else slots.set(label,{key,label,count:1})
  })
  return <span className="formula">{[...slots.values()].map(({key,label,count})=>{
    const plant = linked ? plantEntryOf(key) : undefined
    return <span className="formula-slot" key={key+label}>
      {plant ? <a className={textLink} href={'#plants/'+plant.id}>{label}</a> : <span>{label}</span>}<b className="formula-count">×{count}</b>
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
    [t('ingredients'), recipeIngredients(r, language)],
    [t('cookware'), nameOf(language, r.cookware)],
    [t('method'), t(cookingMethod[r.cookware])],
  ]
  if (r.unlock) facts.push([t('unlock'), <RecipeSource recipe={r} language={language} />])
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
  const facts: [string, React.ReactNode][] = [
    [t('obtain'), t('creatureMethod.'+(creature.id === 'creature-coast-43004' ? 'trueLobster' : creature.category))],
    [t('creatureQuality'), t('quality.' + creature.quality)],
    [t('creatureSize'), creature.lengthLi ? creature.lengthLi + ' ' + t('unitLi') : t('lengthUnknown')],
    [t('creatureGroup'), term(language,creature.group)], [t('creatureRegion'), term(language,creature.region)],
    [t('creatureHabitat'), term(language,creature.habitat)], [t('creatureSeason'), term(language,creature.season)],
    [t('creatureTime'), term(language,creature.activeTime)], [t('creatureWeather'), term(language,creature.weather)],
  ]
  return <article><Back section="creatures" />
    <div className="flex items-center gap-4">
      <CatalogImage src={creature.icon ?? ''} icon={Fish} large />
      <div className="min-w-0"><h1 className="text-2xl font-bold">{creatureName(language, creature)}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('kinds.' + creature.category)}</p></div>
    </div>
    <dl className="mt-6 max-w-2xl divide-y divide-border border-y border-border text-sm">
      {facts.map(([label, value]) => <div key={label} className="grid grid-cols-[6rem_1fr] gap-4 py-3"><dt className="font-semibold">{label}</dt><dd>{value}</dd></div>)}
    </dl>
  </article>
}

export function App() {
  const requestedRoute = useSyncExternalStore(listen, readRoute)
  const route = resolvePublicRoute(requestedRoute)
  const [raw, id] = route.split('/')
  const section = raw as Section | 'changelog'
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage as Language
  const [filters, setFilters] = useState<Record<string, Filter>>({})
  const filterKey = language + ':' + section
  const entry = section !== 'changelog' && id && catalogRows(section,language,'','').find(e=>e.id===id)
  const title = section === 'changelog' ? t('history.title') : entry ? entry.title : t('sections.' + section)
  useDocumentTitle(title + ' · ' + t('site'))
  useEffect(() => {
    if (requestedRoute !== route) history.replaceState(null, '', '#' + route)
  }, [requestedRoute, route])
  useEffect(() => { trackPageview(import.meta.env.BASE_URL + route) }, [route])
  return <Shell section={section} route={route}>
    {section === 'changelog' ? <ChangelogPage language={language} /> : id ? (section === 'neighbors' ? <NeighborPage id={id} language={language} /> : section==='recipes' ? <RecipePage id={id} language={language} /> : section === 'plants' ? <PlantPage id={id} language={language}/> : <CreaturePage id={id} language={language}/>)
      : <CatalogList section={section} language={language} filter={filters[filterKey] ?? initialFilter}
        onChange={filter => setFilters(f => ({ ...f, [filterKey]: filter }))} />}
  </Shell>
}
