// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from 'i18next'
import { ARKIVE_PRERENDER_GLOBAL, AuthProvider, useAuth, type AuthProviderProps } from '@gamemap/auth'
import './i18n'
import edgeoneConfigRaw from '../edgeone.json?raw'
import { useCatalogCollection } from './collections'
import { catalogText, languages } from './data'
import {
  copyCodeToClipboard,
  filterRedeemCodes,
  findDuplicateActiveCode,
  formatRedeemCodeSubmissionMessage,
  formatRedeemCountdown,
  formatRedeemReward,
  isRedeemCodeActive,
  isValidFeedbackTicket,
  isValidRfc3339DateTime,
  normalizeRedeemCodeInput,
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
    const base = {
      expiry: 'limited',
      server: 'global',
      status: 'active',
      rewards: [{ item: 'dough', count: 50 }],
    } as const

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

    const permanent: RedeemCodeEntry = { ...base, code: 'PERM01', expiry: 'permanent', confirmation: 'Official notice fixture' }
    expect(formatRedeemCountdown(permanent, 'zh-CN', FIXED_NOW)).toMatchObject({
      label: '长期有效',
      urgency: 'permanent',
    })
    expect(formatRedeemCountdown(permanent, 'en-US', FIXED_NOW)).toMatchObject({
      label: 'Permanent',
      urgency: 'permanent',
    })
  })

  it('distinguishes unannounced dates from confirmed permanence in both locales', () => {
    const unknown = redeemCodes.filter(entry => entry.expiry === 'unknown')
    expect(unknown).toHaveLength(14)
    expect(redeemCodes.filter(entry => entry.expiry === 'limited')).toHaveLength(17)
    for (const entry of unknown) {
      expect(formatRedeemCountdown(entry, 'zh-CN')).toEqual({ label: '未公布', title: '截止时间未公布', urgency: 'unknown' })
      expect(formatRedeemCountdown(entry, 'en-US')).toEqual({ label: 'Unannounced', title: 'No expiry date announced', urgency: 'unknown' })
    }
  })

  it.each(['', '0', '2026-12-31', '2026-12-31T12:00:00', '2027-02-29T00:00:00Z', '2027-02-30T00:00:00Z',
    '2027-04-31T00:00:00Z', '2027-01-01T24:00:00Z', '2027-01-01T13:00:00+08:60'])('rejects invalid deadline %s', expiresAtIso => {
    const bad: RedeemCodeEntry = { server: 'cn', code: 'BAD', rewards: [], status: 'active', expiry: 'limited', expiresAtIso }
    expect(isRedeemCodeActive(bad, FIXED_NOW)).toBe(false)
    expect(filterRedeemCodes([bad], { language: 'en-US', nowMs: FIXED_NOW })).toEqual([])
    expect(formatRedeemCountdown(bad, 'en-US', FIXED_NOW).urgency).toBe('unknown')
  })

  it.each(languages)('preserves validity order and server identity across an exact deadline in %s', language => {
    const timed: RedeemCodeEntry = { code: 'SAME', server: 'global', expiry: 'limited', expiresAtIso: '2028-02-29T08:00:00+08:00', status: 'active', rewards: [] }
    const cn: RedeemCodeEntry = { code: 'SAME', server: 'cn', expiry: 'unknown', status: 'active', rewards: [] }
    const confirmed: RedeemCodeEntry = { ...cn, code: 'OTHER', expiry: 'permanent', confirmation: 'Official notice fixture' }
    const entries = [cn, timed, confirmed]
    expect(findDuplicateActiveCode([cn], 'same', FIXED_NOW, 'global')).toBeUndefined()
    expect(findDuplicateActiveCode([cn], 'same', FIXED_NOW, 'cn')).toBe(cn)
    const end = Date.parse('2028-02-29T00:00:00Z')
    expect(filterRedeemCodes(entries, { language, nowMs: end - 1 })).toEqual([timed, cn, confirmed])
    expect(filterRedeemCodes(entries, { language, query: 'SAME', nowMs: end - 1 })).toEqual([timed, cn])
    expect(filterRedeemCodes(entries, { language, server: 'global', nowMs: end - 1 })).toEqual([timed])
    for (const nowMs of [end, end + 1]) {
      expect(filterRedeemCodes(entries, { language, nowMs })).toEqual([cn, confirmed])
      expect(filterRedeemCodes(entries, { language, query: 'SAME', nowMs })).toEqual([cn])
      expect(formatRedeemCountdown(timed, language, nowMs).urgency).toBe('expired')
    }
    expect(isRedeemCodeActive({ ...confirmed, confirmation: ' ' }, end)).toBe(false)
  })

  it('automatically excludes expired or inactive codes by status and live timestamp', () => {
    const sample: RedeemCodeEntry[] = [
      { code: 'STILLLIVE', server: 'cn', status: 'active', expiry: 'limited', rewards: [{ item: 'curioSeaWhistle', count: 5 }], expiresAtIso: '2027-01-05T23:59:00+08:00' },
      { code: 'PASTDEADLINE', server: 'global', status: 'active', expiry: 'limited', rewards: [{ item: 'dough', count: 50 }], expiresAtIso: '2026-12-12T09:59:00+08:00' },
      { code: 'MARKEDEXPIRED', server: 'cn', status: 'expired', expiry: 'unknown', rewards: [{ item: 'dough', count: 50 }] },
      { code: 'PERMCODE', server: 'cn', status: 'active', expiry: 'unknown', rewards: [{ item: 'avatarTapTap' }] },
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
      'XBGD1204',
      'PTPL1204',
      'XBGDGOGO',
      'PTPLCOZYGIFT',
    ])
    expect(filterRedeemCodes(redeemCodes, { query: 'Curio Sea Whistle', language, nowMs: FIXED_NOW }).map(e => e.code)).toEqual([
      'XBGD1204',
      'PTPL1204',
      'XBGDGOGO',
      'PTPLCOZYGIFT',
    ])
    expect(filterRedeemCodes(redeemCodes, { query: 'B站', language, nowMs: FIXED_NOW }).map(e => e.code)).toContain('XBGDbzYY')
    expect(filterRedeemCodes(redeemCodes, { query: '国服', language, nowMs: FIXED_NOW }).every(e => e.server === 'cn')).toBe(true)
    expect(filterRedeemCodes(redeemCodes, { query: 'Global', language, nowMs: FIXED_NOW }).every(e => e.server === 'global')).toBe(true)
  })

  it('sorts active codes by shortest remaining validity first and places undated codes last across all filters and searches', () => {
    const allSorted = filterRedeemCodes(redeemCodes, { language: 'zh-CN', nowMs: FIXED_NOW })
    // 8BPTGJZNWM8Z expires soonest (2026-12-17), ahead of featured 2027-01-03 and 2027-01-05 codes.
    expect(allSorted.slice(0, 6).map(e => e.code)).toEqual([
      '8BPTGJZNWM8Z',
      'XBGD1204',
      'PTPL1204',
      'XBGDGOGO',
      'PTPLCOZYGIFT',
      'EB6BZW2FK4YV',
    ])
    const firstUndatedIdx = allSorted.findIndex(e => !e.expiresAtIso)
    expect(firstUndatedIdx).toBeGreaterThan(0)
    expect(allSorted.slice(0, firstUndatedIdx).every(e => Boolean(e.expiresAtIso))).toBe(true)
    expect(allSorted.slice(firstUndatedIdx).every(e => !e.expiresAtIso)).toBe(true)

    // CN filter: timed codes (Jan 3 -> Jan 5) precede all undated CN codes in stable order.
    const cnSorted = filterRedeemCodes(redeemCodes, { server: 'cn', language: 'zh-CN', nowMs: FIXED_NOW })
    expect(cnSorted.slice(0, 3).map(e => e.code)).toEqual(['XBGD1204', 'XBGDGOGO', 'MWDX1204'])

    // Global filter: 8BPTGJZNWM8Z (soonest) first, PTPL1204LIFE3 (undated) last.
    const globalSorted = filterRedeemCodes(redeemCodes, { server: 'global', language: 'zh-CN', nowMs: FIXED_NOW })
    expect(globalSorted[0].code).toBe('8BPTGJZNWM8Z')
    expect(globalSorted[1].code).toBe('PTPL1204')
    expect(globalSorted[2].code).toBe('PTPLCOZYGIFT')
    expect(globalSorted[globalSorted.length - 1].code).toBe('PTPL1204LIFE3')

    // Search results also obey shortest validity first with undated codes after timed codes.
    const doughSorted = filterRedeemCodes(redeemCodes, { query: '碎钱', language: 'zh-CN', nowMs: FIXED_NOW })
    expect(doughSorted[0].code).toBe('8BPTGJZNWM8Z')
    const firstPermDough = doughSorted.findIndex(e => !e.expiresAtIso)
    expect(firstPermDough).toBeGreaterThan(0)
    expect(doughSorted.slice(firstPermDough).every(e => !e.expiresAtIso)).toBe(true)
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

  it('normalizes player-entered codes, detects active duplicates case-insensitively, and formats structured feedback payloads', () => {
    expect(normalizeRedeemCodeInput('  xbgd gogo \t\n ')).toBe('XBGDGOGO')
    expect(findDuplicateActiveCode(redeemCodes, ' xbgd gogo ', FIXED_NOW)?.code).toBe('XBGDGOGO')
    expect(findDuplicateActiveCode(redeemCodes, 'xbgdmysgz', FIXED_NOW)?.code).toBe('XBGDmysGZ')
    expect(findDuplicateActiveCode(redeemCodes, 'BRANDNEW2026', FIXED_NOW)).toBeUndefined()

    const expiredOnly: RedeemCodeEntry[] = [
      { code: 'EXPIRED01', server: 'cn', status: 'expired', expiry: 'unknown', rewards: [{ item: 'dough', count: 50 }] },
    ]
    expect(findDuplicateActiveCode(expiredOnly, 'expired01', FIXED_NOW)).toBeUndefined()

    const fullMsg = formatRedeemCodeSubmissionMessage({
      server: 'global',
      code: ' new star 2026 ',
      rewards: 'Curio Sea Whistle ×5',
      notes: 'Official livestream',
      pageUrl: 'https://petit-planet.arkive.games/codes',
      labels: {
        site: 'Petit Planet',
        tag: 'Redeem Code Submission',
        serverLabel: 'Server',
        serverName: 'Global',
        codeLabel: 'Redeem Code',
        rewardsLabel: 'Rewards',
        notesLabel: 'Validity / Source Notes',
      },
    })
    expect(fullMsg).toContain('[petit-planet] Petit Planet · codes/submission (Redeem Code Submission)')
    expect(fullMsg).toContain('https://petit-planet.arkive.games/codes')
    expect(fullMsg).toContain('Server: Global (global)')
    expect(fullMsg).toContain('Redeem Code: NEWSTAR2026')
    expect(fullMsg).toContain('Rewards: Curio Sea Whistle ×5')
    expect(fullMsg).toContain('Validity / Source Notes: Official livestream')

    const minimalMsg = formatRedeemCodeSubmissionMessage({
      server: 'cn',
      code: 'MINIMAL01',
      pageUrl: 'https://petit-planet.arkive.games/codes',
      labels: {
        site: 'Petit Planet',
        tag: 'Redeem Code Submission',
        serverLabel: 'Server',
        serverName: 'CN',
        codeLabel: 'Redeem Code',
        rewardsLabel: 'Rewards',
        notesLabel: 'Validity / Source Notes',
      },
    })
    expect(minimalMsg).not.toContain('Rewards:')
    expect(minimalMsg).not.toContain('Validity / Source Notes:')
  })
})

describe('RedeemCodesPage single-row cards, top dual buttons, and bilingual output', () => {
  let host: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeEach(async () => {
    localStorage.clear()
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

    // Rendered card order puts the shortest remaining validity first and undated codes last.
    const renderedCodes = [...host.querySelectorAll<HTMLElement>('.code-card')].map(el => el.dataset.code)
    expect(renderedCodes.slice(0, 5)).toEqual([
      '8BPTGJZNWM8Z',
      'XBGD1204',
      'PTPL1204',
      'XBGDGOGO',
      'PTPLCOZYGIFT',
    ])
    expect(renderedCodes[renderedCodes.length - 1]).toBe('XBGDKLxhs')

    // No card starts with a pre-highlighted collected/featured stripe by default.
    expect(host.querySelectorAll('.code-card[data-owned="true"]')).toHaveLength(0)
    expect(host.querySelectorAll('.code-card[data-featured]')).toHaveLength(0)

    // Header row keeps server badge, code, copy capsule, and top-right collected stamp; paired Reward + Validity rows sit in code-card-body.
    const card = host.querySelector<HTMLElement>('article[data-code="XBGDGOGO"]')!
    const row = host.querySelector('[data-testid="code-row-XBGDGOGO"]')!
    expect(row.querySelector('[data-testid="code-server-XBGDGOGO"]')?.textContent).toBe('国服')
    expect(row.querySelector('[data-testid="code-value-XBGDGOGO"]')?.textContent).toBe('XBGDGOGO')
    expect(row.querySelector('[data-testid="code-countdown-XBGDGOGO"]')).toBeNull()
    const ownedBtn = row.querySelector<HTMLButtonElement>('[data-testid="code-owned-XBGDGOGO"]')!
    expect(ownedBtn.getAttribute('aria-pressed')).toBe('false')
    expect(ownedBtn.getAttribute('aria-label')).toBe('标记兑换码 XBGDGOGO 为已收集')
    expect(card.dataset.owned).toBeUndefined()

    // Toggling the top-right collected stamp highlights only that card and persists across remount.
    await act(async () => {
      ownedBtn.click()
    })
    expect(ownedBtn.getAttribute('aria-pressed')).toBe('true')
    expect(ownedBtn.getAttribute('aria-label')).toBe('取消兑换码 XBGDGOGO 的已收集标记')
    expect(card.dataset.owned).toBe('true')
    expect(host.querySelectorAll('.code-card[data-owned="true"]')).toHaveLength(1)

    // Remounting preserves persisted collected state while keeping validity order unchanged.
    await act(async () => {
      root.unmount()
      root = createRoot(host)
      root.render(
        <I18nextProvider i18n={i18n}>
          <RedeemCodesPage language="zh-CN" now={FIXED_NOW} />
        </I18nextProvider>,
      )
    })
    const remountedCard = host.querySelector<HTMLElement>('article[data-code="XBGDGOGO"]')!
    const remountedRow = host.querySelector('[data-testid="code-row-XBGDGOGO"]')!
    const remountedOwnedBtn = remountedRow.querySelector<HTMLButtonElement>('[data-testid="code-owned-XBGDGOGO"]')!
    expect(remountedCard.dataset.owned).toBe('true')
    expect(remountedOwnedBtn.getAttribute('aria-pressed')).toBe('true')
    expect([...host.querySelectorAll<HTMLElement>('.code-card')][0].dataset.code).toBe('8BPTGJZNWM8Z')

    // Unmarking returns the card cleanly to the default uncollected look.
    await act(async () => {
      remountedOwnedBtn.click()
    })
    expect(remountedCard.dataset.owned).toBeUndefined()
    expect(remountedOwnedBtn.getAttribute('aria-pressed')).toBe('false')

    const body = remountedRow.nextElementSibling!
    expect(body.tagName).toBe('DL')
    expect(body.classList.contains('code-card-body')).toBe(true)
    expect(body.querySelector('.code-reward-tag')?.textContent).toBe('奖励')
    expect(body.querySelector('.code-validity-tag')?.textContent).toBe('有效期')
    const countdown = remountedCard.querySelector('[data-testid="code-countdown-XBGDGOGO"]')!
    expect(body.querySelector('.code-card-validity')?.contains(countdown)).toBe(true)
    expect(countdown.textContent).toBe('剩 24 天')
    expect(countdown.getAttribute('title')).toBe('截止 2027-01-05 23:59 (UTC+8)')
    expect(host.querySelector('[data-testid="code-countdown-MWDX1204"]')?.textContent).toBe('未公布')

    // Copy capsule shows label, writes code, and transitions cleanly to copied feedback.
    const copyBtn = remountedRow.querySelector<HTMLButtonElement>('[data-testid="code-copy-XBGDGOGO"]')!
    expect(copyBtn.textContent).toContain('复制')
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

  it('copies only the selected server and removes the expiring row at the deadline', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(FIXED_NOW)
    try {
      const entries: RedeemCodeEntry[] = [
        { code: 'SAME', server: 'cn', status: 'active', expiry: 'unknown', rewards: [] },
        { code: 'SAME', server: 'global', status: 'active', expiry: 'limited', expiresAtIso: new Date(FIXED_NOW + 500).toISOString(), rewards: [] },
      ]
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true })
      await act(async () => root.render(<RedeemCodesPage entries={entries} language="en-US" />))
      const buttons = host.querySelectorAll<HTMLButtonElement>('.code-copy-btn[data-testid^="code-copy-"]')
      await act(async () => buttons[1].click())
      expect(buttons[0].dataset.copied).toBeUndefined()
      expect(buttons[1].dataset.copied).toBe('true')
      await act(async () => { vi.advanceTimersByTime(499) })
      expect(host.querySelectorAll('.code-card')).toHaveLength(2)
      await act(async () => { vi.advanceTimersByTime(1) })
      expect(host.querySelectorAll('.code-card')).toHaveLength(1)
      expect(host.querySelector('.code-card')?.getAttribute('data-server')).toBe('cn')
    } finally {
      vi.useRealTimers()
    }
  })

  it('omits expired codes completely from rendering and counts without any expired filter toggle', async () => {
    const mixed: RedeemCodeEntry[] = [
      { code: 'PTPLCOZYGIFT', server: 'global', status: 'active', expiry: 'limited', rewards: [{ item: 'curioSeaWhistle', count: 5 }], expiresAtIso: '2027-01-05T23:59:00+08:00' },
      { code: 'OLDGIFT2026', server: 'cn', status: 'expired', expiry: 'unknown', rewards: [{ item: 'dough', count: 50 }] },
      { code: 'TIMEDOUT2026', server: 'global', status: 'active', expiry: 'limited', rewards: [{ item: 'dough', count: 50 }], expiresAtIso: '2026-12-11T23:59:00+08:00' },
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
    expect(host.querySelector('.code-reward-tag')?.textContent).toBe('Rewards')
    expect(host.querySelector('.code-validity-tag')?.textContent).toBe('Validity')
    expect(host.querySelector('[data-testid="code-owned-XBGDGOGO"]')?.getAttribute('aria-label')).toBe('Mark redeem code XBGDGOGO as collected')
    expect(host.querySelector('[data-testid="code-countdown-XBGDGOGO"]')?.textContent).toBe('24d left')
    expect(host.querySelector('[data-testid="code-countdown-MWDX1204"]')?.textContent).toBe('Unannounced')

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
      expect(host.querySelector('[data-testid="code-submit-card"]')).not.toBeNull()
      expect(host.querySelector('[data-testid="catalog-pagination"]')).not.toBeNull()

      // Mobile Page 1 of "All" (31 active codes) opens the submit modal directly.
      await act(async () => {
        host.querySelector<HTMLButtonElement>('[data-testid="code-submit-card"]')!.click()
      })
      expect(document.querySelector('[data-testid="code-submit-dialog"]')).not.toBeNull()
      await act(async () => {
        document.querySelector<HTMLButtonElement>('[data-testid="code-submit-close"]')!.click()
      })
      expect(document.querySelector('[data-testid="code-submit-dialog"]')).toBeNull()

      await act(async () => {
        host.querySelector<HTMLButtonElement>('[data-testid="pagination-page-2"]')!.click()
      })
      expect(host.querySelectorAll('.code-card')).toHaveLength(7)
      expect(host.querySelector('[data-testid="code-submit-card"]')).not.toBeNull()

      // Switching server filter resets to page 1 and keeps the submit card across CN, Global, All, and empty search.
      await act(async () => {
        host.querySelector<HTMLButtonElement>('[data-testid="codes-filter-cn"]')!.click()
      })
      expect(host.querySelectorAll('.code-card')).toHaveLength(15)
      expect(host.querySelector('[data-testid="code-submit-card"]')).not.toBeNull()
      expect(host.querySelector('[data-testid="catalog-pagination"]')).toBeNull()

      await act(async () => {
        host.querySelector<HTMLButtonElement>('[data-testid="codes-filter-global"]')!.click()
      })
      expect(host.querySelectorAll('.code-card')).toHaveLength(16)
      expect(host.querySelector('[data-testid="code-submit-card"]')).not.toBeNull()

      await act(async () => {
        host.querySelector<HTMLButtonElement>('[data-testid="codes-filter-all"]')!.click()
      })
      expect(host.querySelectorAll('.code-card')).toHaveLength(24)
      expect(host.querySelector('[data-testid="code-submit-card"]')).not.toBeNull()
    } finally {
      window.matchMedia = origMatchMedia
    }
  })

  it('places the matching submit card at the end of the grid across filters and handles duplicate guard, auth gating, submit, retry, and bilingual modal UI', async () => {
    const requests: Array<{ method?: string; url?: string; data?: unknown }> = []
    let authenticated = false
    const feedbackQueue: Array<{ status: number; body: unknown }> = []

    const adapter: NonNullable<AuthProviderProps['adapter']> = async config => {
      const url = `${config.baseURL ?? ''}${config.url ?? ''}`
      requests.push({ method: config.method, url, data: config.data })
      if (url.endsWith('/users/me')) {
        if (!authenticated) {
          return {
            status: 401,
            statusText: 'Unauthorized',
            headers: {},
            config,
            data: { code: 'UnauthorizedError', detail: 'sign in required' },
          }
        }
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            errorCode: 'Success',
            errorMessage: '',
            showType: 0,
            data: {
              id: 'user-1',
              uid: 1001,
              name: 'Explorer',
              email: 'explorer@example.test',
              emailVerified: true,
              isSuperuser: false,
              roles: [],
              avatarUrl: null,
              createdAt: '2026-12-01T00:00:00Z',
            },
          },
        }
      }
      if (url.endsWith('/feedback') && config.method?.toLowerCase() === 'post') {
        const next = feedbackQueue.shift() ?? {
          status: 200,
          body: {
            errorCode: 'Success',
            errorMessage: '',
            showType: 0,
            data: { id: 'ticket-001', message: 'ok', status: 'open', createdAt: '2026-12-12T10:00:00Z' },
          },
        }
        return {
          status: next.status,
          statusText: next.status === 200 ? 'OK' : 'Error',
          headers: {},
          config,
          data: next.body,
        }
      }
      return { status: 404, statusText: 'Not Found', headers: {}, config, data: {} }
    }

    const renderWithAuth = async (lang: 'zh-CN' | 'en-US') => {
      await act(async () => {
        await i18n.changeLanguage(lang)
        root.render(
          <I18nextProvider i18n={i18n}>
            <AuthProvider baseUrl="https://api.example.test/api/v1/core" adapter={adapter} enabled>
              <RedeemCodesPage language={lang} now={FIXED_NOW} />
            </AuthProvider>
          </I18nextProvider>,
        )
      })
    }

    const setInputValue = async (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!
      await act(async () => {
        setter.call(el, value)
        el.dispatchEvent(new Event('input', { bubbles: true }))
        el.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }

    // 1. Desktop grid renders 31 active code cards + 1 submit card = 32 grid items, with submit card last.
    await renderWithAuth('zh-CN')
    const gridItems = [...host.querySelectorAll('[data-testid="codes-grid"] > li')]
    expect(gridItems).toHaveLength(32)
    expect(gridItems[31].querySelector('[data-testid="code-submit-card"]')).not.toBeNull()

    // Filtering Global keeps the submit card and pre-selects Global inside the modal.
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="codes-filter-global"]')!.click()
    })
    expect(host.querySelectorAll('[data-testid="codes-grid"] > li')).toHaveLength(17)
    expect(host.querySelector('[data-testid="code-submit-card"]')).not.toBeNull()

    // Open modal while anonymous: pre-selected Global, login CTA shown, duplicate guard active immediately.
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="code-submit-card"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-dialog"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="code-submit-server-global"]')?.getAttribute('aria-checked')).toBe('true')
    expect(document.querySelector('[data-testid="code-submit-signin"]')).not.toBeNull()

    const codeInput = document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')!
    const submitBtn = document.querySelector<HTMLButtonElement>('[data-testid="code-submit-btn"]')!
    expect(codeInput.className).toContain('text-base')
    expect(submitBtn.disabled).toBe(true)

    // The existing code belongs to CN, not Global. Switching servers rechecks it.
    await setInputValue(codeInput, '  xbgd gogo ')
    expect(codeInput.value).toBe('XBGDGOGO')
    expect(document.querySelector('[data-testid="code-submit-duplicate"]')).toBeNull()
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-server-cn"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-duplicate"]')?.textContent).toContain('该兑换码已收录，无需重复提交')
    expect(submitBtn.disabled).toBe(true)

    // Close modal cleanly via close button.
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-close"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-dialog"]')).toBeNull()

    // 2. Authenticated submission flow: error retry preserves values, then succeeds and clears fields.
    authenticated = true
    await act(async () => {
      root.unmount()
      root = createRoot(host)
    })
    await renderWithAuth('zh-CN')
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="code-submit-card"]')!.click()
    })

    const authedCodeInput = document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')!
    const rewardsInput = document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-rewards"]')!
    const notesInput = document.querySelector<HTMLTextAreaElement>('[data-testid="code-submit-input-notes"]')!
    const authedSubmitBtn = document.querySelector<HTMLButtonElement>('[data-testid="code-submit-btn"]')!

    await setInputValue(authedCodeInput, ' new gift 2026 ')
    expect(authedCodeInput.value).toBe('NEWGIFT2026')
    await setInputValue(rewardsInput, '奇物海哨 ×5')
    await setInputValue(notesInput, '官方直播预告')
    expect(authedSubmitBtn.disabled).toBe(false)

    // First attempt returns 500 -> shows error alert and keeps entered values for retry.
    feedbackQueue.push({ status: 500, body: { code: 'InternalError', detail: 'temporary error' } })
    await act(async () => {
      authedSubmitBtn.click()
    })
    const errStatus = document.querySelector('[data-testid="code-submit-status"]')!
    expect(errStatus.getAttribute('role')).toBe('alert')
    expect(errStatus.textContent).toContain('重试')
    expect(authedCodeInput.value).toBe('NEWGIFT2026')
    expect(rewardsInput.value).toBe('奇物海哨 ×5')
    expect(notesInput.value).toBe('官方直播预告')

    // Second attempt succeeds -> verifies exact payload sent to /feedback, shows thank-you banner, clears inputs.
    feedbackQueue.push({
      status: 200,
      body: {
        errorCode: 'Success',
        errorMessage: '',
        showType: 0,
        data: { id: 'ticket-999', message: 'ok', status: 'open', createdAt: '2026-12-12T10:00:00Z' },
      },
    })
    await act(async () => {
      authedSubmitBtn.click()
    })
    const okStatus = document.querySelector('[data-testid="code-submit-status"]')!
    expect(okStatus.getAttribute('role')).toBe('status')
    expect(okStatus.textContent).toContain('感谢分享！已提交，核实有效后将尽快收录')
    expect(authedCodeInput.value).toBe('')
    expect(rewardsInput.value).toBe('')
    expect(notesInput.value).toBe('')

    const lastPost = [...requests].reverse().find(r => r.url?.endsWith('/feedback'))!
    const parsedBody = typeof lastPost.data === 'string' ? JSON.parse(lastPost.data) as { message: string } : lastPost.data as { message: string }
    expect(parsedBody.message).toContain('[petit-planet]')
    expect(parsedBody.message).toContain('codes/submission')
    expect(parsedBody.message).toContain('(cn)')
    expect(parsedBody.message).toContain('NEWGIFT2026')
    expect(parsedBody.message).toContain('奇物海哨 ×5')
    expect(parsedBody.message).toContain('官方直播预告')

    // 3. Pure English check with modal open and duplicate warning visible.
    await renderWithAuth('en-US')
    const enCodeInput = document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')!
    await setInputValue(enCodeInput, 'ptplcozygift')
    expect(document.querySelector('[data-testid="code-submit-duplicate"]')).toBeNull()
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-server-global"]')!.click()
    })
    const dialogEl = document.querySelector('[data-testid="code-submit-dialog"]')!
    expect(dialogEl.textContent).toContain('already listed')
    expect(CJK.test(dialogEl.textContent ?? '')).toBe(false)
    for (const el of dialogEl.querySelectorAll('[aria-label], [placeholder]')) {
      expect(CJK.test(el.getAttribute('aria-label') ?? '')).toBe(false)
      expect(CJK.test(el.getAttribute('placeholder') ?? '')).toBe(false)
    }
  })

  it('validates FeedbackTicket receipts strictly (RFC 3339 date-time) and preserves server + full draft on malformed 2xx and 429 across reopen', async () => {
    expect(isValidRfc3339DateTime('0')).toBe(false)
    expect(isValidRfc3339DateTime('2026-12-13')).toBe(false)
    expect(isValidRfc3339DateTime('2026-12-13T04:15:00')).toBe(false)
    expect(isValidRfc3339DateTime('2026-02-30T04:15:00Z')).toBe(false)
    expect(isValidRfc3339DateTime('2025-02-29T04:15:00Z')).toBe(false)
    expect(isValidRfc3339DateTime('2026-04-31T04:15:00+08:00')).toBe(false)
    expect(isValidRfc3339DateTime('2026-13-01T04:15:00Z')).toBe(false)
    expect(isValidRfc3339DateTime('2026-12-13T24:00:00Z')).toBe(false)
    expect(isValidRfc3339DateTime('2026-12-13T04:15:00+25:00')).toBe(false)
    expect(isValidRfc3339DateTime('2026-12-13T04:15:00+08:60')).toBe(false)
    expect(isValidRfc3339DateTime('2026-12-13T04:15:00Z')).toBe(true)
    expect(isValidRfc3339DateTime('2026-12-13T04:15:00.527349+08:00')).toBe(true)
    expect(isValidRfc3339DateTime('2024-02-29T23:59:59.5-05:30')).toBe(true)

    expect(isValidFeedbackTicket(null)).toBe(false)
    expect(isValidFeedbackTicket({})).toBe(false)
    expect(isValidFeedbackTicket({ id: {} })).toBe(false)
    expect(isValidFeedbackTicket({ id: '', createdAt: '2026-12-12T10:00:00Z', message: 'ok', status: 'open' })).toBe(false)
    expect(isValidFeedbackTicket({ id: 't1', createdAt: '0', message: 'ok', status: 'open' })).toBe(false)
    expect(isValidFeedbackTicket({ id: 't1', createdAt: '2026-02-30T10:00:00Z', message: 'ok', status: 'open' })).toBe(false)
    expect(isValidFeedbackTicket({ id: 't1', createdAt: '2026-12-12T10:00:00', message: 'ok', status: 'open' })).toBe(false)
    expect(isValidFeedbackTicket({ id: 't1', createdAt: 'not-a-date', message: 'ok', status: 'open' })).toBe(false)
    expect(isValidFeedbackTicket({ id: 't1', createdAt: '2026-12-12T10:00:00Z', message: 'ok', status: 'invalid' })).toBe(false)
    expect(isValidFeedbackTicket({ id: 't1', createdAt: '2026-12-13T04:15:00.527349+08:00', message: 'ok', status: 'open' })).toBe(true)
    expect(isValidFeedbackTicket({ id: 't2', createdAt: '2026-12-12T10:00:00Z', message: 'ok', status: 'resolved' })).toBe(true)

    const postedBodies: string[] = []
    const feedbackQueue: Array<{ status: number; body: unknown }> = [
      { status: 200, body: { errorCode: 'Success', errorMessage: '', showType: 0, data: { id: {} } } },
      { status: 200, body: { errorCode: 'Success', errorMessage: '', showType: 0, data: { id: 'missing-fields' } } },
      {
        status: 200,
        body: {
          errorCode: 'Success',
          errorMessage: '',
          showType: 0,
          data: { id: '550e8400-e29b-41d4-a716-446655440000', createdAt: '0', message: 'ok', status: 'open' },
        },
      },
      {
        status: 200,
        body: {
          errorCode: 'Success',
          errorMessage: '',
          showType: 0,
          data: { id: '550e8400-e29b-41d4-a716-446655440000', createdAt: '2026-12-13T04:15:00', message: 'ok', status: 'open' },
        },
      },
      { status: 429, body: { code: 'RateLimitExceededError', detail: 'too many' } },
      {
        status: 200,
        body: {
          errorCode: 'Success',
          errorMessage: '',
          showType: 0,
          data: { id: 'ticket-valid', createdAt: '2026-12-13T04:15:00.527349+08:00', message: 'ok', status: 'open' },
        },
      },
    ]

    const adapter: NonNullable<AuthProviderProps['adapter']> = async config => {
      const url = `${config.baseURL ?? ''}${config.url ?? ''}`
      if (url.endsWith('/users/me')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            errorCode: 'Success',
            errorMessage: '',
            showType: 0,
            data: {
              id: 'user-1',
              uid: 1001,
              name: 'Explorer',
              email: 'explorer@example.test',
              emailVerified: true,
              isSuperuser: false,
              roles: [],
              avatarUrl: null,
              createdAt: '2026-12-01T00:00:00Z',
            },
          },
        }
      }
      if (url.endsWith('/feedback') && config.method?.toLowerCase() === 'post') {
        const parsed = typeof config.data === 'string' ? JSON.parse(config.data) as { message: string } : config.data as { message: string }
        postedBodies.push(parsed.message)
        const next = feedbackQueue.shift()!
        return { status: next.status, statusText: next.status === 200 ? 'OK' : 'Error', headers: {}, config, data: next.body }
      }
      return { status: 404, statusText: 'Not Found', headers: {}, config, data: {} }
    }

    const setInputValue = async (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!
      await act(async () => {
        setter.call(el, value)
        el.dispatchEvent(new Event('input', { bubbles: true }))
        el.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }

    await act(async () => {
      root.render(
        <I18nextProvider i18n={i18n}>
          <AuthProvider baseUrl="https://api.example.test/api/v1/core" adapter={adapter} enabled>
            <RedeemCodesPage language="en-US" now={FIXED_NOW} />
          </AuthProvider>
        </I18nextProvider>,
      )
    })

    // Under default "All" filter (defaultServer === 'cn'), open dialog and manually select Global.
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="code-submit-card"]')!.click()
    })
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-server-global"]')!.click()
    })
    await setInputValue(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')!, 'SERVERTEST')
    await setInputValue(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-rewards"]')!, 'Dough x100')
    await setInputValue(document.querySelector<HTMLTextAreaElement>('[data-testid="code-submit-input-notes"]')!, 'Livestream')

    // 1. Malformed 200 data: { id: {} } must error and keep server + all 3 fields.
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-btn"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-status"]')?.getAttribute('data-kind')).toBe('error')
    expect(document.querySelector('[data-testid="code-submit-server-global"]')?.getAttribute('aria-checked')).toBe('true')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')?.value).toBe('SERVERTEST')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-rewards"]')?.value).toBe('Dough x100')
    expect(document.querySelector<HTMLTextAreaElement>('[data-testid="code-submit-input-notes"]')?.value).toBe('Livestream')

    // 2. Malformed 200 missing required ticket fields must also error and preserve draft.
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-btn"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-status"]')?.getAttribute('data-kind')).toBe('error')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')?.value).toBe('SERVERTEST')

    // 2b. Malformed 200 createdAt="0" must error and preserve server + full draft.
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-btn"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-status"]')?.getAttribute('data-kind')).toBe('error')
    expect(document.querySelector('[data-testid="code-submit-server-global"]')?.getAttribute('aria-checked')).toBe('true')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')?.value).toBe('SERVERTEST')

    // 2c. Malformed 200 createdAt without timezone must error and preserve draft.
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-btn"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-status"]')?.getAttribute('data-kind')).toBe('error')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')?.value).toBe('SERVERTEST')

    // 3. 429 rate-limit, close modal, reopen modal -> Global server + all 3 fields must still be intact.
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-btn"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-status"]')?.getAttribute('data-kind')).toBe('error')

    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-close"]')!.click()
    })
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="code-submit-card"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-server-global"]')?.getAttribute('aria-checked')).toBe('true')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')?.value).toBe('SERVERTEST')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-rewards"]')?.value).toBe('Dough x100')
    expect(document.querySelector<HTMLTextAreaElement>('[data-testid="code-submit-input-notes"]')?.value).toBe('Livestream')

    // 4. Retry succeeds with valid FeedbackTicket -> payload carries (global), fields clear, and reopen resets server to default ('cn').
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-btn"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-status"]')?.getAttribute('data-kind')).toBe('success')
    expect(postedBodies[postedBodies.length - 1]).toContain('(global)')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')?.value).toBe('')
    expect(document.querySelector('[data-testid="code-submit-server-cn"]')?.getAttribute('aria-checked')).toBe('true')
  })

  it('isolates submit drafts, notices, and late receipts on logout and account switch while preserving intentional anonymous sign-in handoff', async () => {
    let activeUser: { id: string; uid: number; name: string } | null = { id: 'user-a', uid: 1001, name: 'Alice' }
    let resolvePendingFeedback: ((res: { status: number; data: unknown }) => void) | null = null
    let authControls: ReturnType<typeof useAuth> | null = null

    function AuthHarness() {
      const auth = useAuth()
      authControls = auth
      return <RedeemCodesPage language="en-US" now={FIXED_NOW} />
    }

    const adapter: NonNullable<AuthProviderProps['adapter']> = async config => {
      const url = `${config.baseURL ?? ''}${config.url ?? ''}`
      if (url.endsWith('/users/me')) {
        if (!activeUser) {
          return { status: 401, statusText: 'Unauthorized', headers: {}, config, data: { code: 'UnauthorizedError' } }
        }
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            errorCode: 'Success',
            errorMessage: '',
            showType: 0,
            data: {
              ...activeUser,
              email: `${activeUser.id}@example.test`,
              emailVerified: true,
              isSuperuser: false,
              roles: [],
              avatarUrl: null,
              createdAt: '2026-12-01T00:00:00Z',
            },
          },
        }
      }
      if (url.endsWith('/auth/cookie/logout')) {
        activeUser = null
        return { status: 204, statusText: 'No Content', headers: {}, config, data: '' }
      }
      if (url.endsWith('/feedback') && config.method?.toLowerCase() === 'post') {
        const res = await new Promise<{ status: number; data: unknown }>(resolve => {
          resolvePendingFeedback = resolve
        })
        return { status: res.status, statusText: res.status === 200 ? 'OK' : 'Error', headers: {}, config, data: res.data }
      }
      return { status: 404, statusText: 'Not Found', headers: {}, config, data: {} }
    }

    const setInputValue = async (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!
      await act(async () => {
        setter.call(el, value)
        el.dispatchEvent(new Event('input', { bubbles: true }))
        el.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }

    await act(async () => {
      root.render(
        <I18nextProvider i18n={i18n}>
          <AuthProvider baseUrl="https://api.example.test/api/v1/core" adapter={adapter} enabled>
            <AuthHarness />
          </AuthProvider>
        </I18nextProvider>,
      )
    })

    // 1. User A enters private draft, closes modal, logs out -> anonymous sees empty fields and default server.
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="code-submit-card"]')!.click()
    })
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-server-global"]')!.click()
    })
    await setInputValue(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')!, 'PRIVATE2026')
    await setInputValue(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-rewards"]')!, 'my reward')
    await setInputValue(document.querySelector<HTMLTextAreaElement>('[data-testid="code-submit-input-notes"]')!, 'my private note')
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-close"]')!.click()
    })

    await act(async () => {
      await authControls!.logout()
    })
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="code-submit-card"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-signin"]')).not.toBeNull()
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')?.value).toBe('')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-rewards"]')?.value).toBe('')
    expect(document.querySelector<HTMLTextAreaElement>('[data-testid="code-submit-input-notes"]')?.value).toBe('')
    expect(document.querySelector('[data-testid="code-submit-server-cn"]')?.getAttribute('aria-checked')).toBe('true')

    // 2. Intentional anonymous -> login handoff preserves Global + draft fields and reopens dialog.
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-server-global"]')!.click()
    })
    await setInputValue(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')!, 'HANDOFF2026')
    await setInputValue(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-rewards"]')!, 'Star Whistle')
    await setInputValue(document.querySelector<HTMLTextAreaElement>('[data-testid="code-submit-input-notes"]')!, 'From stream')
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-signin"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-dialog"]')).toBeNull()

    activeUser = { id: 'user-a', uid: 1001, name: 'Alice' }
    await act(async () => {
      await authControls!.refresh()
    })
    expect(document.querySelector('[data-testid="code-submit-dialog"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="code-submit-server-global"]')?.getAttribute('aria-checked')).toBe('true')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')?.value).toBe('HANDOFF2026')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-rewards"]')?.value).toBe('Star Whistle')
    expect(document.querySelector<HTMLTextAreaElement>('[data-testid="code-submit-input-notes"]')?.value).toBe('From stream')

    // 3. User A starts submission; before receipt returns, account switches to User B -> draft clears and late receipt is ignored.
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-btn"]')!.click()
    })
    expect(resolvePendingFeedback).not.toBeNull()

    activeUser = { id: 'user-b', uid: 1002, name: 'Bob' }
    await act(async () => {
      await authControls!.refresh()
    })
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')?.value).toBe('')
    expect(document.querySelector('[data-testid="code-submit-status"]')).toBeNull()

    await setInputValue(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')!, 'BOBDRAFT2026')
    await act(async () => {
      resolvePendingFeedback!({
        status: 200,
        data: {
          errorCode: 'Success',
          errorMessage: '',
          showType: 0,
          data: { id: 'late-ticket-a', createdAt: '2026-12-13T03:00:00Z', message: 'ok', status: 'open' },
        },
      })
      await Promise.resolve()
    })
    expect(document.querySelector('[data-testid="code-submit-status"]')).toBeNull()
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')?.value).toBe('BOBDRAFT2026')
  })

  it('scopes orange collected stripe to redeem codes only without altering other catalog stripes', () => {
    const nodeProcess = (globalThis as {
      process?: {
        cwd: () => string
        getBuiltinModule?: (name: string) => { readFileSync: (file: string, enc: string) => string }
      }
    }).process
    const fsModule = nodeProcess?.getBuiltinModule?.('node:fs')
    expect(fsModule).toBeDefined()
    const indexCssRaw = fsModule!.readFileSync(`${nodeProcess!.cwd()}/apps/petit-planet/src/index.css`, 'utf8')
    expect(indexCssRaw).toContain('--pp-code-owned-stripe: var(--arkive-orange);')
    expect(indexCssRaw).toMatch(/\.code-card\[data-owned="true"\][\s\S]*?var\(--pp-code-owned-stripe\)/)
    expect(indexCssRaw).not.toMatch(/\.code-card\[data-owned="true"\][\s\S]*?var\(--pp-owned-stripe\)/)
    expect(indexCssRaw).toContain('--pp-owned-stripe: #35946B;')
    expect(indexCssRaw).toContain('--pp-owned-stripe: #5DC796;')
  })

  it('disables collection stamps with bilingual loading hints while auth users/me is pending, then unlocks for authenticated empty/existing cloud', async () => {
    let resolveMe: ((res: { status: number; data: unknown }) => void) | null = null
    let cloudInitial: string[] = []
    const putBodies: Array<{ url: string; marker: string; completed: boolean }> = []
    const collectionBox: { current: ReturnType<typeof useCatalogCollection> | null } = { current: null }

    function CodesWithCollection({ lang }: { lang: 'zh-CN' | 'en-US' }) {
      const collection = useCatalogCollection('codes')
      collectionBox.current = collection
      return <RedeemCodesPage language={lang} now={FIXED_NOW} collection={collection} />
    }

    const adapter: NonNullable<AuthProviderProps['adapter']> = async config => {
      const url = `${config.baseURL ?? ''}${config.url ?? ''}`
      if (url.endsWith('/users/me')) {
        const res = await new Promise<{ status: number; data: unknown }>(resolve => {
          resolveMe = resolve
        })
        return { status: res.status, statusText: res.status === 200 ? 'OK' : 'Unauthorized', headers: {}, config, data: res.data }
      }
      if (url.endsWith('/map-progress/petit-planet/codes-v1') && config.method?.toLowerCase() === 'get') {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: { errorCode: 'Success', errorMessage: '', showType: 0, data: { completed: cloudInitial } },
        }
      }
      if (url.endsWith('/map-progress/petit-planet/codes-v1') && config.method?.toLowerCase() === 'put') {
        const parsed = typeof config.data === 'string'
          ? JSON.parse(config.data) as { marker: string; completed: boolean }
          : config.data as { marker: string; completed: boolean }
        putBodies.push({ url, ...parsed })
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: { errorCode: 'Success', errorMessage: '', showType: 0, data: { ok: true } },
        }
      }
      return { status: 404, statusText: 'Not Found', headers: {}, config, data: {} }
    }

    // 1. Empty cloud: stamps disabled in zh-CN and en-US with clear accessible loading hints, clicks do nothing and write nothing.
    await act(async () => {
      await i18n.changeLanguage('en-US')
      root.render(
        <I18nextProvider i18n={i18n}>
          <AuthProvider baseUrl="https://api.example.test/api/v1/core" adapter={adapter} enabled>
            <CodesWithCollection lang="en-US" />
          </AuthProvider>
        </I18nextProvider>,
      )
    })

    expect(resolveMe).not.toBeNull()
    expect(collectionBox.current?.isAuthLoading).toBe(true)
    const stampBtn = host.querySelector<HTMLButtonElement>('[data-testid="code-owned-8BPTGJZNWM8Z"]')!
    expect(stampBtn.disabled).toBe(true)
    expect(stampBtn.getAttribute('aria-busy')).toBe('true')
    expect(stampBtn.getAttribute('data-loading')).toBe('true')
    expect(stampBtn.getAttribute('aria-pressed')).toBe('false')
    expect(stampBtn.getAttribute('aria-label')).toBe('Checking sign-in status; collection toggle temporarily unavailable')
    expect(CJK.test(stampBtn.getAttribute('aria-label') ?? '')).toBe(false)

    // Clicking disabled button or invoking toggleOwned directly while loading must be a strict no-op.
    await act(async () => {
      stampBtn.click()
      collectionBox.current!.toggleOwned('global:8BPTGJZNWM8Z')
    })
    expect(stampBtn.getAttribute('aria-pressed')).toBe('false')
    expect(window.localStorage.getItem('arkive.memory.petit-planet.codes.owned')).toBeNull()
    expect(putBodies).toHaveLength(0)

    // Check zh-CN loading hint as well.
    await act(async () => {
      await i18n.changeLanguage('zh-CN')
      root.render(
        <I18nextProvider i18n={i18n}>
          <AuthProvider baseUrl="https://api.example.test/api/v1/core" adapter={adapter} enabled>
            <CodesWithCollection lang="zh-CN" />
          </AuthProvider>
        </I18nextProvider>,
      )
    })
    expect(host.querySelector<HTMLButtonElement>('[data-testid="code-owned-8BPTGJZNWM8Z"]')?.getAttribute('aria-label')).toBe('正在确认登录状态，暂不可标记已收集')

    // Resolve users/me as authenticated user (empty cloud) -> stamps unlock; clicking writes PUT true only to codes-v1.
    await act(async () => {
      resolveMe!({
        status: 200,
        data: {
          errorCode: 'Success',
          errorMessage: '',
          showType: 0,
          data: {
            id: 'user-pending-1',
            uid: 2001,
            name: 'EarlyClicker',
            email: 'early@example.test',
            emailVerified: true,
            isSuperuser: false,
            roles: [],
            avatarUrl: null,
            createdAt: '2026-12-01T00:00:00Z',
          },
        },
      })
      await Promise.resolve()
      await Promise.resolve()
    })

    const unlockedBtn = host.querySelector<HTMLButtonElement>('[data-testid="code-owned-8BPTGJZNWM8Z"]')!
    expect(unlockedBtn.disabled).toBe(false)
    expect(unlockedBtn.getAttribute('aria-busy')).toBeNull()
    expect(unlockedBtn.getAttribute('aria-pressed')).toBe('false')
    expect(putBodies).toHaveLength(0)

    await act(async () => {
      unlockedBtn.click()
      await Promise.resolve()
    })
    expect(unlockedBtn.getAttribute('aria-pressed')).toBe('true')
    expect(putBodies).toEqual([
      expect.objectContaining({ marker: 'global:8BPTGJZNWM8Z', completed: true }),
    ])
    expect(window.localStorage.getItem('arkive.memory.petit-planet.codes.owned')).toBeNull()

    // 2. Existing cloud record: disabled while pending -> resolves with aria-pressed=true -> user can uncollect (PUT false).
    cloudInitial = ['global:8BPTGJZNWM8Z']
    putBodies.length = 0
    resolveMe = null
    await act(async () => {
      root.unmount()
      root = createRoot(host)
      root.render(
        <I18nextProvider i18n={i18n}>
          <AuthProvider baseUrl="https://api.example.test/api/v1/core" adapter={adapter} enabled>
            <CodesWithCollection lang="en-US" />
          </AuthProvider>
        </I18nextProvider>,
      )
    })
    expect(host.querySelector<HTMLButtonElement>('[data-testid="code-owned-8BPTGJZNWM8Z"]')?.disabled).toBe(true)

    await act(async () => {
      resolveMe!({
        status: 200,
        data: {
          errorCode: 'Success',
          errorMessage: '',
          showType: 0,
          data: {
            id: 'user-pending-2',
            uid: 2002,
            name: 'ExistingCloud',
            email: 'cloud@example.test',
            emailVerified: true,
            isSuperuser: false,
            roles: [],
            avatarUrl: null,
            createdAt: '2026-12-01T00:00:00Z',
          },
        },
      })
      await Promise.resolve()
      await Promise.resolve()
    })

    const cloudBtn = host.querySelector<HTMLButtonElement>('[data-testid="code-owned-8BPTGJZNWM8Z"]')!
    expect(cloudBtn.disabled).toBe(false)
    expect(cloudBtn.getAttribute('aria-pressed')).toBe('true')
    await act(async () => {
      cloudBtn.click()
      await Promise.resolve()
    })
    expect(cloudBtn.getAttribute('aria-pressed')).toBe('false')
    expect(putBodies).toEqual([
      expect.objectContaining({ marker: 'global:8BPTGJZNWM8Z', completed: false }),
    ])
    expect(window.localStorage.getItem('arkive.memory.petit-planet.codes.owned')).toBeNull()
  })

  it('unlocks guest mode only on explicit 401, keeps stamps read-only on network/5xx probe failure, and recovers via retryAuth', async () => {
    let settleMe: ((mode: '401' | 'network' | '500' | '200') => void) | null = null
    let progressCalls = 0
    const putBodies: Array<{ marker: string; completed: boolean }> = []
    const collectionBox: { current: ReturnType<typeof useCatalogCollection> | null } = { current: null }

    function CodesWithCollection() {
      const collection = useCatalogCollection('codes')
      collectionBox.current = collection
      return <RedeemCodesPage language="en-US" now={FIXED_NOW} collection={collection} />
    }

    const adapter: NonNullable<AuthProviderProps['adapter']> = async config => {
      const url = `${config.baseURL ?? ''}${config.url ?? ''}`
      if (url.endsWith('/users/me')) {
        const mode = await new Promise<'401' | 'network' | '500' | '200'>(resolve => {
          settleMe = resolve
        })
        if (mode === 'network') throw new Error('Network Error')
        if (mode === '500') {
          return { status: 500, statusText: 'Internal Server Error', headers: {}, config, data: { code: 'InternalError' } }
        }
        if (mode === '200') {
          return {
            status: 200,
            statusText: 'OK',
            headers: {},
            config,
            data: {
              errorCode: 'Success',
              errorMessage: '',
              showType: 0,
              data: {
                id: 'user-recovered-a',
                uid: 3001,
                name: 'RecoveredA',
                email: 'a@example.test',
                emailVerified: true,
                isSuperuser: false,
                roles: [],
                avatarUrl: null,
                createdAt: '2026-12-01T00:00:00Z',
              },
            },
          }
        }
        return { status: 401, statusText: 'Unauthorized', headers: {}, config, data: { code: 'UnauthorizedError' } }
      }
      if (url.endsWith('/map-progress/petit-planet/codes-v1') && config.method?.toLowerCase() === 'get') {
        progressCalls += 1
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: { errorCode: 'Success', errorMessage: '', showType: 0, data: { completed: ['global:8BPTGJZNWM8Z'] } },
        }
      }
      if (url.endsWith('/map-progress/petit-planet/codes-v1') && config.method?.toLowerCase() === 'put') {
        progressCalls += 1
        const parsed = typeof config.data === 'string'
          ? JSON.parse(config.data) as { marker: string; completed: boolean }
          : config.data as { marker: string; completed: boolean }
        putBodies.push(parsed)
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: { errorCode: 'Success', errorMessage: '', showType: 0, data: { ok: true } },
        }
      }
      return { status: 404, statusText: 'Not Found', headers: {}, config, data: {} }
    }

    // 1. Network error on users/me -> stays read-only (isAuthUnknown=true), never writes guest storage, recovers to User A via retryAuth().
    await act(async () => {
      await i18n.changeLanguage('en-US')
      root.render(
        <I18nextProvider i18n={i18n}>
          <AuthProvider baseUrl="https://api.example.test/api/v1/core" adapter={adapter} enabled>
            <CodesWithCollection />
          </AuthProvider>
        </I18nextProvider>,
      )
    })

    const initialBtn = host.querySelector<HTMLButtonElement>('[data-testid="code-owned-XBGD1204"]')!
    expect(initialBtn.disabled).toBe(true)

    await act(async () => {
      settleMe!('network')
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(collectionBox.current?.isAuthUnknown).toBe(true)
    expect(collectionBox.current?.isGuest).toBe(false)
    expect(collectionBox.current?.syncStatus).toBe('auth-unknown')
    expect(initialBtn.disabled).toBe(true)
    expect(initialBtn.getAttribute('data-auth-unknown')).toBe('true')
    expect(initialBtn.getAttribute('aria-label')).toBe('Could not verify account; collection toggle unavailable')

    // Forced click and direct toggleOwned while auth is unknown must be strict no-ops (0 guest writes, 0 progress calls).
    await act(async () => {
      initialBtn.click()
      collectionBox.current!.toggleOwned('cn:XBGD1204')
    })
    expect(initialBtn.getAttribute('aria-pressed')).toBe('false')
    expect(window.localStorage.getItem('arkive.memory.petit-planet.codes.owned')).toBeNull()
    expect(progressCalls).toBe(0)

    // Retry while backend returns 500 -> stays read-only auth-unknown.
    settleMe = null
    await act(async () => {
      collectionBox.current!.retryAuth()
      await Promise.resolve()
    })
    await act(async () => {
      settleMe!('500')
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(collectionBox.current?.isAuthUnknown).toBe(true)
    expect(initialBtn.disabled).toBe(true)
    expect(window.localStorage.getItem('arkive.memory.petit-planet.codes.owned')).toBeNull()

    // Retry once network recovers with 200 User A -> unlocks for User A, loads cloud 8BPTGJZNWM8Z, writes XBGD1204 to codes-v1 only.
    settleMe = null
    await act(async () => {
      collectionBox.current!.retryAuth()
      await Promise.resolve()
    })
    await act(async () => {
      settleMe!('200')
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(collectionBox.current?.isAuthUnknown).toBe(false)
    expect(collectionBox.current?.isGuest).toBe(false)
    expect(host.querySelector<HTMLButtonElement>('[data-testid="code-owned-8BPTGJZNWM8Z"]')?.getAttribute('aria-pressed')).toBe('true')
    const recoveredBtn = host.querySelector<HTMLButtonElement>('[data-testid="code-owned-XBGD1204"]')!
    expect(recoveredBtn.disabled).toBe(false)
    await act(async () => {
      recoveredBtn.click()
      await Promise.resolve()
    })
    expect(recoveredBtn.getAttribute('aria-pressed')).toBe('true')
    expect(putBodies).toEqual([{ marker: 'cn:XBGD1204', completed: true }])
    expect(window.localStorage.getItem('arkive.memory.petit-planet.codes.owned')).toBeNull()

    // 2. Explicit 401 -> confirmed guest unlocks cleanly, writes only guest localStorage with 0 progress calls.
    progressCalls = 0
    window.localStorage.clear()
    settleMe = null
    await act(async () => {
      root.unmount()
      root = createRoot(host)
      root.render(
        <I18nextProvider i18n={i18n}>
          <AuthProvider baseUrl="https://api.example.test/api/v1/core" adapter={adapter} enabled>
            <CodesWithCollection />
          </AuthProvider>
        </I18nextProvider>,
      )
    })
    const guestBtn = host.querySelector<HTMLButtonElement>('[data-testid="code-owned-8BPTGJZNWM8Z"]')!
    expect(guestBtn.disabled).toBe(true)
    await act(async () => {
      settleMe!('401')
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(collectionBox.current?.isGuest).toBe(true)
    expect(collectionBox.current?.isAuthUnknown).toBe(false)
    expect(guestBtn.disabled).toBe(false)
    await act(async () => { guestBtn.click() })
    expect(guestBtn.getAttribute('aria-pressed')).toBe('true')
    expect(window.localStorage.getItem('arkive.memory.petit-planet.codes.owned')).toContain('global:8BPTGJZNWM8Z')
    expect(progressCalls).toBe(0)
  })

  it('completes real AccountDialog login handoff, cancel, 401 re-login, and account switch without losing or leaking drafts', async () => {
    let activeUser: { id: string; uid: number; name: string; email: string } | null = null
    let nextLoginUser: { id: string; uid: number; name: string; email: string } = {
      id: 'user-a',
      uid: 1001,
      name: 'Alice',
      email: 'alice@example.test',
    }
    const feedbackStatuses: number[] = [401, 401]

    const makeUserEnvelope = (u: { id: string; uid: number; name: string; email: string }) => ({
      errorCode: 'Success',
      errorMessage: '',
      showType: 0,
      data: {
        ...u,
        emailVerified: true,
        isSuperuser: false,
        roles: [],
        avatarUrl: null,
        createdAt: '2026-12-01T00:00:00Z',
      },
    })

    const adapter: NonNullable<AuthProviderProps['adapter']> = async config => {
      const url = `${config.baseURL ?? ''}${config.url ?? ''}`
      if (url.endsWith('/users/me')) {
        if (!activeUser) {
          return { status: 401, statusText: 'Unauthorized', headers: {}, config, data: { code: 'UnauthorizedError' } }
        }
        return { status: 200, statusText: 'OK', headers: {}, config, data: makeUserEnvelope(activeUser) }
      }
      if (url.endsWith('/auth/cookie/login') && config.method?.toLowerCase() === 'post') {
        activeUser = { ...nextLoginUser }
        return { status: 200, statusText: 'OK', headers: {}, config, data: makeUserEnvelope(activeUser) }
      }
      if (url.endsWith('/feedback') && config.method?.toLowerCase() === 'post') {
        const status = feedbackStatuses.shift() ?? 200
        return {
          status,
          statusText: status === 200 ? 'OK' : 'Unauthorized',
          headers: {},
          config,
          data: status === 401
            ? { code: 'UnauthorizedError', detail: 'expired' }
            : { errorCode: 'Success', errorMessage: '', showType: 0, data: { id: 'tk-1', createdAt: '2026-12-13T04:15:00+08:00', message: 'ok', status: 'open' } },
        }
      }
      return { status: 404, statusText: 'Not Found', headers: {}, config, data: {} }
    }

    const setInputValue = async (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!
      await act(async () => {
        setter.call(el, value)
        el.dispatchEvent(new Event('input', { bubbles: true }))
        el.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }

    await act(async () => {
      root.render(
        <I18nextProvider i18n={i18n}>
          <AuthProvider baseUrl="https://api.example.test/api/v1/core" adapter={adapter} enabled>
            <RedeemCodesPage language="en-US" now={FIXED_NOW} />
          </AuthProvider>
        </I18nextProvider>,
      )
    })

    // 1. Anonymous visitor fills Global + draft, clicks Sign in, then CANCELS AccountDialog -> does NOT auto-reopen.
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="code-submit-card"]')!.click()
    })
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-server-global"]')!.click()
    })
    await setInputValue(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')!, 'SIMPLEGUEST')
    await setInputValue(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-rewards"]')!, 'reward')
    await setInputValue(document.querySelector<HTMLTextAreaElement>('[data-testid="code-submit-input-notes"]')!, 'private note')
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-signin"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-dialog"]')).toBeNull()
    const accountCloseBtn = document.querySelector<HTMLButtonElement>('[role="dialog"] button[aria-label]')!
    await act(async () => {
      accountCloseBtn.click()
    })
    expect(document.querySelector('[data-testid="code-submit-dialog"]')).toBeNull()

    // 2. Reopen as anonymous (still has own draft), sign in through real AccountDialog form -> auto-reopens with Global + all 3 fields!
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="code-submit-card"]')!.click()
    })
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-signin"]')!.click()
    })
    await setInputValue(document.querySelector<HTMLInputElement>('[role="dialog"] input[type="email"]')!, 'alice@example.test')
    await setInputValue(document.querySelector<HTMLInputElement>('[role="dialog"] input[type="password"]')!, 'secret123456')
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-dialog"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="code-submit-server-global"]')?.getAttribute('aria-checked')).toBe('true')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')?.value).toBe('SIMPLEGUEST')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-rewards"]')?.value).toBe('reward')
    expect(document.querySelector<HTMLTextAreaElement>('[data-testid="code-submit-input-notes"]')?.value).toBe('private note')

    // 3. User A receives 401 -> clicks Sign in -> re-logs in as SAME User A -> auto-reopens with full draft and clears error banner.
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-btn"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-status"]')?.getAttribute('data-kind')).toBe('error')
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-signin"]')!.click()
    })
    await setInputValue(document.querySelector<HTMLInputElement>('[role="dialog"] input[type="email"]')!, 'alice@example.test')
    await setInputValue(document.querySelector<HTMLInputElement>('[role="dialog"] input[type="password"]')!, 'secret123456')
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-dialog"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="code-submit-status"]')).toBeNull()
    expect(document.querySelector('[data-testid="code-submit-server-global"]')?.getAttribute('aria-checked')).toBe('true')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')?.value).toBe('SIMPLEGUEST')

    // 4. User A receives 401 -> clicks Sign in -> logs in as DIFFERENT User B -> wipes A's draft, does NOT auto-reopen with A's draft.
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-btn"]')!.click()
    })
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid="code-submit-signin"]')!.click()
    })
    nextLoginUser = { id: 'user-b', uid: 1002, name: 'Bob', email: 'bob@example.test' }
    await setInputValue(document.querySelector<HTMLInputElement>('[role="dialog"] input[type="email"]')!, 'bob@example.test')
    await setInputValue(document.querySelector<HTMLInputElement>('[role="dialog"] input[type="password"]')!, 'secret123456')
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-dialog"]')).toBeNull()

    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="code-submit-card"]')!.click()
    })
    expect(document.querySelector('[data-testid="code-submit-server-cn"]')?.getAttribute('aria-checked')).toBe('true')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-code"]')?.value).toBe('')
    expect(document.querySelector<HTMLInputElement>('[data-testid="code-submit-input-rewards"]')?.value).toBe('')
    expect(document.querySelector<HTMLTextAreaElement>('[data-testid="code-submit-input-notes"]')?.value).toBe('')
  })

  it('keeps build-time prerender snapshots neutral and non-interactive with zero /users/me probes, without suppressing real runtime 503 handling', async () => {
    let meCalls = 0
    let meMode: '503' | '200' = '503'
    let progressCalls = 0
    const adapter: NonNullable<AuthProviderProps['adapter']> = async config => {
      const url = `${config.baseURL ?? ''}${config.url ?? ''}`
      if (url.endsWith('/users/me')) {
        meCalls += 1
        if (meMode === '503') {
          return { config, headers: {}, status: 503, statusText: 'Service Unavailable', data: { code: 'Unavailable' } }
        }
        return {
          config,
          headers: {},
          status: 200,
          statusText: 'OK',
          data: {
            errorCode: 'Success',
            errorMessage: '',
            showType: 0,
            data: {
              id: 'user-a',
              uid: 1001,
              specialUid: null,
              name: 'Alice',
              email: 'alice@example.test',
              avatarUrl: null,
              isActive: true,
              isVerified: true,
              isSuperuser: false,
              createdAt: '2026-01-01T00:00:00Z',
              updatedAt: '2026-01-01T00:00:00Z',
            },
          },
        }
      }
      if (url.includes('/map-progress/petit-planet/codes-v1')) {
        progressCalls += 1
        return {
          config,
          headers: {},
          status: 200,
          statusText: 'OK',
          data: { errorCode: 'Success', errorMessage: '', showType: 0, data: { completed: ['global:8BPTGJZNWM8Z'] } },
        }
      }
      return { config, headers: {}, status: 200, statusText: 'OK', data: {} }
    }

    const collectionBox: { current: ReturnType<typeof useCatalogCollection> | null } = { current: null }
    function CodesSnapshotHarness() {
      const collection = useCatalogCollection('codes')
      collectionBox.current = collection
      return (
        <>
          {collection.isAuthLoading && <div data-testid="collection-auth-loading">checking</div>}
          {collection.isAuthUnknown && (
            <div data-testid="collection-auth-unknown">
              <button type="button" data-testid="collection-auth-retry" onClick={collection.retryAuth}>retry</button>
            </div>
          )}
          <RedeemCodesPage language="zh-CN" now={FIXED_NOW} collection={collection} />
        </>
      )
    }

    // 1. Build-time prerender snapshot via __ARKIVE_PRERENDER__: neutral disabled controls, zero session errors, zero network probes.
    const globalRecord = globalThis as Record<string, unknown>
    globalRecord[ARKIVE_PRERENDER_GLOBAL] = true
    try {
      await act(async () => {
        root.render(
          <I18nextProvider i18n={i18n}>
            <AuthProvider baseUrl="https://api.example.test/api/v1/core" adapter={adapter} enabled>
              <CodesSnapshotHarness />
            </AuthProvider>
          </I18nextProvider>,
        )
        await Promise.resolve()
      })
      expect(meCalls).toBe(0)
      expect(progressCalls).toBe(0)
      expect(collectionBox.current?.isAuthPrerender).toBe(true)
      expect(collectionBox.current?.isAuthLoading).toBe(false)
      expect(collectionBox.current?.isAuthUnknown).toBe(false)
      expect(collectionBox.current?.syncStatus).toBe('prerender')
      expect(host.querySelector('[data-testid="collection-auth-unknown"]')).toBeNull()
      expect(host.querySelector('[data-testid="collection-auth-retry"]')).toBeNull()
      expect(host.querySelector('[data-testid="collection-auth-loading"]')).toBeNull()
      expect(host.querySelectorAll('[data-testid^="code-row-"]').length).toBeGreaterThan(0)

      const prerenderStamp = host.querySelector<HTMLButtonElement>('[data-testid="code-owned-8BPTGJZNWM8Z"]')!
      expect(prerenderStamp.disabled).toBe(true)
      expect(prerenderStamp.getAttribute('aria-pressed')).toBe('false')
      expect(prerenderStamp.getAttribute('data-auth-unknown')).toBeNull()
      expect(prerenderStamp.getAttribute('data-loading')).toBeNull()
      expect(host.querySelector<HTMLButtonElement>('[data-testid="code-submit-card"]')?.disabled).toBe(true)

      await act(async () => { prerenderStamp.click() })
      expect(window.localStorage.getItem('arkive.memory.petit-planet.codes.owned')).toBeNull()
    } finally {
      delete globalRecord[ARKIVE_PRERENDER_GLOBAL]
    }

    // 2. Real runtime without __ARKIVE_PRERENDER__: 503 still triggers collection-auth-unknown + Retry, and Retry recovers User A.
    await act(async () => {
      root.unmount()
      root = createRoot(host)
      root.render(
        <I18nextProvider i18n={i18n}>
          <AuthProvider baseUrl="https://api.example.test/api/v1/core" adapter={adapter} enabled>
            <CodesSnapshotHarness />
          </AuthProvider>
        </I18nextProvider>,
      )
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(meCalls).toBe(1)
    expect(collectionBox.current?.isAuthPrerender).toBe(false)
    expect(collectionBox.current?.isAuthUnknown).toBe(true)
    expect(host.querySelector('[data-testid="collection-auth-unknown"]')).not.toBeNull()
    expect(host.querySelector<HTMLButtonElement>('[data-testid="code-owned-8BPTGJZNWM8Z"]')?.disabled).toBe(true)
    expect(host.querySelector<HTMLButtonElement>('[data-testid="code-submit-card"]')?.disabled).toBe(false)

    meMode = '200'
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="collection-auth-retry"]')!.click()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(meCalls).toBe(2)
    expect(collectionBox.current?.isAuthUnknown).toBe(false)
    expect(host.querySelector('[data-testid="collection-auth-unknown"]')).toBeNull()
    expect(host.querySelector<HTMLButtonElement>('[data-testid="code-owned-8BPTGJZNWM8Z"]')?.getAttribute('aria-pressed')).toBe('true')
  })
})
