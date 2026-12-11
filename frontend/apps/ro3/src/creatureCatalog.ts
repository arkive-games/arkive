import { fuzzyFilter } from '@gamemap/ui'
import { localizedText } from './cardCatalog'
import type { MonsterRank, MonsterRecord, PetRecord, PetStarRecord } from './creatureData'

export interface MonsterFilters {
  rank: MonsterRank | 'all'
  race: number
  element: number
  size: number
  levelMin: number
  levelMax: number
}

export function filterPets(
  pets: PetRecord[],
  query: string,
  quality: number,
  kingOnly: boolean,
): PetRecord[] {
  const baseOrder = (left: PetRecord, right: PetRecord) =>
    right.quality - left.quality || left.sort - right.sort
  const scoped = pets
    .filter((pet) => !quality || pet.quality === quality)
    .filter((pet) => !kingOnly || pet.king)
    .sort(baseOrder)
  return fuzzyFilter(
    scoped,
    query,
    (pet) => [
      { text: localizedText(pet.name), weight: 1 },
      { text: String(pet.id), weight: 0.8 },
    ],
    { tieBreak: baseOrder },
  )
}

export function filterMonsters(
  monsters: MonsterRecord[],
  query: string,
  filters: MonsterFilters,
): MonsterRecord[] {
  const score = (monster: MonsterRecord) => (
    (monster.headIcon ? 8 : 0)
    + (monster.stats ? 4 : 0)
    + (localizedText(monster.name) ? 2 : 0)
    + (monster.skills?.length ? 1 : 0)
  )
  const rankOrder = { boss: 0, mvp: 1, elite: 2, normal: 3 }
  const baseOrder = (left: MonsterRecord, right: MonsterRecord) =>
    score(right) - score(left)
    || rankOrder[left.rank ?? 'normal'] - rankOrder[right.rank ?? 'normal']
    || (left.level ?? 999) - (right.level ?? 999)
    || left.id - right.id
  const scoped = monsters
    .filter((monster) => {
      const rank = monster.rank ?? 'normal'
      if (filters.rank !== 'all' && rank !== filters.rank) return false
      if (filters.race && monster.race !== filters.race) return false
      if (filters.element && monster.element !== filters.element) return false
      if (filters.size && monster.size !== filters.size) return false
      if (monster.level === undefined && filters.levelMin > 0) return false
      if (monster.level !== undefined && (monster.level < filters.levelMin || monster.level > filters.levelMax)) return false
      return true
    })
    .sort(baseOrder)
  return fuzzyFilter(
    scoped,
    query,
    (monster) => [
      { text: localizedText(monster.name), weight: 1 },
      { text: String(monster.id), weight: 0.8 },
    ],
    { tieBreak: baseOrder },
  )
}

export function findPetStar(stars: PetStarRecord[], petId: number, star: number): PetStarRecord | null {
  return stars.find((row) => row.petId === petId && row.star === star && row.stage === 0) ?? null
}

export function petSkillIds(row: PetStarRecord | null): number[] {
  if (!row) return []
  return [...new Set([
    ...row.activeSkills,
    row.passiveMain,
    row.protectSkill,
    row.corePassiveSkill,
    ...row.assistSkill,
    ...row.stageSkill,
  ].filter((value): value is number => Boolean(value)))]
}
