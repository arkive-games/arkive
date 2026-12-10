import { expect, it } from 'vitest'
import dishEvidence from './dish-evidence.json'
import specimens from './plant-specimens.json'
import { catalogRows, recipes } from './data'
import { plantQuality } from './specimens'
import { recipeArtworkQuality } from './artworkQuality'
import { creatures } from './creatures'

it('keeps distinct numeric cooking IDs and excludes unresolved output grades', () => {
  expect(Object.keys(dishEvidence).sort()).toEqual(recipes.map(r => r.key).sort())
  expect(new Set(Object.values(dishEvidence).map(e => e.id)).size).toBe(157)
  const grades = recipes.map(recipeArtworkQuality)
  expect(grades.filter(g => g === 'blue')).toHaveLength(58)
  expect(grades.filter(g => g === 'purple')).toHaveLength(59)
  expect(grades.filter(g => g === 'gold')).toHaveLength(38)
  expect(grades.filter(g => !g)).toHaveLength(2)
})

it('deduplicates harvest IDs and does not infer grades from cultivar colors', () => {
  expect(new Set(specimens.map(p => p.id)).size).toBe(specimens.length)
  const rows = catalogRows('plants', 'zh-CN', '', '')
  expect(new Set(rows.map(row => row.id)).size).toBe(196)
  expect(plantQuality('flower-50146')).toBeUndefined()
  expect(plantQuality('specimen-120139')).toBe('purple')
  expect(plantQuality('specimen-50134')).toBeUndefined()
  expect(creatures.filter(c => c.icon)).toHaveLength(211)
  expect(creatures.filter(c => !c.icon)).toHaveLength(27)
})
