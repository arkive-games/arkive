import type { JobSkillDocument, JobSkillRow, SkillIndexEntry, SkillLevelRow } from './wikiData'
import { resourceUrl } from './lib/urls'
import content from './locales/zh-CN.json'

/** Stage id to the file name of its emblem, where the two differ in spelling. */
const STAGE_ICON_SLUGS: Record<string, string> = {
  swordman: 'swordman',
  knight: 'knight',
  lordKnight: 'lordknight',
  runeKnight: 'runeknight',
  crusader: 'crusader',
  paladin: 'paladin',
  royalGuard: 'royalguard',
  magician: 'magician',
  wizard: 'wizard',
  highWizard: 'highwizard',
  warlock: 'warlock',
  archer: 'archer',
  hunter: 'hunter',
  sniper: 'sniper',
  ranger: 'ranger',
  acolyte: 'acolyte',
  priest: 'priest',
  highPriest: 'highpriest',
  archBishop: 'arcbeeshop',
  thief: 'thief',
  assassin: 'assassin',
  assassinCross: 'assasincross',
  guillotineCross: 'guillotinecross',
  merchant: 'merchant',
  blacksmith: 'blacksmith',
  whitesmith: 'mastersmith',
  mechanic: 'mechanic',
}

export function stageEmblem(stageId: string): string {
  return resourceUrl(`icons/jobs/emblems/${STAGE_ICON_SLUGS[stageId] ?? 'novice'}.webp`)
}

export interface ProfessionStageSource {
  professionId: number
  rank: number
  stageId: string
}

export interface ProfessionRoute {
  id: string
  stages: ProfessionStageSource[]
}

export interface ProfessionLine {
  id: string
  routes: ProfessionRoute[]
}

export interface ProfessionSkillChoice {
  skillId: number
  skill?: SkillIndexEntry
  unlockLevel: number
  inherited: boolean
}

export interface ProfessionStageData extends ProfessionStageSource {
  skills: ProfessionSkillChoice[]
  newSkillCount: number
}

// Unlocks come from the first occurrence in a cumulative job table. Missing
// that row can silently move an unlock even when every skill shard is intact.
function completeJobPath(stages: ProfessionStageData[], rows: Map<number, SkillLevelRow[]>, jobs: JobSkillDocument) {
  if (jobs.counts?.rows !== jobs.jobSkills.length) return false
  let previous = new Map<number, number>()
  for (const { professionId, rank } of stages) {
    const rankRows = jobs.jobSkills.filter(row => row.iJobRank === rank)
    const path = rankRows.filter(row => row.iProfessionID === professionId).sort((a, b) => a.iJobLv - b.iJobLv)
    // Compare with the rank-wide cap so a truncated tail cannot set its own limit.
    if (!path.length || path.length !== Math.max(...rankRows.map(row => row.iJobLv))) return false
    for (const [index, row] of path.entries()) {
      if (row.iJobLv !== index + 1 || row.iID !== professionId * 1000 + rank * 100 + row.iJobLv) return false
      const current = new Map<number, number>()
      let gained = 0
      for (const id of row.kDescData ?? []) {
        const skill = baseSkillId(id)
        const level = id % 100
        if (current.has(skill) || rows.get(skill)?.[level - 1]?.iID !== id) return false
        const before = previous.get(skill) ?? 0
        if (level < before) return false
        gained += level - before
        current.set(skill, level)
      }
      // The default path spends one point per job level and retains prior skills.
      if (gained !== 1 || [...previous.keys()].some(skill => !current.has(skill))) return false
      previous = current
    }
  }
  return true
}

// Even unselected skills affect passive badges, ordering and the default pick.
// A fulfilled shard can still lack a base level or its description.
export function professionSnapshotReady(stages: ProfessionStageData[], rows: Map<number, SkillLevelRow[]>, jobs: JobSkillDocument): boolean {
  const { loading, dataError, skillDetail } = content.wiki
  const complete = ({ inherited, skill, skillId }: ProfessionSkillChoice) => {
    if (inherited) return true
    const levels = rows.get(skillId)
    if (!skill || !levels?.length || levels.length !== skill.iMaxLevel) return false
    return levels.every((row, index) => {
      const description = row.desc?.['zh-CN']
      const text = typeof description === 'string' && description.replace(/<[^>]*>/g, '').trim()
      return row.iSkillID === skillId && row.iLevel === index + 1 && row.iID === skillId * 100 + row.iLevel
        && !!text && ![loading, dataError, skillDetail.unavailable].includes(text)
    })
  }
  return stages.length > 0 && stages.every(stage => stage.newSkillCount > 0 && stage.skills.every(complete))
    && completeJobPath(stages, rows, jobs)
}

export const PROFESSION_LINES: ProfessionLine[] = [
  {
    id: 'swordman',
    routes: [
      { id: 'blade', stages: [2, 3, 4, 5].map((rank) => ({ professionId: 101, rank, stageId: ['swordman', 'knight', 'lordKnight', 'runeKnight'][rank - 2] })) },
      { id: 'spear', stages: [2, 3, 4, 5].map((rank) => ({ professionId: 103, rank, stageId: ['swordman', 'knight', 'lordKnight', 'runeKnight'][rank - 2] })) },
      { id: 'judgment', stages: [
        { professionId: 101, rank: 2, stageId: 'swordman' },
        { professionId: 111, rank: 3, stageId: 'crusader' },
        { professionId: 111, rank: 4, stageId: 'paladin' },
        { professionId: 111, rank: 5, stageId: 'royalGuard' },
      ] },
      { id: 'guardian', stages: [
        { professionId: 101, rank: 2, stageId: 'swordman' },
        { professionId: 112, rank: 3, stageId: 'crusader' },
        { professionId: 112, rank: 4, stageId: 'paladin' },
        { professionId: 112, rank: 5, stageId: 'royalGuard' },
      ] },
    ],
  },
  {
    id: 'magician',
    routes: [
      { id: 'fireEarth', stages: [
        { professionId: 201, rank: 2, stageId: 'magician' },
        { professionId: 201, rank: 3, stageId: 'wizard' },
        { professionId: 201, rank: 4, stageId: 'highWizard' },
        { professionId: 204, rank: 5, stageId: 'warlock' },
      ] },
      { id: 'iceLightning', stages: [
        { professionId: 202, rank: 2, stageId: 'magician' },
        { professionId: 202, rank: 3, stageId: 'wizard' },
        { professionId: 202, rank: 4, stageId: 'highWizard' },
        { professionId: 204, rank: 5, stageId: 'warlock' },
      ] },
      { id: 'psychic', stages: [2, 3, 4, 5].map((rank) => ({ professionId: 203, rank, stageId: ['magician', 'wizard', 'highWizard', 'warlock'][rank - 2] })) },
    ],
  },
  {
    id: 'archer',
    routes: [
      { id: 'marksman', stages: [2, 3, 4, 5].map((rank) => ({ professionId: 303, rank, stageId: ['archer', 'hunter', 'sniper', 'ranger'][rank - 2] })) },
      { id: 'wolf', stages: [2, 3, 4, 5].map((rank) => ({ professionId: 304, rank, stageId: ['archer', 'hunter', 'sniper', 'ranger'][rank - 2] })) },
    ],
  },
  {
    id: 'acolyte',
    routes: [
      { id: 'support', stages: [2, 3, 4, 5].map((rank) => ({ professionId: 401, rank, stageId: ['acolyte', 'priest', 'highPriest', 'archBishop'][rank - 2] })) },
      { id: 'exorcism', stages: [2, 3, 4, 5].map((rank) => ({ professionId: 402, rank, stageId: ['acolyte', 'priest', 'highPriest', 'archBishop'][rank - 2] })) },
    ],
  },
  {
    id: 'thief',
    routes: [
      { id: 'cross', stages: [2, 3, 4, 5].map((rank) => ({ professionId: 506, rank, stageId: ['thief', 'assassin', 'assassinCross', 'guillotineCross'][rank - 2] })) },
      { id: 'shadow', stages: [2, 3, 4, 5].map((rank) => ({ professionId: 507, rank, stageId: ['thief', 'assassin', 'assassinCross', 'guillotineCross'][rank - 2] })) },
    ],
  },
  {
    id: 'merchant',
    routes: [
      { id: 'artillery', stages: [2, 3, 4, 5].map((rank) => ({ professionId: 602, rank, stageId: ['merchant', 'blacksmith', 'whitesmith', 'mechanic'][rank - 2] })) },
      { id: 'axe', stages: [2, 3, 4, 5].map((rank) => ({ professionId: 603, rank, stageId: ['merchant', 'blacksmith', 'whitesmith', 'mechanic'][rank - 2] })) },
    ],
  },
]

function baseSkillId(levelSkillId: number): number {
  return Math.trunc(levelSkillId / 100)
}

function stageSkillLevels(source: ProfessionStageSource, rows: JobSkillRow[]): Map<number, number> {
  const result = new Map<number, number>()
  rows
    .filter((row) => row.iProfessionID === source.professionId && row.iJobRank === source.rank)
    .sort((left, right) => left.iJobLv - right.iJobLv)
    .forEach((row) => {
      row.kDescData?.forEach((levelSkillId) => {
        const skillId = baseSkillId(levelSkillId)
        if (skillId > 0 && !result.has(skillId)) result.set(skillId, row.iJobLv)
      })
    })
  return result
}

export function buildProfessionStages(
  route: ProfessionRoute,
  rows: JobSkillRow[],
  skillIndex: Map<number, SkillIndexEntry>,
): ProfessionStageData[] {
  let previousSkillIds = new Set<number>()
  return route.stages.map((source) => {
    const levels = stageSkillLevels(source, rows)
    const skills = [...levels.entries()]
      .map(([skillId, unlockLevel]) => ({
        skillId,
        skill: skillIndex.get(skillId),
        unlockLevel,
        inherited: previousSkillIds.has(skillId),
      }))
      .sort((left, right) => Number(left.inherited) - Number(right.inherited)
        || left.unlockLevel - right.unlockLevel
        || left.skillId - right.skillId)
    const result = {
      ...source,
      skills,
      newSkillCount: skills.filter((skill) => !skill.inherited).length,
    }
    previousSkillIds = new Set(skills.map((skill) => skill.skillId))
    return result
  })
}
