import { hrefForKey } from './navigation'
import { PROFESSION_LINES } from './professionCatalog'

export interface ProfessionTarget {
  line: string
  route: string
}

export function professionHref({ line, route }: ProfessionTarget) {
  return hrefForKey('wiki-skills') + '?' + new URLSearchParams({ line, route })
}

export function readProfessionTarget(search: string): ProfessionTarget | undefined {
  const params = new URLSearchParams(search)
  const lines = params.getAll('line')
  const routes = params.getAll('route')
  if (lines.length !== 1 || routes.length > 1) return
  const line = PROFESSION_LINES.find(candidate => candidate.id === lines[0])
  if (!line) return
  const route = line.routes.find(candidate => candidate.id === routes[0]) ?? line.routes[0]
  return { line: line.id, route: route.id }
}

// A manual tab change edits the current entry instead of adding a back step.
export function replaceProfessionTarget(target: ProfessionTarget) {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('line') && !url.searchParams.has('route')) return
  url.searchParams.set('line', target.line)
  url.searchParams.set('route', target.route)
  window.history.replaceState(window.history.state, '', url)
}
