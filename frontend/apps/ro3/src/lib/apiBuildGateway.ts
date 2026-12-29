import { ApiError, createApiClient, type ApiClient } from '@gamemap/api-core'
import { CORE_API_PREFIX, createLocalTokenStorage } from '@gamemap/auth'
import { AUTH_CONFIG } from './auth'
import {
  BuildFailure,
  pendingBuildGateway,
  type BuildGateway,
  type BuildPage,
  type BuildQuery,
  type CloudBuild,
} from './buildGateway'

function mapBuildError(error: unknown): never {
  if (error instanceof BuildFailure) throw error
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) throw new BuildFailure('unauthorized')
    if (error.status === 409) throw new BuildFailure('conflict')
    if (error.status === 404) throw new BuildFailure('notFound')
    if (error.status === 502 || error.status === 503 || error.status === 504) throw new BuildFailure('unavailable')
  }
  throw new BuildFailure('failed')
}

/** The ro3 module sits beside core under the same API prefix. */
export function ro3BaseUrl(coreBaseUrl: string): string {
  const base = coreBaseUrl.replace(/\/+$/, '')
  const modulePrefix = CORE_API_PREFIX.replace(/\/core$/, '/ro3')
  return base.endsWith(CORE_API_PREFIX) ? base.slice(0, -CORE_API_PREFIX.length) + modulePrefix : base
}

export function createApiBuildGateway(client: ApiClient): BuildGateway {
  const http = client.axios
  const path = (id: string) => `/builds/${encodeURIComponent(id)}`
  return {
    available: true,
    list: async (query: BuildQuery) => {
      try {
        const res = await http.get<BuildPage>('/builds', {
          params: {
            collection: query.collection,
            search: query.search,
            root: query.root,
            branch: query.branch,
            page: query.page,
            pageSize: query.pageSize,
          },
        })
        const page = res.data
        if (!Array.isArray(page?.items) || !Number.isSafeInteger(page.total) || page.total < page.items.length) {
          throw new BuildFailure('failed')
        }
        return page
      } catch (error) {
        return mapBuildError(error)
      }
    },
    getPublic: async (id: string) => {
      try {
        return (await http.get<CloudBuild>(path(id))).data
      } catch (error) {
        return mapBuildError(error)
      }
    },
    save: async ({ id, revision, requestId, data }) => {
      try {
        if (id) {
          return (await http.patch<CloudBuild>(path(id), { revision, data })).data
        }
        return (await http.post<CloudBuild>('/builds', { requestId, data })).data
      } catch (error) {
        return mapBuildError(error)
      }
    },
    publish: async (id: string, revision: number) => {
      try {
        return (await http.post<CloudBuild>(`${path(id)}/publish`, { revision })).data
      } catch (error) {
        return mapBuildError(error)
      }
    },
    unpublish: async (id: string, revision: number) => {
      try {
        return (await http.post<CloudBuild>(`${path(id)}/unpublish`, { revision })).data
      } catch (error) {
        return mapBuildError(error)
      }
    },
    remove: async (id: string, revision: number) => {
      try {
        await http.delete(path(id), { params: { revision } })
      } catch (error) {
        return mapBuildError(error)
      }
    },
    favorite: async (id: string, enabled: boolean) => {
      try {
        if (enabled) await http.put(`${path(id)}/favorite`)
        else await http.delete(`${path(id)}/favorite`)
      } catch (error) {
        return mapBuildError(error)
      }
    },
  }
}

let sharedGateway: BuildGateway | null = null

/** Production RO3 build gateway when API auth is configured; unavailable fallback otherwise. */
export function defaultBuildGateway(): BuildGateway {
  if (!AUTH_CONFIG.enabled) return pendingBuildGateway
  if (!sharedGateway) {
    sharedGateway = createApiBuildGateway(createApiClient({
      baseUrl: ro3BaseUrl(AUTH_CONFIG.baseUrl),
      transport: AUTH_CONFIG.transport,
      ...(AUTH_CONFIG.transport === 'bearer' ? { storage: createLocalTokenStorage() } : {}),
    }))
  }
  return sharedGateway
}
