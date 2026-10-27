import { useMemo, useState } from 'react'
import { Input, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@gamemap/ui'
import { useTranslation } from 'react-i18next'

import PickerModal, { IconTile, type PickerOption } from '@/features/equipment/PickerModal'
import type { Fellow, FellowRelation, HistoryResearchRank } from '@/features/fellows/data'
import {
  activeAttributes,
  carriedPuppetSkill,
  clampSlots,
  clampStage,
  evaluatePuppets,
  hasMarks,
  clampSkillLevel,
  historyRankFor,
  puppetSkillScore,
  talentMark,
  type ActiveAttribute,
  type BondsDraft,
  type PuppetsResult,
} from '@/features/score/bonds'
import { FormulaHint } from '@/features/score/FormulaHint'
import { SkillLevelField } from '@/features/score/SkillLevelField'
import type { GenusResult, Rating } from '@/features/score/data'
import FellowSkillCalculator from '@/features/score/FellowSkillSection'
import { relationResearchPoints, relationTier, relationTierName, starMap } from '@/features/score/fellowSkill'
import { GroupSection } from '@/features/score/GroupSection'
import { portraitUrl, skillIconUrl, type PartnerScoring, type SecretPartner } from '@/features/secretpartners/data'
import { TYPE } from '@/lib/typography'

/** The client's module keys for the two items this section derives. */
export const PUPPET_GAIN_MODULE = 'Bonds_PartnerGain'
export const PUPPET_SKILL_MODULE = 'Bonds_PartnerSkill'
export const HISTORY_MODULE = 'Bonds_FellowGain'
export const FELLOW_SKILL_MODULE = 'Bonds_FellowSkill'

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--arkive-nav-accent)]'
const NUMBER_CLASS = 'h-9 border-border bg-background text-sm tabular-nums shadow-none focus-visible:ring-[color:var(--arkive-nav-accent)]'
const LABEL_CLASS = `mb-0.5 block ${TYPE.label}`

export type BondsData = {
  partners: SecretPartner[] | null
  scoring: PartnerScoring | null
  ranks: HistoryResearchRank[] | null
  fellows: Fellow[] | null
  relations: FellowRelation[] | null
  /** The highest skill level the chosen role and divinity level allow; null until the rating loads. */
  skillCap: number | null
  /** Skill levels relics add on top of the shared level; shown, never scored. */
  relicSkillBonus: number
}

/**
 * The 非凡人物 group: all four items derived.
 *
 * Each comes with a calculator under its row and shows the figure it produced.
 * 秘偶属性 and 秘偶技能 share one lineup, drawn under 秘偶属性; 人脉技能 has its own
 * roster of connections and stars. The two skill items follow formulas fitted
 * to in-game readings rather than client code. The derived scores
 * are computed by the page (they feed the same `evaluate` as everything else)
 * and arrive here already inside `group`.
 */
export default function BondsSection({
  group,
  rating,
  data,
  draft,
  setDraft,
}: {
  group: GenusResult
  rating: Rating
  data: BondsData
  draft: BondsDraft
  setDraft: (update: (prev: BondsDraft) => BondsDraft) => void
}) {
  const { t } = useTranslation()

  return (
    <GroupSection
      group={group}
      rating={rating}
      present={(item) => {
        // The puppet items come from one lineup and the connection items from
        // one roster, so each pair is one card with one detail.
        if (item.species.module === PUPPET_GAIN_MODULE || item.species.module === PUPPET_SKILL_MODULE) {
          return {
            kind: 'derived',
            shared: 'puppets',
            calculator:
              data.partners && data.scoring ? (
                <div className="space-y-3">
                  <PuppetLineup partners={data.partners} scoring={data.scoring} skillCap={data.skillCap} relicSkillBonus={data.relicSkillBonus} draft={draft} setDraft={setDraft} />
                  <PuppetSkillSummary partners={data.partners} scoring={data.scoring} draft={draft} />
                </div>
              ) : (
                <p className={TYPE.body}>{t('bonds.unavailable')}</p>
              ),
          }
        }
        if (item.species.module === FELLOW_SKILL_MODULE || item.species.module === HISTORY_MODULE) {
          return {
            kind: 'derived',
            shared: 'fellows',
            calculator:
              data.fellows && data.relations && data.ranks ? (
                <div className="space-y-3">
                  <FellowSkillCalculator fellows={data.fellows} relations={data.relations} skillCap={data.skillCap} relicSkillBonus={data.relicSkillBonus} draft={draft} setDraft={setDraft} />
                  <HistoryPicker ranks={data.ranks} relations={data.relations} draft={draft} setDraft={setDraft} />
                </div>
              ) : (
                <p className={TYPE.body}>{t('bonds.unavailable')}</p>
              ),
          }
        }
        return { kind: 'unsupported' }
      }}
    />
  )
}

/* ------------------------------------------------------------- puppet lineup */

type Picking = 'deploy' | 'carry' | null

/**
 * The lineup: 秘偶属性 and 秘偶技能 off one roster, the way the game's own
 * lineup screen works.
 *
 * The bar at the top holds the deploy slots (上阵) and the carried skill; a
 * slot opens a picker sorted by the score that slot is about, so choosing who
 * to deploy and whose skill to carry is a pick from a ranked list rather than a
 * mode to switch. The grid below is where levels are typed (0 means not owned);
 * clicking an icon there is a shortcut for deploy only, so one click never has
 * two meanings.
 */
function PuppetLineup({
  partners,
  scoring,
  skillCap,
  relicSkillBonus,
  draft,
  setDraft,
}: {
  partners: SecretPartner[]
  scoring: PartnerScoring
  skillCap: number | null
  relicSkillBonus: number
  draft: BondsDraft
  setDraft: (update: (prev: BondsDraft) => BondsDraft) => void
}) {
  const { t } = useTranslation()
  const [picking, setPicking] = useState<Picking>(null)
  const skillLevel = clampSkillLevel(draft.puppetSkillLevel)
  const result = useMemo(
    () => evaluatePuppets(draft.puppets, partners, scoring, draft.dominateSlots),
    [draft.puppets, draft.dominateSlots, partners, scoring],
  )
  const carried = carriedPuppetSkill(draft.puppets, partners, scoring, draft.skillPartnerId, skillLevel)
  const entries = new Map(draft.puppets.map((entry) => [entry.partnerId, entry]))
  const rows = new Map(result.rows.map((row) => [row.partner.id, row]))
  const slotsFull = result.dominated >= result.slots
  const autoCarry = !result.rows.some((row) => row.partner.id === draft.skillPartnerId)
  // Best first, so the puppets a player is likely to own lead the grid.
  const ordered = useMemo(() => [...partners].sort((a, b) => b.quality - a.quality || a.id - b.id), [partners])
  const qualities = useMemo(() => [...new Set(ordered.map((partner) => partner.quality))], [ordered])

  // Each owned puppet's attributes as if deployed, and its skill for the carry picker.
  const owned = result.rows.map((row) => {
    const stage = clampStage(row.entry.stage, scoring)
    return {
      partner: row.partner,
      deployScore: hasMarks(row.partner) ? talentMark(row.partner, stage) * scoring.inDominateRate : null,
      skill: puppetSkillScore(row.partner, stage, skillLevel),
    }
  })

  const update = (partnerId: number, patch: Partial<{ stage: number; dominated: boolean }>) =>
    setDraft((prev) => {
      const exists = prev.puppets.some((entry) => entry.partnerId === partnerId)
      const puppets = exists
        ? prev.puppets.map((entry) => (entry.partnerId === partnerId ? { ...entry, ...patch } : entry))
        : [...prev.puppets, { partnerId, stage: 0, dominated: false, ...patch }]
      return { ...prev, puppets }
    })

  const tile = (partner: SecretPartner, className = 'size-12') => (
    <IconTile quality={partner.quality} src={partner.portrait ? portraitUrl(partner.portrait) : undefined} alt={partner.name} label={partner.name.slice(0, 1)} className={className} />
  )
  // A carried skill shows as its own icon, the portrait standing in where the dataset has none.
  const skillIcon = (partner: SecretPartner) => skillIconUrl(partner.skill.icon) ?? (partner.portrait ? portraitUrl(partner.portrait) : undefined)

  const deployOptions: PickerOption[] = owned
    .filter((row) => !(entries.get(row.partner.id)?.dominated ?? false))
    .sort((a, b) => (b.deployScore ?? -1) - (a.deployScore ?? -1))
    .map((row) => ({
      id: row.partner.id,
      name: row.partner.name,
      detail: t('bonds.pickDeployDetail', { score: row.deployScore === null ? '—' : Math.round(row.deployScore).toLocaleString() }),
      quality: row.partner.quality,
      iconUrl: row.partner.portrait ? portraitUrl(row.partner.portrait) : undefined,
    }))
  const carryOptions: PickerOption[] = [...owned]
    .sort((a, b) => b.skill.score - a.skill.score || b.partner.quality - a.partner.quality)
    .map((row) => ({
      id: row.partner.id,
      name: `${row.partner.name} · ${row.partner.skill.name}`,
      detail: t('bonds.pickCarryDetail', { tier: row.skill.tier, score: row.skill.score.toLocaleString() }) + (row.skill.estimated ? '*' : ''),
      quality: row.partner.quality,
      iconUrl: skillIcon(row.partner),
      keywords: row.partner.skill.name,
    }))

  // One click fills the slots with the owned puppets worth most deployed, and stands the rest down.
  const deployBest = () => {
    const best = new Set(
      owned
        .filter((row) => row.deployScore !== null)
        .sort((a, b) => (b.deployScore ?? 0) - (a.deployScore ?? 0) || b.partner.quality - a.partner.quality)
        .slice(0, result.slots)
        .map((row) => row.partner.id),
    )
    setDraft((prev) => ({ ...prev, puppets: prev.puppets.map((entry) => ({ ...entry, dominated: best.has(entry.partnerId) })) }))
  }

  const deployed = result.rows.filter((row) => row.dominated)
  const emptySlots = Math.max(0, result.slots - deployed.length)

  return (
    <TooltipProvider delayDuration={150}>
    <div className="space-y-3" data-testid="bonds-puppets">
      {/* The shared skill level on a line of its own, above the lineup it scores. */}
      <SkillLevelField value={skillLevel} cap={skillCap} relicBonus={relicSkillBonus} testId="bonds-skill-level"
        onChange={(level) => setDraft((prev) => ({ ...prev, puppetSkillLevel: level }))} />

      {/* The lineup bar. */}
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3 rounded-md border border-border p-2" data-testid="bonds-lineup">
        <div className="min-w-0">
          <div className="mb-0.5 flex items-center gap-2">
            <span className={TYPE.label} data-testid="bonds-dominated">
              {t('bonds.dominated', { used: result.dominated, slots: result.slots })}
            </span>
            <button
              type="button"
              disabled={owned.length === 0 || result.slots === 0}
              onClick={deployBest}
              className={`inline-flex h-6 items-center rounded border border-border px-1.5 text-xs text-muted-foreground transition-colors hover:border-[color:var(--arkive-nav-accent)] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`}
              data-testid="bonds-deploy-best"
            >
              {t('bonds.deployBest')}
            </button>
          </div>
          <ul className="flex flex-wrap gap-2">
            {deployed.map((row) => (
              <li key={row.partner.id} className="relative" data-testid={`bonds-slot-${row.partner.id}`}>
                <div title={row.partner.name}>{tile(row.partner)}</div>
                <button
                  type="button"
                  aria-label={t('bonds.undeploy', { name: row.partner.name })}
                  onClick={() => update(row.partner.id, { dominated: false })}
                  className={`absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full border border-border bg-background text-xs text-muted-foreground hover:text-foreground ${FOCUS}`}
                  data-testid={`bonds-undeploy-${row.partner.id}`}
                >
                  ✕
                </button>
              </li>
            ))}
            {Array.from({ length: emptySlots }, (_, index) => (
              <li key={`empty-${index}`}>
                <button
                  type="button"
                  disabled={deployOptions.length === 0}
                  onClick={() => setPicking('deploy')}
                  aria-label={t('bonds.addDeploy')}
                  title={t('bonds.addDeploy')}
                  className={`flex size-12 items-center justify-center rounded border border-dashed border-border text-lg text-muted-foreground transition hover:border-[color:var(--arkive-nav-accent)] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`}
                  data-testid="bonds-slot-empty"
                >
                  +
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="min-w-0">
          <span className={LABEL_CLASS}>{t('bonds.skillPuppet')}</span>
          <button
            type="button"
            disabled={owned.length === 0}
            onClick={() => setPicking('carry')}
            className={`flex h-12 items-center gap-2 rounded border border-border pr-3 text-left transition hover:border-[color:var(--arkive-nav-accent)] disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`}
            data-testid="bonds-carry-slot"
          >
            {carried ? <IconTile quality={carried.partner.quality} src={skillIcon(carried.partner)} alt={carried.partner.skill.name} label={carried.partner.name.slice(0, 1)} className="size-12" /> : <span className="size-12" />}
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-foreground">
                {carried ? carried.partner.skill.name || carried.partner.name : t('bonds.skillNone')}
              </span>
              <span className="block text-xs text-muted-foreground">
                {carried
                  ? `${autoCarry ? `${t('bonds.skillPuppetBest')} · ` : ''}${t('bonds.pickCarryDetail', { tier: carried.result.tier, score: carried.result.score.toLocaleString() })}`
                  : ''}
              </span>
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <label className="block w-24">
            <span className={LABEL_CLASS}>{t('bonds.slots')}</span>
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={scoring.maxDominateSlots}
              value={result.slots}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, dominateSlots: clampSlots(Number(event.target.value), scoring) }))
              }
              className={NUMBER_CLASS}
              data-testid="bonds-slots"
            />
          </label>
        </div>
      </div>

      <p className={TYPE.body}>{t('bonds.gridHint', { max: scoring.maxStar })}</p>

      {/* The roster, one row per quality (red, orange, gold, purple): every
          puppet, its level, and its attribute score. */}
      {qualities.map((quality) => (
      <div key={quality} data-testid={`bonds-puppet-row-${quality}`}>
      <span className={LABEL_CLASS}>{t(`bonds.quality${quality}`, { defaultValue: String(quality) })}</span>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
        {ordered.filter((partner) => partner.quality === quality).map((partner) => {
          const entry = entries.get(partner.id)
          const row = rows.get(partner.id)
          const level = clampStage(entry?.stage ?? 0, scoring)
          const isDeployed = row?.dominated ?? false
          const isCarried = carried?.partner.id === partner.id
          // The stored flag, not the effective one: a puppet still marked
          // deployed after the slot count dropped must stay clickable so the
          // mark can be cleared, rather than lurking until a slot frees up.
          const stored = entry?.dominated ?? false
          const canDeploy = level >= 1 && (stored || !slotsFull)
          return (
            <li key={partner.id} className="flex min-w-0 flex-col items-center gap-1" data-testid={`bonds-puppet-${partner.id}`}>
              <Tooltip>
              <TooltipTrigger asChild>
              {/* A span carries the tooltip, so a puppet that cannot be deployed right now still shows its scores. */}
              <span className={`inline-flex ${canDeploy ? '' : 'cursor-not-allowed'}`}>
              <button
                type="button"
                disabled={!canDeploy}
                onClick={() => update(partner.id, { dominated: !stored })}
                className={`relative rounded-md p-0.5 transition ${FOCUS} ${isDeployed ? 'ring-2 ring-[color:var(--arkive-nav-accent)]' : stored ? 'ring-2 ring-border' : ''} ${level < 1 ? 'opacity-40 grayscale' : ''} disabled:pointer-events-none`}
                data-testid={`bonds-dominate-${partner.id}`}
                data-deployed={stored || undefined}
              >
                {tile(partner, 'size-16')}
                {isDeployed ? (
                  <span className="absolute -right-1 -top-1 rounded bg-primary px-1 text-xs font-semibold text-primary-foreground">
                    {t('bonds.dominate')}
                  </span>
                ) : null}
                {isCarried ? (
                  <span className="absolute -bottom-1 -left-1 rounded bg-secondary px-1 text-xs font-semibold text-secondary-foreground" data-testid={`bonds-carried-${partner.id}`}>
                    {t('bonds.skillCarried')}
                  </span>
                ) : null}
              </button>
              </span>
              </TooltipTrigger>
              <TooltipContent className="text-xs" data-testid={`bonds-puppet-tip-${partner.id}`}>
                <PuppetScores partner={partner} level={level} skillLevel={skillLevel} scoring={scoring} />
              </TooltipContent>
              </Tooltip>
              <span className="w-full truncate text-center text-xs text-muted-foreground">{partner.name}</span>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={scoring.maxStar}
                value={level}
                aria-label={t('bonds.levelFor', { name: partner.name })}
                onChange={(event) => {
                  const next = clampStage(Number(event.target.value), scoring)
                  if (next < 1) {
                    update(partner.id, { stage: 0, dominated: false })
                    setDraft((prev) => (prev.skillPartnerId === partner.id ? { ...prev, skillPartnerId: null } : prev))
                  } else update(partner.id, { stage: next })
                }}
                className="h-7 w-16 border-border bg-background px-1 text-center text-xs tabular-nums shadow-none"
                data-testid={`bonds-stage-${partner.id}`}
              />
            </li>
          )
        })}
      </ul>
      </div>
      ))}

      <div className="flex items-center gap-1 text-xs text-muted-foreground">
        {t('bonds.formulaLabel')}
        <FormulaHint testId="bonds-formula">{t('bonds.formula', { inRate: scoring.inDominateRate, outRate: scoring.nonDominateRate })}</FormulaHint>
      </div>

      <ActiveAttributes result={result} scoring={scoring} />

      <PickerModal
        open={picking === 'deploy'}
        onOpenChange={(open) => setPicking(open ? 'deploy' : null)}
        title={t('bonds.pickDeployTitle')}
        options={deployOptions}
        selectedId={null}
        onSelect={(id) => update(id, { dominated: true })}
        testIdPrefix="bonds-pick-deploy"
      />
      <PickerModal
        open={picking === 'carry'}
        onOpenChange={(open) => setPicking(open ? 'carry' : null)}
        title={t('bonds.pickCarryTitle')}
        options={carryOptions}
        selectedId={autoCarry ? null : (draft.skillPartnerId ?? null)}
        onSelect={(id) => setDraft((prev) => ({ ...prev, skillPartnerId: id }))}
        testIdPrefix="bonds-pick-carry"
        footer={
          <button
            type="button"
            aria-pressed={autoCarry}
            onClick={() => {
              setDraft((prev) => ({ ...prev, skillPartnerId: null }))
              setPicking(null)
            }}
            className={`h-9 w-full rounded-md border text-sm transition ${FOCUS} ${autoCarry ? 'border-[color:var(--arkive-nav-accent)] text-foreground' : 'border-border text-muted-foreground'}`}
            data-testid="bonds-skill-best"
          >
            {t('bonds.skillPuppetBest')}
          </button>
        }
      />
    </div>
    </TooltipProvider>
  )
}

/**
 * What one puppet is worth at its level, as the roster's tooltip shows it: its
 * attributes deployed and not, and its skill if carried. A puppet without Marks
 * has no attribute score to give.
 */
function PuppetScores({ partner, level, skillLevel, scoring }: {
  partner: SecretPartner; level: number; skillLevel: number; scoring: PartnerScoring
}) {
  const { t } = useTranslation()
  const owned = level >= 1
  const mark = owned && hasMarks(partner) ? talentMark(partner, level) : null
  const attribute = (rate: number) => (mark === null ? '—' : Math.round(mark * rate).toLocaleString())
  const skill = owned ? puppetSkillScore(partner, level, skillLevel) : null
  return (
    <dl className="space-y-0.5 tabular-nums">
      <div className="font-semibold">{partner.name}</div>
      {owned ? null : <div className="text-muted-foreground">{t('bonds.notOwned')}</div>}
      <div className="flex justify-between gap-4"><dt>{t('bonds.tipDeployed')}</dt><dd>{attribute(scoring.inDominateRate)}</dd></div>
      <div className="flex justify-between gap-4"><dt>{t('bonds.tipReserve')}</dt><dd>{attribute(scoring.nonDominateRate)}</dd></div>
      <div className="flex justify-between gap-4">
        <dt>{t('bonds.tipSkill')}</dt>
        <dd>{skill ? `${skill.score.toLocaleString()}${skill.estimated ? '*' : ''}` : '—'}</dd>
      </div>
    </dl>
  )
}

function formatTotal(attribute: ActiveAttribute) {
  return attribute.format === 'percent'
    ? `${Number((attribute.value * 100).toFixed(2))}%`
    : Number(attribute.value.toFixed(2)).toLocaleString()
}

/** Every attribute the owned puppets grant right now, summed. */
function ActiveAttributes({ result, scoring }: { result: PuppetsResult; scoring: PartnerScoring }) {
  const { t } = useTranslation()
  const totals = useMemo(() => activeAttributes(result, scoring), [result, scoring])
  return (
    <div className="border-t border-border pt-2" data-testid="bonds-attributes">
      <span className={LABEL_CLASS}>{t('bonds.activeAttributes')}</span>
      {totals.length === 0 ? (
        <p className={TYPE.body}>{t('bonds.activeAttributesNone')}</p>
      ) : (
        <dl className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-x-4 gap-y-1">
          {totals.map((attribute) => (
            <div key={attribute.key} className="flex min-w-0 items-baseline justify-between gap-2" data-testid={`bonds-attribute-${attribute.key}`}>
              <dt className="truncate text-sm text-muted-foreground" title={t('bonds.activeAttributeSources', { count: attribute.sources })}>
                {attribute.name}
              </dt>
              <dd className="text-sm font-medium tabular-nums text-foreground">+{formatTotal(attribute)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

/* -------------------------------------------------------------- puppet skill */

/**
 * The 秘偶技能 row's explanation. The carried puppet is chosen in the lineup
 * under 秘偶属性, so this only says what it scored and why.
 */
function PuppetSkillSummary({
  partners,
  scoring,
  draft,
}: {
  partners: SecretPartner[]
  scoring: PartnerScoring
  draft: BondsDraft
}) {
  const { t } = useTranslation()
  const carried = carriedPuppetSkill(draft.puppets, partners, scoring, draft.skillPartnerId, draft.puppetSkillLevel)
  const nextTier = carried
    ? carried.partner.upgrades.find((upgrade) => upgrade.tier === carried.result.tier + 1)
    : undefined
  return (
    <div className="space-y-1" data-testid="bonds-puppet-skill">
      {carried ? (
        <p className={TYPE.body}>
          {t('bonds.skillTier', { name: carried.partner.name, tier: carried.result.tier })}
          {nextTier ? ` ${t('bonds.skillNextTier', { level: nextTier.requiredStage })}` : ''}
          {carried.result.estimated ? ` ${t('bonds.skillEstimated')}` : ''}
        </p>
      ) : (
        <p className={TYPE.body}>{t('bonds.skillNone')}</p>
      )}
      <div className="flex items-center gap-1">
        <p className={TYPE.body}>{t('bonds.skillFromLineup')}</p>
        <FormulaHint testId="bonds-skill-formula">{t('bonds.skillFormula')}</FormulaHint>
      </div>
    </div>
  )
}

/* ----------------------------------------------------------------- history */

function HistoryPicker({
  ranks,
  relations,
  draft,
}: {
  ranks: HistoryResearchRank[]
  relations: FellowRelation[]
  draft: BondsDraft
  setDraft: (update: (prev: BondsDraft) => BondsDraft) => void
}) {
  const { t } = useTranslation()
  // Nothing is picked here: the rank follows from the relations' tiers, which
  // follow from the connection stars set in the roster above.
  const stars = starMap(draft.fellows ?? [])
  const total = relationResearchPoints(relations, stars)
  const current = historyRankFor(ranks, total)
  const next = [...ranks].sort((a, b) => a.score - b.score).find((rank) => rank.score > total)
  // Every relation formed so far, with its tier and the research it has paid.
  const formed = relations
    .map((relation) => {
      const tier = relationTier(relation, stars)
      const rewards = relation.researchRewards ?? []
      return {
        relation,
        tier,
        tierName: relationTierName(relation, tier),
        points: rewards.filter((reward) => reward.grade < tier).reduce((sum, reward) => sum + reward.value, 0),
      }
    })
    .filter((entry) => entry.tier >= 1)
    .sort((a, b) => b.points - a.points || a.relation.order - b.relation.order)

  return (
    <div className="space-y-2" data-testid="bonds-history">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm" data-testid="bonds-research-total">
        <span className={TYPE.label}>{t('bonds.rank')}</span>
        <span className="font-semibold text-foreground">{current ? current.name : t('bonds.rankNone')}</span>
        <span className="tabular-nums text-muted-foreground">{t('bonds.researchNow', { points: total.toLocaleString() })}</span>
        {next ? (
          <>
            <span className={TYPE.label}>{t('bonds.rankNextLabel')}</span>
            <span className="font-semibold text-foreground">{next.name}</span>
            <span className="tabular-nums text-muted-foreground">{t('bonds.rankNextPoints', { points: next.score.toLocaleString() })}</span>
          </>
        ) : (
          <span className="text-xs text-muted-foreground">{t('bonds.rankTop')}</span>
        )}
      </p>
      {formed.length > 0 ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-1.5" data-testid="bonds-history-relations">
          {formed.map((entry) => (
            <li key={entry.relation.id} className="rounded-md border border-border bg-background px-2 py-1.5"
              data-testid={`bonds-history-relation-${entry.relation.id}`}>
              <div className="truncate text-sm font-semibold text-foreground">{entry.relation.name}</div>
              <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                <span>{entry.tierName ? t('bonds.relationTierNamed', { tier: entry.tier, name: entry.tierName }) : t('bonds.relationTier', { tier: entry.tier })}</span>
                <span className="tabular-nums">+{entry.points.toLocaleString()}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className={TYPE.body}>{t('bonds.historyNoRelations')}</p>
      )}
    </div>
  )
}
