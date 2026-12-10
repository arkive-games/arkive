import evidence from './dish-evidence.json'
import { recipes, type Recipe, type Section } from './data'
import { creatureById } from './creatures'
import { plantQuality } from './specimens'

const sources: Readonly<Record<string, { id: number; tier?: string }>> = evidence
export function recipeArtworkQuality(recipe: Recipe) {
  return recipe.dishQuality === sources[recipe.key]?.tier ? recipe.dishQuality : undefined
}

export function draftArtworkQuality(section: Section, target: string) {
  if (section === 'creatures') return creatureById.get(target)?.quality
  if (section === 'plants') return plantQuality(target)
  if (section !== 'recipes') return undefined
  const recipe = recipes.find(entry => entry.id === target)
  return recipe && recipeArtworkQuality(recipe)
}
