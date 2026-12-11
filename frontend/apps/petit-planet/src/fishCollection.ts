import { isStringArray, memoryFor } from '@gamemap/state-memory'
import { creatureName, type Language } from './data'
import { creatureGroupOrder, creatures, term, type Creature } from './creatures'

export const petitPlanetMemory = memoryFor('petit-planet')

export const ownedFishMemory = petitPlanetMemory.progress('creatures/owned-water', {
  default: () => [] as string[],
  validate: (value: unknown): value is string[] => isStringArray(value, 500),
  clearAction: 'clear-owned-water-creatures',
})

export const waterCreatures: readonly Creature[] = creatures.filter(creature => creature.category === 'water')
export const waterCreatureIds: ReadonlySet<string> = new Set(waterCreatures.map(creature => creature.id))

export const waterRegionOrder = [
  'taffeh',
  'isletspecialtyfromtaffehzonet31',
  'hexia',
  'isletspecialtyfromhexiazoneh83',
  'snowfallislet',
  'islets',
  'allregions',
] as const

const waterRegionRank = new Map<string, number>(waterRegionOrder.map((region, index) => [region, index]))
const waterGroupRank = new Map<string, number>(creatureGroupOrder.water.map((group, index) => [group, index]))
const waterDatasetIndex = new Map<string, number>(waterCreatures.map((creature, index) => [creature.id, index]))

const waterRegionTotals = new Map<string, number>()
for (const creature of waterCreatures) {
  waterRegionTotals.set(creature.region, (waterRegionTotals.get(creature.region) ?? 0) + 1)
}

export function sanitizeOwnedWaterIds(ids: readonly string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const id of ids) {
    if (waterCreatureIds.has(id) && !seen.has(id)) {
      seen.add(id)
      result.push(id)
    }
  }
  return result
}

export function toggleOwnedWaterId(ids: readonly string[], id: string): string[] {
  const sanitized = sanitizeOwnedWaterIds(ids)
  if (!waterCreatureIds.has(id)) return sanitized
  if (sanitized.includes(id)) return sanitized.filter(item => item !== id)
  return [...sanitized, id]
}

export function markOwnedWaterId(ids: readonly string[], id: string): string[] {
  const sanitized = sanitizeOwnedWaterIds(ids)
  if (!waterCreatureIds.has(id) || sanitized.includes(id)) return sanitized
  return [...sanitized, id]
}

export interface MissingFishRegionGroup {
  region: string
  label: string
  totalInRegion: number
  items: Creature[]
}

export function unownedRows<T extends { id: string }>(rows: T[], owned: ReadonlySet<string>): T[] {
  return rows.filter(row => !owned.has(row.id))
}

export function groupMissingFishByRegion(
  missing: readonly Creature[],
  language: Language,
): MissingFishRegionGroup[] {
  const buckets = new Map<string, Creature[]>()
  for (const creature of missing) {
    if (creature.category !== 'water') continue
    const list = buckets.get(creature.region)
    if (list) list.push(creature)
    else buckets.set(creature.region, [creature])
  }

  const orderedRegions = [...buckets.keys()].sort((a, b) => {
    const rankA = waterRegionRank.get(a) ?? Number.MAX_SAFE_INTEGER
    const rankB = waterRegionRank.get(b) ?? Number.MAX_SAFE_INTEGER
    return rankA - rankB || a.localeCompare(b)
  })

  return orderedRegions.map(region => {
    const items = [...(buckets.get(region) ?? [])].sort((a, b) => {
      const groupDiff = (waterGroupRank.get(a.group) ?? Number.MAX_SAFE_INTEGER) - (waterGroupRank.get(b.group) ?? Number.MAX_SAFE_INTEGER)
      if (groupDiff !== 0) return groupDiff
      return (waterDatasetIndex.get(a.id) ?? 0) - (waterDatasetIndex.get(b.id) ?? 0)
    })
    return {
      region,
      label: term(language, region),
      totalInRegion: waterRegionTotals.get(region) ?? items.length,
      items,
    }
  })
}

export function formatMissingFishText(
  groups: readonly MissingFishRegionGroup[],
  language: Language,
): string {
  const separator = language === 'zh-CN' ? '｜' : ' | '
  return groups.map(group => {
    const header = language === 'zh-CN'
      ? `【${group.label}（缺 ${group.items.length} 条）】`
      : `[${group.label} (${group.items.length} missing)]`
    const lines = group.items.map(creature => {
      const parts = [
        creatureName(language, creature),
        term(language, creature.habitat),
        term(language, creature.season),
        term(language, creature.activeTime),
        term(language, creature.weather),
      ]
      return `- ${parts.join(separator)}`
    })
    return [header, ...lines].join('\n')
  }).join('\n\n')
}
