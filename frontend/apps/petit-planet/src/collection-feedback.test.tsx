// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://example.test/petit-planet/?private=hidden"}
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { EntryCorrection } from './EntryCorrection'
import { collectionMemory, selectCollection } from './collections'
import { ownedFishMemory } from './fishCollection'
import { draftArtworkQuality } from './artworkQuality'
import { creatures } from './creatures'

const send = vi.hoisted(() => vi.fn())
const session = vi.hoisted(() => ({ enabled: true, user: { id: 'player' }, status: 'authenticated', client: { requestClient: {} } }))
vi.mock('@gamemap/api-core', () => ({ createSiteFeedback: send, result: (p: Promise<unknown>) => p }))
vi.mock('@gamemap/auth', () => ({ useAuth: () => session }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock('@gamemap/ui', () => {
  const wrapper = ({ children }: { children: ReactNode }) => <>{children}</>
  return { Dialog: wrapper, DialogContent: wrapper, DialogTrigger: wrapper, DialogTitle: wrapper, DialogDescription: wrapper, Button: 'button' }
})

it('keeps the old water store and isolates flower, harvest, creature and recipe IDs', () => {
  expect(collectionMemory.water).toBe(ownedFishMemory)
  expect(new Set(Object.values(collectionMemory).map(s => s.record.surface + '/' + s.record.id)).size).toBe(6)
  expect(selectCollection('plants', 'flower-50146')).toBe('flowers')
  expect(selectCollection('plants', 'shoot')).toBe('plants')
  expect(selectCollection('neighbors')).toBe('none')
  expect(selectCollection('recipes')).toBe('recipes')
  for (const c of creatures) expect(selectCollection('creatures', c.id)).toBe(c.category)
})

it('keeps disputed aquatic common records neutral without suppressing other categories', () => {
  for (const [category, neutral, white, purple, gold] of [
    ['water', 25, 0, 53, 31], ['land', 0, 23, 28, 13], ['coast', 0, 16, 30, 19],
  ] as const) {
    const rows = creatures.filter(c => c.category === category)
    const count = (quality?: string) => rows.filter(c => c.quality === quality).length
    expect([count(), count('white'), count('purple'), count('gold')]).toEqual([neutral, white, purple, gold])
    for (const c of rows) expect(draftArtworkQuality('creatures', c.id)).toBe(c.quality)
  }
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
