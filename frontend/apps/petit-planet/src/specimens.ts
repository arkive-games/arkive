import records from './plant-specimens.json'
import flowerGrades from './flower-grades.json'
import zh from './locales/zh-CN.json'
import en from './locales/en-US.json'
import type { Language } from './data'

export interface CropStage {
  kind: 'seed' | 'seedling1' | 'seedling2' | 'seedling3' | 'mature'
  image: string
}

export interface SpecimenDrop {
  key: string
  route?: string
}

export interface PlantSpecimen {
  id: number
  route: string
  kind: 'crop' | 'scenery' | 'forage'
  subtype?: 'tree' | 'shrub'
  obtain?: 'shovelPlant' | 'gather'
  family?: string
  slot?: number
  number?: string
  grade?: 'white' | 'blue' | 'purple' | 'gold'
  score?: number
  origin?: string
  days?: number
  harvests?: number
  image?: string
  stages?: CropStage[]
  drops?: SpecimenDrop[]
  descZh?: string
  descEn?: string
  source?: string
}

export const plantCategories = ['crop', 'flowers', 'scenery', 'forage'] as const
export type PlantCategory = typeof plantCategories[number]
export const isPlantCategory = (value: string | undefined): value is PlantCategory =>
  plantCategories.includes(value as PlantCategory)

export const specimens: PlantSpecimen[] = records as PlantSpecimen[]
export const specimenByRoute = new Map(specimens.map(item => [item.route, item]))
export const additionalSpecimens = specimens.filter(item => item.route.startsWith('specimen-'))
export const cropSpecimens = specimens.filter(item => item.kind === 'crop')

export interface CropFamilyGroup {
  key: string
  origin: string
  days: number
  harvests: number
  members: PlantSpecimen[]
}

export const cropFamilies: CropFamilyGroup[] = (() => {
  const map = new Map<string, PlantSpecimen[]>()
  for (const item of cropSpecimens) {
    if (!item.family) continue
    const list = map.get(item.family)
    if (list) list.push(item)
    else map.set(item.family, [item])
  }
  return [...map.entries()].map(([key, members]) => {
    const sorted = [...members].sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0))
    const first = sorted[0]
    return {
      key,
      origin: first.origin ?? 'allregions',
      days: first.days ?? 1,
      harvests: first.harvests ?? 1,
      members: sorted,
    }
  })
})()

export const cropFamilyByKey = new Map(cropFamilies.map(group => [group.key, group]))
export const cropOrigins = [...new Set(cropFamilies.map(group => group.origin))]
export const cropGrades = ['white', 'blue', 'purple', 'gold'] as const

const flowerQuality: Readonly<Record<string, string>> = flowerGrades
const names: Record<Language, Readonly<Record<string, string>>> = {
  'en-US': en.specimenNames,
  'zh-CN': zh.specimenNames,
}
export const specimenName = (id: number, language: Language) => names[language][id]
const dropNames: Record<Language, Readonly<Record<string, string>>> = {
  'en-US': en.plantDrops,
  'zh-CN': zh.plantDrops,
}
export const specimenDropName = (key: string, language: Language) => dropNames[language][key] ?? key
export const specimenImage = (route: string) => specimenByRoute.get(route)?.image ?? ''
export const specimenDescription = (specimen: PlantSpecimen, language: Language) =>
  language === 'zh-CN' ? specimen.descZh : specimen.descEn
export const plantQuality = (route: string) => specimenByRoute.get(route)?.grade ?? flowerQuality[route]
