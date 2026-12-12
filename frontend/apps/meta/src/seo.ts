import seoLocale from './seoLocale.json'

type SupportedSeoLocale = keyof typeof seoLocale

export interface MetaSeoMetadata {
  title: string
  description: string
  ogDescription: string
  twitterDescription: string
  keywords: string
  siteName: string
  ogLocale: string
  ogLocaleAlternate: string
  siteJsonLd: string
}

function resolveLocaleKey(language: string): SupportedSeoLocale {
  if (language in seoLocale) return language as SupportedSeoLocale
  return 'en-US'
}

export function resolveMetaSeo(language: string): MetaSeoMetadata {
  const copy = seoLocale[resolveLocaleKey(language)]
  const siteJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': 'https://arkive.games/#organization',
        name: copy.orgName,
        alternateName: copy.orgAlternateNames,
        url: 'https://arkive.games/',
        logo: 'https://arkive.games/arkive-pwa-icon-512.png',
      },
      {
        '@type': 'WebSite',
        '@id': 'https://arkive.games/#website',
        name: copy.websiteName,
        alternateName: copy.websiteAlternateNames,
        url: 'https://arkive.games/',
        inLanguage: copy.inLanguage,
        publisher: { '@id': 'https://arkive.games/#organization' },
        hasPart: copy.parts.map((part) => ({
          '@type': 'WebSite',
          ...part,
        })),
      },
    ],
  })
  return {
    title: copy.title,
    description: copy.description,
    ogDescription: copy.ogDescription,
    twitterDescription: copy.twitterDescription,
    keywords: copy.keywords,
    siteName: copy.siteName,
    ogLocale: copy.ogLocale,
    ogLocaleAlternate: copy.ogLocaleAlternate,
    siteJsonLd,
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

function upsertSiteJsonLd(json: string): void {
  let element = document.head.querySelector<HTMLScriptElement>('script[type="application/ld+json"][data-seo-site]')
    ?? document.head.querySelector<HTMLScriptElement>('script[type="application/ld+json"]')
  if (!element) {
    element = document.createElement('script')
    element.setAttribute('type', 'application/ld+json')
    document.head.append(element)
  }
  element.setAttribute('data-seo-site', 'true')
  element.textContent = json
}

export function applyMetaSeo(meta: MetaSeoMetadata): void {
  document.title = meta.title
  upsertMeta('name', 'description', meta.description)
  upsertMeta('name', 'keywords', meta.keywords)
  upsertMeta('property', 'og:site_name', meta.siteName)
  upsertMeta('property', 'og:title', meta.title)
  upsertMeta('property', 'og:description', meta.ogDescription)
  upsertMeta('property', 'og:locale', meta.ogLocale)
  upsertMeta('property', 'og:locale:alternate', meta.ogLocaleAlternate)
  upsertMeta('name', 'twitter:title', meta.title)
  upsertMeta('name', 'twitter:description', meta.twitterDescription)
  upsertSiteJsonLd(meta.siteJsonLd)
}
