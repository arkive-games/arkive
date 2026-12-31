// Relative rather than the `@/` alias: the root `vitest.config.ts` defines no
// aliases (each app owns its own `@`), and this module's arithmetic is the part
// most worth testing.
import { dataUrl, iconUrl } from '../../lib/urls'
import type { ModeScores, ScoreMode } from '../score/data'
import { markForMode, statMode } from '../score/modeMarks'
import type { EquipmentDraft } from './memory'

/** A `[mark, statValue, optional bonus]` rung. Ladders arrive richest-first. */
export type Rung = [number, number, ModeScores?]

// EquipUtils.GetEquipPveOrPvpMarkByItemId adds a signed bonus to Mark.
// The item tag is for display, not a multiplier or a restriction on wearing it.
export function itemBaseScores(item: EquipItem, estimate = false): ModeScores {
  if (item.modeScores) return item.modeScores
  const base = item.baseScore ?? 0
  if (item.modeBonus) return { pve: base + item.modeBonus.pve, pvp: base + item.modeBonus.pvp }
  if (!estimate) return { pve: base, pvp: base }
  // Compatibility for the first split catalog, which shipped only the common
  // base. Fit to the change in Mark on the 256 overlapping specialist pieces.
  const stats = { pve: 0, pvp: 0 }
  for (const [key, value] of item.baseStats) {
    const mode = statMode(key)
    if (mode && value > 0 && (key.endsWith('Plus_N') || key.endsWith('Reduce_N'))) stats[mode] += value
  }
  return { pve: base + Math.round(stats.pve * 2.61933), pvp: base + Math.round(stats.pvp * 2.61933) }
}

function hasSplitCatalog(source: Equipment): boolean {
  // Before the split, gear stopped at 69 and the base already included
  // specialist points. Check this catalog, not a separately cached rating.
  return source.items.some(item => (item.gearLevel ?? 0) >= 70)
}

export function estimatesEquipment(source: Equipment): boolean {
  if (!hasSplitCatalog(source)) return false
  return source.items.some(item => {
    if (!item.modeBonus && item.baseStats.some(([key]) => statMode(key))) return true
    const suit = suitOf(source, item)
    const level = item.gearLevel
    return level != null && suit?.pieceCounts.some((_, index) => !suit.modeScores?.[index]?.[level])
  })
}

export function equipmentForMode(source: Equipment, mode: ScoreMode): Equipment {
  const splitCatalog = hasSplitCatalog(source)
  const items = source.items.map(item => {
    const modeScores = itemBaseScores(item, splitCatalog)
    return { ...item, modeScores, baseScore: modeScores[mode] }
  })
  const bodies = source.enhancement.bodies.map(body => ({
    ...body, stages: body.stages.map(stage => markForMode(stage, mode)),
  }))
  const tiers = source.suits.tiers.map(tier => markForMode(tier, mode))
  return { ...source, items, mode, splitCatalog, enhancement: { ...source.enhancement, bodies }, suits: { ...source.suits, tiers } }
}

export type EquipSlot = { id: number; name: string; order: number; seasons: number[] }

export type EquipType = {
  id: number
  name: string | null
  slot: number
  /** Stat keys that are this subtype's base stats. */
  baseStatKeys: string[]
  /**
   * Display labels for those keys — **not** the same length. A weapon has 5
   * keys against 4 labels, because `AtkMin_N`/`AtkMax_N` share the label 攻击
   * and render as one `min~max` row.
   */
  baseStatLabels: string[]
  /** Class ids this subtype is restricted to; empty means unrestricted. */
  classLimit: number[]
}

/** A playable pathway, and the weapon subtype(s) only it can equip. */
export type Profession = {
  id: number
  /** The pathway, e.g. 太阳途径. */
  name: string | null
  /** The class picked at creation, e.g. 歌颂者. */
  sequenceName: string | null
  description: string
  disabled: boolean
  weaponTypeIds: number[]
}

export type EquipItem = {
  id: number
  name: string
  typeId: number
  slot: number
  quality: number
  icon: string
  /** Unavailable artwork reference retained for a later asset refresh. */
  iconSource?: string
  /** The 装等 on the card. Distinct from `levelRequirement`, the character gate. */
  gearLevel: number | null
  levelRequirement: number | null
  /** `[statKey, value]`, zero-valued props already dropped as the game drops them. */
  baseStats: [string, number][]
  /**
   * The item's own 装备基础 score — fixed per item, so the page shows rather
   * than asks for it. Verified exact for 无形之编排 (2430); the boots 温暖的皮靴
   * carry 2685 against a card reading 2804, a gap this table does not explain.
   */
  baseScore: number | null
  modeBonus?: ModeScores | null
  modeScores?: ModeScores
  suitId: number | null
  setId: number | null
  /** The 烙印 this item wears (`Brand.id`), or null. */
  brandId: number | null
  /**
   * The 冒险 / 竞技 mark the item card draws (`ItemNewData.Tag`): 1 for PVE,
   * 2 for PVP, absent on an item with neither. Every suit piece carries one,
   * and so do pieces of no suit, so it is read off the item, not the suit.
   */
  tag?: number | null
  /** The mark's wording, 冒险 or 竞技. */
  tagName?: string | null
  /** The 神话词条 a quality-7 item carries, joined from `EquipmentMythData`. */
  myth?: Myth
  flavour: string
}

/** 神话词条 — the named effect a mythic item comes with; `healEffect` is the healing form's reading. */
export type Myth = { name: string; effect: string; healEffect: string }

/**
 * 烙印 — a named special effect. Items point at it via `EquipItem.brandId`;
 * `productItemId` is the item the wearer upgrades into, not the wearer.
 */
export type Brand = {
  id: number
  name: string
  effect: string
  story: string
  productItemId: number | null
}

export type EnhanceStage = {
  stage: number
  modeBonus?: ModeScores | null
  /** Score this stage contributes. Verified in game: 3 stages = 240. */
  mark: number
  /** `[statKey, amountPerStage]`. */
  stats: [string, number][]
  consume: number[]
  firstConsume: number[]
}

/** One slot within one season. A slot has several; they are not interchangeable. */
export type EnhanceBody = {
  bodyId: number
  slot: number | null
  season: number | null
  year: number | null
  stages: EnhanceStage[]
}

/**
 * One rung of the two whole-loadout ladders in `EquipmentGrowBodySuitData`.
 * Type 1 is the enhancement set — every piece at `requiredStage` or above
 * (`requiredPieces` of them) — and type 2 the refinement set, gated on the
 * average enhancement percentage.
 */
export type SuitTier = {
  modeBonus?: ModeScores | null
  type: number | null
  level: number | null
  mark: number | null
  /** Type 1: the stage every piece must have reached. */
  requiredStage: number | null
  /** Type 1: how many pieces must have reached it — the whole loadout. */
  requiredPieces: number | null
  /** Type 2: the average enhancement percentage the loadout must reach. */
  requiredAveragePercent: number | null
  stats: [string, number][]
  effect: string
}

/** `perLevel × (gearLevel − origin)`: what a suit's piece-count effect scores at a gear level. */
export type SuitLevelScore = { perLevel: number; origin: number }

/**
 * One stat a suit effect grants, as a line in the gear level the effect runs
 * at: `perLevel × (gearLevel − origin)`, the client's own `FormulaData` row.
 * `percent` stats (压制, 抵抗) are fractions the card prints as a percentage.
 */
export type SuitProp = { key: string; perLevel: number; origin: number; percent: boolean }

export type Suit = {
  id: number
  name: string
  fullName: string
  tag: string | null
  pieceCounts: number[]
  modeScores?: Record<number, ModeScores>[]
  /** The two-piece effect's text; `{Key}` placeholders are filled from `props`. */
  effect2: string
  /** The three-piece effect's text. */
  effect3: string
  /** What each piece-count effect grants, aligned with `pieceCounts`. */
  props?: SuitProp[][]
}

export type AffixTier = 'normal' | 'extraordinary' | 'contaminated' | 'special'

export type Equipment = {
  mode?: ScoreMode
  splitCatalog?: boolean
  slots: EquipSlot[]
  types: EquipType[]
  professions: Profession[]
  items: EquipItem[]
  brands: Brand[]
  enhancement: { bodies: EnhanceBody[]; markPerStage: number[]; maxStage: number }
  suits: {
    suits: Suit[]
    tiers: SuitTier[]
    /** By effect level ("1" = two pieces, "2" = three), from the client's own formulas. */
    levelScores?: Record<string, SuitLevelScore>
  }
  affixes: {
    statKeyByFamily: Record<string, string>
    set: number
    /** slot id -> tier -> family -> ladder. */
    bySlot: Record<string, Partial<Record<AffixTier, Record<string, Rung[]>>>>
  }
}

/** One condition of a grace: how many extraordinary affixes of a stat family. */
export type GraceCondition = { count: number; groupIds: number[]; stat: string }

export type Grace = {
  id: number
  slot: number
  name: string
  extraordinaryCount: number
  conditions: GraceCondition[]
  score: number
  tags: string[]
  brief1: string
  brief2: string
}

export async function loadEquipment(): Promise<{ equipment: Equipment; graces: Grace[] }> {
  const [equipResponse, graceResponse] = await Promise.all([
    fetch(dataUrl('equipment/equipment.json')),
    fetch(dataUrl('reforge/graces.json')),
  ])
  if (!equipResponse.ok) throw new Error(`Unable to load equipment data (${equipResponse.status})`)
  if (!graceResponse.ok) throw new Error(`Unable to load grace data (${graceResponse.status})`)
  const equipment: unknown = await equipResponse.json()
  const graces: unknown = await graceResponse.json()
  if (!equipment || typeof equipment !== 'object') throw new Error('Invalid equipment data')
  if (!Array.isArray(graces)) throw new Error('Invalid grace data')
  return { equipment: equipment as Equipment, graces: graces as Grace[] }
}

/* ------------------------------------------------------------------ affixes */

/** The tiers a player can roll. `special` exists in the data but is not one. */
const ROLLED_TIERS: AffixTier[] = ['normal', 'extraordinary', 'contaminated']

/**
 * The affix families a slot can roll at all, in the data's own order — the
 * normal families first, then any that exist only at another tier.
 *
 * Not split by tier, because the tier is not something the player picks: it is
 * read off the value (see `classifyAffix`), so the picker offers every stat the
 * slot knows and the value decides the rest.
 */
export function familiesFor(equipment: Equipment, slot: number): string[] {
  const tiers = equipment.affixes.bySlot[String(slot)] ?? {}
  const families: string[] = []
  for (const tier of ROLLED_TIERS) {
    for (const family of Object.keys(tiers[tier] ?? {})) {
      if (!families.includes(family)) families.push(family)
    }
  }
  return families
}

/**
 * The slot's families with those a grace can be made of first, so the stats
 * that lead somewhere are at the top of the picker.
 */
export function familiesByGrace(equipment: Equipment, graces: Grace[], slot: number): string[] {
  const useful = new Set(graces.filter((grace) => grace.slot === slot)
    .flatMap((grace) => grace.conditions.filter((condition) => condition.count > 0).map((condition) => condition.stat)))
  const families = familiesFor(equipment, slot)
  return [...families.filter((family) => useful.has(family)), ...families.filter((family) => !useful.has(family))]
}

/**
 * Every rung a family can roll in a slot, as the picker lists them: the
 * extraordinary rungs, then the normal, then the contaminated, richest first
 * in each. An affix is always exactly one of these.
 */
export function rungsFor(equipment: Equipment, slot: number, family: string): { tier: AffixTier; rung: Rung }[] {
  // A ladder can repeat a value at two Marks; the card only shows the value, and
  // `classifyAffix` settles such a tie on the richer Mark, so that is the one listed.
  return (['extraordinary', 'normal', 'contaminated'] as AffixTier[]).flatMap((tier) => {
    const byValue = new Map<number, Rung>()
    for (const rung of ladderFor(equipment, slot, tier, family)) {
      const prior = byValue.get(rung[1])
      if (!prior || rung[0] > prior[0]) byValue.set(rung[1], rung)
    }
    return [...byValue.values()].sort((a, b) => b[1] - a[1]).map((rung) => ({ tier, rung }))
  })
}

export function ladderFor(
  equipment: Equipment,
  slot: number,
  tier: AffixTier,
  family: string,
): Rung[] {
  const ladder = equipment.affixes.bySlot[String(slot)]?.[tier]?.[family] ?? []
  const mode = equipment.mode
  return mode ? ladder.map(rung => rung[2] ? [rung[0] + rung[2][mode], rung[1]] : rung) : ladder
}

/** One chosen affix on a piece: the stat and the amount the card reads. The tier follows from the amount. */
export type ChosenAffix = {
  family: string
  /** The stat amount, editable — see `classifyAffix`. Negative for a contaminated affix. */
  value: number
}

/** A chosen affix with the tier and Mark its value works out to. */
export type ScoredAffix = ChosenAffix & { tier: AffixTier; mark: number }

/**
 * The rung of a ladder nearest to a stat value, or null for an empty ladder.
 *
 * An exact tie goes to the richer rung: the game only ever shows a rung's own
 * value, so a value exactly between two is a typo, and the richer reading is
 * the one the player was reaching for.
 */
export function nearestRung(ladder: Rung[], value: number): Rung | null {
  let best: Rung | null = null
  for (const rung of ladder) {
    if (
      best === null ||
      Math.abs(rung[1] - value) < Math.abs(best[1] - value) ||
      (Math.abs(rung[1] - value) === Math.abs(best[1] - value) && rung[0] > best[0])
    ) {
      best = rung
    }
  }
  return best
}

/**
 * The tier and Mark a chosen affix's value works out to.
 *
 * Every affix in game is one rung of one ladder, and its Mark is that rung's
 * integer Mark — not a rate applied to the value. Four weapons read off the
 * game's 重塑 tab (3485, 2282, 5285, 4180) reproduce exactly this way, where a
 * continuous rate drifted by up to five points. So the value is matched to the
 * nearest rung across the ladders its sign allows and takes that rung's Mark.
 *
 * The game never asks the player which tier an affix is — the card shows a
 * gold, grey or red pip — and neither does the page: a negative value is a
 * contaminated affix, and a positive one belongs to whichever of the normal and
 * extraordinary ladders holds the nearest rung. The two do not overlap (攻击
 * normal tops out at 153, extraordinary starts at 159), so the nearest rung is
 * also the tier.
 */
export function classifyAffix(equipment: Equipment, slot: number, affix: ChosenAffix): ScoredAffix {
  const { family, value } = affix
  if (family === '') return { ...affix, tier: 'normal', mark: 0 }
  if (value < 0) {
    const rung = nearestRung(ladderFor(equipment, slot, 'contaminated', family), value)
    return { ...affix, tier: 'contaminated', mark: rung?.[0] ?? 0 }
  }
  if (value === 0) return { ...affix, tier: 'normal', mark: 0 }
  const normal = nearestRung(ladderFor(equipment, slot, 'normal', family), value)
  const extraordinary = nearestRung(ladderFor(equipment, slot, 'extraordinary', family), value)
  if (extraordinary && (!normal || Math.abs(extraordinary[1] - value) <= Math.abs(normal[1] - value))) {
    return { ...affix, tier: 'extraordinary', mark: extraordinary[0] }
  }
  return { ...affix, tier: 'normal', mark: normal?.[0] ?? 0 }
}

/**
 * The flat bonus a piece's reforge score carries for its extraordinary affixes.
 *
 * Fitted to nine weapons read off the game's own 重塑 tab: the affix Marks
 * explain everything but a remainder of 600 at two, 1200 at three and 2000 at
 * four extraordinary affixes — the i-th extraordinary affix adding 200·i, so
 * 100·n·(n+1) — while a single one carries nothing, which is also where the
 * graces start (none is defined below two). The grace's own `Score` column
 * does not appear in the total at all.
 */
export function extraordinaryBonus(count: number): number {
  return count >= 2 ? 100 * count * (count + 1) : 0
}

/** The lowest and highest value a stat can roll at a sign, from the rungs the data ships. */
export type AffixBounds = {
  /** The range of a contaminated roll, or null where the family has none in this slot. */
  negative: { min: number; max: number } | null
  /** The range of a normal or extraordinary roll — one span, as the two ladders abut. */
  positive: { min: number; max: number } | null
}

function spanOf(ladders: Rung[][]): { min: number; max: number } | null {
  const values = ladders.flat().map(([, value]) => value)
  if (values.length === 0) return null
  return { min: Math.min(...values), max: Math.max(...values) }
}

/**
 * What a family can be worth in a slot, read off its ladders. The two positive
 * tiers form one span (normal 48..153 and extraordinary 159..382 for 攻击
 * become 48..382), because the game's own rolls land between the two ladders'
 * ends; the contaminated ladder is its own, negative span.
 */
export function affixBounds(equipment: Equipment, slot: number, family: string): AffixBounds {
  return {
    negative: spanOf([ladderFor(equipment, slot, 'contaminated', family)]),
    positive: spanOf([ladderFor(equipment, slot, 'normal', family), ladderFor(equipment, slot, 'extraordinary', family)]),
  }
}

/**
 * A typed value pulled inside the family's bounds — a positive value into the
 * positive span, a negative one into the contaminated span. A sign the family
 * cannot roll flips to the nearest end of the span it can; 0 stays 0, so an
 * emptied field is left alone.
 */
export function clampAffixValue(equipment: Equipment, slot: number, family: string, value: number): number {
  if (value === 0) return 0
  const { negative, positive } = affixBounds(equipment, slot, family)
  const span = value < 0 ? negative ?? positive : positive ?? negative
  if (!span) return value
  return Math.min(span.max, Math.max(span.min, value))
}

/**
 * The same weapon for another pathway, or null.
 *
 * Each weapon exists once per pathway: 无形之编排 (3020623, the 空想家 eye) has
 * a 太阳 halberd, a 愚者 cane and so on at 3010623, 3030623, …, sharing the
 * suit, gear level and quality and differing only in subtype. So a change of
 * pathway swaps the weapon for its counterpart rather than dropping it. The
 * counterpart is found by those shared attributes rather than by the id's
 * shape, which is a convention the dataset happens to follow rather than a
 * contract.
 */
export function counterpartFor(equipment: Equipment, item: EquipItem, professionId: number | null): EquipItem | null {
  const wanted = itemsForSlot(equipment, item.slot, professionId)
  if (wanted.some((candidate) => candidate.id === item.id)) return item
  return (
    wanted.find(
      (candidate) =>
        candidate.suitId === item.suitId &&
        candidate.gearLevel === item.gearLevel &&
        candidate.quality === item.quality &&
        candidate.setId === item.setId,
    ) ?? null
  )
}

/**
 * The weapon series that carries a fifth affix. Not every mythic weapon does:
 * 夜幕之颂 is quality 7 like 隐秘之拥 but rolls four, so the series is named
 * rather than inferred from the quality.
 */
export const FIVE_AFFIX_SERIES = ['隐秘之拥']

/** S2 unlocks the fifth affix on mythic brooches and body armor regardless of series. */
export function maxAffixesFor(equipment: Equipment, slot: number, item?: EquipItem | null): number {
  if (!item || item.slot !== slot) return 4
  if (item.quality === 7 && (slot === 2 || slot === 12)) return 5
  const weaponTypes = new Set(equipment.professions.flatMap((profession) => profession.weaponTypeIds))
  const isWeaponSlot = equipment.types.some((type) => type.slot === slot && weaponTypes.has(type.id))
  const series = FIVE_AFFIX_SERIES.some((name) => item.name.startsWith(name))
  return isWeaponSlot && series ? 5 : 4
}

/* ------------------------------------------------------------------- grace */

/**
 * The grace a set of affixes triggers, or null.
 *
 * Matches on the *extraordinary* affixes only, since that is what a grace's
 * conditions count, and requires every condition to be satisfied exactly: a
 * grace asking for 攻击x2 + 技能增强x1 must not fire on 攻击x3, because the
 * client ships that as a separate row with its own name.
 */
export function graceFor(graces: Grace[], slot: number, affixes: Pick<ScoredAffix, 'tier' | 'family'>[]): Grace | null {
  const counts = new Map<string, number>()
  for (const affix of affixes) {
    if (affix.tier !== 'extraordinary') continue
    counts.set(affix.family, (counts.get(affix.family) ?? 0) + 1)
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0)
  if (total < 2) return null

  const candidates = graces
    .filter((grace) => grace.slot === slot && grace.extraordinaryCount === total)
    // Richest first, so a tie resolves toward the better grace.
    .sort((a, b) => b.score - a.score)

  for (const grace of candidates) {
    const wanted = new Map<string, number>()
    for (const condition of grace.conditions) {
      wanted.set(condition.stat, (wanted.get(condition.stat) ?? 0) + condition.count)
    }
    // Compare only the non-zero requirements: the client writes "and none of the
    // other family" as an explicit 0, which is shape rather than a requirement.
    const needed = [...wanted].filter(([, n]) => n > 0)
    const matches =
      needed.length === counts.size &&
      needed.every(([stat, n]) => counts.get(stat) === n)
    if (matches) return grace
  }
  return null
}

/* ---------------------------------------------------------------- one piece */

export type PieceState = {
  slot: number
  itemId: number | null
  /** 0..maxStage — the enhancement stage; every stage up to it is complete. */
  enhanceStage: number
  /**
   * The piece's refinement (精炼度) as the game shows it, a whole percentage —
   * independent of the stage. Only percentages a level can show are stored;
   * see `refineLevelOf`.
   */
  refinePercent: number
  affixes: ChosenAffix[]
}

export type PieceResult = {
  state: PieceState
  item: EquipItem | null
  brand: Brand | null
  /** The item's own 装备基础, 0 for an empty slot. */
  baseScore: number
  /** The enhancement score, by refinement level — see `refineScoreOf`. */
  enhanceScore: number
  /** Per-stat totals the enhancement grants. */
  enhanceStats: [string, number][]
  /** The chosen affixes, each with the tier and Mark its value works out to. */
  affixes: ScoredAffix[]
  /** Sum of every affix's rung Mark, contaminated ones subtracting. */
  affixMark: number
  extraordinaryCount: number
  /** See `extraordinaryBonus`. */
  extraordinaryBonus: number
  /** The 重塑 tab's figure: affixMark + extraordinaryBonus, exactly — every term is an integer. */
  reforgeScore: number
  /** The grace the extraordinary affixes trigger — shown for its effect; it adds nothing of its own. */
  grace: Grace | null
  /** baseScore + enhanceScore + reforgeScore. */
  total: number
  /** The refinement level behind the shown percentage, 0..REFINE_LEVELS. */
  refineLevel: number
  /** That level's exact percentage (77.5 where the game shows 77): what the refinement set averages. */
  progressPercent: number
}

/**
 * Stat keys that are two halves of one displayed stat. A weapon's 攻击 is a
 * `min~max` range carried as two keys, and both take the affix family's label.
 */
const STAT_KEY_ALIAS: Record<string, string> = { AtkMin_N: 'Atk_N', AtkMax_N: 'Atk_N' }

/**
 * The display label for a stat key, from the affix table's family → key map
 * read backwards — the only place the dataset pairs a key with its name. A key
 * it does not know shows as itself rather than not at all.
 */
export function statLabel(equipment: Equipment, key: string): string {
  const wanted = STAT_KEY_ALIAS[key] ?? key
  for (const [family, statKey] of Object.entries(equipment.affixes.statKeyByFamily)) {
    if (statKey === wanted) return family
  }
  return key
}

/** A single value or a `min~max` pair, as one stat line shows it. */
export type StatRange = { min: number; max: number }

/**
 * One line of a stat block: the item's own value and what the enhancement adds
 * to it, kept apart so the card can read `411~763 (+60)` the way the game
 * shows a base with its bonus, rather than one summed figure.
 */
export type StatLine = { key: string; label: string; base: StatRange; gain: StatRange }

/**
 * Base stats and enhancement gains folded into display lines, `AtkMin_N` /
 * `AtkMax_N` becoming one 攻击 range. Order follows the item's stats, then any
 * stat the enhancement grants that the item lacks; nothing at all for an empty
 * slot, however far the sliders are up.
 */
export function statLines(
  equipment: Equipment,
  baseStats: [string, number][] | null,
  enhanceStats: [string, number][],
): StatLine[] {
  if (!baseStats) return []
  // Values per line, per part: the alias pair contributes two to a range, every other key one.
  const values = new Map<string, { label: string; base: number[]; gain: number[] }>()
  const fold = (stats: [string, number][], part: 'base' | 'gain') => {
    for (const [key, value] of stats) {
      const lineKey = STAT_KEY_ALIAS[key] ?? key
      let line = values.get(lineKey)
      if (!line) {
        line = { label: statLabel(equipment, key), base: [], gain: [] }
        values.set(lineKey, line)
      }
      line[part].push(value)
    }
  }
  fold(baseStats, 'base')
  fold(enhanceStats, 'gain')
  const range = (list: number[]): StatRange =>
    list.length === 0 ? { min: 0, max: 0 } : { min: Math.min(...list), max: Math.max(...list) }
  return [...values].map(([key, line]) => ({ key, label: line.label, base: range(line.base), gain: range(line.gain) }))
}

export function bodyFor(equipment: Equipment, slot: number, season?: number): EnhanceBody | null {
  const bodies = equipment.enhancement.bodies.filter((b) => b.slot === slot)
  if (bodies.length === 0) return null
  if (season != null) {
    const exact = bodies.find((b) => b.season === season)
    if (exact) return exact
  }
  // Latest season wins — an older body's ladder is not the one in play.
  return bodies.reduce((best, b) => ((b.season ?? 0) > (best.season ?? 0) ? b : best))
}

/**
 * The highest stage this slot's ladder actually has.
 *
 * `enhancement.maxStage` is the maximum across every body, so offering it for
 * every slot would let a slot be set past the end of its own ladder — the extra
 * stages would silently score nothing rather than being rejected.
 */
export function maxStageFor(equipment: Equipment, slot: number, season?: number): number {
  return bodyFor(equipment, slot, season)?.stages.length ?? equipment.enhancement.maxStage
}

/**
 * Enhancement score and stats at a stage.
 *
 * Every stage up to and including the current one counts whole: "+3" is worth
 * exactly three stages (240, verified in game). Only the stats are used:
 * the rating scores enhancement by refinement level instead (`refineScoreOf`),
 * which reaches the same figure at a whole stage and splits a part-way one.
 */
export function enhanceOf(body: EnhanceBody | null, stage: number): { score: number; stats: [string, number][] } {
  if (!body) return { score: 0, stats: [] }
  const done = Math.min(Math.max(0, stage), body.stages.length)
  let score = 0
  const totals = new Map<string, number>()
  for (const rung of body.stages) {
    if (rung.stage > done) continue
    score += rung.mark
    for (const [key, amount] of rung.stats) totals.set(key, (totals.get(key) ?? 0) + amount)
  }
  return { score, stats: [...totals] }
}

/**
 * The enhancement score at a refinement level: each level is a tenth of its
 * stage's Mark, so a full stage is worth its 80 and a part-way one its share.
 * Scored by refinement rather than by the stage reached — a +7 piece at 80%
 * reads 512 in game (64 levels × 8), not the 560 seven whole stages give.
 */
export function refineScoreOf(body: EnhanceBody | null, level: number): number {
  if (!body) return 0
  const marks = [...body.stages].sort((a, b) => a.stage - b.stage).map((rung) => rung.mark)
  const done = Math.min(Math.max(0, Math.trunc(level)), marks.length * REFINE_PER_STAGE)
  let score = 0
  for (let at = 0; at < done; at += 1) score += marks[Math.floor(at / REFINE_PER_STAGE)] / REFINE_PER_STAGE
  return Math.round(score)
}

/**
 * Refinement runs in levels, not percent: each of the eight enhancement stages
 * splits into ten, so 80 levels of 1.25% each. The game shows the percentage
 * rounded down — level 62 is 77.5% and reads 77%, level 55 is 68.75% and
 * reads 68% — so averaging the shown figures drifts from the game's average.
 *
 * ASSUMPTION: the percentage is over 80 levels for every slot, as the game's
 * 1.25% steps show on the eight-stage ladders checked in game. A slot whose
 * ladder is shorter still scores only its own stages: `refineScoreOf` stops
 * at the end of the ladder it is given.
 */
export const REFINE_LEVELS = 80
/** Refinement levels per enhancement stage. */
export const REFINE_PER_STAGE = 10

/** The whole percentage the game shows for a refinement level. */
export function refinePercentOf(level: number): number {
  return Math.floor((level * 100) / REFINE_LEVELS)
}

/** The exact percentage of a refinement level. */
export function refineExactOf(level: number): number {
  return (level * 100) / REFINE_LEVELS
}

/**
 * The level behind a percentage the game shows: the one whose rounded-down
 * percentage it is. A step is wider than 1%, so no two levels show the same
 * figure, and the smallest level reaching the figure is the one. A figure no
 * level shows (4%, between 3.75 and 5) takes the next level up.
 */
export function refineLevelOf(percent: number): number {
  if (!Number.isFinite(percent)) return 0
  const whole = Math.min(100, Math.max(0, Math.trunc(percent)))
  return Math.min(REFINE_LEVELS, Math.ceil((whole * REFINE_LEVELS) / 100))
}

/** A refinement as stored: a percentage the game can show, 0..100. */
export function clampRefine(refinePercent: number): number {
  return refinePercentOf(refineLevelOf(refinePercent))
}

export function evaluatePiece(
  equipment: Equipment,
  graces: Grace[],
  state: PieceState,
  season?: number,
): PieceResult {
  const item = equipment.items.find((i) => i.id === state.itemId) ?? null
  const brand = item?.brandId != null ? equipment.brands.find((b) => b.id === item.brandId) ?? null : null
  const body = bodyFor(equipment, state.slot, season)
  const { stats: enhanceStats } = enhanceOf(body, state.enhanceStage)

  const affixes = state.affixes.map((affix) => classifyAffix(equipment, state.slot, affix))
  const affixMark = affixes.reduce((sum, affix) => sum + affix.mark, 0)
  const extraordinaryCount = affixes.filter((affix) => affix.tier === 'extraordinary').length
  const bonus = extraordinaryBonus(extraordinaryCount)
  const reforgeScore = affixMark + bonus
  const baseScore = item?.baseScore ?? 0
  const refineLevel = refineLevelOf(state.refinePercent)
  const enhanceScore = refineScoreOf(body, refineLevel)

  return {
    state,
    item,
    brand,
    baseScore,
    enhanceScore,
    enhanceStats,
    affixes,
    affixMark,
    extraordinaryCount,
    extraordinaryBonus: bonus,
    reforgeScore,
    grace: graceFor(graces, state.slot, affixes),
    total: baseScore + enhanceScore + reforgeScore,
    refineLevel,
    progressPercent: refineExactOf(refineLevel),
  }
}

/* ------------------------------------------------------------------- suits */

/**
 * The suit tier a set of pieces qualifies for.
 *
 * Type-2 tiers gate on the *average* enhancement percentage across the worn
 * pieces (`requiredAveragePercent`), which is why the page has to compute that
 * average rather than read a per-piece value.
 */
export function suitTierFor(
  equipment: Equipment,
  type: number,
  averagePercent: number,
): SuitTier | null {
  const tiers = equipment.suits.tiers
    .filter((t) => t.type === type)
    .sort((a, b) => (b.level ?? 0) - (a.level ?? 0))
  for (const tier of tiers) {
    const need = tier.requiredAveragePercent
    if (need == null || averagePercent >= need) return tier
  }
  return null
}

/** The loadout's average refinement, from each piece's exact level rather than its shown percentage. */
export function averageProgress(results: PieceResult[]): number {
  if (results.length === 0) return 0
  return results.reduce((total, r) => total + r.progressPercent, 0) / results.length
}

/** The PVE/PVP bucket an item's `tag` stands for. */
const TAG_MODE: Record<number, 'pve' | 'pvp'> = { 1: 'pve', 2: 'pvp' }

/**
 * An item's 冒险 (PVE) / 竞技 (PVP) mark, from the item's own tag and else from
 * its suit's — the two agree on every suit piece — or null for neither.
 */
export function itemMode(equipment: Equipment, item: EquipItem | null): { mode: 'pve' | 'pvp' | null; name: string } | null {
  if (!item) return null
  if (item.tag != null && (TAG_MODE[item.tag] || item.tagName)) return { mode: TAG_MODE[item.tag] ?? null, name: item.tagName ?? '' }
  const tag = suitOf(equipment, item)?.tag
  if (!tag) return null
  return { mode: tag.startsWith('冒险') ? 'pve' : tag.startsWith('竞技') ? 'pvp' : null, name: tag }
}

/** The suit an item belongs to, or null for the 212 unaffiliated pieces. */
export function suitOf(equipment: Equipment, item: EquipItem | null): Suit | null {
  if (item?.suitId == null) return null
  return equipment.suits.suits.find((suit) => suit.id === item.suitId) ?? null
}

/** The fewest pieces of a suit that trigger any of its effects. */
export function suitThreshold(suit: Suit): number {
  return suit.pieceCounts.length > 0 ? Math.min(...suit.pieceCounts) : Number.POSITIVE_INFINITY
}

export type ActiveSuit = { suit: Suit; count: number }

/**
 * The enhancement set the whole loadout has reached — "全身+3" and up — or
 * null. Type-1 tiers ask for every piece (`requiredPieces` of them) to stand at
 * `requiredStage` or above; the richest tier met is the one that scores, since
 * the ladder's Marks (560, 1122, 1683, 2105) are levels of one bonus rather
 * than a stack.
 */
export function wholeBodyTier(equipment: Equipment, stages: number[]): SuitTier | null {
  const lowest = stages.length > 0 ? Math.min(...stages) : -1
  return (
    equipment.suits.tiers
      .filter((tier) => tier.type === 1 && tier.requiredStage != null)
      .filter((tier) => stages.length >= (tier.requiredPieces ?? stages.length) && lowest >= (tier.requiredStage ?? 0))
      .sort((a, b) => (b.mark ?? 0) - (a.mark ?? 0))[0] ?? null
  )
}

/** One of a suit's piece-count effects as worn: how many pieces it asks for, the gear level it runs at, and its score. */
export type SuitEffectScore = { pieces: number; gearLevel: number; score: number }

// EQUIP_SUIT_LEVEL_SCORE_1/2 in build 2456593 stop following the old
// linear progression at level 70. Index by the actual Nth piece's level.
const SUIT_STEPS = [
  [4219, 4219, 4420, 4621, 4621, 4822, 4822, 5023, 5223],
  [6666, 6666, 6867, 7068, 7068, 7269, 7269, 7469, 7670],
]

export function suitModeScores(equipment: Equipment, suit: Suit, index: number, gearLevel: number): ModeScores | undefined {
  const split = suit.modeScores?.[index]?.[gearLevel]
  if (split) return split
  if (!equipment.splitCatalog) return
  const props = suit.props?.[index]
  const mode = props?.length ? statMode(props[0].key) : undefined
  if (!mode || !props?.every(prop => statMode(prop.key) === mode)) return
  const formula = equipment.suits.levelScores?.[String(index + 1)]
  const step = SUIT_STEPS[index]?.[Math.min(78, gearLevel) - 70]
  const score = step ?? (formula && Math.max(0, Math.round(formula.perLevel * (gearLevel - formula.origin))))
  if (score === undefined) return
  return mode === 'pve' ? { pve: score, pvp: 0 } : { pve: 0, pvp: score }
}

/**
 * What a suit scores from the pieces of it that are worn.
 *
 * Each piece-count effect (two pieces, three pieces) runs at the gear level
 * of the lowest piece among the highest N worn — with two 64s, a 62 and the
 * rest 60, the two-piece effect is a 64 one and the three-piece a 62.
 * An effect the loadout does not reach scores nothing.
 */
export function suitScoreFor(equipment: Equipment, suit: Suit, items: (EquipItem | null)[]): { total: number; effects: SuitEffectScore[] } {
  const levels = items
    .flatMap((item) => (item?.suitId === suit.id && item.gearLevel != null ? [item.gearLevel] : []))
    .sort((a, b) => b - a)
  const effects: SuitEffectScore[] = []
  suit.pieceCounts.forEach((pieces, index) => {
    const formula = equipment.suits.levelScores?.[String(index + 1)]
    if (levels.length < pieces) return
    const gearLevel = levels[pieces - 1]
    const split = suitModeScores(equipment, suit, index, gearLevel)
    if (equipment.mode && split) {
      effects.push({ pieces, gearLevel, score: split[equipment.mode] })
      return
    }
    if (!formula) return
    effects.push({ pieces, gearLevel, score: Math.max(0, Math.round(formula.perLevel * (gearLevel - formula.origin))) })
  })
  return { total: Math.floor(effects.reduce((sum, effect) => sum + effect.score, 0)), effects }
}

/** A suit stat's figure at a gear level: `300`, or `1.5%` for a percentage stat. */
export function suitPropText(prop: SuitProp, gearLevel: number): string {
  const value = prop.perLevel * (gearLevel - prop.origin)
  if (prop.percent) return `${(Math.round(value * 10000) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`
  return Math.round(value).toLocaleString()
}

/**
 * A suit effect's text with its figures filled in, as the item card reads it
 * at that gear level: the client substitutes each `{Key}` of the description
 * with the stat's formula evaluated at the level the effect runs at. A key the
 * effect has no formula for is left as it is rather than blanked.
 */
export function suitEffectText(suit: Suit, pieces: number, gearLevel: number): string {
  const index = suit.pieceCounts.indexOf(pieces)
  const text = index === 0 ? suit.effect2 : index === 1 ? suit.effect3 : ''
  const props = new Map((suit.props?.[index] ?? []).map((prop) => [prop.key, prop]))
  return text.replace(/\{([^}]+)\}/g, (whole, key: string) => {
    const prop = props.get(key)
    return prop ? suitPropText(prop, gearLevel) : whole
  })
}

/**
 * The suits the worn items activate, most pieces first.
 *
 * A suit is not something the player picks: it follows from what is worn, and
 * fires once `pieceCounts[0]` of its pieces are on. With eight slots and a
 * two-piece threshold, both suits can be live at once — which is the only case
 * where there is a choice to offer.
 */
export function activeSuits(equipment: Equipment, items: (EquipItem | null)[]): ActiveSuit[] {
  const counts = new Map<number, number>()
  for (const item of items) {
    if (item?.suitId == null) continue
    counts.set(item.suitId, (counts.get(item.suitId) ?? 0) + 1)
  }
  return equipment.suits.suits
    .flatMap((suit) => {
      const count = counts.get(suit.id) ?? 0
      return count >= suitThreshold(suit) ? [{ suit, count }] : []
    })
    .sort((a, b) => b.count - a.count || a.suit.id - b.suit.id)
}

/** The equipment screen's own slot order; a slot not named here follows, by its `order`. */
export const SLOT_ORDER = ['武器', '胸针', '指环', '护符', '护甲', '鞋靴', '帽子', '披风']

/** The slots the rating panel actually scores, in the order the game's equipment screen shows them. */
export function scoredSlots(equipment: Equipment, graces: Grace[]): EquipSlot[] {
  const withGraces = new Set(graces.map((g) => g.slot))
  const rank = (slot: EquipSlot) => {
    const at = SLOT_ORDER.indexOf(slot.name)
    return at < 0 ? SLOT_ORDER.length + slot.order : at
  }
  return equipment.slots.filter((s) => withGraces.has(s.id)).sort((a, b) => rank(a) - rank(b))
}

/** URL of an item's icon in the resource repo. */
export function equipmentIconUrl(icon: string): string | undefined {
  return icon ? iconUrl(icon) : undefined
}

/** Professions a player can actually pick, i.e. not disabled and with a weapon. */
export function playableProfessions(equipment: Equipment): Profession[] {
  return equipment.professions
    .filter((p) => !p.disabled && p.weaponTypeIds.length > 0)
    .sort((a, b) => a.id - b.id)
}

/**
 * The items that fit a slot, narrowed to a profession where that matters.
 *
 * Only weapons are class-locked, via `EquipType.classLimit`. Filtering every
 * slot by profession would empty the armour lists, since armour carries no
 * `classLimit` at all — so a subtype with no restriction always passes.
 */
export function itemsForSlot(
  equipment: Equipment,
  slot: number,
  professionId?: number | null,
): EquipItem[] {
  const restricted = new Map(equipment.types.map((type) => [type.id, type.classLimit]))
  return equipment.items
    .filter((item) => {
      if (item.slot !== slot) return false
      const limit = restricted.get(item.typeId) ?? []
      if (limit.length === 0 || professionId == null) return true
      return limit.includes(professionId)
    })
    // Highest gear level first — the piece a player is looking for is almost
    // always their newest — then quality, then name.
    .sort((a, b) => (b.gearLevel ?? 0) - (a.gearLevel ?? 0) || b.quality - a.quality || a.name.localeCompare(b.name))
}

export function newPiece(slot: number): PieceState {
  return { slot, itemId: null, enhanceStage: 0, refinePercent: 0, affixes: [] }
}

/** Undefined means the original shared choice; null is deliberately empty. */
function competitivePick(original: number | null, override?: number | null) {
  return override === undefined ? original : override
}

export function chooseSuit(draft: EquipmentDraft, mode: ScoreMode, suit: number | null): EquipmentDraft {
  return mode === 'pvp'
    ? { ...draft, pvpSuitChoice: suit }
    : { ...draft, suitChoice: suit, pvpSuitChoice: competitivePick(draft.suitChoice, draft.pvpSuitChoice) }
}

/** The fifth slot can be displayed earlier than row five after shared rows are removed. */
type VisiblePiece = PieceState & { fifthIndex?: number }

export type PiecePatch = Partial<Pick<PieceState, 'itemId' | 'enhanceStage' | 'refinePercent'>> & {
  /** Edit one displayed row. Null removes it; the index after the last row appends. */
  affix?: { index: number; value: ChosenAffix | null }
}

/** Patch the stored slot, never replace a draft with a sanitized view of one mode. */
export function editPiece(
  draft: EquipmentDraft, mode: ScoreMode, visible: VisiblePiece, patch: PiecePatch,
): EquipmentDraft {
  const index = draft.pieces.findIndex(piece => piece.slot === visible.slot)
  const stored = draft.pieces[index] ?? newPiece(visible.slot)
  const { itemId, affix, ...shared } = patch
  const piece = { ...stored, ...shared }
  const next = { ...draft, pieces: [...draft.pieces] }
  if (itemId !== undefined) {
    const pvpItem = mode === 'pvp' ? itemId : competitivePick(piece.itemId, draft.pvpItems?.[piece.slot])
    next.pvpItems = { ...draft.pvpItems, [piece.slot]: pvpItem }
    if (mode === 'pve') piece.itemId = itemId
  }
  // Keep the fifth roll separate: deleting a visible row on a four-affix
  // item must neither expose the fifth nor leave a non-removable blank.
  if (stored.affixes[4]) {
    piece.affixes = stored.affixes.slice(0, 4)
    next.fifthAffixes = { ...draft.fifthAffixes, [piece.slot]: stored.affixes[4] }
  }
  if (affix) {
    const regular = visible.affixes.slice(0, visible.fifthIndex)
    const fifth = affix.index === visible.fifthIndex || (visible.fifthIndex === undefined && affix.index === 4)
    if (fifth) {
      next.fifthAffixes = { ...next.fifthAffixes }
      if (affix.value) next.fifthAffixes[piece.slot] = affix.value
      else delete next.fifthAffixes[piece.slot]
    } else {
      // A new regular row goes before the fifth roll, even if it was displayed last.
      if (affix.value) regular[Math.min(affix.index, regular.length)] = affix.value
      else regular.splice(affix.index, 1)
      piece.affixes = regular
    }
  }
  if (index < 0) next.pieces.push(piece)
  else next.pieces[index] = piece
  return next
}

export function applyEnhancementBatch(
  draft: EquipmentDraft, equipment: Equipment, slots: number[], stage: number, refine: number,
): EquipmentDraft {
  const bySlot = new Map(draft.pieces.map(piece => [piece.slot, piece]))
  for (const slot of slots) {
    bySlot.set(slot, {
      ...(bySlot.get(slot) ?? newPiece(slot)),
      enhanceStage: Math.min(stage, maxStageFor(equipment, slot)),
      refinePercent: clampRefine(refine),
    })
  }
  return { ...draft, batch: { stage, badge: refine }, pieces: [...bySlot.values()] }
}

/* ----------------------------------------------------------------- loadout */

/** A sanity ceiling for the stored affix values; the game has no real one. */
const SCORE_CAP = 999999

function readInt(raw: string | number, min: number, max: number): number {
  const whole = Math.trunc(Number(raw))
  if (!Number.isFinite(whole)) return 0
  return Math.min(Math.max(whole, min), max)
}

/**
 * A stored piece checked against the dataset it is about to be scored with.
 *
 * The draft outlives the data: an item can leave the dataset, a ladder can
 * shorten, and a weapon belongs to one pathway. Each is corrected here rather
 * than trusted, so a stale draft degrades to an empty slot instead of a piece
 * that scores nothing for no visible reason. A weapon of another pathway is
 * swapped for this pathway's counterpart — every weapon has one per pathway —
 * and only dropped when there is none. The stored draft itself is left alone,
 * so switching the pathway back brings the original weapon back.
 */
export function sanitizePiece(equipment: Equipment, piece: PieceState, professionId: number | null, fifth = piece.affixes[4]): VisiblePiece {
  const maxStage = maxStageFor(equipment, piece.slot)
  const stored = equipment.items.find((item) => item.id === piece.itemId && item.slot === piece.slot) ?? null
  const worn = stored ? counterpartFor(equipment, stored, professionId) : null
  const enhanceStage = Math.min(Math.max(Math.trunc(piece.enhanceStage), 0), maxStage)
  const families = familiesFor(equipment, piece.slot)
  const valid = (affix: ChosenAffix) => affix.family === '' || families.includes(affix.family)
  const affixes = piece.affixes.slice(0, 4).filter(valid)
  const fifthIndex = fifth && valid(fifth) && maxAffixesFor(equipment, piece.slot, worn) > 4
    ? affixes.push(fifth) - 1 : undefined
  return {
    slot: piece.slot,
    itemId: worn?.id ?? null,
    enhanceStage,
    refinePercent: clampRefine(piece.refinePercent),
    fifthIndex,
    affixes: affixes.map(affix => ({
      family: affix.family,
      value: clampAffixValue(equipment, piece.slot, affix.family, readInt(affix.value, -SCORE_CAP, SCORE_CAP)),
    })),
  }
}

/** A live suit with what it scores from the pieces of it worn. */
export type SuitScore = ActiveSuit & { total: number; effects: SuitEffectScore[] }

/** The whole loadout scored: every piece, both whole-body sets, the suit, and the game's four parts. */
export type Loadout = {
  pieces: VisiblePiece[]
  results: PieceResult[]
  /** The loadout's average refinement (see `averageProgress`). */
  averagePercent: number
  /** The type-1 enhancement set reached (全身+N), or null. */
  bodyTier: SuitTier | null
  /** The type-2 refinement set reached, or null. */
  refineTier: SuitTier | null
  suitScores: SuitScore[]
  /** The suit that scores: the player's pick, else the best-scoring live one. */
  chosenSuit: SuitScore | null
  /** 基础, 强化 (the pieces' own part, then with both whole-body sets), 词条 and 套装. */
  totals: { base: number; pieces: number; enhance: number; reforge: number; suit: number; total: number }
}

/**
 * The loadout as the rating sees it: the stored draft, one piece per scored
 * slot, checked against the dataset and the pathway, then scored. A slot the
 * draft does not know starts empty; a weapon the pathway cannot wear is shown
 * empty but kept stored.
 *
 * The four parts are the game's: 基础 is the items' own Marks; 强化 the pieces'
 * refinement scores plus both whole-loadout sets (全身+N and the average
 * refinement set), which belong to no one piece; 词条 the reforge scores,
 * affixes and bonus together; and 套装 the one suit in effect — only one can be
 * active in game, so the player's pick counts and the best-scoring one stands
 * in until they pick.
 */
export function evaluateLoadout(
  equipment: Equipment,
  graces: Grace[],
  draft: Omit<EquipmentDraft, 'batch'>,
  professionId: number | null,
): Loadout {
  const competitive = equipment.mode === 'pvp'
  const pieces = scoredSlots(equipment, graces).map((slot) => {
    const stored = draft.pieces.find(piece => piece.slot === slot.id)
    if (!stored) return newPiece(slot.id)
    const itemId = competitive ? competitivePick(stored.itemId, draft.pvpItems?.[slot.id]) : stored.itemId
    return sanitizePiece(equipment, { ...stored, itemId }, professionId, draft.fifthAffixes?.[slot.id])
  })
  const results = pieces.map((piece) => evaluatePiece(equipment, graces, piece))
  const averagePercent = averageProgress(results)
  const items = results.map((result) => result.item)
  const suitScores = activeSuits(equipment, items).map((entry) => ({ ...entry, ...suitScoreFor(equipment, entry.suit, items) }))
  const bestSuit = suitScores.reduce<SuitScore | null>((best, entry) => (best === null || entry.total > best.total ? entry : best), null)
  const suitChoice = competitive ? competitivePick(draft.suitChoice, draft.pvpSuitChoice) : draft.suitChoice
  const chosenSuit = suitScores.find((entry) => entry.suit.id === suitChoice) ?? bestSuit
  const bodyTier = wholeBodyTier(equipment, pieces.map((piece) => piece.enhanceStage))
  const refineTier = suitTierFor(equipment, 2, averagePercent)
  const sums = results.reduce(
    (sum, r) => ({ base: sum.base + r.baseScore, pieces: sum.pieces + r.enhanceScore, reforge: sum.reforge + r.reforgeScore }),
    { base: 0, pieces: 0, reforge: 0 },
  )
  const suit = chosenSuit?.total ?? 0
  const enhance = sums.pieces + (bodyTier?.mark ?? 0) + (refineTier?.mark ?? 0)
  return {
    pieces,
    results,
    averagePercent,
    bodyTier,
    refineTier,
    suitScores,
    chosenSuit,
    totals: { ...sums, enhance, suit, total: sums.base + enhance + sums.reforge + suit },
  }
}
