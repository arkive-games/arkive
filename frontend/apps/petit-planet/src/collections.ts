import { useMemo } from 'react'
import { isStringArray, memoryFor, useMemory } from '@gamemap/state-memory'
import { catalogRows, plantEntryOf, recipes, type Section } from './data'
import { creatureById, creatures, isCreatureCategory } from './creatures'
import { flowers } from './flowers'
import { isPlantCategory, specimenByRoute } from './specimens'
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
type StorageScope = keyof typeof collectionMemory
export type CollectionSelection =
  | StorageScope
  | 'crop'
  | 'scenery'
  | 'forage'
  | 'allPlants'
  | 'allCreatures'
  | 'none'

const allPlantRows = catalogRows('plants', 'en-US', '', '')
const storageIds: Record<StorageScope, ReadonlySet<string>> = {
  water: new Set(creatures.filter(c => c.category === 'water').map(c => c.id)),
  land: new Set(creatures.filter(c => c.category === 'land').map(c => c.id)),
  coast: new Set(creatures.filter(c => c.category === 'coast').map(c => c.id)),
  recipes: new Set(recipes.map(r => r.id)),
  plants: new Set(allPlantRows.filter(r => !flowers.has(r.id)).map(r => r.id)),
  flowers: new Set(flowers.keys()),
}

const plantCategoryIds = {
  crop: new Set(allPlantRows.filter(r => r.kinds.includes('crop')).map(r => r.id)),
  flowers: storageIds.flowers,
  scenery: new Set(allPlantRows.filter(r => r.kinds.includes('scenery')).map(r => r.id)),
  forage: new Set(allPlantRows.filter(r => r.kinds.includes('forage')).map(r => r.id)),
} as const

function plantKindForId(id: string): 'crop' | 'flowers' | 'scenery' | 'forage' | undefined {
  if (flowers.has(id)) return 'flowers'
  const spec = specimenByRoute.get(id)
  if (spec) return spec.kind
  const entry = plantEntryOf(id)
  return entry?.plant
}

export function selectCollection(section: Section | 'changelog', id?: string, kind?: string): CollectionSelection {
  if (section === 'recipes') return 'recipes'
  if (section === 'plants') {
    if (id) return plantKindForId(id) ?? 'plants'
    if (isPlantCategory(kind)) return kind
    return 'allPlants'
  }
  if (section === 'creatures') {
    const category = id ? creatureById.get(id)?.category : kind
    return isCreatureCategory(category) ? category : 'allCreatures'
  }
  return 'none'
}

function useBucket(scope: StorageScope) {
  const [raw, set, clear] = useMemory(collectionMemory[scope])
  return useMemo(() => ({
    owned: new Set(raw.filter(id => storageIds[scope].has(id))),
    toggle(id: string) {
      if (storageIds[scope].has(id)) {
        set(prev => {
          const next = new Set(prev.filter(v => storageIds[scope].has(v)))
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return [...next]
        })
      }
    },
    clearSubset(subset: ReadonlySet<string>) {
      set(prev => prev.filter(v => storageIds[scope].has(v) && !subset.has(v)))
    },
    clear,
  }), [scope, raw, set, clear])
}

export function useCatalogCollection(selection: CollectionSelection) {
  const water = useBucket('water')
  const land = useBucket('land')
  const coast = useBucket('coast')
  const recipesBucket = useBucket('recipes')
  const plantsBucket = useBucket('plants')
  const flowersBucket = useBucket('flowers')

  return useMemo(() => {
    const buckets = { water, land, coast, recipes: recipesBucket, plants: plantsBucket, flowers: flowersBucket }
    const isPlantSelection = selection === 'allPlants' || selection === 'plants' || selection === 'crop' || selection === 'flowers' || selection === 'scenery' || selection === 'forage'
    const isCreatureSelection = selection === 'allCreatures' || selection === 'water' || selection === 'land' || selection === 'coast'

    let scopedIds: ReadonlySet<string>
    let ownedSet: Set<string>

    if (selection === 'crop' || selection === 'scenery' || selection === 'forage') {
      scopedIds = plantCategoryIds[selection]
      ownedSet = new Set([...plantsBucket.owned].filter(id => scopedIds.has(id)))
    } else if (selection === 'flowers') {
      scopedIds = storageIds.flowers
      ownedSet = new Set(flowersBucket.owned)
    } else if (selection === 'plants') {
      scopedIds = storageIds.plants
      ownedSet = new Set(plantsBucket.owned)
    } else if (selection === 'allPlants') {
      scopedIds = new Set([...storageIds.plants, ...storageIds.flowers])
      ownedSet = new Set([...plantsBucket.owned, ...flowersBucket.owned])
    } else if (selection === 'allCreatures') {
      scopedIds = new Set([...storageIds.water, ...storageIds.land, ...storageIds.coast])
      ownedSet = new Set([...water.owned, ...land.owned, ...coast.owned])
    } else if (selection === 'none') {
      scopedIds = new Set()
      ownedSet = new Set()
    } else {
      scopedIds = storageIds[selection]
      ownedSet = new Set(buckets[selection].owned)
    }

    const allOwned = isPlantSelection
      ? new Set([...plantsBucket.owned, ...flowersBucket.owned])
      : isCreatureSelection
        ? new Set([...water.owned, ...land.owned, ...coast.owned])
        : ownedSet

    const totalCount = scopedIds.size

    return {
      selection,
      allOwned,
      ownedSet,
      totalCount,
      ownedCount: ownedSet.size,
      missingCount: totalCount - ownedSet.size,
      isOwned: (id: string) => allOwned.has(id),
      toggleOwned: (id: string) => {
        if (isPlantSelection) {
          if (flowers.has(id)) flowersBucket.toggle(id)
          else plantsBucket.toggle(id)
        } else if (isCreatureSelection) {
          water.toggle(id)
          land.toggle(id)
          coast.toggle(id)
        } else if (selection !== 'none') {
          buckets[selection].toggle(id)
        }
      },
      resetOwned: () => {
        if (selection === 'crop' || selection === 'scenery' || selection === 'forage') {
          plantsBucket.clearSubset(plantCategoryIds[selection])
        } else if (selection === 'allPlants') {
          plantsBucket.clear()
          flowersBucket.clear()
        } else if (selection === 'allCreatures') {
          water.clear()
          land.clear()
          coast.clear()
        } else if (selection !== 'none') {
          buckets[selection].clear()
        }
      },
    }
  }, [selection, water, land, coast, recipesBucket, plantsBucket, flowersBucket])
}
