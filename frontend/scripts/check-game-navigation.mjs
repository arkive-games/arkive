// Use production links without making a single request to production. Route every
// document and asset to a local frozen build; only external game data is synthetic.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { destinations, home, matrix, portal } from './game-directory.mjs'

const apps = path.resolve(import.meta.dirname, '../apps')
const catalog = await createServer({
  root: path.join(apps, 'meta'), configFile: false, logLevel: 'error', server: { middlewareMode: true },
})
const routes = destinations(matrix)
const languages = ['zh-CN', 'en-US']
let entries
try {
  const { VISIBLE_SITES } = await catalog.ssrLoadModule('/src/sites.ts')
  const { default: i18n } = await catalog.ssrLoadModule('/src/i18n.ts')
  entries = VISIBLE_SITES.map(({ id, nameKey, guideLanguage }) => {
    const names = Object.fromEntries(languages.map(lng => {
      const name = i18n.getResource(lng, 'translation', nameKey)
      assert.ok(name, id + ': missing ' + lng + ' catalog name')
      return [lng, name]
    }))
    return { id, names, guideLanguage, notice: i18n.t('catalogStatus.chineseOnly', { lng: 'en-US' }) }
  })
} finally {
  await catalog.close()
}

// Permit the map shell to mount without private data repositories. Do not
// substitute the navigation component, its locale catalog, or game artwork.
const map = { id: 'sample', name: 'Sample', type: 'world', isVisible: true,
  tileWidth: 256, tileHeight: 256, tilesCountX: 1, tilesCountY: 1 }
function fixture(url, app) {
  if (url.endsWith('/city.json')) return { map, points: [{ id: 'sample', kind: 'small', x: 128, y: 128, z: 0, layer: 100 }] }
  if (url.endsWith('/cards.json')) return { cards: [], flashCardPools: [], attributes: [] }
  if (url.includes('/locales/')) return {}
  if (url.endsWith('/maps.json')) return { maps: [{ ...map, id: ({ oss: 'ground', vrising: 'Vardoran' })[app] ?? map.id }] }
  if (url.endsWith('/types.json')) return { categories: [], subtypes: [] }
  if (url.includes('/markers/')) return { markers: [] }
  if (url.includes('/regions/')) return { regions: [] }
  if (url.endsWith('/map-display.json')) return { maps: [], markers: {}, regions: {} }
  if (url.includes('/props-ground-')) return { props: [] }
  return {}
}


async function serve(route) {
  const request = route.request()
  const url = new URL(request.url())
  let app = matrix.include.find(row => url.origin === 'https://' + row.domain)?.app
  if (!app || request.method() !== 'GET') return route.abort()
  let pathname = url.pathname
  const mount = (portal.portal_games ?? []).find(id => app === 'meta' && pathname.startsWith('/' + id + '/'))
  if (mount) {
    app = mount
    pathname = pathname.slice(mount.length + 1)
  }
  if (pathname.startsWith('/data/')) return route.fulfill({ json: fixture(pathname, app) })
  const dist = path.resolve(apps, app, 'dist')
  const file = path.resolve(dist, '.' + decodeURIComponent(pathname))
  if (request.isNavigationRequest()) {
    if (pathname !== '/') return route.abort()
    return route.fulfill({ path: path.join(dist, 'index.html') })
  }
  if (!file.startsWith(dist + path.sep) || !existsSync(file)) return route.abort()
  return route.fulfill({ path: file, headers: { 'access-control-allow-origin': '*' } })
}

async function pageviews(page, expected) {
  await page.waitForFunction(n => (window._hmt ?? []).length >= n, expected.length)
  const actual = await page.evaluate(() => window._hmt.filter(([key]) => key === '_trackPageview').map(([, url]) => url))
  assert.deepEqual(actual, expected, 'SPA entry, navigation and back must not double-count')
}

async function exercise(page, id, mobile) {
  if (mobile) {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    assert.equal(overflow, false, id + ': unexpected mobile horizontal overflow')
  }
  if (['aion2', 'palworld', 'pbz', 'vrising', 'silverpalace', 'oss', 'glimmith'].includes(id)) {
    if (mobile && !['oss', 'glimmith'].includes(id)) await page.getByTestId('map-fab-search').tap()
    const search = page.getByTestId('marker-search').filter({ visible: true })
    if (mobile) await search.tap()
    await search.fill('no-such-marker-9234')
    const submit = page.getByTestId('search-submit').filter({ visible: true })
    if (mobile) await submit.tap()
    else await submit.click()
    const results = page.getByTestId('search-results')
    await results.waitFor({ state: 'attached' })
    assert.equal(await results.locator('li').count(), 0)
    await search.clear()
    await results.waitFor({ state: 'detached' })
    if (mobile && id === 'oss') {
      await page.getByTestId('tab-more').tap()
      const drawer = page.getByTestId('more-sheet')
      await drawer.waitFor({ state: 'visible' })
      await page.keyboard.press('Escape')
      await drawer.waitFor({ state: 'hidden' })
    }
    return
  }
  const paths = { 'petit-planet': '/neighbors/neighbor-yunguo', gmzz: '/tools/league-points', ro3: '/cards' }
  const target = paths[id]
  assert.ok(target, id + ': define a core task before launch')
  const link = page.locator('a[href="' + target + '"]:visible').first()
  const name = await link.innerText()
  await link.click()
  await page.waitForURL(new URL(target, routes.get(id)).href)
  if (id === 'petit-planet') {
    await page.getByRole('heading', { name, exact: true }).first().waitFor()
  } else if (id === 'gmzz') {
    const week = page.getByTestId('league-points-page').locator('thead button[aria-pressed]').first()
    await week.click()
    assert.equal(await week.getAttribute('aria-pressed'), 'true')
  } else {
    await page.getByTestId('ro3-card-filter-category').click()
    await page.getByTestId('ro3-card-category-collection').click()
    await page.getByTestId('catalog-selected-category-collection').waitFor()
  }
  await pageviews(page, [target])
  await page.goBack()
  await link.waitFor()
  assert.equal(page.url(), routes.get(id))
  await pageviews(page, [target, '/'])
  if (id === 'petit-planet') {
    if (mobile) await page.getByTestId('tab-more').tap()
    await page.locator('a[href="/codes"]:visible').first().click()
    await page.getByTestId('redeem-codes-page').waitFor()
    assert.equal(page.url(), new URL('/codes', routes.get(id)).href)
    await pageviews(page, [target, '/', '/codes'])
    await page.goBack()
    await link.waitFor()
    await pageviews(page, [target, '/', '/codes', '/'])
  }
}

async function journey(page, { id, names, notice, guideLanguage }, lng, mobile) {
  await page.goto(home + '/', { waitUntil: 'domcontentloaded' })
  if (mobile) await page.locator('.home-mobile-actions [aria-controls$="-menu"]').tap()
  await page.locator('a[href="#games"]:visible').first().click()
  const query = page.locator('form.catalog-search input')
  await query.fill(names[lng])
  await query.press('Enter')
  const card = page.locator('a.catalog-game-link').filter({ has: page.getByText(names[lng], { exact: true }) })
  await card.waitFor()
  const destination = routes.get(id)
  assert.equal(await card.evaluate(a => a.href), destination, 'wrong catalog target')
  if (guideLanguage && guideLanguage !== lng) await card.getByText(notice, { exact: true }).waitFor()
  await pageviews(page, ['/#games'])
  if (mobile) await card.tap()
  else await card.click()
  await page.waitForURL(destination)
  if (!mobile) {
    const chip = page.locator('header.arkive-map-topbar [data-testid="game-chip"]')
    await chip.waitFor()
    assert.equal((await chip.innerText()).replace(/\s/g, ''), names[guideLanguage ?? lng].replace(/\s/g, ''))
    const icon = chip.locator('img')
    assert.equal(await icon.count(), 1)
    assert.ok(await icon.isVisible())
    await icon.evaluate(img => img.decode())
    assert.ok(await icon.evaluate(img => img.naturalWidth > 0))
  }
  await exercise(page, id, mobile)
  await page.goBack()
  await query.waitFor()
  assert.equal(page.url(), home + '/#games')
  assert.equal(await query.inputValue(), names[lng], 'restore directory search')
  await card.waitFor()
  if (id === 'glimmith') await pageviews(page, ['/#games', '/#glimmith/tutorial', '/#games'])
}

const browser = await chromium.launch()
try {
  for (const lng of languages) for (const width of [1280, 390]) for (const entry of entries) {
    const mobile = width === 390
    const page = await browser.newPage({ locale: lng, viewport: { width, height: mobile ? 844 : 900 },
      hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block' })
    const label = [entry.id, lng, width].join(' ')
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(8000)
    try {
      await page.route('**/*', serve)
      await journey(page, entry, lng, mobile)
      assert.deepEqual(errors, [])
      console.log('game-navigation: ' + label + ' OK')
    } catch (cause) {
      throw new Error(label + ' at ' + page.url() + ': ' + errors.join('; ') + cause.message, { cause })
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
}
