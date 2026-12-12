import { fuzzyFilter, type SearchFieldInput } from '@gamemap/ui'
import zh from './locales/zh-CN.json'
import { flowerAliases, flowerArt, flowerName, flowers } from './flowers'
import { additionalSpecimens, isPlantCategory, specimenByRoute, specimenDropName, specimenImage, specimenName } from './specimens'
import en from './locales/en-US.json'
import { locals, localId } from './locals'
import { cropLabels, cropProfile } from './cropForms'
import { crewPortraits, ingredientIcons, neighborPortraits, recipeIcons } from './artwork'
import { creatures, matchesConditions, term, type Conditions, type Creature } from './creatures'

export const languages = ['zh-CN', 'en-US'] as const
export type Language = typeof languages[number]
export type Catalog = 'neighbors' | 'recipes'
export type Section = Catalog | 'plants' | 'creatures'
export type DraftSection = Section | 'ingredients'
export { creatures }
export type { Creature }
type Name = keyof typeof zh.names
type Kind = keyof typeof zh.kinds
export const catalogText = { 'zh-CN': zh, 'en-US': en }
type Gift = { key: Name; kind: Kind; recipe?: string }
export type EncounterZone = 'taffehT31' | 'hexiaH83' | 'hexiaH84'
export interface Neighbor { id: string; key: keyof typeof zh.profiles; birthday: [number, number]; encounterZone?: EncounterZone; gifts: Gift[] }
type Tag = keyof typeof zh.prefTags
interface PreferenceNotes { positive: Tag[]; negative: Tag[]; avoid?: Gift[] }
export const preferenceNotes: Record<Neighbor['key'], PreferenceNotes> = {
  yunguo: { positive: ['farm','green','red','bamboo','fertilizer'], negative: ['black','plastic'] },
  isaki: { positive: ['yellow','beetles','wood','outdoors'], negative: ['fish','classic'] },
  duojielang: { positive: ['red','orange','woven','bbq','headwear'], negative: ['beetles','metal'] },
  maman: { positive: ['black','white','slippers','hasFruit'], negative: [],
    avoid: [{ key: 'pepper', kind: 'produce' }, { key: 'recycleBin', kind: 'furniture' }] },
  msafiri: { positive: ['brown','woven','bbq'], negative: ['bathtub','drink'],
    avoid: [{ key: 'rainbowSalad', kind: 'dishes', recipe: 'rainbow-salad' }] },
  tika: { positive: ['yarn','blue','flowers','green','treeFruit','wood'], negative: ['metal'],
    avoid: [{ key: 'weeds', kind: 'materials' }] },
  harpeno: { positive: ['multicolor','wood','glasses','stew'], negative: ['glass'],
    avoid: [{ key: 'laptop', kind: 'furniture' }] },
  medowlyn: { positive: ['white','blue','plush','dress','flowers'], negative: ['metal','marine'] },
  heyu: { positive: ['white','black','dessert','bathtub','waterscape'], negative: ['hasFish','hasSeafood'] },
  rebella: { positive: ['green','teal','stone','fridge','meat'], negative: ['vegetarian','plastic','classic'] },
}
type Quality = keyof typeof zh.quality
export type DishQuality = 'blue' | 'purple' | 'gold'
export type RecipeDifficulty = keyof typeof zh.difficulties
export type RecipeEffect = keyof typeof zh.recipeEffects
export type RecipeSort = keyof typeof zh.sorts
export const recipeCategories = ['stirFry', 'stew', 'bbq', 'soup', 'dessert', 'drink', 'fried', 'main', 'miracle', 'snowfall'] as const
export type RecipeCategory = typeof recipeCategories[number]
export type BaseRecipeCategory = Exclude<RecipeCategory, 'miracle' | 'snowfall'>
export interface RecipeFilters {
  cookware?: Recipe['cookware'] | ''
  difficulty?: RecipeDifficulty | ''
  hasEffect?: boolean
  sort?: RecipeSort
}
export interface Recipe {
  id: string
  key: keyof typeof recipeIcons
  kind: RecipeCategory
  miracleKind?: BaseRecipeCategory
  ingredients: Name[]
  cookware: 'pot' | 'blender' | 'oven' | 'any'
  difficulty?: RecipeDifficulty
  dishQuality?: DishQuality
  stamina?: number
  effect?: RecipeEffect
  quality?: Partial<Record<number, Quality>>
  eventNeighbor?: Neighbor['key']
  unlock?: 'friend' | 'friendActivity' | 'banquet' | 'story' | 'miracle'
}
export interface Ingredient {
  id: keyof typeof ingredientIcons | 'corn'
  recipes: string[]
  kind: 'item' | 'group'
  plant?: 'crop' | 'forage'
  obtain?: 'farmRice'
}

export const neighbors: Neighbor[] = [
  { id: 'neighbor-yunguo', key: 'yunguo', birthday: [9, 19], gifts: [
    { key: "apple", kind: "produce" }, { key: "bamboo", kind: "materials" }, { key: "slushie", kind: "dishes", recipe: "bamboo-apple-ice" }, { key: "grandmasRice", kind: "dishes", recipe: "grandmas-rice" },
  ] },
  { id: 'neighbor-isaki', key: 'isaki', birthday: [7, 22], encounterZone: 'hexiaH83', gifts: [
    { key: "beetle", kind: "wildlife" }, { key: "doghouse", kind: "furniture" }, { key: "beetleStatue", kind: "furniture" }, { key: "beetleBun", kind: "dishes", recipe: "beetle-bun" },
  ] },
  { id: 'neighbor-duojielang', key: 'duojielang', birthday: [5, 2], encounterZone: 'hexiaH83', gifts: [
    { key: "cordycepsStew", kind: "dishes", recipe: "cordyceps-stew" }, { key: "hatCase", kind: "furniture" },
  ] },
  { id: 'neighbor-maman', key: 'maman', birthday: [2, 22], encounterZone: 'hexiaH83', gifts: [
    { key: "projector", kind: "furniture" }, { key: "woodenDummy", kind: "furniture" }, { key: "plumPile", kind: "furniture" },
  ] },
  { id: 'neighbor-msafiri', key: 'msafiri', birthday: [8, 8], encounterZone: 'taffehT31', gifts: [
    { key: "cactus", kind: "furniture" }, { key: "haystack", kind: "furniture" }, { key: "catPlush", kind: "furniture" }, { key: "orangeSneakers", kind: "clothing" }, { key: "tumbleweed", kind: "materials" },
  ] },
  { id: 'neighbor-tika', key: 'tika', birthday: [8, 16], encounterZone: 'taffehT31', gifts: [
    { key: "avocado", kind: "produce" }, { key: "catGlasses", kind: "clothing" }, { key: "donut", kind: "dishes", recipe: "fruit-doughnut" }, { key: "experimentKit", kind: "furniture" },
  ] },
  { id: 'neighbor-harpeno', key: 'harpeno', birthday: [12, 7], encounterZone: 'taffehT31', gifts: [
    { key: "charger", kind: "furniture" }, { key: "carapulcra", kind: "dishes", recipe: "carapulcra-stew" }, { key: "energyBookcase", kind: "furniture" }, { key: "launchLight", kind: "furniture" },
  ] },
  { id: 'neighbor-medowlyn', key: 'medowlyn', birthday: [7, 5], encounterZone: 'hexiaH84', gifts: [
    { key: "weeds", kind: "materials" }, { key: "cloudPlush", kind: "furniture" }, { key: "sleepRobe", kind: "clothing" }, { key: "cloudCookies", kind: "dishes", recipe: "cloud-cookies" },
  ] },
  { id: 'neighbor-heyu', key: 'heyu', birthday: [2, 15], encounterZone: 'hexiaH84', gifts: [
    { key: "stove", kind: "furniture" }, { key: "pineSeed", kind: "produce" }, { key: "calligraphy", kind: "furniture" }, { key: "disanxian", kind: "dishes", recipe: "di-san-xian" },
  ] },
  { id: 'neighbor-rebella', key: 'rebella', birthday: [2, 9], encounterZone: 'hexiaH84', gifts: [
    { key: "goldflux", kind: "materials" }, { key: "mushroomBbq", kind: "dishes", recipe: "mushroom-bbq" },
  ] },
]

export const recipes: Recipe[] = [
  { id: 'stir-fried-vegetables', key: 'stirVeg', kind: 'stirFry', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 40, effect: 'sow1', ingredients: ['vegetable', 'vegetable'] },
  { id: 'crab-shellfish-stir-fry', key: 'crabStirFry', kind: 'stirFry', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 45, ingredients: ['crab', 'shellfish'] },
  { id: "dreamy-coast-seafood-feast", key: "dish2110038", kind: "stirFry", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 170, ingredients: ["shrimp", "fish", "vegetable", "mushroom"], quality: {"0": "gold"}, effect: "lightSneak" },
  { id: "urchin-shell-steamed-egg", key: "dish2110040", kind: "stirFry", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["urchin", "crab", "egg"], quality: {"0": "purple"}, effect: "lightSneak" },
  { id: "hearty-mixed-stew", key: "dish2110043", kind: "stirFry", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["mushroom", "corn", "vegetable"], quality: {"1": "purple"}, effect: "quickTilling" },
  { id: 'fish-tomato-sauce', key: 'fishTomato', kind: 'stirFry', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 45, ingredients: ['tomato', 'freshwaterFish'] },
  { id: "dreamy-garden-s-bounty-feast", key: "dish2110047", kind: "stirFry", cookware: "pot", difficulty: "signature", dishQuality: "gold", stamina: 140, ingredients: ["shoot", "vegetable", "flower"], quality: {"1": "gold"}, effect: "quickTilling" },
  { id: 'di-san-xian', key: 'disanxian', kind: 'stirFry', cookware: 'pot', difficulty: 'special', dishQuality: 'purple', stamina: 80, effect: 'sow1', ingredients: ['eggplant', 'pepper', 'potato'], quality: { 0: 'purple' }, eventNeighbor: 'heyu', unlock: 'friend' },
  { id: 'fruit-seafood', key: 'fruitSeafood', kind: 'stirFry', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 45, ingredients: ['fruit', 'seafood'] },
  { id: 'steamed-seafood', key: 'steamedSeafood', kind: 'stew', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 45, ingredients: ['seafood', 'seafood'] },
  { id: "seabreeze-lobster-stew", key: "dish2110031", kind: "stew", cookware: "pot", difficulty: "banquet", dishQuality: "purple", stamina: 120, ingredients: ["lobster", "freshwaterFish", "shellfish", "mushroom"], quality: {"0": "purple"}, effect: "fishingPower" },
  { id: 'fruit-fish-pot', key: 'fruitFish', kind: 'stew', cookware: 'pot', difficulty: 'simple', dishQuality: 'purple', stamina: 70, effect: 'fish1', ingredients: ['fruit', 'fish'], quality: { 1: 'purple' } },
  { id: "dreamy-ruby-emerald-fish-feast", key: "dish2110050", kind: "stew", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 140, ingredients: ["freshwaterFish", "greenVegetable", "redVegetable"], quality: {"0": "gold"}, effect: "fishingPower" },
  { id: "dreamy-shellfish-seafood-platter", key: "dish2110051", kind: "stew", cookware: "oven", difficulty: "banquet", dishQuality: "gold", stamina: 170, ingredients: ["lobster", "mushroom", "crab", "shellfish"], quality: {"3": "gold"}, effect: "lightSneak" },
  { id: 'cordyceps-stew', key: 'cordycepsStew', kind: 'stew', cookware: 'pot', difficulty: 'special', dishQuality: 'purple', stamina: 80, effect: 'sow1', ingredients: ['vegetable', 'mushroom', 'shoot'], quality: { 0: 'purple' }, eventNeighbor: 'duojielang', unlock: 'friend' },
  { id: "tomato-bamboo-shoot-borscht", key: "dish2110061", kind: "stew", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["tomato", "shoot", "potato"], quality: {"0": "purple"}, effect: "quickTilling" },
  { id: "homestyle-claypot-medley", key: "dish2110064", kind: "stew", cookware: "pot", difficulty: "simple", dishQuality: "blue", stamina: 30, ingredients: ["vegOrMeat", "vegOrMeat"] },
  { id: "rare-claypot-medley", key: "dish2110066", kind: "stew", cookware: "pot", difficulty: "simple", dishQuality: "purple", stamina: 50, ingredients: ["vegOrMeat", "vegOrMeat"], quality: {"0": "purple"}, effect: "fishingPower" },
  { id: "dreamy-claypot-medley", key: "dish2110067", kind: "stew", cookware: "pot", difficulty: "simple", dishQuality: "gold", stamina: 110, ingredients: ["vegOrMeat", "vegOrMeat"], quality: {"0": "gold"}, effect: "lightSneak" },
  { id: 'carapulcra-stew', key: 'carapulcra', kind: 'stew', cookware: 'pot', difficulty: 'special', dishQuality: 'purple', stamina: 90, effect: 'till2', ingredients: ['meat', 'grain'], quality: { 0: 'purple' }, eventNeighbor: 'harpeno', unlock: 'friend' },
  { id: 'carrot-stew', key: 'carrotStew', kind: 'stew', cookware: 'pot', difficulty: 'simple', dishQuality: 'purple', stamina: 50, effect: 'chop1', ingredients: ['carrot', 'meat'], quality: { 0: 'purple' } },
  { id: "dreamy-chili-garlic-crab-pot", key: "dish2110089", kind: "stew", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 190, ingredients: ["garlic", "pepper", "meat", "crab"], quality: {"3": "gold"}, effect: "lightSneak" },
  { id: "spicy-lobster-soup", key: "dish2110502", kind: "stew", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 90, ingredients: ["fruit", "pepper", "lobster"], quality: {"2": "purple"}, effect: "lightSneak" },
  { id: "fruit-crusted-baked-fish", key: "dish2110300", kind: "bbq", cookware: "oven", difficulty: "simple", dishQuality: "purple", stamina: 70, ingredients: ["fruit", "fish"], quality: {"1": "purple"}, effect: "fishingPower" },
  { id: "seared-seafood-platter", key: "dish2110301", kind: "bbq", cookware: "oven", difficulty: "signature", dishQuality: "purple", stamina: 80, ingredients: ["saltwaterFish", "shrimp", "shellfish"], quality: {"0": "purple"}, effect: "fishingPower" },
  { id: "pineapple-fish-skewers", key: "dish2110302", kind: "bbq", cookware: "oven", difficulty: "simple", dishQuality: "blue", stamina: 45, ingredients: ["fish", "pineapple"] },
  { id: "grilled-fish-veggies", key: "dish2110305", kind: "bbq", cookware: "oven", difficulty: "simple", dishQuality: "blue", stamina: 45, ingredients: ["freshwaterFish", "vegetable"] },
  { id: "dreamy-grilled-shrimp-with-fruit", key: "dish2110306", kind: "bbq", cookware: "oven", difficulty: "banquet", dishQuality: "gold", stamina: 140, ingredients: ["fruit", "shrimp", "shrimp"], quality: {"0": "gold"}, effect: "lightSneak" },
  { id: "seaside-skewers", key: "dish2110307", kind: "bbq", cookware: "oven", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["seafood", "fruit", "meat"], quality: {"0": "purple"}, effect: "lightSneak" },
  { id: "dreamy-miracle-garlic-lobster", key: "dish2110310", kind: "bbq", cookware: "oven", difficulty: "signature", dishQuality: "gold", stamina: 140, ingredients: ["lobster", "vegetable", "garlic"], quality: {"0": "gold"}, effect: "lightSneak" },
  { id: "sizzling-mixed-fruit-skewers", key: "dish2110311", kind: "bbq", cookware: "oven", difficulty: "simple", dishQuality: "blue", stamina: 30, ingredients: ["fruit", "fruit"] },
  { id: "mushroom-fruit-veggie-skewers", key: "dish2110314", kind: "bbq", cookware: "oven", difficulty: "signature", dishQuality: "blue", stamina: 40, ingredients: ["mushroom", "vegetable", "fruit"] },
  { id: "seasonal-veggie-bbq-party", key: "dish2110320", kind: "bbq", cookware: "oven", difficulty: "banquet", dishQuality: "purple", stamina: 100, ingredients: ["potato", "tomato", "carrot", "cucumber"], quality: {"0": "purple", "1": "purple", "2": "purple", "3": "purple"}, effect: "quickTilling" },
  { id: 'campfire-grilled-fish', key: 'campFish', kind: 'bbq', cookware: 'oven', difficulty: 'special', dishQuality: 'purple', stamina: 90, effect: 'fish2', ingredients: ['fish', 'fish'], quality: { 0: 'purple' }, unlock: 'friend', eventNeighbor: 'msafiri' },
  { id: "dreamy-minced-garlic-seafood-platter", key: "dish2110333", kind: "bbq", cookware: "oven", difficulty: "banquet", dishQuality: "gold", stamina: 170, ingredients: ["lobster", "seafood", "crab", "garlic"], quality: {"3": "gold"}, effect: "lightSneak" },
  { id: "homestyle-mixed-grill", key: "dish2140013", kind: "bbq", cookware: "oven", difficulty: "simple", dishQuality: "blue", stamina: 30, ingredients: ["vegOrMeat", "vegOrMeat"] },
  { id: "rare-mixed-grill", key: "dish2140014", kind: "bbq", cookware: "oven", difficulty: "simple", dishQuality: "purple", stamina: 50, ingredients: ["vegOrMeat", "vegOrMeat"], quality: {"0": "purple"}, effect: "fishingPower" },
  { id: "dreamy-mixed-grill", key: "dish2140015", kind: "bbq", cookware: "oven", difficulty: "simple", dishQuality: "gold", stamina: 110, ingredients: ["vegOrMeat", "vegOrMeat"], quality: {"0": "gold"}, effect: "quickTilling" },
  { id: 'seasonal-fish-soup', key: 'fishSoup', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 40, ingredients: ['fish', 'fish'] },
  { id: 'tomato-lobster-soup', key: 'tomatoLobster', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 40, effect: 'sow1', ingredients: ['tomato', 'lobster'] },
  { id: 'fish-shrimp-soup', key: 'fishShrimpSoup', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 40, ingredients: ['saltwaterFish', 'shrimp'] },
  { id: 'mushroom-fish-broth', key: 'mushroomBroth', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 40, ingredients: ['mushroom', 'fish'] },
  { id: "simmered-fish-and-bamboo-soup", key: "dish2110052", kind: "soup", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 80, ingredients: ["shoot", "vegetable", "fish"], quality: {"2": "purple"}, effect: "fishingPower" },
  { id: "rare-crab-spring-bamboo-broth", key: "dish2110054", kind: "soup", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 80, ingredients: ["crab", "shoot", "shoot"], quality: {"0": "purple"}, effect: "mightyStrike" },
  { id: 'mushroom-soup', key: 'mushroomSoup', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 30, ingredients: ['mushroom', 'mushroom'] },
  { id: 'sea-urchin-lobster-bisque', key: 'lobsterBisque', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 40, ingredients: ['urchin', 'lobster'] },
  { id: "dreamy-carrot-borscht", key: "dish2110082", kind: "soup", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 170, ingredients: ["potato", "tomato", "meat", "carrot"], quality: {"3": "gold"}, effect: "quickTilling" },
  { id: "chakalaka-clam-chowder", key: "dish2110090", kind: "soup", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 80, ingredients: ["pepper", "vegetable", "shellfish"], quality: {"2": "purple"}, effect: "quickTilling" },
  { id: 'pork-egg-custard', key: 'porkEgg', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 35, ingredients: ['meat', 'egg'] },
  { id: "mille-feuille-cabbage-pot", key: "dish2110095", kind: "soup", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 60, ingredients: ["cabbage", "meat", "garlic"], quality: {"0": "purple"}, effect: "quickTilling" },
  { id: 'four-seasons-soup', key: 'seasonsSoup', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'purple', stamina: 50, effect: 'till1', ingredients: ['fruit', 'vegetable'], quality: { 0: 'purple' } },
  { id: "floral-melon-pie", key: "dish2110048", kind: "dessert", cookware: "oven", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["melon", "wheat", "flower"], quality: {"0": "purple"}, effect: "powerSow" },
  { id: 'bamboo-apple-ice', key: 'slushie', kind: 'dessert', cookware: 'pot', difficulty: 'special', dishQuality: 'purple', stamina: 60, effect: 'chop1', ingredients: ['shoot', 'fruit'], quality: { 1: 'purple' }, eventNeighbor: 'yunguo', unlock: 'friend' },
  { id: 'beetle-bun', key: 'beetleBun', kind: 'dessert', cookware: 'oven', difficulty: 'special', stamina: 80, dishQuality: 'purple', ingredients: ['rice', 'fruit'], quality: { 0: 'purple' }, eventNeighbor: 'isaki', unlock: 'friend' },
  { id: "glistening-fruit-pie", key: "dish2110060", kind: "dessert", cookware: "oven", difficulty: "special", dishQuality: "purple", stamina: 80, ingredients: ["wheat", "fruit", "milk"], quality: {"1": "purple"}, effect: "mightyStrike", unlock: "friend" },
  { id: "pitaya-berry-bowl", key: "dish2110080", kind: "dessert", cookware: "pot", difficulty: "signature", dishQuality: "blue", stamina: 50, ingredients: ["dragonFruit", "blueberry", "milk"], effect: "spreadJoy" },
  { id: 'citrus-peach-bun', key: 'citrusBun', kind: 'dessert', cookware: 'pot', difficulty: 'special', dishQuality: 'purple', stamina: 80, effect: 'sow1', ingredients: ['wheat', 'yellowFruit'], quality: { 0: 'purple' }, unlock: 'friend', eventNeighbor: 'maman' },
  { id: "pandan-peach-bun", key: "dish2110098", kind: "dessert", cookware: "pot", difficulty: "special", dishQuality: "purple", stamina: 80, ingredients: ["wheat", "greenFruit"], quality: {"0": "purple"}, effect: "quickTilling", eventNeighbor: "maman", unlock: "friendActivity" },
  { id: "blueberry-peach-bun", key: "dish2110099", kind: "dessert", cookware: "pot", difficulty: "special", dishQuality: "purple", stamina: 80, ingredients: ["wheat", "blueFruit"], quality: {"0": "purple"}, effect: "powerSow", eventNeighbor: "maman", unlock: "friendActivity" },
  { id: "strawberry-shortcake", key: "dish2110312", kind: "dessert", cookware: "oven", difficulty: "signature", dishQuality: "blue", stamina: 50, ingredients: ["milk", "wheat", "strawberry"], effect: "spreadJoy" },
  { id: "fruity-rice-cake-trio", key: "dish2110313", kind: "dessert", cookware: "oven", difficulty: "banquet", dishQuality: "purple", stamina: 100, ingredients: ["rice", "greenFruit", "redFruit", "yellowFruit"], quality: {"0": "purple"}, effect: "powerSow" },
  { id: "wheat-cake", key: "dish2110315", kind: "dessert", cookware: "oven", difficulty: "simple", dishQuality: "blue", stamina: 35, ingredients: ["grain", "egg"] },
  { id: "steamed-rice-cake", key: "dish2110316", kind: "dessert", cookware: "oven", difficulty: "signature", dishQuality: "blue", stamina: 50, ingredients: ["grain", "rice", "milk"], effect: "spreadJoy" },
  { id: "baked-rice-pudding", key: "dish2110318", kind: "dessert", cookware: "oven", difficulty: "simple", dishQuality: "blue", stamina: 35, ingredients: ["rice", "milk"], effect: "mightyStrike" },
  { id: 'cloud-cookies', key: 'cloudCookies', kind: 'dessert', cookware: 'oven', difficulty: 'special', dishQuality: 'purple', stamina: 70, ingredients: ['wheat', 'milk'], quality: { 0: 'purple' }, eventNeighbor: 'medowlyn', unlock: 'friend' },
  { id: 'fruit-doughnut', key: 'donut', kind: 'dessert', cookware: 'oven', difficulty: 'special', dishQuality: 'purple', stamina: 80, ingredients: ['fruit', 'wheat'], quality: { 0: 'purple' }, eventNeighbor: 'tika', unlock: 'friend' },
  { id: "fruity-popcorn", key: "dish2110325", kind: "dessert", cookware: "oven", difficulty: "signature", dishQuality: "blue", stamina: 50, ingredients: ["corn", "redFruit", "yellowFruit"] },
  { id: 'crimson-tassel-peach-bun', key: 'crimsonBun', kind: 'dessert', cookware: 'oven', difficulty: 'special', dishQuality: 'purple', stamina: 80, effect: 'sow1', ingredients: ['wheat', 'redFruit'], quality: { 0: 'purple' }, unlock: 'friend', eventNeighbor: 'maman' },
  { id: "blueberry-souffle", key: "dish2110327", kind: "dessert", cookware: "oven", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["blueberry", "wheat", "milk"], quality: {"0": "purple"}, effect: "quickTilling" },
  { id: "dreamy-strawberry-shortcake", key: "dish2110328", kind: "dessert", cookware: "oven", difficulty: "banquet", dishQuality: "gold", stamina: 170, ingredients: ["egg", "milk", "wheat", "strawberry"], quality: {"3": "gold"}, effect: "mightyStrike" },
  { id: "dreamy-cottage-pie", key: "dish2110329", kind: "dessert", cookware: "oven", difficulty: "banquet", dishQuality: "gold", stamina: 180, ingredients: ["milk", "grain", "meat", "potato"], quality: {"3": "gold"}, effect: "powerSow" },
  { id: "dreamy-pineapple-lava-tart", key: "dish2110330", kind: "dessert", cookware: "oven", difficulty: "banquet", dishQuality: "gold", stamina: 180, ingredients: ["egg", "wheat", "milk", "pineapple"], quality: {"3": "gold"}, effect: "powerSow" },
  { id: "dreamy-dragon-lava-cake", key: "dish2110331", kind: "dessert", cookware: "oven", difficulty: "banquet", dishQuality: "gold", stamina: 180, ingredients: ["wheat", "milk", "egg", "dragonFruit"], quality: {"3": "gold"}, effect: "powerSow" },
  { id: "dreamy-stargazy-blueberry-pie", key: "dish2110334", kind: "dessert", cookware: "oven", difficulty: "banquet", dishQuality: "gold", stamina: 170, ingredients: ["fish", "wheat", "shellfish", "blueberry"], quality: {"3": "gold"}, effect: "mightyStrike" },
  { id: "cream-cheese-garlic-bun", key: "dish2110336", kind: "dessert", cookware: "oven", difficulty: "signature", dishQuality: "purple", stamina: 50, ingredients: ["garlic", "grain", "milk"], quality: {"0": "purple"}, effect: "quickTilling" },
  { id: 'floral-fruit-tea', key: 'floralTea', kind: 'drink', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 30, ingredients: ['fruitOrFlower', 'flower'] },
  { id: "chromabloom-melon-tea", key: "dish2110025", kind: "drink", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["melon", "flower", "melon"], quality: {"1": "purple"}, effect: "powerSow" },
  { id: 'aromatic-fruit-tea', key: 'aromaticTea', kind: 'drink', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 30, ingredients: ['fruit', 'fruit'] },
  { id: 'waffle-fruit-tea', key: 'waffleTea', kind: 'drink', cookware: 'pot', difficulty: 'special', dishQuality: 'blue', stamina: 35, ingredients: ['wheat', 'fruit'], quality: { 0: 'blue' }, unlock: 'story' },
  { id: 'bright-fruit-juice', key: 'fruitJuice', kind: 'drink', cookware: 'blender', difficulty: 'simple', dishQuality: 'blue', stamina: 30, ingredients: ['fruit', 'fruit'] },
  { id: "fruity-wheat-milk", key: "dish2110101", kind: "drink", cookware: "blender", difficulty: "signature", dishQuality: "purple", stamina: 60, ingredients: ["fruit", "wheat", "milk"], quality: {"0": "purple"}, effect: "spreadJoy" },
  { id: 'berry-rice-delight', key: 'fruitGrainDrink', kind: 'drink', cookware: 'blender', difficulty: 'simple', dishQuality: 'blue', stamina: 35, ingredients: ['fruit', 'grain'] },
  { id: 'green-juice', key: 'greenJuice', kind: 'drink', cookware: 'blender', difficulty: 'simple', dishQuality: 'blue', stamina: 35, ingredients: ['fruit', 'vegetable'] },
  { id: 'grain-milk', key: 'grainMilk', kind: 'drink', cookware: 'blender', difficulty: 'simple', dishQuality: 'purple', stamina: 50, effect: 'till1', ingredients: ['grain', 'milk'], quality: { 0: 'purple' } },
  { id: "hexian-rice-wheat-milk", key: "dish2110105", kind: "drink", cookware: "blender", difficulty: "signature", dishQuality: "blue", stamina: 45, ingredients: ["wheat", "rice", "milk"] },
  { id: "prime-veggie-wheat-blend", key: "dish2110106", kind: "drink", cookware: "blender", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["wheat", "vegetable", "wheat"], quality: {"1": "purple"}, effect: "powerSow" },
  { id: "hexian-fruity-rice-drink", key: "dish2110107", kind: "drink", cookware: "blender", difficulty: "signature", dishQuality: "blue", stamina: 50, ingredients: ["rice", "apple", "plum"] },
  { id: 'vegetable-rice-drink', key: 'vegRiceDrink', kind: 'drink', cookware: 'blender', difficulty: 'simple', dishQuality: 'blue', stamina: 35, ingredients: ['rice', 'vegetable'] },
  { id: "vibrant-veggie-juice", key: "dish2110109", kind: "drink", cookware: "blender", difficulty: "signature", dishQuality: "blue", stamina: 50, ingredients: ["redFruit", "greenVegetable", "yellowFruit"] },
  { id: "tidal-wave-yogurt", key: "dish2110110", kind: "drink", cookware: "blender", difficulty: "special", dishQuality: "purple", stamina: 90, ingredients: ["fruit", "shellfish"], quality: {"0": "purple"}, effect: "quickTilling", unlock: "friend" },
  { id: "hexian-fruit-blend", key: "dish2110111", kind: "drink", cookware: "blender", difficulty: "signature", dishQuality: "blue", stamina: 40, ingredients: ["apple", "plum", "melon"] },
  { id: 'floral-milk', key: 'floralMilk', kind: 'drink', cookware: 'blender', difficulty: 'simple', dishQuality: 'blue', stamina: 35, ingredients: ['milk', 'fruitOrFlower'] },
  { id: "dragon-fruit-mango-yogurt", key: "dish2110113", kind: "drink", cookware: "blender", difficulty: "signature", dishQuality: "purple", stamina: 60, ingredients: ["dragonFruit", "mango", "milk"], quality: {"0": "purple"}, effect: "powerSow" },
  { id: 'pineapple-carrot-juice', key: 'pineappleJuice', kind: 'drink', cookware: 'blender', difficulty: 'simple', dishQuality: 'blue', stamina: 35, ingredients: ['pineapple', 'carrot'] },
  { id: "berry-bloom-milk", key: "dish2110115", kind: "drink", cookware: "blender", difficulty: "signature", dishQuality: "purple", stamina: 60, ingredients: ["strawberry", "flower", "milk"], quality: {"0": "purple"}, effect: "spreadJoy" },
  { id: "dreamy-passionfruit-splash", key: "dish2110116", kind: "drink", cookware: "blender", difficulty: "banquet", dishQuality: "gold", stamina: 170, ingredients: ["blueberry", "mango", "melon", "passionFruit"], quality: {"3": "gold"}, effect: "powerSow" },
  { id: "dreamy-melonberry-juice", key: "dish2110117", kind: "drink", cookware: "blender", difficulty: "banquet", dishQuality: "gold", stamina: 170, ingredients: ["strawberry", "blueberry", "apple", "melon"], quality: {"3": "gold"}, effect: "quickTilling" },
  { id: "orchard-party-no-1", key: "dish2110118", kind: "drink", cookware: "blender", difficulty: "banquet", dishQuality: "blue", stamina: 60, ingredients: ["mango", "plum", "avocado", "apple"] },
  { id: "taffean-fruit-blend", key: "dish2110119", kind: "drink", cookware: "blender", difficulty: "signature", dishQuality: "blue", stamina: 40, ingredients: ["cactusFruit", "avocado", "mango"] },
  { id: "homestyle-blend", key: "dish2140010", kind: "drink", cookware: "blender", difficulty: "simple", dishQuality: "blue", stamina: 30, ingredients: ["vegOrMeat", "vegOrMeat"] },
  { id: "rare-blend", key: "dish2140011", kind: "drink", cookware: "blender", difficulty: "simple", dishQuality: "purple", stamina: 50, ingredients: ["vegOrMeat", "vegOrMeat"], quality: {"0": "purple"}, effect: "mightyStrike" },
  { id: "dreamy-blend", key: "dish2140012", kind: "drink", cookware: "blender", difficulty: "simple", dishQuality: "gold", stamina: 110, ingredients: ["vegOrMeat", "vegOrMeat"], quality: {"0": "gold"}, effect: "powerSow" },
  { id: "shrimp-fish-tempura", key: "dish2110053", kind: "fried", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 80, ingredients: ["fish", "grain", "shrimp"], quality: {"2": "purple"}, effect: "fishingPower" },
  { id: "dreamy-fish-trio", key: "dish2110055", kind: "fried", cookware: "pot", difficulty: "signature", dishQuality: "gold", stamina: 130, ingredients: ["saltwaterFish", "mushroom", "tomato"], quality: {"0": "gold"}, effect: "fishingPower" },
  { id: 'mushroom-bbq', key: 'mushroomBbq', kind: 'fried', cookware: 'pot', difficulty: 'special', dishQuality: 'purple', stamina: 90, effect: 'chop2', ingredients: ['seafood', 'mushroom'], quality: { 0: 'purple' }, eventNeighbor: 'rebella', unlock: 'friend' },
  { id: "dreamy-eggplant-meatball-feast", key: "dish2110083", kind: "fried", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 170, ingredients: ["meat", "mushroom", "shoot", "eggplant"], quality: {"3": "gold"}, effect: "mightyStrike" },
  { id: "tomato-potato-cakes", key: "dish2110324", kind: "fried", cookware: "oven", difficulty: "simple", dishQuality: "blue", stamina: 35, ingredients: ["potato", "tomato"] },
  { id: "crispy-stuffed-eggplant", key: "dish2110335", kind: "fried", cookware: "oven", difficulty: "signature", dishQuality: "blue", stamina: 45, ingredients: ["eggplant", "meat", "grain"] },
  { id: 'grain-congee', key: 'grainCongee', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 40, effect: 'chop1', ingredients: ['grain', 'grain'] },
  { id: 'rainbow-salad', key: 'rainbowSalad', kind: 'main', cookware: 'pot', difficulty: 'signature', dishQuality: 'blue', stamina: 60, ingredients: ['fruit', 'cucumber', 'carrot'] },
  { id: 'country-congee', key: 'countryCongee', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 40, ingredients: ['vegetable', 'grain'] },
  { id: "jumbo-fish-temaki", key: "dish2110035", kind: "main", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 90, ingredients: ["saltwaterFish", "vegetable", "rice"], quality: {"2": "purple"}, effect: "quickTilling" },
  { id: 'shellfish-congee', key: 'shellfishCongee', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 45, ingredients: ['shellfish', 'grain'] },
  { id: 'seafood-congee', key: 'seafoodCongee', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 45, ingredients: ['seafood', 'grain'] },
  { id: "rainbow-fruit-rice-bowl", key: "dish2110044", kind: "main", cookware: "pot", difficulty: "banquet", dishQuality: "purple", stamina: 110, ingredients: ["yellowFruit", "greenFruit", "redFruit", "grain"], quality: {"3": "purple"}, effect: "spreadJoy" },
  { id: "crystal-fish-rice", key: "dish2110045", kind: "main", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 90, ingredients: ["freshwaterFish", "rice", "vegetable"], quality: {"0": "purple"}, effect: "fishingPower" },
  { id: 'grandmas-rice', key: 'grandmasRice', kind: 'main', cookware: 'pot', difficulty: 'banquet', dishQuality: 'purple', stamina: 110, effect: 'till2', ingredients: ['grain', 'tomato', 'carrot', 'cabbage'], quality: { 0: 'purple' }, unlock: 'banquet' },
  { id: "dreamy-fresh-catch-sushi", key: "dish2110063", kind: "main", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 180, ingredients: ["fish", "rice", "rice", "vegetable"], quality: {"0": "gold"}, effect: "fishingPower" },
  { id: 'pineapple-rice', key: 'pineappleRice', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'purple', stamina: 60, effect: 'till1', ingredients: ['pineapple', 'grain'], quality: { 0: 'purple' } },
  { id: "spicy-smashatouille-rice", key: "dish2110078", kind: "main", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["eggplant", "pepper", "rice"], quality: {"0": "purple"}, effect: "powerSow" },
  { id: "golden-jade-salad", key: "dish2110079", kind: "main", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 80, ingredients: ["tomato", "cucumber", "cabbage"], quality: {"1": "purple"}, effect: "powerSow" },
  { id: "dreamy-urchin-jungle-feast", key: "dish2110081", kind: "main", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 150, ingredients: ["vegetable", "fruit", "potato", "urchin"], quality: {"3": "gold"}, effect: "lightSneak" },
  { id: "dreamy-golden-fried-rice", key: "dish2110084", kind: "main", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 170, ingredients: ["meat", "egg", "vegetable", "rice"], quality: {"3": "gold"}, effect: "quickTilling" },
  { id: "dreamy-cabbage-spring-rolls", key: "dish2110085", kind: "main", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 160, ingredients: ["meat", "meat", "vegetable", "cabbage"], quality: {"3": "gold"}, effect: "fishingPower" },
  { id: "dreamy-volcano-seafood-rice", key: "dish2110086", kind: "main", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 190, ingredients: ["seafood", "vegetable", "rice", "pepper"], quality: {"3": "gold"}, effect: "powerSow" },
  { id: "dreamy-all-in-one-taco", key: "dish2110087", kind: "main", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 180, ingredients: ["shrimp", "meat", "vegetable", "corn"], quality: {"3": "gold"}, effect: "lightSneak" },
  { id: "dreamy-light-salad", key: "dish2110088", kind: "main", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 180, ingredients: ["pepper", "shrimp", "egg", "cucumber"], quality: {"3": "gold"}, effect: "powerSow" },
  { id: "spicy-salsa-wrap", key: "dish2110092", kind: "main", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["pepper", "meat", "grain"], quality: {"0": "purple"}, effect: "powerSow" },
  { id: 'vegetable-mash', key: 'vegMash', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'purple', stamina: 60, ingredients: ['potato', 'vegetable'], quality: { 0: 'purple' } },
  { id: 'garden-salad', key: 'gardenSalad', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 35, ingredients: ['fruitOrFlower', 'mushroom'] },
  { id: "fried-fish-tomato-pizza", key: "dish2110303", kind: "main", cookware: "oven", difficulty: "signature", dishQuality: "blue", stamina: 60, ingredients: ["tomato", "fish", "wheat"], effect: "fishingPower" },
  { id: "fish-baked-clay-pot-rice", key: "dish2110304", kind: "main", cookware: "oven", difficulty: "simple", dishQuality: "blue", stamina: 45, ingredients: ["fish", "grain"] },
  { id: "ocean-breeze-pizza", key: "dish2110308", kind: "main", cookware: "oven", difficulty: "signature", dishQuality: "purple", stamina: 110, ingredients: ["seafood", "vegetable", "wheat"], quality: {"2": "purple"}, effect: "quickTilling" },
  { id: "seafood-clay-pot-rice", key: "dish2110309", kind: "main", cookware: "oven", difficulty: "simple", dishQuality: "purple", stamina: 70, ingredients: ["seafood", "grain"], quality: {"0": "purple"}, effect: "lightSneak" },
  { id: "garden-fresh-pizza", key: "dish2110317", kind: "main", cookware: "oven", difficulty: "signature", dishQuality: "blue", stamina: 60, ingredients: ["mushroom", "wheat", "cucumber"], effect: "quickTilling" },
  { id: "tricolor-veggie-rice-bake", key: "dish2110319", kind: "main", cookware: "oven", difficulty: "banquet", dishQuality: "purple", stamina: 110, ingredients: ["grain", "greenVegetable", "redVegetable", "yellowVegetable"], quality: {"0": "purple"}, effect: "powerSow" },
  { id: "dreamy-wheatstack-burger", key: "dish2110332", kind: "main", cookware: "oven", difficulty: "banquet", dishQuality: "gold", stamina: 170, ingredients: ["cabbage", "egg", "meat", "wheat"], quality: {"3": "gold"}, effect: "powerSow" },
  { id: "hearty-fish-veggie-ramen", key: "dish2110500", kind: "main", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 90, ingredients: ["fish", "vegetable", "wheat"], quality: {"2": "purple"}, effect: "quickTilling" },
  { id: 'seafood-noodles', key: 'seafoodNoodles', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'purple', stamina: 70, effect: 'sneak1', ingredients: ['seafood', 'wheat'], quality: { 0: 'purple' } },
  { id: 'chilled-fruit-noodles', key: 'fruitNoodles', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'purple', stamina: 60, effect: 'sow1', ingredients: ['fruit', 'wheat'], quality: { 1: 'purple' } },
  { id: 'sunny-noodle-soup', key: 'sunnyNoodles', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 40, ingredients: ['wheat', 'wheat'] },
  { id: "rice-cake-noodles-with-veggies-mushrooms", key: "dish2110506", kind: "main", cookware: "pot", difficulty: "banquet", dishQuality: "blue", stamina: 80, ingredients: ["wheat", "rice", "mushroom", "vegetable"], effect: "mightyStrike" },
  { id: 'vegetable-wheat-noodles', key: 'vegNoodles', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 40, ingredients: ['wheat', 'vegetable'] },
  { id: "dreamy-tomato-noodle-soup", key: "dish2110508", kind: "main", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 190, ingredients: ["garlic", "wheat", "milk", "tomato"], quality: {"3": "gold"}, effect: "quickTilling" },
  { id: "miracle-feast-stew", key: "dish2140020", kind: "miracle", miracleKind: "stew", cookware: "any", difficulty: "simple", dishQuality: "gold", stamina: 180, ingredients: [], unlock: "miracle" },
  { id: "miracle-feast-mega-skewer", key: "dish2140021", kind: "miracle", miracleKind: "bbq", cookware: "any", difficulty: "simple", dishQuality: "gold", stamina: 180, ingredients: [], unlock: "miracle" },
  { id: "miracle-feast-bountiful-rice", key: "dish2140022", kind: "miracle", miracleKind: "main", cookware: "any", difficulty: "simple", dishQuality: "gold", stamina: 180, ingredients: [], unlock: "miracle" },
  { id: "miracle-feast-blazing-stir-fry", key: "dish2140023", kind: "miracle", miracleKind: "stirFry", cookware: "any", difficulty: "simple", dishQuality: "gold", stamina: 180, ingredients: [], unlock: "miracle" },
  { id: "miracle-feast-dessert-tower", key: "dish2140024", kind: "miracle", miracleKind: "dessert", cookware: "any", difficulty: "simple", dishQuality: "gold", stamina: 180, ingredients: [], unlock: "miracle" },
  { id: "miracle-feast-claypot-soup", key: "dish2140025", kind: "miracle", miracleKind: "soup", cookware: "any", difficulty: "simple", dishQuality: "gold", stamina: 180, ingredients: [], unlock: "miracle" },
  { id: "miracle-feast-golden-fry-bowl", key: "dish2140026", kind: "miracle", miracleKind: "fried", cookware: "any", difficulty: "simple", dishQuality: "gold", stamina: 180, ingredients: [], unlock: "miracle" },
  { id: "miracle-feast-barrel-punch", key: "dish2140027", kind: "miracle", miracleKind: "drink", cookware: "any", difficulty: "simple", dishQuality: "gold", stamina: 180, ingredients: [], unlock: "miracle" },
  { id: "spring-revel-dumplings", key: "dish2110070", kind: "snowfall", cookware: "pot", difficulty: "special", dishQuality: "blue", stamina: 60, ingredients: ["grain", "fish"] },
  { id: "spring-revel-tangyuan", key: "dish2110071", kind: "snowfall", cookware: "pot", difficulty: "special", dishQuality: "blue", stamina: 50, ingredients: ["rice", "rice"] },
  { id: "baa-rilliant-cake", key: "dish2110072", kind: "snowfall", cookware: "pot", difficulty: "special", dishQuality: "blue", stamina: 50, ingredients: ["fruit", "rice"] },
  { id: "net-fortune-braised-fish", key: "dish2110073", kind: "snowfall", cookware: "pot", difficulty: "special", dishQuality: "blue", stamina: 60, ingredients: ["fish", "rice"] },
  { id: "gingerbread-cookie", key: "dish2110340", kind: "snowfall", cookware: "oven", difficulty: "special", dishQuality: "blue", stamina: 50, ingredients: ["egg", "milk", "wheat"] },
]

export const ingredientImage = (id: Ingredient['id']) => id === 'corn' ? '/assets/crops/120096.png' : ingredientIcons[id].url
export const ingredients: Ingredient[] = ([...Object.keys(ingredientIcons), 'corn'] as Ingredient['id'][]).map(id => ({
  id,
  kind: id === 'fruit' ? 'group' : 'item',
  plant: id === 'fruit' ? undefined : id === 'shoot' ? 'forage' : 'crop',
  obtain: id === 'rice' ? 'farmRice' : undefined,
  recipes: recipes.filter(recipe => recipe.ingredients.some(key => key === id)).map(recipe => recipe.id),
}))

export function nameOf(language: Language, key: Name) {
  const names: Record<Name, string> = catalogText[language].names
  return names[key]
}
export function likedBy(recipe: Recipe) {
  return neighbors.filter(neighbor => neighbor.gifts.some(g => g.recipe === recipe.id))
}
export function dislikedBy(recipe: Recipe) {
  return neighbors.filter(n => preferenceNotes[n.key].avoid?.some(g => g.recipe === recipe.id))
}
export function plantEntryOf(key: string) {
  return ingredients.find(item => item.id === key && Boolean(item.plant))
}
export function creatureName(language: Language, creature: Creature) {
  return term(language, creature.id)
}
export function resolvePublicRoute(rawRoute: string): string {
  const clean = rawRoute.replace(/^\/+/, '').replace(/\/+$/, '')
  if (!clean) return 'neighbors'
  if (clean === 'changelog') return clean
  const [head, id] = clean.split('/')
  if (head === 'codes') return 'codes'
  if (head === 'guides') return 'neighbors'
  if (head === 'ingredients') {
    if (id && plantEntryOf(id)) return `plants/${id}`
    if (id && ingredients.some(item => item.id === id)) return 'recipes'
    return 'plants'
  }
  if (head === 'plants' && id && isPlantCategory(id)) return `plants/${id}`
  if (head === 'neighbors' || head === 'recipes' || head === 'plants' || head === 'creatures') {
    return id ? `${head}/${id}` : head
  }
  return 'neighbors'
}
const dishQualityRank: Record<DishQuality, number> = { blue: 2, purple: 3, gold: 4 }
export function ingredientQualityLabel(language: Language, quality: Quality) {
  return catalogText[language].ingredientQualities[quality]
}
export function ingredientLabel(language: Language, key: Name, quality?: Quality) {
  const name = nameOf(language, key)
  if (!quality) return name
  const grade = ingredientQualityLabel(language, quality)
  return grade + ' ' + name
}
function recipeSearchAliases(key: Recipe['key']): string[] {
  return languages.flatMap(lang => {
    const map = catalogText[lang].recipeAliases as Record<string, string[]>
    return map[key] ?? []
  })
}
export function compareOptionalNumber(a: number | undefined, b: number | undefined, dir: 'asc' | 'desc') {
  if (a === undefined && b === undefined) return 0
  if (a === undefined) return 1
  if (b === undefined) return -1
  return dir === 'asc' ? a - b : b - a
}
export function catalogRows(section: Section, language: Language, query: string, kind: string, conditions: Conditions = {}, recipeFilters: RecipeFilters = {}) {
  const name = (key: Name) => nameOf(language, key)
  const rows = section === 'neighbors'
    ? [...neighbors.map(n => ({
      id: n.id,
      title: name(n.key),
      aliases: languages.map(lang => nameOf(lang, n.key)),
      tags: [...n.gifts, ...(preferenceNotes[n.key].avoid ?? [])].map(g => name(g.key)).concat(
        [...preferenceNotes[n.key].positive, ...preferenceNotes[n.key].negative].map(tag => catalogText[language].prefTags[tag]),
        n.encounterZone ? [catalogText[language].kinds[n.encounterZone]] : []),
      kinds: n.encounterZone ? [n.encounterZone] : [],
      image: neighborPortraits[n.key].url,
    })), ...locals.map(n => ({
      id: localId(n.key),
      title: name(n.key),
      aliases: languages.map(lang => nameOf(lang, n.key)),
      tags: [catalogText[language].localRoles[n.key], catalogText[language].kinds.starfolk,
        ...('place' in n ? [catalogText[language].crewPlaces[n.place]] : [])],
      kinds: ['starfolk'],
      image: crewPortraits[n.key].url,
    }))]
    : section === 'recipes' ? recipes.filter(r =>
      (!recipeFilters.cookware || r.cookware === recipeFilters.cookware) &&
      (!recipeFilters.difficulty || r.difficulty === recipeFilters.difficulty) &&
      (!recipeFilters.hasEffect || Boolean(r.effect))
    ).sort((a, b) => {
      const sort = recipeFilters.sort ?? 'default'
      if (sort === 'qualityAsc' || sort === 'qualityDesc') {
        return compareOptionalNumber(a.dishQuality ? dishQualityRank[a.dishQuality] : undefined, b.dishQuality ? dishQualityRank[b.dishQuality] : undefined, sort === 'qualityAsc' ? 'asc' : 'desc')
      }
      if (sort === 'staminaAsc' || sort === 'staminaDesc') {
        return compareOptionalNumber(a.stamina, b.stamina, sort === 'staminaAsc' ? 'asc' : 'desc')
      }
      return 0
    }).map(r => ({
      id: r.id,
      title: name(r.key),
      aliases: [
        ...languages.map(lang => nameOf(lang, r.key)),
        ...recipeSearchAliases(r.key),
      ],
      tags: [
        name(r.cookware),
        ...new Set(r.ingredients.flatMap((key, i) => {
          const grade = r.quality?.[i]
          if (!grade) return [name(key)]
          const item = name(key)
          return [ingredientQualityLabel(language, grade), catalogText[language].quality[grade]].flatMap(
            prefix => [prefix + ' ' + item, prefix + item],
          )
        })),
        ...(r.id === 'carrot-stew' ? [catalogText[language].cropForms.purpleCarrot] : r.id === 'grain-milk' ? [catalogText[language].cropForms.purpleGrain] : []),
        ...(r.effect ? [catalogText[language].recipeEffects[r.effect]] : []),
      ],
      kinds: [r.kind],
      image: recipeIcons[r.key].url,
    })) : section === 'plants' ? [...ingredients.filter(i => i.plant).map(i => {
      const spec = specimenByRoute.get(i.id)
      const originTags = spec?.origin
        ? languages.map(lang => catalogText[lang].cropCatalog.origins[spec.origin as keyof typeof zh.cropCatalog.origins]).filter(Boolean)
        : []
      const specNames = spec ? languages.map(lang => specimenName(spec.id, lang)) : []
      return {
        id: i.id,
        title: name(i.id),
        aliases: [...languages.map(lang => nameOf(lang, i.id)), ...specNames],
        tags: [
          ...(spec?.number ? [spec.number] : []),
          ...originTags,
          ...i.recipes.map(id => name(recipes.find(r => r.id === id)!.key)),
          ...cropLabels(i.id, language),
          ...(cropProfile(i.id) ? [catalogText[language].cropForms[i.id === 'carrot' ? 'purpleCarrot' : 'purpleGrain']] : []),
        ],
        kinds: [i.plant!],
        image: specimenImage(i.id) || ingredientImage(i.id),
      }
    }), ...additionalSpecimens.map(item => ({
      id: item.route,
      title: specimenName(item.id, language),
      aliases: languages.map(lang => specimenName(item.id, lang)),
      tags: [
        ...(item.number ? [item.number] : []),
        ...(item.family ? languages.map(lang => nameOf(lang, item.family as Name)) : []),
        ...(item.subtype ? languages.map(lang => catalogText[lang].plantSubtypes[item.subtype!]) : []),
        ...(item.origin ? languages.map(lang => catalogText[lang].cropCatalog.origins[item.origin as keyof typeof zh.cropCatalog.origins]).filter(Boolean) : []),
        ...(item.drops ? item.drops.flatMap(d => languages.map(lang => specimenDropName(d.key, lang))) : []),
      ],
      kinds: [item.kind],
      image: item.image ?? '',
    })), ...Array.from(flowers, ([id, flower]) => ({
      id,
      title: flowerName(id, language),
      aliases: [flower.name, flower.nameEn, ...flowerAliases(flower.species)],
      tags: [flower.species],
      kinds: ['flowers'],
      image: flowerArt.get(id) ?? '',
    }))] : creatures.filter(c => matchesConditions(c, conditions)).map(creature => ({
      id: creature.id,
      title: creatureName(language, creature),
      aliases: languages.map(l => term(l, creature.id)),
      tags: [creature.id, creature.quality, creature.group, creature.region, creature.habitat, creature.season, creature.activeTime, creature.weather].flatMap(k => languages.map(l => term(l, k))),
      kinds: [creature.category],
      image: creature.icon ?? '',
      creature,
    }))

  const scoped = kind ? rows.filter(r => r.kinds.some(k => k === kind)) : rows
  const preserveOrder = section === 'recipes' && Boolean(recipeFilters.sort && recipeFilters.sort !== 'default')
  // English grade-qualified ingredient queries (e.g. "Purple Carrot", ">=Blue Wheat")
  // refer to a single graded ingredient slot, not two unrelated slots on the same dish.
  const matchAllTokensInSameField =
    section === 'recipes' && /^(?:≥\s*)?(?:blue|purple|gold)\s+\S/i.test(query.trim())
  return fuzzyFilter(
    scoped,
    query,
    (r): SearchFieldInput[] => [
      { text: r.title, weight: 1 },
      ...r.aliases.map(text => ({ text, weight: 0.85 })),
      ...r.tags.map(text => ({ text, weight: 0.6 })),
    ],
    { preserveOrder, matchAllTokensInSameField },
  )
}
