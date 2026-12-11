import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { afterEach, expect, it, vi } from 'vitest'

const appRequire = createRequire(new URL('../apps/aion2/package.json', import.meta.url))
const { parse } = appRequire('yaml')
const workflow = parse(readFileSync(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8'))
const { app: projects, include } = workflow.jobs['build-deploy'].strategy.matrix
const portal = include.find(project => project.app === 'meta')

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it('links every deployed game from the production directory', async () => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_TOY', '')
  const { VISIBLE_SITES, siteHref } = await import('../apps/meta/src/sites')
  const expected = [
    ...projects.filter(id => id !== 'meta').map(id => [id, 'https://' + include.find(project => project.app === id).domain]),
    ...(portal.portal_games ?? []).map(id => [id, 'https://' + portal.domain + '/' + id + '/']),
  ]
  for (const [id, url] of expected) {
    const cards = VISIBLE_SITES.filter(site => site.id === id)
    expect(cards, 'Deployed game missing or duplicated in All Games: ' + id).toHaveLength(1)
    expect(new URL(siteHref(cards[0]), 'https://' + portal.domain).href).toBe(new URL(url).href)
  }
})
