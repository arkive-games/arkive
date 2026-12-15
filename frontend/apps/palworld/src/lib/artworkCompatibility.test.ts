import { afterEach, expect, it, vi } from 'vitest'
import { artworkBase } from './assets'
import { RES_BASE } from './urls'

afterEach(() => vi.unstubAllGlobals())

it('preserves the legacy namespace unless the record declares a valid artwork release', () => {
  expect(artworkBase({})).toBe(RES_BASE)
  expect(artworkBase({ artworkRelease: '../legacy' })).toBe(RES_BASE)
  expect(artworkBase({ artworkRelease: '1.1.0.106683' })).toBe(RES_BASE + '/releases/1.1.0.106683')
})

it('selects the new footprint, frame and points together and leaves old records unchanged', async () => {
  const old = { dungeon: 'Sakura001', variant: '01', bounds: { x: 1, y: 2, w: 3, h: 4 }, points: [] }
  const changed = { ...old, artworkRelease: '1.1.0.106683', bounds: { ...old.bounds, w: 5 }, points: [{ x: 3 }] }
  const untouched = { ...old, variant: '02' }
  vi.stubGlobal('fetch', async () => Response.json({ layouts: [{ ...old, updatedLayout: changed }, untouched] }))
  const { loadDungeonLayouts, layoutFootprintUrl } = await import('./dungeonLayouts')
  const { layouts } = await loadDungeonLayouts()
  expect(layouts).toEqual([changed, untouched])
  expect(layoutFootprintUrl(layouts[0])).toBe(RES_BASE + '/releases/1.1.0.106683/layouts/Sakura001_01.webp')
  expect(layoutFootprintUrl(layouts[1])).toBe(RES_BASE + '/layouts/Sakura001_02.webp')
})
