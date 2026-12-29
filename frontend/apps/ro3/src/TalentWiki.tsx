import { useWikiState, useWikiReady, useWikiOptional } from './wikiMemory'
import { Fragment, useEffect, useRef, useMemo, useState, type ReactNode, type RefObject } from 'react'
import { ChevronRight, GitFork, Heart, LockKeyhole, Shield, Sparkles, Star, Swords, Zap } from 'lucide-react'
import { CatalogSearchInput, cn } from '@gamemap/ui'
import { Notice } from './components/wiki'
import { HeaderAction, SidebarSub } from './components/SectionNav'
import { GameText } from './components/GameText'
import { LevelStepper } from './components/LevelStepper'
import { Badge, CostList, DetailPanel, UnderlineTab, ValueList } from './components/Board'
import { useFit, usePointer } from './components/boardHooks'
import { stageEmblem } from './professionCatalog'
import {
  BOARD_COLUMNS,
  findTalents,
  isSeasonTile,
  type TalentMatch,
  classRow,
  cumulativeCosts,
  gateBranches,
  GATE_TYPE,
  nodeLevelRows,
  OATH_TYPE,
  seasonPath,
  TALENT_LINES,
  treeLabel,
  type TalentClass,
} from './talentCatalog'
import {
  loadItemNames,
  loadTalentWikiData,
  type PatronTalentNodeRecord,
  type TalentCatalogDocument,
  type TalentLevelRecord,
  type TalentNodeRecord,
} from './wikiData'
import { resourceUrl } from './lib/urls'
import content from './locales/zh-CN.json'

type TalentData = Awaited<ReturnType<typeof loadTalentWikiData>>
type TalentMode = 'season' | 'patron'

const text = content.wiki.talents
const PATRON_COLUMNS = 4

export function TalentWiki() {
  const [data, setData] = useState<TalentData | null>(null)
  const [dataError, setDataError] = useState(false)
  useWikiReady(data !== null || dataError)
  const [itemNames, setItemNames] = useState<Map<number, string>>(() => new Map())
  const [mode, setMode] = useWikiState<TalentMode>('talents.mode', 'season')
  const [lineId, setLineId] = useWikiState('talents.line', TALENT_LINES[0].lineId)
  const [variantId, setVariantId] = useWikiOptional<number>('talents.variant', 'number')
  const line = TALENT_LINES.find((candidate) => candidate.lineId === lineId) ?? TALENT_LINES[0]
  const jobClass = line.classes.find((candidate) => candidate.jobId === variantId) ?? line.classes[0]
  const [treeId, setTreeId] = useWikiOptional<number>('talents.tree', 'number')
  const [groupId, setGroupId] = useWikiOptional<number>('talents.group', 'number')

  useEffect(() => {
    let active = true
    loadTalentWikiData()
      .then((next) => { if (active) setData(next) })
      .catch(() => { if (active) setDataError(true) })
    // Names only dress the costs up; without them the ids still read.
    loadItemNames().then((names) => { if (active) setItemNames(names) }).catch(() => {})
    return () => { active = false }
  }, [])

  const talents = data?.talents
  const trees = talents?.seasonTalents.trees ?? []
  const groups = talents?.patronTalents.groups ?? []
  const tree = trees.find((candidate) => candidate.iId === treeId) ?? trees[0]
  const group = groups.find((candidate) => candidate.iID === groupId) ?? groups[0]

  const [query, setQuery] = useWikiState(`talents.${mode}.query`, '')
  const results = useMemo(() => talents ? findTalents(talents, mode, jobClass.jobId, query, text.gate) : [],
    [talents, mode, jobClass.jobId, query])
  const scope = useRef<HTMLDivElement>(null)
  const [target, setTarget] = useState<TalentMatch>()
  function locate(hit: TalentMatch) {
    if (mode === 'season') setTreeId(hit.board)
    else setGroupId(hit.board)
    setTarget({ ...hit })
  }
  useEffect(() => {
    if (!target) return
    // Reuse the destination board's own selection, including per-tree memory.
    const tile = scope.current?.querySelector<HTMLButtonElement>(`[data-talent-id="${target.node}"]`)
    tile?.click()
    tile?.focus({ preventScroll: true })
    tile?.scrollIntoView({ block: 'nearest' })
  }, [target])

  const modeSwitch = (compact: boolean) => (
    <div role="tablist" aria-label={text.systemLabel} className="flex shrink-0 gap-0.5 rounded-full bg-muted p-0.5">
      {(['season', 'patron'] as const).map((candidate) => {
        const selected = candidate === mode
        const Icon = candidate === 'season' ? GitFork : Star
        return (
          <button
            key={candidate}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-label={compact ? text[candidate] : undefined}
            onClick={() => setMode(candidate)}
            className={cn(
              'flex h-8 items-center gap-1.5 rounded-full text-sm font-semibold transition-colors',
              compact ? 'w-9 justify-center' : 'px-3',
              selected ? 'bg-card text-[color:var(--arkive-nav-active)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon aria-hidden="true" className="size-4" />
            {compact ? null : text[candidate]}
          </button>
        )
      })}
    </div>
  )

  // The two boards are the page's sub-pages, so they sit under its sidebar entry.
  const systemList = (
    <div role="tablist" aria-label={text.systemLabel} aria-orientation="vertical" className="ro3-build-subnav my-1 ml-6 flex flex-col gap-0.5 border-l-2 border-border pl-2">
      {(['season', 'patron'] as const).map((candidate) => {
        const selected = candidate === mode
        const Icon = candidate === 'season' ? GitFork : Star
        return (
          <button
            key={candidate}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-label={text[candidate]}
            title={text[candidate]}
            onClick={() => setMode(candidate)}
            className={cn(
              'flex h-9 items-center gap-2 rounded-lg px-2 text-sm transition-colors',
              selected ? 'bg-[color:var(--arkive-filter-active)] font-bold text-[color:var(--arkive-nav-active)]' : 'font-semibold text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <Icon aria-hidden="true" className="size-4" />
            <span className="ro3-sidebar-label">{text[candidate]}</span>
          </button>
        )
      })}
    </div>
  )

  const tabs = mode === 'season'
    ? trees.map((candidate) => (
      <UnderlineTab key={candidate.iId} selected={candidate.iId === tree?.iId} onClick={() => setTreeId(candidate.iId)}>
        {treeLabel(candidate.name?.['zh-CN'] ?? String(candidate.iId))}
      </UnderlineTab>
    ))
    : groups.map((candidate) => (
      <UnderlineTab key={candidate.iID} selected={candidate.iID === group?.iID} onClick={() => setGroupId(candidate.iID)}>
        {candidate.name?.['zh-CN'] ?? candidate.iID}
      </UnderlineTab>
    ))

  return (
    <div ref={scope} className="talent-wiki flex flex-col gap-4">
      <HeaderAction>{modeSwitch(true)}</HeaderAction>
      <SidebarSub>{systemList}</SidebarSub>

      <div className="flex flex-wrap items-start gap-3">
        <div className="hidden lg:group-data-[directory-folded=true]/directory:block">{modeSwitch(false)}</div>
        {mode === 'season' ? (
        // The class is the one choice above the board: it decides every job talent behind the gates.
        <div className="w-full overflow-x-auto rounded-full bg-muted [scrollbar-width:none] md:w-fit md:max-w-full">
          <div role="group" aria-label={text.classLabel} className="flex w-max items-center gap-0.5 p-1">
            {TALENT_LINES.map((candidate) => {
              const selected = candidate.lineId === line.lineId
              const face = (
                <>
                  <img src={stageEmblem(candidate.lineId)} alt="" className="size-8 object-contain" />
                  {lineLabel(candidate.lineId)}
                </>
              )
              const look = cn(
                'flex min-h-10 shrink-0 items-center gap-1.5 rounded-full py-0 pl-1 text-sm font-semibold transition-colors',
                selected ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground',
              )
              // A line with several classes grows a tray of them off its pill:
              // smaller, lighter and behind a chevron, so they read as its children.
              if (selected && candidate.classes.length > 1) {
                return (
                  <div key={candidate.lineId} className="flex shrink-0 items-center rounded-full bg-[color:var(--arkive-filter-active)] pr-1">
                    <button type="button" aria-pressed="true" className={cn(look, 'pr-3.5')}>{face}</button>
                    <ChevronRight aria-hidden="true" className="mx-0.5 size-4 text-[color:var(--arkive-nav-active)] opacity-60" />
                    <span role="radiogroup" aria-label={text.classLabel} className="flex gap-0.5">
                      {candidate.classes.map((option) => {
                        const checked = option.jobId === jobClass.jobId
                        return (
                          <button
                            key={option.jobId}
                            type="button"
                            role="radio"
                            aria-checked={checked}
                            onClick={() => setVariantId(option.jobId)}
                            className={cn(
                              'flex h-8 items-center gap-1 rounded-full py-0 pl-0.5 pr-2.5 text-xs font-semibold transition-colors',
                              checked
                                ? 'bg-card font-bold text-[color:var(--arkive-nav-active)] shadow-[0_1px_3px_color-mix(in_srgb,var(--arkive-nav-active)_18%,transparent)]'
                                : 'text-muted-foreground hover:text-foreground',
                            )}
                          >
                            <img src={stageEmblem(option.stageId)} alt="" className="size-6 object-contain" />
                            {classLabel(option)}
                          </button>
                        )
                      })}
                    </span>
                  </div>
                )
              }
              return (
                <button
                  key={candidate.lineId}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setLineId(candidate.lineId)}
                  className={cn(look, 'pr-4')}
                >
                  {face}
                </button>
              )
            })}
          </div>
        </div>
        ) : null}
        <CatalogSearchInput className="w-full lg:ml-auto lg:max-w-[23rem]" value={query}
          onChange={event => setQuery(event.target.value)} onClear={() => setQuery('')}
          onSearch={() => { if (results.length) locate(results[0]) }}
          aria-label={text.search} placeholder={text.search} submitLabel={text.search} clearLabel={content.search.clear} />
        {talents && query.trim() && (
          <div className="flex max-h-40 w-full flex-wrap gap-1 overflow-y-auto p-1">
            {results.length ? results.map((hit, index) => (
              <button type="button" key={index} onClick={() => locate(hit)}
                className="rounded-lg bg-muted px-3 py-2 text-sm hover:bg-card focus-visible:outline-2 focus-visible:outline-ring">
                {hit.label} · {hit.name}
                {hit.position && <span className="ml-2 text-muted-foreground">
                  {text.position.replace('{row}', String(Math.ceil(hit.position / PATRON_COLUMNS)))
                    .replace('{column}', String((hit.position - 1) % PATRON_COLUMNS + 1))}
                </span>}
              </button>
            )) : <p role="status" className="text-sm text-muted-foreground">{text.noMatches}</p>}
          </div>
        )}
      </div>

      {dataError ? <Notice>{content.wiki.dataError}</Notice> : !talents ? <Notice>{content.wiki.loading}</Notice> : mode === 'season' ? (
        tree ? (
          <SeasonBoard
            talents={talents}
            treeId={tree.iId}
            tabs={tabs}
            tabsLabel={text.treeLabel}
            needLevel={tree.iNeedLevel}
            jobClass={jobClass}
            itemNames={itemNames}
          />
        ) : null
      ) : group ? (
        <PatronBoard key={group.iID} talents={talents} nodeIds={group.kTanlentPoints} tabs={tabs} tabsLabel={text.groupLabel} />
      ) : null}
    </div>
  )
}

/**
 * A board under its own tabs, with the picked node's panel beside it on wide
 * screens -- so the detail is in view on arrival -- and under it below `lg`.
 */
function BoardCard({ tabs, tabsLabel, areaRef, board, detail, needLevel }: {
  tabs: ReactNode
  tabsLabel: string
  areaRef: RefObject<HTMLDivElement | null>
  board: ReactNode
  detail: ReactNode
  /** The tree's unlock level: a fact about the whole page, so it sits beside the panel rather than on the board. */
  needLevel?: number
}) {
  return (
    <section className="rounded-lg border border-border bg-card">
      <div className="flex items-center gap-3 border-b border-border pr-2.5 md:px-1.5 md:pr-3.5">
        <div role="group" aria-label={tabsLabel} className="flex min-w-0 overflow-x-auto [scrollbar-width:none]">{tabs}</div>
      </div>
      <div className="grid gap-2.5 p-2.5 md:p-3.5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-4">
        <div ref={areaRef} className="flex min-w-0 flex-col gap-2">{board}</div>
        <div className="flex min-w-0 flex-col gap-2">
          {detail}
          {needLevel ? (
            // Above the panel on phones, where the panel sits under the board; in the room under it beside the board.
            <p className="order-first flex items-center gap-1.5 px-1 text-xs text-muted-foreground lg:order-none">
              <LockKeyhole aria-hidden="true" className="size-3.5" />
              {text.requiredLevel.split('{level}').flatMap((part, index) => index === 0 ? [part] : [<b key={index} className="text-sm text-foreground tabular-nums">{needLevel}</b>, part])}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  )
}
/** The tree in unlock order, with one panel beside it for the picked node. */
function SeasonBoard({ talents, treeId, tabs, tabsLabel, needLevel, jobClass, itemNames }: {
  talents: TalentCatalogDocument
  treeId: number
  tabs: ReactNode
  tabsLabel: string
  needLevel?: number
  jobClass: TalentClass
  itemNames: Map<number, string>
}) {
  const { nodes, levels } = talents.seasonTalents
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.iId, node])), [nodes])
  const levelById = useMemo(() => new Map(levels.map((row) => [row.iId, row])), [levels])
  const effectById = useMemo(() => new Map((talents.specialEffects ?? []).flatMap((effect) => effect.desc?.['zh-CN'] ? [[effect.iID, effect.desc['zh-CN']] as const] : [])), [talents])
  const placed = useMemo(() => nodes.filter((node) => node.iTalentTreeID === treeId && node.kPosition?.length === 2), [nodes, treeId])
  // Nodes with no place on the board (the battle oath) still level up, so they get a row of their own.
  const loose = useMemo(() => nodes.filter((node) => node.iTalentTreeID === treeId && !node.kPosition && isSeasonTile(node)), [nodes, treeId])

  // The board stays mounted across trees, so a pick only holds on the tree it was made on.
  const [selectedId, setSelectedId] = useWikiOptional<number>(`talents.season.${treeId}.selected`, 'number')
  const [levelIndexes, setLevelIndexes] = useWikiState<Record<number, number>>('talents.season.levels', {})
  const selected = [...placed, ...loose].find((node) => node.iId === selectedId)
    ?? placed.find((node) => node.iIsStartPoint) ?? placed[0]
  const { panelRef, areaRef, pointerRef } = usePointer(`${selected?.iId}`)

  // Laid out in unlock order rather than the game's scatter, the same number
  // to a row on every tree. At full width the board is as tall as the largest
  // tree, so switching trees does not move the page.
  const [boardRef, fit] = useFit(5)
  const columns = Math.min(fit || BOARD_COLUMNS, BOARD_COLUMNS)
  const ownRows = Math.max(1, Math.ceil(placed.length / columns))
  const largest = useMemo(() => {
    const counts = new Map<number | undefined, number>()
    for (const node of nodes) if (node.kPosition?.length === 2) counts.set(node.iTalentTreeID, (counts.get(node.iTalentTreeID) ?? 0) + 1)
    return Math.max(0, ...counts.values())
  }, [nodes])
  const boardRows = columns === BOARD_COLUMNS ? Math.max(ownRows, Math.ceil(largest / columns)) : ownRows
  const cells = useMemo(() => seasonPath(placed, columns), [placed, columns])
  const pointById = new Map(cells.map(({ node, column, row }) => [node.iId, {
    x: (column + 0.5) / columns * 100,
    y: (row + 0.5) / ownRows * 100,
  }]))
  const links = placed.flatMap((node) => (node.kAfterids ?? []).filter((id) => pointById.has(id)).map((id) => [node, nodeById.get(id)!] as const))

  return (
    <BoardCard
      tabs={tabs}
      tabsLabel={tabsLabel}
      areaRef={areaRef}
      needLevel={needLevel}
      board={(
        <>
          <div
            ref={boardRef}
            className="flex flex-col justify-center rounded-lg bg-[linear-gradient(160deg,var(--ro3-stage-soft),transparent_60%)]"
            style={{ minHeight: `${boardRows * 5.5}rem` }}
          >
            <div className="relative w-full" style={{ height: `${ownRows * 5.5}rem` }}>
              <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
                {links.map(([from, to]) => {
                  const a = pointById.get(from.iId)!
                  const b = pointById.get(to.iId)!
                  return (
                    <line
                      key={`${from.iId}-${to.iId}`}
                      x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                      vectorEffect="non-scaling-stroke"
                      strokeLinecap="round"
                      className="stroke-[color:var(--ro3-stage-mid)] [stroke-width:5]"
                    />
                  )
                })}
              </svg>
              {placed.map((node) => {
                const point = pointById.get(node.iId)!
                return (
                  <div key={node.iId} className="absolute -translate-x-1/2 -translate-y-[1.4rem]" style={{ left: `${point.x}%`, top: `${point.y}%` }}>
                    <SeasonTile node={node} levelById={levelById} selected={node.iId === selected?.iId} onSelect={() => setSelectedId(node.iId)} />
                  </div>
                )
              })}
            </div>
          </div>
          {loose.length > 0 ? (
            <div className="flex items-center gap-2 border-t border-dashed border-border pt-2">
              <span className="text-xs font-semibold text-muted-foreground">{text.extra}</span>
              {loose.map((node) => (
                <SeasonTile key={node.iId} node={node} levelById={levelById} selected={node.iId === selected?.iId} onSelect={() => setSelectedId(node.iId)} />
              ))}
            </div>
          ) : null}
        </>
      )}
      detail={selected ? (
        <DetailPanel panelRef={panelRef} pointerRef={pointerRef}>
          {selected.iType === GATE_TYPE ? (
            <GateDetail gate={selected} nodeById={nodeById} levelById={levelById} effectById={effectById} jobClass={jobClass} />
          ) : (
            <StatDetail
              node={selected}
              rows={nodeLevelRows(selected, levelById)}
              attributes={talents.attributes}
              itemNames={itemNames}
              index={levelIndexes[selected.iId]}
              onIndex={(next) => setLevelIndexes((previous) => ({ ...previous, [selected.iId]: next }))}
            />
          )}
        </DetailPanel>
      ) : null}
    />
  )
}
function SeasonTile({ node, levelById, selected, onSelect }: {
  node: TalentNodeRecord
  levelById: Map<number, TalentLevelRecord>
  selected: boolean
  onSelect: () => void
}) {
  const gate = node.iType === GATE_TYPE
  const first = levelById.get(node.levels?.[0] ?? -1)
  const name = gate ? text.gate : first?.name?.['zh-CN'] ?? String(node.iId)
  return (
    <Tile
      id={node.iId}
      selected={selected}
      onSelect={onSelect}
      name={name}
      badge={gate ? undefined : node.iMaxLevel ?? node.levels?.length}
      art={gate ? (
        <span className="grid size-full place-items-center rounded-full bg-[image:var(--arkive-warm-search)] text-[color:var(--arkive-warm-search-foreground)]">
          <LockKeyhole aria-hidden="true" className="size-5" />
        </span>
      ) : first?.icon ? <TalentArt icon={first.icon} /> :<Zap aria-hidden="true" className="size-5 text-muted-foreground" />}
      round={gate}
    />
  )
}

function Tile({ id, selected, onSelect, name, art, badge, round }: {
  id: number
  selected: boolean
  onSelect: () => void
  name: string
  art: ReactNode
  badge?: number
  round?: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      title={name}
      data-talent-id={id}
      onClick={onSelect}
      className={cn(
        'group relative flex w-16 shrink-0 flex-col items-center gap-0.5 rounded-lg px-0.5 pb-0.5 pt-1 transition-colors',
        selected ? 'bg-[color:var(--arkive-filter-active)]' : 'hover:bg-muted',
      )}
    >
      <span
        className={cn(
          'grid size-11 place-items-center overflow-hidden bg-muted transition-transform duration-300 ease-[cubic-bezier(.34,1.56,.64,1)] group-hover:-translate-y-0.5',
          round ? 'rounded-full' : 'rounded-xl',
          selected ? 'ring-2 ring-[color:var(--arkive-nav-active)]' : 'ring-1 ring-inset ring-black/5',
        )}
      >
        {art}
      </span>
      <span className={cn('max-w-full truncate text-xs', selected ? 'font-bold text-[color:var(--arkive-nav-active)]' : 'text-foreground/80')}>
        {name}
      </span>
      {badge ? (
        <span className="absolute right-0.5 top-0 min-w-5 rounded-full bg-card px-1 text-xs font-bold leading-5 text-muted-foreground shadow-[0_0_0_1px_var(--border)]">
          {badge}
        </span>
      ) : null}
    </button>
  )
}

/** A stat node at the stepped level: what it adds by then, and what it costs. */
function StatDetail({ node, rows, attributes, itemNames, index, onIndex }: {
  node: TalentNodeRecord
  rows: TalentLevelRecord[]
  attributes: TalentCatalogDocument['attributes']
  itemNames: Map<number, string>
  index?: number
  onIndex: (index: number) => void
}) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{text.noEffect}</p>
  const last = rows.length - 1
  // The full node by default: its whole effect and the whole bill.
  const at = Math.min(index ?? last, last)
  const row = rows[at]
  const skillPoints = rows.slice(0, at + 1).reduce((sum, entry) => sum + (entry.iSkillPoint ?? 0), 0)
  const costRows = (costs: Array<[number, number]>) => costs.map(([id, value]): [string, string] => [
    itemNames.get(id) ?? text.item.replace('{id}', String(id)),
    `×${value.toLocaleString('zh-CN')}`,
  ])
  return (
    <div className="flex flex-col gap-3">
      <DetailHead
        label={node.iType === OATH_TYPE ? text.oathNode : text.statNode}
        start={!!node.iIsStartPoint}
        stepper={rows.length > 1 ? <LevelStepper index={at} last={last} current={row.iLevel ?? at + 1} top={rows[last].iLevel ?? rows.length} onChange={onIndex} /> : null}
      />
      {row.kAttrs?.length ? <ValueList label={text.attributes} rows={attributeRows(row.kAttrs, attributes)} /> : <p className="text-sm text-muted-foreground">{text.noEffect}</p>}
      <div className="grid grid-cols-2 gap-3 border-t border-dashed border-border pt-2.5">
        <CostList label={text.cost} rows={costRows((row.kCosts ?? []).map(([id, value]) => [id, value]))} />
        <CostList
          label={text.totalCost}
          rows={[...costRows(cumulativeCosts(rows, at)), ...(skillPoints ? [[text.skillPoints, `×${skillPoints}`] as [string, string]] : [])]}
        />
      </div>
    </div>
  )
}

/** The panel's first line: what kind of node it is, and its level stepper. */
function DetailHead({ label, start, stepper }: { label: string; start?: boolean; stepper?: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center gap-1.5">
      <Badge>{label}</Badge>
      {start ? <span className="text-xs text-muted-foreground">{text.startNode}</span> : null}
      {stepper ? <div className="ml-auto">{stepper}</div> : null}
    </div>
  )
}

function attributeRows(values: number[][], attributes: TalentCatalogDocument['attributes']): Array<[string, string]> {
  return values.map(([id, value]) => {
    const attribute = attributes.find((candidate) => candidate.iID === id)
    return [attribute?.name?.['zh-CN'] ?? attribute?.kVariable ?? String(id), `+${value}`]
  })
}

/** What a gate opens for the picked class: three branches, each a head and its follow-ups. */
function GateDetail({ gate, nodeById, levelById, effectById, jobClass }: {
  gate: TalentNodeRecord
  nodeById: Map<number, TalentNodeRecord>
  levelById: Map<number, TalentLevelRecord>
  effectById: Map<number, string>
  jobClass: TalentClass
}) {
  const branches = gateBranches(gate, nodeById)
    .map((branch) => ({
      head: classRow(branch.head, levelById, jobClass.jobId),
      children: branch.children.flatMap((child) => classRow(child, levelById, jobClass.jobId) ?? []),
    }))
  const known = branches.filter((branch) => branch.head)
  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-8 flex-wrap items-center gap-1.5">
        <Badge>{text.gate}</Badge>
        <img src={stageEmblem(jobClass.stageId)} alt="" className="size-6 object-contain" />
        <span className="text-sm font-semibold">{classLabel(jobClass)}</span>
      </div>
      {known.length === 0 ? <p className="text-sm text-muted-foreground">{text.noBranches}</p> : (
        <div className="grid gap-2 md:grid-cols-3 lg:grid-cols-1">
          {branches.map((branch, index) => (
            <div key={branch.head?.iId ?? `empty-${index}`} className="flex flex-col gap-1.5 rounded-lg bg-card p-2 shadow-[0_0_0_1px_var(--border)]">
              {branch.head ? (
                <>
                  <JobTalent row={branch.head} effectById={effectById} lead />
                  {branch.children.map((child) => <JobTalent key={child.iId} row={child} effectById={effectById} />)}
                </>
              ) : <p className="text-sm text-muted-foreground">{text.noBranch}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function JobTalent({ row, effectById, lead }: { row: TalentLevelRecord; effectById: Map<number, string>; lead?: boolean }) {
  const effects = (row.kSpecialEffectList ?? []).flatMap((id) => effectById.get(id) || [])
  return (
    <div className={cn('grid grid-cols-[auto_minmax(0,1fr)] gap-x-2', !lead && 'border-t border-dashed border-border pt-1.5')}>
      <span className={cn('grid place-items-center overflow-hidden rounded-lg bg-muted', lead ? 'size-9' : 'size-7')}>
        {row.icon ? <TalentArt icon={row.icon} /> :<Sparkles aria-hidden="true" className="size-4 text-muted-foreground" />}
      </span>
      <div className="flex min-w-0 flex-col">
        <b className={cn('font-bold', lead ? 'text-sm' : 'text-xs')}>{row.name?.['zh-CN'] ?? row.iId}</b>
        <p className="whitespace-pre-line text-xs leading-relaxed text-foreground/80">
          {effects.length > 0 ? effects.map((desc, index) => (
            <Fragment key={index}>{index > 0 ? '\n' : null}<GameText value={desc} /></Fragment>
          )) : <span className="text-muted-foreground">{text.noDesc}</span>}
        </p>
      </div>
    </div>
  )
}

/** The star board: four columns, laid out by each node's iPos. */
function PatronBoard({ talents, nodeIds, tabs, tabsLabel }: { talents: TalentCatalogDocument; nodeIds: number[]; tabs: ReactNode; tabsLabel: string }) {
  const nodes = useMemo(() => {
    const ids = new Set(nodeIds)
    return talents.patronTalents.nodes.filter((node) => ids.has(node.iID))
  }, [talents, nodeIds])
  const attrById = useMemo(() => new Map(talents.patronTalents.attrLevels.map((row) => [row.iID, row])), [talents])
  const [selectedId, setSelectedId] = useWikiOptional<number>('talents.patron.selected', 'number')
  const [levelIndexes, setLevelIndexes] = useWikiState<Record<number, number>>('talents.patron.levels', {})
  const selected = nodes.find((node) => node.iID === selectedId) ?? nodes.find((node) => node.iIsStartPoint) ?? nodes[0]
  const { panelRef, areaRef, pointerRef } = usePointer(`${selected?.iID}`)
  const rows = Math.max(1, Math.ceil(Math.max(...nodes.map((node) => node.iPos)) / PATRON_COLUMNS))
  const nodeById = new Map(nodes.map((node) => [node.iID, node]))
  const links = nodes.flatMap((node) => (node.iPostTalentID ?? []).flatMap((id) => nodeById.has(id) ? [[node, nodeById.get(id)!] as const] : []))
  const point = (node: PatronTalentNodeRecord) => ({
    x: (((node.iPos - 1) % PATRON_COLUMNS) + 0.5) / PATRON_COLUMNS * 100,
    y: (Math.floor((node.iPos - 1) / PATRON_COLUMNS) + 0.5) / rows * 100,
  })

  const attrRows = (node: PatronTalentNodeRecord) => (node.kTalentAttrIds ?? []).map((id) => attrById.get(id)?.kAttrs ?? [])
  const levelCount = (node: PatronTalentNodeRecord) => Math.max(1, Math.min(node.iMaxLevel, node.kTalentAttrIds?.length || node.iSeasonPower?.length || 1))

  return (
    <BoardCard
      tabs={tabs}
      tabsLabel={tabsLabel}
      areaRef={areaRef}
      board={(
        <div className="relative mx-auto w-full max-w-2xl rounded-lg bg-[linear-gradient(160deg,var(--ro3-stage-soft),transparent_60%)]" style={{ height: `${rows * 5.5}rem` }}>
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
            {links.map(([from, to]) => {
              const a = point(from)
              const b = point(to)
              return (
                <line
                  key={`${from.iID}-${to.iID}`}
                  x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                  vectorEffect="non-scaling-stroke"
                  strokeLinecap="round"
                  className="stroke-[color:var(--ro3-stage-mid)] [stroke-width:5]"
                />
              )
            })}
          </svg>
          {nodes.map((node) => {
            const at = point(node)
            return (
              <div key={node.iID} className="absolute -translate-x-1/2 -translate-y-[1.4rem]" style={{ left: `${at.x}%`, top: `${at.y}%` }}>
                <Tile
                  id={node.iID}
                  selected={node.iID === selected?.iID}
                  onSelect={() => setSelectedId(node.iID)}
                  name={node.name?.['zh-CN'] ?? String(node.iID)}
                  badge={node.iMaxLevel > 1 ? node.iMaxLevel : undefined}
                  round={!node.icon}
                  art={node.icon ? <TalentArt icon={node.icon} /> :<PatronGlyph values={attrRows(node)[0] ?? []} />}
                />
              </div>
            )
          })}
        </div>
      )}
      detail={selected ? (
        <DetailPanel panelRef={panelRef} pointerRef={pointerRef}>
          <PatronDetail
            node={selected}
            attrRows={attrRows(selected)}
            count={levelCount(selected)}
            attributes={talents.attributes}
            index={levelIndexes[selected.iID]}
            onIndex={(next) => setLevelIndexes((previous) => ({ ...previous, [selected.iID]: next }))}
          />
        </DetailPanel>
      ) : null}
    />
  )
}

/** Plain star nodes carry no art; a glyph for what they raise stands in. */
function PatronGlyph({ values }: { values: number[][] }) {
  const id = values[0]?.[0]
  const Icon = id === 101 ? Heart : id === 105 || id === 106 ? Shield : id === 103 || id === 104 ? Swords : Star
  return <Icon aria-hidden="true" className="size-5 text-[color:var(--ro3-stage)]" />
}

function PatronDetail({ node, attrRows, count, attributes, index, onIndex }: {
  node: PatronTalentNodeRecord
  attrRows: number[][][]
  count: number
  attributes: TalentCatalogDocument['attributes']
  index?: number
  onIndex: (index: number) => void
}) {
  const last = count - 1
  const at = Math.min(index ?? last, last)
  const power = node.iSeasonPower?.[at]
  const rows = [...attributeRows(attrRows[at] ?? [], attributes), ...(power ? [[text.power, `+${power}`] as [string, string]] : [])]
  return (
    <div className="flex flex-col gap-3">
      <DetailHead
        label={node.icon ? text.core : text.starNode}
        start={!!node.iIsStartPoint}
        stepper={count > 1 ? <LevelStepper index={at} last={last} current={at + 1} top={count} onChange={onIndex} /> : null}
      />
      {rows.length > 0 ? <ValueList label={text.attributes} rows={rows} /> : <p className="text-sm text-muted-foreground">{text.noEffect}</p>}
    </div>
  )
}
function classLabel(jobClass: TalentClass): string {
  return (content.wiki.professions.stages as Record<string, string>)[jobClass.stageId] ?? jobClass.stageId
}

function lineLabel(lineId: string): string {
  return (content.wiki.professions.lines as Record<string, string>)[lineId] ?? lineId
}

/** Talent art is white glow drawn for the game's dark panels, so it sits on a dark plate. */
function TalentArt({ icon }: { icon: string }) {
  return (
    <span className="grid size-full place-items-center bg-[image:var(--ro3-talent-plate)]">
      <img src={resourceUrl(icon)} alt="" loading="lazy" className="size-[88%] object-contain" />
    </span>
  )
}
