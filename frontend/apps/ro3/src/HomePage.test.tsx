// @vitest-environment jsdom
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HomeHero, HomePage } from './HomePage'
import { HOME_CLASS_ENTRIES, OFFICIAL_NEWS, resolveOfficialMilestone } from './homeData'
import { PROFESSION_LINES } from './professionCatalog'
import { readProfessionTarget, replaceProfessionTarget } from './professionLinks'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let container: HTMLDivElement | null = null
let root: ReturnType<typeof createRoot> | null = null

afterEach(() => {
  if (root) {
    act(() => root!.unmount())
    root = null
  }
  container?.remove()
  container = null
  window.sessionStorage.clear()
  window.localStorage.clear()
})

function renderHome(onNavigate = vi.fn(), now = new Date('2026-12-29T13:00:00+08:00')) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => {
    root!.render(
      <>
        <HomeHero onNavigate={onNavigate} now={now} />
        <HomePage onNavigate={onNavigate} now={now} />
      </>,
    )
  })
  return { container, onNavigate }
}

describe('RO3 official milestone expiration', () => {
  it('shows recruiting through 2027-01-10 CST, upcoming until 2027-01-14, and expires on 2027-01-15', () => {
    expect(resolveOfficialMilestone(new Date('2026-12-29T13:00:00+08:00'))).toBe('recruiting')
    expect(resolveOfficialMilestone(new Date('2027-01-10T23:59:59+08:00'))).toBe('recruiting')
    expect(resolveOfficialMilestone(new Date('2027-01-11T00:00:00+08:00'))).toBe('upcoming')
    expect(resolveOfficialMilestone(new Date('2027-01-14T23:59:59+08:00'))).toBe('upcoming')
    expect(resolveOfficialMilestone(new Date('2027-01-15T00:00:00+08:00'))).toBe('expired')
  })

  it('hides the recruiting badge once recruitment closes and removes the milestone banner after test launch', () => {
    const { container: upcomingDom } = renderHome(vi.fn(), new Date('2027-01-12T10:00:00+08:00'))
    expect(upcomingDom.textContent).toContain('即将开测')
    expect(upcomingDom.textContent).not.toContain('招募中')

    act(() => root!.unmount())
    root = null
    container?.remove()

    const { container: expiredDom } = renderHome(vi.fn(), new Date('2027-01-16T10:00:00+08:00'))
    expect(expiredDom.querySelector('[data-testid="home-official-milestone"]')).toBeNull()
    expect(expiredDom.textContent).not.toContain('招募中')
  })
})

describe('RO3 homepage navigation and player-facing copy', () => {
  it('links to the build manual, all seven encyclopedias, and verified official news articles', () => {
    const onNavigate = vi.fn()
    const { container: dom } = renderHome(onNavigate)

    const buildsCard = dom.querySelector<HTMLAnchorElement>('[data-testid="home-builds-card"]')
    expect(buildsCard?.getAttribute('href')).toBe('/builds')
    act(() => {
      buildsCard?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))
    })
    expect(onNavigate).toHaveBeenCalledWith('builds')

    for (const view of ['skills', 'cards', 'equipment', 'talents', 'pets', 'monsters', 'souls']) {
      const link = dom.querySelector<HTMLAnchorElement>(`[data-testid="home-wiki-${view}"]`)
      expect(link?.getAttribute('href')).toBe(`/${view}`)
    }

    for (const item of OFFICIAL_NEWS) {
      const newsLink = dom.querySelector<HTMLAnchorElement>(`a[href="${item.url}"]`)
      expect(newsLink).not.toBeNull()
      expect(newsLink?.getAttribute('target')).toBe('_blank')
    }
  })

  it('shares the selected profession through both the link and normal navigation', () => {
    const onNavigate = vi.fn()
    const { container: dom } = renderHome(onNavigate)
    for (const line of PROFESSION_LINES) {
      const link = dom.querySelector<HTMLAnchorElement>(`[data-testid="home-class-${line.id}"]`)!
      const target = { line: line.id, route: HOME_CLASS_ENTRIES.find(item => item.id === line.id)?.defaultRouteId }
      expect(link.pathname).toBe('/skills')
      expect(readProfessionTarget(link.search)).toEqual(target)
      act(() => link.click())
      expect(onNavigate).toHaveBeenLastCalledWith('wiki-skills', target)
    }
  })

  it('rejects ambiguous links and never applies a different profession’s branch', () => {
    expect(readProfessionTarget('?line=unknown')).toBeUndefined()
    expect(readProfessionTarget('?line=archer&line=thief')).toBeUndefined()
    expect(readProfessionTarget('?line=archer&route=blade')).toEqual({ line: 'archer', route: 'marksman' })
    expect(readProfessionTarget('?route=blade')).toBeUndefined()
  })

  it('updates the current history entry without losing unrelated state', () => {
    window.history.replaceState({ ro3NavigationIndex: 4 }, '', '/skills?lang=zh-CN&line=archer&route=marksman#top')
    const depth = window.history.length
    replaceProfessionTarget({ line: 'magician', route: 'fireEarth' })
    expect(window.location.search).toBe('?lang=zh-CN&line=magician&route=fireEarth')
    expect(window.location.hash).toBe('#top')
    expect(window.history.state.ro3NavigationIndex).toBe(4)
    expect(window.history.length).toBe(depth)
    window.history.replaceState(null, '', '/')
  })

  it('omits internal client-sync and audit copy from the player-facing homepage', () => {
    const { container: dom } = renderHome()
    const text = dom.textContent ?? ''
    expect(text).not.toContain('0.0.1.14')
    expect(text).not.toContain('核对来源')
    expect(text).not.toContain('实机配置')
  })
})
