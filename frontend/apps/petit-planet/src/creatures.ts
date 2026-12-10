import records from './creature-records.json'
import supplement from './creature-supplement.json'
import en from './locales/en-US.json'
import zh from './locales/zh-CN.json'
import type { Language } from './data'

// Keep the source URL in each record for provenance, but render the archived
// image from the app's own static asset tree.
export const creatures = [
  ...records.map(record => ({ ...record, icon: `/assets/creatures/${record.id}.png` })),
  ...supplement.map(record => ({ ...record, icon: '', lengthLi: undefined })),
].map(record => ({
  ...record,
  // The source's white/common aquatic tier conflicts with the in-game blue floor.
  // A floor alone does not verify an individual fish's color.
  quality: record.category === 'water' && record.quality === 'white' ? undefined : record.quality,
}))
export type Creature = typeof creatures[number]
export const creatureById = new Map(creatures.map(c => [c.id, c]))
export const creatureCategories = ['water', 'land', 'coast'] as const
export type CreatureCategory = typeof creatureCategories[number]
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
  ],
  land: [
    'perennialchorusground',
    'perennialchoruseyelevel',
    'perennialchorusoverhead',
    'perennialchorusspecialty',
    'winterschirpingchorus',
    'isletflutterershexia',
    'isletfluttererstaffeh',
  ],
  coast: [
    'eversurgingtides',
    'eversurgingtidesspecialty',
    'wintertiderising',
    'springkissedshores',
    'isletshoreshexia',
    'isletshorestaffeh',
  ],
}

export const conditionFields = ['region', 'habitat', 'season', 'activeTime', 'weather'] as const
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
