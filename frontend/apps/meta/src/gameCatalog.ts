import { fuzzyFilter, type SearchFieldInput } from '@gamemap/ui'

export const GAME_CATEGORIES = [
  'all',
  'mmorpg',
  'singlePlayer',
  'survivalAdventure',
  'cardStrategy',
  'lifeSim',
] as const

export type GameCategory = (typeof GAME_CATEGORIES)[number]
export type SpecificGameCategory = Exclude<GameCategory, 'all'>

const GAME_CATEGORY_MAP: Record<string, readonly SpecificGameCategory[]> = {
  'petit-planet': ['lifeSim'],
  aion2: ['mmorpg'],
  gmzz: ['mmorpg'],
  palworld: ['survivalAdventure'],
  vrising: ['singlePlayer', 'survivalAdventure'],
  sts2: ['singlePlayer', 'cardStrategy'],
  ro3: ['mmorpg'],
  pbz: ['singlePlayer'],
  silverpalace: ['survivalAdventure'],
  oss: ['singlePlayer'],
  glimmith: ['singlePlayer'],
}

export interface CatalogEntry {
  id: string
  categories: readonly SpecificGameCategory[]
  searchText: string
  searchFields?: readonly SearchFieldInput[]
}

/** Stable favorite-first order, applied only after result membership is resolved. */
export function prioritizeFavorites<T extends { id: string }>(entries: readonly T[], ids: readonly string[]): T[] {
  const favorites = new Set(ids)
  return [...entries.filter(entry => favorites.has(entry.id)), ...entries.filter(entry => !favorites.has(entry.id))]
}

export function getGameCategories(siteId: string): readonly SpecificGameCategory[] {
  return GAME_CATEGORY_MAP[siteId] ?? []
}

export function filterCatalogEntries<T extends CatalogEntry>(
  entries: readonly T[],
  category: GameCategory,
  query: string,
): T[] {
  const inCategory = category === 'all'
    ? entries
    : entries.filter((entry) => entry.categories.includes(category))
  return fuzzyFilter(inCategory, query, (entry) => entry.searchFields ?? [entry.searchText])
}

export function countCatalogCategories(entries: readonly CatalogEntry[]): Record<GameCategory, number> {
  return Object.fromEntries(
    GAME_CATEGORIES.map((category) => [
      category,
      category === 'all'
        ? entries.length
        : entries.filter((entry) => entry.categories.includes(category)).length,
    ]),
  ) as Record<GameCategory, number>
}

export function paginateCatalogEntries<T>(entries: readonly T[], page: number, pageSize: number): T[] {
  const safePage = Math.max(1, Math.floor(page))
  const safePageSize = Math.max(1, Math.floor(pageSize))
  const start = (safePage - 1) * safePageSize
  return entries.slice(start, start + safePageSize)
}
