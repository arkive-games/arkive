import { Layers, Users } from 'lucide-react'

export const REFERENCE_ENTRIES = [
  { key: '/cards', labelKey: 'nav.cards', icon: Layers },
  { key: '/characters', labelKey: 'nav.characters', icon: Users },
] as const

export type ReferenceRoute = (typeof REFERENCE_ENTRIES)[number]['key']

export function isReferenceRoute(route: string): route is ReferenceRoute {
  return REFERENCE_ENTRIES.some(entry => entry.key === route)
}
