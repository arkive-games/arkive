import { describe, expect, it } from 'vitest'
import {
  cmdkFuzzyFilter,
  damerauLevenshtein,
  fuzzyFilter,
  matchesFuzzy,
  normalizeSearchText,
  scoreFuzzyFields,
} from './fuzzy-search'
import { hanPinyinReadings } from './pinyin'

interface SampleItem {
  id: string
  title: string
  aliases?: string[]
  tags?: string[]
  description?: string
}

const fieldsOf = (item: SampleItem) => [
  { text: item.title, weight: 1 },
  ...(item.aliases ?? []).map((text) => ({ text, weight: 0.85 })),
  ...(item.tags ?? []).map((text) => ({ text, weight: 0.65 })),
  ...(item.description ? [{ text: item.description, weight: 0.45 }] : []),
]

describe('normalizeSearchText', () => {
  it('folds case, full-width characters, and whitespace', () => {
    expect(normalizeSearchText('  Ｐａｌｗｏｒｌｄ　Ｎｏ．０１１  ')).toBe('palworld no.011')
  })
})

describe('damerauLevenshtein', () => {
  it('counts adjacent transpositions as distance 1', () => {
    expect(damerauLevenshtein('pawlorld', 'palworld', 2)).toBe(1)
    expect(damerauLevenshtein('tomto', 'tomato', 2)).toBe(1)
    expect(damerauLevenshtein('orchild', 'orchid', 2)).toBe(1)
    expect(damerauLevenshtein('abcdef', 'zzzzzz', 2)).toBeGreaterThan(2)
  })
})

describe('pinyin lookup', () => {
  it('resolves common Han characters and polyphones accurately', () => {
    expect(hanPinyinReadings('草')).toEqual(['cao'])
    expect(hanPinyinReadings('鱼')).toEqual(['yu'])
    expect(hanPinyinReadings('螳')).toEqual(['tang'])
    expect(hanPinyinReadings('螂')).toEqual(['lang'])
    expect(hanPinyinReadings('格')).toEqual(['ge'])
    expect(hanPinyinReadings('连')).toEqual(['lian'])
    expect(hanPinyinReadings('地')).toContain('di')
    expect(hanPinyinReadings('茄')).toContain('qie')
    expect(hanPinyinReadings('绿')).toEqual(['lu'])
  })
})

describe('fuzzyFilter', () => {
  it('is zero-intrusion when query is empty or whitespace', () => {
    const items: SampleItem[] = [
      { id: 'c', title: 'Zebra' },
      { id: 'a', title: 'Alpha' },
      { id: 'b', title: 'Beta' },
    ]
    expect(fuzzyFilter(items, '', fieldsOf).map((i) => i.id)).toEqual(['c', 'a', 'b'])
    expect(fuzzyFilter(items, '   ', fieldsOf).map((i) => i.id)).toEqual(['c', 'a', 'b'])
  })

  it('strictly ranks exact > prefix > substring > secondary field > fuzzy', () => {
    const items: SampleItem[] = [
      { id: 'typo', title: '草虾' },
      { id: 'homophone', title: '草渔' },
      { id: 'tag', title: '清蒸料理', tags: ['草鱼'] },
      { id: 'substring', title: '大草鱼' },
      { id: 'prefix', title: '草鱼汤' },
      { id: 'exact', title: '草鱼' },
    ]
    const allRanked = fuzzyFilter(items, '草鱼', fieldsOf, { includeFuzzyWithDirect: true })
    expect(allRanked.map((i) => i.id)).toEqual([
      'exact',
      'prefix',
      'substring',
      'tag',
      'homophone',
      'typo',
    ])
    // Default mode hides typo/homophone neighbors once direct hits exist.
    const defaultRanked = fuzzyFilter(items, '草鱼', fieldsOf)
    expect(defaultRanked.map((i) => i.id)).toEqual(['exact', 'prefix', 'substring', 'tag'])
  })

  it('supports full Chinese pinyin and initials shorthand', () => {
    const items: SampleItem[] = [
      { id: 'grass-carp', title: '草鱼' },
      { id: 'orchid-mantis', title: '兰花螳螂' },
      { id: 'glenn', title: '格连' },
      { id: 'petit-planet', title: '星布谷地' },
      { id: 'green-tea', title: '绿茶' },
      { id: 'tomato', title: '番茄' },
    ]

    expect(fuzzyFilter(items, 'caoyu', fieldsOf)[0]?.id).toBe('grass-carp')
    expect(fuzzyFilter(items, 'cy', fieldsOf)[0]?.id).toBe('grass-carp')
    expect(fuzzyFilter(items, 'lanhuatanglang', fieldsOf)[0]?.id).toBe('orchid-mantis')
    expect(fuzzyFilter(items, 'lhtl', fieldsOf)[0]?.id).toBe('orchid-mantis')
    expect(fuzzyFilter(items, 'gelian', fieldsOf)[0]?.id).toBe('glenn')
    expect(fuzzyFilter(items, 'gl', fieldsOf)[0]?.id).toBe('glenn')
    expect(fuzzyFilter(items, 'xingbugudi', fieldsOf)[0]?.id).toBe('petit-planet')
    expect(fuzzyFilter(items, 'xbgd', fieldsOf)[0]?.id).toBe('petit-planet')
    expect(fuzzyFilter(items, 'lvcha', fieldsOf)[0]?.id).toBe('green-tea')
    expect(fuzzyFilter(items, 'lucha', fieldsOf)[0]?.id).toBe('green-tea')
    expect(fuzzyFilter(items, 'fanqie', fieldsOf)[0]?.id).toBe('tomato')
  })

  it('supports skipped-character Chinese subsequences', () => {
    const items: SampleItem[] = [
      { id: 'mantis', title: '兰花螳螂' },
      { id: 'koi', title: '三色锦鲤' },
      { id: 'rice', title: '外婆菜饭' },
      { id: 'noise', title: '兰亭序中有一段非常漫长且完全无关的螳臂当车典故' },
    ]

    const mantisHits = fuzzyFilter(items, '兰螳', fieldsOf)
    expect(mantisHits.map((i) => i.id)).toEqual(['mantis'])

    expect(fuzzyFilter(items, '三锦', fieldsOf).map((i) => i.id)).toEqual(['koi'])
    expect(fuzzyFilter(items, '外饭', fieldsOf).map((i) => i.id)).toEqual(['rice'])
  })

  it('tolerates Chinese homophone and edit-distance typos', () => {
    const items: SampleItem[] = [
      { id: 'glenn', title: '格连' },
      { id: 'rice', title: '外婆菜饭' },
      { id: 'mantis', title: '兰花螳螂' },
      { id: 'unrelated', title: '格斗训练手册与日常笔记' },
    ]

    expect(fuzzyFilter(items, '格莲', fieldsOf).map((i) => i.id)).toEqual(['glenn'])
    expect(fuzzyFilter(items, '格林', fieldsOf).map((i) => i.id)).toEqual(['glenn'])
    expect(fuzzyFilter(items, '外婆彩饭', fieldsOf).map((i) => i.id)).toEqual(['rice'])
    expect(fuzzyFilter(items, '外婆米饭', fieldsOf).map((i) => i.id)).toEqual(['rice'])
    expect(fuzzyFilter(items, '兰花膛螂', fieldsOf).map((i) => i.id)).toEqual(['mantis'])
    expect(fuzzyFilter(items, '兰花猫螂', fieldsOf).map((i) => i.id)).toEqual(['mantis'])
  })

  it('tolerates English typos and transpositions while matching word tokens', () => {
    const items: SampleItem[] = [
      { id: 'tomato', title: 'Tomato' },
      { id: 'mantis', title: 'Orchid Mantis' },
      { id: 'palworld', title: 'Palworld' },
      { id: 'salad', title: 'Garden Salad' },
    ]

    expect(fuzzyFilter(items, 'tomto', fieldsOf)[0]?.id).toBe('tomato')
    expect(fuzzyFilter(items, 'orchild', fieldsOf)[0]?.id).toBe('mantis')
    expect(fuzzyFilter(items, 'pawlorld', fieldsOf)[0]?.id).toBe('palworld')
    expect(fuzzyFilter(items, 'palwrodl', fieldsOf)[0]?.id).toBe('palworld')
    expect(fuzzyFilter(items, 'gs', fieldsOf)[0]?.id).toBe('salad')
  })

  it('combines space-separated terms with AND semantics', () => {
    const items: SampleItem[] = [
      { id: 'hexia-blue', title: '蓝鳍鱼', tags: ['禾夏', '蓝色', '夜晚', 'water', 'blue'] },
      { id: 'hexia-gold', title: '金鲤鱼', tags: ['禾夏', '金色', '白天', 'water', 'gold'] },
      { id: 'taffeh-purple', title: '紫晶甲虫', tags: ['塔菲', '紫色', '夜晚', 'land', 'purple'] },
    ]

    expect(fuzzyFilter(items, '禾夏 蓝', fieldsOf).map((i) => i.id)).toEqual(['hexia-blue'])
    expect(fuzzyFilter(items, '夜晚 紫', fieldsOf).map((i) => i.id)).toEqual(['taffeh-purple'])
    expect(fuzzyFilter(items, 'water gold', fieldsOf).map((i) => i.id)).toEqual(['hexia-gold'])
    expect(fuzzyFilter(items, '禾夏 紫', fieldsOf)).toEqual([])
  })

  it('prevents false positives on single unrelated characters and numeric queries', () => {
    const items: SampleItem[] = [
      { id: 'a', title: '草鱼' },
      { id: 'b', title: '兰花螳螂' },
      { id: 'c', title: 'Tomato' },
      { id: 'n1', title: 'No.123' },
      { id: 'n2', title: 'No.124' },
    ]

    expect(fuzzyFilter(items, '喵', fieldsOf)).toEqual([])
    expect(fuzzyFilter(items, 'z', fieldsOf)).toEqual([])
    expect(fuzzyFilter(items, 'cat', fieldsOf)).toEqual([])
    expect(fuzzyFilter(items, '123', fieldsOf).map((i) => i.id)).toEqual(['n1'])
  })

  it('weights title hits above description hits', () => {
    const titleScore = scoreFuzzyFields(
      [{ text: '番茄汤', weight: 1 }, { text: '清淡料理', weight: 0.45 }],
      '番茄',
    )
    const descScore = scoreFuzzyFields(
      [{ text: '营养套餐', weight: 1 }, { text: '使用番茄熬制', weight: 0.45 }],
      '番茄',
    )
    expect(titleScore).toBeGreaterThan(descScore)
    expect(matchesFuzzy(['番茄汤'], '番茄')).toBe(true)
  })

  it('provides a normalized score in [0, 1] for cmdk', () => {
    const exact = cmdkFuzzyFilter('Palworld', 'Palworld')
    const typo = cmdkFuzzyFilter('Palworld', 'pawlorld')
    const miss = cmdkFuzzyFilter('Palworld', 'zzzzz')
    expect(exact).toBeGreaterThan(typo)
    expect(typo).toBeGreaterThan(0)
    expect(exact).toBeLessThanOrEqual(1)
    expect(miss).toBe(0)
  })

  it('normalizes diacritics bidirectionally while keeping Kana and Hangul intact', () => {
    expect(normalizeSearchText('Café')).toBe('cafe')
    expect(normalizeSearchText('Pokémon')).toBe('pokemon')
    expect(normalizeSearchText('über naïve jalapeño')).toBe('uber naive jalapeno')
    expect(normalizeSearchText('ガパ')).toBe('ガパ')
    expect(normalizeSearchText('가나다')).toBe('가나다')

    const items: SampleItem[] = [
      { id: 'cafe', title: 'Café Mocha' },
      { id: 'pokemon', title: 'Pokémon Center' },
      { id: 'plain', title: 'Cafe Latte' },
      { id: 'jalapeno', title: 'Jalapeño Pepper' },
    ]
    expect(fuzzyFilter(items, 'cafe', fieldsOf).map((i) => i.id)).toEqual(['cafe', 'plain'])
    expect(fuzzyFilter(items, 'café', fieldsOf).map((i) => i.id)).toEqual(['cafe', 'plain'])
    expect(fuzzyFilter(items, 'pokemon', fieldsOf).map((i) => i.id)).toEqual(['pokemon'])
    expect(fuzzyFilter(items, 'pokémon', fieldsOf).map((i) => i.id)).toEqual(['pokemon'])
    expect(fuzzyFilter(items, 'jalapeno', fieldsOf).map((i) => i.id)).toEqual(['jalapeno'])
  })

  it('ranks exact complete pinyin initials above accidental short Latin mid-word fragments and blocks space-glued noise', () => {
    const aquatic: SampleItem[] = [
      { id: 'cichlid', title: 'Electric Yellow Cichlid', aliases: ['淡黑镊丽鱼'] },
      { id: 'dascyllus', title: 'Whitetail Dascyllus', aliases: ['宅泥鱼'] },
      { id: 'grass-carp', title: 'Grass Carp', aliases: ['草鱼'] },
    ]
    const cyHits = fuzzyFilter(aquatic, 'cy', fieldsOf)
    expect(cyHits[0]?.id).toBe('grass-carp')
    expect(cyHits.map((i) => i.id)).not.toContain('cichlid')

    const pals: SampleItem[] = [
      { id: 'noise-desc', title: 'Alpine Meadow', tags: ['Mountain Yellow Yak Pasture'] },
      { id: 'noise-landmark', title: 'Old Misty Yellow Yonder Valley Ruins' },
      { id: 'statue', title: '棉悠悠雕像', aliases: ['Lamball Statue'] },
      { id: 'lamball', title: '棉悠悠', aliases: ['Lamball'] },
    ]
    const myyHits = fuzzyFilter(pals, 'myy', fieldsOf)
    expect(myyHits.map((i) => i.id)).toEqual(['lamball', 'statue'])
  })

  it('supports combineWith OR while ranking multi-token matches first', () => {
    const items: SampleItem[] = [
      { id: 'alpha-only', title: 'Alpha Fox' },
      { id: 'both', title: 'Alpha Forest' },
      { id: 'forest-only', title: 'Deep Forest' },
      { id: 'neither', title: 'Desert Stone' },
    ]
    expect(fuzzyFilter(items, 'Alpha Forest', fieldsOf, { combineWith: 'AND' }).map((i) => i.id)).toEqual(['both'])
    expect(fuzzyFilter(items, 'Alpha Forest', fieldsOf, { combineWith: 'OR' }).map((i) => i.id)).toEqual([
      'both',
      'alpha-only',
      'forest-only',
    ])
  })

  it('handles 2,000-character queries and unusual Unicode safely without hanging or crashing', () => {
    const items: SampleItem[] = [
      { id: 'cafe', title: 'Café', tags: ['🐟草鱼'] },
      { id: 'mantis', title: '兰花螳螂', aliases: ['Orchid Mantis'] },
    ]
    const longSingle = 'a'.repeat(2000)
    const longMulti = Array.from({ length: 400 }, (_, i) => `tok${i}`).join(' ')
    const zalgo = `c${'\u0301'.repeat(200)}afe`

    const start = performance.now()
    expect(fuzzyFilter(items, longSingle, fieldsOf)).toEqual([])
    expect(fuzzyFilter(items, longMulti, fieldsOf)).toEqual([])
    expect(fuzzyFilter(items, zalgo, fieldsOf).map((i) => i.id)).toEqual(['cafe'])
    expect(fuzzyFilter(items, '🐟\u200b\ufeff草鱼', fieldsOf).map((i) => i.id)).toEqual(['cafe'])
    expect(fuzzyFilter(items, '.*+?^${}()|[]\\', fieldsOf)).toEqual([])
    expect(performance.now() - start).toBeLessThan(100)
  })

  it('searches 2,000 items quickly on warm cache', () => {
    const corpus: SampleItem[] = Array.from({ length: 2000 }, (_, i) => ({
      id: `item-${i}`,
      title: i === 1337 ? '兰花螳螂' : i === 42 ? 'Orchid Mantis' : `星海生物${i}`,
      tags: ['禾夏', i % 2 === 0 ? '水生' : '陆生', i % 5 === 0 ? 'gold' : 'blue'],
    }))

    // Warm field and lazy pinyin caches (simulating loaded catalog).
    fuzzyFilter(corpus, '星海', fieldsOf)
    fuzzyFilter(corpus, 'lhtl', fieldsOf)

    const start = performance.now()
    const hits1 = fuzzyFilter(corpus, '兰花膛螂', fieldsOf)
    const hits2 = fuzzyFilter(corpus, 'orchild', fieldsOf)
    const hits3 = fuzzyFilter(corpus, 'lhtl', fieldsOf)
    const elapsed = (performance.now() - start) / 3

    expect(hits1[0]?.id).toBe('item-1337')
    expect(hits2[0]?.id).toBe('item-42')
    expect(hits3[0]?.id).toBe('item-1337')
    expect(elapsed).toBeLessThan(50)
  })
})
