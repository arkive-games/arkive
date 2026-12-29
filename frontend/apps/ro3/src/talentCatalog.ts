import type { TalentCatalogDocument, TalentLevelRecord, TalentNodeRecord } from './wikiData'

/** Node kinds in the season tree, by iType. */
export const GATE_TYPE = 5
export const BRANCH_HEAD_TYPE = 6
export const BRANCH_CHILD_TYPE = 7
/** The battle oath: a stat node with no place on the board. */
export const OATH_TYPE = 4

export interface TalentClass {
  stageId: string
  jobId: number
}

/**
 * The classes job talents are written for, under the same six lines as the
 * skill board. A row's iJobId lists one job id per advancement (1400/1300/1200
 * for the knight), so a class is matched by the id of its top rank. Only the
 * swordsman line splits, into knight and crusader.
 */
export const TALENT_LINES: ReadonlyArray<{ lineId: string; classes: readonly TalentClass[] }> = [
  { lineId: 'swordman', classes: [{ stageId: 'knight', jobId: 1400 }, { stageId: 'crusader', jobId: 1410 }] },
  { lineId: 'magician', classes: [{ stageId: 'wizard', jobId: 2400 }] },
  { lineId: 'archer', classes: [{ stageId: 'hunter', jobId: 3400 }] },
  { lineId: 'acolyte', classes: [{ stageId: 'priest', jobId: 4400 }] },
  { lineId: 'thief', classes: [{ stageId: 'assassin', jobId: 5400 }] },
  { lineId: 'merchant', classes: [{ stageId: 'blacksmith', jobId: 6400 }] },
]

/** The most nodes a season row holds, the same on every tree. */
export const BOARD_COLUMNS = 6

/**
 * The season tree is one path from its start node. It is walked in order and
 * laid out `columns` to a row, left to right along one row and back along the
 * next, so every link joins neighbouring cells.
 */
export function seasonPath<T extends { iId: number; iIsStartPoint?: number; kAfterids?: number[]; kPosition?: number[] }>(nodes: T[], columns: number): Array<{ node: T; column: number; row: number }> {
  const byId = new Map(nodes.map((node) => [node.iId, node]))
  const ordered: T[] = []
  const seen = new Set<number>()
  let next = nodes.find((node) => node.iIsStartPoint) ?? nodes[0]
  while (next && !seen.has(next.iId)) {
    seen.add(next.iId)
    ordered.push(next)
    next = (next.kAfterids ?? []).map((id) => byId.get(id)).find((node): node is T => !!node && !seen.has(node.iId))!
  }
  // Anything off the path still shows, in the game's left-to-right order.
  ordered.push(...nodes.filter((node) => !seen.has(node.iId)).sort((a, b) => (a.kPosition?.[0] ?? 0) - (b.kPosition?.[0] ?? 0)))
  return ordered.map((node, index) => {
    const row = Math.floor(index / columns)
    const step = index % columns
    return { node, column: row % 2 === 0 ? step : columns - 1 - step, row }
  })
}

/** `Ⅱ+-1` reads better as `Ⅱ+·1`. */
export function treeLabel(name: string): string {
  return name.replace('-', '·')
}

/**
 * The level rows a stat node steps through, lowest first. Some nodes carry
 * more rows than their cap allows; the extra ones are never reachable.
 */
export function nodeLevelRows(node: TalentNodeRecord, levelById: Map<number, TalentLevelRecord>): TalentLevelRecord[] {
  const rows = (node.levels ?? []).flatMap((id) => levelById.get(id) ?? [])
    .sort((a, b) => (a.iLevel ?? 1) - (b.iLevel ?? 1))
  return node.iMaxLevel ? rows.slice(0, node.iMaxLevel) : rows
}

/** A job talent's row for one class, if the game has written one. */
export function classRow(
  node: TalentNodeRecord,
  levelById: Map<number, TalentLevelRecord>,
  jobId: number,
): TalentLevelRecord | undefined {
  return (node.levels ?? []).map((id) => levelById.get(id)).find((row) => row?.iJobId?.includes(jobId))
}

/** kCosts are per level, so the total to reach a level sums every row up to it. */
export function cumulativeCosts(rows: TalentLevelRecord[], index: number): Array<[number, number]> {
  const totals = new Map<number, number>()
  for (const row of rows.slice(0, index + 1)) {
    for (const [id, value] of row.kCosts ?? []) totals.set(id, (totals.get(id) ?? 0) + value)
  }
  return [...totals]
}

export interface TalentBranch {
  head: TalentNodeRecord
  children: TalentNodeRecord[]
}

/**
 * A gate opens three job branches: each head (type 6) leads to three children
 * (type 7). Nodes with no rows at all are unreleased and left out.
 */
export function gateBranches(gate: TalentNodeRecord, nodeById: Map<number, TalentNodeRecord>): TalentBranch[] {
  const released = (id: number, type: number) => {
    const node = nodeById.get(id)
    return node && node.iType === type && node.levels?.length ? [node] : []
  }
  return (gate.kAfterids ?? []).flatMap((id) => released(id, BRANCH_HEAD_TYPE)).map((head) => ({
    head,
    children: (head.kAfterids ?? []).flatMap((id) => released(id, BRANCH_CHILD_TYPE)),
  }))
}

export interface TalentMatch {
  board: number
  node: number
  position?: number
  label: string
  name: string
}

/** Search the active system across all its boards. Job rows live inside a gate. */
export function findTalents(talents: TalentCatalogDocument, mode: 'season' | 'patron', job: number, query: string, gate: string): TalentMatch[] {
  const needle = query.trim().toLowerCase()
  const matches: TalentMatch[] = []
  if (!needle) return matches
  function add(board: number, node: number, label: string, name: string, position?: number) {
    if (name.toLowerCase().includes(needle)) matches.push({ board, node, label, name, position })
  }
  if (mode === 'patron') {
    const { groups, nodes } = talents.patronTalents
    for (const group of groups) {
      for (const node of nodes) if (group.kTanlentPoints.includes(node.iID)) {
        add(group.iID, node.iID, group.name?.['zh-CN'] ?? String(group.iID), node.name?.['zh-CN'] ?? String(node.iID), node.iPos)
      }
    }
    return matches
  }
  const { trees, nodes, levels } = talents.seasonTalents
  const byId = new Map(nodes.map(node => [node.iId, node]))
  const byLevel = new Map(levels.map(row => [row.iId, row]))
  for (const tree of trees) {
    const label = treeLabel(tree.name?.['zh-CN'] ?? String(tree.iId))
    for (const node of nodes) {
      if (node.iTalentTreeID !== tree.iId || !isSeasonTile(node)) continue
      if (node.iType !== GATE_TYPE) {
        add(tree.iId, node.iId, label, byLevel.get(node.levels?.[0] ?? -1)?.name?.['zh-CN'] ?? String(node.iId))
        continue
      }
      add(tree.iId, node.iId, label, gate)
      for (const { head, children } of gateBranches(node, byId)) {
        if (!classRow(head, byLevel, job)) continue
        for (const child of [head, ...children]) {
          const row = classRow(child, byLevel, job)
          if (row) add(tree.iId, node.iId, label, row.name?.['zh-CN'] ?? String(row.iId))
        }
      }
    }
  }
  return matches
}

export function isSeasonTile(node: TalentNodeRecord) {
  return node.kPosition?.length === 2 || (!node.kPosition && node.iType !== BRANCH_HEAD_TYPE && node.iType !== BRANCH_CHILD_TYPE && !!node.levels?.length)
}
