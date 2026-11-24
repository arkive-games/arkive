import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { BarChart3, ChevronDown, ChevronLeft, Flame, Layers, PawPrint, Shield, Star, Zap } from 'lucide-react'
import { cn } from '@gamemap/ui'
import content from '../locales/zh-CN.json'
import { localizedText } from '../cardCatalog'
import { buildCardArt } from '../lib/buildCardArt'
import { BUILD_SLOTS, careerJobs, careerRoot, careerTalentEffects, equipmentAllowed, slotAllows, type BuildSlotKey } from '../lib/buildRules'
import { affixOptions, allowedEquipment, cardEffect, jobEmblem, rootBranches, rootEmblem, rootTint, ROOTS, ruleSet, skillPool, socketCount, soulSubOptions, normalAffixLimit, specialAffixLimit, talentChoices, talentInfo, type ManualData } from '../lib/buildView'
import type { PlannerBuild, PlannerEquipment } from '../lib/plannerModel'
import { qualityLabel } from '../lib/quality'
import { Block, InfoHead, Picker, SelectionScope, Stats, TileBlock, type TileSpec } from './BuildBlocks'
import { AffixEditor, SoulAffixEditor } from './BuildAffixes'

const m = content.builds.manual
const t = content.builds.editor
const EMPTY_SLOT = { id: 0, normal: [], special: [], cards: [] }

/** A dropdown that closes on an outside click or Escape. */
function Dropdown({ button, className, menuClass, children }: { button: (open: boolean, toggle: () => void) => ReactNode; className?: string; menuClass?: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  return <div ref={root} className={cn('bm-dd', className)}>
    {button(open, () => setOpen(v => !v))}
    {open ? <div className={cn('bm-ddmenu', menuClass)}>{children(() => setOpen(false))}</div> : null}
  </div>
}

export function BuildEditor({ draft, data, plans, error, onChange, onSave, onOpen, onBack, backLabel, busy = false, onPublish, publishLabel }: {
  draft: PlannerBuild
  data: ManualData | null
  plans: PlannerBuild[]
  dirty: boolean
  error: string
  onChange: (patch: Partial<PlannerBuild>) => void
  onSave: () => void
  onOpen: (build: PlannerBuild) => void
  onBack: () => void
  backLabel: string
  busy?: boolean
  cloudStatus?: string
  onPublish?: () => void
  publishLabel?: string
}) {
  const rules = ruleSet(data, draft.rulesVariant)
  const root = careerRoot(draft.jobId)
  const job = rules?.jobs.find(j => j.id === draft.jobId)
  const branch = rules?.branches.find(b => b.id === draft.branchId)
  const lineage = careerJobs(rules, draft.jobId)
  const equipment = data?.equipment?.equipment.equipment ?? []
  const equipmentMap = new Map(equipment.map(e => [e.iID, e]))
  const skillMap = new Map(data?.profession?.skills.skills.map(s => [s.iSkillID, s]) ?? [])
  const cardMap = new Map(data?.cards?.cards.map(c => [c.id, c]) ?? [])
  const petMap = new Map(data?.pets?.catalog.pets.map(p => [p.id, p]) ?? [])
  const soulMap = new Map(data?.souls?.souls.souls.map(s => [s.iID, s]) ?? [])
  const pool = skillPool(data, rules, draft.jobId)
  const missing = !data?.rules || !data.profession || !data.equipment || !data.cards || !data.pets || !data.talents || !data.souls

  const slotConfig = (key: BuildSlotKey): PlannerEquipment => draft.equipment.find(e => e.slot === key) ?? { slot: key, ...EMPTY_SLOT }
  const setSlot = (key: BuildSlotKey, next: Partial<PlannerEquipment>) => onChange({ equipment: draft.equipment.map(e => e.slot === key ? { ...e, ...next } : e) })
  const twoHanded = equipmentMap.get(slotConfig('main').id)?.item?.iEquipPart === 1

  /** Switch job and branch; anything the new job cannot use moves to the recovery record. */
  const changeJob = (jobId: number, branchId: number) => {
    if (jobId === draft.jobId && branchId === draft.branchId) return
    if (!draft.jobId || !rules) { onChange({ jobId, branchId }); return }
    const nextLineage = careerJobs(rules, jobId)
    const recovery = [...draft.recovery]
    const nextEquipment = draft.equipment.map(c => {
      const record = equipmentMap.get(c.id)
      if (!c.id || record && nextLineage.some(j => equipmentAllowed(record, j) && slotAllows(record, c.slot, j))) return c
      recovery.push(c)
      return { ...c, ...EMPTY_SLOT }
    })
    const valid = skillPool(data, rules, jobId)
    const removedSkills = draft.skills.filter(id => id && !valid.has(id))
    if (removedSkills.length) recovery.push({ skills: removedSkills })
    const groups = new Set(careerTalentEffects(rules, jobId).map(e => e.group))
    const nodes = data?.talents?.talents.seasonTalents.nodes ?? []
    const talents = draft.talents.filter(id => groups.has(nodes.find(n => n.iId === id)?.iLevelGroupId ?? -1))
    const removedTalents = draft.talents.filter(id => !talents.includes(id))
    if (removedTalents.length) recovery.push({ talents: removedTalents })
    const souls = draft.souls.map(s => {
      if (!s.resonance || data?.souls?.souls.resonanceActivation.some(r => nextLineage.some(j => j.id === r.iJob) && r.iJobResonanceId === s.resonance)) return s
      recovery.push({ soul: s })
      return { ...s, resonance: undefined }
    })
    onChange({ jobId, branchId, equipment: nextEquipment, skills: draft.skills.map(id => valid.has(id) ? id : 0), talents, souls, recovery })
  }

  const chooseEquipment = (key: BuildSlotKey, id: number) => {
    const previous = slotConfig(key)
    if (previous.id === id) return
    const recovery = previous.id || previous.cards.some(Boolean) ? [...draft.recovery, previous] : [...draft.recovery]
    const next = draft.equipment.map(e => e.slot === key ? { ...e, id, normal: [], special: [], cards: [] } : e)
    if (key === 'main' && equipmentMap.get(id)?.item?.iEquipPart === 1) {
      const off = next.findIndex(e => e.slot === 'off')
      if (off >= 0 && next[off].id) { recovery.push({ ...next[off] }); next[off] = { ...next[off], ...EMPTY_SLOT } }
    }
    onChange({ equipment: next, recovery })
  }
  const setCard = (key: BuildSlotKey, index: number, id: number) => {
    if (id && index >= socketCount(data, key)) return
    const current = draft.cardSlots[key] ?? []
    const cards = Array.from({ length: Math.max(current.length, index + 1) }, (_, i) => current[i] ?? 0)
    cards[index] = id
    while (cards.length && !cards[cards.length - 1]) cards.pop()
    onChange({ cardSlots: { ...draft.cardSlots, [key]: cards } })
  }
  const setSkill = (index: number, id: number) => onChange({ skills: Array.from({ length: 6 }, (_, i) => i === index ? id : draft.skills[i] ?? 0) })
  const setPet = (field: 'combat' | 'assist', index: number, id: number) => {
    const next = [...draft[field]]
    while (next.length <= index) next.push(0)
    next[index] = id
    onChange({ [field]: next })
  }
  const setSoul = (index: number, soul: PlannerBuild['souls'][number]) => {
    const next = [...draft.souls]
    while (next.length <= index) next.push({ id: 0, sub: [], marks: [] })
    next[index] = soul
    onChange({ souls: next })
  }

  const roots = ROOTS.filter(r => rules?.jobs.some(j => j.id === r.id))
  const branches = rootBranches(rules, root)
  const total = draft.attributes.reduce((sum, v) => sum + v, 0)
  const tal = talentChoices(data, rules, draft.jobId)

  const skillTiles: TileSpec[] = Array.from({ length: 6 }, (_, i) => {
    const skill = skillMap.get(draft.skills[i] ?? 0)
    return { key: String(i), label: skill?.name?.['zh-CN'] || (draft.skills[i] ? t.unknown : m.skill), icon: skill?.icon, empty: !skill, disabled: false, onRemove: draft.skills[i] ? () => setSkill(i, 0) : undefined }
  })
  const talentTiles: TileSpec[] = [
    ...draft.talents.map(id => { const info = talentInfo(data, rules, draft.jobId, id); return { key: String(id), label: info.label || t.unknown, icon: info.icon, onRemove: () => onChange({ talents: draft.talents.filter(v => v !== id) }) } }),
    { key: 'add', label: m.talent, empty: true, disabled: !job || !tal.length },
  ]
  const gearTiles: TileSpec[] = BUILD_SLOTS.map(slot => {
    const record = equipmentMap.get(slotConfig(slot.key).id)
    return {
      key: slot.key,
      label: record?.name?.['zh-CN'] ?? t.slots[slot.label],
      icon: record?.icon,
      quality: record?.item?.iQuality,
      rank: record?.iRank,
      framed: true,
      empty: !record,
      onRemove: slotConfig(slot.key).id ? () => chooseEquipment(slot.key, 0) : undefined,
      disabled: !job || slot.key === 'off' && twoHanded,
    }
  })
  const soulTiles: TileSpec[] = Array.from({ length: 5 }, (_, i) => {
    const soul = soulMap.get(draft.souls[i]?.id ?? 0)
    return { key: String(i), label: soul?.name?.['zh-CN'] ?? m.soul, icon: soul?.icon, quality: soul?.quality, empty: !soul, onRemove: draft.souls[i]?.id ? () => setSoul(i, { id: 0, sub: [], marks: [] }) : undefined }
  })
  const petSlots = [...Array.from({ length: 4 }, (_, i) => ['combat', i] as const), ...Array.from({ length: 5 }, (_, i) => ['assist', i] as const)]
  const petTiles: TileSpec[] = petSlots.map(([field, i]) => {
    const pet = petMap.get(draft[field][i] ?? 0)
    return { key: `${field}-${i}`, label: pet ? localizedText(pet.name) || t.unknown : m.pet, icon: pet?.art.head, quality: pet?.quality, empty: !pet, onRemove: draft[field][i] ? () => setPet(field, i, 0) : undefined }
  })

  return <div style={{ '--tint': rootTint(draft.jobId) } as CSSProperties}>
    <nav className="bm-crumb">
      <button type="button" className="bm-back" aria-label={m.back} onClick={onBack}><ChevronLeft aria-hidden="true" /></button>
      <button type="button" onClick={onBack}>{backLabel}</button><span>/</span><b>{draft.title || t.unnamed}</b>
    </nav>
    <header className="bm-ehead">
      <div className="bm-erow">
        <label className="bm-name"><input value={draft.title} placeholder={m.namePlaceholder} aria-label={t.name} onChange={e => onChange({ title: e.target.value })} /></label>
        <Dropdown button={(open, toggleOpen) => <button type="button" className={cn('bm-ddbtn', !root && 'nb')} aria-expanded={open} disabled={!rules} onClick={toggleOpen}>
          {root ? <img src={rootEmblem(root)} alt="" /> : null}{rules?.jobs.find(j => j.id === root)?.name ?? m.pickJob}<ChevronDown aria-hidden="true" />
        </button>}>{close => roots.map(r => {
          const first = rootBranches(rules, r.id)[0]
          return <button key={r.id} type="button" className={cn(r.id === root && 'on')} disabled={!first} onClick={() => { if (first && r.id !== root) changeJob(first.job.id, first.branch.id); close() }}>
            <img src={rootEmblem(r.id)} alt="" />{rules?.jobs.find(j => j.id === r.id)?.name}
          </button>
        })}</Dropdown>
        <Dropdown menuClass="one" button={(open, toggleOpen) => <button type="button" className="bm-ddbtn nb" aria-expanded={open} disabled={!branches.length} onClick={toggleOpen}>
          <small>{m.branch}</small>{branch?.name ?? m.pickBranch}<ChevronDown aria-hidden="true" />
        </button>}>{close => branches.map(({ job: j, branch: b }) => <button key={`${j.id}-${b.id}`} type="button" className={cn(b.id === draft.branchId && j.id === draft.jobId && 'on')} onClick={() => { changeJob(j.id, b.id); close() }}>
          <img src={jobEmblem(j.id)} alt="" />{b.name}<small>{j.name}</small>
        </button>)}</Dropdown>
        {plans.length ? <Dropdown className="bm-planpick" menuClass="one right" button={(open, toggleOpen) => <button type="button" className="bm-ddbtn nb" aria-expanded={open} onClick={toggleOpen}>
          {m.mine}<small>{m.plans.replace('{n}', String(plans.length))}</small><ChevronDown aria-hidden="true" />
        </button>}>{close => plans.map(p => <button key={p.id} type="button" className={cn(p.id === draft.id && 'on')} onClick={() => { onOpen(p); close() }}>
          <img src={jobEmblem(p.jobId)} alt="" />{p.title || t.unnamed}
        </button>)}</Dropdown> : null}
        <button type="button" className="bm-pill" disabled={busy} onClick={onSave}>{busy ? content.builds.cloud.saving : t.save}</button>
        {onPublish ? <button type="button" className="bm-pill warm" disabled={busy} onClick={onPublish}>{publishLabel ?? content.builds.cloud.publish}</button> : null}
      </div>
      <textarea className="bm-intro-ed" rows={2} value={draft.summary} placeholder={m.introPlaceholder} aria-label={m.introPlaceholder} onChange={e => onChange({ summary: e.target.value })} />
      {error ? <p className="bm-error" role="alert">{error}</p> : null}
      {missing ? <p className="bm-note">{m.loadError}</p> : null}
    </header>

    <SelectionScope key={draft.id}><div className="bm-blocks bm-compact-editor">
      <div className="bm-editor-row bm-row-primary">
      <Block icon={<BarChart3 />} title={t.attributes} actions={<><span>{m.total.replace('{n}', String(total))}</span><button type="button" className="bm-chip" onClick={() => onChange({ attributes: draft.attributes.map(() => 1) })}>{m.reset}</button></>}>
        <Stats values={draft.attributes} onChange={(i, v) => onChange({ attributes: draft.attributes.map((x, k) => k === i ? v : x) })} />
      </Block>
      <Block icon={<Zap />} title={t.skills} count={m.items.replace('{n}', String(draft.skills.filter(Boolean).length))}>
        <TileBlock tiles={skillTiles} renderInfo={i => {
          const items = data?.profession?.skills.skills.filter(s => pool.has(s.iSkillID)).map(s => ({ id: s.iSkillID, label: s.name?.['zh-CN'] || t.unknown, icon: s.icon, disabled: draft.skills.some((id, k) => k !== i && id === s.iSkillID) })) ?? []
          return job ? <Picker what={m.skill} items={items} onPick={id => setSkill(i, id)} /> : <p className="bm-note bm-slot-disabled">{m.selectJobFirst}</p>
        }} />
      </Block>
      <Block icon={<Star />} title={t.talents} count={m.items.replace('{n}', String(draft.talents.length))}>
        <TileBlock className="bm-tal" tiles={talentTiles} renderInfo={i => {
          const id = draft.talents[i]
          return <Picker key={i} talent what={m.talent} items={tal.filter(c => c.id === id || !draft.talents.includes(c.id)).map(c => ({ ...c, label: c.label || t.unknown }))} onPick={pick => onChange({ talents: id === undefined ? [...draft.talents, pick] : draft.talents.map((value, index) => index === i ? pick : value) })} />
        }} />
      </Block>
      </div>
      <div className="bm-editor-row bm-row-items">
      <Block icon={<Shield />} title={m.equipment}>
        {!job ? <p className="bm-note bm-slot-disabled">{m.selectEquipmentJobFirst}</p> : null}
        <TileBlock className="bm-gear-tiles" key={draft.id} tiles={gearTiles} renderInfo={i => {
          const slot = BUILD_SLOTS[i]
          const config = slotConfig(slot.key)
          const record = equipmentMap.get(config.id)
          const items = allowedEquipment(equipment, lineage, slot.key).map(e => ({ id: e.iID, label: `${e.name?.['zh-CN'] ?? ''} T${e.iRank ?? '-'}`, icon: e.icon, quality: e.item?.iQuality, rank: e.iRank, framed: true }))
          const affixes = record ? affixOptions(data, record) : { normal: [], special: [], fixedNormal: [], fixedSpecial: [], unavailableSpecial: 0 }
          return <div key={`${draft.id}-${slot.key}`} className="bm-equip-workspace">
            <Picker what={t.slots[slot.label]} items={items} onPick={id => chooseEquipment(slot.key, id)} />
            <aside className="bm-equipped-affixes" aria-label={m.affixPanel}>
              <h3>{m.affixPanel}</h3>
              {record ? <>
                <InfoHead name={record.name?.['zh-CN'] ?? t.unknown} quality={record.item?.iQuality} tag={`${qualityLabel(record.item?.iQuality)}${record.iRank ? ` T${record.iRank}` : ''}`} />
                {(['normal', 'special'] as const).map(kind => {
                  const fixed = kind === 'normal' ? affixes.fixedNormal : affixes.fixedSpecial
                  return affixes[kind].length || fixed.length || config[kind].length
                    ? <AffixEditor key={`${config.id}-${kind}`} title={t[kind]} selected={config[kind]} options={affixes[kind]} fixed={fixed} limit={kind === 'normal' ? normalAffixLimit(data, record) : specialAffixLimit(record)} onChange={ids => setSlot(slot.key, { [kind]: ids })} />
                    : null
                })}
                {affixes.unavailableSpecial ? <p className="bm-note">{m.specialUnavailable.replace('{count}', String(affixes.unavailableSpecial))}</p> : null}
                {!affixes.normal.length && !affixes.special.length && !affixes.fixedNormal.length && !affixes.fixedSpecial.length && !affixes.unavailableSpecial ? <p className="bm-note">{m.noEditableAffixes}</p> : null}
              </> : <p className="bm-note">{m.selectEquipmentFirst}</p>}
            </aside>
          </div>
        }} />
      </Block>
      <Block icon={<Layers />} title={m.card}>
        <div className="bm-card-sections">{BUILD_SLOTS.map(slot => {
          const ids = draft.cardSlots[slot.key] ?? []
          const capacity = socketCount(data, slot.key)
          const count = Math.max(capacity, ids.length)
          if (!count) return null
          const tiles: TileSpec[] = Array.from({ length: count }, (_, index) => {
            const card = cardMap.get(ids[index])
            return { key: `${slot.key}-${index}`, label: card ? localizedText(card.name) : ids[index] ? t.unknown : m.socketNumber.replace('{n}', String(index + 1)), icon: card ? buildCardArt(card.icon) : undefined, quality: card?.quality, framed: true, part: card?.part, empty: !ids[index], onRemove: ids[index] ? () => setCard(slot.key, index, 0) : undefined }
          })
          return <section key={slot.key} className="bm-card-section"><h3>{t.slots[slot.label]}</h3>
            {ids.length > capacity ? <p className="bm-note">{m.overLimit}</p> : null}
            <TileBlock className="bm-card-tiles" tiles={tiles} renderInfo={index => <>
              {cardMap.get(ids[index]) ? <p className="bm-note">{cardEffect(data, cardMap.get(ids[index])!)}</p> : null}
              <Picker key={`${slot.key}-${index}`} what={m.card} items={index < capacity ? (data?.cards?.cards ?? []).filter(card => card.part === slot.cardPart).map(card => ({ id: card.id, label: localizedText(card.name), icon: buildCardArt(card.icon), quality: card.quality, framed: true, part: card.part, detail: cardEffect(data, card) })) : []} onPick={id => setCard(slot.key, index, id)} />
            </>} />
          </section>
        })}</div>
      </Block>
      </div>
      <div className="bm-editor-row bm-row-secondary">
      <Block icon={<PawPrint />} title={t.pets} count={m.petCount}>
        <TileBlock tiles={petTiles} groups={[{ label: t.combat, from: 0, to: 4 }, { label: t.assist, from: 4, to: 9 }]} renderInfo={i => {
          const [field, index] = petSlots[i]
          const items = (data?.pets?.catalog.pets ?? []).filter(p => p.show).map(p => ({ id: p.id, label: localizedText(p.name) || t.unknown, icon: p.art.head, quality: p.quality, disabled: draft[field].some((id, k) => k !== index && id === p.id) }))
          return <Picker what={m.pet} items={items} onPick={id => setPet(field, index, id)} />
        }} />
      </Block>
      <Block icon={<Flame />} title={t.souls} count={m.soulCount}>
        <TileBlock key={draft.id} tiles={soulTiles} renderInfo={i => {
          const config = draft.souls[i]
          const soul = soulMap.get(config?.id ?? 0)
          const items = (data?.souls?.souls.souls ?? []).filter(s => s.name?.['zh-CN']).map(s => ({ id: s.iID, label: s.name?.['zh-CN'] ?? '', icon: s.icon, quality: s.quality }))
          return <div key={`${draft.id}-${i}`} className="bm-equip-workspace bm-soul-workspace">
            <Picker what={m.soul} items={items} onPick={id => setSoul(i, id === config?.id ? config : { id, sub: [], marks: [] })} />
            <aside className="bm-equipped-affixes" aria-label={m.soulAffixPanel}>
              <h3>{m.soulAffixPanel}</h3>
              {soul && config ? <>
                <InfoHead name={soul.name?.['zh-CN'] ?? t.unknown} quality={soul.quality} tag={qualityLabel(soul.quality)} />
                <SoulAffixEditor key={config.id} selected={config.sub} options={soulSubOptions(data, soul)} onChange={sub => setSoul(i, { ...config, sub })} />
              </> : <p className="bm-note">{m.selectSoulFirst}</p>}
            </aside>
          </div>
        }} />
      </Block>
      </div>
    </div></SelectionScope>
  </div>
}
