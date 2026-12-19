import {
  decideModerationCase,
  decideModerationTrust,
  decideModerationUnit,
  getModerationAvatarPreview,
  getModerationAttachment,
  listModerationCases,
  listModerationTrust,
  listModerationUnits,
  result,
  type ApiClient,
  type AuditEntry,
  type AuthorSummary,
  type Case,
  type TrustRecord as ApiTrustRecord,
  type Unit,
} from '@gamemap/api-core'
import type {
  ContentSnapshot,
  ContentState,
  ContentType,
  ModerationGateway,
  QueueQuery,
  ReviewAudit,
  ReviewAuthor,
  ReviewCase,
  ReviewReason,
  TrustRecord,
} from './model'

type Client = ApiClient['client']

const requestTimeout = 20_000

// The SDK normalizes absent data to {}. Verify the wire envelope before that
// normalization so a blank response cannot acknowledge a whole-unit decision.
const writeOptions = {
  timeout: requestTimeout,
  transformResponse(raw: unknown, _headers: unknown, status?: number) {
    let body = raw
    if (typeof raw === 'string') {
      try { body = JSON.parse(raw) as unknown } catch { /* Preserve non-JSON HTTP errors. */ }
    }
    if (status !== undefined && status >= 200 && status < 300) {
      if (!body || typeof body !== 'object' || !('errorCode' in body) || !('data' in body) ||
        (body.errorCode === 'Success' && (status !== 200 || !body.data || typeof body.data !== 'object' || Array.isArray(body.data)))) {
        throw new Error('Invalid moderation decision envelope')
      }
    }
    return body
  },
}

function asMedia(value: unknown, privateCount?: unknown) {
  if (privateCount !== undefined) {
    if (!Number.isInteger(privateCount) || !Array.isArray(value) || value.length !== privateCount || value.length > 9) throw new Error('Invalid private attachment count')
    const ids = new Set<string>()
    return value.map((item: unknown) => {
      if (!item || typeof item !== 'object' || !('id' in item) || typeof item.id !== 'string' ||
          !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(item.id) || ids.has(item.id)) throw new Error('Invalid private attachment')
      ids.add(item.id)
      return { id: item.id, url: '', alt: 'Submitted image', kind: 'image' as const, privateFile: true }
    })
  }
  if (value == null) return []
  if (!Array.isArray(value)) throw new Error('Invalid moderation media list')
  return value.flatMap((item, index) => {
    if (typeof item === 'string') return [{ id: `${index}`, url: item, alt: 'Submitted media' }]
    if (!item || typeof item !== 'object') throw new Error('Invalid moderation attachment')
    const record = item as Record<string, unknown>
    if (typeof record.url !== 'string' || !record.url.trim()) throw new Error('Missing moderation attachment URL')
    return [{ id: String(index), url: record.url, alt: typeof record.alt === 'string' ? record.alt : 'Submitted media', kind: record.kind === 'video' ? 'video' as const : 'image' as const }]
  })
}

function asFields(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  return Object.entries(value as Record<string, unknown>).map(([label, item]) => ({
    label,
    value: typeof item === 'string' ? item : JSON.stringify(item),
  }))
}

function pageEntries<T>(page: { count: number; results: T[] | null }) {
  if (!Number.isSafeInteger(page.count) || page.count < 0 || !Array.isArray(page.results)) throw new Error('Invalid moderation page')
  return page.results
}

function asSnapshot(value: unknown, profile: boolean): ContentSnapshot | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  const title = typeof record.title === 'string' ? record.title : ''
  const body = typeof record.body === 'string' ? record.body : ''
  const media = asMedia(record.media)
  const fields = asFields(record.fields ?? (profile && ('avatarKey' in record || 'name' in record) ? record : undefined))
  if (!title && !body && !media.length && !fields?.length) return undefined
  return { title, body, media, fields }
}

function mapAuthor(author: AuthorSummary): ReviewAuthor {
  const tier = (['new', 'trusted', 'restricted'] as const).includes(author.tier as 'new')
    ? author.tier as 'new' | 'trusted' | 'restricted'
    : 'new'
  return {
    id: author.id,
    name: author.name,
    tier,
    emailVerified: author.emailVerified,
    accountAgeHours: author.accountAgeHours,
    qualifyingApprovals: author.qualifyingApprovals,
    cleanHistory: author.cleanHistory,
  }
}

function mapAudit(rows: AuditEntry[] | null | undefined): ReviewAudit[] {
  return (rows ?? []).map(entry => ({
    actor: entry.actor,
    at: entry.at,
    action: entry.action,
    reason: entry.reason,
  }))
}

function mapUnit(unit: Unit) {
  const contentType = (['map', 'forum', 'profile', 'build'] as const).includes(unit.contentType as ContentType)
    ? unit.contentType as ContentType
    : 'map'
  const state = (['pending', 'published', 'rejected', 'hidden'] as const).includes(unit.state as ContentState)
    ? unit.state as ContentState
    : 'pending'
  const exclusion = (['self', 'profile', 'revision', 'duplicate'] as const).includes(unit.creditExclusion as 'self')
    ? unit.creditExclusion as 'self' | 'profile' | 'revision' | 'duplicate'
    : undefined
  return {
    id: unit.id,
    revision: String(unit.revision),
    type: contentType,
    state,
    author: mapAuthor(unit.author),
    games: unit.game ? [unit.game] : [],
    context: unit.sourceTable,
    submittedAt: unit.submittedAt,
    reviewReason: unit.reviewReason as ReviewReason,
    candidate: {
      title: unit.candidate.title,
      body: unit.candidate.body,
      fields: asFields(unit.candidate.fields),
      media: asMedia(unit.candidate.media, (unit.candidate.fields as Record<string, unknown> | null)?.privateAttachmentCount),
    },
    previousPublic: asSnapshot(unit.previousPublic, contentType === 'profile'),
    canReview: state === unit.state && contentType === unit.contentType && unit.policyVersion === '1.0.0',
    canAwardCredit: unit.canAwardCredit,
    creditExclusion: exclusion,
    audit: mapAudit(unit.audit),
  }
}

function mapCase(item: Case): ReviewCase {
  return {
    id: item.id,
    revision: String(item.revision),
    kind: item.kind,
    state: item.state,
    createdAt: item.createdAt,
    reason: item.reason,
    evidence: item.evidence,
    originalDecision: item.originalDecision
      ? {
          action: item.originalDecision.action,
          reason: item.originalDecision.reason,
          at: item.originalDecision.at,
          appealDeadline: item.originalDecision.appealDeadline,
        }
      : undefined,
    resolution: item.resolution
      ? {
          actor: item.resolution.actor,
          at: item.resolution.at,
          reason: item.resolution.reason,
        }
      : undefined,
    content: mapUnit(item.content),
    canDecide: item.canDecide,
  }
}

function mapTrust(item: ApiTrustRecord): TrustRecord {
  const allowedActions = (item.allowedActions ?? []).filter(
    (action): action is 'grant' | 'restrict' | 'restore' =>
      action === 'grant' || action === 'restrict' || action === 'restore',
  )
  return {
    id: item.id,
    revision: String(item.revision),
    author: mapAuthor(item.author),
    ordinaryViolations: item.ordinaryViolations,
    seriousViolations: item.seriousViolations,
    holdReason: item.holdReason,
    recoveryAt: item.recoveryAt,
    allowedActions,
    audit: mapAudit(item.audit),
  }
}

export function createModerationGateway(client: Client, games: string[] = [], siteAdministrator = false): ModerationGateway {
  return {
    policyVersion: '1.0.0',
    scope: { siteAdministrator, games },
    readAttachment: async (unit, file, signal) => {
      const { data } = await getModerationAttachment({ client, path: { id: unit.id, revision: Number(unit.revision), file }, signal,
        responseType: 'blob', timeout: requestTimeout, throwOnError: true })
      const blob: unknown = data
      if (!(blob instanceof Blob) || !blob.size || blob.size > 2 * 1024 * 1024 || !/^image\/(png|jpeg|gif|webp)$/.test(blob.type)) throw new Error('Invalid review attachment')
      return blob
    },
    readAvatar: async (unit, signal) => {
      if (!siteAdministrator) throw new Error('Site administrator required')
      const { data } = await getModerationAvatarPreview({
        client, path: { id: unit.id, revision: Number(unit.revision) }, signal,
        responseType: 'blob', timeout: requestTimeout, throwOnError: true,
      })
      const blob: unknown = data
      if (!(blob instanceof Blob) || !blob.size || !/^image\/(png|jpeg|gif|webp)$/.test(blob.type)) {
        throw new Error('Invalid candidate image response')
      }
      return blob
    },
    list: async (query: QueueQuery) => {
      if (query.section === 'reports' || query.section === 'appeals') {
        const response = await result(listModerationCases({
          timeout: requestTimeout,
          client,
          throwOnError: true,
          query: {
            kind: query.section,
            caseState: query.caseState,
            type: query.type === 'all' ? '' : query.type,
            game: query.game === 'all' ? '' : query.game,
            page: query.page,
            pageSize: query.pageSize,
          },
        }))
        return {
          count: response.count,
          entries: pageEntries(response).map(item => ({ kind: 'case' as const, value: mapCase(item) })),
        }
      }
      if (query.section === 'trust') {
        const response = await result(listModerationTrust({
          timeout: requestTimeout,
          client,
          throwOnError: true,
          query: { page: query.page, pageSize: query.pageSize },
        }))
        return {
          count: response.count,
          entries: pageEntries(response).map(item => ({ kind: 'trust' as const, value: mapTrust(item) })),
        }
      }
      const load = async (state: ContentState, page: number) => {
        const response = await result(listModerationUnits({
          timeout: requestTimeout, client, throwOnError: true,
          query: {
            type: query.type === 'all' ? '' : query.type,
            game: query.game === 'all' ? '' : query.game,
            state, page, pageSize: query.pageSize,
          },
        }))
        const entries = pageEntries(response).map(unit => {
          if (unit.state !== state) throw new Error('Unexpected moderation state')
          const value = mapUnit(unit)
          if (query.section === 'history') value.canReview = false
          return { kind: 'content' as const, value }
        })
        return { count: response.count, entries }
      }
      if (query.section === 'pending') return load('pending', query.page)
      if (query.state === 'pending') throw new Error('Pending content is not decision history')
      if (query.state !== 'all') return load(query.state, query.page)

      // Go filters and counts each disjoint state before LIMIT/OFFSET. The
      // combined view uses state order, then the server's oldest-first order.
      const states = ['published', 'rejected', 'hidden'] as const
      const first = await Promise.all(states.map(state => load(state, 1)))
      const size = query.pageSize, offset = (query.page - 1) * size
      let count = 0
      const windows = first.map(async (group, i) => {
        const start = Math.max(0, offset - count)
        const end = Math.min(group.count, offset + size - count)
        count += group.count
        if (start >= end) return []
        const firstPage = Math.floor(start / size) + 1
        const lastPage = Math.ceil(end / size)
        const pages = await Promise.all(Array.from({ length: lastPage - firstPage + 1 }, (_, n) =>
          firstPage + n === 1 ? group : load(states[i], firstPage + n)))
        if (pages.some(page => page.count !== group.count)) throw new Error('Decision history changed during paging')
        const entries = pages.flatMap(page => page.entries).slice(start % size, start % size + end - start)
        if (entries.length !== end - start) throw new Error('Incomplete decision history page')
        return entries
      })
      return { count, entries: (await Promise.all(windows)).flat() }
    },
    decideContent: async decision => {
      const receipt = await result(decideModerationUnit({
        ...writeOptions,
        client,
        throwOnError: true,
        path: { id: decision.id },
        body: {
          expectedRevision: Number(decision.expectedRevision),
          decision: decision.decision,
          classification: decision.classification,
          qualificationCredit: decision.qualificationCredit,
          reason: decision.reason,
          evidence: decision.evidence,
        },
      }))
      if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt) || Object.keys(receipt).length) throw new Error('Invalid moderation receipt')
    },
    decideCase: async decision => {
      const receipt = await result(decideModerationCase({
        ...writeOptions,
        client,
        throwOnError: true,
        path: { id: decision.id },
        body: {
          expectedRevision: Number(decision.expectedRevision),
          outcome: decision.outcome,
          ...(decision.reviewedContentRevision ? { reviewedContentRevision: Number(decision.reviewedContentRevision) } : {}),
          reason: decision.reason,
        },
      }))
      if (receipt?.id !== decision.id || receipt.revision !== Number(decision.expectedRevision) + 1 || receipt.state !== decision.outcome) throw new Error('Invalid case receipt')
    },
    decideTrust: async decision => {
      const receipt = await result(decideModerationTrust({
        ...writeOptions,
        client,
        throwOnError: true,
        path: { id: decision.id },
        body: {
          expectedRevision: Number(decision.expectedRevision),
          action: decision.action,
          reason: decision.reason,
        },
      }))
      if (receipt?.id !== decision.id || receipt.revision !== Number(decision.expectedRevision) + 1) throw new Error('Invalid trust receipt')
    },
  }
}
