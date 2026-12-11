import { useMemo } from 'react'
import { fuzzyFilter } from '@gamemap/ui'
import type { Element, PalEntry, PalsBundle, WorkType } from '../../lib/pals'
import {
  comparePalNumericSearch,
  matchesPalNumericSearch,
  parseExplicitPaldeckQuery,
  parsePalNumericQuery,
} from '../../lib/breedingSearch'
import { zukanOrder } from '../../lib/palId'

/** Pals-list filter state. Elements & work are AND (a pal must match every
 *  selected one); reactions and sizes are OR (a pal has exactly one of each). */
export interface PalFilter {
  query: string
  elements: Element[]
  works: WorkType[]
  reactions: string[]
  sizes: string[]
  nocturnal: boolean
  loot: string | null
}

export const EMPTY_FILTER: PalFilter = {
  query: '',
  elements: [],
  works: [],
  reactions: [],
  sizes: [],
  nocturnal: false,
  loot: null,
}

export function isFilterActive(f: PalFilter): boolean {
  return Boolean(
    f.query || f.elements.length || f.works.length || f.reactions.length ||
      f.sizes.length || f.nocturnal || f.loot,
  )
}


/** Filter + sort the roster (pure core of {@link useFilteredPals}). When a work
 *  filter is active, results are sorted by the max suitability level among the
 *  selected work types (desc); otherwise by Paldeck order. */
export function filterPals(
  bundle: Pick<PalsBundle, 'pals' | 'text' | 'breedingPower'>,
  f: PalFilter,
): PalEntry[] {
  const q = f.query.trim()
  const numericTarget = parsePalNumericQuery(q)
  const paldeckQuery = parseExplicitPaldeckQuery(q)
  const faceted = bundle.pals.filter((p) => {
    if (f.elements.length && !f.elements.every((e) => p.elements.includes(e))) return false
    if (f.works.length && !f.works.every((w) => p.work[w] != null)) return false
    if (f.reactions.length && !f.reactions.includes(p.reaction)) return false
    if (f.sizes.length && !f.sizes.includes(p.size)) return false
    if (f.nocturnal && !p.nocturnal) return false
    if (f.loot && !p.drops.some((d) => d.item === f.loot)) return false
    return true
  })
  const byIndex = (a: PalEntry, b: PalEntry) =>
    zukanOrder(a.zukanIndex) - zukanOrder(b.zukanIndex) ||
    a.zukanIndexSuffix.localeCompare(b.zukanIndexSuffix)
  const baseOrder = f.works.length
    ? (a: PalEntry, b: PalEntry) => {
        const maxLvl = (p: PalEntry) => Math.max(...f.works.map((w) => p.work[w] ?? 0))
        return maxLvl(b) - maxLvl(a) || byIndex(a, b)
      }
    : byIndex

  if (numericTarget !== null) {
    return [...faceted]
      .filter((p) => matchesPalNumericSearch(p, numericTarget, bundle.breedingPower.get(p.id)))
      .sort((a, b) =>
        comparePalNumericSearch(
          a,
          b,
          numericTarget,
          (pal) => bundle.breedingPower.get(pal.id),
          byIndex,
        ),
      )
  }

  if (paldeckQuery !== null) {
    return faceted
      .filter(
        (p) =>
          p.zukanIndex === paldeckQuery.index &&
          (!paldeckQuery.suffix || p.zukanIndexSuffix.toUpperCase() === paldeckQuery.suffix),
      )
      .sort(baseOrder)
  }

  if (!q) {
    return [...faceted].sort(baseOrder)
  }

  return fuzzyFilter(
    faceted,
    q,
    (p) => [
      { text: bundle.text[p.id]?.name ?? p.id, weight: 1 },
      { text: p.id, weight: 0.75 },
    ],
    { tieBreak: baseOrder },
  )
}

export function useFilteredPals(bundle: PalsBundle | null, f: PalFilter): PalEntry[] {
  return useMemo(() => (bundle ? filterPals(bundle, f) : []), [bundle, f])
}
