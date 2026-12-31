import { browserMemory, defineMemoryRecord, memoryPolicy } from '../packages/state-memory/src/core'
import { detectLanguagePreference, saveLanguagePreference } from '../packages/state-memory/src/language'
import { clearArkiveThemePreference, createArkiveThemeStorage } from '../packages/ui/src/arkive-theme-storage'

const languages = ['en-US', 'zh-CN', 'zh-TW', 'ja-JP', 'ko-KR'] as const
const themes = ['auto', 'light', 'dark'] as const
const theme = createArkiveThemeStorage({ legacyKeys: ['meta.theme'], layer: 'global' })

export function catalogLanguage() { return languages.indexOf(detectLanguagePreference(languages, 'zh-CN')) }
export function rememberLanguage(index: number) { saveLanguagePreference(languages[index], languages) }
export function catalogTheme() { return themes.indexOf(theme.get() ?? 'auto') }
export function rememberTheme(index: number) { theme.set(themes[index]) }

const categories = ['all', 'mmorpg', 'singlePlayer', 'survivalAdventure', 'lifeSim']
const catalog = { namespace: 'site', surface: 'games-catalog', schemaVersion: '1.0.0' } as const
const query = defineMemoryRecord({
  ...catalog, id: 'query', ...memoryPolicy.sessionContext('clear-game-search'),
  defaultValue: () => '', validate: (value): value is string => typeof value === 'string',
})
const category = defineMemoryRecord({
  ...catalog, id: 'category', ...memoryPolicy.sessionContext('clear-game-filters'),
  defaultValue: () => 'all',
  validate: (value): value is string => typeof value === 'string' && categories.includes(value),
})
const page = defineMemoryRecord({
  ...catalog, id: 'page', ...memoryPolicy.sessionContext('clear-game-page'),
  defaultValue: () => 1,
  validate: (value): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 1,
})

interface Destination {
  id: string
  gameId: string
  route: string
  timestamp: number
}

const recent = defineMemoryRecord({
  id: 'recent-destinations', namespace: 'site', surface: 'portal', schemaVersion: '1.0.0',
  ...memoryPolicy.recentActivity('clear-recent-activity'),
  defaultValue: (): Destination[] => [],
  validate: (value): value is Destination[] => Array.isArray(value) && value.length <= 10
    && value.every(item => typeof item?.id === 'string' && typeof item.gameId === 'string'
      && typeof item.route === 'string' && Number.isFinite(item.timestamp)),
})

let pending: ReturnType<typeof setTimeout> | undefined
let text = browserMemory.read(query)
let selected = categories.indexOf(browserMemory.read(category))

export function clearLocalData(index: number) {
  switch (index) {
    case 0: return browserMemory.clearStateClass('recent_activity')
    case 1: return browserMemory.clearStateClass('task_draft')
    case 2: browserMemory.clearStateClass('user_preference'); break
    case 3:
      clearTimeout(pending)
      pending = undefined
      browserMemory.clearAll()
      break
    default: throw new RangeError('Invalid local data action')
  }
  clearArkiveThemePreference()
}

export function catalogQuery() { return text }
export function catalogCategory() { return selected }

function flush() {
  if (pending === undefined) return
  clearTimeout(pending)
  pending = undefined
  browserMemory.write(query, text)
}

window.addEventListener('pagehide', flush)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flush()
})

export function rememberCatalog(next: string, index: number) {
  if (text === next && selected === index) return
  if (text !== next) {
    text = next
    clearTimeout(pending)
    pending = setTimeout(flush, 200)
  }
  if (selected !== index) {
    selected = index
    browserMemory.write(category, categories[index])
  }
  browserMemory.write(page, 1)
}

export function visitSite(gameId: string, href: string) {
  flush()
  const route = gameId === 'glimmith' ? `/${new URL(href).hash}` : href
  const destination = { id: `game:${gameId}`, gameId, route, timestamp: Date.now() }
  const others = browserMemory.read(recent).filter(item => item.id !== destination.id)
  browserMemory.write(recent, [destination, ...others].slice(0, 10))
  location.assign(href)
}
