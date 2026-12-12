import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '@gamemap/auth'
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

function resolveRemoteScope(selection: CollectionSelection, id: string): RemoteCollectionScope | null {
  if (selection === 'allPlants' || selection === 'plants' || selection === 'crop' || selection === 'flowers' || selection === 'scenery' || selection === 'forage') {
    const kind = plantKindForId(id)
    return kind && remoteScopeIds[kind].has(id) ? kind : null
  }
  if (selection === 'allCreatures' || selection === 'water' || selection === 'land' || selection === 'coast') {
    if (storageIds.water.has(id)) return 'water'
    if (storageIds.land.has(id)) return 'land'
    if (storageIds.coast.has(id)) return 'coast'
    return null
  }
  if (selection === 'recipes' && storageIds.recipes.has(id)) return 'recipes'
  if (selection === 'codes' && storageIds.codes.has(id)) return 'codes'
  return null
}

function guestBucketForRemoteScope(scope: RemoteCollectionScope): StorageScope {
  if (scope === 'crop' || scope === 'scenery' || scope === 'forage') return 'plants'
  return scope
}

export function useCatalogCollection(selection: CollectionSelection) {
  const auth = useAuth()
  const isGuest = !auth.enabled || auth.status === 'anonymous'
  const isAuthLoading = auth.enabled && auth.status === 'loading'

  const water = useBucket('water')
  const land = useBucket('land')
  const coast = useBucket('coast')
  const recipesBucket = useBucket('recipes')
  const plantsBucket = useBucket('plants')
  const flowersBucket = useBucket('flowers')
  const codesBucket = useBucket('codes')

  // Keyed by original RemoteCollectionScope so navigating across sections while auth
  // is still resolving preserves each item's original scope and explicit true/false intent.
  const pendingAuthIntentsRef = useRef<Map<RemoteCollectionScope, Map<string, boolean>>>(new Map())
  const [pendingAuthIntents, setPendingAuthIntents] = useState<ReadonlyMap<RemoteCollectionScope, ReadonlyMap<string, boolean>>>(() => new Map())
  const [drainingScopes, setDrainingScopes] = useState<ReadonlySet<RemoteCollectionScope>>(() => new Set())

  const activeScopes = activeProgressScopes(selection)
  const mountedScopes = useMemo(() => {
    const next = new Set<RemoteCollectionScope>(activeScopes)
    for (const scope of pendingAuthIntents.keys()) next.add(scope)
    for (const scope of drainingScopes) next.add(scope)
    return next
  }, [activeScopes, pendingAuthIntents, drainingScopes])

  const waterRemote = useAccountProgressScope(mountedScopes.has('water') ? collectionProgressMapKeys.water : '')
  const landRemote = useAccountProgressScope(mountedScopes.has('land') ? collectionProgressMapKeys.land : '')
  const coastRemote = useAccountProgressScope(mountedScopes.has('coast') ? collectionProgressMapKeys.coast : '')
  const recipesRemote = useAccountProgressScope(mountedScopes.has('recipes') ? collectionProgressMapKeys.recipes : '')
  const cropRemote = useAccountProgressScope(mountedScopes.has('crop') ? collectionProgressMapKeys.crop : '')
  const flowersRemote = useAccountProgressScope(mountedScopes.has('flowers') ? collectionProgressMapKeys.flowers : '')
  const sceneryRemote = useAccountProgressScope(mountedScopes.has('scenery') ? collectionProgressMapKeys.scenery : '')
  const forageRemote = useAccountProgressScope(mountedScopes.has('forage') ? collectionProgressMapKeys.forage : '')
  const codesRemote = useAccountProgressScope(mountedScopes.has('codes') ? collectionProgressMapKeys.codes : '')

  const isPlantSelection = selection === 'allPlants' || selection === 'plants' || selection === 'crop' || selection === 'flowers' || selection === 'scenery' || selection === 'forage'
  const isCreatureSelection = selection === 'allCreatures' || selection === 'water' || selection === 'land' || selection === 'coast'

  useEffect(() => {
    if (isAuthLoading || pendingAuthIntentsRef.current.size === 0) return
    const queued = [...pendingAuthIntentsRef.current.entries()].map(
      ([scope, items]) => [scope, [...items.entries()]] as const,
    )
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

    const scopesToDrain: RemoteCollectionScope[] = []
    for (const [scope, entries] of queued) {
      if (!isGuest) {
        for (const [id, wantOwned] of entries) {
          remotes[scope].setOwned(id, wantOwned)
        }
        if (!activeScopes.includes(scope)) {
          scopesToDrain.push(scope)
        }
      } else {
        const bucketKey = guestBucketForRemoteScope(scope)
        for (const [id, wantOwned] of entries) {
          buckets[bucketKey].setOwned(id, wantOwned)
        }
      }
    }
    if (scopesToDrain.length > 0) {
      setDrainingScopes(prev => {
        const next = new Set(prev)
        for (const scope of scopesToDrain) next.add(scope)
        return next
      })
    }
  }, [
    isAuthLoading,
    isGuest,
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
  ])

  useEffect(() => {
    if (drainingScopes.size === 0) return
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
    const remaining = new Set<RemoteCollectionScope>()
    for (const scope of drainingScopes) {
      if (isGuest) continue
      const remote = remotes[scope]
      const settled = remote.status === 'synced' || remote.status === 'local-only' || remote.status === 'auth-required'
      if (!settled || remote.hasPending) {
        remaining.add(scope)
      }
    }
    if (remaining.size !== drainingScopes.size) {
      setDrainingScopes(remaining)
    }
  }, [
    drainingScopes,
    isGuest,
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
      for (const scope of activeScopes) {
        const scopedPending = pendingAuthIntents.get(scope)
        if (!scopedPending) continue
        for (const [id, wantOwned] of scopedPending) {
          if (wantOwned) {
            allOwned.add(id)
            if (scopedIds.has(id)) ownedSet.add(id)
          } else {
            allOwned.delete(id)
            ownedSet.delete(id)
          }
        }
      }
    }

    const totalCount = scopedIds.size
    const syncStatus = aggregateSyncStatus(isGuest, activeScopes.map(scope => remotes[scope].status))
    const hasPendingInActiveScopes = activeScopes.some(scope => (pendingAuthIntents.get(scope)?.size ?? 0) > 0)
    const hasPendingChanges = !isGuest && (activeScopes.some(scope => remotes[scope].hasPending) || hasPendingInActiveScopes)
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
          const scope = resolveRemoteScope(selection, id)
          if (!scope) return
          const nextOuter = new Map(pendingAuthIntentsRef.current)
          const nextInner = new Map(nextOuter.get(scope) ?? [])
          const currentIntent = nextInner.get(id) ?? false
          // Preserve explicit false rather than deleting the key so an explicit
          // select->cancel overrides any existing cloud/guest record on settlement.
          nextInner.set(id, !currentIntent)
          nextOuter.set(scope, nextInner)
          pendingAuthIntentsRef.current = nextOuter
          setPendingAuthIntents(nextOuter)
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
