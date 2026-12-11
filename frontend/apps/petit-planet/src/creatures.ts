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

// Keep the source URL in each record for provenance, but render the archived
// image from the app's own static asset tree.
export const creatures = [
  ...(records as CreatureRecord[]).map(record => ({ ...record, icon: `/assets/creatures/${record.id}.png` })),
  ...(supplement as CreatureRecord[]).map(record => ({ ...record, icon: '' })),
]
export type Creature = typeof creatures[number]
export const creatureById = new Map(creatures.map(c => [c.id, c]))
export const creatureCategories = ['water', 'land', 'coast'] as const
export type CreatureCategory = typeof creatureCategories[number]
export const creatureQualities = ['blue', 'purple', 'gold'] as const
export type CreatureQuality = typeof creatureQualities[number]
export const isCreatureCategory = (value: string | undefined): value is CreatureCategory =>
  creatureCategories.includes(value as CreatureCategory)

// Canonical Omnidex collection group order per creature category.
// Groups with zero recorded entries in the current dataset are omitted at runtime.
export const creatureGroupOrder: Record<CreatureCategory, readonly string[]> = {
  water: [
    'glidingthroughtheseasons',
    'glidingthroughtheseasonsspecialty',
    'intotheopensea',
    'wintertidedenizens',
    'springtideroamers',
    'sereneisletwatershexia',
    'azureisletwatershexia',
    'sereneisletwaterstaffeh',
    'azureisletwaterstaffeh',
    'overtheflowingstreamssnowfall',
    'overtheabyssaldeepssnowfall',
  ],
  land: [
    'perennialchorusground',
    'perennialchoruseyelevel',
    'perennialchorusoverhead',
    'perennialchorusspecialty',
    'winterschirpingchorus',
    'springschirpingchorus',
    'isletflutterershexia',
    'isletfluttererstaffeh',
    'entomicchorusoftheforestsnowfall',
  ],
  coast: [
    'eversurgingtides',
    'eversurgingtidesspecialty',
    'wintertiderising',
    'springkissedshores',
    'isletshoreshexia',
    'isletshorestaffeh',
    'wherethetidesbreaksnowfall',
  ],
}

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
