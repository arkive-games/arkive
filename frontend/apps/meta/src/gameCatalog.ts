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
  oss: ['singlePlayer'],
  glimmith: ['singlePlayer'],
}

export interface CatalogEntry {
  id: string
  categories: readonly SpecificGameCategory[]
  searchText: string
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
  const normalize = (value: string) => value.toLocaleLowerCase().replace(/\s+/g, '')
  const normalizedQuery = normalize(query)

  return entries.filter((entry) => {
    const matchesCategory = category === 'all' || entry.categories.includes(category)
    const matchesQuery = !normalizedQuery || normalize(entry.searchText).includes(normalizedQuery)
    return matchesCategory && matchesQuery
  })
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
