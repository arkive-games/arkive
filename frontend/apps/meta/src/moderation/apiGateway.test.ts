import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createModerationGateway } from './apiGateway'

const mocks = vi.hoisted(() => ({
  listModerationUnits: vi.fn(),
  decideModerationUnit: vi.fn(),
  listModerationCases: vi.fn(),
  decideModerationCase: vi.fn(),
  listModerationTrust: vi.fn(),
  decideModerationTrust: vi.fn(),
}))

vi.mock('@gamemap/api-core', () => ({
  ...mocks,
  result: (value: unknown) => value,
}))

const sampleUnit = {
  id: 'unit-1',
  authorId: 'user-1',
  contentType: 'forum',
  sourceTable: 'forum_posts',
  sourceId: 'post-1',
  game: 'palworld',
  revision: 2,
  state: 'rejected',
  reviewReason: 'new',
  candidate: { title: 'Guide', body: 'Body text', fields: {}, media: [] },
  policyVersion: '1.0.0',
  submittedAt: '2026-12-10T00:00:00Z',
  author: {
    id: 'user-1',
    name: 'Alice',
    tier: 'new',
    emailVerified: true,
    accountAgeHours: 80,
    qualifyingApprovals: 1,
    cleanHistory: true,
  },
  canAwardCredit: false,
  creditExclusion: 'revision',
  audit: [{ actor: 'Mod', at: '2026-12-10T01:00:00Z', action: 'reject', reason: 'Needs source' }],
}

describe('createModerationGateway', () => {
  beforeEach(() => vi.clearAllMocks())

  it('pages the union of decided states without counting or returning pending units', async () => {
    const sizes: Record<string, number> = { pending: 41, published: 3, rejected: 38, hidden: 2 }
    mocks.listModerationUnits.mockImplementation(async ({ query }) => {
      const { state, page, pageSize } = query
      expect(state).not.toBe('all')
      const units = Array.from({ length: sizes[state] }, (_, i) => ({ ...sampleUnit, id: state + i, state }))
      return { count: units.length, results: units.slice((page - 1) * pageSize, page * pageSize) }
    })
    const gateway = createModerationGateway({} as never)
    const query = { section: 'history', type: 'all', game: 'all', state: 'all', caseState: 'open', pageSize: 20, order: 'oldest' } as const
    const pages = await Promise.all([1, 2, 3, 4].map(page => gateway.list({ ...query, page })))
    expect(pages.map(page => page.count)).toEqual([43, 43, 43, 43])
    expect(pages.map(page => page.entries.length)).toEqual([20, 20, 3, 0])
    const units = pages.flatMap(page => page.entries)
    expect(units.every(entry => entry.kind === 'content' && entry.value.state !== 'pending' && !entry.value.canReview)).toBe(true)
    expect(new Set(units.map(entry => entry.value.id)).size).toBe(43)
    expect(units[40].value.id).toBe('rejected37')
    sizes.published = sizes.rejected = sizes.hidden = 0
    await expect(gateway.list({ ...query, page: 1 })).resolves.toEqual({ entries: [], count: 0 })
    mocks.listModerationUnits.mockResolvedValue({ count: 1, results: [{ ...sampleUnit, state: 'pending' }] })
    await expect(gateway.list({ ...query, page: 1 })).rejects.toThrow('Unexpected moderation state')
  })

  it('requires a nonempty success envelope before the SDK normalizes an absent payload', async () => {
    mocks.decideModerationUnit.mockResolvedValue({})
    const gateway = createModerationGateway({} as never, [], true)
    await gateway.decideContent({ id: 'local', expectedRevision: '1', decision: 'reject', classification: 'quality', reason: 'Incomplete', evidence: '', qualificationCredit: false })
    const { transformResponse, timeout } = mocks.decideModerationUnit.mock.calls[0][0]
    expect(timeout).toBeGreaterThan(0)
    for (const raw of ['', '{}', 'null', '<html/>', '{"errorCode":"Success","data":null}']) {
      expect(() => transformResponse(raw, {}, 200)).toThrow()
    }
    expect(transformResponse('{"errorCode":"Success","data":{}}', {}, 200)).toEqual({ errorCode: 'Success', data: {} })
  })

  it('rejects a receipt for another account or a different case outcome', async () => {
    const gateway = createModerationGateway({} as never, [], true)
    mocks.decideModerationTrust.mockResolvedValue({ id: 'other', revision: 4 })
    mocks.decideModerationCase.mockResolvedValue({ id: 'case', state: 'dismissed', revision: 2 })
    await expect(gateway.decideTrust({ id: 'local', expectedRevision: '3', action: 'grant', reason: 'Reviewed' })).rejects.toThrow()
    await expect(gateway.decideCase({ id: 'case', expectedRevision: '1', outcome: 'upheld', reason: 'Reviewed' })).rejects.toThrow()
  })

  it('lists scoped appeal cases and maps original decisions and audit trails', async () => {
    mocks.listModerationCases.mockResolvedValue({
      count: 1,
      results: [{
        id: 'case-1',
        revision: 1,
        kind: 'appeals',
        state: 'open',
        createdAt: '2026-12-10T02:00:00Z',
        reason: 'Source added',
        evidence: 'Official link',
        originalDecision: { action: 'reject', reason: 'Needs source', at: '2026-12-10T01:00:00Z', appealDeadline: '2026-12-24T01:00:00Z' },
        content: sampleUnit,
        canDecide: true,
      }],
    })
    const client = {} as never
    const gateway = createModerationGateway(client, ['palworld'], false)
    const res = await gateway.list({
      section: 'appeals', type: 'forum', game: 'palworld', state: 'all', caseState: 'open', page: 1, pageSize: 20, order: 'oldest',
    })
    expect(mocks.listModerationCases).toHaveBeenCalledWith(expect.objectContaining({
      query: { kind: 'appeals', caseState: 'open', type: 'forum', game: 'palworld', page: 1, pageSize: 20 },
    }))
    expect(res.count).toBe(1)
    expect(res.entries[0]).toMatchObject({
      kind: 'case',
      value: {
        id: 'case-1',
        revision: '1',
        kind: 'appeals',
        canDecide: true,
        content: { id: 'unit-1', canAwardCredit: false, creditExclusion: 'revision' },
      },
    })
  })

  it('submits revision-checked case and trust decisions', async () => {
    mocks.decideModerationCase.mockResolvedValue({ id: 'case-1', revision: 2, state: 'overturned' })
    mocks.decideModerationTrust.mockResolvedValue({ id: 'user-1', revision: 4 })
    mocks.listModerationTrust.mockResolvedValue({
      count: 1,
      results: [{
        id: 'user-1',
        revision: 3,
        author: sampleUnit.author,
        ordinaryViolations: 0,
        seriousViolations: 0,
        allowedActions: ['grant', 'restrict'],
        audit: [],
      }],
    })
    const gateway = createModerationGateway({} as never, [], true)
    const trust = await gateway.list({
      section: 'trust', type: 'all', game: 'all', state: 'all', caseState: 'open', page: 1, pageSize: 20, order: 'oldest',
    })
    expect(trust.entries[0]).toMatchObject({ kind: 'trust', value: { id: 'user-1', revision: '3', allowedActions: ['grant', 'restrict'] } })

    await gateway.decideCase({ id: 'case-1', expectedRevision: '1', outcome: 'overturned', reason: 'Verified link' })
    expect(mocks.decideModerationCase).toHaveBeenCalledWith(expect.objectContaining({
      path: { id: 'case-1' },
      body: { expectedRevision: 1, outcome: 'overturned', reason: 'Verified link' },
    }))

    await gateway.decideTrust({ id: 'user-1', expectedRevision: '3', action: 'grant', reason: 'Trusted contributor' })
    expect(mocks.decideModerationTrust).toHaveBeenCalledWith(expect.objectContaining({
      path: { id: 'user-1' },
      body: { expectedRevision: 3, action: 'grant', reason: 'Trusted contributor' },
    }))
  })
})
