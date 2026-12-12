// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SiteFeedback } from './SiteFeedback'

const api = vi.hoisted(() => ({
  createSiteFeedback: vi.fn(), listMySiteFeedback: vi.fn(), listSiteFeedbackQueue: vi.fn(), resolveSiteFeedback: vi.fn(),
  result: (p: Promise<unknown>) => p,
}))
vi.mock('@gamemap/api-core', async importOriginal => ({ ...await importOriginal<typeof import('@gamemap/api-core')>(), ...api }))
const session = vi.hoisted(() => ({ enabled: true, status: 'authenticated', user: { id: 'a', isSuperuser: true }, client: { requestClient: {} } }))
vi.mock('@gamemap/auth', () => ({ useAuth: () => session }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }) }))

const item = { id: 'b548c556-701e-4664-886e-c7b768ce4ea0', message: 'example', createdAt: '2024-02-29T12:00:00.123456789+08:00', status: 'open' }
let root: ReturnType<typeof createRoot>
let host: HTMLDivElement
let sequence = 0
const field = () => host.querySelector('textarea')!
const render = () => act(async () => root.render(<SiteFeedback />))
const edit = (value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field(), value)
  field().dispatchEvent(new Event('input', { bubbles: true }))
})
const submit = () => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
const send = () => act(async () => { submit() })

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  session.user.id = String(++sequence)
  session.status = 'authenticated'
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  vi.resetAllMocks()
  api.listMySiteFeedback.mockResolvedValue({ items: [], hasMore: false })
  api.listSiteFeedbackQueue.mockResolvedValue({ items: [item], hasMore: false })
  await render()
  await edit(' example ')
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

it('accepts a matching receipt and checks which ticket was resolved', async () => {
  api.createSiteFeedback.mockResolvedValue(item)
  await send()
  expect(field().value).toBe('')
  expect(host.textContent).toContain('siteFeedback.sent')
  expect(api.createSiteFeedback).toHaveBeenLastCalledWith(expect.objectContaining({ body: { message: 'example' } }))
  expect(api.listMySiteFeedback).toHaveBeenCalledTimes(2)
  const select = host.querySelector('select')!
  await act(async () => { select.value = 'open'; select.dispatchEvent(new Event('change', { bubbles: true })) })
  expect(host.textContent).toContain('example')
  const resolve = () => act(async () => host.querySelector<HTMLButtonElement>('li button')!.click())
  api.resolveSiteFeedback.mockResolvedValueOnce({ ...item, id: crypto.randomUUID(), status: 'resolved' })
    .mockResolvedValueOnce({ ...item, status: 'resolved' })
  await resolve()
  expect(host.textContent).toContain('siteFeedback.failed')
  await resolve()
  expect(host.textContent).toContain('siteFeedback.handled')
  expect(api.resolveSiteFeedback).toHaveBeenCalledWith(expect.objectContaining({ path: { id: item.id } }))
})

it.each([
  null, undefined, {}, [], ...[{}, ' ', 'test', '00000000-0000-0000-0000-000000000000', item.id + 'x'].map(id => ({ ...item, id })),
  ...[undefined, 'resolved', 1, 'invalid'].map(status => ({ ...item, status })),
  ...[undefined, ' ', 42, 'other'].map(message => ({ ...item, message })),
  ...[undefined, 0, '0', '2026-02-29T00:00:00Z', '2024-04-31T00:00:00Z', '2026-12-12', '2026-12-12T00:00:00',
    '2026-12-12T24:00:00Z', '2026-12-12T00:60:00Z', '2026-12-12T00:00:60Z', '2026-12-12T00:00:00+24:00',
    '2026-12-12T00:00:00+01:60'].map(createdAt => ({ ...item, createdAt })),
])('does not acknowledge an invalid receipt %#', async receipt => {
  api.createSiteFeedback.mockResolvedValue(receipt)
  await send()
  expect(field().value).toBe(' example ')
  expect(host.querySelector('[role=alert]')?.textContent).toBe('siteFeedback.uncertain')
  expect(api.createSiteFeedback).toHaveBeenCalledTimes(1)
  expect(api.listMySiteFeedback).toHaveBeenCalledTimes(1)
})

it.each([401, 404, 422, 429, 500, 0])('keeps the draft without replay after error %i', async status => {
  api.createSiteFeedback.mockRejectedValue(status ? { status } : new Error('offline'))
  await send()
  expect(host.querySelector('[role=alert]')?.textContent).toBe('siteFeedback.' + (status >= 400 && status < 500 ? status : 'uncertain'))
  await act(async () => root.render(null))
  await render()
  expect(field().value).toBe(' example ')
  expect(api.createSiteFeedback).toHaveBeenCalledTimes(1)
})

it('locks synchronously, isolates drafts and ignores a late receipt even after returning', async () => {
  let finish!: (value: unknown) => void
  api.createSiteFeedback.mockReturnValue(new Promise(resolve => { finish = resolve }))
  await act(async () => { submit(); submit() })
  expect(api.createSiteFeedback).toHaveBeenCalledTimes(1)
  expect(field().disabled).toBe(true)
  const owner = session.user.id
  session.status = 'anonymous'
  await render()
  expect(field()).toBeNull()
  expect(api.createSiteFeedback.mock.calls[0][0].signal.aborted).toBe(true)
  session.status = 'authenticated'
  session.user.id = 'second'
  await render()
  expect(field().value).toBe('')
  expect(host.querySelector('[role=alert]')).toBeNull()
  await edit('second draft')
  session.user.id = owner
  await render()
  expect(field().value).toBe(' example ')
  expect(host.textContent).toContain('siteFeedback.uncertain')
  await edit('new draft')
  await act(async () => finish(item))
  expect(field().value).toBe('new draft')
  expect(host.textContent).not.toContain('siteFeedback.sent')
  session.user.id = 'second'
  await render()
  expect(field().value).toBe('second draft')
  expect(api.createSiteFeedback).toHaveBeenCalledTimes(1)
})
