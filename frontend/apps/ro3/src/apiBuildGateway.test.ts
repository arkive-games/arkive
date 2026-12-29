import { describe, expect, it, vi } from 'vitest'
import { ApiError, type ApiClient } from '@gamemap/api-core'
import { createApiBuildGateway, ro3BaseUrl } from './lib/apiBuildGateway'
import { buildPayload, type CloudBuild } from './lib/buildGateway'
import { emptyPlanner } from './lib/plannerModel'

function mockClient() {
  const axios = {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  }
  return { axios } as unknown as ApiClient & { axios: typeof axios }
}

const sampleBuild: CloudBuild = {
  id: 'abc1234567',
  revision: 1,
  publishedRevision: null,
  pendingRevision: 1,
  publicationState: 'pending',
  editable: true,
  favorited: false,
  data: buildPayload({ ...emptyPlanner(), title: 'Spear Knight', jobId: 1400, branchId: 131 }),
}

describe('RO3 API build gateway', () => {
  it.each([null, {}, { items: [], total: -1 }, { items: null, total: 0 }])('rejects malformed list responses instead of rendering empty success: %j', async data => {
    const client = mockClient()
    client.axios.get.mockResolvedValueOnce({ data })
    await expect(createApiBuildGateway(client).list({ collection: 'public', search: '', root: 0, branch: 0, page: 1, pageSize: 20 })).rejects.toThrow()
  })

  it('resolves the ro3 module URL beside core', () => {
    expect(ro3BaseUrl('https://api.arkive.games/api/v1/core')).toBe('https://api.arkive.games/api/v1/ro3')
    expect(ro3BaseUrl('http://localhost:19000/api/v1/core/')).toBe('http://localhost:19000/api/v1/ro3')
  })

  it('calls list, getPublic, create/update, publish, unpublish, delete and favorite endpoints', async () => {
    const client = mockClient()
    const gw = createApiBuildGateway(client)
    expect(gw.available).toBe(true)

    client.axios.get.mockResolvedValueOnce({ data: { items: [sampleBuild], total: 1 } })
    const page = await gw.list({ collection: 'public', search: 'Spear', root: 1100, branch: 131, page: 1, pageSize: 20 })
    expect(page.total).toBe(1)
    expect(client.axios.get).toHaveBeenCalledWith('/builds', {
      params: { collection: 'public', search: 'Spear', root: 1100, branch: 131, page: 1, pageSize: 20 },
    })

    client.axios.get.mockResolvedValueOnce({ data: { ...sampleBuild, editable: false, publishedRevision: 1, publicationState: 'published' } })
    const pub = await gw.getPublic(sampleBuild.id)
    expect(pub.editable).toBe(false)

    client.axios.post.mockResolvedValueOnce({ data: sampleBuild })
    await gw.save({ requestId: 'req-1', data: sampleBuild.data })
    expect(client.axios.post).toHaveBeenCalledWith('/builds', { requestId: 'req-1', data: sampleBuild.data })

    client.axios.patch.mockResolvedValueOnce({ data: { ...sampleBuild, revision: 2 } })
    await gw.save({ id: sampleBuild.id, revision: 1, requestId: 'ignored', data: sampleBuild.data })
    expect(client.axios.patch).toHaveBeenCalledWith(`/builds/${sampleBuild.id}`, { revision: 1, data: sampleBuild.data })

    client.axios.post.mockResolvedValueOnce({ data: sampleBuild })
    const published = await gw.publish(sampleBuild.id, 2)
    expect(published.publicationState).toBe('pending')
    expect(client.axios.post).toHaveBeenCalledWith(`/builds/${sampleBuild.id}/publish`, { revision: 2 })

    client.axios.post.mockResolvedValueOnce({ data: { ...sampleBuild, publishedRevision: null, publicationState: 'private' } })
    await gw.unpublish(sampleBuild.id, 2)
    expect(client.axios.post).toHaveBeenCalledWith(`/builds/${sampleBuild.id}/unpublish`, { revision: 2 })

    client.axios.delete.mockResolvedValueOnce({ data: null })
    await gw.remove(sampleBuild.id, 3)
    expect(client.axios.delete).toHaveBeenCalledWith(`/builds/${sampleBuild.id}`, { params: { revision: 3 } })

    client.axios.put.mockResolvedValueOnce({ data: null })
    await gw.favorite(sampleBuild.id, true)
    expect(client.axios.put).toHaveBeenCalledWith(`/builds/${sampleBuild.id}/favorite`)

    client.axios.delete.mockResolvedValueOnce({ data: null })
    await gw.favorite(sampleBuild.id, false)
    expect(client.axios.delete).toHaveBeenCalledWith(`/builds/${sampleBuild.id}/favorite`)
  })

  it('maps HTTP errors into typed BuildFailure codes', async () => {
    const client = mockClient()
    const gw = createApiBuildGateway(client)

    client.axios.get.mockRejectedValueOnce(new ApiError('UnauthorizedError', 'expired', 401))
    await expect(gw.getPublic('x')).rejects.toMatchObject({ code: 'unauthorized' })

    client.axios.patch.mockRejectedValueOnce(new ApiError('BuildRevisionConflictError', 'stale', 409))
    await expect(gw.save({ id: 'x', revision: 1, requestId: 'r', data: sampleBuild.data })).rejects.toMatchObject({ code: 'conflict' })

    client.axios.get.mockRejectedValueOnce(new ApiError('NotFoundError', 'missing', 404))
    await expect(gw.getPublic('x')).rejects.toMatchObject({ code: 'notFound' })

    client.axios.get.mockRejectedValueOnce(new ApiError('StorageUnavailableError', 'down', 503))
    await expect(gw.getPublic('x')).rejects.toMatchObject({ code: 'unavailable' })
  })
})
