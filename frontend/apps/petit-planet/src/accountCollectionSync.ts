import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '@gamemap/auth'
import { ApiError, clearMapProgress, getMapProgress, result, setMapMarkerProgress } from '@gamemap/api-core'
import { isStringArray, memoryFor } from '@gamemap/state-memory'

export type AccountSyncStatus = 'guest' | 'loading' | 'syncing' | 'synced' | 'local-only' | 'auth-required'

export interface AccountScopeLocalState {
  synced: string[]
  hasSynced: boolean
  pendingReset: boolean
  pendingAdd: string[]
  pendingRemove: string[]
}

export function defaultAccountScopeState(): AccountScopeLocalState {
  return {
    synced: [],
    hasSynced: false,
    pendingReset: false,
    pendingAdd: [],
    pendingRemove: [],
  }
}

function isAccountScopeState(value: unknown): value is AccountScopeLocalState {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    isStringArray(v.synced, 500)
    && typeof v.hasSynced === 'boolean'
    && typeof v.pendingReset === 'boolean'
    && isStringArray(v.pendingAdd, 500)
    && isStringArray(v.pendingRemove, 500)
  )
}

const memory = memoryFor('petit-planet')

/** Per-account, per-scope local progress and pending cloud sync queue. Never touches guest storage. */
export const accountCollectionMemory = memory.progress('collections/account-sync', {
  keyedBy: { account: true, scope: true },
  default: defaultAccountScopeState,
  validate: isAccountScopeState,
  clearAction: 'clear-account-collection-cache',
})

export function computeEffectiveAccountIds(state: AccountScopeLocalState): Set<string> {
  const next = state.pendingReset ? new Set<string>() : new Set(state.synced)
  for (const id of state.pendingRemove) next.delete(id)
  for (const id of state.pendingAdd) next.add(id)
  return next
}

export function hasPendingAccountChanges(state: AccountScopeLocalState): boolean {
  return state.pendingReset || state.pendingAdd.length > 0 || state.pendingRemove.length > 0
}

export function reduceLocalToggle(
  prev: AccountScopeLocalState,
  id: string,
  wantOwned: boolean,
): AccountScopeLocalState {
  const syncedHas = !prev.pendingReset && prev.synced.includes(id)
  const pendingAdd = prev.pendingAdd.filter(item => item !== id)
  const pendingRemove = prev.pendingRemove.filter(item => item !== id)
  if (wantOwned) {
    if (!syncedHas) pendingAdd.push(id)
  } else if (syncedHas) {
    pendingRemove.push(id)
  }
  return { ...prev, pendingAdd, pendingRemove }
}

export function reduceLocalReset(prev: AccountScopeLocalState): AccountScopeLocalState {
  return {
    synced: prev.synced,
    hasSynced: prev.hasSynced,
    pendingReset: true,
    pendingAdd: [],
    pendingRemove: [],
  }
}

export function mergeRemoteSnapshot(
  local: AccountScopeLocalState,
  remoteCompleted: readonly string[],
): AccountScopeLocalState {
  const remoteSet = new Set(remoteCompleted)
  if (local.pendingReset) {
    return {
      ...local,
      synced: [...remoteSet],
      hasSynced: true,
    }
  }
  return {
    synced: [...remoteSet],
    hasSynced: true,
    pendingReset: false,
    pendingAdd: local.pendingAdd.filter(id => !remoteSet.has(id)),
    pendingRemove: local.pendingRemove.filter(id => remoteSet.has(id)),
  }
}

function isUnauthorizedError(caught: unknown): boolean {
  if (caught instanceof ApiError) {
    return caught.status === 401 || caught.code === 'UnauthorizedError'
  }
  if (caught && typeof caught === 'object') {
    const candidate = caught as { status?: unknown; code?: unknown; response?: { status?: unknown } }
    if (candidate.status === 401 || candidate.code === 'UnauthorizedError') return true
    if (candidate.response?.status === 401) return true
  }
  return false
}

const emptySet = new Set<string>()

interface ScopeController {
  scopeKey: string
  toggle: (id: string) => void
  clear: () => void
  sync: (forcePull: boolean) => void
}

export interface AccountProgressScopeResult {
  guest: boolean
  status: AccountSyncStatus
  completed: ReadonlySet<string>
  hasPending: boolean
  toggle: (id: string) => void
  clear: () => void
  retry: () => void
}

export function useAccountProgressScope(mapKey: string): AccountProgressScopeResult {
  const auth = useAuth()
  const owner = auth.user?.id
  const guest = !auth.enabled || auth.status === 'anonymous'
  const active = Boolean(owner && mapKey && !guest)
  const scopeKey = active ? `${owner}:${mapKey}` : ''
  const client = auth.client.requestClient

  const bound = useMemo(
    () => (active && owner ? accountCollectionMemory.at({ account: owner, scope: mapKey }) : null),
    [active, owner, mapKey],
  )

  const [snapshot, setSnapshot] = useState<{
    scopeKey: string
    local: AccountScopeLocalState
    status: Exclude<AccountSyncStatus, 'guest' | 'loading'>
  } | null>(() => (bound ? { scopeKey, local: bound.read(), status: 'syncing' } : null))

  const controllerRef = useRef<ScopeController | null>(null)

  useEffect(() => {
    if (!bound || !active || !mapKey) {
      controllerRef.current = null
      return
    }

    const abort = new AbortController()
    const { signal } = abort
    const options = {
      client,
      path: { game: 'petit-planet' as const, map: mapKey },
      signal,
      throwOnError: true as const,
    }

    let currentStatus: Exclude<AccountSyncStatus, 'guest' | 'loading'> = 'syncing'
    let chain = Promise.resolve()

    const publish = (local: AccountScopeLocalState, nextStatus = currentStatus) => {
      currentStatus = nextStatus
      if (!signal.aborted) {
        setSnapshot({ scopeKey, local, status: nextStatus })
      }
    }

    const writeLocal = (next: AccountScopeLocalState, nextStatus = currentStatus) => {
      bound.write(next)
      publish(next, nextStatus)
    }

    const enqueueSync = (forcePull: boolean) => {
      chain = chain.then(async () => {
        if (signal.aborted) return
        if (forcePull || currentStatus !== 'synced') {
          publish(bound.read(), 'syncing')
        }

        let cur = bound.read()
        if (forcePull || !cur.hasSynced) {
          const data = await result(getMapProgress(options))
          if (signal.aborted) return
          cur = mergeRemoteSnapshot(bound.read(), data.completed ?? [])
          writeLocal(cur, currentStatus)
        }

        cur = bound.read()
        if (cur.pendingReset) {
          await result(clearMapProgress(options))
          if (signal.aborted) return
          const afterReset = bound.read()
          cur = {
            ...afterReset,
            synced: [],
            hasSynced: true,
            pendingReset: false,
            pendingRemove: [],
          }
          writeLocal(cur, currentStatus)
        }

        // Flush pending additions idempotently without duplicate PUTs.
        while (!signal.aborted) {
          const latest = bound.read()
          const nextId = latest.pendingAdd[0]
          if (!nextId) break
          if (latest.synced.includes(nextId)) {
            writeLocal({ ...latest, pendingAdd: latest.pendingAdd.filter(item => item !== nextId) }, currentStatus)
            continue
          }
          await result(setMapMarkerProgress({ ...options, body: { marker: nextId, completed: true } }))
          if (signal.aborted) return
          const afterAdd = bound.read()
          const nextSynced = afterAdd.synced.includes(nextId) ? afterAdd.synced : [...afterAdd.synced, nextId]
          writeLocal({
            ...afterAdd,
            synced: nextSynced,
            hasSynced: true,
            pendingAdd: afterAdd.pendingAdd.filter(item => item !== nextId),
          }, currentStatus)
        }

        // Flush pending removals idempotently without duplicate PUTs.
        while (!signal.aborted) {
          const latest = bound.read()
          const nextId = latest.pendingRemove[0]
          if (!nextId) break
          if (!latest.synced.includes(nextId)) {
            writeLocal({ ...latest, pendingRemove: latest.pendingRemove.filter(item => item !== nextId) }, currentStatus)
            continue
          }
          await result(setMapMarkerProgress({ ...options, body: { marker: nextId, completed: false } }))
          if (signal.aborted) return
          const afterRemove = bound.read()
          writeLocal({
            ...afterRemove,
            synced: afterRemove.synced.filter(item => item !== nextId),
            hasSynced: true,
            pendingRemove: afterRemove.pendingRemove.filter(item => item !== nextId),
          }, currentStatus)
        }

        if (!signal.aborted) {
          publish(bound.read(), 'synced')
        }
      }).catch((caught: unknown) => {
        if (signal.aborted) return
        publish(bound.read(), isUnauthorizedError(caught) ? 'auth-required' : 'local-only')
      })
    }

    const controller: ScopeController = {
      scopeKey,
      toggle(id: string) {
        const prev = bound.read()
        const wantOwned = !computeEffectiveAccountIds(prev).has(id)
        const next = reduceLocalToggle(prev, id, wantOwned)
        writeLocal(next, currentStatus === 'synced' ? 'syncing' : currentStatus)
        enqueueSync(false)
      },
      clear() {
        const next = reduceLocalReset(bound.read())
        writeLocal(next, currentStatus === 'synced' ? 'syncing' : currentStatus)
        enqueueSync(false)
      },
      sync(forcePull: boolean) {
        enqueueSync(forcePull)
      },
    }

    controllerRef.current = controller
    publish(bound.read(), 'syncing')
    enqueueSync(true)

    const unsubscribe = bound.subscribe(() => {
      if (!signal.aborted) publish(bound.read(), currentStatus)
    })
    const onRefresh = () => enqueueSync(true)
    window.addEventListener('focus', onRefresh)
    window.addEventListener('online', onRefresh)

    return () => {
      abort.abort()
      controllerRef.current = null
      unsubscribe()
      window.removeEventListener('focus', onRefresh)
      window.removeEventListener('online', onRefresh)
    }
  }, [active, bound, client, mapKey, scopeKey])

  const toggle = useCallback((id: string) => {
    if (controllerRef.current?.scopeKey === scopeKey) controllerRef.current.toggle(id)
  }, [scopeKey])

  const clear = useCallback(() => {
    if (controllerRef.current?.scopeKey === scopeKey) controllerRef.current.clear()
  }, [scopeKey])

  const retry = useCallback(() => {
    if (controllerRef.current?.scopeKey === scopeKey) controllerRef.current.sync(true)
  }, [scopeKey])

  const currentLocal = useMemo(() => {
    if (!active || !bound) return null
    return snapshot?.scopeKey === scopeKey ? snapshot.local : bound.read()
  }, [active, bound, scopeKey, snapshot])

  const completed = useMemo(
    () => (currentLocal ? computeEffectiveAccountIds(currentLocal) : emptySet),
    [currentLocal],
  )

  const status: AccountSyncStatus = guest
    ? 'guest'
    : !active
      ? 'loading'
      : snapshot?.scopeKey === scopeKey
        ? snapshot.status
        : 'syncing'

  return {
    guest,
    status,
    completed,
    hasPending: currentLocal ? hasPendingAccountChanges(currentLocal) : false,
    toggle,
    clear,
    retry,
  }
}
