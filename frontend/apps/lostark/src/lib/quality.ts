/**
 * Accessory quality, inverted out of a typed stat. Pure: no React, no DOM.
 *
 * The client stores each accessory stat as `Value ± Deviation` in
 * `ItemGradeOptionRandom`, alongside `CalibrateMax = 100` — its own statement that
 * quality runs 0 to 100. The mapping is linear, so the stat a player reads off a
 * tooltip inverts to the quality the game shows them:
 *
 *     stat = (Value - Deviation) + q / 100 * 2 * Deviation
 *
 * Main stat and vitality are driven by the SAME q, which is what makes the two
 * inversions worth comparing: they should agree, and a disagreement means a
 * mistyped number rather than an exotic roll.
 */

/** One stat's range, as emitted by `tools/apps/lostark/accessories.py`. */
export interface StatRange {
  value: number
  deviation: number
}

/** Quality 0-100 for `stat` within `range`, or null when it cannot be inverted. */
export function qualityOf(stat: number, range: StatRange | undefined): number | null {
  if (!range || range.deviation <= 0) return null
  // 0 is the "not filled in yet" state, not a legitimate roll: no accessory grants
  // zero main stat, so inverting it would show a confident 0% on an empty card.
  if (!Number.isFinite(stat) || stat <= 0) return null
  const min = range.value - range.deviation
  const q = ((stat - min) / (2 * range.deviation)) * 100
  return Math.min(100, Math.max(0, q))
}

/** The stat at `quality` within `range` — the inverse of {@link qualityOf}. */
export function statAt(quality: number, range: StatRange): number {
  const min = range.value - range.deviation
  return Math.round(min + (quality / 100) * 2 * range.deviation)
}

/**
 * The two inversions of one accessory, and whether they tell the same story.
 *
 * `agree` is false only when both resolve and they differ by more than
 * {@link QUALITY_TOLERANCE}. Rounding alone moves them by a fraction of a point —
 * the game displays integer stats — so the tolerance exists to keep an honest
 * build from being flagged.
 */
export const QUALITY_TOLERANCE = 1

export interface QualityReading {
  mainStat: number | null
  con: number | null
  agree: boolean
}

export function readQuality(
  mainStat: number,
  con: number,
  ranges: { mainStat: StatRange; con: StatRange } | undefined,
): QualityReading {
  const fromMain = qualityOf(mainStat, ranges?.mainStat)
  const fromCon = qualityOf(con, ranges?.con)
  const agree =
    fromMain === null || fromCon === null
      ? true
      : Math.abs(fromMain - fromCon) <= QUALITY_TOLERANCE
  return { mainStat: fromMain, con: fromCon, agree }
}
