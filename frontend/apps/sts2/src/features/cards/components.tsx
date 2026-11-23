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
import { CardText } from '../../lib/cardText'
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

export function CostBadge({ cost, className }: { cost: number; className?: string }) {
  const { t } = useTranslation()
  const label = useCardLabels(null).cost(cost)
  return <span className={cn(
    'inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-card text-sm font-bold tabular-nums',
    className,
  )} title={`${t('card.cost')}: ${label}`}>{label}</span>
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

export function CardTile({ card, name, poolColor, deck }: { card: Card; name: string; poolColor?: string; deck?: string }) {
  const { category } = useCardLabels(null)
  return (
    <Link to="/cards/$id" params={{ id: card.id }} search={{ deck }} data-testid="card-tile"
      className="group min-w-0 overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-ring">
      <div className="relative aspect-[4/3] overflow-hidden bg-muted">
        {poolColor && <div aria-hidden className="absolute inset-0 opacity-20" style={{ backgroundColor: poolColor }} />}
        <CardArt card={card} className="relative h-full w-full p-2" />
        <CostBadge cost={energyCost(card)} className="absolute top-2 left-2" />
      </div>
      <div className="space-y-1 border-t border-border px-3 py-2" style={poolColor ? { borderTopColor: poolColor } : undefined}>
        <span className="line-clamp-2 min-h-10 text-sm leading-5 font-semibold group-hover:underline">{name}</span>
        <span className="flex flex-wrap gap-x-1.5 text-xs text-muted-foreground">
          <span>{category(card.type)}</span>
          <span className="break-words">{category(card.rarity)}</span>
        </span>
      </div>
    </Link>
  )
}

export function CardDescription({ card, bundle, upgraded = false }: { card: Card; bundle: Bundle; upgraded?: boolean }) {
  const description = bundle.cardText[card.id]?.description
  return description ? <p className="text-sm leading-relaxed">
    <CardText text={description} vars={card.vars} upgraded={upgraded} keyPrefix={card.id} />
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
