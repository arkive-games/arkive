// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://example.test/?private=hidden"}
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, expect, it, vi } from 'vitest'
import { browserMemory } from '@gamemap/state-memory'
import { CatalogFacetTrack } from '@gamemap/ui'
import { EntryCorrection } from './EntryCorrection'
import { FishCollectionActions, FishOwnedButton, FishUnownedControl } from './FishCollectionView'
import {
  activeProgressScopes,
  collectionMemory,
  collectionProgressMapKeys,
  remoteScopeIds,
  selectCollection,
  useCatalogCollection,
  type CollectionSelection,
} from './collections'
import { ownedFishMemory } from './fishCollection'
import { draftArtworkQuality } from './artworkQuality'
import { creatures } from './creatures'
import { cropFamilies, plantQuality, specimenByRoute } from './specimens'
import { flowerFamilies } from './flowers'
import { App } from './App'
import { CropFamilyList, FlowerFamilyList } from './CropCatalogView'
import { catalogRows, catalogText } from './data'

const api = vi.hoisted(() => ({
  createSiteFeedback: vi.fn(),
  getMapProgress: vi.fn(),
  setMapMarkerProgress: vi.fn(),
  clearMapProgress: vi.fn(),
}))
const session = vi.hoisted(() => ({
  enabled: true,
  user: { id: 'player' } as { id: string } | null,
  status: 'authenticated' as 'loading' | 'anonymous' | 'authenticated',
  client: { requestClient: {} },
}))
const accountDialogProps = vi.hoisted(() => ({ last: null as null | { open: boolean; onOpenChange: (open: boolean) => void } }))

vi.mock('@gamemap/api-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@gamemap/api-core')>()
  return {
    ...actual,
    createSiteFeedback: api.createSiteFeedback,
    getMapProgress: api.getMapProgress,
    setMapMarkerProgress: api.setMapMarkerProgress,
    clearMapProgress: api.clearMapProgress,
    result: (p: Promise<unknown>) => p,
  }
})
vi.mock('@gamemap/auth', () => ({
  useAuth: () => session,
  authStringsFor: () => ({}),
  ArkiveAccountControl: () => null,
  AccountDialog: (props: { open: boolean; onOpenChange: (open: boolean) => void }) => {
    accountDialogProps.last = props
    return props.open ? <div data-testid="mock-account-dialog" /> : null
  },
}))
vi.mock('react-i18next', () => ({
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { resolvedLanguage: 'zh-CN' },
  }),
}))
vi.mock('./Shell', () => ({
  Shell: ({ children }: { children: ReactNode }) => <>{children}</>,
}))
vi.mock('@gamemap/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@gamemap/ui')>()
  const wrapper = ({ children }: { children: ReactNode }) => <>{children}</>
  return {
    ...actual,
    Dialog: wrapper,
    DialogContent: wrapper,
    DialogTrigger: wrapper,
    DialogTitle: wrapper,
    DialogDescription: wrapper,
    Button: 'button',
  }
})

beforeEach(() => {
  localStorage.clear()
  session.enabled = true
  session.status = 'authenticated'
  session.user = { id: 'player' }
  accountDialogProps.last = null
  api.createSiteFeedback.mockReset()
  api.getMapProgress.mockReset()
  api.setMapMarkerProgress.mockReset()
  api.clearMapProgress.mockReset()
})

const confirmedBlueFishIds = [
  'creature-water-41002', 'creature-water-41006', 'creature-water-41012', 'creature-water-41019', 'creature-water-41020',
  'creature-water-41048', 'creature-water-41059', 'creature-water-41061', 'creature-water-41071', 'creature-water-41251',
  'creature-water-41254', 'creature-water-41263', 'creature-water-41268', 'creature-water-41270', 'creature-water-41271',
  'creature-water-41286', 'creature-water-41296', 'creature-water-41083', 'creature-water-41084', 'creature-water-41303',
  'creature-water-41024', 'creature-water-41067', 'creature-water-41252', 'creature-water-41277', 'creature-water-41295',
] as const

it('keeps the old water store and isolates all four plant categories, creature and recipe IDs', () => {
  expect(collectionMemory.water).toBe(ownedFishMemory)
  expect(new Set(Object.values(collectionMemory).map(s => s.record.surface + '/' + s.record.id)).size).toBe(7)
  expect(selectCollection('plants')).toBe('allPlants')
  expect(selectCollection('plants', undefined, 'crop')).toBe('crop')
  expect(selectCollection('plants', undefined, 'flowers')).toBe('flowers')
  expect(selectCollection('plants', undefined, 'scenery')).toBe('scenery')
  expect(selectCollection('plants', undefined, 'forage')).toBe('forage')
  expect(selectCollection('plants', 'flower-50146')).toBe('flowers')
  expect(selectCollection('plants', 'specimen-30222')).toBe('crop')
  expect(selectCollection('plants', 'tomato')).toBe('crop')
  expect(selectCollection('plants', 'specimen-50134')).toBe('scenery')
  expect(selectCollection('plants', 'shoot')).toBe('forage')
  expect(selectCollection('plants', 'specimen-50000')).toBe('forage')
  expect(selectCollection('neighbors')).toBe('none')
  expect(selectCollection('recipes')).toBe('recipes')
  expect(selectCollection('codes')).toBe('codes')
  for (const c of creatures) expect(selectCollection('creatures', c.id)).toBe(c.category)

  // Every server progress map key is unique, stable, and within the 128-char backend limit.
  const mapKeys = Object.values(collectionProgressMapKeys)
  expect(new Set(mapKeys).size).toBe(9)
  for (const key of mapKeys) expect(key.length).toBeGreaterThan(0)
  for (const key of mapKeys) expect(key.length).toBeLessThanOrEqual(128)

  // Every plant catalog row belongs to exactly one of the four plant progress scopes.
  const allPlants = catalogRows('plants', 'en-US', '', '')
  const plantScopes = ['crop', 'flowers', 'scenery', 'forage'] as const
  for (const row of allPlants) {
    const owners = plantScopes.filter(scope => remoteScopeIds[scope].has(row.id))
    expect(owners).toHaveLength(1)
  }
  expect(activeProgressScopes('none')).toEqual([])
  expect(activeProgressScopes('codes')).toEqual(['codes'])
  expect(activeProgressScopes('allPlants')).toEqual(['crop', 'flowers', 'scenery', 'forage'])
  expect(activeProgressScopes('allCreatures')).toEqual(['water', 'land', 'coast'])
})

it('enforces blue-minimum rarity across all 317 aquatic, land, and coastal creatures with zero white tier', () => {
  for (const id of confirmedBlueFishIds) {
    const fish = creatures.find(c => c.id === id)
    expect(fish?.category).toBe('water')
    expect(fish?.quality).toBe('blue')
    expect(draftArtworkQuality('creatures', id)).toBe('blue')
  }
  for (const [category, neutral, white, blue, purple, gold] of [
    ['water', 0, 0, 30, 68, 41],
    ['land', 0, 0, 31, 45, 20],
    ['coast', 0, 0, 20, 38, 24],
  ] as const) {
    const rows = creatures.filter(c => c.category === category)
    const count = (quality?: string) => rows.filter(c => (c.quality as string | undefined) === quality).length
    expect([count(), count('white'), count('blue'), count('purple'), count('gold')]).toEqual([neutral, white, blue, purple, gold])
    for (const c of rows) expect(draftArtworkQuality('creatures', c.id)).toBe(c.quality)
  }
})

it('groups 85 crops into 17 families with verified Plump Tomato detail evidence and real stage paths', () => {
  expect(cropFamilies).toHaveLength(17)
  expect(cropFamilies.every(f => f.members.length === 5)).toBe(true)
  expect(cropFamilies[0].key).toBe('tomato')
  expect(cropFamilies[1].key).toBe('wheat')
  const plumpTomato = specimenByRoute.get('specimen-30222')!
  expect(plumpTomato).toMatchObject({
    id: 30222,
    family: 'tomato',
    number: '004',
    grade: 'purple',
    score: 15,
    origin: 'allregions',
    days: 2,
    harvests: 3,
    descZh: '从番茄株上采摘下来的果实，非常丰硕，在发自己的“光”。',
  })
  expect(plumpTomato.stages?.map(s => s.kind)).toEqual(['seed', 'seedling1', 'seedling2', 'mature'])
  // Never store personal cumulative obtained count as static item data.
  expect('obtainedCount' in plumpTomato).toBe(false)
})

it('connects entry corrections directly to official private feedback with full context and error mapping', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  // Even under DEV=true, there must be no fake local-preview interception.
  vi.stubEnv('DEV', true)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const render = () => act(() => root.render(<EntryCorrection section="creatures" id="creature-water-41002" name="Grass Carp" />))
  try {
    // 1. Unavailable API keeps entry visible, explains unavailability, and disables submit.
    session.enabled = false
    session.status = 'anonymous'
    session.user = null
    await render()
    expect(host.querySelector('[data-testid="entry-correction"]')).toBeTruthy()
    expect(host.querySelector('[data-testid="entry-correction-guidance"]')?.textContent).toBe('correction.unavailable')
    expect(host.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true)

    // 2. Anonymous visitor sees login guidance + direct sign-in trigger and disabled submit.
    session.enabled = true
    session.status = 'anonymous'
    session.user = null
    await render()
    const field = host.querySelector('textarea')!
    const button = host.querySelector<HTMLButtonElement>('button[type=submit]')!
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Test detail')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(button.disabled).toBe(true)
    const signInBtn = host.querySelector<HTMLButtonElement>('[data-testid="entry-correction-signin"]')!
    expect(signInBtn).toBeTruthy()
    await act(() => { signInBtn.click() })
    expect(host.querySelector('[data-testid="mock-account-dialog"]')).toBeTruthy()

    // 3. After sign-in, submits directly via createSiteFeedback with typed error handling.
    session.status = 'authenticated'
    session.user = { id: 'player' }
    await render()
    expect(button.disabled).toBe(false)

    api.createSiteFeedback
      .mockRejectedValueOnce({ status: 429, code: 'RateLimitExceededError' })
      .mockRejectedValueOnce({ status: 401, code: 'UnauthorizedError' })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ id: 'ticket-123' })

    const status = () => host.querySelector('[data-testid="entry-correction-status"]')
    await act(async () => { button.click() })
    expect(status()?.getAttribute('role')).toBe('alert')
    expect(status()?.textContent).toBe('correction.rateLimited')
    expect(field.value).toBe('Test detail')

    await act(async () => { button.click() })
    expect(status()?.getAttribute('role')).toBe('alert')
    expect(status()?.textContent).toBe('correction.sessionExpired')
    expect(field.value).toBe('Test detail')

    // Missing ticket receipt is treated as delivery failure and preserves text.
    await act(async () => { button.click() })
    expect(status()?.getAttribute('role')).toBe('alert')
    expect(status()?.textContent).toBe('correction.failed')
    expect(field.value).toBe('Test detail')

    // Valid receipt acknowledges submission and clears text.
    await act(async () => { button.click() })
    expect(status()?.getAttribute('role')).toBe('status')
    expect(status()?.textContent).toBe('correction.sent')
    expect(api.createSiteFeedback).toHaveBeenCalledTimes(4)
    const message = api.createSiteFeedback.mock.lastCall![0].body.message as string
    expect(message).toContain('[petit-planet]')
    expect(message).toContain('creatures/water')
    expect(message).toContain('Grass Carp')
    expect(message).toContain('creature-water-41002')
    expect(message).toContain('https://example.test/creatures/creature-water-41002')
    expect(message).not.toContain('#creatures/')
    expect(message).not.toContain('private=')
    expect(field.value).toBe('')
  } finally {
    await act(() => root.unmount()); host.remove(); vi.unstubAllEnvs()
  }
})

it('renders corner triangle error-report buttons wired to official feedback and omits unowned circles', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  vi.stubEnv('DEV', true)
  api.createSiteFeedback.mockResolvedValueOnce({ id: 'corner-ticket' })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(() => root.render(<>
      <EntryCorrection section="plants" id="specimen-30222" name="Plump Tomato" variant="card-corner" />
      <FishOwnedButton fishName="Plump Tomato" owned={false} onToggle={() => {}} testId="owned-unowned" />
      <FishOwnedButton fishName="Plump Tomato" owned={true} onToggle={() => {}} testId="owned-checked" />
      <FishOwnedButton fishName="Plump Tomato" owned={false} onToggle={() => {}} variant="icon" testId="icon-unowned" />
      <FishOwnedButton fishName="Plump Tomato" owned={true} onToggle={() => {}} variant="icon" testId="icon-checked" />
    </>))
    const trigger = host.querySelector<HTMLButtonElement>('[data-testid="entry-correction-specimen-30222"]')!
    expect(trigger).toBeTruthy()
    expect(trigger.getAttribute('aria-label')).toBe('correction.entryAria')
    expect(trigger.getAttribute('title')).toBe('correction.title')
    expect(trigger.querySelector('svg')).toBeTruthy()
    expect(host.querySelector('[data-testid="owned-unowned"] svg')).toBeNull()
    expect(host.querySelector('[data-testid="owned-checked"] svg')).toBeTruthy()
    const iconUnowned = host.querySelector<HTMLButtonElement>('[data-testid="icon-unowned"]')!
    const iconChecked = host.querySelector<HTMLButtonElement>('[data-testid="icon-checked"]')!
    expect(iconUnowned.textContent).toBe('')
    expect(iconUnowned.getAttribute('aria-pressed')).toBe('false')
    expect(iconUnowned.getAttribute('aria-label')).toBe('fishCollection.markOwnedAria')
    expect(iconUnowned.getAttribute('title')).toBe('fishCollection.markOwnedAria')
    expect(iconUnowned.querySelector('svg.pp-stamp-svg')).toBeTruthy()
    expect(iconChecked.textContent).toBe('')
    expect(iconChecked.getAttribute('aria-pressed')).toBe('true')
    expect(iconChecked.getAttribute('aria-label')).toBe('fishCollection.unmarkOwnedAria')
    expect(iconChecked.querySelector('svg.pp-stamp-svg')).toBeTruthy()
    const field = host.querySelector('textarea')!
    const button = host.querySelector<HTMLButtonElement>('button[type=submit]')!
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Grade note')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { button.click() })
    expect(api.createSiteFeedback).toHaveBeenCalledTimes(1)
    const msg = api.createSiteFeedback.mock.lastCall![0].body.message as string
    expect(msg).toContain('[petit-planet]')
    expect(msg).toContain('plants/crop')
    expect(msg).toContain('specimen-30222')
    expect(host.querySelector('[data-testid="entry-correction-status"]')?.textContent).toBe('correction.sent')
  } finally {
    await act(() => root.unmount()); host.remove(); vi.unstubAllEnvs()
  }
})

it('persists guest collections in localStorage across reloads and resets only the active plant category', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  session.status = 'anonymous'
  session.user = null
  const host = document.createElement('div')
  document.body.append(host)
  let root = createRoot(host)
  let current!: ReturnType<typeof useCatalogCollection>
  function Probe({ selection }: { selection: CollectionSelection }) {
    current = useCatalogCollection(selection)
    return null
  }
  try {
    await act(() => root.render(<Probe selection="allPlants" />))
    expect(current.isGuest).toBe(true)
    expect(api.getMapProgress).not.toHaveBeenCalled()

    act(() => {
      current.toggleOwned('specimen-30222') // crop
      current.toggleOwned('specimen-50134') // scenery
      current.toggleOwned('specimen-50000') // forage
      current.toggleOwned('flower-50146')   // flower
    })
    expect(current.isOwned('specimen-30222')).toBe(true)
    expect(current.isOwned('specimen-50134')).toBe(true)
    expect(current.isOwned('specimen-50000')).toBe(true)
    expect(current.isOwned('flower-50146')).toBe(true)
    expect(current.ownedCount).toBe(4)

    // Unmount and remount to simulate full page reload.
    await act(() => root.unmount())
    root = createRoot(host)
    await act(() => root.render(<Probe selection="crop" />))
    expect(current.ownedCount).toBe(1)
    expect(current.isOwned('specimen-30222')).toBe(true)

    // Resetting crops clears only crops, preserving scenery, forage and flowers.
    act(() => { current.resetOwned() })
    expect(current.ownedCount).toBe(0)
    await act(() => root.render(<Probe selection="allPlants" />))
    expect(current.isOwned('specimen-30222')).toBe(false)
    expect(current.isOwned('specimen-50134')).toBe(true)
    expect(current.isOwned('specimen-50000')).toBe(true)
    expect(current.isOwned('flower-50146')).toBe(true)
    expect(current.ownedCount).toBe(3)
  } finally {
    await act(() => root.unmount()); host.remove()
  }
})

it('syncs signed-in collections via official account progress API, isolates accounts, and handles sync failures', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  const remoteStore = new Map<string, Set<string>>()
  const keyFor = (owner: string, map: string) => `${owner}:${map}`

  api.getMapProgress.mockImplementation(async ({ path }: { path: { game: string; map: string } }) => {
    expect(path.game).toBe('petit-planet')
    return { completed: [...(remoteStore.get(keyFor(session.user!.id, path.map)) ?? [])] }
  })
  api.setMapMarkerProgress.mockImplementation(async ({ path, body }: { path: { game: string; map: string }; body: { marker: string; completed: boolean } }) => {
    expect(path.game).toBe('petit-planet')
    const k = keyFor(session.user!.id, path.map)
    const set = remoteStore.get(k) ?? new Set<string>()
    if (body.completed) set.add(body.marker)
    else set.delete(body.marker)
    remoteStore.set(k, set)
    return {}
  })
  api.clearMapProgress.mockImplementation(async ({ path }: { path: { game: string; map: string } }) => {
    expect(path.game).toBe('petit-planet')
    remoteStore.delete(keyFor(session.user!.id, path.map))
    return {}
  })

  // Pre-seed guest localStorage to prove signed-in accounts never mix in guest progress.
  browserMemory.write(ownedFishMemory.record, ['creature-water-41006'])

  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  let current!: ReturnType<typeof useCatalogCollection>
  function Probe({ selection }: { selection: CollectionSelection }) {
    current = useCatalogCollection(selection)
    return null
  }

  try {
    // Neighbors view makes zero progress API calls.
    await act(async () => root.render(<Probe selection="none" />))
    expect(api.getMapProgress).not.toHaveBeenCalled()

    // Water view loads only creatures-water-v1 for player A.
    session.user = { id: 'player-a' }
    await act(async () => root.render(<Probe selection="water" />))
    expect(api.getMapProgress).toHaveBeenCalledWith(expect.objectContaining({
      path: { game: 'petit-planet', map: 'creatures-water-v1' },
    }))
    expect(current.isGuest).toBe(false)
    expect(current.ownedCount).toBe(0)
    expect(current.isOwned('creature-water-41006')).toBe(false)

    // Toggle persists to server and reflects acknowledged state.
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(api.setMapMarkerProgress).toHaveBeenLastCalledWith(expect.objectContaining({
      path: { game: 'petit-planet', map: 'creatures-water-v1' },
      body: { marker: 'creature-water-41002', completed: true },
    }))
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.ownedCount).toBe(1)

    // Switching to player B isolates progress completely.
    session.user = { id: 'player-b' }
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.isOwned('creature-water-41002')).toBe(false)
    expect(current.ownedCount).toBe(0)

    // Failed write saves locally in the account bucket, sets syncStatus=local-only, never touches guest storage, and recovers cleanly on retrySync.
    api.setMapMarkerProgress.mockRejectedValueOnce(new Error('offline'))
    await act(async () => { current.toggleOwned('creature-water-41003') })
    expect(current.syncError).toBe(true)
    expect(current.syncStatus).toBe('local-only')
    expect(current.hasPendingChanges).toBe(true)
    expect(current.isOwned('creature-water-41003')).toBe(true)
    expect(localStorage.getItem('arkive.memory.petit-planet.creatures.owned-water')).not.toContain('creature-water-41003')

    await act(async () => { current.retrySync() })
    expect(current.syncError).toBe(false)
    expect(current.syncStatus).toBe('synced')
    expect(current.hasPendingChanges).toBe(false)
    expect(current.isOwned('creature-water-41003')).toBe(true)

    // Reset on player A clears only creatures-water-v1.
    session.user = { id: 'player-a' }
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.ownedCount).toBe(1)
    await act(async () => { current.resetOwned() })
    expect(api.clearMapProgress).toHaveBeenCalledWith(expect.objectContaining({
      path: { game: 'petit-planet', map: 'creatures-water-v1' },
    }))
    expect(current.ownedCount).toBe(0)

    // Logout falls back to guest localStorage without leaking account data.
    session.status = 'anonymous'
    session.user = null
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.isGuest).toBe(true)
    expect(current.isOwned('creature-water-41006')).toBe(true)
    expect(current.isOwned('creature-water-41002')).toBe(false)
  } finally {
    await act(() => root.unmount()); host.remove()
  }
})

it('records account collections locally on 404/401/offline, isolates accounts and guest, and syncs idempotently on recovery', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  const remoteStore = new Map<string, Set<string>>([
    ['player-a:creatures-water-v1', new Set(['creature-water-41003'])],
  ])
  let mode: '404' | '401' | 'online' = '404'

  api.getMapProgress.mockImplementation(async ({ path }: { path: { game: string; map: string } }) => {
    if (mode === '404') throw { status: 404, code: 'NotFoundError' }
    if (mode === '401') throw { status: 401, code: 'UnauthorizedError' }
    return { completed: [...(remoteStore.get(`${session.user!.id}:${path.map}`) ?? [])] }
  })
  api.setMapMarkerProgress.mockImplementation(async ({ path, body }: { path: { game: string; map: string }; body: { marker: string; completed: boolean } }) => {
    if (mode === '404') throw { status: 404, code: 'NotFoundError' }
    if (mode === '401') throw { status: 401, code: 'UnauthorizedError' }
    const k = `${session.user!.id}:${path.map}`
    const set = remoteStore.get(k) ?? new Set<string>()
    if (body.completed) set.add(body.marker)
    else set.delete(body.marker)
    remoteStore.set(k, set)
    return {}
  })
  api.clearMapProgress.mockImplementation(async ({ path }: { path: { game: string; map: string } }) => {
    if (mode === '404') throw { status: 404, code: 'NotFoundError' }
    if (mode === '401') throw { status: 401, code: 'UnauthorizedError' }
    remoteStore.delete(`${session.user!.id}:${path.map}`)
    return {}
  })

  // Seed guest storage with a distinct fish to prove guest bucket is never read or mutated.
  browserMemory.write(ownedFishMemory.record, ['creature-water-41006'])

  const host = document.createElement('div')
  document.body.append(host)
  let root = createRoot(host)
  let current!: ReturnType<typeof useCatalogCollection>
  function Probe({ selection }: { selection: CollectionSelection }) {
    current = useCatalogCollection(selection)
    return null
  }

  try {
    session.user = { id: 'player-a' }
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.syncStatus).toBe('local-only')
    expect(current.hasPendingChanges).toBe(false)

    // Toggle Grass Carp while progress endpoint returns 404 -> immediately collected locally.
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.ownedCount).toBe(1)
    expect(current.syncStatus).toBe('local-only')
    expect(current.hasPendingChanges).toBe(true)
    expect(browserMemory.read(ownedFishMemory.record)).toEqual(['creature-water-41006'])

    // Reload same account while still 404 -> local collection persists immediately.
    await act(() => root.unmount())
    root = createRoot(host)
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.ownedCount).toBe(1)
    expect(current.syncStatus).toBe('local-only')
    expect(current.hasPendingChanges).toBe(true)

    // Switch to another account -> completely isolated (0 owned, no bleed from player-a).
    session.user = { id: 'player-b' }
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.isOwned('creature-water-41002')).toBe(false)
    expect(current.ownedCount).toBe(0)

    // Switch back to player-a under 401 -> auth-required status, local edits preserved.
    mode = '401'
    session.user = { id: 'player-a' }
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.syncStatus).toBe('auth-required')
    expect(current.isOwned('creature-water-41002')).toBe(true)

    // Backend recovers -> merges existing remote 41003 + flushes pending 41002 once, zero duplicate writes on re-sync.
    mode = 'online'
    api.setMapMarkerProgress.mockClear()
    await act(async () => { current.retrySync() })
    expect(current.syncStatus).toBe('synced')
    expect(current.hasPendingChanges).toBe(false)
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.isOwned('creature-water-41003')).toBe(true)
    expect(current.ownedCount).toBe(2)
    expect(api.setMapMarkerProgress).toHaveBeenCalledTimes(1)
    expect(api.setMapMarkerProgress).toHaveBeenCalledWith(expect.objectContaining({
      path: { game: 'petit-planet', map: 'creatures-water-v1' },
      body: { marker: 'creature-water-41002', completed: true },
    }))

    // Subsequent refresh performs zero duplicate PUTs.
    api.setMapMarkerProgress.mockClear()
    await act(async () => { current.retrySync() })
    expect(api.setMapMarkerProgress).not.toHaveBeenCalled()
    expect(current.syncStatus).toBe('synced')

    // Offline reset clears locally, survives reload, and sends DELETE when online.
    mode = '404'
    await act(async () => { current.resetOwned() })
    expect(current.ownedCount).toBe(0)
    expect(current.syncStatus).toBe('local-only')
    expect(current.hasPendingChanges).toBe(true)

    mode = 'online'
    await act(async () => { current.retrySync() })
    expect(api.clearMapProgress).toHaveBeenCalledWith(expect.objectContaining({
      path: { game: 'petit-planet', map: 'creatures-water-v1' },
    }))
    expect(current.ownedCount).toBe(0)
    expect(current.syncStatus).toBe('synced')
    expect(browserMemory.read(ownedFishMemory.record)).toEqual(['creature-water-41006'])
  } finally {
    await act(() => root.unmount()); host.remove()
  }
})

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

it('preserves newer opposite user intent when an in-flight PUT true, PUT false, or DELETE resolves or fails', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  const remoteStore = new Map<string, Set<string>>()
  const putLog: Array<{ account: string; marker: string; completed: boolean }> = []
  let mode: '404' | '401' | 'online' = '404'
  let holdPut: ((body: { marker: string; completed: boolean }) => Promise<unknown> | null) | null = null
  let holdDelete: (() => Promise<unknown> | null) | null = null

  const applyRemotePut = (account: string, map: string, body: { marker: string; completed: boolean }) => {
    const key = `${account}:${map}`
    const set = remoteStore.get(key) ?? new Set<string>()
    if (body.completed) set.add(body.marker)
    else set.delete(body.marker)
    remoteStore.set(key, set)
  }

  api.getMapProgress.mockImplementation(async ({ path }: { path: { game: string; map: string } }) => {
    if (mode === '404') throw { status: 404, code: 'NotFoundError' }
    if (mode === '401') throw { status: 401, code: 'UnauthorizedError' }
    return { completed: [...(remoteStore.get(`${session.user!.id}:${path.map}`) ?? [])] }
  })
  api.setMapMarkerProgress.mockImplementation(async ({ path, body }: { path: { game: string; map: string }; body: { marker: string; completed: boolean } }) => {
    const account = session.user!.id
    putLog.push({ account, marker: body.marker, completed: body.completed })
    if (holdPut) {
      const held = holdPut(body)
      if (held) {
        await held
        applyRemotePut(account, path.map, body)
        return {}
      }
    }
    if (mode === '404') throw { status: 404, code: 'NotFoundError' }
    if (mode === '401') throw { status: 401, code: 'UnauthorizedError' }
    applyRemotePut(account, path.map, body)
    return {}
  })
  api.clearMapProgress.mockImplementation(async ({ path }: { path: { game: string; map: string } }) => {
    const account = session.user!.id
    if (holdDelete) {
      const held = holdDelete()
      if (held) {
        await held
        remoteStore.delete(`${account}:${path.map}`)
        return {}
      }
    }
    if (mode === '404') throw { status: 404, code: 'NotFoundError' }
    if (mode === '401') throw { status: 401, code: 'UnauthorizedError' }
    remoteStore.delete(`${account}:${path.map}`)
    return {}
  })

  const host = document.createElement('div')
  document.body.append(host)
  let root = createRoot(host)
  let current!: ReturnType<typeof useCatalogCollection>
  function Probe({ selection }: { selection: CollectionSelection }) {
    current = useCatalogCollection(selection)
    return null
  }

  try {
    // Repro A: collect offline/404 -> reconnect with held PUT true -> uncollect while in flight
    // -> release old PUT true -> stays false, flushes follow-up PUT false, ends synced & false on reload.
    session.user = { id: 'race-a' }
    mode = '404'
    await act(async () => root.render(<Probe selection="water" />))
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.syncStatus).toBe('local-only')

    mode = 'online'
    const firstPutTrue = deferred<void>()
    let firstPutSeen = false
    holdPut = (body) => {
      if (!firstPutSeen && body.marker === 'creature-water-41002' && body.completed) {
        firstPutSeen = true
        return firstPutTrue.promise
      }
      return null
    }

    await act(async () => { current.retrySync() })
    expect(firstPutSeen).toBe(true)
    expect(current.syncStatus).toBe('syncing')

    // User uncollects Grass Carp while PUT completed=true is still in flight.
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.isOwned('creature-water-41002')).toBe(false)
    expect(current.ownedCount).toBe(0)
    expect(current.syncStatus).toBe('syncing')

    // Release the stale PUT completed=true acknowledgement -> must not revert to true; must flush PUT completed=false.
    holdPut = null
    await act(async () => {
      firstPutTrue.resolve()
      await Promise.resolve()
    })
    expect(current.isOwned('creature-water-41002')).toBe(false)
    expect(current.ownedCount).toBe(0)
    expect(current.syncStatus).toBe('synced')
    expect(current.hasPendingChanges).toBe(false)
    expect([...(remoteStore.get('race-a:creatures-water-v1') ?? [])]).toEqual([])
    expect(putLog.filter(entry => entry.account === 'race-a')).toEqual([
      { account: 'race-a', marker: 'creature-water-41002', completed: true },
      { account: 'race-a', marker: 'creature-water-41002', completed: false },
    ])

    // Reload verifies persisted local & remote state stay false.
    await act(() => root.unmount())
    root = createRoot(host)
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.isOwned('creature-water-41002')).toBe(false)
    expect(current.syncStatus).toBe('synced')

    // Repro B: server starts with Grass Carp + Rainbow Trout -> offline uncollect Grass Carp
    // -> reconnect with held PUT false -> re-collect while in flight -> release old PUT false
    // -> stays true, flushes follow-up PUT true, ends synced with both fish.
    session.user = { id: 'race-b' }
    remoteStore.set('race-b:creatures-water-v1', new Set(['creature-water-41002', 'creature-water-41003']))
    mode = 'online'
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.isOwned('creature-water-41003')).toBe(true)

    mode = '404'
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.isOwned('creature-water-41002')).toBe(false)
    expect(current.syncStatus).toBe('local-only')

    mode = 'online'
    const firstPutFalse = deferred<void>()
    let firstPutFalseSeen = false
    holdPut = (body) => {
      if (!firstPutFalseSeen && body.marker === 'creature-water-41002' && !body.completed) {
        firstPutFalseSeen = true
        return firstPutFalse.promise
      }
      return null
    }

    await act(async () => { current.retrySync() })
    expect(firstPutFalseSeen).toBe(true)
    expect(current.syncStatus).toBe('syncing')

    // User re-collects Grass Carp while PUT completed=false is still in flight.
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.ownedCount).toBe(2)
    expect(current.syncStatus).toBe('syncing')

    holdPut = null
    await act(async () => {
      firstPutFalse.resolve()
      await Promise.resolve()
    })
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.isOwned('creature-water-41003')).toBe(true)
    expect(current.ownedCount).toBe(2)
    expect(current.syncStatus).toBe('synced')
    expect(current.hasPendingChanges).toBe(false)
    expect([...(remoteStore.get('race-b:creatures-water-v1') ?? [])].sort()).toEqual([
      'creature-water-41002',
      'creature-water-41003',
    ])
    expect(putLog.filter(entry => entry.account === 'race-b').slice(-2)).toEqual([
      { account: 'race-b', marker: 'creature-water-41002', completed: false },
      { account: 'race-b', marker: 'creature-water-41002', completed: true },
    ])

    // Reload verifies both fish stay collected.
    await act(() => root.unmount())
    root = createRoot(host)
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.isOwned('creature-water-41003')).toBe(true)
    expect(current.syncStatus).toBe('synced')

    // Repro C: DELETE in flight + user collects a new fish while waiting -> resolves DELETE then flushes PUT true.
    session.user = { id: 'race-c' }
    remoteStore.set('race-c:creatures-water-v1', new Set(['creature-water-41002', 'creature-water-41003']))
    mode = 'online'
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.ownedCount).toBe(2)

    const heldClear = deferred<void>()
    let clearSeen = false
    holdDelete = () => {
      if (!clearSeen) {
        clearSeen = true
        return heldClear.promise
      }
      return null
    }

    await act(async () => { current.resetOwned() })
    expect(clearSeen).toBe(true)
    expect(current.ownedCount).toBe(0)
    expect(current.syncStatus).toBe('syncing')

    // Collect Grass Carp while DELETE is still in flight.
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.ownedCount).toBe(1)

    holdDelete = null
    await act(async () => {
      heldClear.resolve()
      await Promise.resolve()
    })
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.isOwned('creature-water-41003')).toBe(false)
    expect(current.ownedCount).toBe(1)
    expect(current.syncStatus).toBe('synced')
    expect([...(remoteStore.get('race-c:creatures-water-v1') ?? [])]).toEqual(['creature-water-41002'])

    // Repro D: in-flight PUT fails (401/404/network) after opposite user toggle -> preserves newer local intent and reports error status.
    session.user = { id: 'race-d' }
    remoteStore.set('race-d:creatures-water-v1', new Set(['creature-water-41002', 'creature-water-41003']))
    mode = 'online'
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.ownedCount).toBe(2)

    const failingPutFalse = deferred<void>()
    let failingSeen = false
    holdPut = (body) => {
      if (!failingSeen && body.marker === 'creature-water-41002' && !body.completed) {
        failingSeen = true
        return failingPutFalse.promise
      }
      return null
    }

    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(failingSeen).toBe(true)
    // User toggles back to collected while PUT false is in flight.
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.isOwned('creature-water-41002')).toBe(true)

    holdPut = null
    mode = '401'
    await act(async () => {
      failingPutFalse.reject({ status: 401, code: 'UnauthorizedError' })
      await Promise.resolve()
    })
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.isOwned('creature-water-41003')).toBe(true)
    expect(current.syncStatus).toBe('auth-required')

    // Even if the remote had lost 41002 before the failure, recovery sync restores the user's newer true intent.
    remoteStore.set('race-d:creatures-water-v1', new Set(['creature-water-41003']))
    mode = 'online'
    await act(async () => { current.retrySync() })
    expect(current.syncStatus).toBe('synced')
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.isOwned('creature-water-41003')).toBe(true)
    expect([...(remoteStore.get('race-d:creatures-water-v1') ?? [])].sort()).toEqual([
      'creature-water-41002',
      'creature-water-41003',
    ])
  } finally {
    holdPut = null
    holdDelete = null
    await act(() => root.unmount()); host.remove()
  }
})

it('preserves post-failure opposite toggles across dropped-ack writes, uncommitted failures, reloads, and DELETE ack loss', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  const remoteStore = new Map<string, Set<string>>()
  const putLog: Array<{ account: string; marker: string; completed: boolean }> = []
  let mode: 'online' | 'offline' | 'drop-after-commit' = 'online'

  const applyRemotePut = (account: string, map: string, body: { marker: string; completed: boolean }) => {
    const key = `${account}:${map}`
    const set = remoteStore.get(key) ?? new Set<string>()
    if (body.completed) set.add(body.marker)
    else set.delete(body.marker)
    remoteStore.set(key, set)
  }

  api.getMapProgress.mockImplementation(async ({ path }: { path: { game: string; map: string } }) => {
    if (mode !== 'online') throw new Error('network disconnected')
    return { completed: [...(remoteStore.get(`${session.user!.id}:${path.map}`) ?? [])] }
  })
  api.setMapMarkerProgress.mockImplementation(async ({ path, body }: { path: { game: string; map: string }; body: { marker: string; completed: boolean } }) => {
    const account = session.user!.id
    putLog.push({ account, marker: body.marker, completed: body.completed })
    if (mode === 'offline') throw new Error('network unreachable')
    if (mode === 'drop-after-commit') {
      applyRemotePut(account, path.map, body)
      mode = 'offline'
      throw new Error('connection reset before response')
    }
    applyRemotePut(account, path.map, body)
    return {}
  })
  api.clearMapProgress.mockImplementation(async ({ path }: { path: { game: string; map: string } }) => {
    const account = session.user!.id
    if (mode === 'offline') throw new Error('network unreachable')
    if (mode === 'drop-after-commit') {
      remoteStore.delete(`${account}:${path.map}`)
      mode = 'offline'
      throw new Error('connection reset before response')
    }
    remoteStore.delete(`${account}:${path.map}`)
    return {}
  })

  const host = document.createElement('div')
  document.body.append(host)
  let root = createRoot(host)
  let current!: ReturnType<typeof useCatalogCollection>
  function Probe({ selection }: { selection: CollectionSelection }) {
    current = useCatalogCollection(selection)
    return null
  }

  try {
    // 1. Committed PUT true with dropped ack -> post-failure uncollect -> reload -> recovery GET + follow-up PUT false.
    session.user = { id: 'drop-add' }
    remoteStore.set('drop-add:creatures-water-v1', new Set(['creature-water-41003']))
    mode = 'online'
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.isOwned('creature-water-41003')).toBe(true)
    expect(current.isOwned('creature-water-41002')).toBe(false)

    mode = 'drop-after-commit'
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.syncStatus).toBe('local-only')
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(remoteStore.get('drop-add:creatures-water-v1')?.has('creature-water-41002')).toBe(true)

    // User clicks uncollect AFTER failure notice appears, while still offline.
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.isOwned('creature-water-41002')).toBe(false)
    expect(current.syncStatus).toBe('local-only')

    // Reload while still offline -> explicit uncollect intent and needsPull survive reload.
    await act(() => root.unmount())
    root = createRoot(host)
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.isOwned('creature-water-41002')).toBe(false)
    expect(current.syncStatus).toBe('local-only')

    // Network recovers -> GET returns {41003, 41002}, local intent wins and flushes PUT false.
    mode = 'online'
    await act(async () => { current.retrySync() })
    expect(current.syncStatus).toBe('synced')
    expect(current.isOwned('creature-water-41002')).toBe(false)
    expect(current.isOwned('creature-water-41003')).toBe(true)
    expect([...(remoteStore.get('drop-add:creatures-water-v1') ?? [])]).toEqual(['creature-water-41003'])
    expect(putLog.filter(entry => entry.account === 'drop-add')).toEqual([
      { account: 'drop-add', marker: 'creature-water-41002', completed: true },
      { account: 'drop-add', marker: 'creature-water-41002', completed: false },
    ])

    // 2. Committed PUT false with dropped ack -> post-failure re-collect -> reload -> recovery GET + follow-up PUT true.
    session.user = { id: 'drop-remove' }
    remoteStore.set('drop-remove:creatures-water-v1', new Set(['creature-water-41002', 'creature-water-41003']))
    mode = 'online'
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.ownedCount).toBe(2)

    mode = 'drop-after-commit'
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.syncStatus).toBe('local-only')
    expect(current.isOwned('creature-water-41002')).toBe(false)
    expect(remoteStore.get('drop-remove:creatures-water-v1')?.has('creature-water-41002')).toBe(false)

    // User re-collects AFTER failure notice appears, while still offline.
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.syncStatus).toBe('local-only')

    // Reload while still offline -> explicit collect intent survives reload.
    await act(() => root.unmount())
    root = createRoot(host)
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.syncStatus).toBe('local-only')

    // Network recovers -> GET returns {41003}, local intent wins and flushes PUT true.
    mode = 'online'
    await act(async () => { current.retrySync() })
    expect(current.syncStatus).toBe('synced')
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.isOwned('creature-water-41003')).toBe(true)
    expect([...(remoteStore.get('drop-remove:creatures-water-v1') ?? [])].sort()).toEqual([
      'creature-water-41002',
      'creature-water-41003',
    ])
    expect(putLog.filter(entry => entry.account === 'drop-remove')).toEqual([
      { account: 'drop-remove', marker: 'creature-water-41002', completed: false },
      { account: 'drop-remove', marker: 'creature-water-41002', completed: true },
    ])

    // 3. Uncommitted failures (both directions): post-failure opposite toggle reconciles cleanly with zero extra PUTs on recovery.
    session.user = { id: 'uncommitted-add' }
    remoteStore.set('uncommitted-add:creatures-water-v1', new Set(['creature-water-41003']))
    mode = 'online'
    await act(async () => root.render(<Probe selection="water" />))

    mode = 'offline'
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.syncStatus).toBe('local-only')
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.isOwned('creature-water-41002')).toBe(false)

    const putsBeforeRecoverAdd = putLog.filter(entry => entry.account === 'uncommitted-add').length
    mode = 'online'
    await act(async () => { current.retrySync() })
    expect(current.syncStatus).toBe('synced')
    expect(current.isOwned('creature-water-41002')).toBe(false)
    expect(putLog.filter(entry => entry.account === 'uncommitted-add').length).toBe(putsBeforeRecoverAdd)
    expect([...(remoteStore.get('uncommitted-add:creatures-water-v1') ?? [])]).toEqual(['creature-water-41003'])

    session.user = { id: 'uncommitted-remove' }
    remoteStore.set('uncommitted-remove:creatures-water-v1', new Set(['creature-water-41002', 'creature-water-41003']))
    mode = 'online'
    await act(async () => root.render(<Probe selection="water" />))

    mode = 'offline'
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.syncStatus).toBe('local-only')
    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.isOwned('creature-water-41002')).toBe(true)

    const putsBeforeRecoverRemove = putLog.filter(entry => entry.account === 'uncommitted-remove').length
    mode = 'online'
    await act(async () => { current.retrySync() })
    expect(current.syncStatus).toBe('synced')
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(putLog.filter(entry => entry.account === 'uncommitted-remove').length).toBe(putsBeforeRecoverRemove)
    expect([...(remoteStore.get('uncommitted-remove:creatures-water-v1') ?? [])].sort()).toEqual([
      'creature-water-41002',
      'creature-water-41003',
    ])

    // 4. Committed DELETE with dropped ack -> post-failure collect + reload -> recovery preserves only the new fish.
    session.user = { id: 'drop-delete' }
    remoteStore.set('drop-delete:creatures-water-v1', new Set(['creature-water-41002', 'creature-water-41003']))
    mode = 'online'
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.ownedCount).toBe(2)

    mode = 'drop-after-commit'
    await act(async () => { current.resetOwned() })
    expect(current.syncStatus).toBe('local-only')
    expect(current.ownedCount).toBe(0)
    expect(remoteStore.get('drop-delete:creatures-water-v1')).toBeUndefined()

    await act(async () => { current.toggleOwned('creature-water-41002') })
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.ownedCount).toBe(1)

    await act(() => root.unmount())
    root = createRoot(host)
    await act(async () => root.render(<Probe selection="water" />))
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.syncStatus).toBe('local-only')

    mode = 'online'
    await act(async () => { current.retrySync() })
    expect(current.syncStatus).toBe('synced')
    expect(current.isOwned('creature-water-41002')).toBe(true)
    expect(current.isOwned('creature-water-41003')).toBe(false)
    expect([...(remoteStore.get('drop-delete:creatures-water-v1') ?? [])]).toEqual(['creature-water-41002'])
  } finally {
    await act(() => root.unmount()); host.remove()
  }
})

it('suppresses FishUnownedControl hover open under a stationary cursor and cancels dwell on Escape', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  const OriginalResizeObserver = globalThis.ResizeObserver
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as typeof ResizeObserver
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(() => root.render(<>
      <button type="button" data-testid="collapse-btn">Collapse</button>
      <CatalogFacetTrack>
        <FishUnownedControl
          scopeLabel="Water"
          active={false}
          label="Uncollected"
          owned={0}
          total={109}
          canCopy={true}
          onToggleActive={() => {}}
          getCopyText={() => ''}
          onReset={() => {}}
        />
      </CatalogFacetTrack>
    </>))
    const collapse = host.querySelector<HTMLButtonElement>('[data-testid="collapse-btn"]')!
    const trigger = host.querySelector<HTMLButtonElement>('[data-testid="fish-filter-missing"]')!

    const dispatchPointer = (target: EventTarget, type: string, x: number, y: number) => {
      const domType = type === 'pointerenter' ? 'pointerover' : type
      const ev = new MouseEvent(domType, { bubbles: true, clientX: x, clientY: y })
      Object.defineProperty(ev, 'pointerType', { value: 'mouse' })
      target.dispatchEvent(ev)
    }

    // Park pointer at (750, 114), close with Escape, collapse via Enter without moving mouse.
    await act(async () => {
      dispatchPointer(window, 'pointermove', 750, 114)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      collapse.focus()
      collapse.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      dispatchPointer(trigger, 'pointerenter', 750, 114)
      await new Promise(resolve => setTimeout(resolve, 450))
    })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')

    // Nudge 2px and press Escape within 80ms -> must stay closed after 250ms.
    await act(async () => {
      dispatchPointer(trigger, 'pointermove', 752, 114)
      await new Promise(resolve => setTimeout(resolve, 30))
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await new Promise(resolve => setTimeout(resolve, 250))
    })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')

    // Deliberate movement opens popover normally.
    await act(async () => {
      dispatchPointer(trigger, 'pointermove', 720, 120)
      await new Promise(resolve => setTimeout(resolve, 120))
    })
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
  } finally {
    await act(() => root.unmount()); host.remove()
    globalThis.ResizeObserver = OriginalResizeObserver
  }
})

it('shows cloud reset warning and distinguishes local-only vs synced status in FishCollectionActions', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const onReset = vi.fn()
  try {
    await act(() => root.render(
      <FishCollectionActions
        owned={3}
        total={10}
        canCopy={true}
        isAccount={true}
        syncStatus="local-only"
        hasPendingChanges={true}
        getCopyText={() => 'a'}
        onReset={onReset}
      />,
    ))
    expect(host.querySelector('[data-testid="fish-sync-status"]')?.getAttribute('data-sync-state')).toBe('local-only')
    expect(host.querySelector('[data-testid="fish-sync-status"]')?.textContent).toBe('fishCollection.syncStateLocalPending')
    await act(() => { host.querySelector<HTMLButtonElement>('[data-testid="fish-reset-owned"]')!.click() })
    expect(host.querySelector('[data-testid="fish-cloud-reset-notice"]')?.textContent).toBe('fishCollection.cloudResetNotice')
    await act(() => { host.querySelector<HTMLButtonElement>('[data-testid="fish-reset-confirm"]')!.click() })
    expect(onReset).toHaveBeenCalledTimes(1)
  } finally {
    await act(() => root.unmount()); host.remove()
  }
})

it('groups all 95 verified flowers into 15 species families without assigning natural color as tier', () => {
  expect(flowerFamilies).toHaveLength(15)
  expect(flowerFamilies.reduce((sum, g) => sum + g.members.length, 0)).toBe(95)
  expect(flowerFamilies.reduce((sum, g) => sum + g.crosses.length, 0)).toBe(52)
  const bellflower = flowerFamilies.find(g => g.species === '风铃草')!
  expect(bellflower.crosses).toHaveLength(5)
  const petunia = flowerFamilies.find(g => g.species === '矮牵牛')!
  expect(petunia.crosses).toHaveLength(3)
  const zinnia = flowerFamilies.find(g => g.species === '百日菊')!
  expect(zinnia.members).toHaveLength(2)
  expect(zinnia.crosses).toHaveLength(0)
  for (const m of zinnia.members) expect(plantQuality(m.id)).toBeUndefined()
})

it('uses unified collected/uncollected copy in both locales and switches crop slots inline without navigating', async () => {
  expect(catalogText['zh-CN'].fishCollection.owned).toBe('已收集')
  expect(catalogText['zh-CN'].fishCollection.markOwned).toBe('未收集')
  expect(catalogText['en-US'].fishCollection.owned).toBe('Collected')
  expect(catalogText['en-US'].fishCollection.markOwned).toBe('Uncollected')

  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  session.status = 'anonymous'
  session.user = null
  const host = document.createElement('div')
  document.body.append(host)
  let root = createRoot(host)
  const tomato = cropFamilies.find(f => f.key === 'tomato')!
  const matchingIds = new Set(tomato.members.map(m => m.route))

  function StatefulCropHarness() {
    const collection = useCatalogCollection('crop')
    return <CropFamilyList matchingIds={matchingIds} language="zh-CN" collection={collection} />
  }

  const initialUrl = location.pathname + location.search + location.hash
  try {
    await act(() => root.render(<StatefulCropHarness />))
    const card = () => host.querySelector('[data-crop-family="tomato"]')!
    expect(card().getAttribute('data-selected-crop')).toBe('tomato')
    expect(card().querySelector('[data-testid^="entry-correction-"]')).toBeNull()
    // Crop ovals omit redundant text labels and per-slot stamp rows while retaining accessible labels and tooltips.
    expect(card().querySelectorAll('.series-slot-name')).toHaveLength(0)
    expect(card().querySelectorAll('.series-slot-actions')).toHaveLength(0)
    const tomatoSlotBtn = card().querySelector<HTMLButtonElement>('[data-testid="crop-slot-select-tomato"]')!
    expect(tomatoSlotBtn.getAttribute('aria-label')).toContain('番茄')
    expect(tomatoSlotBtn.getAttribute('title')).toContain('番茄')
    expect(host.querySelector('[data-testid="crop-card-active-name-tomato"]')?.textContent).toBe('番茄')

    // Scalloped collection stamp lives directly beside the active crop nickname inside the inspector.
    const inspectorGroup = () => host.querySelector('[data-testid="crop-card-inspector-tomato"] .crop-inspector-title-group')!
    const initialStamp = inspectorGroup().querySelector<HTMLButtonElement>('[data-testid="fish-owned-toggle-tomato"]')!
    expect(initialStamp).toBeTruthy()
    expect(initialStamp.querySelector('svg.pp-stamp-svg')).toBeTruthy()
    expect(initialStamp.getAttribute('aria-pressed')).toBe('false')
    expect(card().querySelector('[data-testid="crop-slot-owned-mark-tomato"]')).toBeNull()

    // Clicking the inspector stamp collects the active variant, updates the slot badge, and preserves selection.
    await act(async () => { initialStamp.click() })
    expect(inspectorGroup().querySelector<HTMLButtonElement>('[data-testid="fish-owned-toggle-tomato"]')?.getAttribute('aria-pressed')).toBe('true')
    expect(card().querySelector('[data-testid="crop-slot-owned-mark-tomato"]')).toBeTruthy()

    // Switching to another crop oval rebinds the inspector nickname and stamp to that variant without navigating.
    const plumpBtn = host.querySelector<HTMLButtonElement>('[data-testid="crop-slot-select-specimen-30222"]')!
    expect(plumpBtn.getAttribute('title')).toContain('丰硕番茄')
    await act(async () => { plumpBtn.click() })
    expect(location.pathname + location.search + location.hash).toBe(initialUrl)
    expect(card().getAttribute('data-selected-crop')).toBe('specimen-30222')
    expect(host.querySelector('[data-testid="crop-card-active-name-tomato"]')?.textContent).toBe('丰硕番茄')
    expect(host.querySelector('[data-testid="crop-card-score-tomato"]')?.textContent).toContain('+15')
    const plumpStamp = inspectorGroup().querySelector<HTMLButtonElement>('[data-testid="fish-owned-toggle-specimen-30222"]')!
    expect(plumpStamp).toBeTruthy()
    expect(plumpStamp.getAttribute('aria-pressed')).toBe('false')

    await act(async () => { plumpStamp.click() })
    expect(inspectorGroup().querySelector<HTMLButtonElement>('[data-testid="fish-owned-toggle-specimen-30222"]')?.getAttribute('aria-pressed')).toBe('true')
    expect(card().querySelector('[data-testid="crop-slot-owned-mark-specimen-30222"]')).toBeTruthy()
    expect(card().querySelector('[data-testid="crop-slot-owned-mark-tomato"]')).toBeTruthy()

    // Remounting verifies guest persistence across reloads for both collected crop variants.
    await act(() => root.unmount())
    root = createRoot(host)
    await act(() => root.render(<StatefulCropHarness />))
    expect(card().querySelector('[data-testid="crop-slot-owned-mark-tomato"]')).toBeTruthy()
    expect(card().querySelector('[data-testid="crop-slot-owned-mark-specimen-30222"]')).toBeTruthy()
    expect(inspectorGroup().querySelector<HTMLButtonElement>('[data-testid="fish-owned-toggle-tomato"]')?.getAttribute('aria-pressed')).toBe('true')
  } finally {
    await act(() => root.unmount()); host.remove()
  }
})

it('switches flower slots inline without navigating, keeps neighbor zone badges distinct from filter keys, and wires verified plant drops', async () => {
  expect(catalogText['zh-CN'].neighborZoneBadges).toEqual({ taffehT31: '塔法', hexiaH83: '禾夏', hexiaH84: '沐雪季' })
  expect(catalogText['zh-CN'].kinds.hexiaH84).toBe('沐雪季·禾夏H84区')
  expect(specimenByRoute.get('specimen-50000')?.image).toBe('/assets/plants/50000.png')
  expect(specimenByRoute.get('specimen-50132')?.image).toBe('/assets/plants/50132.png')
  expect(specimenByRoute.get('specimen-50270')?.drops).toEqual([{ key: 'bambooLog' }, { key: 'bambooShoot', route: 'shoot' }])
  expect(specimenByRoute.get('specimen-50232')?.drops).toBeUndefined()

  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const lily = flowerFamilies.find(f => f.species === '百合')!
  const matchingIds = new Set(lily.members.map(m => m.id))
  const toggled: string[] = []
  const fakeCollection = {
    selection: 'flowers' as const,
    isGuest: true,
    isAuthPrerender: false,
    isAuthLoading: false,
    isAuthUnknown: false,
    syncStatus: 'guest' as const,
    hasPendingChanges: false,
    syncError: false,
    retryAuth: () => {},
    retrySync: () => {},
    allOwned: new Set<string>(),
    ownedSet: new Set<string>(),
    isOwned: (id: string) => toggled.includes(id),
    toggleOwned: (id: string) => { toggled.push(id) },
    resetOwned: () => {},
    ownedCount: 0,
    totalCount: 95,
    missingCount: 95,
  }
  const initialUrl = location.pathname + location.search + location.hash
  try {
    await act(() => root.render(
      <FlowerFamilyList matchingIds={matchingIds} language="zh-CN" collection={fakeCollection} />,
    ))
    const card = host.querySelector('[data-flower-species="百合"]')!
    expect(card.querySelector('[data-testid^="entry-correction-"]')).toBeNull()
    const blackLily = host.querySelector<HTMLButtonElement>('[data-testid="flower-slot-select-flower-56002"]')!
    await act(async () => { blackLily.click() })
    expect(location.pathname + location.search + location.hash).toBe(initialUrl)
    expect(card.getAttribute('data-selected-flower')).toBe('flower-56002')
    expect(host.querySelector('[data-testid="flower-card-routes-百合"]')?.textContent).toContain('紫霞百合')
    const otherToggle = host.querySelector<HTMLButtonElement>('[data-testid="fish-owned-toggle-flower-56000"]')!
    await act(async () => { otherToggle.click() })
    expect(toggled).toEqual(['flower-56000'])
    expect(card.getAttribute('data-selected-flower')).toBe('flower-56002')

    // In en-US, every flower slot, active heading, breeding route, offspring, and remaining family cross renders in English with zero CJK characters.
    const allFlowerIds = new Set(flowerFamilies.flatMap(g => g.members.map(m => m.id)))
    await act(() => root.render(
      <FlowerFamilyList matchingIds={allFlowerIds} language="en-US" collection={fakeCollection} />,
    ))
    expect(/[\u3400-\u9fff\uf900-\ufaff]/.test(host.textContent ?? '')).toBe(false)
    expect(host.querySelector('[data-testid="flower-card-active-name-雏菊"]')?.textContent).toBe('White Daisy')
    // On first load without clicking, Bellflower exposes all 5 crosses (1 active offspring + 4 remaining) and Petunia exposes all 3 crosses.
    const bellCard = host.querySelector('[data-flower-species="风铃草"]')!
    expect(bellCard.querySelectorAll('.series-cross-row')).toHaveLength(5)
    expect(bellCard.querySelector('[data-testid="flower-card-family-crosses-风铃草"]')?.textContent).toContain('Starlace Bellflower')
    const petuniaCard = host.querySelector('[data-flower-species="矮牵牛"]')!
    expect(petuniaCard.querySelectorAll('.series-cross-row')).toHaveLength(3)
    expect(petuniaCard.querySelector('[data-testid="flower-card-unknown-矮牵牛"]')).toBeNull()
    const yellowDaisy = host.querySelector<HTMLButtonElement>('[data-testid="flower-slot-select-flower-50202"]')!
    await act(async () => { yellowDaisy.click() })
    expect(host.querySelector('[data-testid="flower-card-active-name-雏菊"]')?.textContent).toBe('Yellow Daisy')
    expect(host.querySelector('[data-testid="flower-card-offspring-雏菊"]')?.textContent).toContain('Pastel Pink Daisy')
  } finally {
    await act(() => root.unmount()); host.remove()
  }
})

it('renders full non-deduplicated offspring formulas and dual parent routes on flower detail pages', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  session.status = 'anonymous'
  session.user = null
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const prevPath = window.location.pathname + window.location.search + window.location.hash
  try {
    // Rose Pink Bellflower (flower-56015) participates in BOTH Sky Blue + Rose Pink -> Starlace and Rose Pink x2 -> Starlace.
    window.history.replaceState(null, '', '/plants/flower-56015')
    await act(() => root.render(<App />))
    const offspringRows = [...host.querySelectorAll('[data-breeding-offspring]')]
    expect(offspringRows).toHaveLength(2)
    expect(offspringRows[0].textContent).toContain('淡蓝风铃草')
    expect(offspringRows[0].textContent).toContain('绯粉风铃草')
    expect(offspringRows[0].textContent).toContain('星漫风铃草')
    expect(offspringRows[1].textContent).toContain('绯粉风铃草')
    expect(offspringRows[1].textContent).toContain('×2')
    expect(offspringRows[1].textContent).toContain('星漫风铃草')

    // Starlace Bellflower (flower-56016) shows both breeding route options in full.
    await act(async () => {
      window.history.replaceState(null, '', '/plants/flower-56016')
      window.dispatchEvent(new PopStateEvent('popstate'))
      await Promise.resolve()
    })
    const routeSection = host.querySelector('[data-testid="flower-detail-routes"]')!
    expect(routeSection.querySelectorAll('ol')).toHaveLength(2)
    expect(routeSection.querySelectorAll('[data-breeding-step]')).toHaveLength(7)
    expect(routeSection.textContent).toContain('淡蓝风铃草')
    expect(routeSection.textContent).toContain('绯粉风铃草')
  } finally {
    window.history.replaceState(null, '', prevPath)
    await act(() => root.unmount())
    host.remove()
  }
})

it('renders zero duplicate crossbreeding rows across all 95 flower selections while preserving dual detail plans', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  session.status = 'anonymous'
  session.user = null
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const prevPath = window.location.pathname + window.location.search + window.location.hash
  try {
    window.history.replaceState(null, '', '/plants/flowers')
    await act(() => root.render(<App />))
    const { flowerFamilies } = await import('./flowers')
    let checkedFlowers = 0

    for (const family of flowerFamilies) {
      const card = host.querySelector(`[data-flower-species="${family.species}"]`)!
      expect(card).not.toBeNull()
      for (const member of family.members) {
        const button = card.querySelector<HTMLButtonElement>(`[data-testid="flower-slot-select-${member.id}"]`)!
        expect(button).not.toBeNull()
        await act(async () => {
          button.click()
        })
        const rows = [...card.querySelectorAll('.series-cross-row')]
        const keys = rows.map((row) => row.getAttribute('data-cross-key'))
        expect(new Set(keys).size, `duplicate cross row in ${family.species} when selecting ${member.id}: ${keys.join(', ')}`).toBe(keys.length)
        expect(rows.length, `expected all ${family.crosses.length} unique crosses for ${family.species} when selecting ${member.id}`).toBe(family.crosses.length)
        if (member.id === 'flower-56016') {
          expect(rows).toHaveLength(5)
          expect(card.querySelectorAll('[data-testid="flower-card-routes-风铃草"] .series-cross-row')).toHaveLength(5)
        }
        checkedFlowers += 1
      }
    }
    expect(checkedFlowers).toBe(95)

    // Detail page for Starlace Bellflower (flower-56016) keeps both complete independent plans (4 steps + 3 steps).
    await act(async () => {
      window.history.replaceState(null, '', '/plants/flower-56016')
      window.dispatchEvent(new PopStateEvent('popstate'))
      await Promise.resolve()
    })
    const routeLists = [...host.querySelectorAll('[data-testid="flower-detail-routes"] ol')]
    expect(routeLists).toHaveLength(2)
    expect(routeLists.map((list) => list.querySelectorAll('[data-breeding-step]').length)).toEqual([4, 3])
  } finally {
    window.history.replaceState(null, '', prevPath)
    await act(() => root.unmount())
    host.remove()
  }
})
