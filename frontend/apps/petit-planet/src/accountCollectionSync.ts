import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth, type AuthSessionState } from '@gamemap/auth'
import { ApiError, clearMapProgress, getMapProgress, result, setMapMarkerProgress } from '@gamemap/api-core'
import { isStringArray, memoryFor } from '@gamemap/state-memory'

export type AccountSyncStatus = 'guest' | 'prerender' | 'loading' | 'auth-unknown' | 'syncing' | 'synced' | 'local-only' | 'auth-required'

export function resolveAuthSessionState(auth: {
  enabled: boolean
  status: string
  user: { id: string } | null
  sessionState?: AuthSessionState
}): AuthSessionState {
  if (!auth.enabled) return 'anonymous'
  if (auth.sessionState) return auth.sessionState
  if (auth.status === 'loading') return 'pending'
  return auth.status === 'authenticated' && auth.user ? 'authenticated' : 'anonymous'
}

export interface AccountScopeLocalState {
  synced: string[]
  hasSynced: boolean
  needsPull?: boolean
  pendingReset: boolean
  pendingAdd: string[]
  pendingRemove: string[]
}

export function defaultAccountScopeState(): AccountScopeLocalState {
  return {
    synced: [],
    hasSynced: false,
    needsPull: false,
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
    && (v.needsPull === undefined || typeof v.needsPull === 'boolean')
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

export type InFlightScopeOperation =
  | { type: 'get' }
  | { type: 'reset' }
  | { type: 'put'; id: string; completed: boolean }
  | null

export function reduceLocalToggle(
  prev: AccountScopeLocalState,
  id: string,
  wantOwned: boolean,
  inFlight: InFlightScopeOperation = null,
): AccountScopeLocalState {
  const remoteUncertain = Boolean(prev.needsPull) || !prev.hasSynced || inFlight !== null
  const syncedHas = !prev.pendingReset && prev.synced.includes(id)
  const pendingAdd = prev.pendingAdd.filter(item => item !== id)
  const pendingRemove = prev.pendingRemove.filter(item => item !== id)
  if (wantOwned) {
    if (remoteUncertain || !syncedHas) {
      pendingAdd.push(id)
    }
  } else if (remoteUncertain || syncedHas) {
    pendingRemove.push(id)
  }
  return { ...prev, pendingAdd, pendingRemove }
}

export function reconcilePutAck(
  after: AccountScopeLocalState,
  id: string,
  completed: boolean,
): AccountScopeLocalState {
  const desired = computeEffectiveAccountIds(after).has(id)
  const nextSynced = completed
    ? (after.synced.includes(id) ? after.synced : [...after.synced, id])
    : after.synced.filter(item => item !== id)
  const nextSyncedHas = !after.pendingReset && nextSynced.includes(id)
  const pendingAdd = after.pendingAdd.filter(item => item !== id)
  const pendingRemove = after.pendingRemove.filter(item => item !== id)
  if (desired && !nextSyncedHas) {
    pendingAdd.push(id)
  } else if (!desired && nextSyncedHas) {
    pendingRemove.push(id)
  }
  return {
    ...after,
    synced: nextSynced,
    hasSynced: true,
    pendingAdd,
    pendingRemove,
  }
}

export function reconcileResetAck(after: AccountScopeLocalState): AccountScopeLocalState {
  return {
    ...after,
    synced: [],
    hasSynced: true,
    pendingReset: false,
    pendingRemove: [],
  }
}

export function reduceLocalReset(prev: AccountScopeLocalState): AccountScopeLocalState {
  return {
    synced: prev.synced,
    hasSynced: prev.hasSynced,
    needsPull: prev.needsPull ?? false,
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
      needsPull: false,
    }
  }
  return {
    synced: [...remoteSet],
    hasSynced: true,
    needsPull: false,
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
  const sessionState = resolveAuthSessionState(auth)
  const owner = auth.user?.id
  const guest = sessionState === 'anonymous'
  const active = Boolean(owner && mapKey && sessionState === 'authenticated')
  const scopeKey = active ? `${owner}:${mapKey}` : ''
  const client = auth.client.requestClient

  const bound = useMemo(
    () => (active && owner ? accountCollectionMemory.at({ account: owner, scope: mapKey }) : null),
    [active, owner, mapKey],
  )

  const [snapshot, setSnapshot] = useState<{
    scopeKey: string
    local: AccountScopeLocalState
    status: Exclude<AccountSyncStatus, 'guest' | 'prerender' | 'loading' | 'auth-unknown'>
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

    let currentStatus: Exclude<AccountSyncStatus, 'guest' | 'prerender' | 'loading' | 'auth-unknown'> = 'syncing'
    let syncRunning = false
    let pendingPull = false
    let inFlight: InFlightScopeOperation = null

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

    const runSync = async (initialPull: boolean) => {
      let forcePull = initialPull
      try {
        while (!signal.aborted) {
          try {
            if (forcePull || currentStatus !== 'synced') {
              publish(bound.read(), 'syncing')
            }

            let cur = bound.read()
            if (forcePull || !cur.hasSynced || Boolean(cur.needsPull)) {
              let completed: string[]
              inFlight = { type: 'get' }
              try {
                const data = await result(getMapProgress(options))
                completed = data.completed ?? []
              } finally {
                inFlight = null
              }
              if (signal.aborted) return
              cur = mergeRemoteSnapshot(bound.read(), completed)
              writeLocal(cur, currentStatus)
            }
            forcePull = false

            // Drain all pending mutations in a single loop so opposite toggles
            // or resets created while a request is in flight are flushed before
            // reporting 'synced'.
            while (!signal.aborted) {
              const latest = bound.read()
              if (latest.pendingReset) {
                inFlight = { type: 'reset' }
                try {
                  await result(clearMapProgress(options))
                } finally {
                  inFlight = null
                }
                if (signal.aborted) return
                writeLocal(reconcileResetAck(bound.read()), currentStatus)
                continue
              }

              const nextAdd = latest.pendingAdd[0]
              if (nextAdd) {
                if (latest.synced.includes(nextAdd)) {
                  writeLocal({ ...latest, pendingAdd: latest.pendingAdd.filter(item => item !== nextAdd) }, currentStatus)
                  continue
                }
                inFlight = { type: 'put', id: nextAdd, completed: true }
                try {
                  await result(setMapMarkerProgress({ ...options, body: { marker: nextAdd, completed: true } }))
                } finally {
                  inFlight = null
                }
                if (signal.aborted) return
                writeLocal(reconcilePutAck(bound.read(), nextAdd, true), currentStatus)
                continue
              }

              const nextRemove = latest.pendingRemove[0]
              if (nextRemove) {
                if (!latest.synced.includes(nextRemove)) {
                  writeLocal({ ...latest, pendingRemove: latest.pendingRemove.filter(item => item !== nextRemove) }, currentStatus)
                  continue
                }
                inFlight = { type: 'put', id: nextRemove, completed: false }
                try {
                  await result(setMapMarkerProgress({ ...options, body: { marker: nextRemove, completed: false } }))
                } finally {
                  inFlight = null
                }
                if (signal.aborted) return
                writeLocal(reconcilePutAck(bound.read(), nextRemove, false), currentStatus)
                continue
              }

              break
            }

            if (signal.aborted) return
            if (pendingPull) {
              pendingPull = false
              forcePull = true
              continue
            }
            publish(bound.read(), 'synced')
            return
          } catch (caught: unknown) {
            if (signal.aborted) return
            const failed = bound.read()
            const nextLocal = failed.needsPull ? failed : { ...failed, needsPull: true }
            if (pendingPull) {
              if (nextLocal !== failed) bound.write(nextLocal)
              pendingPull = false
              forcePull = true
              continue
            }
            const nextStatus = isUnauthorizedError(caught) ? 'auth-required' : 'local-only'
            if (nextLocal !== failed) {
              writeLocal(nextLocal, nextStatus)
            } else {
              publish(nextLocal, nextStatus)
            }
            return
          }
        }
      } finally {
        inFlight = null
        syncRunning = false
      }
    }

    const scheduleSync = (forcePull: boolean) => {
      if (signal.aborted) return
      if (syncRunning) {
        if (forcePull) pendingPull = true
        return
      }
      syncRunning = true
      void runSync(forcePull)
    }

    const controller: ScopeController = {
      scopeKey,
      toggle(id: string) {
        const prev = bound.read()
        const wantOwned = !computeEffectiveAccountIds(prev).has(id)
        const next = reduceLocalToggle(prev, id, wantOwned, inFlight)
        writeLocal(next, currentStatus === 'synced' ? 'syncing' : currentStatus)
        scheduleSync(false)
      },
      clear() {
        const next = reduceLocalReset(bound.read())
        writeLocal(next, currentStatus === 'synced' ? 'syncing' : currentStatus)
        scheduleSync(false)
      },
      sync(forcePull: boolean) {
        scheduleSync(forcePull)
      },
    }

    controllerRef.current = controller
    publish(bound.read(), 'syncing')
    scheduleSync(true)

    const unsubscribe = bound.subscribe(() => {
      if (!signal.aborted) publish(bound.read(), currentStatus)
    })
    const onRefresh = () => scheduleSync(true)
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
    : sessionState === 'prerender'
      ? 'prerender'
      : sessionState === 'unknown'
        ? 'auth-unknown'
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
