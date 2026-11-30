// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { SiteFeedback } from './SiteFeedback'

const api = vi.hoisted(() => ({
  createSiteFeedback: vi.fn(), listMySiteFeedback: vi.fn(), listSiteFeedbackQueue: vi.fn(), resolveSiteFeedback: vi.fn(),
  result: (p: Promise<unknown>) => p,
}))
vi.mock('@gamemap/api-core', () => api)
const session = vi.hoisted(() => ({ enabled: true, status: 'authenticated', user: { id: 'a', isSuperuser: true }, client: { requestClient: {} } }))
vi.mock('@gamemap/auth', () => ({ useAuth: () => session }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }) }))

it('keeps failed drafts and refreshes the appropriate private list after writes', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const item = { id: 'test', message: 'example', createdAt: '2026-11-30', status: 'open' }
  api.listMySiteFeedback.mockResolvedValue({ items: [] })
  api.listSiteFeedbackQueue.mockResolvedValue({ items: [item] })
  api.createSiteFeedback.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(item)
  api.resolveSiteFeedback.mockResolvedValue({ ...item, status: 'resolved' })
  try {
    await act(async () => root.render(<SiteFeedback />))
    const field = host.querySelector('textarea')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, ' example ')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const send = () => host.querySelector('form button')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    await act(async () => { send() })
    expect(field.value).toBe(' example ')
    expect(host.querySelector('[role=alert]')?.textContent).toBe('siteFeedback.failed')
    await act(async () => { send() })
    expect(field.value).toBe('')
    expect(api.createSiteFeedback).toHaveBeenLastCalledWith(expect.objectContaining({ body: { message: 'example' } }))
    const select = host.querySelector('select')!
    await act(async () => { select.value = 'open'; select.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(host.textContent).toContain('example')
    await act(async () => host.querySelector<HTMLButtonElement>('li button')!.click())
    expect(api.resolveSiteFeedback).toHaveBeenCalledWith(expect.objectContaining({ path: { id: 'test' } }))
  } finally {
    await act(async () => root.unmount()); host.remove()
  }
})
