// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import indexHtml from '../index.html?raw'
import { applyMetaSeo, resolveMetaSeo } from './seo'

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/

beforeEach(() => {
  const headMatch = indexHtml.match(/<head>([\s\S]*?)<\/head>/)
  document.head.innerHTML = headMatch ? headMatch[1] : ''
})

describe('meta portal bilingual SEO synchronization', () => {
  it('clears all CJK characters from document.head and JSON-LD in en-US while keeping ownership proofs', () => {
    applyMetaSeo(resolveMetaSeo('en-US'))

    expect(document.title).toBe('Arkive.games | Sail Games With Us.')
    expect(CJK.test(document.head.innerHTML)).toBe(false)
    expect(document.querySelector('meta[name="baidu-site-verification"]')?.getAttribute('content')).toBe('codeva-8DT7tLqTLq')
    expect(document.querySelector('meta[property="og:locale"]')?.getAttribute('content')).toBe('en_US')
    expect(document.querySelector('meta[property="og:locale:alternate"]')?.getAttribute('content')).toBe('zh_CN')
    expect(document.querySelector('meta[property="og:site_name"]')?.getAttribute('content')).toBe('Arkive')

    const siteLd = JSON.parse(document.querySelector('script[type="application/ld+json"][data-seo-site]')!.textContent!)
    const website = siteLd['@graph'].find((node: { '@type': string }) => node['@type'] === 'WebSite')
    expect(website.name).toBe('Arkive')
    expect(website.hasPart.some((part: { url: string }) => part.url === 'https://petit-planet.arkive.games/')).toBe(true)
  })

  it('restores complete Chinese brand, Petit Planet keywords, and structured data when switching back to zh-CN', () => {
    applyMetaSeo(resolveMetaSeo('en-US'))
    applyMetaSeo(resolveMetaSeo('zh-CN'))

    expect(document.title).toBe('藏舟攻略 Arkive | 万千攻略，藏于一舟')
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toContain('星布谷地')
    expect(document.querySelector('meta[name="keywords"]')?.getAttribute('content')).toContain('星布谷地藏舟攻略')
    expect(document.querySelector('meta[property="og:locale"]')?.getAttribute('content')).toBe('zh_CN')
    expect(document.querySelector('meta[property="og:locale:alternate"]')?.getAttribute('content')).toBe('en_US')
    expect(document.querySelectorAll('script[type="application/ld+json"][data-seo-site]')).toHaveLength(1)

    const siteLd = JSON.parse(document.querySelector('script[type="application/ld+json"][data-seo-site]')!.textContent!)
    const website = siteLd['@graph'].find((node: { '@type': string }) => node['@type'] === 'WebSite')
    expect(website.name).toBe('藏舟攻略')
    expect(website.hasPart.find((part: { url: string }) => part.url === 'https://petit-planet.arkive.games/')?.alternateName).toContain('星布谷地藏舟攻略')
  })
})
