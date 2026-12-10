import zh from './locales/zh-CN.json'
import en from './locales/en-US.json'

type FormKind = 'mixed' | 'same'
type Crop = 'carrot' | 'wheat' | 'rice' | 'corn'
interface Form { kind: FormKind; item: number; observation?: number }
interface CropProfile { recipe: 'carrot-stew' | 'grain-milk'; forms: Form[] }

// Recipe slots list eligible forms. A catalog match is not evidence of a harvest.
const profiles = new Map<Crop, CropProfile>([
  ['carrot', { recipe: 'carrot-stew', forms: [
    { kind: 'mixed', item: 120139, observation: 80150152 }, { kind: 'same', item: 120140 },
  ] }],
  ['wheat', { recipe: 'grain-milk', forms: [
    { kind: 'mixed', item: 30216, observation: 80146907 }, { kind: 'same', item: 30217, observation: 80150152 },
  ] }],
  ['rice', { recipe: 'grain-milk', forms: [
    { kind: 'mixed', item: 120028, observation: 80158224 }, { kind: 'same', item: 120029, observation: 80150152 },
  ] }],
  ['corn', { recipe: 'grain-milk', forms: [
    { kind: 'mixed', item: 120097 }, { kind: 'same', item: 120098, observation: 80152442 },
  ] }],
])

export const cropProfile = (id: string) => profiles.get(id as Crop)
export const cropsForRecipe = (id: string) => [...profiles].filter(([, p]) => p.recipe === id).map(([key]) => key)
export function cropLabels(id: string, language: 'zh-CN' | 'en-US') {
  const profile = cropProfile(id)
  if (!profile) return []
  const locale = language === 'zh-CN' ? zh : en
  return profile.forms.map(f => locale.cropForms[f.kind].replace('{{name}}', locale.names[id as Crop].toLocaleLowerCase(language)))
}
