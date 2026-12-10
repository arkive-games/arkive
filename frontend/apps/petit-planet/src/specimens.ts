import records from './plant-specimens.json'
import flowerGrades from './flower-grades.json'
import zh from './locales/zh-CN.json'
import en from './locales/en-US.json'
import type { Language } from './data'

export const specimenByRoute = new Map(records.map(item => [item.route, item]))
export const additionalSpecimens = records.filter(item => item.route.startsWith('specimen-'))
const flowerQuality: Readonly<Record<string, string>> = flowerGrades
const names: Record<Language, Readonly<Record<string, string>>> = {
  'en-US': en.specimenNames, 'zh-CN': zh.specimenNames,
}
export const specimenName = (id: number, language: Language) => names[language][id]
export const plantQuality = (route: string) => specimenByRoute.get(route)?.grade ?? flowerQuality[route]
