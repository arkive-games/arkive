import { AVATAR_PRESETS } from '../avatarPresets'
import { CONTENT_POLICY, type ContentSnapshot, type ContentType, type ContentUnit } from './model'

type Translate = (key: string, options?: Record<string, string | number>) => string

const SYSTEM_TITLE_KEYS: Record<string, string> = {
  'Public avatar update': 'systemTitlePublicAvatar',
  'Preset avatar update': 'systemTitlePresetAvatar',
  'Reset avatar': 'systemTitleResetAvatar',
  'Public profile update': 'systemTitlePublicProfile',
}

const SOURCE_CONTEXT_KEYS: Record<string, string> = {
  users: 'sourceUsers',
  marker_comments: 'sourceMarkerComments',
  marker_images: 'sourceMarkerImages',
  forum_posts: 'sourceForumPosts',
  forum_comments: 'sourceForumComments',
  tool_outputs: 'sourceToolOutputs',
}

const FIELD_LABEL_KEYS: Record<string, string> = {
  avatarKey: 'fieldAvatarKey',
  avatarUrl: 'fieldAvatarUrl',
  name: 'fieldName',
  gameIds: 'fieldGameIds',
  tags: 'fieldTags',
  topic: 'fieldTopic',
  videoUrl: 'fieldVideoUrl',
  rootId: 'fieldRootId',
  branchId: 'fieldBranchId',
  revision: 'fieldRevision',
}

const AUDIT_ACTION_KEYS: Record<string, string> = {
  approve: 'actionApprove',
  reject: 'actionReject',
  hide: 'actionHide',
  grant: 'actionGrant',
  restrict: 'actionRestrict',
  restore: 'actionRestore',
  overturn: 'actionOverturn',
}

const PRESET_MAP = new Map<string, { id: string; src: string }>(
  AVATAR_PRESETS.map(item => [item.id, item]),
)

export function localizeUnitTitle(unit: ContentUnit, m: Translate): string {
  const raw = unit.candidate.title.trim()
  if (unit.type === 'profile' && unit.context === 'users' && Object.hasOwn(SYSTEM_TITLE_KEYS, raw)) return m(SYSTEM_TITLE_KEYS[raw])
  if (raw) return unit.candidate.title
  return localizeSourceContext(unit.context, m)
}

export function localizeSourceContext(context: string, m: Translate): string {
  const key = SOURCE_CONTEXT_KEYS[context.trim()]
  return Object.hasOwn(SOURCE_CONTEXT_KEYS, context.trim()) ? m(key) : context
}

export function localizeFieldLabel(label: string, m: Translate): string {
  const key = FIELD_LABEL_KEYS[label]
  return Object.hasOwn(FIELD_LABEL_KEYS, label) ? m(key) : label
}

export function localizeAuditAction(action: string, m: Translate): string {
  const key = AUDIT_ACTION_KEYS[action.trim().toLowerCase()]
  return Object.hasOwn(AUDIT_ACTION_KEYS, action.trim().toLowerCase()) ? m(key) : action
}

export function matchPresetAvatar(rawKey: string): { id: string; src: string } | null {
  const trimmed = rawKey.trim()
  if (!trimmed) return null
  if (PRESET_MAP.has(trimmed)) return PRESET_MAP.get(trimmed) ?? null
  const match = /^avatars\/presets\/([a-z0-9-]+)\.png$/.exec(trimmed)
  if (match && PRESET_MAP.has(match[1])) return PRESET_MAP.get(match[1]) ?? null
  return null
}

function isAccessibleUrl(value: string): boolean {
  return /^(?:https?:\/\/|\/|data:image\/|blob:)/i.test(value.trim())
}

export type ResolvedAvatarState =
  | { kind: 'resolved'; url: string; source: 'media' | 'preset' | 'url'; presetId?: string; objectKey?: string }
  | { kind: 'reset' }
  | { kind: 'missingUrl'; objectKey: string }
  | { kind: 'none' }

export function resolveAvatarFromSnapshot(snapshot: ContentSnapshot | undefined): ResolvedAvatarState {
  if (!snapshot) return { kind: 'none' }
  const fieldMap = new Map((snapshot.fields ?? []).map(f => [f.label, f.value]))
  const rawAvatarKey = fieldMap.get('avatarKey')
  const rawAvatarUrl = fieldMap.get('avatarUrl') ?? fieldMap.get('url')

  const firstImage = snapshot.media.find(item => item.kind !== 'video')
  if (firstImage && firstImage.url) {
    return {
      kind: 'resolved',
      url: firstImage.url,
      source: 'media',
      objectKey: rawAvatarKey || undefined,
    }
  }
  if (rawAvatarUrl && isAccessibleUrl(rawAvatarUrl)) {
    return {
      kind: 'resolved',
      url: rawAvatarUrl,
      source: 'url',
      objectKey: rawAvatarKey || undefined,
    }
  }
  if (rawAvatarKey !== undefined) {
    const trimmed = rawAvatarKey.trim()
    if (!trimmed) return rawAvatarKey === '' && (snapshot.title === 'Reset avatar' || !snapshot.title)
      ? { kind: 'reset' }
      : { kind: 'missingUrl', objectKey: rawAvatarKey }
    const preset = matchPresetAvatar(trimmed)
    if (preset) {
      return { kind: 'resolved', url: preset.src, source: 'preset', presetId: preset.id, objectKey: trimmed }
    }
    if (isAccessibleUrl(trimmed)) {
      return { kind: 'resolved', url: trimmed, source: 'url', objectKey: trimmed }
    }
    return { kind: 'missingUrl', objectKey: trimmed }
  }
  if (['Public avatar update', 'Preset avatar update', 'Reset avatar'].includes(snapshot.title) || rawAvatarUrl !== undefined) {
    return { kind: 'missingUrl', objectKey: rawAvatarUrl ?? '' }
  }
  return { kind: 'none' }
}

export type RowThumbnail =
  | { kind: 'image'; url: string; count: number; isAvatar: boolean }
  | { kind: 'missingUrl'; objectKey: string }
  | { kind: 'reset' }
  | { kind: 'icon'; type: ContentType }

export function resolveRowThumbnail(unit: ContentUnit): RowThumbnail {
  if (unit.candidate.fields?.some(f => f.label === 'privateAvatar' && f.value === 'true')) {
    return { kind: 'icon', type: unit.type }
  }
  if (unit.type === 'profile') {
    const avatar = resolveAvatarFromSnapshot(unit.candidate)
    if (avatar.kind === 'resolved') return { kind: 'image', url: avatar.url, count: 1, isAvatar: true }
    if (avatar.kind === 'missingUrl') return { kind: 'missingUrl', objectKey: avatar.objectKey }
    if (avatar.kind === 'reset') return { kind: 'reset' }
  }
  const firstMedia = unit.candidate.media[0]
  if (firstMedia && firstMedia.kind !== 'video') {
    return { kind: 'image', url: firstMedia.url, count: unit.candidate.media.length, isAvatar: false }
  }
  return { kind: 'icon', type: unit.type }
}

export function resolveRowSummary(unit: ContentUnit, m: Translate): string {
  const body = unit.candidate.body.trim()
  if (body) return body
  if (unit.type === 'profile') {
    if (unit.candidate.fields?.some(f => f.label === 'privateAvatar' && f.value === 'true')) return m('privateAvatarSummary')
    if (unit.state !== 'pending' && unit.candidate.title === 'Public avatar update') return m('customAvatarSummary')
    const avatar = resolveAvatarFromSnapshot(unit.candidate)
    if (avatar.kind === 'resolved') {
      if (avatar.source === 'preset' && avatar.presetId) return m('presetAvatarSummary', { id: avatar.presetId })
      return m('customAvatarSummary')
    }
    if (avatar.kind === 'reset') return m('resetAvatarSummary')
    if (avatar.kind === 'missingUrl') return m('missingAvatarUrlTitle')
    const nameField = unit.candidate.fields?.find(f => f.label === 'name')
    if (nameField?.value) return m('profileNameSummary', { name: nameField.value })
  }
  if (unit.candidate.fields?.length) {
    return unit.candidate.fields
      .slice(0, 2)
      .map(f => `${localizeFieldLabel(f.label, m)}: ${f.value}`)
      .join(' · ')
  }
  if (unit.candidate.media.length) return m('imageCount', { count: unit.candidate.media.length })
  return localizeSourceContext(unit.context, m)
}

export interface UrgencyInfo {
  level: 'overdue' | 'target' | 'normal'
  hours: number
}

export function getUrgencyInfo(dateIso: string | undefined, now: number): UrgencyInfo {
  if (!dateIso) return { level: 'normal', hours: 0 }
  const ms = Math.max(0, now - new Date(dateIso).getTime())
  const hours = Math.floor(ms / 3600000)
  if (ms > CONTENT_POLICY.overdueHours * 3600000) return { level: 'overdue', hours }
  if (ms > CONTENT_POLICY.reviewTargetHours * 3600000) return { level: 'target', hours }
  return { level: 'normal', hours }
}
