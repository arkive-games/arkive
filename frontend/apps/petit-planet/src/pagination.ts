import { useCallback, useEffect, useMemo, useState } from 'react'

const MOBILE_MEDIA_QUERY = '(max-width: 767px)'
const DESKTOP_TOOLBAR_SNAP_THRESHOLD = 120
const ANCHOR_TOP_PADDING = 12

export interface CatalogPaginationOptions {
  /** Number of items per page on compact mobile viewports (< 768px). */
  pageSize?: number
  /** Number of items per page on desktop viewports (>= 768px). */
  desktopPageSize?: number
  /** When this key changes (filter, search, sort, or category), page resets to 1. */
  resetKey?: string
}

export type PaginationToken = number | 'ellipsis'

function readIsMobileViewport(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia(MOBILE_MEDIA_QUERY).matches
}

export function useCompactViewport(): boolean {
  const [isMobile, setIsMobile] = useState(readIsMobileViewport)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia(MOBILE_MEDIA_QUERY)
    const update = () => setIsMobile(mql.matches)
    update()
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', update)
      return () => mql.removeEventListener('change', update)
    }
    return undefined
  }, [])

  return isMobile
}

/**
 * Compute page tokens for desktop pagination bars:
 * displays all pages when `pageCount <= 7`, otherwise keeps first/last pages
 * and a sliding neighborhood around the active page separated by ellipses.
 */
export function buildDesktopPageTokens(page: number, pageCount: number): PaginationToken[] {
  if (pageCount <= 7) {
    return Array.from({ length: pageCount }, (_, index) => index + 1)
  }
  const tokens: PaginationToken[] = [1]
  let start = Math.max(2, page - 1)
  let end = Math.min(pageCount - 1, page + 1)
  if (page <= 3) {
    start = 2
    end = 4
  } else if (page >= pageCount - 2) {
    start = pageCount - 3
    end = pageCount - 1
  }
  if (start > 2) tokens.push('ellipsis')
  for (let current = start; current <= end; current += 1) {
    tokens.push(current)
  }
  if (end < pageCount - 1) tokens.push('ellipsis')
  tokens.push(pageCount)
  return tokens
}

/** Compute the compact sliding window of page numbers for narrow mobile screens. */
export function buildMobilePageWindow(page: number, pageCount: number, maxVisible = 3): number[] {
  const count = Math.min(maxVisible, pageCount)
  const firstPage = Math.min(
    Math.max(page - Math.floor(maxVisible / 2), 1),
    Math.max(1, pageCount - maxVisible + 1),
  )
  return Array.from({ length: count }, (_, index) => firstPage + index)
}

/** Scroll the active content container smoothly back to the top of the list. */
export function scrollCatalogListToTop(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return
  const reduceMotion = typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const behavior: ScrollBehavior = reduceMotion ? 'auto' : 'smooth'
  const scroller = document.querySelector<HTMLElement>('[data-content-scroll]')

  if (scroller) {
    const anchor = scroller.querySelector<HTMLElement>('[data-pagination-anchor]')
    let targetTop = 0
    if (anchor) {
      const rawTop = Math.max(
        0,
        anchor.getBoundingClientRect().top
          - scroller.getBoundingClientRect().top
          + scroller.scrollTop,
      )
      targetTop = rawTop <= DESKTOP_TOOLBAR_SNAP_THRESHOLD
        ? 0
        : Math.max(0, rawTop - ANCHOR_TOP_PADDING)
    }
    if (typeof scroller.scrollTo === 'function') {
      scroller.scrollTo({ top: targetTop, behavior })
    } else {
      scroller.scrollTop = targetTop
    }
  }

  if (window.scrollY > 0 && typeof window.scrollTo === 'function') {
    window.scrollTo({ top: 0, behavior })
  }
}

export function useCatalogPagination<T>(
  items: readonly T[],
  { pageSize = 24, desktopPageSize = 60, resetKey = '' }: CatalogPaginationOptions = {},
) {
  const isMobile = useCompactViewport()
  const activePageSize = Math.max(1, isMobile ? pageSize : desktopPageSize)
  const totalCount = items.length
  const pageCount = Math.max(1, Math.ceil(totalCount / activePageSize))
  const [state, setState] = useState<{ resetKey: string; page: number }>({ resetKey, page: 1 })

  // Synchronously reset to page 1 when filter, search, sort, or category changes
  // so no intermediate render can ever display an out-of-range page.
  if (state.resetKey !== resetKey) {
    setState({ resetKey, page: 1 })
  }

  const rawPage = state.resetKey === resetKey ? state.page : 1
  const currentPage = Math.min(Math.max(rawPage, 1), pageCount)

  useEffect(() => {
    if (totalCount === 0) return
    setState(prev => {
      if (prev.resetKey !== resetKey) return { resetKey, page: 1 }
      const clamped = Math.min(Math.max(prev.page, 1), pageCount)
      return clamped === prev.page ? prev : { resetKey, page: clamped }
    })
  }, [pageCount, resetKey, totalCount])

  const startIndex = (currentPage - 1) * activePageSize
  const visibleItems = useMemo(
    () => items.slice(startIndex, startIndex + activePageSize),
    [items, startIndex, activePageSize],
  )
  const rangeStart = totalCount === 0 ? 0 : startIndex + 1
  const rangeEnd = Math.min(totalCount, startIndex + visibleItems.length)

  const goToPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.min(Math.max(nextPage, 1), pageCount)
      setState({ resetKey, page: clamped })
      scrollCatalogListToTop()
    },
    [pageCount, resetKey],
  )

  return {
    isMobile,
    page: currentPage,
    pageCount,
    pageSize: activePageSize,
    totalCount,
    rangeStart,
    rangeEnd,
    visibleItems,
    goToPage,
  }
}
