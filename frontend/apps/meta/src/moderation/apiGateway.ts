import {
  decideModerationCase,
  decideModerationTrust,
  decideModerationUnit,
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

function asMedia(value: unknown) {
  if (!Array.isArray(value)) return []
  return value.flatMap((item, index) => {
    if (typeof item === 'string') return [{ id: `${index}`, url: item, alt: 'Submitted media' }]
    if (!item || typeof item !== 'object') return []
    const record = item as Record<string, unknown>
    return typeof record.url === 'string'
      ? [{ id: String(record.id ?? index), url: record.url, alt: typeof record.alt === 'string' ? record.alt : 'Submitted media', kind: record.kind === 'video' ? 'video' as const : 'image' as const }]
      : []
  })
}

function asFields(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  return Object.entries(value as Record<string, unknown>).map(([label, item]) => ({
    label,
    value: typeof item === 'string' ? item : JSON.stringify(item),
  }))
}

function asSnapshot(value: unknown): ContentSnapshot | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  const title = typeof record.title === 'string' ? record.title : ''
  const body = typeof record.body === 'string' ? record.body : ''
  const media = asMedia(record.media)
  const fields = asFields(record.fields)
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
      media: asMedia(unit.candidate.media),
    },
    previousPublic: asSnapshot(unit.previousPublic),
    canReview: true,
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
    list: async (query: QueueQuery) => {
      if (query.section === 'reports' || query.section === 'appeals') {
        const response = await result(listModerationCases({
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
          entries: (response.results ?? []).map(item => ({ kind: 'case' as const, value: mapCase(item) })),
        }
      }
      if (query.section === 'trust') {
        const response = await result(listModerationTrust({
          client,
          throwOnError: true,
          query: { page: query.page, pageSize: query.pageSize },
        }))
        return {
          count: response.count,
          entries: (response.results ?? []).map(item => ({ kind: 'trust' as const, value: mapTrust(item) })),
        }
      }
      const response = await result(listModerationUnits({
        client,
        throwOnError: true,
        query: {
          type: query.type === 'all' ? '' : query.type,
          game: query.game === 'all' ? '' : query.game,
          state: query.section === 'pending' ? 'pending' : query.state,
          page: query.page,
          pageSize: query.pageSize,
        },
      }))
      return {
        count: response.count,
        entries: (response.results ?? []).map(unit => ({ kind: 'content' as const, value: mapUnit(unit) })),
      }
    },
    decideContent: async decision => {
      await result(decideModerationUnit({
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
    },
    decideCase: async decision => {
      await result(decideModerationCase({
        client,
        throwOnError: true,
        path: { id: decision.id },
        body: {
          expectedRevision: Number(decision.expectedRevision),
          outcome: decision.outcome,
          reason: decision.reason,
        },
      }))
    },
    decideTrust: async decision => {
      await result(decideModerationTrust({
        client,
        throwOnError: true,
        path: { id: decision.id },
        body: {
          expectedRevision: Number(decision.expectedRevision),
          action: decision.action,
          reason: decision.reason,
        },
      }))
    },
  }
}
