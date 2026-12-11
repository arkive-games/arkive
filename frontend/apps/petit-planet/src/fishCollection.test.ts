import { describe, expect, it } from 'vitest'
import { getMemoryKey, MemoryClient, type StorageLike } from '@gamemap/state-memory'
import { catalogRows, catalogText, creatureName, languages, type Language } from './data'
import { creatureById, type Conditions } from './creatures'
import {
  formatMissingFishText,
  groupMissingFishByRegion,
  markOwnedWaterId,
  unownedRows,
  ownedFishMemory,
  sanitizeOwnedWaterIds,
  toggleOwnedWaterId,
  waterCreatures,
  waterRegionOrder,
} from './fishCollection'

function createMemoryStorage(): StorageLike & { dump: () => Record<string, string> } {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    key(index: number) {
      return [...map.keys()][index] ?? null
    },
    getItem(key: string) {
      return map.get(key) ?? null
    },
    setItem(key: string, value: string) {
      map.set(key, value)
    },
    removeItem(key: string) {
      map.delete(key)
    },
    dump() {
      return Object.fromEntries(map.entries())
    },
  }
}

function missingWaterCreatures(ids: readonly string[], language: Language, query = '', conditions: Conditions = {}) {
  const matches = catalogRows('creatures', language, query, 'water', conditions)
  return unownedRows(matches, new Set(ids)).map(row => creatureById.get(row.id)!)
}

describe('Petit Planet aquatic ownership and catalog filters', () => {
  it.each(languages)('intersects missing ownership with group, habitat, region, season, time, weather and search in %s', language => {
    const conditions = { group: 'glidingthroughtheseasons', habitat: 'river', region: 'taffeh', season: 'winter', activeTime: 'nighttime', weather: 'rainy' }
    const id = 'creature-water-41002'
    const query = creatureName(language, creatureById.get(id)!)
    expect(missingWaterCreatures([], language, query, conditions).map(row => row.id)).toEqual([id])
    expect(missingWaterCreatures([id], language, query, conditions)).toEqual([])
    expect(missingWaterCreatures([], language, query, { ...conditions, group: 'intotheopensea' })).toEqual([])
  })
  it('declares a compliant durable_progress state-memory record for owned aquatic creatures', () => {
    const record = ownedFishMemory.record
    expect(getMemoryKey(record)).toBe('arkive.memory.petit-planet.creatures.owned-water')
    expect(record.namespace).toBe('petit-planet')
    expect(record.surface).toBe('creatures')
    expect(record.id).toBe('owned-water')
    expect(record.stateClass).toBe('durable_progress')
    expect(record.canonicalScope).toBe('device')
    expect(record.retention.kind).toBe('indefinite')
    expect(record.clearAction).toBe('clear-owned-water-creatures')
    expect(record.validate(['creature-water-41002'])).toBe(true)
    expect(record.validate('not-an-array')).toBe(false)
    expect(record.validate([123])).toBe(false)
  })

  it('toggles, deduplicates, and accepts only valid water creature ids', () => {
    expect(waterCreatures).toHaveLength(139)

    let ids = toggleOwnedWaterId([], 'creature-water-41002')
    expect(ids).toEqual(['creature-water-41002'])

    ids = markOwnedWaterId(ids, 'creature-water-41002')
    expect(ids).toEqual(['creature-water-41002'])

    ids = toggleOwnedWaterId(ids, 'creature-water-41104')
    expect(ids).toEqual(['creature-water-41002', 'creature-water-41104'])

    ids = toggleOwnedWaterId(ids, 'creature-water-41104')
    expect(ids).toEqual(['creature-water-41002'])

    ids = toggleOwnedWaterId(ids, 'creature-water-41048')
    expect(ids).toEqual(['creature-water-41002', 'creature-water-41048'])

    // Land, coast, and unknown ids must be ignored
    ids = toggleOwnedWaterId(ids, 'creature-land-44052')
    ids = toggleOwnedWaterId(ids, 'creature-coast-43004')
    ids = markOwnedWaterId(ids, 'creature-water-99999')
    expect(ids).toEqual(['creature-water-41002', 'creature-water-41048'])

    // Toggle off
    ids = toggleOwnedWaterId(ids, 'creature-water-41002')
    expect(ids).toEqual(['creature-water-41048'])

    expect(
      sanitizeOwnedWaterIds(['creature-water-41048', 'creature-water-41048', 'creature-land-44052', 'unknown']),
    ).toEqual(['creature-water-41048'])
  })

  it('persists owned fish via state-memory, survives reload, and resets without touching unrelated storage keys', () => {
    const localStorage = createMemoryStorage()
    localStorage.setItem('unrelated.user.key', 'keep-me')
    const key = getMemoryKey(ownedFishMemory.record)

    const clientA = new MemoryClient({ deviceStorage: localStorage, sessionStorage: createMemoryStorage() })
    expect(clientA.read(ownedFishMemory.record)).toEqual([])
    expect(clientA.write(ownedFishMemory.record, ['creature-water-41002', 'creature-water-41048'])).toBe(true)

    // Simulated reload with a fresh MemoryClient reading the same storage
    const clientB = new MemoryClient({ deviceStorage: localStorage, sessionStorage: createMemoryStorage() })
    expect(clientB.read(ownedFishMemory.record)).toEqual(['creature-water-41002', 'creature-water-41048'])

    // Reset removes only the owned-water record
    clientB.clear(ownedFishMemory.record)
    expect(clientB.read(ownedFishMemory.record)).toEqual([])
    expect(localStorage.getItem(key)).toBeNull()
    expect(localStorage.getItem('unrelated.user.key')).toBe('keep-me')

    // Corrupted payload gracefully falls back to []
    localStorage.setItem(key, '{not-valid-json')
    expect(clientB.read(ownedFishMemory.record)).toEqual([])
  })

  it.each(languages)('groups all 139 aquatic creatures across all 7 regions in canonical order in %s', language => {
    const missing = missingWaterCreatures([], language)
    expect(missing).toHaveLength(139)

    const groups = groupMissingFishByRegion(missing, language)
    expect(groups.map(group => group.region)).toEqual([...waterRegionOrder])
    expect(groups.map(group => [group.region, group.items.length])).toEqual([
      ['taffeh', 12],
      ['isletspecialtyfromtaffehzonet31', 8],
      ['hexia', 13],
      ['isletspecialtyfromhexiazoneh83', 7],
      ['snowfallislet', 24],
      ['islets', 17],
      ['allregions', 58],
    ])
    const total = groups.reduce((sum, group) => sum + group.items.length, 0)
    expect(total).toBe(139)
    for (const group of groups) {
      expect(group.label.trim().length).toBeGreaterThan(0)
      if (language === 'en-US') expect(group.label).not.toMatch(/[\u3400-\u9fff]/)
    }
  })

  it('removes owned fish from region groups and hides completed regions', () => {
    const taffehIds = waterCreatures.filter(creature => creature.region === 'taffeh').map(creature => creature.id)
    expect(taffehIds).toHaveLength(12)

    // Own 2 fish in Taffeh
    const partialMissing = missingWaterCreatures(taffehIds.slice(0, 2), 'zh-CN')
    const partialGroups = groupMissingFishByRegion(partialMissing, 'zh-CN')
    expect(partialGroups.find(group => group.region === 'taffeh')?.items).toHaveLength(10)

    // Own all 12 fish in Taffeh -> Taffeh group disappears automatically
    const completedTaffehMissing = missingWaterCreatures(taffehIds, 'zh-CN')
    const completedTaffehGroups = groupMissingFishByRegion(completedTaffehMissing, 'zh-CN')
    expect(completedTaffehGroups.some(group => group.region === 'taffeh')).toBe(false)
    expect(completedTaffehMissing).toHaveLength(127)

    // Own all 139 fish -> empty groups
    const allOwnedMissing = missingWaterCreatures(waterCreatures.map(c => c.id), 'zh-CN')
    expect(allOwnedMissing).toEqual([])
    expect(groupMissingFishByRegion(allOwnedMissing, 'zh-CN')).toEqual([])
  })

  it.each(languages)('filters missing fish by region, season, activeTime, weather, habitat, and keyword in %s', language => {
    // Practical fishing scenario: Taffeh + Winter + Nighttime + Rainy
    const conditions = { region: 'taffeh', season: 'winter', activeTime: 'nighttime', weather: 'rainy' }
    const unfilteredMissing = missingWaterCreatures([], language, '', conditions)
    expect(unfilteredMissing.length).toBeGreaterThan(0)
    for (const creature of unfilteredMissing) {
      expect(['taffeh', 'allregions']).toContain(creature.region)
      expect(creature.season === 'yearround' || creature.season.includes('winter')).toBe(true)
      expect(creature.activeTime === 'allday' || creature.activeTime === 'nighttime').toBe(true)
      expect(creature.weather === 'anyweather' || creature.weather === 'rainy').toBe(true)
    }

    // Mark the first matching fish owned -> count decreases by 1
    const firstId = unfilteredMissing[0].id
    const afterMark = missingWaterCreatures([firstId], language, '', conditions)
    expect(afterMark).toHaveLength(unfilteredMissing.length - 1)
    expect(afterMark.some(creature => creature.id === firstId)).toBe(false)

    // Bilingual keyword search inside missing list
    const carpOnly = missingWaterCreatures([], language, language === 'zh-CN' ? '草鱼' : 'Grass Carp')
    expect(carpOnly.map(creature => creature.id)).toEqual(['creature-water-41002'])
    expect(missingWaterCreatures(['creature-water-41002'], language, 'Grass Carp')).toEqual([])
  })

  it('formats region-grouped plain text copy output cleanly in zh-CN and en-US with zero CJK in English', () => {
    const sampleIds = new Set(['creature-water-41048', 'creature-water-41002'])
    const ownedAllExceptSample = waterCreatures.filter(c => !sampleIds.has(c.id)).map(c => c.id)

    const zhGroups = groupMissingFishByRegion(missingWaterCreatures(ownedAllExceptSample, 'zh-CN'), 'zh-CN')
    const zhText = formatMissingFishText(zhGroups, 'zh-CN')
    expect(zhText).toBe([
      '【塔法（缺 1 条）】',
      '- 水虎鱼｜河流｜全年｜全天｜任意天气',
      '',
      '【全地区（缺 1 条）】',
      '- 草鱼｜河流｜全年｜全天｜任意天气',
    ].join('\n'))

    const enGroups = groupMissingFishByRegion(missingWaterCreatures(ownedAllExceptSample, 'en-US'), 'en-US')
    const enText = formatMissingFishText(enGroups, 'en-US')
    expect(enText).toBe([
      '[Taffeh (1 missing)]',
      '- Piranha | River | Year-Round | All Day | Any Weather',
      '',
      '[All Regions (1 missing)]',
      '- Grass Carp | River | Year-Round | All Day | Any Weather',
    ].join('\n'))
    expect(enText).not.toMatch(/[\u3400-\u9fff]/)
  })

  it('ships complete bilingual fishCollection locale copy with zero CJK leakage in en-US', () => {
    const zhKeys = Object.keys(catalogText['zh-CN'].fishCollection).sort()
    const enKeys = Object.keys(catalogText['en-US'].fishCollection).sort()
    expect(enKeys).toEqual(zhKeys)
    for (const key of zhKeys) {
      const zhValue = catalogText['zh-CN'].fishCollection[key as keyof typeof catalogText['zh-CN']['fishCollection']]
      const enValue = catalogText['en-US'].fishCollection[key as keyof typeof catalogText['en-US']['fishCollection']]
      expect(zhValue.trim().length).toBeGreaterThan(0)
      expect(enValue.trim().length).toBeGreaterThan(0)
      expect(enValue).not.toMatch(/[\u3400-\u9fff]/)
    }
  })
})
