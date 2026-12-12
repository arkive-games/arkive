// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from 'i18next'
import './i18n'
import edgeoneConfigRaw from '../edgeone.json?raw'
import { catalogText, languages } from './data'
import {
  copyCodeToClipboard,
  filterRedeemCodes,
  formatRedeemCountdown,
  formatRedeemReward,
  isRedeemCodeActive,
  officialWebRedeemUrl,
  redeemCodes,
  type RedeemCodeEntry,
} from './redeemCodes'
import { RedeemCodesPage } from './RedeemCodesPage'

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/
const FIXED_NOW = Date.parse('2026-12-12T10:00:00+08:00')

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

describe('petit-planet redeem codes data, countdowns, and active filtering', () => {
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
      expiresAtIso: '2027-01-05T23:59:00+08:00',
    })

    const ptplCozy = redeemCodes.find(entry => entry.code === 'PTPLCOZYGIFT')
    expect(ptplCozy).toMatchObject({
      server: 'global',
      status: 'active',
      rewards: [{ item: 'curioSeaWhistle', count: 5 }],
      expiresAt: '2027-01-05 23:59 (UTC+8)',
      expiresAtIso: '2027-01-05T23:59:00+08:00',
    })

    for (const entry of redeemCodes) {
      expect(entry.code.trim()).toBe(entry.code)
      expect(entry.rewards.length).toBeGreaterThan(0)
      expect(isRedeemCodeActive(entry, FIXED_NOW)).toBe(true)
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

    // Verify the longest 3-item English rewards keep complete official names and quantities.
    const formattedEnByCode = new Map(
      redeemCodes.map(entry => [
        entry.code,
        entry.rewards.map(reward => formatRedeemReward(reward, 'en-US')).join(', '),
      ]),
    )
    expect(formattedEnByCode.get('XBGD1204CC')).toBe('Dough ×100, Quartz ×1, Stone ×10')
    expect(formattedEnByCode.get('CUPTPL1204')).toBe('Dough ×100, Quartz ×1, Stone ×10')
    expect(formattedEnByCode.get('PTPL1204LIFESIM')).toBe('Dough ×100, Broken Wood ×10, Stone ×8')
    expect(formattedEnByCode.get('PTPL1204GA')).toBe('Dough ×100, Broken Wood ×10, Stone ×8')
  })

  it('routes /codes/ via 301 redirect and avoids catch-all /codes* rewrites that shadow prerendered /codes/index.html', () => {
    const config = JSON.parse(edgeoneConfigRaw) as {
      redirects?: Array<{ source: string; destination: string; statusCode?: number }>
      rewrites?: Array<{ source: string; destination: string }>
    }
    expect(config.redirects).toContainEqual({
      source: '/codes/',
      destination: '/codes',
      statusCode: 301,
    })

    const rewriteSources = (config.rewrites ?? []).map(rule => rule.source)
    expect(rewriteSources).toContain('/codes')
    expect(rewriteSources).toContain('/codes?*')
    expect(rewriteSources).toContain('/codes/?*')
    expect(rewriteSources).not.toContain('/codes*')
    expect(rewriteSources).not.toContain('/codes/*')
  })

  it('builds official web redemption URLs with localized base', () => {
    expect(officialWebRedeemUrl('zh-CN')).toBe('https://planet.hoyoverse.com/zh-tw/redeem')
    expect(officialWebRedeemUrl('en-US')).toBe('https://planet.hoyoverse.com/en/redeem')
    expect(officialWebRedeemUrl('zh-CN', 'PTPLCOZYGIFT')).toBe('https://planet.hoyoverse.com/zh-tw/redeem?code=PTPLCOZYGIFT')
    expect(officialWebRedeemUrl('en-US', 'PTPLCOZYGIFT')).toBe('https://planet.hoyoverse.com/en/redeem?code=PTPLCOZYGIFT')
  })

  it('formats live countdowns cleanly across >7d, <=7d, <24h, <1h, and permanent codes', () => {
    const base: Omit<RedeemCodeEntry, 'code' | 'expiresAt' | 'expiresAtIso'> = {
      server: 'global',
      status: 'active',
      rewards: [{ item: 'dough', count: 50 }],
    }

    const over7d: RedeemCodeEntry = {
      ...base,
      code: 'LONG24D',
      expiresAt: '2027-01-05 23:59 (UTC+8)',
      expiresAtIso: '2027-01-05T23:59:00+08:00',
    }
    expect(formatRedeemCountdown(over7d, 'zh-CN', FIXED_NOW)).toEqual({
      label: '剩 24 天',
      title: '截止 2027-01-05 23:59 (UTC+8)',
      urgency: 'normal',
    })
    expect(formatRedeemCountdown(over7d, 'en-US', FIXED_NOW)).toEqual({
      label: '24d left',
      title: 'Expires 2027-01-05 23:59 (UTC+8)',
      urgency: 'normal',
    })

    const daysAndHours: RedeemCodeEntry = {
      ...base,
      code: 'SOON3D12H',
      expiresAt: '2026-12-15 22:00 (UTC+8)',
      expiresAtIso: '2026-12-15T22:00:00+08:00',
    }
    expect(formatRedeemCountdown(daysAndHours, 'zh-CN', FIXED_NOW)).toMatchObject({
      label: '剩 3 天 12 时',
      urgency: 'soon',
    })
    expect(formatRedeemCountdown(daysAndHours, 'en-US', FIXED_NOW)).toMatchObject({
      label: '3d 12h left',
      urgency: 'soon',
    })

    const hoursOnly: RedeemCodeEntry = {
      ...base,
      code: 'SOON5H',
      expiresAt: '2026-12-12 15:30 (UTC+8)',
      expiresAtIso: '2026-12-12T15:30:00+08:00',
    }
    expect(formatRedeemCountdown(hoursOnly, 'zh-CN', FIXED_NOW)).toMatchObject({
      label: '剩 5 小时',
      urgency: 'soon',
    })
    expect(formatRedeemCountdown(hoursOnly, 'en-US', FIXED_NOW)).toMatchObject({
      label: '5h left',
      urgency: 'soon',
    })

    const underHour: RedeemCodeEntry = {
      ...base,
      code: 'SOON30M',
      expiresAt: '2026-12-12 10:30 (UTC+8)',
      expiresAtIso: '2026-12-12T10:30:00+08:00',
    }
    expect(formatRedeemCountdown(underHour, 'zh-CN', FIXED_NOW)).toMatchObject({
      label: '< 1 小时',
      urgency: 'soon',
    })
    expect(formatRedeemCountdown(underHour, 'en-US', FIXED_NOW)).toMatchObject({
      label: '<1h left',
      urgency: 'soon',
    })

    const permanent: RedeemCodeEntry = { ...base, code: 'PERM01' }
    expect(formatRedeemCountdown(permanent, 'zh-CN', FIXED_NOW)).toMatchObject({
      label: '长期有效',
      urgency: 'permanent',
    })
    expect(formatRedeemCountdown(permanent, 'en-US', FIXED_NOW)).toMatchObject({
      label: 'Permanent',
      urgency: 'permanent',
    })
  })

  it('automatically excludes expired or inactive codes by status and live timestamp', () => {
    const sample: RedeemCodeEntry[] = [
      { code: 'STILLLIVE', server: 'cn', status: 'active', rewards: [{ item: 'curioSeaWhistle', count: 5 }], expiresAtIso: '2027-01-05T23:59:00+08:00' },
      { code: 'PASTDEADLINE', server: 'global', status: 'active', rewards: [{ item: 'dough', count: 50 }], expiresAtIso: '2026-12-12T09:59:00+08:00' },
      { code: 'MARKEDEXPIRED', server: 'cn', status: 'expired', rewards: [{ item: 'dough', count: 50 }] },
      { code: 'PERMCODE', server: 'cn', status: 'active', rewards: [{ item: 'avatarTapTap' }] },
    ]
    expect(filterRedeemCodes(sample, { language: 'en-US', nowMs: FIXED_NOW }).map(e => e.code)).toEqual([
      'STILLLIVE',
      'PERMCODE',
    ])
    // Once time advances past 2027-01-05, STILLLIVE disappears too.
    const afterJan = Date.parse('2027-01-06T00:00:00+08:00')
    expect(filterRedeemCodes(sample, { language: 'en-US', nowMs: afterJan }).map(e => e.code)).toEqual(['PERMCODE'])
  })

  it.each(languages)('filters by server and fuzzy-matches code, rewards, and server in %s', language => {
    expect(filterRedeemCodes(redeemCodes, { language, nowMs: FIXED_NOW })).toHaveLength(31)
    expect(filterRedeemCodes(redeemCodes, { server: 'cn', language, nowMs: FIXED_NOW })).toHaveLength(15)
    expect(filterRedeemCodes(redeemCodes, { server: 'global', language, nowMs: FIXED_NOW })).toHaveLength(16)

    expect(filterRedeemCodes(redeemCodes, { query: 'xbgdgogo', language, nowMs: FIXED_NOW }).map(e => e.code)).toEqual(['XBGDGOGO'])
    expect(filterRedeemCodes(redeemCodes, { query: 'cozygift', language, nowMs: FIXED_NOW }).map(e => e.code)).toEqual(['PTPLCOZYGIFT'])
    expect(filterRedeemCodes(redeemCodes, { query: '奇物海哨', language, nowMs: FIXED_NOW }).map(e => e.code)).toEqual([
      'XBGDGOGO',
      'PTPLCOZYGIFT',
      'XBGD1204',
      'PTPL1204',
    ])
    expect(filterRedeemCodes(redeemCodes, { query: 'Curio Sea Whistle', language, nowMs: FIXED_NOW }).map(e => e.code)).toEqual([
      'XBGDGOGO',
      'PTPLCOZYGIFT',
      'XBGD1204',
      'PTPL1204',
    ])
    expect(filterRedeemCodes(redeemCodes, { query: 'B站', language, nowMs: FIXED_NOW }).map(e => e.code)).toContain('XBGDbzYY')
    expect(filterRedeemCodes(redeemCodes, { query: '国服', language, nowMs: FIXED_NOW }).every(e => e.server === 'cn')).toBe(true)
    expect(filterRedeemCodes(redeemCodes, { query: 'Global', language, nowMs: FIXED_NOW }).every(e => e.server === 'global')).toBe(true)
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

describe('RedeemCodesPage single-row cards, top dual buttons, and bilingual output', () => {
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

  it('renders top CN + Global buttons, inline copy icon, live countdown, and zero card-level web links in zh-CN', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    await act(async () => {
      root.render(
        <I18nextProvider i18n={i18n}>
          <RedeemCodesPage language="zh-CN" now={FIXED_NOW} />
        </I18nextProvider>,
      )
    })

    // Top bar has exactly two redemption actions: CN in-game toggle + Global web link.
    const portalLink = host.querySelector<HTMLAnchorElement>('[data-testid="codes-official-portal-link"]')!
    expect(portalLink.href).toBe('https://planet.hoyoverse.com/zh-tw/redeem')
    expect(portalLink.target).toBe('_blank')
    expect(portalLink.rel).toContain('noopener')
    expect(portalLink.rel).toContain('noreferrer')

    const cnToggle = host.querySelector<HTMLButtonElement>('[data-testid="codes-cn-guide-toggle"]')!
    expect(cnToggle.getAttribute('aria-expanded')).toBe('false')
    expect(host.querySelector('[data-testid="codes-cn-guide-panel"]')).toBeNull()
    await act(async () => {
      cnToggle.click()
    })
    expect(cnToggle.getAttribute('aria-expanded')).toBe('true')
    expect(host.querySelector('[data-testid="codes-cn-guide-panel"]')?.textContent).toContain('飞件箱领取')

    // Zero card-level external links anywhere inside the grid.
    expect(host.querySelectorAll('[data-testid="codes-grid"] a')).toHaveLength(0)

    // Single-row header contains server badge, code, copy icon button, and countdown badge.
    const row = host.querySelector('[data-testid="code-row-XBGDGOGO"]')!
    expect(row.querySelector('[data-testid="code-server-XBGDGOGO"]')?.textContent).toBe('国服')
    expect(row.querySelector('[data-testid="code-value-XBGDGOGO"]')?.textContent).toBe('XBGDGOGO')
    expect(row.querySelector('[data-testid="code-countdown-XBGDGOGO"]')?.textContent).toBe('剩 24 天')
    expect(row.querySelector('[data-testid="code-countdown-XBGDGOGO"]')?.getAttribute('title')).toBe('截止 2027-01-05 23:59 (UTC+8)')
    expect(host.querySelector('[data-testid="code-countdown-MWDX1204"]')?.textContent).toBe('长期有效')

    // Copy icon button writes code and surfaces floating copied feedback.
    const copyBtn = row.querySelector<HTMLButtonElement>('[data-testid="code-copy-XBGDGOGO"]')!
    await act(async () => {
      copyBtn.click()
    })
    expect(writeText).toHaveBeenCalledWith('XBGDGOGO')
    expect(copyBtn.dataset.copied).toBe('true')
    expect(copyBtn.textContent).toContain('已复制')

    // Server filters and shared search input work cleanly.
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="codes-filter-cn"]')!.click()
    })
    expect(host.querySelectorAll('.code-card')).toHaveLength(15)

    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="codes-filter-global"]')!.click()
    })
    expect(host.querySelectorAll('.code-card')).toHaveLength(16)

    const searchInput = host.querySelector<HTMLInputElement>('input[type="search"]')!
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      valueSetter.call(searchInput, 'PTPLCOZYGIFT')
      searchInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.querySelectorAll('.code-card')).toHaveLength(1)
    expect(host.querySelector('[data-testid="code-value-PTPLCOZYGIFT"]')).not.toBeNull()
  })

  it('omits expired codes completely from rendering and counts without any expired filter toggle', async () => {
    const mixed: RedeemCodeEntry[] = [
      { code: 'PTPLCOZYGIFT', server: 'global', status: 'active', rewards: [{ item: 'curioSeaWhistle', count: 5 }], expiresAtIso: '2027-01-05T23:59:00+08:00' },
      { code: 'OLDGIFT2026', server: 'cn', status: 'expired', rewards: [{ item: 'dough', count: 50 }] },
      { code: 'TIMEDOUT2026', server: 'global', status: 'active', rewards: [{ item: 'dough', count: 50 }], expiresAtIso: '2026-12-11T23:59:00+08:00' },
    ]
    await act(async () => {
      root.render(
        <I18nextProvider i18n={i18n}>
          <RedeemCodesPage language="zh-CN" entries={mixed} now={FIXED_NOW} />
        </I18nextProvider>,
      )
    })

    expect(host.querySelectorAll('.code-card')).toHaveLength(1)
    expect(host.querySelector('[data-testid="code-value-PTPLCOZYGIFT"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="code-value-OLDGIFT2026"]')).toBeNull()
    expect(host.querySelector('[data-testid="code-value-TIMEDOUT2026"]')).toBeNull()
    expect(host.querySelector('[data-testid="codes-filter-expired"]')).toBeNull()
    expect(host.querySelector('[data-testid="codes-filter-all"] [data-facet-count]')?.textContent).toBe('1')
    expect(host.querySelector('[data-testid="codes-filter-cn"] [data-facet-count]')?.textContent).toBe('0')
    expect(host.querySelector('[data-testid="codes-filter-global"] [data-facet-count]')?.textContent).toBe('1')
  })

  it('renders pure English UI, aria-labels, titles, and English portal URL in en-US with zero CJK leaks', async () => {
    await i18n.changeLanguage('en-US')
    await act(async () => {
      root.render(
        <I18nextProvider i18n={i18n}>
          <RedeemCodesPage language="en-US" now={FIXED_NOW} />
        </I18nextProvider>,
      )
    })

    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="codes-cn-guide-toggle"]')!.click()
    })

    const portalLink = host.querySelector<HTMLAnchorElement>('[data-testid="codes-official-portal-link"]')!
    expect(portalLink.href).toBe('https://planet.hoyoverse.com/en/redeem')
    expect(host.querySelector('[data-testid="code-countdown-XBGDGOGO"]')?.textContent).toBe('24d left')
    expect(host.querySelector('[data-testid="code-countdown-MWDX1204"]')?.textContent).toBe('Permanent')

    expect(CJK.test(host.textContent ?? '')).toBe(false)
    for (const el of host.querySelectorAll('[aria-label], [title]')) {
      expect(CJK.test(el.getAttribute('aria-label') ?? '')).toBe(false)
      expect(CJK.test(el.getAttribute('title') ?? '')).toBe(false)
    }
  })

  it('paginates redeem codes at 24 per page on compact mobile viewports while hiding pagination on desktop (60/page)', async () => {
    const origMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(max-width: 767px)',
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
    try {
      await act(async () => {
        root.render(
          <I18nextProvider i18n={i18n}>
            <RedeemCodesPage language="zh-CN" now={FIXED_NOW} />
          </I18nextProvider>,
        )
      })
      expect(host.querySelectorAll('.code-card')).toHaveLength(24)
      expect(host.querySelector('[data-testid="catalog-pagination"]')).not.toBeNull()

      await act(async () => {
        host.querySelector<HTMLButtonElement>('[data-testid="pagination-page-2"]')!.click()
      })
      expect(host.querySelectorAll('.code-card')).toHaveLength(7)

      // Switching server filter resets to page 1 and hides pagination when <= 24.
      await act(async () => {
        host.querySelector<HTMLButtonElement>('[data-testid="codes-filter-cn"]')!.click()
      })
      expect(host.querySelectorAll('.code-card')).toHaveLength(15)
      expect(host.querySelector('[data-testid="catalog-pagination"]')).toBeNull()
    } finally {
      window.matchMedia = origMatchMedia
    }
  })
})
