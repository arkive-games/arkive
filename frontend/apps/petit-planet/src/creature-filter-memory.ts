import { memoryFor } from '@gamemap/state-memory'
import { conditionFields, creatures, optionsFor, type Conditions } from './creatures'

export type CreatureFilters = { query: string; kind: string; conditions: Conditions }
export const emptyCreatureFilters = (): CreatureFilters => ({ query: '', kind: '', conditions: {} })
export const queryLimit = 256
const kinds = new Set(['', 'water', 'land', 'coast'])
const allowed = new Map<string, Set<string>>(conditionFields.map(field => [field, new Set(['', ...optionsFor(field)])]))
allowed.set('group', new Set(['', ...creatures.map(row => row.group)]))
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export function validCreatureFilters(value: unknown): value is CreatureFilters {
  return object(value) && Object.keys(value).every(key => ['kind', 'query', 'conditions'].includes(key))
    && typeof value.query === 'string' && value.query.length <= queryLimit
    && typeof value.kind === 'string' && kinds.has(value.kind)
    && object(value.conditions) && Object.entries(value.conditions).every(([field, key]) =>
      typeof key === 'string' && allowed.get(field)?.has(key))
}

const petitMemory = memoryFor('petit-planet')
const filterOptions = {
  default: emptyCreatureFilters,
  validate: validCreatureFilters,
  clearAction: 'clear-creature-filters',
}
export const creatureFilters = petitMemory.session('creatures/filters', { ...filterOptions })
export const creatureFilterScopes = {
  all: creatureFilters,
  water: petitMemory.session('creatures/water-filters', { ...filterOptions }),
  land: petitMemory.session('creatures/land-filters', { ...filterOptions }),
  coast: petitMemory.session('creatures/coast-filters', { ...filterOptions }),
}
