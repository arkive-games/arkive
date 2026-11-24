import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Layers } from 'lucide-react'
import {
  CatalogFacetGrid, CatalogFacetGroup, CatalogFacetOption, CatalogFacetTrack,
  CatalogSelectedFilters, cn, NotFoundMessage, toggleValue,
} from '@gamemap/ui'
import { energyCost, X_COST, type Bundle, type Card, type Character } from '../../lib/data'
import { iconUrl } from '../../lib/urls'
import { CardText, hasUpgrade } from '../../lib/cardText'
import type { CardFilter } from './useFilteredCards'

export const cardGridClass = 'grid grid-cols-2 gap-3 min-[480px]:grid-cols-3 sm:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6'

export function usePoolColors(bundle: Bundle | null): Record<string, string> {
  const colors: Record<string, string> = {}
  for (const c of bundle?.characters ?? []) {
    if (c.pool && c.color) colors[c.pool] = c.color
  }
  return colors
}

export function useCardLabels(bundle: Bundle | null) {
  const { t } = useTranslation()
  const category = (value: string) => t(`taxonomy.${value.toLowerCase()}`, { defaultValue: value })
  return {
    pool: (value: string) => {
      const character = bundle?.characters.find(c => c.pool === value)
      return (character && bundle?.characterText[character.id]?.name) ?? category(value)
    },
    category,
    cost: (value: number) => value === X_COST ? t('card.costX') : value < 0 ? t('card.unplayable') : String(value),
  }
}

export function CostBadge({ cost, className, highlight = false, star = false }: {
  cost: number; className?: string; highlight?: boolean; star?: boolean;
}) {
  const { t } = useTranslation()
  const label = useCardLabels(null).cost(cost)
  const title = `${t(star ? 'card.starCost' : 'card.cost')}: ${label}`
  return <span className={cn(
    'spire-cost inline-flex min-h-7 min-w-7 shrink-0 items-center justify-center gap-0.5 rounded-full border px-1 text-sm font-bold tabular-nums',
    className,
  )} title={title} aria-label={title} data-spire-color={highlight ? 'green' : undefined}>
    {star && <img className="spire-card-symbol" src={iconUrl('star_icon')} alt="" />}
    {label}
  </span>
}

export function CardArt({ card, className }: { card: Card; className?: string }) {
  const [failedIcon, setFailedIcon] = useState<string>()
  if (!card.icon || failedIcon === card.icon) {
    return <div className={cn('grid place-items-center text-muted-foreground', className)}>
      <Layers className="size-8" aria-hidden />
    </div>
  }
  return <img src={iconUrl(card.icon)} alt="" loading="lazy"
    onError={() => setFailedIcon(card.icon)} className={cn('object-contain', className)} />
}

export function CardTile({ card, bundle, poolColor, deck }: { card: Card; bundle: Bundle; poolColor?: string; deck?: string }) {
  const { category } = useCardLabels(null)
  const { t } = useTranslation()
  const name = bundle.cardText[card.id]?.name ?? card.id
  const preview = canPreviewUpgrade(card)
  const face = (upgraded: boolean) => {
    const color = upgraded ? 'green' : undefined
    const upgrade = upgraded ? card.upgrade : undefined
    const cost = upgrade?.cost ?? energyCost(card)
    const stars = upgrade?.starCost ?? card.starCost ?? -1
    return <>
      <span className="absolute top-2 left-2 flex flex-wrap gap-1">
        <CostBadge cost={cost} highlight={cost !== energyCost(card)} />
        {stars !== -1 && <CostBadge star cost={stars} highlight={stars !== card.starCost} />}
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="px-3 pt-2 text-sm leading-5 font-semibold break-words" data-spire-color={color}>
          {name}{upgraded ? '+' : ''}
          {upgraded && <span className="sr-only"> {t('card.upgraded')}</span>}
        </span>
        <CardDescription card={card} bundle={bundle} upgraded={upgraded} className="px-3 py-2 text-xs" />
      </div>
    </>
  }
  return (
    <Link to="/cards/$id" params={{ id: card.id }} search={{ deck }} data-testid="card-tile"
      className="spire-tile group relative flex min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-ring">
      <div className="relative aspect-[4/3] overflow-hidden bg-muted">
        {poolColor && <div aria-hidden className="absolute inset-0 opacity-20" style={{ backgroundColor: poolColor }} />}
        <CardArt card={card} className="relative h-full w-full p-2" />
      </div>
      <div className="spire-effect grid flex-1 border-t" data-preview={preview || undefined}
        style={poolColor ? { borderTopColor: poolColor } : undefined}>
        <div data-card-face="base">{face(false)}</div>
        {preview && <div data-card-face="upgrade">{face(true)}</div>}
      </div>
      <span className="flex flex-wrap gap-x-1.5 px-3 py-2 text-xs text-muted-foreground">
        <span>{category(card.type)}</span>
        <span className="break-words">{category(card.rarity)}</span>
      </span>
    </Link>
  )
}

export function canPreviewUpgrade(card: Card) {
  return !!card.upgrade || hasUpgrade(card.vars)
}

const beforeEffect = ['Ethereal', 'Sly', 'Retain', 'Innate', 'Unplayable'].reverse()
const afterEffect = ['Exhaust', 'Eternal']

export function CardDescription({ card, bundle, upgraded = false, className }: {
  card: Card; bundle: Bundle; upgraded?: boolean; className?: string;
}) {
  const { t } = useTranslation()
  const description = bundle.cardText[card.id]?.description
  const upgrade = upgraded ? card.upgrade : undefined
  const keywords = upgrade?.keywords ?? card.keywords ?? []
  const replay = upgrade?.replay ?? card.replay
  const period = bundle.keywordText.PERIOD?.name ?? '.'
  const keywordLines = (order: string[]) => order.filter(word => keywords.includes(word)).map(word =>
    `[gold]${bundle.keywordText[word.toUpperCase()]?.name ?? word}[/gold]${period}`)
  const replayText = replay && bundle.keywordText.REPLAY?.name
  const lines = [...keywordLines(beforeEffect), description, replayText || undefined, ...keywordLines(afterEffect)]
    .filter(Boolean)
  const vars = upgrade ? Object.fromEntries(Object.entries(upgrade.vars).map(([key, value]) => [key, {
    base: value.value,
    ...(value.highlight ? { upgraded: value.value } : {}),
  }])) : { ...card.vars }
  if (replay) vars.Times = { base: replay }
  return lines.length ? <p className={cn('leading-snug break-words', className ?? 'text-sm')}>
    <CardText text={lines.join('\n')} vars={vars} upgraded={upgraded} keyPrefix={card.id}
      args={{ target: card.target, gainsBlock: upgrade?.gainsBlock ?? card.gainsBlock, energyPool: card.pool,
        energyLabel: t('card.energy'), starLabel: t('card.star') }} />
  </p> : null
}

export function CardFilters({ bundle, filter, onChange }: {
  bundle: Bundle; filter: CardFilter; onChange: (filter: CardFilter) => void;
}) {
  const { t } = useTranslation()
  const labels = useCardLabels(bundle)
  const { pools, types, rarities, costs } = bundle.filters
  const facet = <T extends string | number>(
    id: string, label: string, values: readonly T[], selected: T[],
    display: (value: T) => string, update: (values: T[]) => void,
  ) => {
    const toggle = (value: T) => update(toggleValue(selected, value))
    return {
      group: <CatalogFacetGroup key={id} label={label} count={selected.length} testId={`card-filter-${id}`}>
        <CatalogFacetGrid>
          {values.map(value => <CatalogFacetOption key={value} label={display(value)}
            active={selected.includes(value)} onClick={() => toggle(value)} />)}
        </CatalogFacetGrid>
      </CatalogFacetGroup>,
      choices: selected.map(value => ({ key: `${id}-${value}`, label: display(value), onRemove: () => toggle(value) })),
    }
  }
  const facets = [
    facet('pool', t('card.pool'), pools, filter.pools, labels.pool, pools => onChange({ ...filter, pools })),
    facet('type', t('card.type'), types, filter.types, labels.category, types => onChange({ ...filter, types })),
    facet('rarity', t('card.rarity'), rarities, filter.rarities, labels.category, rarities => onChange({ ...filter, rarities })),
    facet('cost', t('card.cost'), costs, filter.costs, labels.cost, costs => onChange({ ...filter, costs })),
  ]
  return <>
    <CatalogFacetTrack>{facets.map(facet => facet.group)}</CatalogFacetTrack>
    <CatalogSelectedFilters label={t('card.selectedFilters')} clearLabel={t('card.clearFilters')}
      choices={facets.flatMap(facet => facet.choices)}
      onClear={() => onChange({ query: filter.query, pools: [], types: [], rarities: [], costs: [] })} />
  </>
}

export function PageLoading() {
  const { t } = useTranslation()
  return <div role="status" className="mt-12 text-center text-sm text-muted-foreground">{t('loading')}</div>
}

export function NotFound() {
  const { t } = useTranslation()
  return <NotFoundMessage className="mt-12 text-center text-sm" message={t('notFound')} />
}

export function CharacterBadge({ character, name }: { character: Character; name: string }) {
  return <span className="inline-flex items-center gap-2">
    {character.icon && <img src={iconUrl(character.icon)} alt="" loading="lazy" className="size-6 object-contain" />}
    <span className="font-medium">{name}</span>
  </span>
}
