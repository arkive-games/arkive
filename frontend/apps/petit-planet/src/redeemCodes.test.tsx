// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from 'i18next'
import './i18n'
import { catalogText, languages } from './data'
import {
  copyCodeToClipboard,
  filterRedeemCodes,
  formatRedeemReward,
  officialWebRedeemUrl,
  redeemCodes,
  type RedeemCodeEntry,
} from './redeemCodes'
import { RedeemCodesPage } from './RedeemCodesPage'

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

describe('petit-planet redeem codes data and helpers', () => {
  it('stores complete verified CN and Global codes without duplicates or CJK leaks in en-US', () => {
    expect(redeemCodes).toHaveLength(31)
    const keys = redeemCodes.map(entry => `${entry.server}:${entry.code}`)
    expect(new Set(keys).size).toBe(redeemCodes.length)

    const cnCodes = redeemCodes.filter(entry => entry.server === 'cn')
    const globalCodes = redeemCodes.filter(entry => entry.server === 'global')
    expect(cnCodes).toHaveLength(15)
    expect(globalCodes).toHaveLength(16)

    const xbgdgogo = redeemCodes.find(entry => entry.code === 'XBGDGOGO')
    expect(xbgdgogo).toMatchObject({
      server: 'cn',
      status: 'active',
      rewards: [{ item: 'curioSeaWhistle', count: 5 }],
      expiresAt: '2027-01-05 23:59 (UTC+8)',
    })

    const ptplCozy = redeemCodes.find(entry => entry.code === 'PTPLCOZYGIFT')
    expect(ptplCozy).toMatchObject({
      server: 'global',
      status: 'active',
      rewards: [{ item: 'curioSeaWhistle', count: 5 }],
      expiresAt: '2027-01-05 23:59 (UTC+8)',
    })

    for (const entry of redeemCodes) {
      expect(entry.code.trim()).toBe(entry.code)
      expect(entry.rewards.length).toBeGreaterThan(0)
      for (const reward of entry.rewards) {
        const zh = formatRedeemReward(reward, 'zh-CN')
        const en = formatRedeemReward(reward, 'en-US')
        expect(zh.length).toBeGreaterThan(0)
        expect(en.length).toBeGreaterThan(0)
        expect(CJK.test(en), `unexpected CJK in en-US reward for ${entry.code}: ${en}`).toBe(false)
      }
    }

    const enCopy = JSON.stringify(catalogText['en-US'].redeemCodes)
    expect(CJK.test(enCopy)).toBe(false)
  })

  it('builds official web redemption URLs with localized base and prefilled code query', () => {
    expect(officialWebRedeemUrl('zh-CN')).toBe('https://planet.hoyoverse.com/zh-tw/redeem')
    expect(officialWebRedeemUrl('en-US')).toBe('https://planet.hoyoverse.com/en/redeem')
    expect(officialWebRedeemUrl('zh-CN', 'PTPLCOZYGIFT')).toBe('https://planet.hoyoverse.com/zh-tw/redeem?code=PTPLCOZYGIFT')
    expect(officialWebRedeemUrl('en-US', 'PTPLCOZYGIFT')).toBe('https://planet.hoyoverse.com/en/redeem?code=PTPLCOZYGIFT')
  })

  it.each(languages)('filters by server and fuzzy-matches code, rewards, and server in %s', language => {
    expect(filterRedeemCodes(redeemCodes, { language })).toHaveLength(31)
    expect(filterRedeemCodes(redeemCodes, { server: 'cn', language })).toHaveLength(15)
    expect(filterRedeemCodes(redeemCodes, { server: 'global', language })).toHaveLength(16)

    expect(filterRedeemCodes(redeemCodes, { query: 'xbgdgogo', language }).map(e => e.code)).toEqual(['XBGDGOGO'])
    expect(filterRedeemCodes(redeemCodes, { query: 'cozygift', language }).map(e => e.code)).toEqual(['PTPLCOZYGIFT'])
    expect(filterRedeemCodes(redeemCodes, { query: '奇物海哨', language }).map(e => e.code)).toEqual([
      'XBGDGOGO',
      'PTPLCOZYGIFT',
      'XBGD1204',
      'PTPL1204',
    ])
    expect(filterRedeemCodes(redeemCodes, { query: 'Curio Sea Whistle', language }).map(e => e.code)).toEqual([
      'XBGDGOGO',
      'PTPLCOZYGIFT',
      'XBGD1204',
      'PTPL1204',
    ])
    expect(filterRedeemCodes(redeemCodes, { query: 'B站', language }).map(e => e.code)).toContain('XBGDbzYY')
    expect(filterRedeemCodes(redeemCodes, { query: '国服', language }).every(e => e.server === 'cn')).toBe(true)
    expect(filterRedeemCodes(redeemCodes, { query: 'Global', language }).every(e => e.server === 'global')).toBe(true)
  })

  it('sorts active codes before expired ones and supports status filtering', () => {
    const sample: RedeemCodeEntry[] = [
      { code: 'EXPIRED01', server: 'global', status: 'expired', rewards: [{ item: 'dough', count: 50 }] },
      { code: 'ACTIVE01', server: 'cn', status: 'active', rewards: [{ item: 'curioSeaWhistle', count: 5 }] },
    ]
    expect(filterRedeemCodes(sample, { language: 'en-US' }).map(e => e.code)).toEqual(['ACTIVE01', 'EXPIRED01'])
    expect(filterRedeemCodes(sample, { status: 'active', language: 'en-US' }).map(e => e.code)).toEqual(['ACTIVE01'])
    expect(filterRedeemCodes(sample, { status: 'expired', language: 'en-US' }).map(e => e.code)).toEqual(['EXPIRED01'])
  })

  it('falls back to execCommand when Clipboard API is unavailable or fails', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const execCommand = vi.fn().mockReturnValue(true)
    Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true })

    await expect(copyCodeToClipboard('XBGDGOGO')).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledWith('XBGDGOGO')
    expect(execCommand).toHaveBeenCalledWith('copy')
  })
})

describe('RedeemCodesPage interactions and bilingual output', () => {
  let host: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeEach(async () => {
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await i18n.changeLanguage('zh-CN')
  })

  afterEach(async () => {
    await act(() => root.unmount())
    host.remove()
    vi.restoreAllMocks()
  })

  it('renders official portal links, supports copy feedback, server filtering, and search in zh-CN', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    await act(async () => {
      root.render(
        <I18nextProvider i18n={i18n}>
          <RedeemCodesPage language="zh-CN" />
        </I18nextProvider>,
      )
    })

    const portalLink = host.querySelector<HTMLAnchorElement>('[data-testid="codes-official-portal-link"]')!
    expect(portalLink.href).toBe('https://planet.hoyoverse.com/zh-tw/redeem')
    expect(portalLink.target).toBe('_blank')
    expect(portalLink.rel).toContain('noopener')
    expect(portalLink.rel).toContain('noreferrer')

    // Global cards include a direct prefilled web-redemption link; CN cards do not.
    const ptplRedeem = host.querySelector<HTMLAnchorElement>('[data-testid="code-redeem-PTPLCOZYGIFT"]')!
    expect(ptplRedeem.href).toBe('https://planet.hoyoverse.com/zh-tw/redeem?code=PTPLCOZYGIFT')
    expect(host.querySelector('[data-testid="code-redeem-XBGDGOGO"]')).toBeNull()

    // One-click copy writes to clipboard and switches to copied feedback.
    const copyBtn = host.querySelector<HTMLButtonElement>('[data-testid="code-copy-XBGDGOGO"]')!
    await act(async () => {
      copyBtn.click()
    })
    expect(writeText).toHaveBeenCalledWith('XBGDGOGO')
    expect(copyBtn.dataset.copied).toBe('true')
    expect(copyBtn.textContent).toContain('已复制')

    // Filter to CN only.
    const cnFilter = host.querySelector<HTMLButtonElement>('[data-testid="codes-filter-cn"]')!
    await act(async () => {
      cnFilter.click()
    })
    expect(host.querySelectorAll('.code-card')).toHaveLength(15)
    expect(host.querySelector('[data-testid="code-value-PTPLCOZYGIFT"]')).toBeNull()

    // Filter to Global only.
    const globalFilter = host.querySelector<HTMLButtonElement>('[data-testid="codes-filter-global"]')!
    await act(async () => {
      globalFilter.click()
    })
    expect(host.querySelectorAll('.code-card')).toHaveLength(16)
    expect(host.querySelector('[data-testid="code-value-PTPLCOZYGIFT"]')).not.toBeNull()

    // Search via the shared CatalogSearchInput narrows results and clear restores them.
    const searchInput = host.querySelector<HTMLInputElement>('input[type="search"]')!
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      valueSetter.call(searchInput, 'PTPLCOZYGIFT')
      searchInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.querySelectorAll('.code-card')).toHaveLength(1)
    expect(host.querySelector('[data-testid="code-value-PTPLCOZYGIFT"]')).not.toBeNull()

    const clearBtn = host.querySelector<HTMLButtonElement>('.catalog-search-clear')!
    await act(async () => {
      clearBtn.click()
    })
    expect(host.querySelectorAll('.code-card')).toHaveLength(16)
  })

  it('renders pure English UI, aria-labels, and English web redemption URLs in en-US with zero CJK leaks', async () => {
    await i18n.changeLanguage('en-US')
    await act(async () => {
      root.render(
        <I18nextProvider i18n={i18n}>
          <RedeemCodesPage language="en-US" />
        </I18nextProvider>,
      )
    })

    const portalLink = host.querySelector<HTMLAnchorElement>('[data-testid="codes-official-portal-link"]')!
    expect(portalLink.href).toBe('https://planet.hoyoverse.com/en/redeem')

    const ptplRedeem = host.querySelector<HTMLAnchorElement>('[data-testid="code-redeem-PTPLCOZYGIFT"]')!
    expect(ptplRedeem.href).toBe('https://planet.hoyoverse.com/en/redeem?code=PTPLCOZYGIFT')

    expect(CJK.test(host.textContent ?? '')).toBe(false)
    for (const el of host.querySelectorAll('[aria-label]')) {
      expect(CJK.test(el.getAttribute('aria-label') ?? '')).toBe(false)
    }
  })

  it('exposes status filters when expired codes exist in the provided list', async () => {
    const mixed: RedeemCodeEntry[] = [
      { code: 'PTPLCOZYGIFT', server: 'global', status: 'active', rewards: [{ item: 'curioSeaWhistle', count: 5 }] },
      { code: 'OLDGIFT2026', server: 'cn', status: 'expired', rewards: [{ item: 'dough', count: 50 }] },
    ]
    await act(async () => {
      root.render(
        <I18nextProvider i18n={i18n}>
          <RedeemCodesPage language="zh-CN" entries={mixed} />
        </I18nextProvider>,
      )
    })

    const expiredBtn = host.querySelector<HTMLButtonElement>('[data-testid="codes-filter-expired"]')!
    expect(expiredBtn).not.toBeNull()
    await act(async () => {
      expiredBtn.click()
    })
    expect(host.querySelectorAll('.code-card')).toHaveLength(1)
    expect(host.querySelector('[data-testid="code-value-OLDGIFT2026"]')).not.toBeNull()
  })
})
