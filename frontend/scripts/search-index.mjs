import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { MAX_REWRITES } from './prerender-lib.mjs'
import { probes } from './snapshot-routes.mjs'

// Read only the approved site matrix, never the workspace or artifact hosts.
const deploy = readFileSync(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8')
export const sites = [...deploy.matchAll(/- app: (\S+)\s+project: \S+\s+domain: (\S+)/g)]
  .map(([, app, domain]) => ({ app, domain }))

const namespace = 'http://www.sitemaps.org/schemas/sitemap/0.9'
const matches = (source, route) => source.endsWith('*') ? route.startsWith(source.slice(0, -1)) : source === route

// Source maps are reviewed seeds. Fail closed on an unexpected robots policy
// rather than interpreting a new directive as permission to publish.
export function indexPolicy(app, robots, config) {
  const origin = 'https://' + sites.find(site => site.app === app).domain
  const lines = robots.split(/\r?\n/).map(line => line.split('#')[0].trim()).filter(Boolean)
  assert(lines.includes('User-agent: *') && lines.includes('Sitemap: ' + origin + '/sitemap.xml'), 'Wrong robots policy')
  const blocked = []
  for (const line of lines) {
    if (['User-agent: *', 'Allow: /', 'Sitemap: ' + origin + '/sitemap.xml'].includes(line)) continue
    assert.match(line, /^Disallow: \/[\w/-]*$/, 'Unreviewed robots directive')
    blocked.push(line.slice('Disallow: '.length))
  }
  const allowed = route => /^\/(?:[\w-]+(?:\/[\w-]+)*)?$/.test(route)
    && !/^\/(?:user|score\/c|tools\/build\/c)(?:\/|$)/.test(route)
    && !blocked.some(prefix => route.startsWith(prefix))
    && !config.redirects?.some(rule => matches(rule.source, route))
    && (route === '/' || config.rewrites?.some(rule => matches(rule.source, route)))
  return { origin, allowed }
}

export function readIndex(xml, policy) {
  const { window } = new JSDOM(xml, { contentType: 'application/xml' })
  try {
    const root = window.document.documentElement
    assert(root.localName === 'urlset' && root.namespaceURI === namespace, 'Expected a sitemap')
    const paths = [...root.children].map(node => {
      const loc = node.querySelector('loc')?.textContent.trim()
      const route = new URL(loc).pathname
      assert(node.localName === 'url' && node.querySelectorAll('loc').length === 1
        && loc === policy.origin + route && policy.allowed(route), 'Not a public canonical route: ' + loc)
      return route
    })
    assert(paths.includes('/') && new Set(paths).size === paths.length, 'Missing home or duplicate URL')
    return paths
  } finally {
    window.close()
  }
}

export function writeIndex(routes, policy) {
  const rows = routes.map(route => '  <url><loc>' + policy.origin + route + '</loc></url>')
  const xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="' + namespace + '">', ...rows, '</urlset>', ''].join('\n')
  assert.deepEqual(readIndex(xml, policy), routes)
  return xml
}

// Shipped only in production HTML. A client-side navigation does not reload
// the head: never leave a catalog's canonical on a record or a shared build.
// Replace the element rather than mutate it, since an outgoing page can still
// hold a reference and remove its own canonical during React cleanup.
function followCanonical(origin, paths) {
  let previous = location.pathname
  function sync() {
    const path = location.pathname
    if (path === previous) return
    previous = path
    document.head.querySelector('link[rel="canonical"]')?.remove()
    if (!paths.includes(path)) return
    const link = document.createElement('link')
    link.rel = 'canonical'
    link.href = origin + path
    document.head.append(link)
  }
  window.navigation?.addEventListener('currententrychange', sync)
  window.addEventListener('popstate', sync)
}

export function withCanonicals(shell, app, origin, paths) {
  // The portal uses hash views; Petit Planet owns its per-record JSON-LD
  // and canonical lifecycle, including records outside the sitemap.
  if (app === 'meta' || app === 'petit-planet') return shell
  const args = JSON.stringify([origin, paths]).replaceAll('<', '\\u003c')
  const script = '<script>(' + followCanonical.toString() + ')(...' + args + ')</script>'
  return shell.replace('</body>', () => script + '\n</body>')
}

// Follow only first-party record links from their own public catalogs. Never
// enumerate IDs, saved builds, user content, filters or unknown route families.
const catalogs = {
  palworld: ['pals', 'active-skills', 'items', 'buildings', 'merchants', 'dungeons', 'quests'],
  pbz: ['weapons', 'phantom-edges', 'accessories', 'medicines', 'items', 'enemies'],
  'petit-planet': ['neighbors', 'recipes', 'plants', 'creatures'],
  vrising: ['vblood'],
}

export function linkedPages(app, pages, seeds, policy, config) {
  const seen = new Set([...seeds, ...probes(app).filter(p => p.shell).map(p => p.path)])
  const groups = new Map()
  for (const { route, links } of pages) {
    for (const href of links) {
      if (seen.has(href) || !policy.allowed(href)) continue
      const [, family, id, slug, extra] = href.split('/')
      if (app === 'aion2') {
        if (family !== 'wiki' || !['quest', 'npc', 'item'].includes(id) || !slug || extra) continue
        if (route === '/wiki') {
          if (!/^[a-z-]+$/.test(slug)) continue
        } else if (!route.startsWith('/wiki/' + id + '/') || !/^\d+$/.test(slug)) continue
      } else {
        if (!catalogs[app]?.includes(family) || !id || slug) continue
        if (route !== (family === 'neighbors' ? '/' : '/' + family)) continue
      }
      seen.add(href)
      if (!groups.has(route)) groups.set(route, [])
      groups.get(route).push(href)
    }
  }
  // Spend the remaining exact rewrites round-robin in catalog order. Reserve
  // every seed even if a transient data outage skipped one on this build.
  const limit = MAX_REWRITES - (config.rewrites?.length ?? 0) - (seeds.length - 1)
  const paths = []
  for (let i = 0; paths.length < limit; i++) {
    const batch = [...groups.values()].map(group => group[i]).filter(Boolean)
    if (!batch.length) break
    paths.push(...batch.slice(0, limit - paths.length))
  }
  return paths
}

// Complete the static navigation for readers without JS. The existing React
// mount replaces this along with the rest of the snapshot.
export function linkMissingEntries(app, pages) {
  const home = pages.find(page => page.route === '/')
  const reachable = new Set()
  const byRoute = new Map(pages.map(page => [page.route, page]))
  function visit(route) {
    if (reachable.has(route)) return
    reachable.add(route)
    for (const link of byRoute.get(route)?.links ?? []) visit(link)
  }
  visit('/')
  const missing = []
  for (const page of pages) {
    if (reachable.has(page.route)) continue
    missing.push([page.route, page.heading || page.title])
    visit(page.route)
  }
  if (app === 'meta') {
    for (const site of sites.filter(site => site.app !== 'meta')) {
      const url = 'https://' + site.domain
      if (reachable.has(url) || reachable.has(url + '/')) continue
      const html = readFileSync(new URL('../apps/' + site.app + '/index.html', import.meta.url), 'utf8')
      missing.push([url + '/', html.match(/<title>([^<]+)<\/title>/)[1]])
    }
  }
  if (!missing.length) return
  const nav = JSDOM.fragment('<nav></nav>').firstChild
  for (const [href, label] of missing) {
    const link = nav.ownerDocument.createElement('a')
    link.setAttribute('href', href)
    link.textContent = label
    nav.append(link, ' ')
  }
  home.rootHtml += nav.outerHTML
}
