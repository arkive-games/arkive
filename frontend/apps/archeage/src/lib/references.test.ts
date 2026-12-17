import { describe, expect, it } from 'vitest'
import { referenceIds, referenceTarget } from './references'
const tables = ['Item', 'ItemCraft', 'Npc', 'Skill', 'LootPack', 'StatusEffect', 'NpcTemplate']
describe('CMS references', () => {
 it('links numbered ingredients and foreign keys to their owning catalogs', () => {
  expect(referenceTarget('materialId03', tables)).toBe('Item')
  expect(referenceTarget('FK_item', tables)).toBe('Item')
  expect(referenceTarget('FK_template', tables)).toBe('NpcTemplate')
  expect(referenceTarget('FK_lootPackId', tables)).toBe('LootPack')
  expect(referenceTarget('FK_statusEffectId', tables)).toBe('StatusEffect')
  expect(referenceTarget('FK_unknownId', tables)).toBeUndefined()
  expect(referenceTarget('level', tables)).toBeUndefined()
 })
 it('ignores empty references and preserves string identifiers', () => {
  expect(referenceIds(0)).toEqual([])
  expect(referenceIds(-1)).toEqual([])
  expect(referenceIds('1,2;Zone_3')).toEqual(['1','2','Zone_3'])
  expect(referenceIds({ id: 3 })).toEqual([])
 })
})
