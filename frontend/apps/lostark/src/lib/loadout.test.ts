import { beforeEach, describe, expect, it } from 'vitest'
import { clearLoadout, defaultLoadout, parseLoadout, restoreLoadout, saveLoadout } from './loadout'

const store = new Map<string, string>()

beforeEach(() => {
  store.clear()
  globalThis.localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    key: (index: number) => [...store.keys()][index] ?? null,
    get length() { return store.size },
  } as Storage
})

/**
 * `parseLoadout` is the trust boundary for imported files, so what it accepts
 * matters as much as what it computes.
 */
describe('parseLoadout engraving grades', () => {
  const payload = (grade: unknown) => ({
    engravings: [{ name: 'grudge', grade, book: 4, stone: 1 }],
  })

  it('rejects grade 1, which is not on the growth ladder', () => {
    const { loadout, rejected } = parseLoadout(payload(1))
    expect(loadout.engravings[0].grade).toBe(0)
    expect(rejected.some((r) => r.includes('grade'))).toBe(true)
  })

  it('accepts the ladder grades and the empty state', () => {
    for (const grade of [0, 2, 3, 4]) {
      const { loadout, rejected } = parseLoadout(payload(grade))
      expect(loadout.engravings[0].grade).toBe(grade)
      expect(rejected.some((r) => r.includes('grade'))).toBe(false)
    }
  })

  it('rejects out-of-range and non-numeric grades', () => {
    for (const grade of [5, -1, 2.5, '4', null]) {
      const { loadout, rejected } = parseLoadout(payload(grade))
      expect(loadout.engravings[0].grade).toBe(0)
      expect(rejected.some((r) => r.includes('grade'))).toBe(true)
    }
  })

  it('never leaves a graded slot on level 0, which the code does not define', () => {
    const { loadout } = parseLoadout({
      engravings: [{ name: 'grudge', grade: 4, book: 0, stone: 0 }],
    })
    expect(loadout.engravings[0].book).toBeGreaterThanOrEqual(1)
  })
})

/**
 * The v1 shape stored affixes as a flat `string[15]`. Migrating rather than
 * rejecting keeps an existing saved build's score intact across the change.
 */
describe('parseLoadout accessory migration', () => {
  it('chunks a v1 accessoryLines array into five slots of three', () => {
    const lines = Array.from({ length: 15 }, (_, i) => `line${i}`)
    const { loadout, rejected } = parseLoadout({ accessoryLines: lines })

    expect(loadout.accessories).toHaveLength(5)
    expect(loadout.accessories[0].lines).toEqual(['line0', 'line1', 'line2'])
    expect(loadout.accessories[4].lines).toEqual(['line12', 'line13', 'line14'])
    expect(rejected).toEqual([])
  })

  it('leaves the accessory itself unset when migrating, not zeroed out', () => {
    const { loadout } = parseLoadout({ accessoryLines: Array(15).fill('x') })
    for (const accessory of loadout.accessories) {
      expect(accessory.itemId).toBe('')
      expect(accessory.mainStat).toBe(0)
    }
  })

  it('round-trips the v2 shape', () => {
    const accessories = [
      { itemId: '213400210', mainStat: 17857, con: 4103, lines: ['621000002', '', ''] },
    ]
    const { loadout, rejected } = parseLoadout({ accessories })
    expect(loadout.accessories[0]).toEqual(accessories[0])
    expect(rejected).toEqual([])
  })

  it('rejects a negative or non-numeric stat by name', () => {
    const { loadout, rejected } = parseLoadout({
      accessories: [{ itemId: 'x', mainStat: -1, con: 'many', lines: [] }],
    })
    expect(loadout.accessories[0].mainStat).toBe(0)
    expect(loadout.accessories[0].con).toBe(0)
    expect(rejected).toContain('accessories[0].mainStat: -1')
    expect(rejected).toContain('accessories[0].con: many')
  })
})

describe('loadout draft memory', () => {
  it('clears persisted work immediately', () => {
    const changed = { ...defaultLoadout(), combatLevel: 62 }
    expect(saveLoadout(changed)).toBe(true)
    expect(restoreLoadout().combatLevel).toBe(62)

    clearLoadout()

    expect(restoreLoadout()).toEqual(defaultLoadout())
  })
})
