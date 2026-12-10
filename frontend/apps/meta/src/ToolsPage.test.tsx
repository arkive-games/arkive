// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SITES } from './sites'
import { ToolsPage } from './ToolsPage'

const authState = vi.hoisted(() => ({
  status: 'authenticated' as 'authenticated' | 'anonymous' | 'loading',
  user: { uid: 42 },
}))

const userSystem = vi.hoisted(() => ({
  favoriteToolIds: [] as string[],
  toggleFavoriteTool: vi.fn<(id: string) => Promise<boolean>>(async () => true),
}))

vi.mock('@gamemap/auth', () => ({
  useAuth: () => authState,
}))

vi.mock('./UserSystemState', () => ({
  useUserSystem: () => ({
    state: { favoriteToolIds: userSystem.favoriteToolIds },
    toggleFavoriteTool: userSystem.toggleFavoriteTool,
  }),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { resolvedLanguage: 'en-US', language: 'en-US' },
    t: (key: string, params?: Record<string, string>) =>
      params?.name ? `${key}:${params.name}` : key,
  }),
}))

beforeEach(() => {
  authState.status = 'authenticated'
  userSystem.favoriteToolIds = []
  userSystem.toggleFavoriteTool.mockReset()
  userSystem.toggleFavoriteTool.mockResolvedValue(true)
})

afterEach(() => {
  cleanup()
})

describe('ToolsPage card favorite and independent click behavior', () => {
  it('renders independent overlay favorite buttons and toggles without opening the tool', async () => {
    const onOpenFeature = vi.fn()
    const onAuthRequired = vi.fn()
    const { container } = render(
      <ToolsPage
        sites={SITES}
        onOpenFeature={onOpenFeature}
        onAuthRequired={onAuthRequired}
      />,
    )

    const cards = Array.from(container.querySelectorAll('.tools-card'))
    expect(cards.length).toBeGreaterThanOrEqual(7)

    const firstCard = cards[0]!
    const favButton = firstCard.querySelector<HTMLButtonElement>('.tools-card-favorite')!
    const toolLink = firstCard.querySelector<HTMLAnchorElement>('.tools-card-link')!
    const gameLink = firstCard.querySelector<HTMLAnchorElement>('.tools-card-game')!

    expect(favButton).not.toBeNull()
    expect(toolLink.contains(favButton)).toBe(false)
    expect(gameLink.contains(favButton)).toBe(false)
    expect(favButton.getAttribute('aria-pressed')).toBe('false')
    expect(favButton.classList.contains('is-active')).toBe(false)

    fireEvent.click(favButton)
    await waitFor(() => expect(userSystem.toggleFavoriteTool).toHaveBeenCalledTimes(1))
    expect(onOpenFeature).not.toHaveBeenCalled()
    expect(onAuthRequired).not.toHaveBeenCalled()

    fireEvent.click(gameLink)
    expect(onOpenFeature).not.toHaveBeenCalled()
    expect(userSystem.toggleFavoriteTool).toHaveBeenCalledTimes(1)

    fireEvent.click(toolLink)
    expect(onOpenFeature).toHaveBeenCalledTimes(1)
    expect(userSystem.toggleFavoriteTool).toHaveBeenCalledTimes(1)
  })

  it('reflects active state and prompts login for anonymous users without opening the tool', () => {
    userSystem.favoriteToolIds = ['palworld-breeding']
    const onOpenFeature = vi.fn()
    const onAuthRequired = vi.fn()

    const { container, rerender } = render(
      <ToolsPage
        sites={SITES}
        onOpenFeature={onOpenFeature}
        onAuthRequired={onAuthRequired}
      />,
    )

    const activeCard = container
      .querySelector('.tools-stage[data-tool-visual="palworld-breeding"]')!
      .closest('.tools-card')!
    const activeFav = activeCard.querySelector<HTMLButtonElement>('.tools-card-favorite')!
    expect(activeFav.getAttribute('aria-pressed')).toBe('true')
    expect(activeFav.classList.contains('is-active')).toBe(true)

    authState.status = 'anonymous'
    rerender(
      <ToolsPage
        sites={SITES}
        onOpenFeature={onOpenFeature}
        onAuthRequired={onAuthRequired}
      />,
    )

    const anonFav = container.querySelector<HTMLButtonElement>('.tools-card-favorite')!
    expect(anonFav.getAttribute('aria-pressed')).toBe('false')
    expect(anonFav.classList.contains('is-active')).toBe(false)

    fireEvent.click(anonFav)
    expect(onAuthRequired).toHaveBeenCalledTimes(1)
    expect(userSystem.toggleFavoriteTool).not.toHaveBeenCalled()
    expect(onOpenFeature).not.toHaveBeenCalled()
  })
})
