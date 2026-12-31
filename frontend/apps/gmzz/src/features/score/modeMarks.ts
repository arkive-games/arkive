import type { ModeScores, ScoreMode } from './data'

/** Apply signed additions before any scaling, including explicit zero. */
export function markForMode<T extends { mark: number | null; modeBonus?: ModeScores | null }>(row: T, mode?: ScoreMode): T {
  if (!mode || !row.modeBonus) return row
  return { ...row, mark: (row.mark ?? 0) + row.modeBonus[mode] }
}

/** Monster and pathway stats in the split rating tables. Other stats are common. */
export function statMode(key: string): ScoreMode | undefined {
  if (/^AllRaceHurt(Plus|Reduce|Divi|Multi)_N$/.test(key)) return 'pve'
  if (/^(All|m|p)ProHurt(Plus|Reduce|Divi|Multi)_N$/.test(key)) return 'pvp'
}
