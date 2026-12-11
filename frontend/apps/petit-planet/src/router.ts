import type { MouseEvent } from 'react'
import { resolvePublicRoute } from './data'

const listeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) listener()
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

function normalizePath(pathname: string): string {
  const trimmed = pathname.replace(/^\/+/, '').replace(/\/+$/, '')
  if (!trimmed || trimmed === 'index.html') return ''
  return trimmed.split('/').map(decodeSegment).join('/')
}

function normalizeHash(hash: string): string {
  const trimmed = hash.replace(/^#\/?/, '').replace(/\/+$/, '')
  if (!trimmed) return ''
  return trimmed.split('/').map(decodeSegment).join('/')
}

/** Canonical path for a handbook route. Bare `/` is the default neighbors view. */
export function routeHref(route: string): string {
  const resolved = resolvePublicRoute(route)
  if (resolved === 'neighbors') return '/'
  return '/' + resolved.split('/').map(segment => encodeURIComponent(decodeSegment(segment))).join('/')
}

export function readLocationSnapshot(): string {
  return window.location.pathname + '\0' + window.location.hash
}

export function parseLocationSnapshot(snapshot: string): { raw: string; route: string; canonicalPath: string; needsReplace: boolean } {
  const separator = snapshot.indexOf('\0')
  const pathname = separator === -1 ? snapshot : snapshot.slice(0, separator)
  const hash = separator === -1 ? '' : snapshot.slice(separator + 1)
  const cleanPath = normalizePath(pathname)
  const cleanHash = normalizeHash(hash)

  // Upgrade legacy hash URLs (including bookmarks redirected from arkive.games/petit-planet/#...)
  // when landing on `/` or `/index.html`.
  const fromHash = !cleanPath && Boolean(cleanHash)
  const raw = fromHash ? cleanHash : cleanPath
  const route = resolvePublicRoute(raw)
  const canonicalPath = routeHref(route)
  const needsReplace = fromHash || pathname !== canonicalPath

  return { raw: raw || 'neighbors', route, canonicalPath, needsReplace }
}

export function subscribeRoute(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1) {
    window.addEventListener('popstate', notify)
    window.addEventListener('hashchange', notify)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      window.removeEventListener('popstate', notify)
      window.removeEventListener('hashchange', notify)
    }
  }
}

export function navigate(route: string, options?: { replace?: boolean; preserveSearch?: boolean }): void {
  const nextPath = routeHref(route)
  const search = options?.preserveSearch ? window.location.search : ''
  const nextUrl = nextPath + search
  const resolvedNext = new URL(nextUrl, window.location.origin)
  if (window.location.pathname === resolvedNext.pathname && window.location.search === resolvedNext.search && !window.location.hash) return
  if (options?.replace) {
    window.history.replaceState(null, '', nextUrl)
  } else {
    window.history.pushState(null, '', nextUrl)
  }
  notify()
}

export function onRouteLinkClick(to: string, onClick?: (event: MouseEvent<HTMLAnchorElement>) => void, target?: string) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event)
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (target && target !== '_self') return
    event.preventDefault()
    navigate(to)
  }
}
