import { fuzzyFilter, type SearchFieldInput } from '@gamemap/ui'
import { catalogText, languages, type Language } from './data'

export type RedeemServer = 'cn' | 'global'
export type RedeemCodeStatus = 'active' | 'expired'
export type RedeemRewardItemKey = keyof typeof catalogText['zh-CN']['redeemCodes']['items']
export type CountdownUrgency = 'permanent' | 'unknown' | 'expired' | 'normal' | 'soon'

export interface RedeemReward {
  item: RedeemRewardItemKey
  count?: number
}

type RedeemExpiry =
  | { expiry: 'limited'; expiresAtIso: string; expiresAt?: string }
  | { expiry: 'permanent'; confirmation: string; expiresAtIso?: never; expiresAt?: never }
  | { expiry: 'unknown'; expiresAtIso?: never; expiresAt?: never }

export type RedeemCodeEntry = RedeemExpiry & {
  code: string
  server: RedeemServer
  status: RedeemCodeStatus
  rewards: readonly RedeemReward[]
  featured?: boolean
}

export function redeemCodeKey(entry: Pick<RedeemCodeEntry, 'server' | 'code'>): string {
  return `${entry.server}:${entry.code}`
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
    expiry: 'limited',
    rewards: [{ item: 'curioSeaWhistle', count: 5 }],
    expiresAt: '2027-01-05 23:59 (UTC+8)',
    expiresAtIso: '2027-01-05T23:59:00+08:00',
    featured: true,
  },
  {
    code: 'PTPLCOZYGIFT',
    server: 'global',
    status: 'active',
    expiry: 'limited',
    rewards: [{ item: 'curioSeaWhistle', count: 5 }],
    expiresAt: '2027-01-05 23:59 (UTC+8)',
    expiresAtIso: '2027-01-05T23:59:00+08:00',
    featured: true,
  },
  {
    code: 'XBGD1204',
    server: 'cn',
    status: 'active',
    expiry: 'limited',
    rewards: [{ item: 'curioSeaWhistle', count: 10 }],
    expiresAt: '2027-01-03 10:00 (UTC+8)',
    expiresAtIso: '2027-01-03T10:00:00+08:00',
    featured: true,
  },
  {
    code: 'PTPL1204',
    server: 'global',
    status: 'active',
    expiry: 'limited',
    rewards: [{ item: 'curioSeaWhistle', count: 10 }],
    expiresAt: '2027-01-03 10:00 (UTC+8)',
    expiresAtIso: '2027-01-03T10:00:00+08:00',
    featured: true,
  },
  {
    code: '8BPTGJZNWM8Z',
    server: 'global',
    status: 'active',
    expiry: 'limited',
    rewards: [{ item: 'dough', count: 50 }],
    expiresAt: '2026-12-17 23:59 (UTC+8)',
    expiresAtIso: '2026-12-17T23:59:00+08:00',
  },
  {
    code: 'MWDX1204',
    server: 'cn',
    status: 'active',
    expiry: 'unknown',
    rewards: [
      { item: 'seaWhistle', count: 1 },
      { item: 'lucasprout', count: 60 },
    ],
  },
  {
    code: 'EB6BZW2FK4YV',
    server: 'global',
    status: 'active',
    expiry: 'limited',
    rewards: [
      { item: 'seaWhistle', count: 1 },
      { item: 'lucasprout', count: 60 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
    expiresAtIso: '2027-02-24T23:59:00+08:00',
  },
  {
    code: 'HANVT5WDAL86',
    server: 'cn',
    status: 'active',
    expiry: 'unknown',
    rewards: [
      { item: 'dough', count: 300 },
      { item: 'footprints', count: 200 },
    ],
  },
  {
    code: 'XBGD1204CC',
    server: 'cn',
    status: 'active',
    expiry: 'unknown',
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
    expiry: 'limited',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'quartz', count: 1 },
      { item: 'stone', count: 10 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
    expiresAtIso: '2027-02-24T23:59:00+08:00',
  },
  {
    code: 'PTPL1204COZY',
    server: 'global',
    status: 'active',
    expiry: 'limited',
    rewards: [{ item: 'lucasprout', count: 60 }],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
    expiresAtIso: '2027-02-24T23:59:00+08:00',
  },
  {
    code: 'PTPL1204LIFE3',
    server: 'global',
    status: 'active',
    expiry: 'unknown',
    rewards: [{ item: 'quartz', count: 3 }],
  },
  {
    code: 'PTPL1204CHIITAN',
    server: 'global',
    status: 'active',
    expiry: 'limited',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'quartz', count: 2 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
    expiresAtIso: '2027-02-24T23:59:00+08:00',
  },
  {
    code: 'PTPL1204LOOPY',
    server: 'global',
    status: 'active',
    expiry: 'limited',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'ironOre', count: 2 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
    expiresAtIso: '2027-02-24T23:59:00+08:00',
  },
  {
    code: 'PTPL1204LIFESIM',
    server: 'global',
    status: 'active',
    expiry: 'limited',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'brokenWood', count: 10 },
      { item: 'stone', count: 8 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
    expiresAtIso: '2027-02-24T23:59:00+08:00',
  },
  {
    code: 'PTPL1204GA',
    server: 'global',
    status: 'active',
    expiry: 'limited',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'brokenWood', count: 10 },
      { item: 'stone', count: 8 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
    expiresAtIso: '2027-02-24T23:59:00+08:00',
  },
  {
    code: 'PTPL1204WINX',
    server: 'global',
    status: 'active',
    expiry: 'limited',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'rawTimber', count: 10 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
    expiresAtIso: '2027-02-24T23:59:00+08:00',
  },
  {
    code: 'PTPL1204SMURFS',
    server: 'global',
    status: 'active',
    expiry: 'limited',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'flamewood', count: 10 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
    expiresAtIso: '2027-02-24T23:59:00+08:00',
  },
  {
    code: 'PTPL1204MUFFIN',
    server: 'global',
    status: 'active',
    expiry: 'limited',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'brokenWood', count: 10 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
    expiresAtIso: '2027-02-24T23:59:00+08:00',
  },
  {
    code: 'PTPL1204MIRALA',
    server: 'global',
    status: 'active',
    expiry: 'limited',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'brokenWood', count: 10 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
    expiresAtIso: '2027-02-24T23:59:00+08:00',
  },
  {
    code: 'PTPL1204PLANET',
    server: 'global',
    status: 'active',
    expiry: 'limited',
    rewards: [
      { item: 'dough', count: 100 },
      { item: 'brokenSeashell', count: 10 },
    ],
    expiresAt: '2027-02-24 23:59 (UTC+8)',
    expiresAtIso: '2027-02-24T23:59:00+08:00',
  },
  {
    code: 'XBGD666',
    server: 'cn',
    status: 'active',
    expiry: 'unknown',
    rewards: [
      { item: 'dough', count: 50 },
      { item: 'brokenWood', count: 3 },
    ],
  },
  {
    code: 'XBGDYYDS',
    server: 'cn',
    status: 'active',
    expiry: 'unknown',
    rewards: [
      { item: 'dough', count: 50 },
      { item: 'stone', count: 3 },
    ],
  },
  {
    code: 'XBGDmysGZ',
    server: 'cn',
    status: 'active',
    expiry: 'unknown',
    rewards: [{ item: 'avatarMiyoushe' }],
  },
  {
    code: 'XBGDbzYY',
    server: 'cn',
    status: 'active',
    expiry: 'unknown',
    rewards: [{ item: 'avatarBilibili' }],
  },
  {
    code: 'XBGDtapHP',
    server: 'cn',
    status: 'active',
    expiry: 'unknown',
    rewards: [{ item: 'avatarTapTap' }],
  },
  {
    code: 'XBGDhykbFX',
    server: 'cn',
    status: 'active',
    expiry: 'unknown',
    rewards: [{ item: 'avatarHykb' }],
  },
  {
    code: 'XBGD4399ICON',
    server: 'cn',
    status: 'active',
    expiry: 'unknown',
    rewards: [{ item: 'avatar4399' }],
  },
  {
    code: 'XBGDwbTT',
    server: 'cn',
    status: 'active',
    expiry: 'unknown',
    rewards: [{ item: 'avatarWeibo' }],
  },
  {
    code: 'XBGDdyHAO',
    server: 'cn',
    status: 'active',
    expiry: 'unknown',
    rewards: [{ item: 'avatarDouyin' }],
  },
  {
    code: 'XBGDKLxhs',
    server: 'cn',
    status: 'active',
    expiry: 'unknown',
    rewards: [{ item: 'avatarXiaohongshu' }],
  },
] as const

const HOUR_MS = 3_600_000

// Require a zoned instant. Browsers also parse bare numbers and normalize impossible days.
const zonedDate = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/

export function redeemDeadline(entry: RedeemCodeEntry): number | undefined {
  if (entry.expiry !== 'limited' || typeof entry.expiresAtIso !== 'string') return
  const date = zonedDate.exec(entry.expiresAtIso)?.[1]
  const time = Date.parse(entry.expiresAtIso)
  if (date && Number.isFinite(time) && new Date(date).toISOString().startsWith(date)) return time
}

function validity(entry: RedeemCodeEntry, nowMs: number) {
  if (entry.status !== 'active') return 'expired'
  if (entry.expiry === 'limited') {
    const deadline = redeemDeadline(entry)
    if (deadline === undefined) return 'invalid'
    return nowMs < deadline ? deadline : 'expired'
  }
  if (entry.expiresAtIso !== undefined || entry.expiresAt !== undefined) return 'invalid'
  if (entry.expiry === 'unknown') return 'unknown'
  return entry.expiry === 'permanent' && typeof entry.confirmation === 'string' && entry.confirmation.trim() ? 'permanent' : 'invalid'
}

// Listed as active is independent of whether a deadline has been announced.
export function isRedeemCodeActive(entry: RedeemCodeEntry, nowMs: number = Date.now()): boolean {
  const state = validity(entry, nowMs)
  return state !== 'expired' && state !== 'invalid'
}

export function formatRedeemCountdown(
  entry: RedeemCodeEntry,
  language: Language,
  nowMs: number = Date.now(),
): { label: string; title: string; urgency: CountdownUrgency } {
  const copy = catalogText[language].redeemCodes
  const deadline = validity(entry, nowMs)
  if (deadline === 'expired') return { label: copy.expired, title: copy.expired, urgency: 'expired' }
  if (deadline === 'invalid' || deadline === 'unknown') {
    return { label: copy.unknown, title: copy.unknownTitle, urgency: 'unknown' }
  }
  if (deadline === 'permanent') {
    return {
      label: copy.permanent,
      title: copy.permanentTitle,
      urgency: 'permanent',
    }
  }
  const remainingMs = deadline - nowMs
  const title = copy.expiresTitle.replace('{{date}}', entry.expiresAt ?? entry.expiresAtIso ?? new Date(deadline).toISOString())

  if (remainingMs < HOUR_MS) {
    return { label: copy.countdownUnderHour, title, urgency: 'soon' }
  }
  const totalHours = Math.floor(remainingMs / HOUR_MS)
  const days = Math.floor(totalHours / 24)
  const hours = totalHours % 24

  if (days === 0) {
    return {
      label: copy.countdownHours.replace('{{hours}}', String(hours)),
      title,
      urgency: 'soon',
    }
  }
  if (days <= 7) {
    const label = hours > 0
      ? copy.countdownDaysHours.replace('{{days}}', String(days)).replace('{{hours}}', String(hours))
      : copy.countdownDays.replace('{{days}}', String(days))
    return { label, title, urgency: 'soon' }
  }
  return {
    label: copy.countdownDays.replace('{{days}}', String(days)),
    title,
    urgency: 'normal',
  }
}

export function formatRedeemReward(reward: RedeemReward, language: Language): string {
  const name = catalogText[language].redeemCodes.items[reward.item]
  if (reward.count === undefined) return name
  return `${name} ×${reward.count}`
}

function getValiditySortKey(entry: RedeemCodeEntry): number {
  if (!entry.expiresAtIso) return Number.POSITIVE_INFINITY
  const deadline = Date.parse(entry.expiresAtIso)
  return Number.isNaN(deadline) ? Number.POSITIVE_INFINITY : deadline
}

export function sortRedeemCodesByValidity(entries: readonly RedeemCodeEntry[]): RedeemCodeEntry[] {
  return entries
    .map((entry, index) => ({ entry, index, deadline: getValiditySortKey(entry) }))
    .sort((a, b) => (a.deadline - b.deadline) || (a.index - b.index))
    .map(item => item.entry)
}

export function filterRedeemCodes(
  entries: readonly RedeemCodeEntry[],
  options: {
    server?: RedeemServer | ''
    query?: string
    language: Language
    nowMs?: number
  },
): RedeemCodeEntry[] {
  const nowMs = options.nowMs ?? Date.now()
  const scoped = sortRedeemCodesByValidity(
    entries.filter(entry => {
      if (!isRedeemCodeActive(entry, nowMs)) return false
      if (options.server && entry.server !== options.server) return false
      return true
    }),
  )
  const query = options.query?.trim() ?? ''
  if (!query) return scoped

  const matched = fuzzyFilter(
    scoped,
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
      return [
        { text: entry.code, weight: 1 },
        ...rewardTags.map(text => ({ text, weight: 0.85 })),
        ...serverTags.map(text => ({ text, weight: 0.7 })),
        ...(entry.expiresAt ? [{ text: entry.expiresAt, weight: 0.4 }] : []),
      ]
    },
  )
  return sortRedeemCodesByValidity(matched)
}

export const REDEEM_CODE_MAX_LENGTH = 40
export const REDEEM_REWARDS_MAX_LENGTH = 200
export const REDEEM_NOTES_MAX_LENGTH = 400
export const MAX_FEEDBACK_MESSAGE_LENGTH = 2000

export interface ValidFeedbackTicket {
  id: string
  createdAt: string
  message: string
  status: 'open' | 'resolved'
}

const RFC3339_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(?:[Zz]|([+-])(\d{2}):(\d{2}))$/

function daysInCalendarMonth(year: number, month: number): number {
  if (month === 2) {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
    return isLeap ? 29 : 28
  }
  return [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month] ?? 0
}

export function isValidRfc3339DateTime(value: string): boolean {
  const match = RFC3339_DATETIME_RE.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6])
  if (month < 1 || month > 12) return false
  if (day < 1 || day > daysInCalendarMonth(year, month)) return false
  if (hour < 0 || hour > 23) return false
  if (minute < 0 || minute > 59) return false
  if (second < 0 || second > 59) return false
  if (match[8]) {
    const offsetHour = Number(match[9])
    const offsetMinute = Number(match[10])
    if (offsetHour < 0 || offsetHour > 23 || offsetMinute < 0 || offsetMinute > 59) return false
  }
  return Number.isFinite(Date.parse(value))
}

export function isValidFeedbackTicket(value: unknown): value is ValidFeedbackTicket {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const candidate = value as Record<string, unknown>
  if (typeof candidate.id !== 'string' || candidate.id.trim().length === 0) return false
  if (typeof candidate.createdAt !== 'string' || !isValidRfc3339DateTime(candidate.createdAt)) {
    return false
  }
  if (typeof candidate.message !== 'string' || candidate.message.trim().length === 0) return false
  if (candidate.status !== 'open' && candidate.status !== 'resolved') return false
  return true
}

export function normalizeRedeemCodeInput(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase()
}

export function findDuplicateActiveCode(
  entries: readonly RedeemCodeEntry[],
  rawCode: string,
  nowMs: number = Date.now(),
  server?: RedeemServer,
): RedeemCodeEntry | undefined {
  const normalized = normalizeRedeemCodeInput(rawCode)
  if (!normalized) return undefined
  return entries.find(
    entry => (!server || entry.server === server) && isRedeemCodeActive(entry, nowMs) && entry.code.toUpperCase() === normalized,
  )
}

export interface RedeemCodeSubmissionPayload {
  server: RedeemServer
  code: string
  rewards?: string
  notes?: string
  pageUrl: string
  labels: {
    site: string
    tag: string
    serverLabel: string
    serverName: string
    codeLabel: string
    rewardsLabel: string
    notesLabel: string
  }
}

export function formatRedeemCodeSubmissionMessage(payload: RedeemCodeSubmissionPayload): string {
  const normalizedCode = normalizeRedeemCodeInput(payload.code)
  const trimmedRewards = payload.rewards?.trim() ?? ''
  const trimmedNotes = payload.notes?.trim() ?? ''
  const lines = [
    `[petit-planet] ${payload.labels.site} · codes/submission (${payload.labels.tag})`,
    payload.pageUrl,
    `${payload.labels.serverLabel}: ${payload.labels.serverName} (${payload.server})`,
    `${payload.labels.codeLabel}: ${normalizedCode}`,
  ]
  if (trimmedRewards) lines.push(`${payload.labels.rewardsLabel}: ${trimmedRewards}`)
  if (trimmedNotes) lines.push(`${payload.labels.notesLabel}: ${trimmedNotes}`)
  return lines.join('\n')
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
