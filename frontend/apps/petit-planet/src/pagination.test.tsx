// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://petit-planet.arkive.games/recipes"}
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nextProvider } from 'react-i18next'
import i18next from 'i18next'
import zhCN from './locales/zh-CN.json'
import enUS from './locales/en-US.json'
import { buildDesktopPageTokens, buildMobilePageWindow, useCatalogPagination } from './pagination'
import { CatalogPagination } from './CatalogPagination'
import { Shell } from './Shell'
import { App } from './App'

vi.mock('@gamemap/auth', () => ({
  useAuth: () => ({ enabled: false, user: null, status: 'anonymous', client: { requestClient: {} } }),
  authStringsFor: () => ({}),
  ArkiveAccountControl: () => null,
  AccountDialog: () => null,
}))

vi.mock('@gamemap/map-shell', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@gamemap/map-shell')>()
  return {
    ...actual,
    trackPageview: vi.fn(),
  }
})

let isMobileViewport = false
let prefersReducedMotion = false

function stubMatchMedia() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    get matches() {
      if (query.includes('max-width')) return isMobileViewport
      if (query.includes('prefers-reduced-motion')) return prefersReducedMotion
      return false
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  }))
}

function createTestI18n(lng: 'zh-CN' | 'en-US') {
  const instance = i18next.createInstance()
  instance.init({
    lng,
    fallbackLng: 'zh-CN',
    resources: {
      'zh-CN': { translation: zhCN },
      'en-US': { translation: enUS },
    },
    interpolation: { escapeValue: false },
  })
  return instance
}

function mount(node: ReactNode) {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const render = (next: ReactNode) => act(() => root.render(next))
  render(node)
  return {
    host,
    render,
    unmount: () => {
      act(() => root.unmount())
      host.remove()
    },
  }
}

beforeEach(() => {
  isMobileViewport = false
  prefersReducedMotion = false
  localStorage.clear()
  sessionStorage.clear()
  window.history.replaceState(null, '', '/recipes')
  stubMatchMedia()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('petit-planet pagination helpers and hook', () => {
  it('computes clean desktop token lists with ellipses and compact mobile windows', () => {
    expect(buildDesktopPageTokens(1, 5)).toEqual([1, 2, 3, 4, 5])
    expect(buildDesktopPageTokens(1, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(buildDesktopPageTokens(1, 14)).toEqual([1, 2, 3, 4, 'ellipsis', 14])
    expect(buildDesktopPageTokens(6, 14)).toEqual([1, 'ellipsis', 5, 6, 7, 'ellipsis', 14])
    expect(buildDesktopPageTokens(13, 14)).toEqual([1, 'ellipsis', 11, 12, 13, 14])

    expect(buildMobilePageWindow(1, 7)).toEqual([1, 2, 3])
    expect(buildMobilePageWindow(4, 7)).toEqual([3, 4, 5])
    expect(buildMobilePageWindow(7, 7)).toEqual([5, 6, 7])
    expect(buildMobilePageWindow(1, 2)).toEqual([1, 2])
  })

  it('slices items by viewport page size, resets cleanly on filter/search changes, and clamps shrinking lists', () => {
    const items = Array.from({ length: 157 }, (_, i) => i + 1)
    let latest!: ReturnType<typeof useCatalogPagination<number>>

    function Probe({ list, resetKey }: { list: number[]; resetKey: string }) {
      latest = useCatalogPagination(list, { pageSize: 24, desktopPageSize: 60, resetKey })
      return null
    }

    const view = mount(<Probe list={items} resetKey="recipes|" />)
    try {
      // Desktop: 157 items -> 3 pages (60, 60, 37)
      expect(latest.isMobile).toBe(false)
      expect(latest.page).toBe(1)
      expect(latest.pageCount).toBe(3)
      expect(latest.rangeStart).toBe(1)
      expect(latest.rangeEnd).toBe(60)
      expect(latest.visibleItems).toHaveLength(60)
      expect(latest.visibleItems[0]).toBe(1)

      // Navigate to page 2 -> 61..120
      act(() => latest.goToPage(2))
      expect(latest.page).toBe(2)
      expect(latest.rangeStart).toBe(61)
      expect(latest.rangeEnd).toBe(120)
      expect(latest.visibleItems[0]).toBe(61)

      // Navigate to page 3 -> 121..157
      act(() => latest.goToPage(3))
      expect(latest.page).toBe(3)
      expect(latest.visibleItems).toHaveLength(37)
      expect(latest.rangeStart).toBe(121)
      expect(latest.rangeEnd).toBe(157)

      // Changing search query immediately resets to page 1 (never stuck on empty page 3)
      view.render(<Probe list={items.slice(0, 70)} resetKey="recipes|soup" />)
      expect(latest.page).toBe(1)
      expect(latest.pageCount).toBe(2)
      expect(latest.visibleItems[0]).toBe(1)

      // Clearing search back to previous resetKey stays on page 1 (never jumps back to stale page 3)
      view.render(<Probe list={items} resetKey="recipes|" />)
      expect(latest.page).toBe(1)
      expect(latest.visibleItems[0]).toBe(1)

      // Shrinking the list while on page 3 (same resetKey, e.g. marking items collected) clamps safely
      act(() => latest.goToPage(3))
      expect(latest.page).toBe(3)
      view.render(<Probe list={items.slice(0, 50)} resetKey="recipes|" />)
      expect(latest.page).toBe(1)
      expect(latest.pageCount).toBe(1)
      expect(latest.visibleItems).toHaveLength(50)
    } finally {
      view.unmount()
    }

    // Mobile: 157 items -> 7 pages of 24 (last page 13)
    isMobileViewport = true
    const mobileView = mount(<Probe list={items} resetKey="recipes|" />)
    try {
      expect(mobileView.host).toBeTruthy()
      expect(latest.isMobile).toBe(true)
      expect(latest.pageCount).toBe(7)
      expect(latest.visibleItems).toHaveLength(24)
      act(() => latest.goToPage(7))
      expect(latest.visibleItems).toHaveLength(13)
      expect(latest.rangeStart).toBe(145)
      expect(latest.rangeEnd).toBe(157)
    } finally {
      mobileView.unmount()
    }
  })

  it('scrolls the [data-content-scroll] container back to top on page change and respects reduced motion', () => {
    const items = Array.from({ length: 130 }, (_, i) => i)
    const scroller = document.createElement('div')
    scroller.setAttribute('data-content-scroll', '')
    const anchor = document.createElement('ul')
    anchor.setAttribute('data-pagination-anchor', '')
    scroller.append(anchor)
    document.body.append(scroller)

    const scrollTo = vi.fn()
    scroller.scrollTo = scrollTo
    scroller.scrollTop = 900
    vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue({ top: 64 } as DOMRect)
    vi.spyOn(anchor, 'getBoundingClientRect').mockReturnValue({ top: -780 } as DOMRect)

    let latest!: ReturnType<typeof useCatalogPagination<number>>
    function Probe() {
      latest = useCatalogPagination(items, { pageSize: 24, desktopPageSize: 60, resetKey: 'water' })
      return null
    }
    const view = mount(<Probe />)
    try {
      // Desktop compact toolbar (< 120px from top) snaps cleanly to top 0 with smooth scroll
      act(() => latest.goToPage(2))
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'smooth' })

      // Reduced motion uses auto behavior and lands at anchor when toolbar is taller (> 120px)
      prefersReducedMotion = true
      scroller.scrollTop = 1000
      vi.spyOn(anchor, 'getBoundingClientRect').mockReturnValue({ top: -700 } as DOMRect)
      act(() => latest.goToPage(3))
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 224, behavior: 'auto' })
    } finally {
      view.unmount()
      scroller.remove()
    }
  })
})

describe('CatalogPagination component and bilingual accessibility', () => {
  it('hides itself completely when results fit within one page', () => {
    const i18n = createTestI18n('zh-CN')
    const view = mount(
      <I18nextProvider i18n={i18n}>
        <CatalogPagination
          page={1}
          pageCount={1}
          rangeStart={1}
          rangeEnd={15}
          totalCount={15}
          onPageChange={() => {}}
        />
      </I18nextProvider>,
    )
    try {
      expect(view.host.querySelector('[data-testid="catalog-pagination"]')).toBeNull()
    } finally {
      view.unmount()
    }
  })

  it('renders localized zh-CN and zero-CJK en-US controls with accessible labels and callbacks', () => {
    const cjk = /[\u3400-\u9fff\uf900-\ufaff]/
    const onPageChange = vi.fn()

    // zh-CN
    const zhI18n = createTestI18n('zh-CN')
    const zhView = mount(
      <I18nextProvider i18n={zhI18n}>
        <CatalogPagination
          page={1}
          pageCount={3}
          rangeStart={1}
          rangeEnd={60}
          totalCount={157}
          onPageChange={onPageChange}
        />
      </I18nextProvider>,
    )
    try {
      const nav = zhView.host.querySelector('[data-testid="catalog-pagination"]')!
      expect(nav.getAttribute('aria-label')).toBe('分页导航')
      expect(zhView.host.querySelector<HTMLButtonElement>('[data-testid="pagination-prev"]')!.disabled).toBe(true)
      expect(zhView.host.querySelector<HTMLButtonElement>('[data-testid="pagination-next"]')!.disabled).toBe(false)
      expect(zhView.host.querySelector('[data-testid="pagination-page-1"]')?.getAttribute('aria-current')).toBe('page')
      expect(zhView.host.querySelector('[data-testid="pagination-summary"]')?.textContent).toBe('第 1–60 项 · 共 157 项')

      act(() => {
        zhView.host.querySelector<HTMLButtonElement>('[data-testid="pagination-page-2"]')!.click()
      })
      expect(onPageChange).toHaveBeenCalledWith(2)
    } finally {
      zhView.unmount()
    }

    // en-US: zero CJK anywhere in DOM, aria-labels, or locale strings
    const enI18n = createTestI18n('en-US')
    const enView = mount(
      <I18nextProvider i18n={enI18n}>
        <CatalogPagination
          page={2}
          pageCount={3}
          rangeStart={61}
          rangeEnd={120}
          totalCount={157}
          onPageChange={onPageChange}
        />
      </I18nextProvider>,
    )
    try {
      const nav = enView.host.querySelector('[data-testid="catalog-pagination"]')!
      expect(nav.getAttribute('aria-label')).toBe('Pagination')
      expect(enView.host.querySelector('[data-testid="pagination-prev"]')?.getAttribute('aria-label')).toBe('Previous page')
      expect(enView.host.querySelector('[data-testid="pagination-next"]')?.getAttribute('aria-label')).toBe('Next page')
      expect(enView.host.querySelector('[data-testid="pagination-page-2"]')?.getAttribute('aria-label')).toBe('Page 2')
      expect(enView.host.querySelector('[data-testid="pagination-summary"]')?.textContent).toBe('Showing 61–120 of 157')
      expect(cjk.test(enView.host.textContent ?? '')).toBe(false)
      for (const el of enView.host.querySelectorAll('[aria-label], [title]')) {
        expect(cjk.test(el.getAttribute('aria-label') ?? '')).toBe(false)
        expect(cjk.test(el.getAttribute('title') ?? '')).toBe(false)
      }
      expect(cjk.test(enUS.backToTop)).toBe(false)
      expect(cjk.test(JSON.stringify(enUS.pagination))).toBe(false)
      expect(zhCN.backToTop).toBe('返回顶部')
      expect(enUS.backToTop).toBe('Back to top')
    } finally {
      enView.unmount()
    }
  })
})

describe('Shell back-to-top and App end-to-end catalog pagination', () => {
  it.each([
    ['zh-CN', false, '返回顶部'],
    ['en-US', true, 'Back to top'],
  ] as const)('shows back-to-top after scrolling in %s (mobile=%s), scrolls to 0 on click, and hides at top', (lng, mobile, expectedLabel) => {
    isMobileViewport = mobile
    const i18n = createTestI18n(lng)
    const view = mount(
      <I18nextProvider i18n={i18n}>
        <Shell section="recipes" route="recipes" activeNav="recipes">
          <div style={{ height: '2400px' }}>Long catalog</div>
        </Shell>
      </I18nextProvider>,
    )
    try {
      const scroller = view.host.querySelector<HTMLDivElement>('[data-content-scroll]')!
      const scrollTo = vi.fn(({ top }: { top: number }) => {
        scroller.scrollTop = top
        scroller.dispatchEvent(new Event('scroll'))
      })
      scroller.scrollTo = scrollTo as unknown as typeof scroller.scrollTo

      expect(view.host.querySelector('[data-testid="content-back-to-top"]')).toBeNull()

      act(() => {
        scroller.scrollTop = 720
        scroller.dispatchEvent(new Event('scroll'))
      })
      const btn = view.host.querySelector<HTMLButtonElement>('[data-testid="content-back-to-top"]')!
      expect(btn).not.toBeNull()
      expect(btn.getAttribute('aria-label')).toBe(expectedLabel)
      expect(btn.getAttribute('title')).toBe(expectedLabel)

      act(() => {
        btn.click()
      })
      expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
      expect(scroller.scrollTop).toBe(0)
      expect(view.host.querySelector('[data-testid="content-back-to-top"]')).toBeNull()
    } finally {
      view.unmount()
    }
  })

  it('paginates /recipes and /creatures/water while keeping total counts, resetting on search, and hiding on /', async () => {
    const i18n = createTestI18n('zh-CN')
    window.history.replaceState(null, '', '/recipes')
    const view = mount(
      <I18nextProvider i18n={i18n}>
        <App />
      </I18nextProvider>,
    )
    try {
      // Recipes (157 total): page 1 shows 60 cards, total badge still reads 157, contribution slot deferred to last page
      expect(view.host.querySelectorAll('.handbook-grid .handbook-card')).toHaveLength(60)
      expect(view.host.querySelector('.handbook-contribute-slot')).toBeNull()
      expect(view.host.querySelector('[data-testid="recipe-filter-all"] [data-facet-count]')?.textContent).toBe('157')
      expect(view.host.querySelector('[data-testid="pagination-summary"]')?.textContent).toBe('第 1–60 项 · 共 157 项')

      // Click page 2 -> shows next 60 cards, distinct from page 1
      const page1FirstTitle = view.host.querySelector('.handbook-grid .handbook-title')?.textContent
      act(() => {
        view.host.querySelector<HTMLButtonElement>('[data-testid="pagination-page-2"]')!.click()
      })
      expect(view.host.querySelectorAll('.handbook-grid .handbook-card')).toHaveLength(60)
      expect(view.host.querySelector('.handbook-grid .handbook-title')?.textContent).not.toBe(page1FirstTitle)
      expect(view.host.querySelector('[data-testid="pagination-summary"]')?.textContent).toBe('第 61–120 项 · 共 157 项')

      // Click page 3 (final page) -> 37 cards + contribution slot
      act(() => {
        view.host.querySelector<HTMLButtonElement>('[data-testid="pagination-page-3"]')!.click()
      })
      expect(view.host.querySelectorAll('.handbook-grid .handbook-card')).toHaveLength(37)
      expect(view.host.querySelector('.handbook-contribute-slot')).not.toBeNull()

      // Searching resets to page 1 and hides pagination when matches fit on 1 page
      const input = view.host.querySelector<HTMLInputElement>('input[type="search"], input[role="searchbox"], input')!
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '胡萝卜')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(view.host.querySelector('[data-testid="catalog-pagination"]')).toBeNull()
      expect(view.host.querySelectorAll('.handbook-grid .handbook-card').length).toBeGreaterThan(0)

      // Clearing search returns to full 157 items on page 1
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(view.host.querySelector('[data-testid="pagination-page-1"]')?.getAttribute('aria-current')).toBe('page')
      expect(view.host.querySelector('[data-testid="pagination-summary"]')?.textContent).toBe('第 1–60 项 · 共 157 项')

      // Navigating to / (15 neighbors) hides pagination completely
      act(() => {
        window.history.replaceState(null, '', '/')
        window.dispatchEvent(new PopStateEvent('popstate'))
      })
      expect(view.host.querySelectorAll('.handbook-grid .handbook-card')).toHaveLength(15)
      expect(view.host.querySelector('[data-testid="catalog-pagination"]')).toBeNull()

      // Navigating to /creatures/water (139 items) starts on page 1 with full 139 count preserved
      act(() => {
        window.history.replaceState(null, '', '/creatures/water')
        window.dispatchEvent(new PopStateEvent('popstate'))
      })
      expect(view.host.querySelectorAll('.handbook-grid .handbook-card')).toHaveLength(60)
      expect(view.host.querySelector('[data-testid="creature-filter-all"] [data-facet-count]')?.textContent).toBe('139')
      expect(view.host.querySelector('[data-testid="pagination-summary"]')?.textContent).toBe('第 1–60 项 · 共 139 项')
    } finally {
      view.unmount()
    }
  })
})
