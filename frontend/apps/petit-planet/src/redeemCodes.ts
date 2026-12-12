import { fuzzyFilter, type SearchFieldInput } from '@gamemap/ui'
import { catalogText, languages, type Language } from './data'

export type RedeemServer = 'cn' | 'global'
export type RedeemCodeStatus = 'active' | 'expired'
export type RedeemRewardItemKey = keyof typeof catalogText['zh-CN']['redeemCodes']['items']

export interface RedeemReward {
  item: RedeemRewardItemKey
  count?: number
}

export interface RedeemCodeEntry {
  code: string
  server: RedeemServer
  status: RedeemCodeStatus
  rewards: readonly RedeemReward[]
  expiresAt?: string
  featured?: boolean
}

export const OFFICIAL_WEB_REDEEM_BASE: Record<Language, string> = {
  'zh-CN': 'https://planet.hoyoverse.com/zh-tw/redeem',
  'en-US': 'https://planet.hoyoverse.com/en/redeem',
}

export function officialWebRedeemUrl(language: Language, code?: string): string {
  const base = OFFICIAL_WEB_REDEEM_BASE[language]
  if (!code) return base
  return `${base}?code=${encodeURIComponent(code)}`
}

export const redeemCodes: readonly RedeemCodeEntry[] = [
  {
    code: 'XBGDGOGO',
    server: 'cn',
    status: 'active',
    rewards: [{ item: 'curioSeaWhistle', count: 5 }],
    expiresAt: '2027-01-05 23:59 (UTC+8)',
    featured: true,
  },
  {
    code: 'PTPLCOZYGIFT',
    server: 'global',
    status: 'active',
    rewards: [{ item: 'curioSeaWhistle', count: 5 }],
    expiresAt: '2027-01-05 23:59 (UTC+8)',
    featured: true,
  },
  {
    code: 'XBGD1204',
    server: 'cn',
    status: 'active',
    rewards: [{ item: 'curioSeaWhistle', count: 10 }],
    expiresAt: '2027-01-03 10:00 (UTC+8)',
    featured: true,
  },
  {
    code: 'PTPL1204',
    server: 'global',
    status: 'active',
    rewards: [{ item: 'curioSeaWhistle', count: 10 }],
    expiresAt: '2027-01-03 10:00 (UTC+8)',
    featured: true,
  },
  {
    code: '8BPTGJZNWM8Z',
    server: 'global',
    status: 'active',
    rewards: [{ item: 'dough', count: 50 }],
    expiresAt: '2026-12-17 23:59 (UTC+8)',
  },
  {
    code: 'MWDX1204',
    server: 'cn',
    status: 'active',
    rewards: [
      { item: 'seaWhistle', count: 1 },
      { item: 'lucasprout', count: 60 },
    ],
  },
  {
    code: 'EB6BZW2FK4YV',
    server: 'global',
    status: 'active',
    rewards: [
      { item: 'seaWhistle', count: 1 },
      { item: 'lucasprout', count: 60 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
  },
  {
    code: 'HANVT5WDAL86',
    server: 'cn',
    status: 'active',
    rewards: [
      { item: 'dough', count: 300 },
      { item: 'footprints', count: 200 },
    ],
  },
  {
    code: 'XBGD1204CC',
    server: 'cn',
    status: 'active',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'quartz', count: 1 },
      { item: 'stone', count: 10 },
    ],
  },
  {
    code: 'CUPTPL1204',
    server: 'global',
    status: 'active',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'quartz', count: 1 },
      { item: 'stone', count: 10 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
  },
  {
    code: 'PTPL1204COZY',
    server: 'global',
    status: 'active',
    rewards: [{ item: 'lucasprout', count: 60 }],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
  },
  {
    code: 'PTPL1204LIFE3',
    server: 'global',
    status: 'active',
    rewards: [{ item: 'quartz', count: 3 }],
  },
  {
    code: 'PTPL1204CHIITAN',
    server: 'global',
    status: 'active',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'quartz', count: 2 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
  },
  {
    code: 'PTPL1204LOOPY',
    server: 'global',
    status: 'active',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'ironOre', count: 2 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
  },
  {
    code: 'PTPL1204LIFESIM',
    server: 'global',
    status: 'active',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'brokenWood', count: 10 },
      { item: 'stone', count: 8 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
  },
  {
    code: 'PTPL1204GA',
    server: 'global',
    status: 'active',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'brokenWood', count: 10 },
      { item: 'stone', count: 8 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
  },
  {
    code: 'PTPL1204WINX',
    server: 'global',
    status: 'active',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'rawTimber', count: 10 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
  },
  {
    code: 'PTPL1204SMURFS',
    server: 'global',
    status: 'active',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'flamewood', count: 10 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
  },
  {
    code: 'PTPL1204MUFFIN',
    server: 'global',
    status: 'active',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'brokenWood', count: 10 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
  },
  {
    code: 'PTPL1204MIRALA',
    server: 'global',
    status: 'active',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'brokenWood', count: 10 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
  },
  {
    code: 'PTPL1204PLANET',
    server: 'global',
    status: 'active',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'brokenSeashell', count: 10 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
  },
  {
    code: 'XBGD666',
    server: 'cn',
    status: 'active',
    rewards: [
      { item: 'dough', count: 50 },
      { item: 'brokenWood', count: 3 },
    ],
  },
  {
    code: 'XBGDYYDS',
    server: 'cn',
    status: 'active',
    rewards: [
      { item: 'dough', count: 50 },
      { item: 'stone', count: 3 },
    ],
  },
  {
    code: 'XBGDmysGZ',
    server: 'cn',
    status: 'active',
    rewards: [{ item: 'avatarMiyoushe' }],
  },
  {
    code: 'XBGDbzYY',
    server: 'cn',
    status: 'active',
    rewards: [{ item: 'avatarBilibili' }],
  },
  {
    code: 'XBGDtapHP',
    server: 'cn',
    status: 'active',
    rewards: [{ item: 'avatarTapTap' }],
  },
  {
    code: 'XBGDhykbFX',
    server: 'cn',
    status: 'active',
    rewards: [{ item: 'avatarHykb' }],
  },
  {
    code: 'XBGD4399ICON',
    server: 'cn',
    status: 'active',
    rewards: [{ item: 'avatar4399' }],
  },
  {
    code: 'XBGDwbTT',
    server: 'cn',
    status: 'active',
    rewards: [{ item: 'avatarWeibo' }],
  },
  {
    code: 'XBGDdyHAO',
    server: 'cn',
    status: 'active',
    rewards: [{ item: 'avatarDouyin' }],
  },
  {
    code: 'XBGDKLxhs',
    server: 'cn',
    status: 'active',
    rewards: [{ item: 'avatarXiaohongshu' }],
  },
] as const

export function formatRedeemReward(reward: RedeemReward, language: Language): string {
  const name = catalogText[language].redeemCodes.items[reward.item]
  if (reward.count === undefined) return name
  return `${name} ×${reward.count}`
}

export function sortRedeemCodes(entries: readonly RedeemCodeEntry[]): RedeemCodeEntry[] {
  return [...entries].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1
    return 0
  })
}

export function filterRedeemCodes(
  entries: readonly RedeemCodeEntry[],
  options: {
    server?: RedeemServer | ''
    status?: RedeemCodeStatus | ''
    query?: string
    language: Language
  },
): RedeemCodeEntry[] {
  const scoped = entries.filter(entry => {
    if (options.server && entry.server !== options.server) return false
    if (options.status && entry.status !== options.status) return false
    return true
  })
  const ordered = sortRedeemCodes(scoped)
  const query = options.query?.trim() ?? ''
  if (!query) return ordered

  const matched = fuzzyFilter(
    ordered,
    query,
    (entry): SearchFieldInput[] => {
      const serverTags = languages.flatMap(lang => [
        catalogText[lang].redeemCodes.servers[entry.server],
        catalogText[lang].redeemCodes.serverSearchTags[entry.server],
      ])
      const rewardTags = entry.rewards.flatMap(reward =>
        languages.flatMap(lang => [
          catalogText[lang].redeemCodes.items[reward.item],
          formatRedeemReward(reward, lang),
        ]),
      )
      const statusTags = languages.map(lang => catalogText[lang].redeemCodes.statuses[entry.status])
      return [
        { text: entry.code, weight: 1 },
        ...rewardTags.map(text => ({ text, weight: 0.85 })),
        ...serverTags.map(text => ({ text, weight: 0.7 })),
        ...statusTags.map(text => ({ text, weight: 0.5 })),
        ...(entry.expiresAt ? [{ text: entry.expiresAt, weight: 0.4 }] : []),
      ]
    },
  )
  return sortRedeemCodes(matched)
}

export async function copyCodeToClipboard(code: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(code)
      return true
    } catch {
      // Fall through to legacy execCommand fallback when Clipboard API is blocked.
    }
  }
  if (typeof document === 'undefined' || typeof document.execCommand !== 'function') return false
  const textarea = document.createElement('textarea')
  textarea.value = code
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '-9999px'
  textarea.style.left = '-9999px'
  document.body.append(textarea)
  try {
    textarea.focus()
    textarea.select()
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    textarea.remove()
  }
}
