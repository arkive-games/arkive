// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://petit-planet.arkive.games/"}
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RouteLink } from './RouteLink'
import { navigate, parseLocationSnapshot, readLocationSnapshot, routeHref, subscribeRoute } from './router'

beforeEach(() => {
  window.history.replaceState(null, '', '/')
})

describe('petit-planet path history router', () => {
  it('builds canonical hash-free hrefs for sections, details, and legacy aliases', () => {
    expect(routeHref('')).toBe('/')
    expect(routeHref('neighbors')).toBe('/')
    expect(routeHref('/neighbors/')).toBe('/')
    expect(routeHref('neighbors/neighbor-yunguo')).toBe('/neighbors/neighbor-yunguo')
    expect(routeHref('recipes')).toBe('/recipes')
    expect(routeHref('recipes/pork-egg-custard')).toBe('/recipes/pork-egg-custard')
    expect(routeHref('plants/flowers')).toBe('/plants/flowers')
    expect(routeHref('creatures/water')).toBe('/creatures/water')
    expect(routeHref('codes')).toBe('/codes')
    expect(routeHref('/codes/')).toBe('/codes')
    expect(routeHref('changelog')).toBe('/changelog')
    expect(routeHref('ingredients/shoot')).toBe('/plants/shoot')
    expect(routeHref('guides')).toBe('/')
  })

  it('parses clean paths and upgrades legacy hash URLs on root or index.html', () => {
    expect(parseLocationSnapshot('/\0')).toEqual({
      raw: 'neighbors',
      route: 'neighbors',
      canonicalPath: '/',
      needsReplace: false,
    })
    expect(parseLocationSnapshot('/recipes/pork-egg-custard\0')).toEqual({
      raw: 'recipes/pork-egg-custard',
      route: 'recipes/pork-egg-custard',
      canonicalPath: '/recipes/pork-egg-custard',
      needsReplace: false,
    })
    expect(parseLocationSnapshot('/codes\0')).toEqual({
      raw: 'codes',
      route: 'codes',
      canonicalPath: '/codes',
      needsReplace: false,
    })
    expect(parseLocationSnapshot('/\0#codes')).toEqual({
      raw: 'codes',
      route: 'codes',
      canonicalPath: '/codes',
      needsReplace: true,
    })
    expect(parseLocationSnapshot('/\0#recipes/pork-egg-custard')).toEqual({
      raw: 'recipes/pork-egg-custard',
      route: 'recipes/pork-egg-custard',
      canonicalPath: '/recipes/pork-egg-custard',
      needsReplace: true,
    })
    expect(parseLocationSnapshot('/index.html\0#plants/flowers')).toEqual({
      raw: 'plants/flowers',
      route: 'plants/flowers',
      canonicalPath: '/plants/flowers',
      needsReplace: true,
    })
    expect(parseLocationSnapshot('/neighbors\0')).toEqual({
      raw: 'neighbors',
      route: 'neighbors',
      canonicalPath: '/',
      needsReplace: true,
    })
    expect(parseLocationSnapshot('/ingredients/shoot\0')).toEqual({
      raw: 'ingredients/shoot',
      route: 'plants/shoot',
      canonicalPath: '/plants/shoot',
      needsReplace: true,
    })
    // A non-root path ignores in-page hashes instead of hijacking the route.
    expect(parseLocationSnapshot('/recipes\0#section')).toEqual({
      raw: 'recipes',
      route: 'recipes',
      canonicalPath: '/recipes',
      needsReplace: false,
    })
    // Percent-encoded segments match their canonical encoded pathname without looping.
    expect(parseLocationSnapshot('/recipes/foo%20bar\0')).toEqual({
      raw: 'recipes/foo bar',
      route: 'recipes/foo bar',
      canonicalPath: '/recipes/foo%20bar',
      needsReplace: false,
    })
  })

  it('navigates via pushState and notifies subscribers on navigate and popstate', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeRoute(listener)
    try {
      navigate('recipes/pork-egg-custard')
      expect(window.location.pathname).toBe('/recipes/pork-egg-custard')
      expect(window.location.hash).toBe('')
      expect(readLocationSnapshot()).toBe('/recipes/pork-egg-custard\0')
      expect(listener).toHaveBeenCalledTimes(1)

      // Navigating to the same route does not push a duplicate history entry.
      navigate('recipes/pork-egg-custard')
      expect(listener).toHaveBeenCalledTimes(1)

      navigate('neighbors')
      expect(window.location.pathname).toBe('/')
      expect(listener).toHaveBeenCalledTimes(2)

      window.dispatchEvent(new PopStateEvent('popstate'))
      expect(listener).toHaveBeenCalledTimes(3)
    } finally {
      unsubscribe()
    }
  })

  it('intercepts plain left clicks in RouteLink and lets modified clicks pass through', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(() => root.render(<RouteLink to="plants/flowers">Flowers</RouteLink>))
      const anchor = host.querySelector('a')!
      expect(anchor.getAttribute('href')).toBe('/plants/flowers')

      await act(async () => {
        anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true }))
      })
      expect(window.location.pathname).toBe('/')

      await act(async () => {
        anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))
      })
      expect(window.location.pathname).toBe('/plants/flowers')
    } finally {
      await act(() => root.unmount())
      host.remove()
    }
  })
})
