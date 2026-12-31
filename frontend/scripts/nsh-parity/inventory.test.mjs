import { readFileSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { matrix } from '../game-directory.mjs'
import { FEATURES } from '../../apps/meta/src/featureCatalog'
import { VISIBLE_SITES, siteHref } from '../../apps/meta/src/sites'
import { coverage, inventory } from './inventory.mjs'

const read = path => readFileSync(new URL(`../../apps/${path}`, import.meta.url), 'utf8')
const matches = (text, pattern) => Array.from(text.matchAll(pattern), match => match[1])
const routes = inventory()

it('matches live local links, Glimmith hash and catalog classifications', () => {
  for (const site of VISIBLE_SITES) {
    const port = read(`${site.id === 'glimmith' ? 'meta' : site.id}/vite.config.ts`).match(/port: (\d+)/)[1]
    const origin = `http://localhost:${port}`
    const destination = site.id === 'glimmith' ? '/#glimmith/tutorial' : '/'
    expect(new URL(siteHref(site), origin).href).toBe(origin + destination)
  }
  for (const { gameId, path, kind } of FEATURES) {
    const host = coverage.hosts[gameId === 'glimmith' ? 'meta' : gameId]
    expect(host[kind], `${gameId}: ${path}`).toContain(path)
  }
})

function routerPaths(app) {
  const main = read(`${app}/src/main.tsx`)
  if (app === 'meta') {
    const source = read('meta/src/App.tsx')
    const roots = matches(source, /root === '([^']+)'/g)
    const paths = roots.map(root => root === 'glimmith' ? '/#glimmith/tutorial' : root === 'user' ? '/#user/$id' : '/#' + root)
    for (const [key, prefix] of [['ACCOUNT', 'account'], ['NOTIFICATION', 'notifications'], ['PUBLIC_PROFILE', 'user/$id']]) {
      const sections = source.split(`const ${key}_SECTIONS = `)[1].split(']')[0]
      paths.push(...matches(sections, /'([^']+)'/g).map(section => `/#${prefix}/${section}`))
    }
    return ['/', ...paths, ...matches(source, /composer: value === '([^']+)'/g).map(value => `/#forum/${value}`)]
  }
  if (app === 'aion2') {
    const directory = new URL('../../apps/aion2/src/routes/', import.meta.url)
    return readdirSync(directory, { recursive: true }).filter(file => file.endsWith('.tsx') && file !== 'wiki/route.tsx')
      .flatMap(file => matches(read(`aion2/src/routes/${file}`), /createFileRoute\(["']([^"']+)/g))
      .flatMap(path => path.includes('$type') ? ['quest', 'npc', 'item'].map(type => path.replace('$type', type)) : path)
      .map(path => path.replace(/\/$/, '') || '/')
  }
  if (app === 'ro3') return matches(read('ro3/src/navigation.ts'), /^  \w+: '(\/[^']*)'/gm)
  if (app === 'petit-planet') {
    const resolver = read('petit-planet/src/data.ts').split('export function resolvePublicRoute')[1].split('\n}')[0]
    const records = matches(resolver.match(/if \(([^\n]+)\) \{\s*return id \?/)[1], /head === '(\w+)'/g)
    const sections = matches(resolver, /(?:head|clean) === '(\w+)'/g)
    return ['/', ...new Set(sections.map(section => '/' + section)), '/ingredients/$id', ...records.map(section => `/${section}/$id`)]
  }
  if (['oss', 'silverpalace'].includes(app)) return ['/', ...matches(main, /pathname.startsWith\('([^']+)'/g)]
  return matches(main, /\bpath: '([^']+)'/g)
}

it.each(matrix.include)('$app covers router, sitemap and EdgeOne paths', ({ app, domain }) => {
  const router = routerPaths(app)
  expect(router.length).toBeGreaterThan(1)
  expect(new Set(router).size).toBe(router.length)
  const discovered = new Set(router)
  const urls = matches(read(`${app}/public/sitemap.xml`), /<loc>([^<]+)<\/loc>/g)
  expect(urls.length).toBeGreaterThan(0)
  expect(new Set(urls).size).toBe(urls.length)
  for (const url of urls) {
    expect(new URL(url).host).toBe(domain)
    discovered.add(new URL(url).pathname)
  }
  const edge = JSON.parse(read(`${app}/edgeone.json`))
  for (const { source } of [...edge.rewrites, ...edge.redirects ?? []]) {
    const path = source.replace(/\??\*$/, '').replace(/\/index\.html$/, '').replace(/\/$/, '')
    if (source.endsWith('/*') && [...discovered].some(route => route.startsWith(path + '/'))) continue
    discovered.add(path)
  }
  const registered = [...routes.values()].filter(row => row.app === app).map(row => row.path)
  if (app !== 'petit-planet') {
    const canonical = registered.filter(path => !coverage.hosts[app].legacy?.includes(path))
    expect([...router].sort()).toEqual(canonical.sort())
  }
  expect(registered.sort()).toEqual([...discovered].sort())
})

const navigation = {
  aion2: 'components/TopNavbar.tsx', gmzz: 'components/navGroups.ts',
  oss: 'SiteChrome.tsx', silverpalace: 'SiteChrome.tsx', ro3: 'navigation.ts',
  palworld: 'components/encyclopediaNavigation.ts', pbz: 'components/encyclopediaNavigation.ts',
  vrising: 'components/encyclopediaNavigation.ts',
}

it.each(Object.entries(navigation))('%s menu destinations have coverage', (app, file) => {
  const links = matches(read(`${app}/src/${file}`), /["'](\/[\w/$-]*)["']/g)
  expect(links.length).toBeGreaterThan(0)
  const paths = Object.values(coverage.hosts[app]).flat()
  for (const link of links) {
    if (link.includes('$type')) {
      for (const type of ['quest', 'npc', 'item']) expect(paths).toContain(link.replace('$type', type))
    } else expect(paths).toContain(link)
  }
})

it('rejects missing, duplicate and unclassified surfaces', () => {
  const missing = structuredClone(coverage)
  missing.hosts.meta.map = ['/#glimmith']
  expect(() => inventory(missing)).toThrow('missing card destination')
  const duplicate = structuredClone(coverage)
  duplicate.hosts.pbz.wiki.push('/skills')
  expect(() => inventory(duplicate)).toThrow('duplicate')
  const unknown = structuredClone(coverage)
  unknown.hosts.palworld.other = ['/new']
  expect(() => inventory(unknown)).toThrow('invalid class')
})
