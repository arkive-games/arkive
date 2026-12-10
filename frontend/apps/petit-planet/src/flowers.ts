import raw from './flower-data.json'
import names from './locales/flower-names.zh-CN.json'
import aliases from './locales/flower-search-aliases.json'

export type Cross = { result: string; parents: [string, string] }
export const flowers = new Map(Object.entries(names).map(([key, value]) => ['flower-' + key, value]))
// Common species names are search terms, not translations of individual cultivars.
const speciesAliases = new Map(Object.entries(aliases))
export const flowerAliases = (species: string): readonly string[] => speciesAliases.get(species) ?? []

// Only IDs with individually verified local artwork belong here.
const illustratedIds = [
  50194, 50196, 50198, 50200, 50202, 50204, 50206, 50208, 50210, 50212, 50214, 50216,
  50303, 50305, 50307, 52000, 52003, 52006, 52009, 52012, 52015, 52018, 52021, 52024,
  52027, 52030, 52033, 52036, 52039, 52042, 52045, 52048, 52051, 52054, 52057, 52060,
  52063, 52066, 52069, 52072, 52075, 52078, 56000, 56001, 56002, 56003, 56004, 56005,
  56006, 56007, 56008, 56009, 56010, 56011, 56012, 56013, 56014, 56015, 56016, 56017,
  56018, 56019, 56020, 56021, 56022, 56023, 56024, 56025, 56026, 56027, 56028, 56029,
  56030, 56031, 56032, 56033, 56034, 56035, 56036, 56037, 56038, 56039, 56040, 56041,
  56042, 56043, 56044, 56045, 56046, 56047, 56048, 56049, 56050,
]
export const flowerArt: ReadonlyMap<string, string> = new Map(illustratedIds.map(id =>
  [`flower-${id}`, `/assets/flowers/flower-${id}.webp`]))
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
