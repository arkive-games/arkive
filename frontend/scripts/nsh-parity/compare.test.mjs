import { expect, it } from 'vitest'
import { comparePixels, compareState } from './compare.mjs'

const reference = {
  key: { viewport: { width: 1440, height: 1000 }, scale: 1 }, fixture: 'current', fonts: ['noto'],
  camera: { x: -375000, y: 0, zoom: -3 }, layers: ['tower'], tiles: ['MainWorld_00_00.webp'],
  geometry: { icon: [12, 12, 20, 20] }, text: [['\u5e7b\u517d', '\u5e15\u9c81']], transitions: ['focus'],
}

it.each([
  ['shifted icon', { geometry: { icon: [13, 12, 20, 20] } }],
  ['wrong CJK wrap', { text: [['\u5e7b', '\u517d\u5e15\u9c81']] }],
  ['missing tile', { tiles: [] }], ['stale fixture', { fixture: 'stale' }],
  ['mismatched viewport', { key: { viewport: { width: 1439, height: 1000 }, scale: 1 } }],
])('rejects %s even with identical pixels', (_, change) => {
  expect(() => compareState(reference, { ...reference, ...change })).toThrow(/mismatched/)
})

it('counts exact differences and applies both limits per image', () => {
  const before = new Uint8ClampedArray(4000)
  const after = before.slice()
  const compare = () => comparePixels({ before, after: after.slice(), width: 40, height: 25 })
  expect(compare().exact).toBe(0)
  after.set([16, 0, 0, 0, 17, 17, 17, 17])
  expect(compare()).toMatchObject({ exact: 2, changed: 1, withinLimit: true })
  after[8] = 17
  expect(compare()).toMatchObject({ exact: 3, changed: 2, withinLimit: false })
})
