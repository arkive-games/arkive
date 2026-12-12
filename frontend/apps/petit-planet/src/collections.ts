import { useEffect, useMemo, useRef, useState } from 'react'
import { isStringArray, memoryFor, useMemory } from '@gamemap/state-memory'
import { catalogRows, plantEntryOf, recipes, type Section } from './data'
import { creatureById, creatures, isCreatureCategory } from './creatures'
import { flowers } from './flowers'
import { isPlantCategory, specimenByRoute } from './specimens'
import { ownedFishMemory } from './fishCollection'
import { redeemCodeKey, redeemCodes } from './redeemCodes'
import { useAccountProgressScope, type AccountSyncStatus } from './accountCollectionSync'

export { accountCollectionMemory, type AccountSyncStatus } from './accountCollectionSync'

const memory = memoryFor('petit-planet')
const options = { default: () => [] as string[], validate: (v: unknown): v is string[] => isStringArray(v, 500) }
export const collectionMemory = {
  water: ownedFishMemory,
  land: memory.progress('creatures/owned-land', { ...options, clearAction: 'clear-owned-land' }),
  coast: memory.progress('creatures/owned-coast', { ...options, clearAction: 'clear-owned-coast' }),
  recipes: memory.progress('recipes/owned', { ...options, clearAction: 'clear-owned-recipes' }),
  plants: memory.progress('plants/owned', { ...options, clearAction: 'clear-owned-plants' }),
  flowers: memory.progress('flowers/owned', { ...options, clearAction: 'clear-owned-flowers' }),
  codes: memory.progress('codes/owned', { ...options, clearAction: 'clear-owned-codes' }),
}

/** Stable server progress namespaces under `/map-progress/petit-planet/{map}`. */
export const collectionProgressMapKeys = {
  water: 'creatures-water-v1',
  land: 'creatures-land-v1',
  coast: 'creatures-coast-v1',
  recipes: 'recipes-v1',
  crop: 'plants-crop-v1',
  flowers: 'plants-flowers-v1',
  scenery: 'plants-scenery-v1',
  forage: 'plants-forage-v1',
  codes: 'codes-v1',
} as const

type StorageScope = keyof typeof collectionMemory
export type RemoteCollectionScope = keyof typeof collectionProgressMapKeys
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
  codes: new Set(redeemCodes.map(redeemCodeKey)),
}

const plantCategoryIds = {
  crop: new Set(allPlantRows.filter(r => r.kinds.includes('crop')).map(r => r.id)),
  flowers: storageIds.flowers,
  scenery: new Set(allPlantRows.filter(r => r.kinds.includes('scenery')).map(r => r.id)),
  forage: new Set(allPlantRows.filter(r => r.kinds.includes('forage')).map(r => r.id)),
} as const

export const remoteScopeIds: Record<RemoteCollectionScope, ReadonlySet<string>> = {
  water: storageIds.water,
  land: storageIds.land,
  coast: storageIds.coast,
  recipes: storageIds.recipes,
  crop: plantCategoryIds.crop,
  flowers: storageIds.flowers,
  scenery: plantCategoryIds.scenery,
  forage: plantCategoryIds.forage,
  codes: storageIds.codes,
}

const ACTIVE_SCOPES: Record<CollectionSelection, readonly RemoteCollectionScope[]> = {
  water: ['water'],
  land: ['land'],
  coast: ['coast'],
  recipes: ['recipes'],
  crop: ['crop'],
  flowers: ['flowers'],
  scenery: ['scenery'],
  forage: ['forage'],
  codes: ['codes'],
  plants: ['crop', 'scenery', 'forage'],
  allPlants: ['crop', 'flowers', 'scenery', 'forage'],
  allCreatures: ['water', 'land', 'coast'],
  none: [],
}

export function activeProgressScopes(selection: CollectionSelection): readonly RemoteCollectionScope[] {
  return ACTIVE_SCOPES[selection]
}

function plantKindForId(id: string): 'crop' | 'flowers' | 'scenery' | 'forage' | undefined {
  if (flowers.has(id)) return 'flowers'
  const spec = specimenByRoute.get(id)
  if (spec) return spec.kind
  const entry = plantEntryOf(id)
  return entry?.plant
}

function filterValid(ids: ReadonlySet<string>, allowed: ReadonlySet<string>): Set<string> {
  const next = new Set<string>()
  for (const id of ids) {
    if (allowed.has(id)) next.add(id)
  }
  return next
}

function aggregateSyncStatus(isGuest: boolean, statuses: readonly AccountSyncStatus[]): AccountSyncStatus {
  if (isGuest) return 'guest'
  if (statuses.includes('auth-required')) return 'auth-required'
  if (statuses.includes('local-only')) return 'local-only'
  if (statuses.includes('syncing')) return 'syncing'
  if (statuses.includes('loading')) return 'loading'
  return 'synced'
}

export function selectCollection(section: Section | 'codes' | 'changelog', id?: string, kind?: string): CollectionSelection {
  if (section === 'recipes') return 'recipes'
  if (section === 'codes') return 'codes'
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
    setOwned(id: string, wantOwned: boolean) {
      if (storageIds[scope].has(id)) {
        set(prev => {
          const next = new Set(prev.filter(v => storageIds[scope].has(v)))
          if (wantOwned) next.add(id)
          else next.delete(id)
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
  const codesBucket = useBucket('codes')

  const activeScopes = activeProgressScopes(selection)
  const activeSet = useMemo(() => new Set(activeScopes), [activeScopes])

  const waterRemote = useAccountProgressScope(activeSet.has('water') ? collectionProgressMapKeys.water : '')
  const landRemote = useAccountProgressScope(activeSet.has('land') ? collectionProgressMapKeys.land : '')
  const coastRemote = useAccountProgressScope(activeSet.has('coast') ? collectionProgressMapKeys.coast : '')
  const recipesRemote = useAccountProgressScope(activeSet.has('recipes') ? collectionProgressMapKeys.recipes : '')
  const cropRemote = useAccountProgressScope(activeSet.has('crop') ? collectionProgressMapKeys.crop : '')
  const flowersRemote = useAccountProgressScope(activeSet.has('flowers') ? collectionProgressMapKeys.flowers : '')
  const sceneryRemote = useAccountProgressScope(activeSet.has('scenery') ? collectionProgressMapKeys.scenery : '')
  const forageRemote = useAccountProgressScope(activeSet.has('forage') ? collectionProgressMapKeys.forage : '')
  const codesRemote = useAccountProgressScope(activeSet.has('codes') ? collectionProgressMapKeys.codes : '')

  const pendingAuthIntentsRef = useRef<Map<string, boolean>>(new Map())
  const [pendingAuthIntents, setPendingAuthIntents] = useState<ReadonlyMap<string, boolean>>(() => new Map())

  const isGuest = waterRemote.guest
  const isPlantSelection = selection === 'allPlants' || selection === 'plants' || selection === 'crop' || selection === 'flowers' || selection === 'scenery' || selection === 'forage'
  const isCreatureSelection = selection === 'allCreatures' || selection === 'water' || selection === 'land' || selection === 'coast'
  const activeStatuses = activeScopes.map(scope => {
    switch (scope) {
      case 'water': return waterRemote.status
      case 'land': return landRemote.status
      case 'coast': return coastRemote.status
      case 'recipes': return recipesRemote.status
      case 'crop': return cropRemote.status
      case 'flowers': return flowersRemote.status
      case 'scenery': return sceneryRemote.status
      case 'forage': return forageRemote.status
      case 'codes': return codesRemote.status
    }
  })
  const isAuthLoading = !isGuest && activeStatuses.includes('loading')

  useEffect(() => {
    if (isAuthLoading || pendingAuthIntentsRef.current.size === 0) return
    const queued = [...pendingAuthIntentsRef.current.entries()]
    pendingAuthIntentsRef.current = new Map()
    setPendingAuthIntents(new Map())

    const buckets = { water, land, coast, recipes: recipesBucket, plants: plantsBucket, flowers: flowersBucket, codes: codesBucket }
    const remotes = {
      water: waterRemote,
      land: landRemote,
      coast: coastRemote,
      recipes: recipesRemote,
      crop: cropRemote,
      flowers: flowersRemote,
      scenery: sceneryRemote,
      forage: forageRemote,
      codes: codesRemote,
    }

    for (const [id, wantOwned] of queued) {
      if (!isGuest) {
        if (isPlantSelection) {
          const kind = plantKindForId(id)
          if (kind && remoteScopeIds[kind].has(id)) remotes[kind].setOwned(id, wantOwned)
        } else if (isCreatureSelection) {
          if (storageIds.water.has(id)) remotes.water.setOwned(id, wantOwned)
          else if (storageIds.land.has(id)) remotes.land.setOwned(id, wantOwned)
          else if (storageIds.coast.has(id)) remotes.coast.setOwned(id, wantOwned)
        } else if (selection === 'recipes' && storageIds.recipes.has(id)) {
          remotes.recipes.setOwned(id, wantOwned)
        } else if (selection === 'codes' && storageIds.codes.has(id)) {
          remotes.codes.setOwned(id, wantOwned)
        }
      } else if (isPlantSelection) {
        if (flowers.has(id)) flowersBucket.setOwned(id, wantOwned)
        else plantsBucket.setOwned(id, wantOwned)
      } else if (isCreatureSelection) {
        water.setOwned(id, wantOwned)
        land.setOwned(id, wantOwned)
        coast.setOwned(id, wantOwned)
      } else if (selection !== 'none') {
        buckets[selection].setOwned(id, wantOwned)
      }
    }
  }, [
    isAuthLoading,
    isGuest,
    isPlantSelection,
    isCreatureSelection,
    selection,
    water,
    land,
    coast,
    recipesBucket,
    plantsBucket,
    flowersBucket,
    codesBucket,
    waterRemote,
    landRemote,
    coastRemote,
    recipesRemote,
    cropRemote,
    flowersRemote,
    sceneryRemote,
    forageRemote,
    codesRemote,
  ])

  return useMemo(() => {
    const buckets = { water, land, coast, recipes: recipesBucket, plants: plantsBucket, flowers: flowersBucket, codes: codesBucket }
    const remotes = {
      water: waterRemote,
      land: landRemote,
      coast: coastRemote,
      recipes: recipesRemote,
      crop: cropRemote,
      flowers: flowersRemote,
      scenery: sceneryRemote,
      forage: forageRemote,
      codes: codesRemote,
    }

    const remoteOwned: Record<RemoteCollectionScope, Set<string>> = {
      water: filterValid(waterRemote.completed, storageIds.water),
      land: filterValid(landRemote.completed, storageIds.land),
      coast: filterValid(coastRemote.completed, storageIds.coast),
      recipes: filterValid(recipesRemote.completed, storageIds.recipes),
      crop: filterValid(cropRemote.completed, plantCategoryIds.crop),
      flowers: filterValid(flowersRemote.completed, storageIds.flowers),
      scenery: filterValid(sceneryRemote.completed, plantCategoryIds.scenery),
      forage: filterValid(forageRemote.completed, plantCategoryIds.forage),
      codes: filterValid(codesRemote.completed, storageIds.codes),
    }

    let scopedIds: ReadonlySet<string>
    let ownedSet: Set<string>

    if (selection === 'crop' || selection === 'scenery' || selection === 'forage') {
      scopedIds = plantCategoryIds[selection]
      ownedSet = isGuest
        ? new Set([...plantsBucket.owned].filter(id => scopedIds.has(id)))
        : remoteOwned[selection]
    } else if (selection === 'flowers') {
      scopedIds = storageIds.flowers
      ownedSet = isGuest ? new Set(flowersBucket.owned) : remoteOwned.flowers
    } else if (selection === 'plants') {
      scopedIds = storageIds.plants
      ownedSet = isGuest
        ? new Set(plantsBucket.owned)
        : new Set([...remoteOwned.crop, ...remoteOwned.scenery, ...remoteOwned.forage])
    } else if (selection === 'allPlants') {
      scopedIds = new Set([...storageIds.plants, ...storageIds.flowers])
      ownedSet = isGuest
        ? new Set([...plantsBucket.owned, ...flowersBucket.owned])
        : new Set([...remoteOwned.crop, ...remoteOwned.flowers, ...remoteOwned.scenery, ...remoteOwned.forage])
    } else if (selection === 'allCreatures') {
      scopedIds = new Set([...storageIds.water, ...storageIds.land, ...storageIds.coast])
      ownedSet = isGuest
        ? new Set([...water.owned, ...land.owned, ...coast.owned])
        : new Set([...remoteOwned.water, ...remoteOwned.land, ...remoteOwned.coast])
    } else if (selection === 'none') {
      scopedIds = new Set()
      ownedSet = new Set()
    } else {
      scopedIds = storageIds[selection]
      ownedSet = isGuest ? new Set(buckets[selection].owned) : remoteOwned[selection]
    }

    const allOwned = isGuest
      ? isPlantSelection
        ? new Set([...plantsBucket.owned, ...flowersBucket.owned])
        : isCreatureSelection
          ? new Set([...water.owned, ...land.owned, ...coast.owned])
          : new Set(ownedSet)
      : isPlantSelection
        ? new Set([...remoteOwned.crop, ...remoteOwned.flowers, ...remoteOwned.scenery, ...remoteOwned.forage])
        : isCreatureSelection
          ? new Set([...remoteOwned.water, ...remoteOwned.land, ...remoteOwned.coast])
          : new Set(ownedSet)

    if (pendingAuthIntents.size > 0) {
      for (const [id, wantOwned] of pendingAuthIntents) {
        if (wantOwned) {
          allOwned.add(id)
          if (scopedIds.has(id)) ownedSet.add(id)
        } else {
          allOwned.delete(id)
          ownedSet.delete(id)
        }
      }
    }

    const totalCount = scopedIds.size
    const syncStatus = aggregateSyncStatus(isGuest, activeScopes.map(scope => remotes[scope].status))
    const hasPendingChanges = !isGuest && (activeScopes.some(scope => remotes[scope].hasPending) || pendingAuthIntents.size > 0)
    const syncError = syncStatus === 'local-only' || syncStatus === 'auth-required'

    return {
      selection,
      isGuest,
      syncStatus,
      hasPendingChanges,
      syncError,
      retrySync: () => {
        if (isGuest) return
        for (const scope of activeScopes) {
          remotes[scope].retry()
        }
      },
      allOwned,
      ownedSet,
      totalCount,
      ownedCount: ownedSet.size,
      missingCount: totalCount - ownedSet.size,
      isOwned: (id: string) => allOwned.has(id),
      toggleOwned: (id: string) => {
        if (isAuthLoading) {
          const valid = isPlantSelection
            ? Boolean(plantKindForId(id))
            : isCreatureSelection
              ? storageIds.water.has(id) || storageIds.land.has(id) || storageIds.coast.has(id)
              : selection !== 'none' && storageIds[selection].has(id)
          if (!valid) return
          const next = new Map(pendingAuthIntentsRef.current)
          if (next.get(id)) next.delete(id)
          else next.set(id, true)
          pendingAuthIntentsRef.current = next
          setPendingAuthIntents(next)
          return
        }
        if (!isGuest) {
          if (isPlantSelection) {
            const kind = plantKindForId(id)
            if (kind && remoteScopeIds[kind].has(id)) remotes[kind].toggle(id)
          } else if (isCreatureSelection) {
            if (storageIds.water.has(id)) remotes.water.toggle(id)
            else if (storageIds.land.has(id)) remotes.land.toggle(id)
            else if (storageIds.coast.has(id)) remotes.coast.toggle(id)
          } else if (selection === 'recipes' && storageIds.recipes.has(id)) {
            remotes.recipes.toggle(id)
          } else if (selection === 'codes' && storageIds.codes.has(id)) {
            remotes.codes.toggle(id)
          }
          return
        }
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
        if (!isGuest) {
          for (const scope of activeScopes) {
            remotes[scope].clear()
          }
          return
        }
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
  }, [
    selection,
    activeScopes,
    water,
    land,
    coast,
    recipesBucket,
    plantsBucket,
    flowersBucket,
    codesBucket,
    waterRemote,
    landRemote,
    coastRemote,
    recipesRemote,
    cropRemote,
    flowersRemote,
    sceneryRemote,
    forageRemote,
    codesRemote,
    isAuthLoading,
    isGuest,
    isPlantSelection,
    isCreatureSelection,
    pendingAuthIntents,
  ])
}
