import { describe, expect, it } from 'vitest'
import { creatureFilters, emptyCreatureFilters, queryLimit, validCreatureFilters } from './creature-filter-memory'

describe('creature trip filters', () => {
  it('remembers only the current tab and shares semantic fields across viewports', () => {
    expect(creatureFilters.record).toMatchObject({ namespace: 'petit-planet', canonicalScope: 'tab', stateClass: 'session_context' })
    expect(creatureFilters.record.partition).toBeUndefined()
    expect(validCreatureFilters({ kind: 'water', query: 'Grass Carp', conditions: {
      region: 'hexia', habitat: 'river', season: 'winter', activeTime: 'nighttime', weather: 'rainy',
    } })).toBe(true)
  })
  it('rejects stale choices, unrelated fields and malformed or oversized searches', () => {
    for (const value of [null, { kind: 'coast' }, { ...emptyCreatureFilters(), kind: 'removed' },
      { ...emptyCreatureFilters(), query: 'x'.repeat(queryLimit + 1) },
      { ...emptyCreatureFilters(), query: false }, { ...emptyCreatureFilters(), recipe: {} },
      { ...emptyCreatureFilters(), conditions: { region: 'removed' } },
      { ...emptyCreatureFilters(), conditions: { menu: 'open' } }]) {
      expect(validCreatureFilters(value)).toBe(false)
    }
  })
})
