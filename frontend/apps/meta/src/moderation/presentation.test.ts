import { describe, expect, it } from 'vitest'
import copy from '../contentModerationLocale.json'
import type { ContentUnit } from './model'
import {
  getUrgencyInfo,
  localizeAuditAction,
  localizeSourceContext,
  localizeUnitTitle,
  resolveAvatarFromSnapshot,
  resolveRowSummary,
  resolveRowThumbnail,
} from './presentation'

const zh = (key: string, options?: Record<string, string | number>) => {
  let text = (copy['zh-CN'] as Record<string, string>)[key] ?? key
  if (options) {
    for (const [name, value] of Object.entries(options)) {
      text = text.replace(`{{${name}}}`, String(value))
    }
  }
  return text
}

const baseUnit = (overrides: Partial<ContentUnit> = {}): ContentUnit => ({
  id: 'u1',
  revision: '1',
  type: 'profile',
  state: 'pending',
  author: {
    id: 'a1',
    name: 'Test traveler',
    tier: 'new',
    emailVerified: true,
    accountAgeHours: 100,
    qualifyingApprovals: 1,
    cleanHistory: true,
  },
  games: [],
  context: 'users',
  submittedAt: new Date(Date.now() - 50 * 3600000).toISOString(),
  reviewReason: 'new',
  candidate: { title: 'Public avatar update', body: '', media: [] },
  canReview: true,
  canAwardCredit: false,
  audit: [],
  ...overrides,
})

describe('moderation presentation helpers', () => {
  it('localizes known system titles and source tables while preserving user-authored text verbatim', () => {
    const preset = baseUnit({ candidate: { title: 'Preset avatar update', body: '', media: [] } })
    expect(localizeUnitTitle(preset, zh)).toBe(copy['zh-CN'].systemTitlePresetAvatar)
    expect(localizeSourceContext('users', zh)).toBe(copy['zh-CN'].sourceUsers)
    expect(localizeAuditAction('approve', zh)).toBe(copy['zh-CN'].actionApprove)

    const userPost = baseUnit({ type: 'forum', context: 'forum_posts', candidate: { title: 'My Original Post Title', body: 'Keep original body', media: [] } })
    expect(localizeUnitTitle(userPost, zh)).toBe('My Original Post Title')
    expect(resolveRowSummary(userPost, zh)).toBe('Keep original body')
    expect(localizeUnitTitle({ ...userPost, candidate: { ...userPost.candidate, title: 'Public avatar update' } }, zh)).toBe('Public avatar update')
  })

  it('resolves preset avatars, reset avatars, and missing custom upload URLs without substituting current avatar', () => {
    const protectedUnit = baseUnit({ candidate: { title: 'Public avatar update', body: '', fields: [{ label: 'privateAvatar', value: 'true' }], media: [] } })
    expect(resolveRowSummary(protectedUnit, zh)).toBe(copy['zh-CN'].privateAvatarSummary)
    expect(resolveRowThumbnail(protectedUnit)).toEqual({ kind: 'icon', type: 'profile' })
    const preset = resolveAvatarFromSnapshot({
      title: 'Preset avatar update',
      body: '',
      fields: [{ label: 'avatarKey', value: 'avatars/presets/female-ocean-ranger.png' }],
      media: [],
    })
    expect(preset).toMatchObject({ kind: 'resolved', source: 'preset', presetId: 'female-ocean-ranger' })

    const missing = resolveAvatarFromSnapshot({
      title: 'Public avatar update',
      body: '',
      fields: [{ label: 'avatarKey', value: 'avatars/u/10999/digest-key.webp' }],
      media: [],
    })
    expect(missing).toEqual({ kind: 'missingUrl', objectKey: 'avatars/u/10999/digest-key.webp' })

    const reset = resolveAvatarFromSnapshot({
      title: 'Reset avatar',
      body: '',
      fields: [{ label: 'avatarKey', value: '' }],
      media: [],
    })
    expect(reset).toEqual({ kind: 'reset' })
    expect(resolveAvatarFromSnapshot({ title: 'Public avatar update', body: '', fields: [{ label: 'avatarKey', value: '' }], media: [] }).kind).toBe('missingUrl')

    const thumb = resolveRowThumbnail(baseUnit({
      candidate: { title: 'Preset avatar update', body: '', fields: [{ label: 'avatarKey', value: 'avatars/presets/male-tide-navigator.png' }], media: [] },
    }))
    expect(thumb).toMatchObject({ kind: 'image', isAvatar: true })
  })

  it('computes overdue, target, and normal urgency thresholds accurately', () => {
    const now = Date.parse('2026-12-18T12:00:00Z')
    expect(getUrgencyInfo('2026-12-16T00:00:00Z', now)).toEqual({ level: 'overdue', hours: 60 })
    expect(getUrgencyInfo('2026-12-17T06:00:00Z', now)).toEqual({ level: 'target', hours: 30 })
    expect(getUrgencyInfo('2026-12-18T08:00:00Z', now)).toEqual({ level: 'normal', hours: 4 })
  })
})
