import { describe, expect, it } from 'vitest'
import { buildProfessionStages, PROFESSION_LINES, professionSnapshotReady, type ProfessionRoute } from './professionCatalog'
import content from './locales/zh-CN.json'
import type { JobSkillRow, SkillIndexEntry } from './wikiData'

const route: ProfessionRoute = {
  id: 'test-route',
  stages: [
    { professionId: 101, rank: 2, stageId: 'swordman' },
    { professionId: 101, rank: 3, stageId: 'knight' },
  ],
}

const rows: JobSkillRow[] = [
  { iID: 1, iJobLv: 1, iJobRank: 2, iProfessionID: 101, kDescData: [1100101] },
  { iID: 2, iJobLv: 5, iJobRank: 2, iProfessionID: 101, kDescData: [1100102, 1100201] },
  { iID: 3, iJobLv: 1, iJobRank: 3, iProfessionID: 101, kDescData: [1100101, 1100201, 1110101] },
]

const skills = new Map<number, SkillIndexEntry>([
  [11001, { iSkillID: 11001, iMaxLevel: 10, levels: [1100101] }],
  [11002, { iSkillID: 11002, iMaxLevel: 5, levels: [1100201] }],
  [11101, { iSkillID: 11101, iMaxLevel: 10, levels: [1110101] }],
])

describe('RO3 profession progression', () => {
  const path = [
    { ...rows[0], iID: 101201 },
    { ...rows[1], iID: 101202, iJobLv: 2, kDescData: [1100101, 1100201] },
    { ...rows[2], iID: 101301 },
    { ...rows[2], iID: 101302, iJobLv: 2, kDescData: [1100101, 1100201, 1110102] },
    { ...rows[2], iID: 102202, iJobRank: 2, iJobLv: 2, iProfessionID: 102 },
    { ...rows[2], iID: 102302, iJobLv: 2, iProfessionID: 102 },
  ]
  const jobs = { counts: { rows: path.length }, jobSkills: path }
  const makeLevels = () => new Map([...skills].map(([id, skill]) => [id, Array.from({ length: skill.iMaxLevel }, (_, i) => ({
    iID: id * 100 + i + 1, iLevel: i + 1, iSkillID: id, desc: { 'zh-CN': 'Damage' },
  }))]))

  it('requires the complete job progression even with corrected counts or replacement rows', () => {
    const ready = (jobSkills: JobSkillRow[], count = jobSkills.length) =>
      professionSnapshotReady(buildProfessionStages(route, jobSkills, skills), makeLevels(), { jobSkills, counts: { rows: count } })
    expect(ready([...path].reverse())).toBe(true)
    expect(ready(path, path.length + 1)).toBe(false)
    for (let i = 0; i < 4; i++) {
      const missing = path.filter((_, j) => i !== j)
      expect(ready(missing)).toBe(false)
      expect(ready([...missing, path[i ^ 1]])).toBe(false)
    }
    for (const change of [
      { iID: 102202 }, { iJobLv: 3 }, { kDescData: [] }, { kDescData: [1100101] },
      { kDescData: [1100101, 1100202] }, { kDescData: [1100101, 1100101, 1100201] },
    ]) {
      expect(ready(path.map(row => row === path[1] ? { ...row, ...change } : row))).toBe(false)
    }
  })

  it('waits for every stage and rejects incomplete base levels and fallback descriptions', () => {
    const stages = buildProfessionStages(route, path, skills)
    const levels = makeLevels()
    expect(professionSnapshotReady(stages, levels, jobs)).toBe(true)
    expect(professionSnapshotReady(buildProfessionStages(route, path.slice(0, 2), skills), levels, jobs)).toBe(false)
    for (const id of skills.keys()) {
      const missing = new Map(levels)
      missing.delete(id)
      expect(professionSnapshotReady(stages, missing, jobs)).toBe(false)
    }
    const last = levels.get(11101)!
    const first = last[0]
    for (const text of ['', '<color> </color>', content.wiki.loading, content.wiki.dataError, content.wiki.skillDetail.unavailable]) {
      last[0] = { ...first, desc: { 'zh-CN': text } }
      expect(professionSnapshotReady(stages, levels, jobs)).toBe(false)
    }
    last[0] = { ...first, iID: first.iID + 10 }
    expect(professionSnapshotReady(stages, levels, jobs)).toBe(false)
    last[0] = first
    last.pop()
    expect(professionSnapshotReady(stages, levels, jobs)).toBe(false)
  })

  it('classifies newly available and inherited skills at each advancement stage', () => {
    const stages = buildProfessionStages(route, rows, skills)

    expect(stages[0].newSkillCount).toBe(2)
    expect(stages[0].skills.every((skill) => !skill.inherited)).toBe(true)
    expect(stages[1].newSkillCount).toBe(1)
    expect(stages[1].skills.find((skill) => skill.skillId === 11101)?.inherited).toBe(false)
    expect(stages[1].skills.find((skill) => skill.skillId === 11001)?.inherited).toBe(true)
    expect(stages[1].skills.find((skill) => skill.skillId === 11002)?.inherited).toBe(true)
  })

  it('uses the first job level that exposes a skill as its unlock level', () => {
    const [firstStage] = buildProfessionStages(route, rows, skills)

    expect(firstStage.skills.find((skill) => skill.skillId === 11001)?.unlockLevel).toBe(1)
    expect(firstStage.skills.find((skill) => skill.skillId === 11002)?.unlockLevel).toBe(5)
    expect(firstStage.skills.find((skill) => skill.skillId === 11001)?.skill?.iMaxLevel).toBe(10)
  })

  it('keeps cross-profession advancement routes in their package-derived order', () => {
    const swordman = PROFESSION_LINES.find((line) => line.id === 'swordman')
    const judgment = swordman?.routes.find((candidate) => candidate.id === 'judgment')

    expect(judgment?.stages).toEqual([
      { professionId: 101, rank: 2, stageId: 'swordman' },
      { professionId: 111, rank: 3, stageId: 'crusader' },
      { professionId: 111, rank: 4, stageId: 'paladin' },
      { professionId: 111, rank: 5, stageId: 'royalGuard' },
    ])
  })
})
