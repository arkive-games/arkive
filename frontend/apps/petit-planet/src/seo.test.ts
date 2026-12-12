// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import indexHtml from '../index.html?raw'
import { applyDocumentSeo, resolveRouteSeo, SITE_ORIGIN } from './seo'

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/

beforeEach(() => {
  document.head.innerHTML = ''
  document.title = ''
})

describe('petit-planet route SEO metadata', () => {
  const staticCases = [
    { route: 'neighbors', section: 'neighbors', expectedPath: '/', zhTitlePart: '星布谷地友邻喜好与送礼攻略 - 藏舟攻略', enTitlePart: 'Petit Planet Neighbors & Gift Guide - Arkive' },
    { route: 'recipes', section: 'recipes', expectedPath: '/recipes', zhTitlePart: '星布谷地食谱图鉴与料理配方 - 藏舟攻略', enTitlePart: 'Petit Planet Recipes & Cooking Guide - Arkive' },
    { route: 'plants', section: 'plants', expectedPath: '/plants', zhTitlePart: '星布谷地作物与植物图鉴 - 藏舟攻略', enTitlePart: 'Petit Planet Plants & Crops Guide - Arkive' },
    { route: 'plants/crop', section: 'plants', plantCategory: 'crop', expectedPath: '/plants/crop', zhTitlePart: '星布谷地作物图鉴与紫色形态攻略 - 藏舟攻略', enTitlePart: 'Petit Planet Crops & Purple Forms Guide - Arkive' },
    { route: 'plants/flowers', section: 'plants', plantCategory: 'flowers', expectedPath: '/plants/flowers', zhTitlePart: '星布谷地花朵杂交与花卉图鉴 - 藏舟攻略', enTitlePart: 'Petit Planet Flower Breeding & Cultivars Guide - Arkive' },
    { route: 'plants/scenery', section: 'plants', plantCategory: 'scenery', expectedPath: '/plants/scenery', zhTitlePart: '星布谷地环境植物图鉴 - 藏舟攻略', enTitlePart: 'Petit Planet Environment Plants Guide - Arkive' },
    { route: 'plants/forage', section: 'plants', plantCategory: 'forage', expectedPath: '/plants/forage', zhTitlePart: '星布谷地采摘材料图鉴 - 藏舟攻略', enTitlePart: 'Petit Planet Foraged Materials Guide - Arkive' },
    { route: 'creatures', section: 'creatures', expectedPath: '/creatures', zhTitlePart: '星布谷地生物图鉴大全（水生・陆地・海岸含沐雪季）- 藏舟攻略', enTitlePart: 'Petit Planet Creatures Catalog' },
    { route: 'creatures/water', section: 'creatures', creatureCategory: 'water', expectedPath: '/creatures/water', zhTitlePart: '星布谷地水生生物与钓鱼图鉴（含沐雪季）- 藏舟攻略', enTitlePart: 'Petit Planet Aquatic Creatures & Fishing Guide - Arkive' },
    { route: 'creatures/land', section: 'creatures', creatureCategory: 'land', expectedPath: '/creatures/land', zhTitlePart: '星布谷地陆地生物与捕虫图鉴（含沐雪季）- 藏舟攻略', enTitlePart: 'Petit Planet Land Creatures & Bugs Guide - Arkive' },
    { route: 'creatures/coast', section: 'creatures', creatureCategory: 'coast', expectedPath: '/creatures/coast', zhTitlePart: '星布谷地海岸生物与赶海图鉴（含沐雪季）- 藏舟攻略', enTitlePart: 'Petit Planet Coastal Creatures & Tidal Guide - Arkive' },
    { route: 'codes', section: 'codes', expectedPath: '/codes', zhTitlePart: '星布谷地兑换码大全与官方网页兑换入口 - 藏舟攻略', enTitlePart: 'Petit Planet Redeem Codes & Official Web Redemption - Arkive' },
    { route: 'changelog', section: 'changelog', expectedPath: '/changelog', zhTitlePart: '星布谷地攻略站更新日志 - 藏舟攻略', enTitlePart: 'Petit Planet Guide Changelog - Arkive' },
  ] as const

  it.each(staticCases)('produces targeted bilingual SEO and valid JSON-LD for $route', (item) => {
    const zh = resolveRouteSeo({
      route: item.route,
      section: item.section,
      language: 'zh-CN',
      plantCategory: 'plantCategory' in item ? item.plantCategory : undefined,
      creatureCategory: 'creatureCategory' in item ? item.creatureCategory : undefined,
    })
    expect(zh.title).toContain(item.zhTitlePart)
    expect(zh.title).toContain('Arkive')
    expect(zh.description).toContain('星布谷地')
    expect(zh.description).toContain('藏舟攻略')
    expect(zh.keywords).toContain('藏舟攻略')
    expect(zh.canonicalUrl).toBe(new URL(item.expectedPath, SITE_ORIGIN).href)
    expect(zh.ogLocale).toBe('zh_CN')

    const zhLd = JSON.parse(zh.jsonLd)
    expect(zhLd['@context']).toBe('https://schema.org')
    expect(zhLd['@graph']).toHaveLength(2)
    expect(zhLd['@graph'][0].url).toBe(zh.canonicalUrl)
    expect(zhLd['@graph'][0].inLanguage).toBe('zh-CN')
    expect(zhLd['@graph'][1]['@type']).toBe('BreadcrumbList')

    const en = resolveRouteSeo({
      route: item.route,
      section: item.section,
      language: 'en-US',
      plantCategory: 'plantCategory' in item ? item.plantCategory : undefined,
      creatureCategory: 'creatureCategory' in item ? item.creatureCategory : undefined,
    })
    expect(en.title).toContain(item.enTitlePart)
    expect(en.canonicalUrl).toBe(zh.canonicalUrl)
    expect(en.ogLocale).toBe('en_US')
    for (const field of [en.title, en.description, en.keywords, en.siteName, en.jsonLd]) {
      expect(CJK.test(field), `unexpected CJK in en-US metadata for ${item.route}: ${field}`).toBe(false)
    }
  })

  it('produces detail-page metadata and breadcrumbs without CJK leaks in en-US', () => {
    const details = [
      { route: 'neighbors/neighbor-yunguo', section: 'neighbors', entryId: 'neighbor-yunguo', zhName: '云果', enName: 'Yunguo', crumbLength: 2 },
      { route: 'neighbors/neighbor-local3', section: 'neighbors', entryId: 'neighbor-local3', zhName: '格连', enName: 'Glenn', crumbLength: 2 },
      { route: 'recipes/pork-egg-custard', section: 'recipes', entryId: 'pork-egg-custard', zhName: '肉饼蒸蛋', enName: 'Steamed Egg and Pork Patty', crumbLength: 3 },
      { route: 'plants/flower-50202', section: 'plants', entryId: 'flower-50202', zhName: '黄雏菊', enName: 'Yellow Daisy', crumbLength: 4 },
      { route: 'plants/carrot', section: 'plants', entryId: 'carrot', zhName: '胡萝卜', enName: 'Carrot', crumbLength: 4 },
      { route: 'creatures/creature-water-41002', section: 'creatures', entryId: 'creature-water-41002', zhName: '草鱼', enName: 'Grass Carp', crumbLength: 4 },
    ] as const

    for (const item of details) {
      const zh = resolveRouteSeo({
        route: item.route,
        section: item.section,
        language: 'zh-CN',
        entryId: item.entryId,
        entryTitle: item.zhName,
      })
      expect(zh.title).toContain(item.zhName)
      expect(zh.title).toContain('藏舟攻略')
      expect(zh.canonicalUrl).toBe(`${SITE_ORIGIN}/${item.route}`)
      const zhLd = JSON.parse(zh.jsonLd)
      expect(zhLd['@graph'][0]['@type']).toBe('ItemPage')
      expect(zhLd['@graph'][1].itemListElement).toHaveLength(item.crumbLength)

      const en = resolveRouteSeo({
        route: item.route,
        section: item.section,
        language: 'en-US',
        entryId: item.entryId,
        entryTitle: item.enName,
      })
      expect(en.title).toContain(item.enName)
      expect(en.title).toContain('Arkive')
      for (const field of [en.title, en.description, en.keywords, en.siteName, en.jsonLd]) {
        expect(CJK.test(field), `unexpected CJK in en-US detail metadata for ${item.route}`).toBe(false)
      }
    }
  })

  it('applies and updates head tags idempotently across route and language changes', () => {
    const first = resolveRouteSeo({
      route: 'plants/flowers',
      section: 'plants',
      plantCategory: 'flowers',
      language: 'zh-CN',
    })
    applyDocumentSeo(first)
    expect(document.title).toBe(first.title)
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(first.description)
    expect(document.querySelector('meta[name="keywords"]')?.getAttribute('content')).toBe(first.keywords)
    expect(document.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(`${SITE_ORIGIN}/plants/flowers`)
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`${SITE_ORIGIN}/plants/flowers`)
    expect(document.querySelectorAll('script[type="application/ld+json"][data-seo-route]')).toHaveLength(1)

    const second = resolveRouteSeo({
      route: 'plants/flowers',
      section: 'plants',
      plantCategory: 'flowers',
      language: 'en-US',
    })
    applyDocumentSeo(second)
    expect(document.title).toBe(second.title)
    expect(CJK.test(document.title)).toBe(false)
    expect(document.querySelectorAll('meta[name="description"]')).toHaveLength(1)
    expect(document.querySelectorAll('meta[name="keywords"]')).toHaveLength(1)
    expect(document.querySelectorAll('link[rel="canonical"]')).toHaveLength(1)
    expect(document.querySelectorAll('script[type="application/ld+json"][data-seo-route]')).toHaveLength(1)
    expect(document.querySelectorAll('script[type="application/ld+json"][data-seo-site]')).toHaveLength(1)
    expect(document.querySelector('meta[property="og:locale"]')?.getAttribute('content')).toBe('en_US')
    expect(document.querySelector('meta[property="og:locale:alternate"]')?.getAttribute('content')).toBe('zh_CN')
    expect(CJK.test(document.head.innerHTML)).toBe(false)
  })

  it('clears all CJK from static index.html head in en-US and restores Chinese brand metadata in zh-CN', () => {
    const headMatch = indexHtml.match(/<head>([\s\S]*?)<\/head>/)
    expect(headMatch).not.toBeNull()
    document.head.innerHTML = headMatch![1]

    const en = resolveRouteSeo({
      route: 'plants/flowers',
      section: 'plants',
      plantCategory: 'flowers',
      language: 'en-US',
    })
    applyDocumentSeo(en)
    expect(CJK.test(document.head.innerHTML)).toBe(false)
    expect(document.querySelector('meta[property="og:locale"]')?.getAttribute('content')).toBe('en_US')
    expect(document.querySelector('meta[property="og:locale:alternate"]')?.getAttribute('content')).toBe('zh_CN')
    const enSiteLd = JSON.parse(document.querySelector('script[type="application/ld+json"][data-seo-site]')!.textContent!)
    expect(enSiteLd['@graph'].find((node: { '@type': string }) => node['@type'] === 'WebSite').name).toBe('Petit Planet Guide - Arkive')

    const zh = resolveRouteSeo({
      route: 'plants/flowers',
      section: 'plants',
      plantCategory: 'flowers',
      language: 'zh-CN',
    })
    applyDocumentSeo(zh)
    expect(document.title).toContain('星布谷地花朵杂交与花卉图鉴 - 藏舟攻略')
    expect(document.querySelector('meta[property="og:locale"]')?.getAttribute('content')).toBe('zh_CN')
    expect(document.querySelector('meta[property="og:locale:alternate"]')?.getAttribute('content')).toBe('en_US')
    const zhSiteLd = JSON.parse(document.querySelector('script[type="application/ld+json"][data-seo-site]')!.textContent!)
    expect(zhSiteLd['@graph'].find((node: { '@type': string }) => node['@type'] === 'WebSite').alternateName).toContain('星布谷地藏舟攻略')
  })
})
