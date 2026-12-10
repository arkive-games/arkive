import { useMemo } from 'react'
import { isStringArray, memoryFor, useMemory } from '@gamemap/state-memory'
import { catalogRows, recipes, type Section } from './data'
import { creatureById, creatures, isCreatureCategory } from './creatures'
import { flowers } from './flowers'
import { ownedFishMemory } from './fishCollection'

const memory = memoryFor('petit-planet')
const options = { default: () => [] as string[], validate: (v: unknown): v is string[] => isStringArray(v, 500) }
export const collectionMemory = {
  water: ownedFishMemory,
  land: memory.progress('creatures/owned-land', { ...options, clearAction: 'clear-owned-land' }),
  coast: memory.progress('creatures/owned-coast', { ...options, clearAction: 'clear-owned-coast' }),
  recipes: memory.progress('recipes/owned', { ...options, clearAction: 'clear-owned-recipes' }),
  plants: memory.progress('plants/owned', { ...options, clearAction: 'clear-owned-plants' }),
  flowers: memory.progress('flowers/owned', { ...options, clearAction: 'clear-owned-flowers' }),
}
type Scope = keyof typeof collectionMemory
type Selection = Scope | 'allPlants' | 'allCreatures' | 'none'
const allPlants = catalogRows('plants', 'en-US', '', '')
const ids: Record<Scope, ReadonlySet<string>> = {
  water: new Set(creatures.filter(c => c.category === 'water').map(c => c.id)),
  land: new Set(creatures.filter(c => c.category === 'land').map(c => c.id)),
  coast: new Set(creatures.filter(c => c.category === 'coast').map(c => c.id)),
  recipes: new Set(recipes.map(r => r.id)),
  plants: new Set(allPlants.filter(r => !flowers.has(r.id)).map(r => r.id)),
  flowers: new Set(flowers.keys()),
}
const scopes: Record<Selection, Scope[]> = {
  water: ['water'], land: ['land'], coast: ['coast'], recipes: ['recipes'], flowers: ['flowers'], plants: ['plants'],
  allPlants: ['plants', 'flowers'], allCreatures: ['water', 'land', 'coast'], none: [],
}
export function selectCollection(section: Section | 'changelog', id?: string, kind?: string): Selection {
  if (section === 'recipes') return 'recipes'
  if (section === 'plants') {
    if (id) return flowers.has(id) ? 'flowers' : 'plants'
    if (kind === 'flowers') return 'flowers'
    return kind ? 'plants' : 'allPlants'
  }
  if (section === 'creatures') {
    const category = id ? creatureById.get(id)?.category : kind
    return isCreatureCategory(category) ? category : 'allCreatures'
  }
  return 'none'
}

function useBucket(scope: Scope) {
  const [raw, set, clear] = useMemory(collectionMemory[scope])
  return useMemo(() => ({
    owned: new Set(raw.filter(id => ids[scope].has(id))),
    toggle(id: string) {
      if (ids[scope].has(id)) set(prev => {
        const next = new Set(prev.filter(v => ids[scope].has(v)))
        if (next.has(id)) next.delete(id); else next.add(id)
        return [...next]
      })
    }, clear,
  }), [scope, raw, set, clear])
}

export function useCatalogCollection(selection: Selection) {
  const water = useBucket('water'), land = useBucket('land'), coast = useBucket('coast')
  const recipes = useBucket('recipes'), plants = useBucket('plants'), flowers = useBucket('flowers')
  return useMemo(() => {
    const buckets = { water, land, coast, recipes, plants, flowers }
    const selected = scopes[selection]
    const ownedSet = new Set(selected.flatMap(k => [...buckets[k].owned]))
    // Sibling facet counts include the whole section, never another section's IDs.
    const sectionScopes = selected.some(k => scopes.allPlants.includes(k)) ? scopes.allPlants
      : selected.some(k => scopes.allCreatures.includes(k)) ? scopes.allCreatures : selected
    const allOwned = new Set(sectionScopes.flatMap(k => [...buckets[k].owned]))
    const totalCount = selected.reduce((n, k) => n + ids[k].size, 0)
    return {
      selection, allOwned, ownedSet, totalCount, ownedCount: ownedSet.size, missingCount: totalCount - ownedSet.size,
      isOwned: (id: string) => ownedSet.has(id),
      toggleOwned: (id: string) => selected.forEach(k => buckets[k].toggle(id)),
      resetOwned: () => selected.forEach(k => buckets[k].clear()),
    }
  }, [selection, water, land, coast, recipes, plants, flowers])
}
