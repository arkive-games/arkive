import { expect, it } from 'vitest'
import dishEvidence from './dish-evidence.json'
import specimens from './plant-specimens.json'
import { catalogRows, recipes } from './data'
import { plantQuality } from './specimens'
import { recipeArtworkQuality } from './artworkQuality'
import { creatures } from './creatures'

it('keeps distinct numeric cooking IDs and corroborates all 157 output grades with zero white tier', () => {
  expect(Object.keys(dishEvidence).sort()).toEqual(recipes.map(r => r.key).sort())
  expect(new Set(Object.values(dishEvidence).map(e => e.id)).size).toBe(157)
  const grades = recipes.map(recipeArtworkQuality)
  expect(grades.filter(g => g === 'blue')).toHaveLength(59)
  expect(grades.filter(g => g === 'purple')).toHaveLength(60)
  expect(grades.filter(g => g === 'gold')).toHaveLength(38)
  expect(grades.filter(g => !g)).toHaveLength(0)
})

it('deduplicates harvest IDs, ships all 317 illustrated blue-minimum creatures, and keeps plant metadata complete', () => {
  expect(new Set(specimens.map(p => p.id)).size).toBe(specimens.length)
  const rows = catalogRows('plants', 'zh-CN', '', '')
  // 85 crops + 95 flowers (93 codex + 2 non-codex zinnias) + 20 environment plants + 5 forage (4 codex + 1 retained shoot) = 205
  expect(new Set(rows.map(row => row.id)).size).toBe(205)
  expect(plantQuality('flower-50146')).toBeUndefined()
  expect(plantQuality('specimen-30222')).toBe('purple')
  expect(plantQuality('tomato')).toBe('blue')
  expect(plantQuality('specimen-120139')).toBe('purple')
  expect(plantQuality('specimen-50134')).toBeUndefined()
  expect(specimens.every(p => Boolean(p.descZh) && Boolean(p.descEn))).toBe(true)
  const scenery = specimens.filter(p => p.kind === 'scenery')
  expect(scenery.filter(p => p.subtype === 'tree' && Boolean(p.drops?.length))).toHaveLength(13)
  expect(scenery.filter(p => p.subtype === 'shrub' && p.obtain === 'shovelPlant' && !p.drops?.length)).toHaveLength(7)

  expect(creatures).toHaveLength(317)
  expect(creatures.filter(c => c.icon)).toHaveLength(317)
  expect(creatures.filter(c => !c.icon)).toHaveLength(0)
  expect(creatures.filter(c => (c.quality as string) === 'white' || !c.quality)).toHaveLength(0)
  expect(creatures.every(c => Boolean(c.lengthLi) && typeof c.sellPrice === 'number' && c.sellPrice > 0)).toBe(true)
})
