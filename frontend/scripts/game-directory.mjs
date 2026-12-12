import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const { parse } = createRequire(new URL('../apps/aion2/package.json', import.meta.url))('yaml')
const workflow = parse(readFileSync(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8'))
export const matrix = workflow.jobs['build-deploy'].strategy.matrix
export const portal = matrix.include.find(row => row.app === 'meta')
export const home = 'https://' + portal.domain
// Portal-native routes have no project of their own. Register the exact public
// destination here independently of the card so a typo cannot bless itself.
const nativeRoutes = { glimmith: '/#glimmith/tutorial' }

export function destinations({ app, include }) {
  assert.deepEqual(include.map(row => row.app).sort(), [...app].sort(), 'deployment rows')
  assert.equal(new Set(app).size, app.length, 'duplicate deployment')
  const meta = include.find(row => row.app === 'meta')
  const origin = 'https://' + meta.domain
  const routes = new Map()
  function add(id, href) {
    assert.ok(!routes.has(id), id + ': duplicate owner')
    const url = new URL(href, origin)
    assert.ok(![...routes.values()].includes(url.href) && url.href !== origin + '/', id + ': duplicate URL')
    routes.set(id, url.href)
  }
  for (const row of include) {
    assert.ok(row.domain && row.project, row.app + ': incomplete deployment')
    if (row !== meta) add(row.app, 'https://' + row.domain)
  }
  for (const id of meta.portal_games ?? []) add(id, '/' + id + '/')
  for (const [id, href] of Object.entries(nativeRoutes)) add(id, href)
  return routes
}

export function checkDirectory(sites, visible, href, deployments = matrix) {
  const routes = destinations(deployments)
  const ids = sites.map(site => site.id)
  assert.equal(new Set(ids).size, ids.length, 'duplicate registration')
  for (const site of sites.filter(site => site.comingSoon)) {
    assert.ok(!href(site) && !visible.some(card => card.id === site.id), site.id + ': hidden card exposed')
  }
  assert.deepEqual(visible.map(site => site.id).sort(), [...routes.keys()].sort(), 'directory and owners differ')
  for (const card of visible) {
    assert.ok(!card.comingSoon && sites.some(site => site.id === card.id && !site.comingSoon), card.id)
    assert.ok(href(card), card.id + ': missing URL')
    assert.equal(new URL(href(card), home).href, routes.get(card.id), card.id + ': wrong destination')
  }
}
