import records from './creature-records.json'
import supplement from './creature-supplement.json'
import en from './locales/en-US.json'
import zh from './locales/zh-CN.json'
import type { Language } from './data'

export interface CreatureRecord {
  id: string
  category: 'water' | 'land' | 'coast'
  number: string
  group: string
  region: string
  habitat: string
  season: string
  activeTime: string
  weather: string
  quality: 'blue' | 'purple' | 'gold'
  lengthLi?: string
  sellPrice?: number
  source: string
}

export const creatureCategories = ['water', 'land', 'coast'] as const
export type CreatureCategory = typeof creatureCategories[number]
export const creatureQualities = ['blue', 'purple', 'gold'] as const
export type CreatureQuality = typeof creatureQualities[number]
export const isCreatureCategory = (value: string | undefined): value is CreatureCategory =>
  creatureCategories.includes(value as CreatureCategory)

// Canonical Omnidex collection group order per creature category.
// Active seasonal groups (Season of Snowfall) are pinned first, matching the in-game Omnidex.
// Groups with zero recorded entries in the current dataset are omitted at runtime.
export const creatureGroupOrder: Record<CreatureCategory, readonly string[]> = {
  water: [
    'overtheflowingstreamssnowfall',
    'overtheabyssaldeepssnowfall',
    'glidingthroughtheseasons',
    'glidingthroughtheseasonsspecialty',
    'intotheopensea',
    'wintertidedenizens',
    'springtideroamers',
    'sereneisletwatershexia',
    'azureisletwatershexia',
    'sereneisletwaterstaffeh',
    'azureisletwaterstaffeh',
  ],
  land: [
    'entomicchorusoftheforestsnowfall',
    'perennialchorusground',
    'perennialchoruseyelevel',
    'perennialchorusoverhead',
    'perennialchorusspecialty',
    'winterschirpingchorus',
    'springschirpingchorus',
    'isletflutterershexia',
    'isletfluttererstaffeh',
  ],
  coast: [
    'wherethetidesbreaksnowfall',
    'eversurgingtides',
    'eversurgingtidesspecialty',
    'wintertiderising',
    'springkissedshores',
    'isletshoreshexia',
    'isletshorestaffeh',
  ],
}

const creatureCategoryRank = new Map<CreatureCategory, number>(
  creatureCategories.map((category, index) => [category, index]),
)
const creatureGroupRank: Record<CreatureCategory, ReadonlyMap<string, number>> = {
  water: new Map(creatureGroupOrder.water.map((group, index) => [group, index])),
  land: new Map(creatureGroupOrder.land.map((group, index) => [group, index])),
  coast: new Map(creatureGroupOrder.coast.map((group, index) => [group, index])),
}

export function creatureNumericId(id: string): number {
  const match = /-(\d+)$/.exec(id)
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER
}

// Match the in-game Omnidex "Grouped / Default Order": category -> canonical
// collection group order -> ascending internal numeric creature ID.
export function compareCreatures(a: CreatureRecord, b: CreatureRecord): number {
  const categoryDiff =
    (creatureCategoryRank.get(a.category) ?? Number.MAX_SAFE_INTEGER) -
    (creatureCategoryRank.get(b.category) ?? Number.MAX_SAFE_INTEGER)
  if (categoryDiff !== 0) return categoryDiff
  const ranks = creatureGroupRank[a.category]
  const groupDiff =
    (ranks.get(a.group) ?? Number.MAX_SAFE_INTEGER) -
    (ranks.get(b.group) ?? Number.MAX_SAFE_INTEGER)
  if (groupDiff !== 0) return groupDiff
  const idDiff = creatureNumericId(a.id) - creatureNumericId(b.id)
  if (idDiff !== 0) return idDiff
  return a.id.localeCompare(b.id)
}

// Keep the source URL in each record for provenance, but render the archived
// image from the app's own static asset tree.
export const creatures = [
  ...(records as CreatureRecord[]).map(record => ({ ...record, icon: `/assets/creatures/${record.id}.png` })),
  ...(supplement as CreatureRecord[]).map(record => ({ ...record, icon: '' })),
].sort(compareCreatures)
export type Creature = typeof creatures[number]
export const creatureById = new Map(creatures.map(c => [c.id, c]))

export const conditionFields = ['quality', 'region', 'habitat', 'season', 'activeTime', 'weather'] as const
export type Condition = typeof conditionFields[number]
export type Conditions = Partial<Record<Condition | 'group', string>>
const terms: Record<Language, Record<string, string>> = { 'en-US': en.creatureTerms, 'zh-CN': zh.creatureTerms }
export const term = (language: Language, key: string) => terms[language][key]

export function groupsFor(category: CreatureCategory) {
  const present = new Set(creatures.filter(c => c.category === category).map(c => c.group))
  const ordered = creatureGroupOrder[category].filter(group => present.has(group))
  for (const group of present) {
    if (!ordered.includes(group)) ordered.push(group)
  }
  return ordered
}

export const optionsFor = (field: Condition, category?: CreatureCategory) => {
  if (field === 'quality') return [...creatureQualities]
  if (field === 'season') return ['spring', 'summer', 'autumn', 'winter']
  const pool = category ? creatures.filter(c => c.category === category) : creatures
  return [...new Set(pool.map(c => c[field]))]
}

export function matchesConditions(c: Creature, filters: Conditions) {
  if (filters.group && c.group !== filters.group) return false
  return conditionFields.every(f => {
    const selected = filters[f]
    if (!selected) return true
    if (f === 'season') return c.season === 'yearround' || c.season.includes(selected)
    if (f === 'weather') return c.weather === 'anyweather' || c.weather === selected
    if (f === 'activeTime') return c.activeTime === 'allday' || c.activeTime === selected
    if (f === 'region') return c.region === 'allregions' || c.region === selected
    return c[f] === selected
  })
}
