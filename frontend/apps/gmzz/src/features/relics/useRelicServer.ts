import { useMemory } from '@gamemap/state-memory'

import type { RelicServer } from '@/features/relics/data'
import { gmzzMemory } from '@/lib/memory'

/**
 * Where the relics are scored: 本服 or 战略服.
 *
 * A preference of this browser, not part of the character. It is a way of
 * looking at a build rather than a fact about it, so switching it is never an
 * edit — it does not mark a saved character unsaved, it is never uploaded, and
 * a visitor viewing someone else's character can switch it too. Every toggle
 * bound to it (the page header's and the relic section's) reads the same value.
 */
const relicServerPreference = gmzzMemory.preference('score/relic-server', {
  default: 'local' as RelicServer,
  validate: (value: unknown): value is RelicServer => value === 'local' || value === 'cross',
})

export function useRelicServer(): readonly [RelicServer, (next: RelicServer) => void] {
  const [server, setServer] = useMemory(relicServerPreference)
  return [server, (next) => setServer(next)] as const
}
