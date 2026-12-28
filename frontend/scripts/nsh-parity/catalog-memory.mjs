import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { openCatalog, verifyReactSource } from './catalog-reference.mjs'

const { react } = JSON.parse(readFileSync(new URL('coverage.json', import.meta.url)))
const { clock, timezone } = JSON.parse(readFileSync(new URL('cases.json', import.meta.url)))
verifyReactSource(react)

async function exercise(browser, reference) {
  const context = await browser.newContext({ locale: 'en-US', timezoneId: timezone, serviceWorkers: 'block' })
  context.setDefaultTimeout(6000)
  const errors = []
  context.on('weberror', error => errors.push(error.error().message))
  const input = reference ? '.catalog-search input' : '[data-testid=catalog-search-control] input'
  const categories = reference ? '.catalog-categories button' : '[data-testid=catalog-categories] [role=button]'
  const cards = reference ? 'a.catalog-game-link' : 'a[data-testid=catalog-game-link]'
  const open = async () => {
    const page = await context.newPage()
    if (reference) await openCatalog(page, clock, link => link.click())
    else await page.goto('http://127.0.0.1:15192/')
    await page.locator(input).waitFor()
    return page
  }
  const state = async page => {
    await page.locator(input).waitFor()
    await page.locator(cards).first().waitFor()
    return page.evaluate(({ input, categories, cards }) => {
      const records = {}
      for (const storage of [sessionStorage, localStorage]) {
        for (const key of Object.keys(storage)) {
          if (!key.includes('games-catalog.') && !key.endsWith('portal.recent-destinations')) continue
          const raw = storage.getItem(key)
          if (raw === '{broken') {
            records[key] = raw
            continue
          }
          const { value, schemaVersion, stateClass, writtenAt, expiresAt } = JSON.parse(raw)
          const data = Array.isArray(value) ? value.map(({ timestamp, ...item }) => ({ ...item, dated: Number.isFinite(timestamp) })) : value
          records[key] = { storage: storage === sessionStorage ? 'tab' : 'device', schemaVersion, stateClass, age: expiresAt - writtenAt, data }
        }
      }
      return {
        query: document.querySelector(input).value,
        active: [...document.querySelectorAll(categories)].findIndex(node => node.getAttribute('aria-pressed') === 'true'),
        games: [...document.querySelectorAll(cards)].map(node => node.href),
        records,
      }
    }, { input, categories, cards })
  }
  try {
    const page = await open()
    await page.locator(categories).nth(3).click()
    await page.locator(input).fill('Palworld')
    const link = page.locator('a[href*="localhost:15174"]')
    const visits = []
    for (const method of ['Enter', 'click']) {
      if (method === 'Enter') await link.press('Enter')
      else await link.click()
      await page.waitForURL('http://localhost:15174/')
      await page.goBack()
      await link.waitFor()
      visits.push(await state(page))
    }
    assert.equal(visits[0].query, 'Palworld')
    assert.equal(visits[0].active, 3)
    assert.deepEqual(visits[0].games, ['http://localhost:15174/'])
    assert.deepEqual(visits[1], visits[0])
    await page.reload()
    const restored = await state(page)
    assert.deepEqual(restored, visits[0])
    const fresh = await state(await open())
    assert.equal(fresh.query, '')
    assert.equal(fresh.active, 0)
    assert.equal(fresh.games.length, 10)
    assert.equal(fresh.records['arkive.memory.site.portal.recent-destinations'].data.length, 1)
    await page.evaluate(() => {
      const key = 'arkive.memory.site.games-catalog.query'
      const previous = JSON.parse(sessionStorage.getItem(key))
      sessionStorage.setItem(key, JSON.stringify({ ...previous, expiresAt: 1 }))
      sessionStorage.setItem('arkive.memory.site.games-catalog.category', '{broken')
    })
    await page.reload()
    const rejected = await state(page)
    assert.equal(rejected.query, '')
    assert.equal(rejected.active, 0)
    assert.deepEqual(errors, [])
    return { restored, fresh, rejected }
  } finally {
    await context.close()
  }
}

const browser = await chromium.launch()
try {
  const expected = await exercise(browser, true)
  assert.deepEqual(await exercise(browser, false), expected)
  console.log('React and NSH matched on return, reload, repeat visits, tab isolation and invalid session records')
} finally {
  await browser.close()
}
