import assert from 'node:assert/strict'
import { SHELL_FILE } from './prerender-lib.mjs'

// Match real records, never the loading skeleton, toolbar or error message.
const history = { '/changelog': '[data-testid="changelog-entry"][data-version] ul > li' }
export const records = {
  meta: { '/': 'main a.home-slide[href]' },
  palworld: {
    '/breeding': 'main a[href^="/pals/"]',
    '/stat-simulator': 'main button[data-testid="sim-pal-picker"][data-has-options="true"]',
  },
  vrising: history,
  ro3: {
    ...history,
    '/builds': 'main .ro3-bm .bm-track.cls button:nth-child(7)',
    '/skills': 'main .profession-wiki ol[data-skills-ready="true"]',
  },
  silverpalace: history,
  oss: history,
  aion2: { '/wiki': '[data-testid="wiki-home"] a[data-testid^="wiki-group-"]' },
  gmzz: { ...history, '/reforge': '[data-testid="reforge-sections"] article[data-testid^="reforge-grace-"] h4' },
  pbz: {
    ...history,
    '/items': 'a[data-testid="wiki-tile"][href^="/items/"]:not([href="/items/"]) > span:first-of-type',
    '/medicines': 'a[data-testid="wiki-tile"][href^="/medicines/"] > span:first-of-type',
  },
  'petit-planet': { ...history, '/codes': '[data-testid="codes-grid"] article[data-code] code' },
}

// The existing deployment probes are also required snapshots. Other sitemap
// entries may fall back to the SPA, with a per-route warning in the build log.
export const required = {
  meta: ['/'],
  aion2: ['/wiki'],
  palworld: ['/breeding'],
  vrising: ['/changelog'],
  ro3: ['/changelog', '/builds'],
  gmzz: ['/changelog', '/reforge'],
  pbz: ['/changelog', '/items'],
  silverpalace: ['/changelog'],
  oss: ['/changelog'],
  'petit-planet': ['/changelog', '/codes'],
}

export function requireSnapshots(app, paths) {
  assert(Object.hasOwn(required, app), `Missing snapshot policy for ${app}`)
  for (const path of required[app]) assert(paths.includes(path), `Missing required snapshot: ${app}${path}`)
}

// Fragments (e.g. /#forum) are client-only; they never travel over HTTP.
// Query variants normally boot the SPA. Shared code links keep the public
// snapshot; the app still reads the original query when choosing a language.
export function probes(app) {
  const checks = []
  const snapshot = (path, route = path) => checks.push({ path, route })
  const shell = (path) => checks.push({ path, shell: true })
  const redirect = (path, location) => checks.push({ path, location })
  for (const route of required[app]) {
    snapshot(route)
    if (route === '/') {
      snapshot('/index.html', '/')
      snapshot('/?lng=en-US', '/')
      continue
    }
    if (route !== '/changelog' && route !== '/breeding' && !(app === 'ro3' && route === '/builds')) {
      redirect(route + '/', route)
      // PBZ has a dynamic /items/$id route. Reserve the file name before
      // the detail wildcard so it can never be interpreted as an item ID.
      if (app === 'pbz' && route === '/items') redirect(route + '/index.html', route)
      else snapshot(route + '/index.html', route)
    } else {
      // Legacy deep links: the registered wildcard still serves the SPA.
      shell(route + '/')
      shell(route + '/index.html')
    }
    if (app === 'petit-planet' && route === '/codes') {
      for (const query of ['utm_source=share', 'lang=en', 'lng=en-US', 'utm_source=share&lng=zh-CN']) {
        snapshot(route + '?' + query, route)
        snapshot(route + '/?' + query, route)
      }
    } else {
      shell(route + '?lng=en-US')
      shell(route + '/?lng=en-US')
    }
  }
  if (app === 'ro3') {
    shell('/builds?build=share')
    shell('/skills?line=archer&route=marksman')
  }
  if (app === 'aion2') {
    for (const type of ['quest', 'npc', 'item']) {
      shell('/wiki/' + type)
      shell('/wiki/' + type + '?lng=en-US')
      shell('/wiki/' + type + '/1')
    }
  }
  if (app === 'pbz') {
    shell('/items/index.html?lng=en-US')
    shell('/items/Item_001')
    shell('/items/ShaqiHexin?lng=en-US')
  }
  if (app === 'meta') {
    shell('/user?deploy-check')
    redirect('/petit-planet', 'https://petit-planet.arkive.games/')
    redirect('/petit-planet/', 'https://petit-planet.arkive.games/')
  }
  return checks
}

// Model only the literal and trailing-star forms used by the probes. EdgeOne
// matches path plus query, with redirects before rewrites, first match wins.
export function checkConfig(app, config) {
  const rewrites = config.rewrites ?? []
  for (const { path, route, location } of probes(app)) {
    const matches = ({ source }) => source.endsWith('*') ? path.startsWith(source.slice(0, -1)) : path === source
    const redirect = config.redirects?.find(matches)
    if (location) {
      assert.equal(redirect?.statusCode, 301, `${path}: expected 301`)
      assert.equal(redirect.destination, location, `${path}: wrong redirect`)
      continue
    }
    assert(!redirect, `${path}: unexpected redirect`)
    const rewrite = rewrites.find(matches)
    if (route && (route === '/' || path.endsWith('/index.html'))) {
      assert(!rewrite, `${path}: static file shadowed by ${rewrite?.source}`)
    } else {
      const expected = route ? route + '/index.html' : '/' + SHELL_FILE
      assert.equal(rewrite?.destination, expected, `${path}: expected ${expected}`)
    }
  }
}
