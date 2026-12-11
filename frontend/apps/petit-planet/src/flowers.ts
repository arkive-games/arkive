import raw from './flower-data.json'
import names from './locales/flower-names.zh-CN.json'
import namesEn from './locales/flower-names.en-US.json'
import aliases from './locales/flower-search-aliases.json'

export type Cross = { result: string; parents: [string, string] }
export type FlowerInfo = (typeof names)[keyof typeof names] & { nameEn: string }
export const flowers = new Map<string, FlowerInfo>(
  Object.entries(names).map(([key, value]) => [
    'flower-' + key,
    { ...value, nameEn: namesEn[key as keyof typeof namesEn] },
  ]),
)
// Species labels and alternate botanical names for search and en-US headers.
const speciesAliases = new Map(Object.entries(aliases))
export const flowerAliases = (species: string): readonly string[] => speciesAliases.get(species) ?? []

export function flowerName(id: string, language: 'zh-CN' | 'en-US'): string {
  const info = flowers.get(id)
  if (!info) return id
  return language === 'en-US' ? info.nameEn : info.name
}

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

export interface FlowerFamilyMember {
  id: string
  name: string
  nameEn: string
  species: string
  method: string
}

export interface FlowerFamilyGroup {
  species: string
  members: FlowerFamilyMember[]
  crosses: Cross[]
}

// Verified species grouping preserving all 95 cultivars; unillustrated non-codex Zinnia trails illustrated families.
const speciesOrder = [
  '百合', '雏菊', '月季', '向日葵', '帝王花', '朱顶红', '矮牵牛',
  '小丽花', '风铃草', '美人蕉', '百子莲', '冰凌花', '紫罗兰', '大花马齿苋', '百日菊',
]

export const flowerFamilies: FlowerFamilyGroup[] = (() => {
  const map = new Map<string, FlowerFamilyMember[]>()
  for (const [id, info] of flowers) {
    const member: FlowerFamilyMember = { id, name: info.name, nameEn: info.nameEn, species: info.species, method: info.method }
    const list = map.get(info.species)
    if (list) list.push(member)
    else map.set(info.species, [member])
  }
  const orderedSpecies = [
    ...speciesOrder.filter(sp => map.has(sp)),
    ...[...map.keys()].filter(sp => !speciesOrder.includes(sp)),
  ]
  return orderedSpecies.map(species => {
    const members = map.get(species)!
    const memberIds = new Set(members.map(m => m.id))
    return {
      species,
      members,
      crosses: crosses.filter(c => memberIds.has(c.result)),
    }
  })
})()

export function flowerSpeciesLabel(species: string, language: 'zh-CN' | 'en-US') {
  if (language === 'zh-CN') return species
  return flowerAliases(species)[0] ?? species
}

// One timeline per combination of compatible parent routes, prerequisites first.
// Cyclic ancestry branches are pruned safely instead of throwing during render.
export function timelines(id: string, choices = crosses): Cross[][] {
  function expand(target: string, plan: Cross[], path: Set<string>): Cross[][] {
    if (path.has(target)) return []
    const ways = choices.filter(c => c.result === target)
    if (!ways.length || plan.some(c => c.result === target)) return [plan]
    const seen = new Set(path).add(target)
    return ways.flatMap(c => expand(c.parents[0], plan, seen)
      .flatMap(first => expand(c.parents[1], first, seen)).map(done => [...done, c]))
  }
  return expand(id, [], new Set()).filter(plan => plan.length)
}
