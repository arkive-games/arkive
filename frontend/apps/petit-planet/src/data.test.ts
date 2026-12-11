import { describe, expect, it } from 'vitest'
import { catalogRows, catalogText, creatures, dislikedBy, ingredientLabel, ingredientQualityLabel, ingredients, languages, likedBy, preferenceNotes, nameOf, neighbors, plantEntryOf, recipes, resolvePublicRoute } from './data'
import { creatureById, creatureCategories, groupsFor, optionsFor, term } from './creatures'
import { crewPortraits, ingredientIcons, neighborPortraits, recipeIcons } from './artwork'
import { draftArtworkQuality, recipeArtworkQuality } from './artworkQuality'
import { crosses, flowerAliases, flowerArt, flowerName, flowers, flowerSpeciesLabel, timelines } from './flowers'
import { cropProfile, cropsForRecipe, cropLabels } from './cropForms'

describe('Petit Planet encyclopedia', () => {
  it('uses only the verified target grade for draft previews', () => {
    for (const row of creatures) expect(draftArtworkQuality('creatures', row.id)).toBe(row.quality)
    for (const row of recipes) expect(draftArtworkQuality('recipes', row.id)).toBe(recipeArtworkQuality(row))
    for (const section of ['recipes', 'creatures', 'plants', 'neighbors'] as const) {
      expect(draftArtworkQuality(section, '')).toBeUndefined()
    }
    expect(draftArtworkQuality('plants', 'carrot')).toBe('blue')
    expect(draftArtworkQuality('plants', 'specimen-50134')).toBeUndefined()
  })
  it('tints only corroborated finished dishes, never ingredients or conflicting records', () => {
    const dish = (id: string) => recipes.find(recipe => recipe.id === id)!
    expect(recipeArtworkQuality(dish('dreamy-fresh-catch-sushi'))).toBe('gold')
    expect(recipeArtworkQuality(dish('beetle-bun'))).toBe('purple')
    expect(recipeArtworkQuality(dish('mushroom-soup'))).toBe('blue')
    expect(recipeArtworkQuality(dish('grandmas-rice'))).toBe('purple')
    expect(recipeArtworkQuality(dish('rainbow-salad'))).toBe('blue')
    expect(recipeArtworkQuality({ ...dish('dreamy-fresh-catch-sushi'), dishQuality: 'blue' })).toBeUndefined()
  })

  it.each(languages)('localizes all 95 flower cultivar names with zero CJK leaks in en-US and keeps bilingual search in %s', language => {
    const cjk = /[\u3400-\u9fff\uf900-\ufaff]/
    const ids = (query: string) => catalogRows('plants', language, query, 'flowers').map(row => row.id)
    const daisy = flowers.get('flower-56005')!
    expect(ids('  dAiSy  ')).toHaveLength(6)
    expect([...ids('Daisy')].sort()).toEqual([...ids(daisy.species)].sort())
    expect(ids(daisy.name)).toEqual(['flower-56005'])
    expect(ids(daisy.nameEn)).toEqual(['flower-56005'])
    expect(flowerName('flower-50202', 'en-US')).toBe('Yellow Daisy')
    expect(flowerName('flower-50202', 'zh-CN')).toBe('黄雏菊')
    for (const [id, info] of flowers) {
      expect(info.nameEn.trim().length).toBeGreaterThan(0)
      expect(cjk.test(info.nameEn)).toBe(false)
      expect(cjk.test(flowerName(id, 'en-US'))).toBe(false)
    }
    for (const row of catalogRows('plants', 'en-US', '', 'flowers')) {
      expect(cjk.test(row.title)).toBe(false)
    }
    for (const species of new Set([...flowers.values()].map(flower => flower.species))) {
      expect(cjk.test(flowerSpeciesLabel(species, 'en-US'))).toBe(false)
      for (const alias of flowerAliases(species)) {
        expect([...ids(alias)].sort()).toEqual([...ids(species)].sort())
      }
    }
    for (const [alias, count] of [['Petunia', 6], ['Zinnia', 2]] as const) {
      expect(ids(alias)).toHaveLength(count)
      for (const id of ids(alias)) {
        expect(timelines(id)).toEqual([])
        if (alias === 'Zinnia') expect(flowers.get(id)?.method).toBe('unknown')
      }
    }
  })
  it('ships only the matching local icons and leaves both zinnias unillustrated', () => {
    expect(flowerArt.size).toBe(93)
    expect([...flowers.keys()].filter(id => !flowerArt.has(id)).sort()).toEqual(['flower-50146', 'flower-50148'])
    for (const [id, path] of flowerArt) expect(path).toBe('/assets/flowers/' + id + '.webp')
  })
  it('preserves direct links to game history independently of encyclopedia aliases', () => {
    expect(resolvePublicRoute('changelog')).toBe('changelog')
    expect(resolvePublicRoute('/changelog/')).toBe('changelog')
    expect(resolvePublicRoute('unknown')).toBe('neighbors')
  })
  it.each(languages)('finds a gift, opens its recipe and derives the recipient in %s', language => {
    const recipe = recipes[0]
    const label = nameOf(language, recipe.key)!
    expect(catalogRows('neighbors', language, label, '').map(n => n.id)).toEqual(['neighbor-yunguo'])
    expect(neighbors[0].gifts.find(g => g.key === recipe.key)?.recipe).toBe(recipe.id)
    expect(likedBy(recipe).map(n => n.id)).toEqual([neighbors[0].id])
  })
  it.each(languages)('localizes all entries, profiles and referenced gifts in %s', language => {
    const locale = catalogText[language]
    expect(catalogRows('neighbors', language, '', '')).toHaveLength(15)
    expect(neighbors).toHaveLength(10)
    expect(catalogRows('recipes', language, '', '')).toHaveLength(157)
    expect(new Set(neighbors.map(n => neighborPortraits[n.key].url)).size).toBe(neighbors.length)
    const neighborAssetFiles = new Set(
      Object.keys(import.meta.glob('../public/assets/neighbors/*.png')).map(p => p.replace('../public', '')),
    )
    for (const portrait of [...Object.values(neighborPortraits), ...Object.values(crewPortraits)]) {
      expect(neighborAssetFiles.has(portrait.url)).toBe(true)
    }
    for (const row of catalogRows('neighbors', language, '', 'starfolk')) {
      expect(row.image).toMatch(/^\/assets\/neighbors\/local\d+\.png$/)
    }
    expect(new Set(recipes.map(r => recipeIcons[r.key].source)).size).toBe(recipes.length)
    expect(new Set(recipes.map(r => recipeIcons[r.key].url).filter(Boolean)).size).toBe(recipes.length)
    const recipeAssetFiles = new Set(
      Object.keys(import.meta.glob('../public/assets/recipes/*.png')).map(p => p.replace('../public', '')),
    )
    for (const recipe of recipes) {
      expect(recipeAssetFiles.has(recipeIcons[recipe.key].url)).toBe(true)
    }
    for (const { key } of recipes.filter(r => /^dish\d+$/.test(r.key))) {
      expect(recipeIcons[key]).toEqual({ url: `/assets/recipes/${key}.png`, source: `https://xbgd.pid.im/cooking/${key.slice(4)}/` })
    }
    expect(new Set(recipes.map(r => r.id)).size).toBe(recipes.length)
    for (const n of neighbors) {
      expect(locale.profiles[n.key]).toBeTruthy()
      for (const gift of n.gifts) {
        expect(nameOf(language, gift.key)).toBeTruthy()
        if (gift.recipe) expect(recipes.find(r => r.id === gift.recipe)?.key).toBe(gift.key)
      }
    }
    for (const recipe of recipes) {
      const label = nameOf(language, recipe.key)
      expect(label).toBeTruthy()
      if (language === 'en-US') expect(label).not.toMatch(/[\u3400-\u9fff]/)
      expect(recipe.ingredients.every(ingredient => {
        const ing = nameOf(language, ingredient)
        return Boolean(ing) && (language !== 'en-US' || !/[\u3400-\u9fff]/.test(ing))
      })).toBe(true)
    }
    expect(catalogRows('neighbors', language, nameOf(language, 'donut'), 'taffehT31').map(r => r.id)).toEqual(['neighbor-tika'])
  })
  it.each(languages)('groups neighbors by verified encounter location while keeping Yunguo unzoned in %s', language => {
    expect(catalogRows('neighbors', language, '', 'starfolk')).toHaveLength(5)
    expect(catalogRows('neighbors', language, catalogText[language].crewPlaces.museum, 'starfolk').map(n => n.id)).toEqual(['neighbor-local7'])
    expect(catalogRows('neighbors', language, '', 'taffehT31').map(n => n.id)).toEqual(['neighbor-msafiri', 'neighbor-tika', 'neighbor-harpeno'])
    expect(catalogRows('neighbors', language, '', 'hexiaH83').map(n => n.id)).toEqual(['neighbor-isaki', 'neighbor-duojielang', 'neighbor-maman'])
    expect(catalogRows('neighbors', language, '', 'hexiaH84').map(n => n.id)).toEqual(['neighbor-medowlyn', 'neighbor-heyu', 'neighbor-rebella'])
    expect(neighbors.find(n => n.key === 'yunguo')?.encounterZone).toBeUndefined()
  })
  it.each(languages)('matches ingredients within the selected recipe type in %s', language => {
    const query = nameOf(language, 'mushroom')!
    expect(catalogRows('recipes', language, query, 'soup').map(r => r.id)).toContain('mushroom-soup')
    expect(catalogRows('recipes', language, query, 'dessert').map(r => r.id)).not.toContain('mushroom-soup')
  })
  it.each(languages)('exposes eight unmerged recipe categories without dropping any dish in %s', language => {
    const categories = ['main', 'soup', 'stirFry', 'stew', 'fried', 'bbq', 'dessert', 'drink'] as const
    const ids = categories.flatMap(facet => catalogRows('recipes', language, '', facet).map(row => row.id))
    expect(ids.sort()).toEqual(recipes.map(row => row.id).sort())
    expect(catalogRows('recipes', language, '', 'fried').map(r => r.id)).toContain('mushroom-bbq')
    expect(catalogRows('recipes', language, '', 'dessert').map(r => r.id)).toEqual(expect.arrayContaining(['bamboo-apple-ice', 'wheat-cake', 'crimson-tassel-peach-bun']))
  })

  it.each(languages)('filters recipes by cookware, difficulty, effect toggle and sorts with unknowns last in %s', language => {
    for (const filter of [{ hasEffect: true }, { cookware: 'oven' }, { cookware: 'any' }, { difficulty: 'banquet' }, { difficulty: 'signature' }, { difficulty: 'special' }] as const) {
      const expected = recipes.filter(r => 'hasEffect' in filter ? Boolean(r.effect) : 'cookware' in filter ? r.cookware === filter.cookware : r.difficulty === filter.difficulty)
      expect(expected.length).toBeGreaterThan(0)
      expect(catalogRows('recipes', language, '', '', {}, filter).map(r => r.id)).toEqual(expected.map(r => r.id))
    }
    // Every recipe is partitioned cleanly by the four cookware values
    const cookwareIds = (['blender', 'oven', 'pot', 'any'] as const).flatMap(c =>
      catalogRows('recipes', language, '', '', {}, { cookware: c }).map(r => r.id))
    expect(cookwareIds.sort()).toEqual(recipes.map(r => r.id).sort())
    // Special/secret recipes are not forced into simple/signature/banquet
    const standardDiffIds = (['simple', 'signature', 'banquet'] as const).flatMap(d =>
      catalogRows('recipes', language, '', '', {}, { difficulty: d }).map(r => r.id))
    expect(standardDiffIds).not.toContain('bamboo-apple-ice')
    expect(standardDiffIds).not.toContain('mushroom-bbq')
    // Combined filter: pot + simple + hasEffect
    const combo = catalogRows('recipes', language, '', 'soup', {}, { cookware: 'pot', difficulty: 'simple', hasEffect: true })
    expect(combo.map(r => r.id)).toEqual(['tomato-lobster-soup', 'four-seasons-soup'])

    // Stamina sorting: ascending & descending, all 157 dishes have verified stamina
    const unconfirmedIds = recipes.filter(r => r.stamina === undefined).map(r => r.id)
    expect(unconfirmedIds).toHaveLength(0)
    const stamAsc = catalogRows('recipes', language, '', '', {}, { sort: 'staminaAsc' }).map(r => r.id)
    const stamDesc = catalogRows('recipes', language, '', '', {}, { sort: 'staminaDesc' }).map(r => r.id)
    expect(stamAsc[0]).toBe('mushroom-soup')
    const knownStamina = recipes.flatMap(r => r.stamina === undefined ? [] : [r.stamina]).sort((a,b) => a-b)
    const staminaValues = (ids: string[]) => ids.map(id => recipes.find(r => r.id === id)?.stamina)
    expect(staminaValues(stamAsc)).toEqual(knownStamina)
    expect(staminaValues(stamDesc)).toEqual([...knownStamina].reverse())

    // Dish quality sorting (distinct from ingredient quality!): ascending & descending, all 157 corroborated
    const beetle = recipes.find(r => r.id === 'beetle-bun')!
    expect(beetle.stamina).toBe(80)
    expect(beetle.quality).toEqual({ 0: 'purple' })
    expect(beetle.dishQuality).toBe('purple')
    const unconfirmedQualityIds = recipes.filter(r => r.dishQuality === undefined).map(r => r.id)
    expect(unconfirmedQualityIds).toHaveLength(0)
    const qualAsc = catalogRows('recipes', language, '', '', {}, { sort: 'qualityAsc' }).map(r => r.id)
    const qualDesc = catalogRows('recipes', language, '', '', {}, { sort: 'qualityDesc' }).map(r => r.id)
    expect(qualAsc[0]).toBe('mushroom-soup')
    expect(recipes.find(r => r.id === qualAsc[qualAsc.length - 1])?.dishQuality).toBe('gold')
    expect(recipes.find(r => r.id === qualDesc[0])?.dishQuality).toBe('gold')
  })

  it.each(languages)('keeps plant entries linked and retains non-plant recipe ingredient data in %s', language => {
    const select = (section: 'plants' | 'creatures', kind: string) =>
      catalogRows(section, language, '', kind).map(row => row.id)
    expect(ingredients.filter(i => i.kind === 'item')).toHaveLength(11)
    expect(ingredients.filter(i => i.kind === 'group').map(i => i.id)).toEqual(['fruit'])
    expect(Object.keys(ingredientIcons)).toHaveLength(11)
    expect(select('plants', 'crop')).toHaveLength(85)
    expect(select('plants', 'forage')).toHaveLength(5)
    expect(select('plants', 'scenery')).toHaveLength(20)
    expect(select('plants', 'flowers')).toHaveLength(95)
    for (const item of ingredients) {
      expect(item.recipes.length).toBeGreaterThan(0)
      expect(item.recipes).toEqual(recipes.filter(r => r.ingredients.some(slot => slot === item.id)).map(r => r.id))
      expect(Boolean(plantEntryOf(item.id))).toBe(Boolean(item.plant))
    }
    expect(ingredients.filter(i => i.obtain).map(i => i.id)).toEqual(['rice'])
  })

  it.each(languages)('separates grain alternatives from exact crop slots in %s', language => {
    expect(cropsForRecipe('carrot-stew')).toEqual(['carrot'])
    expect(cropsForRecipe('grain-milk')).toEqual(['wheat', 'rice', 'corn'])
    expect(catalogRows('plants', language, catalogText[language].cropForms.purpleGrain, 'crop').map(v => v.id).sort()).toEqual(['corn', 'rice', 'wheat'])
    for (const crop of ['carrot', 'wheat', 'rice', 'corn']) {
      const profile = cropProfile(crop)!
      expect(recipes.find(r => r.id === profile.recipe)?.quality).toEqual({ 0: 'purple' })
      for (const label of cropLabels(crop, language)) expect(catalogRows('plants', language, label, 'crop').map(v => v.id)).toContain(crop)
    }
    expect(cropProfile('carrot')!.forms[1].observation).toBeUndefined()
  })
  it.each(languages)('lists all 317 matched creatures with bilingual names, blue-minimum quality, local icons and catch conditions in %s', language => {
    const all = catalogRows('creatures',language,'','')
    expect(catalogRows('creatures', language, '001', '')).toEqual([])
    expect(new Set(all.map(c => c.id)).size).toBe(317)
    for (const [kind, count] of [['water',139],['land',96],['coast',82]] as const)
      expect(catalogRows('creatures',language,'',kind)).toHaveLength(count)
    const creatureAssetFiles = new Set(
      Object.keys(import.meta.glob('../public/assets/creatures/*.png')).map(p => p.replace('../public', '')),
    )
    for (const c of creatures) {
      expect(c.icon).toMatch(/^\/assets\/creatures\//)
      expect(creatureAssetFiles.has(c.icon)).toBe(true)
      expect(['blue', 'purple', 'gold']).toContain(c.quality)
      const values: Record<string,string> = catalogText[language].creatureTerms
      for (const key of [c.id,c.quality,c.group,c.region,c.habitat,c.season,c.activeTime,c.weather]) {
        expect(values[key]).toBeTruthy()
        if(language==='en-US') expect(values[key]).not.toMatch(/[\u3400-\u9fff]/)
      }
    }
    const filters = {region:'hexia', habitat:'river', season:'winter', activeTime:'nighttime', weather:'rainy'}
    expect(catalogRows('creatures',language,'Grass Carp','water',filters)).toHaveLength(1)
    expect(catalogRows('creatures',language,'Grass Carp','water',{...filters,habitat:'mountainlake'})).toHaveLength(0)
    const cyWater = catalogRows('creatures', language, 'cy', 'water')
    expect(cyWater[0]?.id).toBe('creature-water-41002')
    expect(cyWater.map(c => c.id)).not.toContain('creature-water-41071')
    expect(catalogRows('creatures', language, 'caoyu', 'water')[0]?.id).toBe('creature-water-41002')
    expect(catalogRows('creatures', language, '兰螳', 'land')[0]?.id).toBe('creature-land-44056')
    expect(catalogRows('creatures',language,'Silver Arowana','water',{group:'overtheflowingstreamssnowfall',quality:'gold'}).map(c => c.id)).toEqual(['creature-water-41104'])
    expect(catalogRows('creatures',language,'Sheepshead Wrasse','water',{group:'overtheabyssaldeepssnowfall',quality:'gold'}).map(c => c.id)).toEqual(['creature-water-41329'])
    expect(catalogRows('creatures',language,'Blizzard Leopard Gecko','land',{group:'entomicchorusoftheforestsnowfall',habitat:'cliff',quality:'gold'}).map(c => c.id)).toEqual(['creature-land-44164'])
    expect(catalogRows('creatures',language,'White Scarab Beetle','land',{group:'entomicchorusoftheforestsnowfall',season:'summer',quality:'blue'}).map(c => c.id)).toEqual(['creature-land-44155'])
    expect(catalogRows('creatures',language,'White Scarab Beetle','land',{group:'entomicchorusoftheforestsnowfall',season:'winter'})).toHaveLength(0)
    expect(catalogRows('creatures',language,'Giant Isopod','coast',{group:'wherethetidesbreaksnowfall',quality:'gold'}).map(c => c.id)).toEqual(['creature-coast-43120'])
    expect(catalogRows('creatures',language,'Orchid Mantis','land',{quality:'gold'})).toHaveLength(1)
    expect(catalogRows('creatures',language,'Six-Spot Ground Beetle','land',{quality:'blue'}).map(c => c.id)).toEqual(['creature-land-44084'])
    const morning = { region: 'isletspecialtyfromhexiazoneh83', habitat: 'intertidalzone', activeTime: 'daytime' }
    expect(catalogRows('creatures',language,'Morning Sun Star','coast',morning).map(c => c.id)).toEqual(['creature-coast-43061'])
    expect(catalogRows('creatures',language,'Morning Sun Star','coast',{ ...morning, activeTime: 'nighttime' })).toHaveLength(0)
  })

  it.each(languages)('exposes complete per-category creature collection groups and scoped condition options in %s', language => {
    const expectedGroups = {
      water: [
        ['glidingthroughtheseasons', 20],
        ['glidingthroughtheseasonsspecialty', 8],
        ['intotheopensea', 16],
        ['wintertidedenizens', 20],
        ['springtideroamers', 19],
        ['sereneisletwatershexia', 8],
        ['azureisletwatershexia', 8],
        ['sereneisletwaterstaffeh', 8],
        ['azureisletwaterstaffeh', 8],
        ['overtheflowingstreamssnowfall', 12],
        ['overtheabyssaldeepssnowfall', 12],
      ],
      land: [
        ['perennialchorusground', 9],
        ['perennialchoruseyelevel', 8],
        ['perennialchorusoverhead', 9],
        ['perennialchorusspecialty', 8],
        ['winterschirpingchorus', 17],
        ['springschirpingchorus', 17],
        ['isletflutterershexia', 8],
        ['isletfluttererstaffeh', 8],
        ['entomicchorusoftheforestsnowfall', 12],
      ],
      coast: [
        ['eversurgingtides', 22],
        ['eversurgingtidesspecialty', 4],
        ['wintertiderising', 14],
        ['springkissedshores', 14],
        ['isletshoreshexia', 8],
        ['isletshorestaffeh', 8],
        ['wherethetidesbreaksnowfall', 12],
      ],
    } as const

    for (const category of creatureCategories) {
      const expected = expectedGroups[category]
      const groups = groupsFor(category)
      expect(groups).toEqual(expected.map(([key]) => key))
      expect(optionsFor('quality', category)).toEqual(['blue', 'purple', 'gold'])
      let total = 0
      for (const [groupKey, expectedCount] of expected) {
        const label = term(language, groupKey)
        expect(label).toBeTruthy()
        if (language === 'en-US') expect(label).not.toMatch(/[\u3400-\u9fff]/)
        const rows = catalogRows('creatures', language, '', category, { group: groupKey })
        expect(rows).toHaveLength(expectedCount)
        expect(rows.every(row => {
          const entry = creatureById.get(row.id)
          return entry?.group === groupKey && entry?.category === category
        })).toBe(true)
        total += rows.length
      }
      expect(total).toBe(catalogRows('creatures', language, '', category).length)
    }

    // Combined group + condition + search filtering
    expect(catalogRows('creatures', language, '', 'water', { group: 'glidingthroughtheseasons', habitat: 'river' }).length).toBeGreaterThan(0)
    expect(catalogRows('creatures', language, '', 'water', { group: 'intotheopensea', habitat: 'river' })).toHaveLength(0)
    expect(catalogRows('creatures', language, 'Grass Carp', 'water', { group: 'glidingthroughtheseasons' })).toHaveLength(1)
    expect(catalogRows('creatures', language, '', 'land', { group: 'glidingthroughtheseasons' })).toHaveLength(0)

    // Condition options are scoped to each category so irrelevant habitats do not clutter subcategories
    expect(optionsFor('habitat', 'water').sort()).toEqual(['coastalwaters', 'lowlandlake', 'mountainlake', 'river', 'waterfalldownstream'])
    expect(optionsFor('habitat', 'land')).not.toContain('intertidalzone')
    expect(optionsFor('habitat', 'land')).not.toContain('coastalwaters')
    expect(optionsFor('habitat', 'coast')).toEqual(['intertidalzone'])
  })

  it('safely redirects legacy ingredient routes to plant entries or live catalogs', () => {
    expect(resolvePublicRoute('ingredients')).toBe('plants')
    expect(resolvePublicRoute('ingredients/')).toBe('plants')
    expect(resolvePublicRoute('ingredients/shoot')).toBe('plants/shoot')
    expect(resolvePublicRoute('ingredients/rice')).toBe('plants/rice')
    expect(resolvePublicRoute('ingredients/fruit')).toBe('recipes')
    expect(resolvePublicRoute('ingredients/unknown')).toBe('plants')
    expect(resolvePublicRoute('guides')).toBe('neighbors')
    expect(resolvePublicRoute('plants/tomato')).toBe('plants/tomato')
    expect(resolvePublicRoute('plants/crop')).toBe('plants/crop')
    expect(resolvePublicRoute('plants/flowers')).toBe('plants/flowers')
    expect(resolvePublicRoute('plants/scenery')).toBe('plants/scenery')
    expect(resolvePublicRoute('plants/forage')).toBe('plants/forage')
    expect(resolvePublicRoute('plants/specimen-30222')).toBe('plants/specimen-30222')
    expect(resolvePublicRoute('creatures')).toBe('creatures')
    expect(resolvePublicRoute('creatures/water')).toBe('creatures/water')
    expect(resolvePublicRoute('creatures/land')).toBe('creatures/land')
    expect(resolvePublicRoute('creatures/coast')).toBe('creatures/coast')
    expect(resolvePublicRoute('creatures/creature-water-41002')).toBe('creatures/creature-water-41002')
  })

  it('resolves every cross within its species and keeps both equal parent slots', () => {
    expect(crosses).toHaveLength(48)
    expect(new Set([...flowers.values()].map(f => f.species)).size).toBe(15)
    for (const c of crosses) {
      expect(flowers.has(c.result)).toBe(true)
      for (const p of c.parents) expect(flowers.get(p)?.species).toBe(flowers.get(c.result)?.species)
      expect(timelines(c.result)[0].at(-1)).toEqual(c)
    }
    const choose = (id: string, a: string, b: string) => ({result: id, parents: [a, b] as [string, string]})
    const alternatives = [choose('x','a','b'), choose('x','c','c'), choose('z','x','x')]
    expect(timelines('z', alternatives)).toEqual([[alternatives[0],alternatives[2]], [alternatives[1],alternatives[2]]])
  })

  it('uses the recorded pot and ingredient slots for the slushie', () => {
    expect(recipes[0]).toMatchObject({ cookware: 'pot', ingredients: ['shoot', 'fruit'], quality: { 1: 'purple' }, unlock: 'friend' })
  })

  it('keeps recipe quality separate from ingredient thresholds for cross-checked dishes', () => {
    expect(recipes.find(r => r.id === 'pork-egg-custard')).toMatchObject({ dishQuality: 'blue' })
    expect(recipes.find(r => r.id === 'fruit-seafood')).toMatchObject({ dishQuality: 'blue' })
    expect(recipes.find(r => r.id === 'floral-milk')).toMatchObject({ dishQuality: 'blue' })
    expect(recipes.find(r => r.id === 'pineapple-carrot-juice')).toMatchObject({ dishQuality: 'blue' })
    expect(recipes.find(r => r.id === 'vegetable-mash')).toMatchObject({ difficulty: 'simple', quality: { 0: 'purple' } })
    expect(recipes.find(r => r.id === 'pineapple-rice')).toMatchObject({ difficulty: 'simple', quality: { 0: 'purple' } })
  })

  it.each([
    ['carrot-stew', 'carrot', 'meat', 0],
    ['grain-milk', 'grain', 'milk', 0],
    ['four-seasons-soup', 'fruit', 'vegetable', 0],
    ['chilled-fruit-noodles', 'fruit', 'wheat', 1],
    ['seafood-noodles', 'seafood', 'wheat', 0],
    ['fruit-fish-pot', 'fruit', 'fish', 1],
  ] as const)('indexes only the documented purple slot in %s', (id, first, second, slot) => {
    const recipe = recipes.find(r => r.id === id)!
    expect(recipe.ingredients).toEqual([first, second])
    expect(recipe.quality).toEqual({ [slot]: 'purple' })
    const graded = recipe.ingredients[slot], plain = recipe.ingredients[1 - slot]
    for (const language of languages) {
      const matches = (query: string) => catalogRows('recipes', language, query, '').map(row => row.id)
      for (const grade of [
        catalogText[language].ingredientQualities.purple,
        catalogText[language].quality.purple,
        catalogText[language].dishQualities.purple,
      ]) {
        const qualified = (key: typeof graded) => [grade, nameOf(language, key).toLowerCase()].join(language === 'zh-CN' ? '' : ' ')
        expect(matches(qualified(graded))).toContain(id)
        expect(matches(qualified(plain))).not.toContain(id)
      }
      expect(matches(nameOf(language, graded))).toContain(id)
    }
  })

  it('formats blue and purple ingredient requirements with >= while keeping gold, color groups, and dish qualities unchanged', () => {
    expect(ingredientLabel('zh-CN', 'carrot', 'purple')).toBe('≥紫色 胡萝卜')
    expect(ingredientLabel('zh-CN', 'grain', 'purple')).toBe('≥紫色 谷物')
    expect(ingredientLabel('zh-CN', 'fruit', 'purple')).toBe('≥紫色 水果')
    expect(ingredientLabel('zh-CN', 'wheat', 'purple')).toBe('≥紫色 小麦')
    expect(ingredientLabel('zh-CN', 'seafood', 'purple')).toBe('≥紫色 海鲜')
    expect(ingredientLabel('zh-CN', 'fish', 'purple')).toBe('≥紫色 鱼')
    expect(ingredientLabel('zh-CN', 'vegOrMeat', 'purple')).toBe('≥紫色 素菜或荤菜')
    expect(ingredientLabel('zh-CN', 'wheat', 'blue')).toBe('≥蓝色 小麦')
    expect(ingredientLabel('zh-CN', 'grain', 'gold')).toBe('金色 谷物')
    expect(ingredientLabel('zh-CN', 'blueFruit')).toBe('蓝色水果')

    expect(ingredientLabel('en-US', 'carrot', 'purple')).toBe('≥Purple Carrot')
    expect(ingredientLabel('en-US', 'wheat', 'blue')).toBe('≥Blue Wheat')
    expect(ingredientLabel('en-US', 'grain', 'gold')).toBe('Gold Grain')
    expect(ingredientLabel('en-US', 'blueFruit')).toBe('Blue fruit')

    expect(ingredientQualityLabel('zh-CN', 'purple')).toBe('≥紫色')
    expect(ingredientQualityLabel('zh-CN', 'blue')).toBe('≥蓝色')
    expect(ingredientQualityLabel('zh-CN', 'gold')).toBe('金色')
    expect(ingredientQualityLabel('en-US', 'purple')).toBe('≥Purple')
    expect(ingredientQualityLabel('en-US', 'blue')).toBe('≥Blue')
    expect(ingredientQualityLabel('en-US', 'gold')).toBe('Gold')

    for (const language of languages) {
      for (const value of Object.values(catalogText[language].dishQualities)) expect(value).not.toContain('≥')
      for (const value of Object.values(catalogText[language].quality)) expect(value).not.toContain('≥')
    }

    const colorIngredients = new Set(['blueFruit', 'greenFruit', 'redFruit', 'yellowFruit', 'greenVegetable', 'redVegetable', 'yellowVegetable'])
    for (const recipe of recipes) {
      recipe.ingredients.forEach((key, index) => {
        if (!colorIngredients.has(key)) return
        expect(recipe.quality?.[index]).toBeUndefined()
        for (const language of languages) {
          expect(ingredientLabel(language, key, recipe.quality?.[index])).not.toContain('≥')
        }
      })
    }

    const zhMatch = (query: string) => catalogRows('recipes', 'zh-CN', query, '').map(row => row.id)
    for (const query of ['紫色', '紫色胡萝卜', '紫色 胡萝卜', '≥紫色 胡萝卜', '≥紫色', '≥紫色胡萝卜']) {
      expect(zhMatch(query)).toContain('carrot-stew')
    }
    for (const query of ['蓝色', '蓝色小麦', '≥蓝色', '≥蓝色小麦']) {
      expect(zhMatch(query)).toContain('waffle-fruit-tea')
    }
    expect(zhMatch('≥蓝色')).toEqual(['waffle-fruit-tea'])
    expect(zhMatch('蓝色水果')).toContain('blueberry-peach-bun')
    expect(zhMatch('≥紫色小麦')).toContain('blueberry-peach-bun')
    expect(zhMatch('金色' + nameOf('zh-CN', 'rice'))).toContain('dreamy-golden-fried-rice')
    expect(zhMatch('≥金色')).toEqual([])

    const enMatch = (query: string) => catalogRows('recipes', 'en-US', query, '').map(row => row.id)
    for (const query of ['Purple', 'PurpleCarrot', '≥PurpleCarrot', 'Purple Carrot', '≥Purple', '≥Purple Carrot']) {
      expect(enMatch(query)).toContain('carrot-stew')
    }
    for (const query of ['Blue', 'Blue Wheat', '≥Blue', '≥Blue Wheat']) {
      expect(enMatch(query)).toContain('waffle-fruit-tea')
    }
    expect(enMatch('≥Blue')).toEqual(['waffle-fruit-tea'])
    expect(enMatch('Blue fruit')).toContain('blueberry-peach-bun')
    expect(enMatch('≥Purple Wheat')).toContain('blueberry-peach-bun')
    expect(enMatch('Gold Rice')).toContain('dreamy-golden-fried-rice')
    expect(enMatch('≥Gold')).toEqual([])
  })

  it('resolves legacy aliases, bilingual titles, blue-colored fruit, and Miracle Feast dishes', () => {
    for (const language of languages) {
      expect(catalogRows('recipes', language, '果香鱼壶', '').map(r => r.id)).toContain('fruit-fish-pot')
      expect(catalogRows('recipes', language, '果香鱼盅', '').map(r => r.id)).toContain('fruit-fish-pot')
      expect(catalogRows('recipes', language, '梦幻甜莓甜梦汁', '').map(r => r.id)).toContain('dreamy-melonberry-juice')
      expect(catalogRows('recipes', language, 'Orchard Party No. 1', '').map(r => r.id)).toEqual(['orchard-party-no-1'])
      expect(catalogRows('recipes', language, '树果一号派对', '').map(r => r.id)).toEqual(['orchard-party-no-1'])
    }
    expect(recipes.find(r => r.id === 'blueberry-peach-bun')).toMatchObject({
      ingredients: ['wheat', 'blueFruit'],
      quality: { 0: 'purple' },
      eventNeighbor: 'maman',
      unlock: 'friendActivity',
    })
    const miracles = recipes.filter(r => r.unlock === 'miracle')
    expect(miracles).toHaveLength(8)
    expect(new Set(miracles.map(r => r.kind)).size).toBe(8)
    expect(miracles.every(r => r.cookware === 'any' && r.stamina === 180 && r.dishQuality === 'gold' && r.ingredients.length === 0)).toBe(true)
  })

  it.each(languages)('keeps gift sentiment, labels and backlinks distinct in %s', language => {
    for (const n of neighbors) {
      const notes = preferenceNotes[n.key]
      expect(n.gifts.length).toBeGreaterThan(0)
      expect(notes.positive.length).toBeGreaterThan(0)
      expect(notes.negative.length + (notes.avoid?.length ?? 0)).toBeGreaterThan(0)
      for (const tag of [...notes.positive, ...notes.negative]) expect(catalogText[language].prefTags[tag]).toBeTruthy()
      for (const gift of notes.avoid ?? []) expect(n.gifts.some(g => g.key === gift.key)).toBe(false)
    }
    const salad = recipes.find(r => r.id === 'rainbow-salad')!
    expect(likedBy(salad)).toEqual([])
    expect(dislikedBy(salad).map(n => n.key)).toEqual(['msafiri'])
    expect(catalogRows('neighbors', language, catalogText[language].prefTags.farm, '').map(n => n.id)).toContain('neighbor-yunguo')
  })

  it('keeps event donors separate from recipients and story rewards', () => {
    const p04 = {
      carapulcra: 'harpeno', mushroomBbq: 'rebella', slushie: 'yunguo',
      citrusBun: 'maman', crimsonBun: 'maman', campFish: 'msafiri', cloudCookies: 'medowlyn', donut: 'tika',
    }
    for (const [key, eventNeighbor] of Object.entries(p04)) {
      const recipe = recipes.find(r => r.key === key)!
      expect(recipe).toMatchObject({ unlock: 'friend', eventNeighbor })
      expect(neighbors.find(n => n.key === eventNeighbor)).toBeDefined()
    }
    expect(recipes.find(r => r.key === 'waffleTea')).toMatchObject({ unlock: 'story' })
    expect(recipes.find(r => r.key === 'waffleTea')?.eventNeighbor).toBeUndefined()
    expect(likedBy(recipes.find(r => r.key === 'campFish')!)).toEqual([])
  })
  it('preserves sourced birthdays and complete verified size precision for all 317 creatures', () => {
    expect(neighbors.every(n => n.birthday.length === 2)).toBe(true)
    expect(neighbors[0].birthday).toEqual([9, 19])
    expect(preferenceNotes.yunguo.positive.slice(0, 2)).toEqual(['farm', 'green'])
    expect(creatures.filter(c => c.lengthLi)).toHaveLength(317)
    expect(creatures[0].lengthLi).toBe('36.00–72.00')
    for (const c of creatures.filter(c => c.lengthLi)) {
      const [min, max] = c.lengthLi!.split('–').map(Number)
      expect(max).toBeGreaterThanOrEqual(min)
    }
  })

  it('uses the matching wiki portraits and a dish icon for each entry', () => {
    expect(neighborPortraits.yunguo.url).toBe('/assets/neighbors/yunguo.png')
    expect(recipeIcons.slushie.url).toBe('/assets/recipes/slushie.png')
    expect(recipeIcons.mushroomSoup.url).toBe('/assets/recipes/mushroomSoup.png')
    for (const key of ['porkEgg', 'vegMash', 'pineappleRice', 'floralMilk', 'pineappleJuice', 'fruitSeafood'] as const) {
      expect(recipeIcons[key].url).toBe(`/assets/recipes/${key}.png`)
      expect(recipeIcons[key].source).toMatch(/^https:\/\/xbgd\.pid\.im\/cooking\/\d+\/$/)
    }
    expect(Object.keys(neighborPortraits)).toHaveLength(neighbors.length)
    expect(Object.keys(recipeIcons)).toHaveLength(recipes.length)
  })

  it('keeps complete bilingual source labels and unlock copy for every unlockable recipe', () => {
    const withUnlock = recipes.filter(r => Boolean(r.unlock))
    expect(withUnlock.filter(r => r.unlock === 'friend' && Boolean(r.eventNeighbor))).toHaveLength(11)
    expect(withUnlock.filter(r => r.unlock === 'friendActivity' && Boolean(r.eventNeighbor))).toHaveLength(2)
    expect(withUnlock.filter(r => r.unlock === 'friend' && !r.eventNeighbor)).toHaveLength(2)
    expect(withUnlock.filter(r => r.unlock === 'banquet')).toHaveLength(1)
    expect(withUnlock.filter(r => r.unlock === 'story')).toHaveLength(1)
    expect(withUnlock.filter(r => r.unlock === 'miracle')).toHaveLength(8)
    for (const lang of languages) {
      expect(catalogText[lang].stoveEvent.trim().length).toBeGreaterThan(0)
      expect(catalogText[lang].friendActivity.trim().length).toBeGreaterThan(0)
      expect(catalogText[lang].friendActivitySource.trim().length).toBeGreaterThan(0)
      expect(catalogText[lang].difficulties.banquet.trim().length).toBeGreaterThan(0)
      expect(catalogText[lang].eventSource.trim().length).toBeGreaterThan(0)
      expect(catalogText[lang].unlockBanquet.trim().length).toBeGreaterThan(0)
      expect(catalogText[lang].storySource.trim().length).toBeGreaterThan(0)
      expect(catalogText[lang].unlockUnknown.trim().length).toBeGreaterThan(0)
      expect(catalogText[lang].miracleBadge.trim().length).toBeGreaterThan(0)
      expect(catalogText[lang].miracleSource.trim().length).toBeGreaterThan(0)
      expect(catalogText[lang].miracleFormula.trim().length).toBeGreaterThan(0)
    }
  })
})
