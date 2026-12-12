import { catalogText, plantEntryOf, type Language, type Section } from './data'
import { creatureById, isCreatureCategory, type CreatureCategory } from './creatures'
import { flowers } from './flowers'
import { localById } from './locals'
import { routeHref } from './router'
import { isPlantCategory, specimenByRoute, type PlantCategory } from './specimens'

export const SITE_ORIGIN = 'https://petit-planet.arkive.games'

type StaticSeoRoute =
  | 'neighbors'
  | 'recipes'
  | 'plants'
  | 'plants/crop'
  | 'plants/flowers'
  | 'plants/scenery'
  | 'plants/forage'
  | 'creatures'
  | 'creatures/water'
  | 'creatures/land'
  | 'creatures/coast'
  | 'codes'
  | 'changelog'

export interface RouteSeoMetadata {
  title: string
  description: string
  keywords: string
  siteName: string
  ogLocale: string
  ogLocaleAlternate: string
  canonicalUrl: string
  siteJsonLd: string
  jsonLd: string
}

interface BreadcrumbItem {
  name: string
  path: string
}

function interpolate(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? '')
}

function plantCategoryForEntry(id: string): PlantCategory | undefined {
  if (flowers.has(id)) return 'flowers'
  const specimen = specimenByRoute.get(id)
  if (specimen) return specimen.kind
  return plantEntryOf(id)?.plant
}

function toUrl(path: string): string {
  return new URL(path, SITE_ORIGIN).href
}

function buildSiteJsonLd(language: Language): string {
  const schema = catalogText[language].seo.siteSchema
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': 'https://arkive.games/#organization',
        name: schema.orgName,
        alternateName: schema.orgAlternateNames,
        url: 'https://arkive.games/',
        logo: 'https://arkive.games/arkive-pwa-icon-512.png',
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_ORIGIN}/#website`,
        name: schema.websiteName,
        alternateName: schema.websiteAlternateNames,
        url: `${SITE_ORIGIN}/`,
        inLanguage: schema.inLanguage,
        publisher: { '@id': 'https://arkive.games/#organization' },
        about: {
          '@type': 'VideoGame',
          name: schema.gameName,
          alternateName: schema.gameAlternateNames,
        },
      },
    ],
  })
}

function buildJsonLd(
  pageType: 'CollectionPage' | 'ItemPage' | 'WebPage',
  title: string,
  description: string,
  canonicalUrl: string,
  language: Language,
  breadcrumbs: BreadcrumbItem[],
): string {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': pageType,
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: title,
        description,
        inLanguage: language,
        isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
        breadcrumb: { '@id': `${canonicalUrl}#breadcrumb` },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: breadcrumbs.map((item, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: item.name,
          item: toUrl(item.path),
        })),
      },
    ],
  })
}

export function resolveRouteSeo({
  route,
  section,
  language,
  plantCategory,
  creatureCategory,
  entryId,
  entryTitle,
}: {
  route: string
  section: Section | 'codes' | 'changelog'
  language: Language
  plantCategory?: PlantCategory
  creatureCategory?: CreatureCategory
  entryId?: string
  entryTitle?: string
}): RouteSeoMetadata {
  const copy = catalogText[language]
  const seo = copy.seo
  const canonicalPath = routeHref(route)
  const canonicalUrl = toUrl(canonicalPath)
  const ogLocale = language === 'zh-CN' ? 'zh_CN' : 'en_US'
  const ogLocaleAlternate = language === 'zh-CN' ? 'en_US' : 'zh_CN'
  const siteJsonLd = buildSiteJsonLd(language)
  const homeCrumb: BreadcrumbItem = { name: seo.homeLabel, path: '/' }

  if (entryId && entryTitle && section !== 'changelog' && section !== 'codes') {
    if (section === 'neighbors') {
      const isCrew = localById.has(entryId)
      const values = { name: entryTitle }
      const title = interpolate(isCrew ? seo.details.crewTitle : seo.details.neighborTitle, values)
      const description = interpolate(isCrew ? seo.details.crewDescription : seo.details.neighborDescription, values)
      const keywords = interpolate(isCrew ? seo.details.crewKeywords : seo.details.neighborKeywords, values)
      return {
        title,
        description,
        keywords,
        siteName: seo.siteName,
        ogLocale,
        ogLocaleAlternate,
        canonicalUrl,
        siteJsonLd,
        jsonLd: buildJsonLd('ItemPage', title, description, canonicalUrl, language, [
          homeCrumb,
          { name: entryTitle, path: canonicalPath },
        ]),
      }
    }

    if (section === 'recipes') {
      const values = { name: entryTitle }
      const title = interpolate(seo.details.recipeTitle, values)
      const description = interpolate(seo.details.recipeDescription, values)
      const keywords = interpolate(seo.details.recipeKeywords, values)
      return {
        title,
        description,
        keywords,
        siteName: seo.siteName,
        ogLocale,
        ogLocaleAlternate,
        canonicalUrl,
        siteJsonLd,
        jsonLd: buildJsonLd('ItemPage', title, description, canonicalUrl, language, [
          homeCrumb,
          { name: copy.sections.recipes, path: '/recipes' },
          { name: entryTitle, path: canonicalPath },
        ]),
      }
    }

    if (section === 'plants') {
      const category = plantCategoryForEntry(entryId)
      const isFlower = category === 'flowers'
      const categoryLabel = category ? copy.kinds[category] : copy.sections.plants
      const values = { name: entryTitle, category: categoryLabel }
      const title = interpolate(isFlower ? seo.details.flowerTitle : seo.details.plantTitle, values)
      const description = interpolate(isFlower ? seo.details.flowerDescription : seo.details.plantDescription, values)
      const keywords = interpolate(isFlower ? seo.details.flowerKeywords : seo.details.plantKeywords, values)
      const breadcrumbs: BreadcrumbItem[] = [
        homeCrumb,
        { name: copy.sections.plants, path: '/plants' },
        ...(category ? [{ name: copy.kinds[category], path: `/plants/${category}` }] : []),
        { name: entryTitle, path: canonicalPath },
      ]
      return {
        title,
        description,
        keywords,
        siteName: seo.siteName,
        ogLocale,
        ogLocaleAlternate,
        canonicalUrl,
        siteJsonLd,
        jsonLd: buildJsonLd('ItemPage', title, description, canonicalUrl, language, breadcrumbs),
      }
    }

    const creature = creatureById.get(entryId)
    const category = creature && isCreatureCategory(creature.category) ? creature.category : undefined
    const categoryLabel = category ? copy.kinds[category] : copy.sections.creatures
    const values = { name: entryTitle, category: categoryLabel }
    const title = interpolate(seo.details.creatureTitle, values)
    const description = interpolate(seo.details.creatureDescription, values)
    const keywords = interpolate(seo.details.creatureKeywords, values)
    const breadcrumbs: BreadcrumbItem[] = [
      homeCrumb,
      { name: copy.sections.creatures, path: '/creatures' },
      ...(category ? [{ name: copy.kinds[category], path: `/creatures/${category}` }] : []),
      { name: entryTitle, path: canonicalPath },
    ]
    return {
      title,
      description,
      keywords,
      siteName: seo.siteName,
      ogLocale,
      ogLocaleAlternate,
      canonicalUrl,
      siteJsonLd,
      jsonLd: buildJsonLd('ItemPage', title, description, canonicalUrl, language, breadcrumbs),
    }
  }

  const staticKey: StaticSeoRoute = section === 'changelog'
    ? 'changelog'
    : section === 'codes'
      ? 'codes'
      : section === 'plants' && plantCategory && isPlantCategory(plantCategory)
        ? (`plants/${plantCategory}` as StaticSeoRoute)
        : section === 'creatures' && creatureCategory && isCreatureCategory(creatureCategory)
          ? (`creatures/${creatureCategory}` as StaticSeoRoute)
          : section

  const entry = seo.routes[staticKey]
  const breadcrumbs: BreadcrumbItem[] = [homeCrumb]
  if (staticKey === 'changelog') {
    breadcrumbs.push({ name: copy.history.title, path: '/changelog' })
  } else if (staticKey === 'codes') {
    breadcrumbs.push({ name: copy.sections.codes, path: '/codes' })
  } else if (staticKey === 'recipes') {
    breadcrumbs.push({ name: copy.sections.recipes, path: '/recipes' })
  } else if (staticKey === 'plants') {
    breadcrumbs.push({ name: copy.sections.plants, path: '/plants' })
  } else if (staticKey.startsWith('plants/')) {
    const sub = staticKey.slice('plants/'.length) as PlantCategory
    breadcrumbs.push({ name: copy.sections.plants, path: '/plants' })
    breadcrumbs.push({ name: copy.kinds[sub], path: `/${staticKey}` })
  } else if (staticKey === 'creatures') {
    breadcrumbs.push({ name: copy.sections.creatures, path: '/creatures' })
  } else if (staticKey.startsWith('creatures/')) {
    const sub = staticKey.slice('creatures/'.length) as CreatureCategory
    breadcrumbs.push({ name: copy.sections.creatures, path: '/creatures' })
    breadcrumbs.push({ name: copy.kinds[sub], path: `/${staticKey}` })
  }

  const pageType = staticKey === 'changelog' ? 'WebPage' : 'CollectionPage'
  return {
    title: entry.title,
    description: entry.description,
    keywords: entry.keywords,
    siteName: seo.siteName,
    ogLocale,
    ogLocaleAlternate,
    canonicalUrl,
    siteJsonLd,
    jsonLd: buildJsonLd(pageType, entry.title, entry.description, canonicalUrl, language, breadcrumbs),
  }
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (!element) {
    element = document.createElement('meta')
    element.setAttribute(attr, key)
    document.head.append(element)
  }
  element.setAttribute('content', content)
}

function upsertCanonical(href: string): void {
  let element = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!element) {
    element = document.createElement('link')
    element.setAttribute('rel', 'canonical')
    document.head.append(element)
  }
  element.setAttribute('href', href)
}

function upsertSiteJsonLd(json: string): void {
  let element = document.head.querySelector<HTMLScriptElement>('script[type="application/ld+json"][data-seo-site]')
    ?? document.head.querySelector<HTMLScriptElement>('script[type="application/ld+json"]:not([data-seo-route])')
  if (!element) {
    element = document.createElement('script')
    element.setAttribute('type', 'application/ld+json')
    document.head.append(element)
  }
  element.setAttribute('data-seo-site', 'true')
  element.textContent = json
}

function upsertRouteJsonLd(json: string): void {
  let element = document.head.querySelector<HTMLScriptElement>('script[type="application/ld+json"][data-seo-route]')
  if (!element) {
    element = document.createElement('script')
    element.setAttribute('type', 'application/ld+json')
    element.setAttribute('data-seo-route', 'true')
    document.head.append(element)
  }
  element.textContent = json
}

export function applyDocumentSeo(meta: RouteSeoMetadata): void {
  document.title = meta.title
  upsertMeta('name', 'description', meta.description)
  upsertMeta('name', 'keywords', meta.keywords)
  upsertMeta('property', 'og:site_name', meta.siteName)
  upsertMeta('property', 'og:title', meta.title)
  upsertMeta('property', 'og:description', meta.description)
  upsertMeta('property', 'og:url', meta.canonicalUrl)
  upsertMeta('property', 'og:locale', meta.ogLocale)
  upsertMeta('property', 'og:locale:alternate', meta.ogLocaleAlternate)
  upsertMeta('name', 'twitter:title', meta.title)
  upsertMeta('name', 'twitter:description', meta.description)
  upsertCanonical(meta.canonicalUrl)
  upsertSiteJsonLd(meta.siteJsonLd)
  upsertRouteJsonLd(meta.jsonLd)
}
