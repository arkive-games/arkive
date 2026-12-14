import type { GameMapMeta } from '@gamemap/data-contract'
import type { EngineMarker, MapAssets } from '@gamemap/map-engine-gl'
import { locale, text } from './SiteChrome'

export const groups = {
  treasure: ['small', 'medium', 'large', 'sky', 'safe', 'mail'],
  explore: ['warp', 'landmark', 'door', 'save', 'duct', 'gather', 'seat'],
  events: ['enigma', 'sweep', 'commission', 'danger', 'crisis', 'nightmare', 'story', 'reference'],
  monsters: ['patrol', 'elite', 'boss', 'eventMob', 'storyMob'],
  relics: ['painting', 'record', 'document', 'ornament', 'crate', 'supply', 'other'],
  materials: ['battery', 'silver', 'snail', 'sand', 'flower', 'mistletoe'],
  pantry: ['apple', 'bread', 'milk', 'cake', 'coffee', 'bbq', 'drink', 'beer', 'pizza', 'food'],
} satisfies Record<string, (keyof typeof text.types)[]>

export const kinds = Object.values(groups).flat()
type Kind = typeof kinds[number]
type Unlock =
  | { type: 'battle' }
  | { type: 'pick'; level: number; pin: boolean }
  | { type: 'battery' | 'encounter'; position: number[] }
  | { type: 'throw'; count: number; position: number[] }

function condition(unlock?: Unlock) {
  if (!unlock) return ''
  if (unlock.type === 'battle') return text.battle
  if (unlock.type === 'pick') return text.pick.replace('{level}', String(unlock.level)) + (unlock.pin ? text.pin : '')
  const action = unlock.type === 'throw' ? text.throw.replace('{count}', String(unlock.count)) : text[unlock.type]
  return `${action} ${text.target} (${unlock.position.join(', ')})`
}

interface Point {
  id: string
  kind: Kind
  x: number
  y: number
  z: number
  layer: number
  place?: number[]
  surface?: number[]
  approximate?: boolean
  title?: number
  note?: number
  goal?: number
  rewards?: [number, number][]
  members?: [number, number][]
  periods?: number[]
  weather?: 'rain' | 'dry'
  task?: number | null
  unlock?: Unlock
}
export interface City {
  map: GameMapMeta
  points: Point[]
  names?: Record<'zh' | 'en', Record<number, string>>
  aliases?: Record<string, string>
}

const resource = import.meta.env.VITE_RESOURCE_BASE_URL ?? '/resource'
export const assets: MapAssets = {
  tileUrl: (_, x, y) => `${resource}/${x}_${y}.webp`,
  markerIconUrl: icon => icon ?? '',
}

export const iconFor = (kind: string) => `/pins/${kind === 'reference' ? 'quest' : kind}.svg`

export function makeMarkers({ points, names }: City, showLabels: boolean): EngineMarker[] {
  const strings = locale === 'zh-CN' ? names?.zh : names?.en
  const lookup = (id?: number) => id ? strings?.[id] || names?.zh[id] : undefined
  // Compare actual localized titles across the city, never generated numbers.
  const titles = new Map<Kind, Set<string>>()
  for (const { kind, title } of points) {
    const label = lookup(title)?.trim()
    if (!label) continue
    if (!titles.has(kind)) titles.set(kind, new Set())
    titles.get(kind)!.add(label)
  }
  const counts = new Map<string, number>()
  return points.map(({ id, kind, x, y, z, unlock, title, place, surface, approximate, note, goal, rewards,
    members, periods, weather, task }) => {
    const index = (counts.get(kind) ?? 0) + 1
    counts.set(kind, index)
    const name = text.types[kind]
    const label = lookup(title)?.trim()
    const showName = kind === 'landmark' || (showLabels && !!label && (titles.get(kind)?.size ?? 0) > 1)
    const description = [...new Set([
      place?.map(lookup).filter(Boolean).join(' '),
      surface && `${text.surface}: ${surface.map(lookup).join(' ')}`,
      approximate && text.objectiveHint,
      goal !== title && lookup(goal),
      note !== title && lookup(note),
      condition(unlock),
      members && `${text.monsters}: ${members.map(([key, n]) => `${lookup(key)} × ${n}`).join(' / ')}`,
      periods && `${text.period}: ${periods.map(lookup).join(' / ')}`,
      weather && text[weather],
      (kind === 'patrol' || kind === 'elite') && text.patrolHint,
      task && `${text.task}: ${lookup(task)}`,
      (kind === 'eventMob' || kind === 'storyMob' || kind === 'boss') && text.spawnHint,
      rewards?.map(([key, count]) => lookup(key) && `${lookup(key)} × ${count.toLocaleString(locale)}`).filter(Boolean).join(' / '),
      (kind === 'story' || (kind === 'reference' && !label)) && text.questHint,
    ].filter(Boolean))].join(' · ')
    return {
      id, x, y, z, subtype: kind, icon: iconFor(kind), subtypeLabel: name,
      indexInSubtype: index, images: [], contributors: [],
      localizedName: label || `${name} #${index}`,
      localizedDescription: description,
      subtypeMeta: { id: kind, name, pinVariant: 'image', iconScale: 0.67, canComplete: true, hideTooltip: !showName },
    }
  })
}
