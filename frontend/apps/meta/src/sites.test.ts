import { afterEach, describe, expect, it, vi } from 'vitest'
import metaEdgeOne from '../edgeone.json'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

async function loadSites(dev: boolean, env: Record<string, string | undefined> = {}) {
  vi.resetModules()
  vi.stubEnv('DEV', dev)
  vi.stubEnv('PROD', !dev)
  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value)
  }
  return import('./sites')
}

describe('Order of the Sinking Star launch', () => {
  it('lists the live site in the production directory', async () => {
    const { VISIBLE_SITES } = await loadSites(false)
    expect(VISIBLE_SITES.find(site => site.id === 'oss')).toMatchObject({
      url: 'https://oss.arkive.games',
      kind: 'offline',
    })
  })

  it('keeps the fixed local app port in development', async () => {
    const { VISIBLE_SITES } = await loadSites(true)
    expect(VISIBLE_SITES.find(site => site.id === 'oss')?.url).toBe('http://localhost:15181')
  })

  it('lets the environment override the production URL', async () => {
    const { VISIBLE_SITES } = await loadSites(false, { VITE_OSS_URL: 'https://oss.example.test' })
    expect(VISIBLE_SITES.find(site => site.id === 'oss')?.url).toBe('https://oss.example.test')
  })

  it('does not advertise an unavailable Toy build', async () => {
    const { VISIBLE_SITES } = await loadSites(false, { VITE_TOY: '1' })
    expect(VISIBLE_SITES.some(site => site.id === 'oss')).toBe(false)
  })
})

describe('Petit Planet standalone launch', () => {
  it('points to the standalone host in production', async () => {
    const { VISIBLE_SITES } = await loadSites(false)
    expect(VISIBLE_SITES.find(site => site.id === 'petit-planet')).toMatchObject({
      url: 'https://petit-planet.arkive.games',
      kind: 'online',
    })
  })

  it('keeps the fixed local app port in development', async () => {
    const { VISIBLE_SITES } = await loadSites(true)
    expect(VISIBLE_SITES.find(site => site.id === 'petit-planet')?.url).toBe('http://localhost:15182')
  })

  it('lets the environment override the production URL', async () => {
    const { VISIBLE_SITES } = await loadSites(false, { VITE_PETIT_PLANET_URL: 'https://pp.example.test' })
    expect(VISIBLE_SITES.find(site => site.id === 'petit-planet')?.url).toBe('https://pp.example.test')
  })

  it('does not advertise an unavailable Toy build', async () => {
    const { VISIBLE_SITES } = await loadSites(false, { VITE_TOY: '1' })
    expect(VISIBLE_SITES.some(site => site.id === 'petit-planet')).toBe(false)
  })

  it('permanently redirects legacy portal paths to the standalone host', () => {
    expect(metaEdgeOne.redirects).toEqual(expect.arrayContaining([
      { source: '/petit-planet', destination: 'https://petit-planet.arkive.games/', statusCode: 301 },
      { source: '/petit-planet?*', destination: 'https://petit-planet.arkive.games/', statusCode: 301 },
      { source: '/petit-planet/', destination: 'https://petit-planet.arkive.games/', statusCode: 301 },
      { source: '/petit-planet/*', destination: 'https://petit-planet.arkive.games/:splat', statusCode: 301 },
    ]))
  })
})
