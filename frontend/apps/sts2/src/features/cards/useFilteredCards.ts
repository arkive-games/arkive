import { useMemo } from 'react'
import { fuzzyFilter } from '@gamemap/ui'
import type { Bundle, Card } from '../../lib/data'
import { cardTextToPlain } from '../../lib/cardText'

/**
 * Facets are OR within a group and AND across groups: a card has exactly one
 * deck, type, rarity and cost, so selecting two rarities means "either".
 */
export interface CardFilter {
  query: string
  pools: string[]
  types: string[]
  rarities: string[]
  costs: number[]
}

export const EMPTY_FILTER: CardFilter = { query: '', pools: [], types: [], rarities: [], costs: [] }

export function isFilterActive(f: CardFilter): boolean {
  return Boolean(f.query || f.pools.length || f.types.length || f.rarities.length || f.costs.length)
}

/**
 * Search matches the localized name and the rendered description, so a player
 * can find a card by an effect they remember rather than only by its title.
 */
export function filterCards(bundle: Pick<Bundle, 'cards' | 'cardText'>, f: CardFilter): Card[] {
  const name = (c: Card) => bundle.cardText[c.id]?.name ?? c.id
  const byName = (a: Card, b: Card) => name(a).localeCompare(name(b))
  const faceted = bundle.cards
    .filter((c) => {
      if (f.pools.length && !(c.pool && f.pools.includes(c.pool))) return false
      if (f.types.length && !f.types.includes(c.type)) return false
      if (f.rarities.length && !f.rarities.includes(c.rarity)) return false
      if (f.costs.length && !f.costs.includes(c.cost)) return false
      return true
    })
    .sort(byName)

  return fuzzyFilter(
    faceted,
    f.query,
    (c) => {
      const text = bundle.cardText[c.id]
      return [
        { text: text?.name ?? c.id, weight: 1 },
        { text: c.id, weight: 0.75 },
        { text: text?.description ? cardTextToPlain(text.description, c.vars) : '', weight: 0.45 },
      ]
    },
    { tieBreak: byName },
  )
}

export function useFilteredCards(bundle: Bundle | null, f: CardFilter): Card[] {
  return useMemo(() => (bundle ? filterCards(bundle, f) : []), [bundle, f])
}
