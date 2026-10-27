import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { IconDatabase, IconInfoCircle } from '@tabler/icons-react'
import { Input, useDocumentTitle } from '@gamemap/ui'
import { useTranslation } from 'react-i18next'

import { ContentPage } from '@/components/ContentPage'
import EquipmentSection, { type EquipmentTotals } from '@/features/equipment/EquipmentSection'
import { loadEquipment, playableProfessions, type Equipment, type Grace } from '@/features/equipment/data'
import {
  loadFellowRelations,
  loadFellows,
  loadHistoryResearch,
  type Fellow,
  type FellowRelation,
  type HistoryResearchRank,
} from '@/features/fellows/data'
import RelicSection, { type RelicTotals } from '@/features/relics/RelicSection'
import RelicServerToggle from '@/features/relics/RelicServerToggle'
import { loadRelics, type Relics } from '@/features/relics/data'
import BondsSection, { FELLOW_SKILL_MODULE, HISTORY_MODULE, PUPPET_GAIN_MODULE, PUPPET_SKILL_MODULE, type BondsData } from '@/features/score/BondsSection'
import { carriedPuppetSkill, clampSkillLevel, evaluatePuppets, historyScore, scoringOnDay } from '@/features/score/bonds'
import { serverDay } from '@/lib/server'
import { carriedFellowSkill, relationResearchPoints, pathwaySkillScore, skillLevelCap, starMap } from '@/features/score/fellowSkill'
import {
  benchmarkAt,
  clamp,
  evaluate,
  headroom,
  loadRating,
  materialsFor,
  type GenusResult,
  type Rating,
} from '@/features/score/data'
import { GroupSection } from '@/features/score/GroupSection'
import PathwaySection, { LEVEL_MODULE, SKILL_MODULE, TALENT_MODULE } from '@/features/score/PathwaySection'
import { carryTalents, evaluateTalents, loadTalents, talentLimits, treeFor, type Talents } from '@/features/score/talents'
import { loadPartnerScoring, loadSecretPartners, type PartnerScoring, type SecretPartner } from '@/features/secretpartners/data'
import { CharacterBar } from '@/features/characters/CharacterBar'
import { CharacterProvider, useCharacter, useSection } from '@/features/characters/CharacterProvider'
import { lastCharacter } from '@/features/characters/memory'
import { useMemory } from '@gamemap/state-memory'
import { TYPE } from '@/lib/typography'

/**
 * The client's module keys for the items whose score a section derives and
 * reports upward. Keyed by module rather than species id, which is the
 * dataset's to assign.
 */
const EQUIPMENT_MODULES: Record<keyof Omit<EquipmentTotals, 'total'>, string> = {
  base: 'Equip_Basic',
  reforge: 'Equip_Word',
  enhance: 'Equip_Grow',
  suit: 'Equip_Suit',
}
const RELIC_MODULES: Record<keyof Omit<RelicTotals, 'total' | 'skillLevelBonus'>, string> = {
  assembly: 'Relics_Basic',
  resonance: 'Relics_Main',
  affix: 'Relics_Word',
}

/** `CEGenusData` ids, in the panel's order. */
const PATHWAY_GENUS = 1
const EQUIPMENT_GENUS = 2
const RELICS_GENUS = 3
const BONDS_GENUS = 4

/**
 * The score page on the local draft. A signed-in player who last edited a saved
 * character is taken back to it, unless they asked for the draft (`?draft`).
 */
export default function ScorePage() {
  const search = useSearch({ strict: false }) as { draft?: boolean }
  return (
    <CharacterProvider id={null}>
      <ReturnToLastCharacter skip={Boolean(search.draft)} />
      <ScoreView />
    </CharacterProvider>
  )
}

/** The score page on a saved character: the owner edits it, anyone else reads it. */
export function SavedScorePage() {
  const { id } = useParams({ strict: false }) as { id: string }
  // Keyed so a switch to another character starts from a clean provider.
  return (
    <CharacterProvider key={id} id={id}>
      <ScoreView />
    </CharacterProvider>
  )
}

function ReturnToLastCharacter({ skip }: { skip: boolean }) {
  const { characters } = useCharacter()
  const [last] = useMemory(lastCharacter)
  const navigate = useNavigate()
  useEffect(() => {
    if (skip || !last || !characters?.some((entry) => entry.id === last)) return
    void navigate({ to: '/score/c/$id', params: { id: last }, replace: true })
  }, [skip, last, characters, navigate])
  return null
}

function ScoreView() {
  const character = useCharacter()
  const { t } = useTranslation()
  const [rating, setRating] = useState<Rating | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [draft, setDraft] = useSection('character')
  const [bonds, setBonds] = useSection('bonds')
  const [talentState, setTalentState] = useSection('talents')
  const [equipment, setEquipment] = useState<{ equipment: Equipment; graces: Grace[] } | null>(null)
  const [relics, setRelics] = useState<Relics | null>(null)
  const [talents, setTalents] = useState<Talents | null>(null)
  const [partners, setPartners] = useState<SecretPartner[] | null>(null)
  const [rawScoring, setScoring] = useState<PartnerScoring | null>(null)
  // The day of the server, read once per visit: puppet levels open on a schedule
  // counted from launch, so the scoring the page uses is the one capped for today.
  const day = useMemo(() => serverDay(), [])
  const scoring = useMemo(() => (rawScoring ? scoringOnDay(rawScoring, Math.max(0, day - 1)) : null), [rawScoring, day])
  const [ranks, setRanks] = useState<HistoryResearchRank[] | null>(null)
  const [fellows, setFellows] = useState<Fellow[] | null>(null)
  const [relations, setRelations] = useState<FellowRelation[] | null>(null)
  // What the two self-contained calculators last reported. They own their own
  // drafts, so their figures arrive by callback rather than being recomputed
  // here; a null is "not loaded yet", which scores as nothing.
  const [equipmentTotals, setEquipmentTotals] = useState<EquipmentTotals | null>(null)
  const [relicTotals, setRelicTotals] = useState<RelicTotals | null>(null)
  const onEquipmentTotals = useCallback((totals: EquipmentTotals) => setEquipmentTotals(totals), [])
  const onRelicTotals = useCallback((totals: RelicTotals) => setRelicTotals(totals), [])
  /**
   * The skill level the given role and divinity level allow, read back off the
   * 人脉技能 max curve. Changing either level moves the shared skill level to
   * this cap, since the cap is where a player's skill level sits as the season
   * opens it; the box stays editable for anyone below it.
   */
  const capAt = (role: number, divinity: number): number | null => {
    const species = rating?.species.find((entry) => entry.module === FELLOW_SKILL_MODULE)
    if (!rating || !species) return null
    return skillLevelCap(
      benchmarkAt(species.max, clamp(role, 1, rating.maxRoleLevel), clamp(divinity, 0, rating.maxDivinityLevel), rating.maxRoleLevel),
    )
  }
  const followCap = (role: number, divinity: number) => {
    const cap = capAt(role, divinity)
    if (cap !== null) setBonds((prev) => ({ ...prev, puppetSkillLevel: cap }))
  }
  const setRoleLevel = (roleLevel: number) => {
    setDraft((prev) => ({ ...prev, roleLevel }))
    followCap(roleLevel, draft.divinityLevel)
  }
  const setDivinityLevel = (divinityLevel: number) => {
    setDraft((prev) => ({ ...prev, divinityLevel }))
    followCap(draft.roleLevel, divinityLevel)
  }
  /**
   * The character's pathway. Global, not per-section: it gates which weapons
   * exist for this character and which talent trees. Read against the dataset
   * rather than trusted: a stored pathway the data no longer offers falls back
   * to the first playable one, as does an unset one, because the page has no
   * default of its own.
   */
  const professionId = useMemo(() => {
    if (!equipment) return draft.professionId
    const playable = playableProfessions(equipment.equipment)
    return playable.some((profession) => profession.id === draft.professionId)
      ? draft.professionId
      : playable[0]?.id ?? null
  }, [draft.professionId, equipment])
  // The pathway change carries every pathway-keyed entry across: the weapon
  // swaps to its counterpart in the equipment section, and the talent points
  // move to the same positions of the new pathway's tree.
  const setProfessionId = (next: number | null) => {
    if (talents) setTalentState((prev) => carryTalents(talents, prev, professionId, next))
    setDraft((prev) => ({ ...prev, professionId: next }))
  }

  useEffect(() => {
    let live = true
    // Every section's data is loaded alongside the rating rather than gating
    // it: a section that fails to load says so in place, and the rest of the
    // page still works.
    const load = <T,>(loader: () => Promise<T>, set: (data: T) => void) =>
      void loader()
        .then((data) => {
          if (live) set(data)
        })
        .catch((cause) => console.error(cause))
    load(loadEquipment, setEquipment)
    load(loadRelics, setRelics)
    load(loadTalents, setTalents)
    load(loadSecretPartners, setPartners)
    load(loadPartnerScoring, setScoring)
    load(loadHistoryResearch, setRanks)
    load(loadFellows, setFellows)
    load(loadFellowRelations, setRelations)
    loadRating()
      .then((data) => {
        if (live) setRating(data)
      })
      .catch((cause) => {
        console.error(cause)
        if (live) setError(true)
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [])

  useDocumentTitle(`${t('score.title')} - ${t('siteTitle')}`)

  // Stored levels are clamped to the dataset's range, so a draft written under
  // a higher cap cannot push a benchmark past the curve it is read from.
  const roleLevel = rating ? clamp(draft.roleLevel, 1, rating.maxRoleLevel) : draft.roleLevel
  const divinityLevel = rating ? clamp(draft.divinityLevel, 0, rating.maxDivinityLevel) : draft.divinityLevel
  // Every item is derived from the inputs and graded by one `evaluate`, so
  // no group total needs a special case. An item the page cannot derive is
  // absent here and scores nothing.
  const scores = useMemo(() => {
    const merged: Record<string, number> = {}
    if (!rating) return merged
    const put = (module: string, value: number) => {
      const species = rating.species.find((entry) => entry.module === module)
      if (species) merged[species.id] = value
    }
    // 等级 scores exactly its expected benchmark at the chosen role and divinity
    // level — the panel shows the two equal — so it follows the level inputs
    // rather than being typed. Its expected and max curves are identical, so
    // the item always grades at 100%.
    const level = rating.species.find((entry) => entry.module === LEVEL_MODULE)
    if (level) put(LEVEL_MODULE, benchmarkAt(level.expected, roleLevel, divinityLevel, rating.maxRoleLevel))
    // The pathway skill follows the same shared skill level as the puppet and
    // connection skills; see `pathwaySkillScore` for what is fitted.
    const pathwaySkill = rating.species.find((entry) => entry.module === SKILL_MODULE)
    const fellowCurve = rating.species.find((entry) => entry.module === FELLOW_SKILL_MODULE)
    if (pathwaySkill) {
      put(SKILL_MODULE, pathwaySkillScore(
        clampSkillLevel(bonds.puppetSkillLevel),
        benchmarkAt(pathwaySkill.max, roleLevel, divinityLevel, rating.maxRoleLevel),
        fellowCurve ? skillLevelCap(benchmarkAt(fellowCurve.max, roleLevel, divinityLevel, rating.maxRoleLevel)) : null,
      ))
    }
    // Talents are scored under the limits the progression allows (see `talentLimits`).
    const talentCurve = rating.species.find((entry) => entry.module === TALENT_MODULE)
    const talentTree = talents ? treeFor(talents, professionId, talentState.treeId) : null
    const talentMax = talentCurve ? benchmarkAt(talentCurve.max, roleLevel, divinityLevel, rating.maxRoleLevel) : 0
    put(TALENT_MODULE, talentTree ? evaluateTalents(talentTree, talentState.levels, talentLimits(talentTree, talentMax)).total : 0)
    for (const [part, module] of Object.entries(EQUIPMENT_MODULES)) {
      put(module, equipmentTotals?.[part as keyof EquipmentTotals] ?? 0)
    }
    for (const [part, module] of Object.entries(RELIC_MODULES)) {
      put(module, relicTotals?.[part as keyof RelicTotals] ?? 0)
    }
    put(PUPPET_GAIN_MODULE, partners && scoring ? evaluatePuppets(bonds.puppets, partners, scoring, bonds.dominateSlots).total : 0)
    put(
      PUPPET_SKILL_MODULE,
      partners && scoring ? carriedPuppetSkill(bonds.puppets, partners, scoring, bonds.skillPartnerId, bonds.puppetSkillLevel)?.result.score ?? 0 : 0,
    )
    const research = relations ? relationResearchPoints(relations, starMap(bonds.fellows ?? [])) : 0
    put(HISTORY_MODULE, ranks ? historyScore(ranks, research) : 0)
    put(
      FELLOW_SKILL_MODULE,
      fellows && relations
        ? carriedFellowSkill(bonds.fellows ?? [], fellows, relations, bonds.fellowSkillId, bonds.fellowRelationId, clampSkillLevel(bonds.puppetSkillLevel))?.score ?? 0
        : 0,
    )
    return merged
  }, [rating, roleLevel, divinityLevel, talents, professionId, talentState, equipmentTotals, relicTotals, partners, scoring, ranks, fellows, relations, bonds])
  const result = useMemo(
    () => (rating ? evaluate(rating, roleLevel, divinityLevel, scores) : null),
    [rating, roleLevel, divinityLevel, scores],
  )
  const skillCap = capAt(roleLevel, divinityLevel)
  const talentSpecies = rating?.species.find((entry) => entry.module === TALENT_MODULE)
  const talentBenchmark = rating && talentSpecies ? benchmarkAt(talentSpecies.max, roleLevel, divinityLevel, rating.maxRoleLevel) : 0
  const relicSkillBonus = relicTotals?.skillLevelBonus ?? 0
  const bondsData: BondsData = { partners, scoring, ranks, fellows, relations, skillCap, relicSkillBonus }
  const gaps = useMemo(() => (result ? headroom(result).slice(0, 5) : []), [result])

  if (character.id && (character.status === 'missing' || (character.status === 'error' && !character.character))) {
    return (
      <ContentPage active="/score" title={t('score.title')} wide>
        <div className="space-y-2" data-testid="character-missing">
          <h1 className={TYPE.pageTitle}>{t(character.status === 'missing' ? 'characters.missingTitle' : 'characters.loadErrorTitle')}</h1>
          {character.status === 'missing' ? <p className={TYPE.body}>{t('characters.missingBody')}</p> : null}
          <Link to="/score" search={{ draft: true }} className="text-sm font-medium text-[color:var(--arkive-nav-accent)] underline-offset-2 hover:underline">
            {t('characters.backToDraft')}
          </Link>
        </div>
      </ContentPage>
    )
  }

  if (loading || character.status === 'loading') {
    return (
      <ContentPage active="/score" title={t('score.title')} wide>
        <div className="space-y-5" data-testid="score-loading">
          <div className="h-28 animate-pulse rounded-md bg-muted" />
          <div className="h-24 animate-pulse rounded-md bg-muted" />
          <div className="h-96 animate-pulse rounded-md bg-muted" />
        </div>
      </ContentPage>
    )
  }

  if (error || !rating || !result) {
    return (
      <ContentPage active="/score" title={t('score.title')} wide>
        <p className="text-sm text-muted-foreground">{t('score.loadError')}</p>
      </ContentPage>
    )
  }

  const atCap = roleLevel >= rating.maxRoleLevel
  const groupById = new Map(result.groups.map((group) => [group.genus.id, group]))
  /** A group section, or nothing if the dataset has no such group. */
  const section = (id: number, render: (group: GenusResult) => React.ReactNode) => {
    const group = groupById.get(id)
    return group ? render(group) : null
  }

  return (
    <ContentPage active="/score" title={t('score.title')} wide>
      <div data-testid="score-page" className="space-y-4">
        {/* A bar that stays in view: the title, the one switch every relic
            number depends on, and the open character. It sticks to the top of the page's own
            scroller (the shell scrolls a column, not the window), and pulls up
            over the page's top padding and restores it as its own, so it spaces
            like every other page's title and nothing shows above it once stuck.
            A phone cannot spare that much height, so there the title scrolls
            away above the bar and only the switch and the character stick. */}
        <h1 className={`${TYPE.pageTitle} md:hidden`}>{t('score.title')}</h1>
        <header className="sticky top-0 z-20 -mx-1 !mb-0 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-background px-1 pt-2 pb-2 md:-mt-[var(--arkive-content-page-top-space)] md:pt-[var(--arkive-content-page-top-space)] md:pb-4"
          data-testid="score-header">
          <h1 className={`${TYPE.pageTitle} hidden md:block`}>{t('score.title')}</h1>
          {relics ? <RelicServerToggle testId="score-relic-server" compact /> : null}
          {/* The character stays in view with the title: which one is open and
              its save state matter wherever on the page an edit is made. */}
          <div className="basis-full md:pt-2">
            <CharacterBar />
          </div>
        </header>

        {/* Read-only for someone else's character: every control below is
            disabled at once, and the setters ignore writes besides. */}
        <fieldset disabled={character.readOnly} className="m-0 min-w-0 space-y-4 border-0 p-0" data-testid="score-inputs">

        {/* Progression drives every benchmark on the page, so it sits above the
            items rather than beside them. */}
        <section
          className="grid gap-4 rounded-md border border-border bg-card p-3 sm:grid-cols-2 lg:grid-cols-[repeat(2,minmax(0,10rem))_minmax(0,13rem)_minmax(0,1fr)]"
        >
          <LevelField
            label={t('score.roleLevel')}
            hint={t('score.roleLevelHint')}
            value={roleLevel}
            min={1}
            max={rating.maxRoleLevel}
            onChange={setRoleLevel}
            testId="score-role-level"
          />
          <LevelField
            label={t('score.divinityLevel')}
            hint={atCap ? t('score.divinityHint') : t('score.divinityInactive', { level: rating.maxRoleLevel })}
            value={divinityLevel}
            min={0}
            max={rating.maxDivinityLevel}
            onChange={setDivinityLevel}
            disabled={!atCap}
            testId="score-divinity-level"
          />
          {equipment ? (
            <label className="block">
              <span className={`block ${TYPE.label}`}>{t('score.pathway')}</span>
              <select
                value={professionId ?? ''}
                onChange={(event) => setProfessionId(event.target.value === '' ? null : Number(event.target.value))}
                className="mt-0.5 h-9 w-full rounded-md border border-border bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--arkive-nav-accent)]"
                data-testid="score-pathway"
              >
                {playableProfessions(equipment.equipment).map((profession) => (
                  <option key={profession.id} value={profession.id}>
                    {profession.sequenceName} · {profession.name}
                  </option>
                ))}
              </select>
              <span className="mt-0.5 block text-xs text-muted-foreground">{t('score.pathwayHint')}</span>
            </label>
          ) : null}
          <Summary result={result} day={day} />
        </section>

        {section(PATHWAY_GENUS, (group) => (
          <PathwaySection
            key={group.genus.id}
            group={group}
            rating={rating}
            talents={talents}
            professionId={professionId}
            draft={talentState}
            setDraft={setTalentState}
            skillLevel={Math.min(clampSkillLevel(bonds.puppetSkillLevel), skillCap ?? Infinity)}
            skillCap={skillCap}
            relicSkillBonus={relicSkillBonus}
            onSkillLevel={(level) => setBonds((prev) => ({ ...prev, puppetSkillLevel: level }))}
            talentBenchmark={talentBenchmark}
          />
        ))}

        {section(EQUIPMENT_GENUS, (group) => (
          <GroupSection key={group.genus.id} group={group} rating={rating} present={() => ({ kind: 'derived' })}>
            {equipment ? (
              <EquipmentSection equipment={equipment.equipment} graces={equipment.graces} professionId={professionId} onTotals={onEquipmentTotals} />
            ) : (
              <p className={TYPE.body}>{t('score.sectionUnavailable')}</p>
            )}
          </GroupSection>
        ))}

        {section(RELICS_GENUS, (group) => (
          <GroupSection key={group.genus.id} group={group} rating={rating} present={() => ({ kind: 'derived' })}>
            {relics ? <RelicSection relics={relics} onTotals={onRelicTotals} /> : <p className={TYPE.body}>{t('score.sectionUnavailable')}</p>}
          </GroupSection>
        ))}

        {section(BONDS_GENUS, (group) => (
          <BondsSection
            key={group.genus.id}
            group={group}
            rating={rating}
            data={bondsData}
            draft={bonds}
            setDraft={setBonds}
          />
        ))}

        {gaps.length > 0 ? (
          <section className="rounded-md border border-border bg-card p-3">
            <h2 className="text-sm font-bold text-foreground">{t('score.headroom')}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">{t('score.headroomHint')}</p>
            <ol className="mt-2 space-y-1" data-testid="score-headroom">
              {gaps.map((item, index) => (
                <li key={item.species.id} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="tabular-nums text-muted-foreground">{index + 1}.</span>
                  <span className="font-medium text-foreground">{item.species.name}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {t('score.gapToExpected', { points: item.toExpected.toLocaleString() })}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {materialsFor(rating, item.species).map((m) => m.name).join(' · ')}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
          <p className="flex items-center gap-2">
            <IconDatabase className="size-4" stroke={1.8} aria-hidden />
            {t('score.dataNote')}
          </p>
          <p className="flex items-center gap-2">
            <IconInfoCircle className="size-4" stroke={1.8} aria-hidden />
            {t('score.aggregateNote')}
          </p>
        </div>
      </div>
    </ContentPage>
  )
}

function Summary({ result, day }: { result: NonNullable<ReturnType<typeof evaluate>>; day: number }) {
  const { t } = useTranslation()
  const percent = Math.round(result.percent * 100)
  return (
    <div data-testid="score-summary">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        {/* Deliberately not labelled 非凡评分 (the in-game panel's name): that
            rating is a separate server value, and nothing in the package says
            it equals this sum. The hint sits below the row rather than inside
            this cell — a third line here would bottom-align the other tiles
            against it instead of against the total. */}
        <div>
          <div className={TYPE.label}>{t('score.total')}</div>
          <div className="text-3xl font-bold tabular-nums text-foreground" data-testid="score-total">{result.score.toLocaleString()}</div>
        </div>
        <div>
          <div className={TYPE.label}>{t('score.expectedTotal')}</div>
          <div className="text-lg font-semibold tabular-nums text-muted-foreground">
            {result.expected.toLocaleString()}
          </div>
        </div>
        <div>
          <div className={TYPE.label}>{t('score.maxTotal')}</div>
          <div className="text-lg font-semibold tabular-nums text-muted-foreground">{result.max.toLocaleString()}</div>
        </div>
        <div>
          <div className={TYPE.label}>{t('score.overall')}</div>
          <div className="text-lg font-semibold tabular-nums text-foreground">{percent}%</div>
        </div>
        {day >= 1 ? (
          <div className="ml-auto text-right">
            <div className={TYPE.label}>{t('score.serverDayLabel')}</div>
            <div className="text-lg font-semibold tabular-nums text-foreground" data-testid="score-server-day">
              {t('score.serverDay', { day })}
            </div>
          </div>
        ) : null}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{t('score.totalHint')}</p>
    </div>
  )
}

function LevelField({
  label,
  hint,
  value,
  min,
  max,
  onChange,
  disabled = false,
  testId,
}: {
  label: string
  hint: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  disabled?: boolean
  testId: string
}) {
  // The field holds what was typed; the clamp lands on blur.
  //
  // Clamping on every keystroke makes a two-digit level unretypable: clearing
  // "70" snaps the box to the minimum, and the next digits append to it — type
  // "65" and you get "165", clamped straight back to 70, so the box shows the
  // value you were trying to replace. `draft` is null whenever the field is not
  // being edited, so external changes still flow in.
  const [draft, setDraft] = useState<string | null>(null)

  return (
    <label className={`block ${disabled ? 'opacity-60' : ''}`}>
      <span className={`block ${TYPE.label}`}>{label}</span>
      <Input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={draft ?? value}
        disabled={disabled}
        onChange={(event) => {
          const raw = event.target.value
          setDraft(raw)
          // An in-range value applies as you type; anything else waits for blur
          // rather than yanking the caret to a clamped number.
          const parsed = Math.trunc(Number(raw))
          if (raw !== '' && Number.isFinite(parsed) && parsed >= min && parsed <= max) onChange(parsed)
        }}
        onBlur={() => {
          if (draft !== null) onChange(clamp(Math.trunc(Number(draft)), min, max))
          setDraft(null)
        }}
        className="mt-0.5 h-9 border-border bg-background text-sm tabular-nums shadow-none focus-visible:ring-[color:var(--arkive-nav-accent)]"
        data-testid={testId}
      />
      <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>
    </label>
  )
}
