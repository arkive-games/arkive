// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { ARKIVE_PRERENDER_GLOBAL, AuthProvider, useAuth } from './AuthProvider'

afterEach(cleanup)

it('preserves the signed-in account when post-save refresh fails, and allows retry', async () => {
  let fail = false
  let avatarUrl = '/old.webp'
  let auth: ReturnType<typeof useAuth>
  function Probe() { auth = useAuth(); return <span>{auth.status}:{auth.user?.avatarUrl}</span> }
  render(<AuthProvider baseUrl="https://api.example.test" adapter={async (config) => {
    if (fail) throw new Error('Offline')
    return { config, headers: {}, status: 200, statusText: 'OK', data: {
      id: 'account-a', uid: 10001, specialUid: null, name: 'Reader', email: 'reader@example.test', avatarUrl,
      isActive: true, isVerified: true, isSuperuser: false,
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    } }
  }}><Probe /></AuthProvider>)
  await waitFor(() => expect(auth!.status).toBe('authenticated'))
  fail = true
  await act(async () => {
    await expect(auth!.refresh({ preserveOnError: true, expectedUserId: 'account-a' })).rejects.toThrow()
  })
  expect(auth!.status).toBe('authenticated')
  expect(auth!.user?.avatarUrl).toBe('/old.webp')
  fail = false
  avatarUrl = '/new.webp'
  await act(async () => { await auth!.refresh({ preserveOnError: true, expectedUserId: 'account-a' }) })
  expect(auth!.user?.avatarUrl).toBe('/new.webp')
})

it('distinguishes confirmed anonymous (401/logout) from unknown sessionState (network/5xx) while keeping status=anonymous for header chrome', async () => {
  let mode: 'network' | '500' | '401' | '200' = 'network'
  let auth: ReturnType<typeof useAuth>
  function Probe() { auth = useAuth(); return <span>{auth.status}:{auth.sessionState}</span> }
  render(<AuthProvider baseUrl="https://api.example.test" adapter={async (config) => {
    const url = `${config.baseURL ?? ''}${config.url ?? ''}`
    if (url.endsWith('/auth/cookie/logout')) {
      return { config, headers: {}, status: 204, statusText: 'No Content', data: '' }
    }
    if (mode === 'network') throw new Error('Network Error')
    if (mode === '500') {
      return { config, headers: {}, status: 500, statusText: 'Internal Server Error', data: { code: 'InternalError' } }
    }
    if (mode === '401') {
      return { config, headers: {}, status: 401, statusText: 'Unauthorized', data: { code: 'UnauthorizedError' } }
    }
    return {
      config,
      headers: {},
      status: 200,
      statusText: 'OK',
      data: {
        id: 'account-a', uid: 10001, specialUid: null, name: 'Reader', email: 'reader@example.test', avatarUrl: null,
        isActive: true, isVerified: true, isSuperuser: false,
        createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
      },
    }
  }}><Probe /></AuthProvider>)

  // Network error -> status degrades to anonymous for browsing chrome, sessionState is unknown.
  await waitFor(() => expect(auth!.sessionState).toBe('unknown'))
  expect(auth!.status).toBe('anonymous')

  // 500 error on retry -> still unknown.
  mode = '500'
  await act(async () => { await auth!.refresh() })
  expect(auth!.status).toBe('anonymous')
  expect(auth!.sessionState).toBe('unknown')

  // Explicit 401 -> confirmed anonymous.
  mode = '401'
  await act(async () => { await auth!.refresh() })
  expect(auth!.status).toBe('anonymous')
  expect(auth!.sessionState).toBe('anonymous')

  // 200 user -> authenticated.
  mode = '200'
  await act(async () => { await auth!.refresh() })
  expect(auth!.status).toBe('authenticated')
  expect(auth!.sessionState).toBe('authenticated')

  // Explicit logout -> confirmed anonymous.
  await act(async () => { await auth!.logout() })
  expect(auth!.status).toBe('anonymous')
  expect(auth!.sessionState).toBe('anonymous')
})

it('holds neutral prerender state without probing /users/me when __ARKIVE_PRERENDER__ is set, while real runtime still probes', async () => {
  let requests = 0
  let auth: ReturnType<typeof useAuth>
  function Probe() { auth = useAuth(); return <span>{auth.status}:{auth.sessionState}</span> }
  const failingAdapter = async () => {
    requests += 1
    throw new Error('CORS blocked from 127.0.0.1')
  }

  const globalRecord = globalThis as Record<string, unknown>
  globalRecord[ARKIVE_PRERENDER_GLOBAL] = true
  try {
    render(<AuthProvider baseUrl="https://api.example.test" adapter={failingAdapter}><Probe /></AuthProvider>)
    await act(async () => { await Promise.resolve() })
    expect(auth!.status).toBe('loading')
    expect(auth!.sessionState).toBe('prerender')
    expect(auth!.user).toBeNull()
    expect(requests).toBe(0)
  } finally {
    delete globalRecord[ARKIVE_PRERENDER_GLOBAL]
    cleanup()
  }

  // Without the build-time flag, real runtime probes /users/me and reports unknown on network failure.
  render(<AuthProvider baseUrl="https://api.example.test" adapter={failingAdapter}><Probe /></AuthProvider>)
  await waitFor(() => expect(auth!.sessionState).toBe('unknown'))
  expect(auth!.status).toBe('anonymous')
  expect(requests).toBe(1)
})
