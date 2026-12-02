import { describe, expect, it } from 'vitest'
import { affixOptions, equipmentLines, normalAffixLimit, specialAffixLimit, soulSubOptions, type ManualData } from './lib/buildView'
import { emptyPlanner, migratePlanner } from './lib/plannerModel'
import type { EquipmentRecord } from './wikiData'

const equipment: EquipmentRecord = { iID: 1, iEntries: 10, item: { iID: 1, iQuality: 5 } }
const data = {
  equipment: { attrs: {
    attributes: [{ iID: 1, name: { 'zh-CN': 'Strength' } }],
    entryGroups: [{ iID: 10, iGroup: 10, iAttriID: 1, iMin: 2, iMax: 2 }],
    entryCounts: [{ iID: 1, iQuality: 1 }, { iID: 2, iQuality: 5, iNum: 1 }, { iID: 3, iQuality: 5, iNum: 2 }],
    specialEffects: [],
  } },
  souls: { souls: { attributes: [{ iID: 209, name: { 'zh-CN': 'Critical damage' } }] } },
} as unknown as ManualData

describe('build affix data', () => {
  it('uses the maximum authored count without inventing a limit for missing quality', () => {
    expect(normalAffixLimit(data, equipment)).toBe(2)
    expect(normalAffixLimit(data, { ...equipment, item: { iID: 1, iQuality: 1 } })).toBe(0)
    expect(normalAffixLimit(data, { ...equipment, item: { iID: 1, iQuality: 99 } })).toBeUndefined()
    expect(normalAffixLimit(null, equipment)).toBeUndefined()
  })
  it('does not mislabel entry counts as attribute magnitudes and retains unknown entries', () => {
    const lines = equipmentLines(data, equipment, [10, 999], [888])
    expect(lines).toHaveLength(3)
    expect(lines[0].text).not.toMatch(/2/)
    expect(lines[1].text).toContain('#999')
    expect(lines[2].text).toContain('#888')
  })
  it('keeps fixed equipment entries locked and exposes random special groups', () => {
    const attrs = {
      ...data.equipment!.attrs,
      attributes: [{ iID: 1, name: { 'zh-CN': 'Strength' } }],
      specialGroups: [{ iID: 1, iGroup: 70101, iSpecialID: 77 }],
      specialEffects: [{ iID: 77, name: { 'zh-CN': 'Special power' } }],
    }
    const record: EquipmentRecord = { iID: 2, iEntries: 10, kFixedEntries: [[1, 7]], kFixedSpecialAttribute: [77], kSpecial: [[70101, 1000]], item: { iID: 2, iQuality: 5 } }
    const options = affixOptions({ ...data, equipment: { attrs } } as unknown as ManualData, record)
    expect(options.fixedNormal).toEqual([{ id: 1, label: 'Strength', detail: '固定等级 7' }])
    expect(options.fixedSpecial).toEqual([{ id: 77, label: 'Special power' }])
    expect(options.special).toEqual([{ id: 77, label: 'Special power' }])
    expect(options.unavailableSpecial).toBe(0)
  })
  it('uses equipment attribute names and resolved special descriptions in details', () => {
    const catalog = { equipment: { attributes: [{ iID: 101, name: { 'zh-CN': 'Damage' } }] }, attrs: {
      ...data.equipment!.attrs,
      specialEffects: [{ iID: 3, name: { 'zh-CN': 'Agility +${1}' }, desc: { 'zh-CN': '<color=#abc>Agility +10</color>' } }],
    } }
    expect(equipmentLines({ equipment: catalog } as unknown as ManualData, { ...equipment, kBasicAttribute: [[101, 20]] }, [], [3])
      .map(line => line.text)).toEqual(['Damage 20', 'Agility +10'])
  })
  it('does not offer raw special-attribute ids as editable choices', () => {
    const attrs = {
      ...data.equipment!.attrs,
      specialGroups: [{ iID: 1, iGroup: 70101, iSpecialID: 10010505 }],
      specialEffects: [],
    }
    const options = affixOptions({ ...data, equipment: { attrs } } as unknown as ManualData, { ...equipment, kSpecial: [[70101, 1000]] })
    expect(options.special).toEqual([])
    expect(options.unavailableSpecial).toBe(1)
  })
  it('uses the authored special-group count as the editable limit', () => {
    expect(specialAffixLimit({ ...equipment, kSpecial: [[70101, 1000], [70103, 1000]] })).toBe(2)
    expect(specialAffixLimit(equipment)).toBeUndefined()
  })
  it('renders fixed entries before editable entries', () => {
    const record: EquipmentRecord = { ...equipment, kFixedEntries: [[1, 7]], kFixedSpecialAttribute: [888] }
    const lines = equipmentLines(data, record, [], [])
    expect(lines.map(line => line.text)).toEqual(['Strength · 固定等级 7', '#888 · 原配置资料暂不可用'])
    expect(lines[1].special).toBe(true)
  })
  it('keeps roll identities and distinguishes known, zero and unknown values', () => {
    const rows = soulSubOptions(data, { iID: 2, subAttributes: [
      { iID: 10, attributeId: 209, iMin: 500, iMax: 500 },
      { iID: 11, attributeId: 209, iMin: 400, iMax: 450 },
      { iID: 12, attributeId: 209, iMin: 0, iMax: 0 },
      { iID: 13, attributeId: 209 },
    ] })
    expect(rows.map(row => row.id)).toEqual([10, 11, 12, 13])
    expect(new Set(rows.map(row => row.attributeId)).size).toBe(1)
    expect(rows[0].value).toContain('500')
    expect(rows[1].value).toContain('400–450')
    expect(rows[2].value).toContain('0')
    expect(rows[3].value).not.toBe(rows[2].value)
  })
  it('preserves repeated and unknown affixes and excess cards through reload', () => {
    const build = emptyPlanner('legacy-excess')
    build.equipment[0] = { ...build.equipment[0], id: 1, normal: [10, 10, 999], special: [888] }
    build.souls = [{ id: 2, sub: [10, 11, 10, 999], marks: [] }]
    build.cardSlots.main = [1, 2, 3, 4, 5]
    const loaded = migratePlanner(JSON.parse(JSON.stringify(build)), [equipment], [])
    expect(loaded.equipment).toEqual(build.equipment)
    expect(loaded.souls[0].sub).toEqual(build.souls[0].sub)
    expect(loaded.cardSlots.main).toEqual(build.cardSlots.main)
  })
})
