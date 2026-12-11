import { describe, expect, it } from 'vitest'
import { catalogRows, catalogText, creatures, dislikedBy, ingredientLabel, ingredientQualityLabel, ingredients, languages, likedBy, preferenceNotes, nameOf, neighbors, plantEntryOf, recipeCategories, recipes, resolvePublicRoute } from './data'
import dishEvidence from './dish-evidence.json'
import { compareCreatures, creatureById, creatureCategories, creatureGroupOrder, creatureNumericId, groupsFor, optionsFor, term } from './creatures'
import creatureRecords from './creature-records.json'
import { crewPortraits, ingredientIcons, neighborPortraits, recipeIcons } from './artwork'
import { draftArtworkQuality, recipeArtworkQuality } from './artworkQuality'
import { crosses, flowerAliases, flowerArt, flowerName, flowers, flowerSpeciesLabel, offspringOf, parentsOf, timelines } from './flowers'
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
    expect(ids('Zinnia')).toHaveLength(2)
    for (const id of ids('Zinnia')) {
      expect(timelines(id)).toEqual([])
      expect(flowers.get(id)?.method).toBe('unknown')
    }
    expect(ids('Petunia')).toHaveLength(6)
    expect(timelines('flower-56048')).toHaveLength(1)
    expect(timelines('flower-56049')).toHaveLength(1)
    expect(timelines('flower-56050')).toHaveLength(1)
    expect(timelines('flower-56050')[0]).toHaveLength(3)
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
    const recipe = recipes.find(r => r.id === 'bamboo-apple-ice')!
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
  it.each(languages)('matches in-game Omnipedia order across all ten recipe categories and 157 dishes in %s', language => {
    const expectedGroups = [
      ['stirFry', 9],
      ['stew', 14],
      ['bbq', 15],
      ['soup', 13],
      ['dessert', 24],
      ['drink', 27],
      ['fried', 6],
      ['main', 36],
      ['miracle', 8],
      ['snowfall', 5],
    ] as const
    expect(recipeCategories).toEqual(expectedGroups.map(([key]) => key))

    const defaultIds = catalogRows('recipes', language, '', '').map(row => row.id)
    expect(defaultIds).toHaveLength(157)

    const groupedIds: string[] = []
    for (const [category, expectedCount] of expectedGroups) {
      const label = catalogText[language].kinds[category]
      expect(label).toBeTruthy()
      if (language === 'en-US') expect(label).not.toMatch(/[\u3400-\u9fff]/)
      const rows = catalogRows('recipes', language, '', category)
      expect(rows).toHaveLength(expectedCount)
      const numericIds = rows.map(row => {
        const recipe = recipes.find(r => r.id === row.id)!
        return dishEvidence[recipe.key].id
      })
      for (let i = 1; i < numericIds.length; i++) {
        expect(numericIds[i]).toBeGreaterThan(numericIds[i - 1])
      }
      groupedIds.push(...rows.map(row => row.id))
    }

    expect(groupedIds).toEqual(defaultIds)
    expect(new Set(groupedIds).size).toBe(157)

    const idsOf = (category: typeof recipeCategories[number]) => catalogRows('recipes', language, '', category).map(row => row.id)
    // Verify in-game screenshot anchor slots for each of the 10 groups
    expect([idsOf('stirFry')[0], idsOf('stirFry')[3], idsOf('stirFry')[5], idsOf('stirFry')[8]]).toEqual([
      'stir-fried-vegetables', 'urchin-shell-steamed-egg', 'fish-tomato-sauce', 'fruit-seafood',
    ])
    expect([idsOf('stew')[0], idsOf('stew')[2], idsOf('stew')[6], idsOf('stew')[13]]).toEqual([
      'steamed-seafood', 'fruit-fish-pot', 'tomato-bamboo-shoot-borscht', 'spicy-lobster-soup',
    ])
    expect([idsOf('bbq')[0], idsOf('bbq')[2], idsOf('bbq')[7], idsOf('bbq')[12], idsOf('bbq')[14]]).toEqual([
      'fruit-crusted-baked-fish', 'pineapple-fish-skewers', 'sizzling-mixed-fruit-skewers', 'homestyle-mixed-grill', 'dreamy-mixed-grill',
    ])
    expect([idsOf('soup')[0], idsOf('soup')[6], idsOf('soup')[10], idsOf('soup')[12]]).toEqual([
      'seasonal-fish-soup', 'mushroom-soup', 'pork-egg-custard', 'four-seasons-soup',
    ])
    expect([idsOf('dessert')[0], idsOf('dessert')[1], idsOf('dessert')[12], idsOf('dessert')[23]]).toEqual([
      'floral-melon-pie', 'bamboo-apple-ice', 'baked-rice-pudding', 'cream-cheese-garlic-bun',
    ])
    expect([idsOf('drink')[0], idsOf('drink')[4], idsOf('drink')[13], idsOf('drink')[23], idsOf('drink')[26]]).toEqual([
      'floral-fruit-tea', 'bright-fruit-juice', 'vibrant-veggie-juice', 'taffean-fruit-blend', 'dreamy-blend',
    ])
    expect([idsOf('fried')[0], idsOf('fried')[2], idsOf('fried')[4], idsOf('fried')[5]]).toEqual([
      'shrimp-fish-tempura', 'mushroom-bbq', 'tomato-potato-cakes', 'crispy-stuffed-eggplant',
    ])
    expect([idsOf('main')[0], idsOf('main')[7], idsOf('main')[21], idsOf('main')[30], idsOf('main')[35]]).toEqual([
      'grain-congee', 'crystal-fish-rice', 'garden-salad', 'seafood-noodles', 'dreamy-tomato-noodle-soup',
    ])
    expect([idsOf('miracle')[0], idsOf('miracle')[5], idsOf('miracle')[7]]).toEqual([
      'miracle-feast-stew', 'miracle-feast-claypot-soup', 'miracle-feast-barrel-punch',
    ])
    expect(idsOf('snowfall')).toEqual([
      'spring-revel-dumplings',
      'spring-revel-tangyuan',
      'baa-rilliant-cake',
      'net-fortune-braised-fish',
      'gingerbread-cookie',
    ])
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
    expect(recipes.find(r => r.id === stamAsc[0])?.stamina).toBe(30)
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
    expect(qualAsc[0]).toBe('stir-fried-vegetables')
    expect(recipes.find(r => r.id === qualAsc[0])?.dishQuality).toBe('blue')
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
        ['overtheflowingstreamssnowfall', 12],
        ['overtheabyssaldeepssnowfall', 12],
        ['glidingthroughtheseasons', 20],
        ['glidingthroughtheseasonsspecialty', 8],
        ['intotheopensea', 16],
        ['wintertidedenizens', 20],
        ['springtideroamers', 19],
        ['sereneisletwatershexia', 8],
        ['azureisletwatershexia', 8],
        ['sereneisletwaterstaffeh', 8],
        ['azureisletwaterstaffeh', 8],
      ],
      land: [
        ['entomicchorusoftheforestsnowfall', 12],
        ['perennialchorusground', 9],
        ['perennialchoruseyelevel', 8],
        ['perennialchorusoverhead', 9],
        ['perennialchorusspecialty', 8],
        ['winterschirpingchorus', 17],
        ['springschirpingchorus', 17],
        ['isletflutterershexia', 8],
        ['isletfluttererstaffeh', 8],
      ],
      coast: [
        ['wherethetidesbreaksnowfall', 12],
        ['eversurgingtides', 22],
        ['eversurgingtidesspecialty', 4],
        ['wintertiderising', 14],
        ['springkissedshores', 14],
        ['isletshoreshexia', 8],
        ['isletshorestaffeh', 8],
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

  it.each(languages)('orders all 317 creatures strictly by in-game Omnidex group and slot sequence in %s', language => {
    // Raw dataset itself stays canonically sorted so diffs and runtime order never drift apart.
    const sortedRecords = [...creatureRecords].sort((a, b) => compareCreatures(a as never, b as never))
    expect(creatureRecords.map(r => r.id)).toEqual(sortedRecords.map(r => r.id))

    // Every category renders contiguous collection groups matching creatureGroupOrder,
    // with strictly ascending internal numeric IDs inside every group.
    for (const category of creatureCategories) {
      const categoryRows = catalogRows('creatures', language, '', category)
      const seenGroups: string[] = []
      let prevGroup = ''
      for (const row of categoryRows) {
        const entry = creatureById.get(row.id)!
        if (entry.group !== prevGroup) {
          seenGroups.push(entry.group)
          prevGroup = entry.group
        }
      }
      expect(seenGroups).toEqual([...creatureGroupOrder[category]])

      let cursor = 0
      for (const groupKey of creatureGroupOrder[category]) {
        const groupRows = catalogRows('creatures', language, '', category, { group: groupKey })
        const slice = categoryRows.slice(cursor, cursor + groupRows.length)
        expect(groupRows.map(r => r.id)).toEqual(slice.map(r => r.id))
        const numericIds = groupRows.map(r => creatureNumericId(r.id))
        expect(numericIds).toEqual([...numericIds].sort((a, b) => a - b))
        cursor += groupRows.length
      }
      expect(cursor).toBe(categoryRows.length)
    }

    // Verified in-game anchor slots: Gliding Through the Seasons (1..20)
    const glidingIds = catalogRows('creatures', language, '', 'water', { group: 'glidingthroughtheseasons' }).map(r => r.id)
    expect(glidingIds).toEqual([
      'creature-water-41002', // #1 Grass Carp
      'creature-water-41003', // #2 Rainbow Trout
      'creature-water-41006', // #3 Mosquitofish
      'creature-water-41007', // #4 Red-Line Torpedo Barb
      'creature-water-41008', // #5 Redmoon Snakehead
      'creature-water-41011', // #6 Bluegill
      'creature-water-41013', // #7 Rice Fish
      'creature-water-41014', // #8 Shadow Bass
      'creature-water-41017', // #9 Golden Rainbow Trout
      'creature-water-41018', // #10 Sockeye Salmon
      'creature-water-41019', // #11 Black Tilapia
      'creature-water-41058', // #12 Red-Spotted Loach
      'creature-water-41059', // #13 Eel Loach
      'creature-water-41060', // #14 Yellow Dappled Koi
      'creature-water-41061', // #15 Hooksnout Carp
      'creature-water-41062', // #16 Light's Bitterling
      'creature-water-41069', // #17 Red-Striped Perch
      'creature-water-41070', // #18 Spined Loach
      'creature-water-41074', // #19 Chum Salmon
      'creature-water-41075', // #20 Pond Smelt
    ])

    // Verified in-game anchor slots: Gliding Through the Seasons: Specialty (1..8)
    expect(catalogRows('creatures', language, '', 'water', { group: 'glidingthroughtheseasonsspecialty' }).map(r => r.id)).toEqual([
      'creature-water-41012',
      'creature-water-41015',
      'creature-water-41048',
      'creature-water-41050',
      'creature-water-41264',
      'creature-water-41268',
      'creature-water-41277',
      'creature-water-41280',
    ])

    // Verified in-game anchor slots: Into the Open Sea (1..16)
    expect(catalogRows('creatures', language, '', 'water', { group: 'intotheopensea' }).map(r => r.id)).toEqual([
      'creature-water-41251',
      'creature-water-41253',
      'creature-water-41254',
      'creature-water-41255',
      'creature-water-41256',
      'creature-water-41258',
      'creature-water-41259',
      'creature-water-41261',
      'creature-water-41262',
      'creature-water-41263',
      'creature-water-41267',
      'creature-water-41270',
      'creature-water-41285',
      'creature-water-41286',
      'creature-water-41287',
      'creature-water-41288',
    ])

    // Verified in-game anchor slots: Wintertide Denizens (1..20)
    expect(catalogRows('creatures', language, '', 'water', { group: 'wintertidedenizens' }).map(r => r.id)).toEqual([
      'creature-water-41077',
      'creature-water-41079',
      'creature-water-41080',
      'creature-water-41081',
      'creature-water-41083',
      'creature-water-41084',
      'creature-water-41085',
      'creature-water-41086',
      'creature-water-41087',
      'creature-water-41088',
      'creature-water-41298',
      'creature-water-41299',
      'creature-water-41300',
      'creature-water-41301',
      'creature-water-41302',
      'creature-water-41303',
      'creature-water-41304',
      'creature-water-41305',
      'creature-water-41307',
      'creature-water-41309',
    ])

    // Verified in-game land anchor slots (Eye Level, Overhead, Specialty, Winter, Spring, Islet Hexia & Taffeh)
    expect(catalogRows('creatures', language, '', 'land', { group: 'perennialchoruseyelevel' }).map(r => r.id)).toEqual([
      'creature-land-44052',
      'creature-land-44061',
      'creature-land-44064',
      'creature-land-44067',
      'creature-land-44078',
      'creature-land-44096',
      'creature-land-44107',
      'creature-land-44137',
    ])
    expect(catalogRows('creatures', language, '', 'land', { group: 'perennialchorusoverhead' }).map(r => r.id)).toEqual([
      'creature-land-44054',
      'creature-land-44062',
      'creature-land-44066',
      'creature-land-44069',
      'creature-land-44094',
      'creature-land-44100',
      'creature-land-44101',
      'creature-land-44135',
      'creature-land-44136',
    ])
    expect(catalogRows('creatures', language, '', 'land', { group: 'perennialchorusspecialty' }).map(r => r.id)).toEqual([
      'creature-land-44055',
      'creature-land-44074',
      'creature-land-44084',
      'creature-land-44087',
      'creature-land-44099',
      'creature-land-44114',
      'creature-land-44119',
      'creature-land-44120',
    ])
    expect(catalogRows('creatures', language, '', 'land', { group: 'winterschirpingchorus' }).map(r => r.id)).toEqual([
      'creature-land-44068',
      'creature-land-44098',
      'creature-land-44118',
      'creature-land-44121',
      'creature-land-44122',
      'creature-land-44123',
      'creature-land-44125',
      'creature-land-44126',
      'creature-land-44127',
      'creature-land-44128',
      'creature-land-44129',
      'creature-land-44130',
      'creature-land-44132',
      'creature-land-44133',
      'creature-land-44138',
      'creature-land-44139',
      'creature-land-44140',
    ])
    expect(catalogRows('creatures', language, '', 'land', { group: 'springschirpingchorus' }).map(r => r.id)).toEqual([
      'creature-land-44056',
      'creature-land-44058',
      'creature-land-44059',
      'creature-land-44060',
      'creature-land-44063',
      'creature-land-44065',
      'creature-land-44070',
      'creature-land-44071',
      'creature-land-44072',
      'creature-land-44075',
      'creature-land-44076',
      'creature-land-44077',
      'creature-land-44085',
      'creature-land-44086',
      'creature-land-44095',
      'creature-land-44097',
      'creature-land-44113',
    ])
    expect(catalogRows('creatures', language, '', 'land', { group: 'isletflutterershexia' }).map(r => r.id)).toEqual([
      'creature-land-44057',
      'creature-land-44079',
      'creature-land-44080',
      'creature-land-44081',
      'creature-land-44082',
      'creature-land-44109',
      'creature-land-44110',
      'creature-land-44111',
    ])
    expect(catalogRows('creatures', language, '', 'land', { group: 'isletfluttererstaffeh' }).map(r => r.id)).toEqual([
      'creature-land-44088',
      'creature-land-44089',
      'creature-land-44090',
      'creature-land-44091',
      'creature-land-44092',
      'creature-land-44115',
      'creature-land-44116',
      'creature-land-44117',
    ])

    // Verified in-game coastal anchor slots (all 7 groups, 82/82 slots)
    expect(catalogRows('creatures', language, '', 'coast', { group: 'wherethetidesbreaksnowfall' }).map(r => r.id)).toEqual([
      'creature-coast-43069',
      'creature-coast-43072',
      'creature-coast-43112',
      'creature-coast-43113',
      'creature-coast-43114',
      'creature-coast-43115',
      'creature-coast-43116',
      'creature-coast-43117',
      'creature-coast-43118',
      'creature-coast-43119',
      'creature-coast-43120',
      'creature-coast-43121',
    ])
    expect(catalogRows('creatures', language, '', 'coast', { group: 'eversurgingtides' }).map(r => r.id)).toEqual([
      'creature-coast-43004',
      'creature-coast-43007',
      'creature-coast-43011',
      'creature-coast-43014',
      'creature-coast-43017',
      'creature-coast-43018',
      'creature-coast-43020',
      'creature-coast-43023',
      'creature-coast-43029',
      'creature-coast-43030',
      'creature-coast-43032',
      'creature-coast-43034',
      'creature-coast-43035',
      'creature-coast-43036',
      'creature-coast-43043',
      'creature-coast-43044',
      'creature-coast-43062',
      'creature-coast-43064',
      'creature-coast-43068',
      'creature-coast-43070',
      'creature-coast-43097',
      'creature-coast-43133',
    ])
    expect(catalogRows('creatures', language, '', 'coast', { group: 'eversurgingtidesspecialty' }).map(r => r.id)).toEqual([
      'creature-coast-43005',
      'creature-coast-43026',
      'creature-coast-43052',
      'creature-coast-43053',
    ])
    expect(catalogRows('creatures', language, '', 'coast', { group: 'wintertiderising' }).map(r => r.id)).toEqual([
      'creature-coast-43073',
      'creature-coast-43075',
      'creature-coast-43076',
      'creature-coast-43077',
      'creature-coast-43079',
      'creature-coast-43080',
      'creature-coast-43083',
      'creature-coast-43090',
      'creature-coast-43091',
      'creature-coast-43092',
      'creature-coast-43093',
      'creature-coast-43094',
      'creature-coast-43095',
      'creature-coast-43096',
    ])
    expect(catalogRows('creatures', language, '', 'coast', { group: 'springkissedshores' }).map(r => r.id)).toEqual([
      'creature-coast-43001',
      'creature-coast-43016',
      'creature-coast-43024',
      'creature-coast-43025',
      'creature-coast-43027',
      'creature-coast-43031',
      'creature-coast-43033',
      'creature-coast-43056',
      'creature-coast-43058',
      'creature-coast-43085',
      'creature-coast-43086',
      'creature-coast-43087',
      'creature-coast-43088',
      'creature-coast-43089',
    ])
    expect(catalogRows('creatures', language, '', 'coast', { group: 'isletshoreshexia' }).map(r => r.id)).toEqual([
      'creature-coast-43037',
      'creature-coast-43038',
      'creature-coast-43039',
      'creature-coast-43040',
      'creature-coast-43041',
      'creature-coast-43042',
      'creature-coast-43061',
      'creature-coast-43063',
    ])
    expect(catalogRows('creatures', language, '', 'coast', { group: 'isletshorestaffeh' }).map(r => r.id)).toEqual([
      'creature-coast-43054',
      'creature-coast-43055',
      'creature-coast-43057',
      'creature-coast-43059',
      'creature-coast-43060',
      'creature-coast-43065',
      'creature-coast-43066',
      'creature-coast-43067',
    ])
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

  it('resolves all 52 crosses within species, supports Bellflower dual paths and Petunia chain, and guards cyclic ancestry safely', () => {
    expect(crosses).toHaveLength(52)
    expect(new Set([...flowers.values()].map(f => f.species)).size).toBe(15)
    for (const c of crosses) {
      expect(flowers.has(c.result)).toBe(true)
      for (const p of c.parents) expect(flowers.get(p)?.species).toBe(flowers.get(c.result)?.species)
      expect(timelines(c.result).some(plan => {
        const last = plan.at(-1)
        return last?.result === c.result && last.parents[0] === c.parents[0] && last.parents[1] === c.parents[1]
      })).toBe(true)
    }

    // Starlace Bellflower supports both Sky Blue + Rose Pink and Rose Pink x2 routes.
    expect(parentsOf('flower-56016')).toEqual([
      { result: 'flower-56016', parents: ['flower-56014', 'flower-56015'] },
      { result: 'flower-56016', parents: ['flower-56015', 'flower-56015'] },
    ])
    const starlacePlans = timelines('flower-56016')
    expect(starlacePlans).toHaveLength(2)
    expect(starlacePlans.map(p => p.at(-1)?.parents)).toEqual([
      ['flower-56014', 'flower-56015'],
      ['flower-56015', 'flower-56015'],
    ])
    expect(offspringOf('flower-56015')).toEqual([
      { result: 'flower-56016', parents: ['flower-56014', 'flower-56015'] },
      { result: 'flower-56016', parents: ['flower-56015', 'flower-56015'] },
    ])

    // Petunia full 3-cross breeding chain.
    expect(parentsOf('flower-56049')).toEqual([{ result: 'flower-56049', parents: ['flower-52072', 'flower-52075'] }])
    expect(parentsOf('flower-56048')).toEqual([{ result: 'flower-56048', parents: ['flower-52078', 'flower-52078'] }])
    expect(parentsOf('flower-56050')).toEqual([{ result: 'flower-56050', parents: ['flower-56049', 'flower-56048'] }])
    expect(timelines('flower-56050')[0].map(c => c.result)).toEqual(['flower-56049', 'flower-56048', 'flower-56050'])

    const choose = (id: string, a: string, b: string) => ({result: id, parents: [a, b] as [string, string]})
    const alternatives = [choose('x','a','b'), choose('x','c','c'), choose('z','x','x')]
    expect(timelines('z', alternatives)).toEqual([[alternatives[0],alternatives[2]], [alternatives[1],alternatives[2]]])

    // Cyclic ancestry is pruned cleanly without throwing, preserving any valid acyclic route.
    const cyclicOnly = [choose('a', 'b', 'b'), choose('b', 'a', 'a')]
    expect(timelines('a', cyclicOnly)).toEqual([])
    const cyclicWithFallback = [choose('a', 'b', 'b'), choose('b', 'a', 'a'), choose('a', 'base1', 'base2')]
    expect(timelines('a', cyclicWithFallback)).toEqual([[cyclicWithFallback[2]]])
  })

  it('uses the recorded pot and ingredient slots for the slushie', () => {
    expect(recipes.find(r => r.id === 'bamboo-apple-ice')).toMatchObject({ cookware: 'pot', ingredients: ['shoot', 'fruit'], quality: { 1: 'purple' }, unlock: 'friend' })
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
    expect(miracles.every(r => r.kind === 'miracle')).toBe(true)
    expect(new Set(miracles.map(r => r.miracleKind)).size).toBe(8)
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
    expect(creatures[0].id).toBe('creature-water-41082')
    expect(creatureById.get('creature-water-41002')?.lengthLi).toBe('36.00–72.00')
    expect(creatureById.get('creature-water-41001')?.lengthLi).toBe('36.00–72.00')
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
