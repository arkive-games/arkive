import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { openCatalog, settleReference, verifyReactSource } from './catalog-reference.mjs'

const { react } = JSON.parse(readFileSync(new URL('coverage.json', import.meta.url)))
const { clock, timezone } = JSON.parse(readFileSync(new URL('cases.json', import.meta.url)))
verifyReactSource(react)

async function cursor(locator) {
  return locator.evaluate(node => {
    const rect = node.getBoundingClientRect()
    const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
    if (!node.contains(target)) throw new Error('pointer intercepted')
    return getComputedStyle(target).cursor
  })
}

async function tab(page, target) {
  await page.keyboard.press('Tab')
  assert.ok(await target.evaluate(node => node === document.activeElement))
  return target.evaluate(async node => {
    await new Promise(requestAnimationFrame)
    await Promise.all(node.getAnimations().map(animation => animation.finished))
    const style = getComputedStyle(node)
    return [style.outline, style.outlineOffset]
  })
}

async function dropdown(page, name) {
  const trigger = page.getByRole('button', { name, exact: true })
  const menu = page.getByRole('menu', { name, exact: true })
  const first = menu.getByRole('menuitem').first()
  await trigger.focus({ timeout: 2000 })
  await menu.waitFor({ timeout: 2000 })
  await page.keyboard.press('ArrowDown')
  await first.and(page.locator(':focus')).waitFor({ timeout: 2000 })
  const highlight = await first.evaluate(async node => {
    await new Promise(requestAnimationFrame)
    await Promise.all(node.getAnimations().map(animation => animation.finished))
    return getComputedStyle(node).backgroundColor
  })
  const cursors = [await cursor(trigger), await cursor(first)]
  await page.keyboard.press('Escape')
  await trigger.and(page.locator(':focus')).waitFor({ timeout: 2000 })
  assert.ok(await menu.isVisible())
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden', timeout: 2000 })
  assert.ok(await page.evaluate(() => document.activeElement === document.body))
  return { highlight, cursors }
}

async function sample(trigger, target, axis, milliseconds, reduced) {
  const initial = await target.boundingBox()
  await trigger.hover({ force: true })
  const samples = await target.evaluate(async (node, [axis, duration]) => {
    const start = performance.now()
    const frames = []
    do {
      await new Promise(requestAnimationFrame)
      frames.push(node.getBoundingClientRect()[axis])
    } while (performance.now() - start < duration + 80)
    return frames
  }, [axis, milliseconds])
  const final = await target.boundingBox()
  assert.ok(final.width > 0 && final.height > 0 && final[axis] > initial[axis])
  assert.equal(samples.some(value => value > initial[axis] && value < final[axis]), !reduced, `${axis}: intermediate frame`)
  assert.equal(samples.some(value => value > final[axis]), !reduced, `${axis}: overshoot`)
  return { initial, final }
}

async function exercise(browser, profile, reference) {
  const page = await browser.newPage({ ...profile, locale: 'en-US', timezoneId: timezone, serviceWorkers: 'block' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  try {
    if (reference) {
      await openCatalog(page, clock, link => link.click())
      await settleReference(page, profile.viewport, true)
    } else {
      await page.goto('http://127.0.0.1:15192/')
      await page.getByTestId('catalog-grid').waitFor()
      await page.evaluate(() => document.fonts.ready)
    }
    const pick = (selector, id) => reference ? page.locator(selector).first() : page.getByTestId(id).first()
    const input = page.locator(reference ? '.catalog-search input' : '[data-testid=catalog-search-control] input')
    const submit = pick('.catalog-search button[type=submit]', 'catalog-submit')
    const categories = page.locator(reference ? '.catalog-categories button' : '[data-testid=catalog-categories] [role=button]')
    const category = categories.first()
    const links = page.locator(reference ? 'a.catalog-game-link' : 'a[data-testid=catalog-game-link]')
    const destinations = await links.evaluateAll(nodes => nodes.map(node => node.href))
    assert.equal(destinations.length, 10)
    const cover = pick('.catalog-game-cover', 'catalog-cover')
    const bookmark = pick('.catalog-bookmark', 'catalog-bookmark')
    const forum = page.locator(reference ? 'header nav a' : '[data-testid=catalog-navigation] [role=link]').last()
    const indicator = page.getByTestId('nav-indicator')
    const reduced = profile.reducedMotion === 'reduce'
    const pointers = await Promise.all([input, submit, category, cover, bookmark, forum].map(cursor))
    const navigation = await sample(forum, indicator, 'x', 450, reduced)
    const search = await sample(submit, submit, 'width', 350, reduced)
    await page.mouse.move(0, 0)
    await page.waitForFunction(left => document.querySelector('[data-testid=nav-indicator]').getBoundingClientRect().x === left,
      navigation.initial.x, { timeout: 2000 })
    await input.focus()
    const focus = [await tab(page, submit), await tab(page, category)]
    await categories.last().focus()
    focus.push(await tab(page, links.first()), await tab(page, bookmark))
    await page.keyboard.press('Shift+Tab')
    assert.ok(await links.first().evaluate(node => node === document.activeElement))
    const menus = [await dropdown(page, 'Language'), await dropdown(page, 'Switch theme')]
    assert.deepEqual(errors, [])
    return { pointers, navigation, search, focus, menus, destinations }
  } finally {
    await page.close()
  }
}

const browser = await chromium.launch()
try {
  for (const colorScheme of ['light', 'dark']) {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      const profile = { colorScheme, reducedMotion, viewport: { width: 1440, height: 1000 } }
      const expected = await exercise(browser, profile, true)
      const actual = await exercise(browser, profile, false)
      assert.deepEqual(actual, expected)
      console.log(colorScheme, reducedMotion, 'catalog motion, cursors and keyboard focus matched')
    }
  }
} finally {
  await browser.close()
}
