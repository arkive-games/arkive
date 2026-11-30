import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '@gamemap/auth'
import { getMapProgress, setMapMarkerProgress, clearMapProgress, result, type GetMapProgressData } from '@gamemap/api-core'

type Game = GetMapProgressData['path']['game']
type Snapshot = { scope: string; ids: Set<string>; error: boolean }
const empty = new Set<string>()

export function useMapProgress(game: Game, map: string) {
  const auth = useAuth()
  const owner = auth.user?.id
  const guest = !auth.enabled || auth.status === 'anonymous'
  const scope = JSON.stringify([owner, game, map])
  const client = auth.client.requestClient
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const controller = useRef<{scope:string; run:(id?:string|null)=>void}|null>(null)
  useEffect(() => {
    if (!owner || !map || guest) return
    const abort = new AbortController()
    const {signal} = abort
    const options = {client, path:{game,map}, signal, throwOnError:true as const}
    let ids: Set<string> | undefined
    let chain = Promise.resolve()
    const publish = (error: boolean) => {
      if (!signal.aborted) setSnapshot({scope,ids:ids ?? empty,error})
    }
    // Serialize reads and writes within this account/map. A refresh cannot
    // replace a newer acknowledgement, and two quick toggles do not collapse.
    const run = (id?: string | null) => {
      chain = chain.then(async () => {
        if (signal.aborted) return
        if (!ids || id === undefined) {
          const data = await result(getMapProgress(options))
          if (signal.aborted) return
          ids = new Set(data.completed)
        }
        if (id === null) {
          await result(clearMapProgress(options)); ids = new Set()
        } else if (id !== undefined) {
          const completed = !ids.has(id)
          await result(setMapMarkerProgress({...options,body:{marker:id,completed}}))
          ids = new Set(ids)
          if (completed) ids.add(id); else ids.delete(id)
        }
        publish(false)
      }).catch(() => { publish(true); ids = undefined })
    }
    controller.current = {scope,run}
    const refresh = () => run()
    refresh()
    window.addEventListener('focus',refresh)
    window.addEventListener('online',refresh)
    return () => { abort.abort(); controller.current = null; window.removeEventListener('focus',refresh); window.removeEventListener('online',refresh) }
  },[client,owner,scope,guest,map,game])
  const run = useCallback((id?:string|null) => {
    if (controller.current?.scope === scope) controller.current.run(id)
  },[scope])
  return {guest, completed:snapshot?.scope === scope ? snapshot.ids : empty, error:snapshot?.scope === scope && snapshot.error, run}
}
