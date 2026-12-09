import raw from './flower-data.json'
import names from './locales/flower-names.zh-CN.json'

export type Cross = { result: string; parents: [string, string] }
export const flowers = new Map(Object.entries(names).map(([key, value]) => ['flower-' + key, value]))
export const crosses = raw.map(([id, a, b]): Cross => ({
  result: 'flower-' + id, parents: ['flower-' + a, 'flower-' + b],
}))
export const parentsOf = (id: string) => crosses.filter(cross => cross.result === id)
export const offspringOf = (id: string) => crosses.filter(cross => cross.parents.includes(id))

// One timeline per combination of compatible parent routes, prerequisites first.
export function timelines(id: string, choices = crosses): Cross[][] {
  function expand(target: string, plan: Cross[], path: Set<string>): Cross[][] {
    if (path.has(target)) throw new Error('Cyclic flower ancestry: ' + target)
    const ways = choices.filter(c => c.result === target)
    if (!ways.length || plan.some(c => c.result === target)) return [plan]
    const seen = new Set(path).add(target)
    return ways.flatMap(c => expand(c.parents[0], plan, seen)
      .flatMap(first => expand(c.parents[1], first, seen)).map(done => [...done, c]))
  }
  return expand(id, [], new Set()).filter(plan => plan.length)
}
