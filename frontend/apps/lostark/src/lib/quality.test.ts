import { describe, expect, it } from 'vitest'
import { QUALITY_TOLERANCE, qualityOf, readQuality, statAt } from './quality'

/**
 * The fixed point is the 1680 ancient necklace, read out of
 * `ItemGradeOptionRandom` on 2026-08-11: main stat 17857 +/- 2679 and vitality
 * 4103 +/- 349, with `CalibrateMax = 100`.
 */
const MAIN = { value: 17857, deviation: 2679 }
const CON = { value: 4103, deviation: 349 }

describe('qualityOf', () => {
  it('puts the range ends at 0 and 100', () => {
    expect(qualityOf(MAIN.value - MAIN.deviation, MAIN)).toBe(0)
    expect(qualityOf(MAIN.value + MAIN.deviation, MAIN)).toBe(100)
  })

  it('puts Value itself at the midpoint', () => {
    // Which is also why ItemAccessoryOptionSelect.BaseStatValue equals Value.
    expect(qualityOf(MAIN.value, MAIN)).toBeCloseTo(50, 10)
  })

  /**
   * Quality resolution is bounded by the deviation, because the game displays
   * whole stats: one integer step is `100 / (2 * deviation)` quality points, so
   * vitality (deviation 349) can only ever land within ~0.07 of a round trip
   * while the main stat (2679) lands within ~0.01. That is the quantisation
   * QUALITY_TOLERANCE absorbs, so it is asserted rather than papered over.
   */
  const quantum = (range: { deviation: number }) => 100 / (2 * range.deviation)

  it('is linear between the ends, to the resolution the stat allows', () => {
    for (const [range, q] of [
      [MAIN, 75],
      [CON, 30],
    ] as const) {
      expect(Math.abs((qualityOf(statAt(q, range), range) ?? 0) - q)).toBeLessThanOrEqual(
        quantum(range),
      )
    }
    // And the coarser of the two is still far finer than the agreement tolerance.
    expect(quantum(CON)).toBeLessThan(QUALITY_TOLERANCE)
  })

  it('clamps rather than reporting an impossible quality', () => {
    expect(qualityOf(MAIN.value + 10 * MAIN.deviation, MAIN)).toBe(100)
    expect(qualityOf(1, MAIN)).toBe(0)
  })

  /**
   * 0 is the empty state, not a roll. Inverting it would print a confident
   * "品质 0.0" on a card the user has not filled in yet.
   */
  it('declines to invert an unset stat', () => {
    expect(qualityOf(0, MAIN)).toBeNull()
    expect(qualityOf(-5, MAIN)).toBeNull()
    expect(qualityOf(NaN, MAIN)).toBeNull()
  })

  it('declines without a range, or with a degenerate one', () => {
    expect(qualityOf(17857, undefined)).toBeNull()
    expect(qualityOf(17857, { value: 17857, deviation: 0 })).toBeNull()
  })
})

describe('statAt', () => {
  it('inverts qualityOf', () => {
    for (const q of [0, 12.5, 50, 87, 100]) {
      expect(qualityOf(statAt(q, MAIN), MAIN)).toBeCloseTo(q, 1)
    }
  })

  it('returns whole numbers, as the game displays them', () => {
    expect(Number.isInteger(statAt(33, MAIN))).toBe(true)
  })
})

/**
 * Both stats are driven by the same roll, so the two inversions agreeing is a
 * property of an honestly copied accessory -- and a disagreement is the signal
 * that one of the two numbers was mistyped.
 */
describe('readQuality', () => {
  const ranges = { mainStat: MAIN, con: CON }

  it('agrees when both stats come from the same quality', () => {
    const reading = readQuality(statAt(80, MAIN), statAt(80, CON), ranges)
    // Both within the integer-step resolution of 80; see qualityOf's quantum note.
    expect(reading.mainStat).toBeCloseTo(80, 1)
    expect(Math.abs((reading.con ?? 0) - 80)).toBeLessThan(0.15)
    expect(reading.agree).toBe(true)
  })

  it('flags a mistyped stat instead of picking a winner', () => {
    const reading = readQuality(statAt(80, MAIN), statAt(20, CON), ranges)
    expect(reading.agree).toBe(false)
    expect(reading.mainStat).not.toBeNull()
    expect(reading.con).not.toBeNull()
  })

  it('tolerates the rounding the game itself introduces', () => {
    const reading = readQuality(statAt(50, MAIN), statAt(50, CON) + 1, ranges)
    expect(Math.abs((reading.mainStat ?? 0) - (reading.con ?? 0))).toBeLessThanOrEqual(
      QUALITY_TOLERANCE,
    )
    expect(reading.agree).toBe(true)
  })

  it('does not flag a half-filled card', () => {
    expect(readQuality(statAt(80, MAIN), 0, ranges).agree).toBe(true)
    expect(readQuality(0, 0, ranges).agree).toBe(true)
  })

  it('yields nothing to show without an accessory chosen', () => {
    const reading = readQuality(17857, 4103, undefined)
    expect(reading.mainStat).toBeNull()
    expect(reading.con).toBeNull()
  })
})
