import { useEffect, useState } from 'react'
import type { GameMapMeta } from '@gamemap/data-contract'
export interface CoordinatePoint { x: number; y: number; z?: number; source?: string }
export interface Entry { id: string; fields: Record<string, unknown>; public: boolean; locations?: number; coordinates?: CoordinatePoint[]; icon?: string }
export interface Text { name: string; desc?: string; [key: string]: string | undefined }
export interface TableMeta { id: string; count: number; publicCount: number; primary: boolean }
export interface WorldPoint { npcCandidates?: { id: string; weight: number }[]; id: string; x: number; y: number; z: number; table: string; recordId: string; subtype: string; layer: string; icon?: string }
export interface Manifest { game: string; build: string; locales: string[]; tables: TableMeta[]; markerGroups: { table: string; count: number; subtypes: Record<string, number> }[]; map: GameMapMeta }
const DATA = (import.meta.env.VITE_DATA_BASE_URL ?? '/data').replace(/\/$/, '')
const RES = (import.meta.env.VITE_RESOURCE_BASE_URL ?? '/archeageres').replace(/\/$/, '')
export const resourceUrl = (path: string) => RES + '/' + path.split('/').map(encodeURIComponent).join('/')
export const iconUrl = (icon: string) => resourceUrl(icon + '.webp')
const cache = new Map<string, Promise<unknown>>()
export function fetchData<T>(path: string): Promise<T> {
 let request = cache.get(path)
 if (!request) {
  request = fetch(DATA + '/' + path).then(res => { if (!res.ok || !res.headers.get('content-type')?.includes('json')) throw new Error(path); return res.json() })
  cache.set(path, request)
  void request.catch(() => { if (cache.get(path) === request) cache.delete(path) })
 }
 return request as Promise<T>
}
export function useData<T>(path: string | null) {
 const [state, setState] = useState<{ path: string | null; data?: T; error?: boolean }>({ path: null })
 const [attempt, setAttempt] = useState(0)
 useEffect(() => {
  let active = true
  setState({ path })
  if (path) void fetchData<T>(path).then(data => { if (active) setState({ path, data }) }, () => { if (active) setState({ path, error: true }) })
  return () => { active = false }
 }, [path, attempt])
 return { data: state.path === path ? state.data : undefined, error: state.path === path && state.error, retry: () => setAttempt(n => n + 1) }
}
export function useCatalog(table: string, language: string) {
 const rows = useData<Entry[]>('wiki/' + table + '.json')
 const text = useData<Record<string, Text>>('locales/' + language + '/' + table + '.json')
 return { rows: rows.data, text: text.data, error: rows.error || text.error, retry: () => { rows.retry(); text.retry() } }
}
export function plain(text: string) { return text.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') }
export function enumLabel(labels: Record<string, string> | undefined, value: unknown, scope?: string) {
 const str = String(value)
 if (!labels) return str.replace(/([a-z])([A-Z])/g, '$1 $2')
 if (labels[str]) return labels[str]
 if (scope && labels[scope + '_' + str]) return labels[scope + '_' + str]
 const match = Object.keys(labels).find(k => k.endsWith('_' + str))
 return match ? labels[match] : str.replace(/([a-z])([A-Z])/g, '$1 $2')
}
