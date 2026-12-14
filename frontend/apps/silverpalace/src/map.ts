import type { GameMapMeta } from '@gamemap/data-contract'
import type { EngineMarker, MapAssets } from '@gamemap/map-engine-gl'
import { text } from './SiteChrome'

export const groups = {
  treasure: ['small', 'medium', 'large', 'sky', 'safe', 'mail'],
  explore: ['warp', 'door', 'save', 'landmark', 'duct', 'quest', 'flag', 'gather', 'seat'],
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
  unlock?: Unlock
}
export interface City {
  map: GameMapMeta
  points: Point[]
}

const resource = import.meta.env.VITE_RESOURCE_BASE_URL ?? '/resource'
export const assets: MapAssets = {
  tileUrl: (_, x, y) => `${resource}/${x}_${y}.webp`,
  markerIconUrl: icon => icon ?? '',
}

export const iconFor = (kind: string) => `/pins/${kind}.svg`

export function makeMarkers(points: Point[]): EngineMarker[] {
  const counts = new Map<string, number>()
  return points.map(({ id, kind, x, y, z, layer, unlock }) => {
    const index = (counts.get(kind) ?? 0) + 1
    counts.set(kind, index)
    const name = text.types[kind]
    const description = [
      layer !== 100 && `${text.layer} ${layer}`,
      condition(unlock),
      kind === 'quest' && text.questHint,
      z !== 0 && `Z: ${Math.round(z)}`,
    ].filter(Boolean).join(' · ')
    return {
      id, x, y, z, subtype: kind, icon: iconFor(kind), subtypeLabel: name,
      indexInSubtype: index, images: [], contributors: [],
      localizedName: `${name} #${index}`,
      localizedDescription: description,
      subtypeMeta: { id: kind, name, pinVariant: 'image', iconScale: 0.67, canComplete: true },
    }
  })
}
