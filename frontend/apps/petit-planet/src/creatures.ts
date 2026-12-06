import records from './creature-records.json'
import en from './locales/en-US.json'
import zh from './locales/zh-CN.json'
import type { Language } from './data'

export const creatures = records
export type Creature = typeof records[number]
export const creatureById = new Map(creatures.map(c => [c.id, c]))
export const conditionFields = ['region', 'habitat', 'season', 'activeTime', 'weather'] as const
export type Condition = typeof conditionFields[number]
export type Conditions = Partial<Record<Condition, string>>
const terms: Record<Language, Record<string, string>> = { 'en-US': en.creatureTerms, 'zh-CN': zh.creatureTerms }
export const term = (language: Language, key: string) => terms[language][key]
export const optionsFor = (field: Condition) => field === 'season' ? ['spring', 'summer', 'autumn', 'winter']
  : [...new Set(creatures.map(c => c[field]))]

export function matchesConditions(c: Creature, filters: Conditions) {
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
