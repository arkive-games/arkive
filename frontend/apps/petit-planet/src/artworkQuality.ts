import { recipes, type DishQuality, type Recipe, type Section } from './data'
import { creatureById } from './creatures'

// Opt in only when the stored finished-dish grade agrees with the same
// numeric cooking record in the archived notebook (see RECIPE-AUDIT.md).
const confirmed: Record<DishQuality, ReadonlySet<string>> = {
  white: new Set([]),
  blue: new Set([
    'porkEgg', 'fruitSeafood', 'floralMilk', 'pineappleJuice', 'dish2110105', 'dish2110107',
    'dish2110109', 'dish2110119', 'dish2110302', 'dish2110303', 'dish2110304', 'dish2110305',
    'dish2110311', 'dish2110312', 'dish2110315', 'dish2110316', 'dish2110317', 'dish2110506',
    'dish2110064', 'dish2110070', 'dish2110071', 'dish2110072', 'dish2110073', 'dish2110080',
    'dish2110111', 'dish2110118', 'dish2110314', 'dish2110318', 'dish2110324', 'dish2110325',
    'dish2110335', 'dish2110340', 'dish2140010', 'dish2140013',
  ]),
  purple: new Set([
    'slushie', 'seasonsSoup', 'carrotStew', 'fruitNoodles', 'seafoodNoodles', 'fruitFish',
    'grainMilk', 'donut', 'carapulcra', 'cloudCookies', 'mushroomBbq', 'citrusBun',
    'crimsonBun', 'campFish', 'dish2110025', 'dish2110031', 'dish2110035', 'dish2110040',
    'dish2110043', 'dish2110044', 'dish2110045', 'dish2110052', 'dish2110053', 'dish2110054',
    'dish2110061', 'dish2110101', 'dish2110106', 'dish2110301', 'dish2110307', 'dish2110308',
    'dish2110309', 'dish2110313', 'dish2110319', 'dish2110320', 'dish2110336', 'dish2110500',
    'dish2110502', 'dish2110048', 'dish2110060', 'dish2110066', 'dish2110078', 'dish2110079',
    'dish2110090', 'dish2110092', 'dish2110095', 'dish2110098', 'dish2110099', 'dish2110110',
    'dish2110113', 'dish2110115', 'dish2110300', 'dish2110327', 'dish2140011', 'dish2140014',
  ]),
  gold: new Set([
    'dish2110038', 'dish2110047', 'dish2110055', 'dish2110063', 'dish2110084', 'dish2110334',
    'dish2110508', 'dish2110050', 'dish2110051', 'dish2110067', 'dish2110081', 'dish2110082',
    'dish2110083', 'dish2110085', 'dish2110086', 'dish2110087', 'dish2110088', 'dish2110089',
    'dish2110116', 'dish2110117', 'dish2110306', 'dish2110310', 'dish2110328', 'dish2110329',
    'dish2110330', 'dish2110331', 'dish2110332', 'dish2110333', 'dish2140012', 'dish2140015',
    'dish2140020', 'dish2140021', 'dish2140022', 'dish2140023', 'dish2140024', 'dish2140025',
    'dish2140026', 'dish2140027',
  ]),
}

export function recipeArtworkQuality(recipe: Recipe) {
  const grade = recipe.dishQuality
  return grade && confirmed[grade].has(recipe.key) ? grade : undefined
}

export function draftArtworkQuality(section: Section, target: string) {
  if (section === 'creatures') return creatureById.get(target)?.quality
  if (section !== 'recipes') return undefined
  const recipe = recipes.find(entry => entry.id === target)
  return recipe && recipeArtworkQuality(recipe)
}
