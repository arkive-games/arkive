// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://example.test/petit-planet/?private=hidden"}
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { EntryCorrection } from './EntryCorrection'
import { FishOwnedButton } from './FishCollectionView'
import { collectionMemory, selectCollection } from './collections'
import { ownedFishMemory } from './fishCollection'
import { draftArtworkQuality } from './artworkQuality'
import { creatures } from './creatures'
import { cropFamilies, plantQuality, specimenByRoute } from './specimens'
import { flowerFamilies } from './flowers'
import { CropFamilyList, FlowerFamilyList } from './CropCatalogView'
import { catalogText } from './data'

const send = vi.hoisted(() => vi.fn())
const session = vi.hoisted(() => ({ enabled: true, user: { id: 'player' }, status: 'authenticated', client: { requestClient: {} } }))
vi.mock('@gamemap/api-core', () => ({ createSiteFeedback: send, result: (p: Promise<unknown>) => p }))
vi.mock('@gamemap/auth', () => ({ useAuth: () => session }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock('@gamemap/ui', () => {
  const wrapper = ({ children }: { children: ReactNode }) => <>{children}</>
  return { Dialog: wrapper, DialogContent: wrapper, DialogTrigger: wrapper, DialogTitle: wrapper, DialogDescription: wrapper, Button: 'button' }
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
  expect(new Set(Object.values(collectionMemory).map(s => s.record.surface + '/' + s.record.id)).size).toBe(6)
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
  for (const c of creatures) expect(selectCollection('creatures', c.id)).toBe(c.category)
})

it('assigns blue tier to all 25 confirmed aquatic fish while preserving all other verified tiers', () => {
  for (const id of confirmedBlueFishIds) {
    const fish = creatures.find(c => c.id === id)
    expect(fish?.category).toBe('water')
    expect(fish?.quality).toBe('blue')
    expect(draftArtworkQuality('creatures', id)).toBe('blue')
  }
  for (const [category, neutral, white, blue, purple, gold] of [
    ['water', 0, 0, 25, 53, 31],
    ['land', 0, 23, 0, 28, 13],
    ['coast', 0, 16, 0, 30, 19],
  ] as const) {
    const rows = creatures.filter(c => c.category === category)
    const count = (quality?: string) => rows.filter(c => c.quality === quality).length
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

it('only acknowledges a signed-in submission with a receipt and keeps failed text', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  vi.stubEnv('DEV', false)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const render = () => act(() => root.render(<EntryCorrection section="creatures" id="creature-water-41002" name="Grass Carp" />))
  try {
    session.status = 'anonymous'
    await render()
    const field = host.querySelector('textarea')!
    const button = host.querySelector<HTMLButtonElement>('button[type=submit]')!
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Test detail')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(button.disabled).toBe(true)
    session.status = 'authenticated'; await render()
    expect(button.disabled).toBe(false)
    send.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({}).mockResolvedValueOnce({ id: 'mock-ticket' })
    const status = () => host.querySelector('[role=status]')?.textContent
    for (let i = 0; i < 2; i++) {
      await act(async () => { button.click(); button.click() })
      expect(status()).toBe('correction.failed')
      expect(field.value).toBe('Test detail')
    }
    await act(async () => { button.click() })
    expect(status()).toBe('correction.sent')
    expect(send).toHaveBeenCalledTimes(3)
    const message = send.mock.lastCall![0].body.message
    expect(message).toContain('#creatures/creature-water-41002')
    expect(message).not.toContain('private=')
    expect(field.value).toBe('')
  } finally {
    await act(() => root.unmount()); host.remove(); vi.unstubAllEnvs()
  }
})

it('renders corner triangle error-report buttons without sending in local preview and omits unowned circles', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  vi.stubEnv('DEV', true)
  send.mockClear()
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(() => root.render(<>
      <EntryCorrection section="plants" id="specimen-30222" name="Plump Tomato" variant="card-corner" />
      <FishOwnedButton fishName="Plump Tomato" owned={false} onToggle={() => {}} testId="owned-unowned" />
      <FishOwnedButton fishName="Plump Tomato" owned={true} onToggle={() => {}} testId="owned-checked" />
    </>))
    const trigger = host.querySelector<HTMLButtonElement>('[data-testid="entry-correction-specimen-30222"]')!
    expect(trigger).toBeTruthy()
    expect(trigger.getAttribute('aria-label')).toBe('correction.entryAria')
    expect(trigger.getAttribute('title')).toBe('correction.entryAria')
    expect(trigger.querySelector('svg')).toBeTruthy()
    expect(host.querySelector('[data-testid="owned-unowned"] svg')).toBeNull()
    expect(host.querySelector('[data-testid="owned-checked"] svg')).toBeTruthy()
    const field = host.querySelector('textarea')!
    const button = host.querySelector<HTMLButtonElement>('button[type=submit]')!
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Local check')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { button.click() })
    expect(host.querySelector('[role=status]')?.textContent).toBe('correction.previewed')
    expect(send).not.toHaveBeenCalled()
  } finally {
    await act(() => root.unmount()); host.remove(); vi.unstubAllEnvs()
  }
})

it('groups all 95 verified flowers into 15 species families without assigning natural color as tier', () => {
  expect(flowerFamilies).toHaveLength(15)
  expect(flowerFamilies.reduce((sum, g) => sum + g.members.length, 0)).toBe(95)
  expect(flowerFamilies.reduce((sum, g) => sum + g.crosses.length, 0)).toBe(48)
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
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const toggled: string[] = []
  const tomato = cropFamilies.find(f => f.key === 'tomato')!
  const matchingIds = new Set(tomato.members.map(m => m.route))
  const fakeCollection = {
    selection: 'crop' as const,
    allOwned: new Set<string>(),
    ownedSet: new Set<string>(),
    isOwned: (id: string) => toggled.includes(id),
    toggleOwned: (id: string) => { toggled.push(id) },
    resetOwned: () => {},
    ownedCount: 0,
    totalCount: 85,
    missingCount: 85,
  }
  const initialHash = location.hash
  try {
    await act(() => root.render(
      <CropFamilyList matchingIds={matchingIds} language="zh-CN" collection={fakeCollection} />,
    ))
    const card = host.querySelector('[data-crop-family="tomato"]')!
    expect(card.getAttribute('data-selected-crop')).toBe('tomato')
    expect(host.querySelector('[data-testid="crop-card-active-name-tomato"]')?.textContent).toBe('番茄')

    const plumpBtn = host.querySelector<HTMLButtonElement>('[data-testid="crop-slot-select-specimen-30222"]')!
    await act(async () => { plumpBtn.click() })
    expect(location.hash).toBe(initialHash)
    expect(card.getAttribute('data-selected-crop')).toBe('specimen-30222')
    expect(host.querySelector('[data-testid="crop-card-active-name-tomato"]')?.textContent).toBe('丰硕番茄')
    expect(host.querySelector('[data-testid="crop-card-score-tomato"]')?.textContent).toContain('+15')

    // Toggling collection on another slot targets that slot and keeps active selection unchanged.
    const dreamToggle = host.querySelector<HTMLButtonElement>('[data-testid="fish-owned-toggle-specimen-30223"]')!
    await act(async () => { dreamToggle.click() })
    expect(toggled).toEqual(['specimen-30223'])
    expect(card.getAttribute('data-selected-crop')).toBe('specimen-30222')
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
    allOwned: new Set<string>(),
    ownedSet: new Set<string>(),
    isOwned: (id: string) => toggled.includes(id),
    toggleOwned: (id: string) => { toggled.push(id) },
    resetOwned: () => {},
    ownedCount: 0,
    totalCount: 95,
    missingCount: 95,
  }
  const initialHash = location.hash
  try {
    await act(() => root.render(
      <FlowerFamilyList matchingIds={matchingIds} language="zh-CN" collection={fakeCollection} />,
    ))
    const card = host.querySelector('[data-flower-species="百合"]')!
    const blackLily = host.querySelector<HTMLButtonElement>('[data-testid="flower-slot-select-flower-56002"]')!
    await act(async () => { blackLily.click() })
    expect(location.hash).toBe(initialHash)
    expect(card.getAttribute('data-selected-flower')).toBe('flower-56002')
    expect(host.querySelector('[data-testid="flower-card-routes-百合"]')?.textContent).toContain('紫霞百合')
    const otherToggle = host.querySelector<HTMLButtonElement>('[data-testid="fish-owned-toggle-flower-56000"]')!
    await act(async () => { otherToggle.click() })
    expect(toggled).toEqual(['flower-56000'])
    expect(card.getAttribute('data-selected-flower')).toBe('flower-56002')
  } finally {
    await act(() => root.unmount()); host.remove()
  }
})
