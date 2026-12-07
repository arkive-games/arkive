import { describe, expect, it } from 'vitest'
import {
  FEATURES,
  HOME_TOOL_IDS,
  featureHref,
  featuresOf,
  localize,
  matchesTool,
  recentFeatures,
  searchCatalog,
  type GameFeature,
} from './featureCatalog'
import { GLIMMITH_MAP_PATH, SITES, VISIBLE_SITES, type SiteCard } from './sites'

interface EdgeOneConfig {
  rewrites?: { source: string }[]
}

// Every app's deploy rewrites, keyed by app directory. The rewrites are what
// EdgeOne serves a client-side route from, so a path missing here is a link
// that works on the portal's dev server and 404s in production.
const EDGEONE = Object.fromEntries(
  Object.entries(import.meta.glob<EdgeOneConfig>('../../*/edgeone.json', { eager: true, import: 'default' }))
    .map(([file, config]) => [file.split('/').at(-2)!, config]),
)

/** The same match EdgeOne makes: an exact source, or a `*`-suffixed prefix. */
function isServed(gameId: string, path: string): boolean {
  const pathname = new URL(path, 'https://example.test').pathname
  if (pathname === '/') return true
  const sources = (EDGEONE[gameId]?.rewrites ?? []).map((rule) => rule.source)
  return sources.some((source) => source.endsWith('*')
    ? pathname.startsWith(source.slice(0, -1))
    : source === pathname)
}

// Keyed loosely: a game the backend registers before the portal lists it (pbz) is a
// valid id with no catalog names yet, which the fallback already handles.
const SITE_NAMES: Partial<Record<string, string[]>> = {
  oss: ['Order of the Sinking Star'],
  aion2: ['永恒之塔 2', 'AION 2'],
  palworld: ['幻兽帕鲁', 'Palworld'],
  gmzz: ['诡秘之主', 'Lord of Mysteries'],
  ro3: ['仙境传说3', 'Ragnarok Online 3'],
  vrising: ['夜族崛起', 'V Rising'],
  sts2: ['杀戮尖塔2'],
}
const names = (site: SiteCard) => SITE_NAMES[site.id] ?? []

describe('feature catalog', () => {
  it('has unique ids', () => {
    const ids = FEATURES.map((feature) => feature.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it.each(FEATURES.map((feature) => [feature.id, feature] as const))('%s is served by its app', (_, feature) => {
    if (feature.path === GLIMMITH_MAP_PATH) {
      expect(featureHref(feature, SITES.find(site => site.id === feature.gameId))).toBe(GLIMMITH_MAP_PATH)
      expect(new URL(feature.path, 'https://example.test').pathname).toBe('/')
      return
    }
    const app = feature.gameId
    if (!EDGEONE[app] && feature.path === '/') {
      // A static entry page needs no EdgeOne rewrite, including subdirectory mounts.
      const entries = import.meta.glob('../../*/index.html', { query: '?url' })
      expect(Object.keys(entries)).toContain(`../../${app}/index.html`)
      return
    }
    expect(EDGEONE[app], `apps/${app}/edgeone.json is missing`).toBeDefined()
    expect(isServed(app, feature.path), `add ${feature.path} to apps/${app}/edgeone.json`).toBe(true)
  })

  it.each(FEATURES.map((feature) => [feature.id, feature] as const))('%s belongs to a listed game', (_, feature) => {
    expect(SITES.some((site) => site.id === feature.gameId)).toBe(true)
  })

  it('gives every tool a description', () => {
    for (const tool of FEATURES.filter((feature) => feature.kind === 'tool')) {
      expect(tool.description, tool.id).toBeDefined()
    }
  })

  // The homepage shows a module line under every game card; a game with no
  // entries here would render a bare cover and read as an empty site.
  it.each(VISIBLE_SITES.map((site) => site.id))('%s lists at least one feature', (id) => {
    expect(featuresOf(id).length, `add ${id}'s pages to FEATURES`).toBeGreaterThan(0)
  })

  it('keeps unlaunched games off the portal', () => {
    expect(VISIBLE_SITES.some((site) => site.comingSoon)).toBe(false)
  })
})

describe('localize', () => {
  const value = { 'en-US': 'Map', 'zh-CN': '地图', 'zh-TW': '地圖' }
  it('falls back to English for a partial external record', () => {
    expect(localize(value, 'zh-TW')).toBe('地圖')
    expect(localize(value, 'ja-JP')).toBe('Map')
  })
  it('provides Japanese and Korean names and descriptions for every portal feature', () => {
    for (const feature of FEATURES) {
      for (const field of [feature.name, feature.description].filter(value => value !== undefined)) {
        for (const language of ['ja-JP', 'ko-KR'] as const) {
          expect(field[language], feature.id).toBeTruthy()
          expect(localize(field, language)).toBe(field[language])
        }
      }
    }
  })
})

describe('featureHref', () => {
  const site = { ...SITES[0], url: 'https://game.example' } as SiteCard
  const feature = { path: '/?view=wiki&wiki=cards' } as GameFeature

  it('resolves the path, query included, against the site root', () => {
    expect(featureHref(feature, site)).toBe('https://game.example/?view=wiki&wiki=cards')
  })

  it('has no link for a game that is not open', () => {
    expect(featureHref(feature, { ...site, comingSoon: true })).toBeUndefined()
    expect(featureHref(feature, undefined)).toBeUndefined()
  })

  it('keeps the Glimmith feature on the current portal origin', () => {
    const feature = FEATURES.find(entry => entry.id === 'glimmith-map')!
    expect(featureHref(feature, SITES.find(entry => entry.id === 'glimmith'))).toBe(GLIMMITH_MAP_PATH)
  })
})

describe('recentFeatures', () => {
  const now = 1_000_000
  const options = { now, maxAge: 1000 }
  const ids = (destinations: { id: string; timestamp: number }[], extra = {}) =>
    recentFeatures(destinations, SITES, { ...options, ...extra }).map(({ feature }) => feature.id)

  it('keeps feature visits newest first and skips game visits', () => {
    expect(ids([
      { id: 'feature:palworld-breeding', timestamp: now - 1 },
      { id: 'game:ro3', timestamp: now - 2 },
      { id: 'feature:ro3-cards', timestamp: now - 3 },
    ])).toEqual(['palworld-breeding', 'ro3-cards'])
  })

  it('drops expired visits, retired pages and unlaunched games', () => {
    expect(ids([
      { id: 'feature:palworld-breeding', timestamp: now - 1000 },
      { id: 'feature:no-longer-exists', timestamp: now },
    ])).toEqual([])
    const sts2Page = { ...FEATURES[0], id: 'sts2-cards', gameId: 'sts2' } as GameFeature
    expect(recentFeatures([{ id: 'feature:sts2-cards', timestamp: now }], SITES, {
      ...options,
      features: [sts2Page],
    })).toEqual([])
  })

  it('stops at the limit', () => {
    const visits = FEATURES.slice(0, 6).map((feature) => ({ id: `feature:${feature.id}`, timestamp: now }))
    expect(ids(visits, { limit: 3 })).toHaveLength(3)
  })
})

describe('searchCatalog', () => {
  const ids = (query: string) => searchCatalog(query, SITES, names)
    .map((hit) => hit.type === 'game' ? `game:${hit.site.id}` : hit.feature.id)

  it('finds a tool from any locale', () => {
    expect(ids('配种')).toEqual(['palworld-breeding'])
    expect(ids('配種')).toEqual(['palworld-breeding'])
    expect(ids('breeding')).toEqual(['palworld-breeding'])
  })

  it('puts the game first, then lists every page it has', () => {
    const hits = ids('帕鲁')
    expect(hits[0]).toBe('game:palworld')
    expect(hits).toHaveLength(1 + featuresOf('palworld').length)
    // Pages matched only through the game's name keep tools ahead of wiki.
    expect(hits.indexOf('palworld-stat-simulator')).toBeLessThan(hits.indexOf('palworld-fishing'))
  })

  it('ranks a feature matched by name above one matched only by its game', () => {
    const hits = ids('帕鲁图鉴')
    expect(hits[0]).toBe('palworld-pals')
  })

  it('ignores case and spacing', () => {
    expect(ids('v rising')[0]).toBe('game:vrising')
    expect(ids('V型血')).toContain('vrising-vblood')
  })

  it('never offers an unlaunched game', () => {
    expect(ids('杀戮尖塔')).toEqual([])
  })

  it('returns nothing for a blank query', () => {
    expect(ids('  ')).toEqual([])
  })
})

describe('matchesTool', () => {
  const breeding = FEATURES.find((feature) => feature.id === 'palworld-breeding')!
  const names = ['Palworld', '幻兽帕鲁']

  it('matches every tool on an empty query', () => {
    expect(matchesTool(breeding, '  ', names)).toBe(true)
  })

  it('matches name, description, keyword and game, ignoring case and spaces', () => {
    expect(matchesTool(breeding, 'Breeding  CALC', names)).toBe(true)
    expect(matchesTool(breeding, '最短路线', names)).toBe(true)
    expect(matchesTool(breeding, '孵化', names)).toBe(true)
    expect(matchesTool(breeding, '帕鲁', names)).toBe(true)
    expect(matchesTool(breeding, 'palworld', [])).toBe(true)
  })

  it('rejects a query nothing in the tool carries', () => {
    expect(matchesTool(breeding, '积分', names)).toBe(false)
  })
})

describe('Ragnarok reference and tool destinations', () => {
  it('includes the editable handbook in the tool registry without promoting it on the homepage', () => {
    const handbook = FEATURES.find(feature => feature.id === 'ro3-builds')!
    expect(handbook.kind).toBe('tool')
    expect(handbook.path).toBe('/builds')
    expect(handbook.description?.['en-US']).toBeTruthy()
    expect(HOME_TOOL_IDS.has(handbook.id)).toBe(false)
  })
  it('links every reference directly to its canonical category', () => {
    for (const feature of FEATURES.filter(feature => feature.gameId === 'ro3' && feature.kind === 'wiki')) {
      expect(feature.path).toBe('/' + feature.id.slice('ro3-'.length))
    }
  })
})
