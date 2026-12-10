import zh from './locales/zh-CN.json'
import { flowerAliases, flowerArt, flowers } from './flowers'
import en from './locales/en-US.json'
import { ingredientIcons, neighborPortraits, recipeIcons } from './artwork'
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
export type DishQuality = keyof typeof zh.dishQualities
export type RecipeDifficulty = keyof typeof zh.difficulties
export type RecipeEffect = keyof typeof zh.recipeEffects
export type RecipeSort = keyof typeof zh.sorts
export type RecipeCategory = 'main' | 'soup' | 'stirFry' | 'stew' | 'fried' | 'bbq' | 'dessert' | 'drink'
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
  ingredients: Name[]
  cookware: 'pot' | 'blender' | 'oven'
  difficulty?: RecipeDifficulty
  dishQuality?: DishQuality
  stamina?: number
  effect?: RecipeEffect
  quality?: Partial<Record<number, Quality>>
  eventNeighbor?: Neighbor['key']
  unlock?: 'friend' | 'banquet' | 'story'
}
export interface Ingredient {
  id: keyof typeof ingredientIcons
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
  { id: 'bamboo-apple-ice', key: 'slushie', kind: 'dessert', cookware: 'pot', difficulty: 'special', dishQuality: 'purple', stamina: 60, effect: 'chop1', ingredients: ['shoot', 'fruit'], quality: { 1: 'purple' }, eventNeighbor: 'yunguo', unlock: 'friend' },
  { id: 'mushroom-soup', key: 'mushroomSoup', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 30, ingredients: ['mushroom', 'mushroom'] },
  { id: 'floral-fruit-tea', key: 'floralTea', kind: 'drink', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 30, ingredients: ['fruitOrFlower', 'flower'] },
  { id: 'aromatic-fruit-tea', key: 'aromaticTea', kind: 'drink', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 30, ingredients: ['fruit', 'fruit'] },
  { id: 'pork-egg-custard', key: 'porkEgg', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 35, ingredients: ['meat', 'egg'] },
  { id: 'garden-salad', key: 'gardenSalad', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 35, ingredients: ['fruitOrFlower', 'mushroom'] },
  { id: 'sea-urchin-lobster-bisque', key: 'lobsterBisque', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 40, ingredients: ['urchin', 'lobster'] },
  { id: 'seasonal-fish-soup', key: 'fishSoup', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 40, ingredients: ['fish', 'fish'] },
  { id: 'fish-shrimp-soup', key: 'fishShrimpSoup', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 40, ingredients: ['saltwaterFish', 'shrimp'] },
  { id: 'vegetable-wheat-noodles', key: 'vegNoodles', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 40, ingredients: ['wheat', 'vegetable'] },
  { id: 'country-congee', key: 'countryCongee', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 40, ingredients: ['vegetable', 'grain'] },
  { id: 'sunny-noodle-soup', key: 'sunnyNoodles', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 40, ingredients: ['wheat', 'wheat'] },
  { id: 'mushroom-fish-broth', key: 'mushroomBroth', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 40, ingredients: ['mushroom', 'fish'] },
  { id: 'stir-fried-vegetables', key: 'stirVeg', kind: 'stirFry', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 40, effect: 'sow1', ingredients: ['vegetable', 'vegetable'] },
  { id: 'grain-congee', key: 'grainCongee', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 40, effect: 'chop1', ingredients: ['grain', 'grain'] },
  { id: 'tomato-lobster-soup', key: 'tomatoLobster', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 40, effect: 'sow1', ingredients: ['tomato', 'lobster'] },
  { id: 'crab-shellfish-stir-fry', key: 'crabStirFry', kind: 'stirFry', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 45, ingredients: ['crab', 'shellfish'] },
  { id: 'steamed-seafood', key: 'steamedSeafood', kind: 'stew', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 45, ingredients: ['seafood', 'seafood'] },
  { id: 'seafood-congee', key: 'seafoodCongee', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 45, ingredients: ['seafood', 'grain'] },
  { id: 'shellfish-congee', key: 'shellfishCongee', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 45, ingredients: ['shellfish', 'grain'] },
  { id: 'fish-tomato-sauce', key: 'fishTomato', kind: 'stirFry', cookware: 'pot', difficulty: 'simple', dishQuality: 'white', stamina: 45, ingredients: ['tomato', 'freshwaterFish'] },
  { id: 'fruit-seafood', key: 'fruitSeafood', kind: 'stirFry', cookware: 'pot', difficulty: 'simple', dishQuality: 'blue', stamina: 45, ingredients: ['fruit', 'seafood'] },
  { id: 'four-seasons-soup', key: 'seasonsSoup', kind: 'soup', cookware: 'pot', difficulty: 'simple', dishQuality: 'purple', stamina: 50, effect: 'till1', ingredients: ['fruit', 'vegetable'] },
  { id: 'carrot-stew', key: 'carrotStew', kind: 'stew', cookware: 'pot', difficulty: 'simple', dishQuality: 'purple', stamina: 50, effect: 'chop1', ingredients: ['carrot', 'meat'] },
  { id: 'vegetable-mash', key: 'vegMash', kind: 'main', cookware: 'pot', difficulty: 'simple', ingredients: ['potato', 'vegetable'], quality: { 0: 'purple' } },
  { id: 'chilled-fruit-noodles', key: 'fruitNoodles', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'purple', stamina: 60, effect: 'sow1', ingredients: ['fruit', 'wheat'] },
  { id: 'pineapple-rice', key: 'pineappleRice', kind: 'main', cookware: 'pot', difficulty: 'simple', ingredients: ['pineapple', 'grain'], quality: { 0: 'purple' } },
  { id: 'seafood-noodles', key: 'seafoodNoodles', kind: 'main', cookware: 'pot', difficulty: 'simple', dishQuality: 'purple', stamina: 70, effect: 'sneak1', ingredients: ['seafood', 'wheat'] },
  { id: 'fruit-fish-pot', key: 'fruitFish', kind: 'stew', cookware: 'pot', difficulty: 'simple', dishQuality: 'purple', stamina: 70, effect: 'fish1', ingredients: ['fruit', 'fish'] },
  { id: 'bright-fruit-juice', key: 'fruitJuice', kind: 'drink', cookware: 'blender', difficulty: 'simple', dishQuality: 'white', stamina: 30, ingredients: ['fruit', 'fruit'] },
  { id: 'berry-rice-delight', key: 'fruitGrainDrink', kind: 'drink', cookware: 'blender', difficulty: 'simple', dishQuality: 'white', stamina: 35, ingredients: ['fruit', 'grain'] },
  { id: 'green-juice', key: 'greenJuice', kind: 'drink', cookware: 'blender', difficulty: 'simple', dishQuality: 'white', stamina: 35, ingredients: ['fruit', 'vegetable'] },
  { id: 'vegetable-rice-drink', key: 'vegRiceDrink', kind: 'drink', cookware: 'blender', difficulty: 'simple', dishQuality: 'white', stamina: 35, ingredients: ['rice', 'vegetable'] },
  { id: 'floral-milk', key: 'floralMilk', kind: 'drink', cookware: 'blender', difficulty: 'simple', dishQuality: 'blue', stamina: 35, ingredients: ['milk', 'fruitOrFlower'] },
  { id: 'pineapple-carrot-juice', key: 'pineappleJuice', kind: 'drink', cookware: 'blender', difficulty: 'simple', dishQuality: 'blue', ingredients: ['pineapple', 'carrot'] },
  { id: 'grain-milk', key: 'grainMilk', kind: 'drink', cookware: 'blender', difficulty: 'simple', dishQuality: 'purple', stamina: 50, effect: 'till1', ingredients: ['grain', 'milk'] },
  { id: 'grandmas-rice', key: 'grandmasRice', kind: 'main', cookware: 'pot', difficulty: 'banquet', dishQuality: 'gold', stamina: 160, effect: 'till3', ingredients: ['grain', 'tomato', 'carrot', 'cabbage'], quality: { 0: 'gold' }, unlock: 'banquet' },
  { id: 'beetle-bun', key: 'beetleBun', kind: 'dessert', cookware: 'oven', difficulty: 'special', ingredients: ['rice', 'fruit'], quality: { 0: 'purple' }, eventNeighbor: 'isaki', unlock: 'friend' },
  { id: 'cordyceps-stew', key: 'cordycepsStew', kind: 'stew', cookware: 'pot', ingredients: ['vegetable', 'mushroom', 'rice'], quality: { 0: 'purple' }, eventNeighbor: 'duojielang', unlock: 'friend' },
  { id: 'rainbow-salad', key: 'rainbowSalad', kind: 'main', cookware: 'pot', difficulty: 'signature', dishQuality: 'purple', stamina: 60, ingredients: ['yellowFruit', 'redFruit', 'greenFruit'] },
  { id: 'fruit-doughnut', key: 'donut', kind: 'dessert', cookware: 'oven', difficulty: 'special', dishQuality: 'purple', stamina: 80, ingredients: ['fruit', 'wheat'], quality: { 0: 'purple' }, eventNeighbor: 'tika', unlock: 'friend' },
  { id: 'carapulcra-stew', key: 'carapulcra', kind: 'stew', cookware: 'pot', difficulty: 'special', dishQuality: 'purple', stamina: 90, effect: 'till2', ingredients: ['meat', 'grain'], quality: { 0: 'purple' }, eventNeighbor: 'harpeno', unlock: 'friend' },
  { id: 'cloud-cookies', key: 'cloudCookies', kind: 'dessert', cookware: 'oven', difficulty: 'special', dishQuality: 'purple', stamina: 70, ingredients: ['wheat', 'milk'], quality: { 0: 'purple' }, eventNeighbor: 'medowlyn', unlock: 'friend' },
  { id: 'di-san-xian', key: 'disanxian', kind: 'stirFry', cookware: 'pot', difficulty: 'special', ingredients: ['eggplant', 'pepper', 'potato'], quality: { 0: 'purple' }, eventNeighbor: 'heyu', unlock: 'friend' },
  { id: 'mushroom-bbq', key: 'mushroomBbq', kind: 'fried', cookware: 'pot', difficulty: 'special', dishQuality: 'purple', stamina: 90, effect: 'chop2', ingredients: ['seafood', 'mushroom'], quality: { 0: 'purple' }, eventNeighbor: 'rebella', unlock: 'friend' },
  { id: 'citrus-peach-bun', key: 'citrusBun', kind: 'dessert', cookware: 'pot', difficulty: 'special', dishQuality: 'purple', stamina: 80, effect: 'sow1', ingredients: ['wheat', 'yellowFruit'], quality: { 0: 'purple' }, unlock: 'friend', eventNeighbor: 'maman' },
  { id: 'crimson-tassel-peach-bun', key: 'crimsonBun', kind: 'dessert', cookware: 'oven', difficulty: 'special', dishQuality: 'purple', stamina: 80, effect: 'sow1', ingredients: ['wheat', 'redFruit'], quality: { 0: 'purple' }, unlock: 'friend', eventNeighbor: 'maman' },
  { id: 'campfire-grilled-fish', key: 'campFish', kind: 'bbq', cookware: 'oven', difficulty: 'special', dishQuality: 'purple', stamina: 90, effect: 'fish2', ingredients: ['fish', 'fish'], quality: { 0: 'purple' }, unlock: 'friend', eventNeighbor: 'msafiri' },
  { id: 'waffle-fruit-tea', key: 'waffleTea', kind: 'drink', cookware: 'pot', difficulty: 'special', dishQuality: 'blue', stamina: 35, ingredients: ['wheat', 'fruit'], quality: { 0: 'blue' }, unlock: 'story' },
  { id: "chromabloom-melon-tea", key: "dish2110025", kind: "drink", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["melon", "flower", "melon"], quality: {"1": "purple"}, effect: "powerSow" },
  { id: "seabreeze-lobster-stew", key: "dish2110031", kind: "stew", cookware: "pot", difficulty: "banquet", dishQuality: "purple", stamina: 120, ingredients: ["lobster", "freshwaterFish", "shellfish", "mushroom"], quality: {"0": "purple"}, effect: "fishingPower" },
  { id: "jumbo-fish-temaki", key: "dish2110035", kind: "main", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 90, ingredients: ["saltwaterFish", "vegetable", "rice"], quality: {"2": "purple"}, effect: "quickTilling" },
  { id: "dreamy-coast-seafood-feast", key: "dish2110038", kind: "stirFry", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 170, ingredients: ["shrimp", "fish", "vegetable", "mushroom"], quality: {"0": "gold"}, effect: "lightSneak" },
  { id: "urchin-shell-steamed-egg", key: "dish2110040", kind: "stirFry", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["urchin", "crab", "egg"], quality: {"0": "purple"}, effect: "lightSneak" },
  { id: "hearty-mixed-stew", key: "dish2110043", kind: "stirFry", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["mushroom", "corn", "vegetable"], quality: {"1": "purple"}, effect: "quickTilling" },
  { id: "rainbow-fruit-rice-bowl", key: "dish2110044", kind: "main", cookware: "pot", difficulty: "banquet", dishQuality: "purple", stamina: 110, ingredients: ["yellowFruit", "greenFruit", "redFruit", "grain"], quality: {"3": "purple"}, effect: "spreadJoy" },
  { id: "crystal-fish-rice", key: "dish2110045", kind: "main", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 90, ingredients: ["freshwaterFish", "rice", "vegetable"], quality: {"0": "purple"}, effect: "fishingPower" },
  { id: "dreamy-garden-s-bounty-feast", key: "dish2110047", kind: "stirFry", cookware: "pot", difficulty: "signature", dishQuality: "gold", stamina: 140, ingredients: ["shoot", "vegetable", "flower"], quality: {"1": "gold"}, effect: "quickTilling" },
  { id: "simmered-fish-and-bamboo-soup", key: "dish2110052", kind: "soup", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 80, ingredients: ["shoot", "vegetable", "fish"], quality: {"2": "purple"}, effect: "fishingPower" },
  { id: "shrimp-fish-tempura", key: "dish2110053", kind: "fried", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 80, ingredients: ["fish", "grain", "shrimp"], quality: {"2": "purple"}, effect: "fishingPower" },
  { id: "rare-crab-spring-bamboo-broth", key: "dish2110054", kind: "soup", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 80, ingredients: ["crab", "shoot", "shoot"], quality: {"0": "purple"}, effect: "mightyStrike" },
  { id: "dreamy-fish-trio", key: "dish2110055", kind: "fried", cookware: "pot", difficulty: "signature", dishQuality: "gold", stamina: 130, ingredients: ["saltwaterFish", "mushroom", "tomato"], quality: {"0": "gold"}, effect: "fishingPower" },
  { id: "tomato-bamboo-shoot-borscht", key: "dish2110061", kind: "stew", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["tomato", "shoot", "potato"], quality: {"0": "purple"}, effect: "quickTilling" },
  { id: "dreamy-fresh-catch-sushi", key: "dish2110063", kind: "main", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 180, ingredients: ["fish", "rice", "rice", "vegetable"], quality: {"0": "gold"}, effect: "fishingPower" },
  { id: "dreamy-golden-fried-rice", key: "dish2110084", kind: "main", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 170, ingredients: ["meat", "egg", "vegetable", "rice"], quality: {"3": "gold"}, effect: "quickTilling" },
  { id: "fruity-wheat-milk", key: "dish2110101", kind: "drink", cookware: "blender", difficulty: "signature", dishQuality: "purple", stamina: 60, ingredients: ["fruit", "wheat", "milk"], quality: {"0": "purple"}, effect: "spreadJoy" },
  { id: "hexian-rice-wheat-milk", key: "dish2110105", kind: "drink", cookware: "blender", difficulty: "signature", dishQuality: "blue", stamina: 45, ingredients: ["wheat", "rice", "milk"] },
  { id: "prime-veggie-wheat-blend", key: "dish2110106", kind: "drink", cookware: "blender", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["wheat", "vegetable", "wheat"], quality: {"1": "purple"}, effect: "powerSow" },
  { id: "hexian-fruity-rice-drink", key: "dish2110107", kind: "drink", cookware: "blender", difficulty: "signature", dishQuality: "blue", stamina: 50, ingredients: ["rice", "apple", "plum"] },
  { id: "vibrant-veggie-juice", key: "dish2110109", kind: "drink", cookware: "blender", difficulty: "signature", dishQuality: "blue", stamina: 50, ingredients: ["redFruit", "greenVegetable", "yellowFruit"] },
  { id: "taffean-fruit-blend", key: "dish2110119", kind: "drink", cookware: "blender", difficulty: "signature", dishQuality: "blue", stamina: 40, ingredients: ["cactusFruit", "avocado", "mango"] },
  { id: "seared-seafood-platter", key: "dish2110301", kind: "bbq", cookware: "oven", difficulty: "signature", dishQuality: "purple", stamina: 80, ingredients: ["saltwaterFish", "shrimp", "shellfish"], quality: {"0": "purple"}, effect: "fishingPower" },
  { id: "pineapple-fish-skewers", key: "dish2110302", kind: "bbq", cookware: "oven", difficulty: "simple", dishQuality: "blue", stamina: 45, ingredients: ["fish", "pineapple"] },
  { id: "fried-fish-tomato-pizza", key: "dish2110303", kind: "main", cookware: "oven", difficulty: "signature", dishQuality: "blue", stamina: 60, ingredients: ["tomato", "fish", "wheat"], effect: "fishingPower" },
  { id: "fish-baked-clay-pot-rice", key: "dish2110304", kind: "main", cookware: "oven", difficulty: "simple", dishQuality: "blue", stamina: 45, ingredients: ["fish", "grain"] },
  { id: "grilled-fish-veggies", key: "dish2110305", kind: "bbq", cookware: "oven", difficulty: "simple", dishQuality: "blue", stamina: 45, ingredients: ["freshwaterFish", "vegetable"] },
  { id: "seaside-skewers", key: "dish2110307", kind: "bbq", cookware: "oven", difficulty: "signature", dishQuality: "purple", stamina: 70, ingredients: ["seafood", "fruit", "meat"], quality: {"0": "purple"}, effect: "lightSneak" },
  { id: "ocean-breeze-pizza", key: "dish2110308", kind: "main", cookware: "oven", difficulty: "signature", dishQuality: "purple", stamina: 110, ingredients: ["seafood", "vegetable", "wheat"], quality: {"2": "purple"}, effect: "quickTilling" },
  { id: "seafood-clay-pot-rice", key: "dish2110309", kind: "main", cookware: "oven", difficulty: "simple", dishQuality: "purple", stamina: 70, ingredients: ["seafood", "grain"], quality: {"0": "purple"}, effect: "lightSneak" },
  { id: "sizzling-mixed-fruit-skewers", key: "dish2110311", kind: "bbq", cookware: "oven", difficulty: "simple", dishQuality: "blue", stamina: 30, ingredients: ["fruit", "fruit"] },
  { id: "strawberry-shortcake", key: "dish2110312", kind: "dessert", cookware: "oven", difficulty: "signature", dishQuality: "blue", stamina: 50, ingredients: ["milk", "wheat", "strawberry"], effect: "spreadJoy" },
  { id: "fruity-rice-cake-trio", key: "dish2110313", kind: "dessert", cookware: "oven", difficulty: "banquet", dishQuality: "purple", stamina: 100, ingredients: ["rice", "greenFruit", "redFruit", "yellowFruit"], quality: {"0": "purple"}, effect: "powerSow" },
  { id: "wheat-cake", key: "dish2110315", kind: "dessert", cookware: "oven", difficulty: "simple", dishQuality: "blue", stamina: 35, ingredients: ["grain", "egg"] },
  { id: "steamed-rice-cake", key: "dish2110316", kind: "dessert", cookware: "oven", difficulty: "signature", dishQuality: "blue", stamina: 50, ingredients: ["grain", "rice", "milk"], effect: "spreadJoy" },
  { id: "garden-fresh-pizza", key: "dish2110317", kind: "main", cookware: "oven", difficulty: "signature", dishQuality: "blue", stamina: 60, ingredients: ["mushroom", "wheat", "cucumber"], effect: "quickTilling" },
  { id: "tricolor-veggie-rice-bake", key: "dish2110319", kind: "main", cookware: "oven", difficulty: "banquet", dishQuality: "purple", stamina: 110, ingredients: ["grain", "greenVegetable", "redVegetable", "yellowVegetable"], quality: {"0": "purple"}, effect: "powerSow" },
  { id: "seasonal-veggie-bbq-party", key: "dish2110320", kind: "bbq", cookware: "oven", difficulty: "banquet", dishQuality: "purple", stamina: 100, ingredients: ["potato", "tomato", "carrot", "cucumber"], quality: {"0": "purple", "1": "purple", "2": "purple", "3": "purple"}, effect: "quickTilling" },
  { id: "dreamy-stargazy-blueberry-pie", key: "dish2110334", kind: "dessert", cookware: "oven", difficulty: "banquet", dishQuality: "gold", stamina: 170, ingredients: ["fish", "wheat", "shellfish", "blueberry"], quality: {"3": "gold"}, effect: "mightyStrike" },
  { id: "cream-cheese-garlic-bun", key: "dish2110336", kind: "dessert", cookware: "oven", difficulty: "signature", dishQuality: "purple", stamina: 50, ingredients: ["garlic", "grain", "milk"], quality: {"0": "purple"}, effect: "quickTilling" },
  { id: "hearty-fish-veggie-ramen", key: "dish2110500", kind: "main", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 90, ingredients: ["fish", "vegetable", "wheat"], quality: {"2": "purple"}, effect: "quickTilling" },
  { id: "spicy-lobster-soup", key: "dish2110502", kind: "stew", cookware: "pot", difficulty: "signature", dishQuality: "purple", stamina: 90, ingredients: ["fruit", "pepper", "lobster"], quality: {"2": "purple"}, effect: "lightSneak" },
  { id: "rice-cake-noodles-with-veggies-mushrooms", key: "dish2110506", kind: "main", cookware: "pot", difficulty: "banquet", dishQuality: "blue", stamina: 80, ingredients: ["wheat", "rice", "mushroom", "vegetable"], effect: "mightyStrike" },
  { id: "dreamy-tomato-noodle-soup", key: "dish2110508", kind: "main", cookware: "pot", difficulty: "banquet", dishQuality: "gold", stamina: 190, ingredients: ["garlic", "wheat", "milk", "tomato"], quality: {"3": "gold"}, effect: "quickTilling" },
]

export const ingredients: Ingredient[] = (Object.keys(ingredientIcons) as Ingredient['id'][]).map(id => ({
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
  if (head === 'guides') return 'neighbors'
  if (head === 'ingredients') {
    if (id && plantEntryOf(id)) return `plants/${id}`
    if (id && ingredients.some(item => item.id === id)) return 'recipes'
    return 'plants'
  }
  if (head === 'neighbors' || head === 'recipes' || head === 'plants' || head === 'creatures') {
    return id ? `${head}/${id}` : head
  }
  return 'neighbors'
}
const dishQualityRank: Record<DishQuality, number> = { white: 1, blue: 2, purple: 3, gold: 4 }
export function compareOptionalNumber(a: number | undefined, b: number | undefined, dir: 'asc' | 'desc') {
  if (a === undefined && b === undefined) return 0
  if (a === undefined) return 1
  if (b === undefined) return -1
  return dir === 'asc' ? a - b : b - a
}
export function catalogRows(section: Section, language: Language, query: string, kind: string, conditions: Conditions = {}, recipeFilters: RecipeFilters = {}) {
  const name = (key: Name) => nameOf(language, key)
  const rows = section === 'neighbors'
    ? neighbors.map(n => ({
      id: n.id, title: name(n.key), tags: [...n.gifts, ...(preferenceNotes[n.key].avoid ?? [])].map(g => name(g.key)).concat(
        [...preferenceNotes[n.key].positive, ...preferenceNotes[n.key].negative].map(tag => catalogText[language].prefTags[tag]),
        n.encounterZone ? [catalogText[language].kinds[n.encounterZone]] : []),
      kinds: n.encounterZone ? [n.encounterZone] : [],
      image: neighborPortraits[n.key].url,
    }))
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
      id: r.id, title: name(r.key),
      tags: [name(r.cookware), ...new Set(r.ingredients.map(name)), ...(r.effect ? [catalogText[language].recipeEffects[r.effect]] : [])],
      kinds: [r.kind],
      image: recipeIcons[r.key].url,
    })) : section === 'plants' ? [...ingredients.filter(i => i.plant).map(i => ({
      id: i.id, title: name(i.id), tags: i.recipes.map(id => name(recipes.find(r => r.id === id)!.key)),
      kinds: [i.plant!], image: ingredientIcons[i.id].url,
    })), ...Array.from(flowers, ([id, flower]) => ({
      id, title: flower.name, tags: [flower.species, ...flowerAliases(flower.species)], kinds: ['flowers'],
      image: flowerArt.get(id)?.path ?? '',
    }))] : creatures.filter(c => matchesConditions(c, conditions)).map(creature => ({
      id: creature.id,
      title: creatureName(language, creature),
      tags: [creature.id, creature.group, creature.region, creature.habitat, creature.season, creature.activeTime, creature.weather].flatMap(k => languages.map(l => term(l, k))),
      kinds: [creature.category],
      image: creature.icon ?? '',
      creature,
    }))
  const needle = query.trim().toLocaleLowerCase(language)
  return rows.filter(r => (!kind || r.kinds.some(k => k === kind)) &&
    [r.title, ...r.tags].some(s => s.toLocaleLowerCase(language).includes(needle)))
}
