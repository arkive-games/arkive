import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { openCatalog, settleReference, verifyReactSource } from './catalog-reference.mjs'

const { react } = JSON.parse(readFileSync(new URL('coverage.json', import.meta.url)))
const { clock, timezone } = JSON.parse(readFileSync(new URL('cases.json', import.meta.url)))
verifyReactSource(react)

async function exercise(browser, reference, viewport) {
  const mobile = viewport.width < 768
  const page = await browser.newPage({ viewport, locale: 'en-US', timezoneId: timezone, hasTouch: mobile })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const activate = target => mobile ? target.tap() : target.click()
  const dialog = page.getByTestId('settings-dialog')
  const button = name => page.getByRole('button', { name, exact: true })
  const focused = control => control.and(page.locator(':focus')).waitFor()
  const keys = () => page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('settings-probe')).sort())
  try {
    if (reference) {
      await openCatalog(page, clock, activate)
      await settleReference(page, viewport, true)
    } else {
      await page.goto('http://127.0.0.1:15192/')
      await page.getByTestId('catalog-grid').waitFor()
    }
    if (mobile) {
      await activate(button('Open menu'))
      await activate(page.locator(reference ? '.home-sheet' : '[data-testid=mobile-sheet]').getByRole('button', { name: 'Site settings' }))
    } else await activate(button('Site settings'))
    await focused(dialog.getByRole('button', { name: 'Close' }))
    await page.keyboard.press('Tab')
    const auto = page.getByTestId('settings-general-theme-auto')
    await focused(auto)
    assert.equal(await auto.getAttribute('aria-pressed'), 'true')
    await dialog.evaluate(async node => {
      for (let parent = node; parent; parent = parent.parentElement) {
        await Promise.all(parent.getAnimations().map(animation => animation.finished))
      }
    })
    const geometry = await dialog.boundingBox()
    const dark = page.getByTestId('settings-general-theme-dark')
    await activate(dark)
    await dialog.locator('[data-testid=settings-general-theme-dark][aria-pressed=true]').waitFor()
    await activate(dialog.getByText('Local data', { exact: true }))
    await page.evaluate(() => {
      localStorage.setItem('settings-probe', 'unrelated')
      for (const stateClass of ['recent_activity', 'task_draft', 'user_preference', 'durable_progress']) {
        localStorage.setItem(`arkive.memory.site.settings-probe.${stateClass}`, JSON.stringify({
          stateClass, schemaVersion: '1.0.0', value: 'fixture', writtenAt: Date.now(),
        }))
      }
    })
    const all = page.getByTestId('local-data-clear-all')
    const before = await keys()
    assert.equal(before.length, 5)
    await activate(all)
    await focused(button('Keep it'))
    await activate(button('Keep it'))
    await focused(all)
    assert.deepEqual(await keys(), before)
    for (const [action, record] of [['clear-recent', 'recent_activity'], ['clear-drafts', 'task_draft'], ['reset-preferences', 'user_preference']]) {
      const previous = await keys()
      await activate(page.getByTestId(`local-data-${action}`))
      assert.deepEqual(await keys(), previous.filter(key => !key.endsWith(record)))
    }
    await activate(all)
    await focused(button('Keep it'))
    await activate(button('Clear data'))
    await focused(all)
    assert.deepEqual(await keys(), ['settings-probe'])
    await activate(dialog.getByText('Local data', { exact: true }))
    await activate(dialog.getByText('日本語', { exact: true }))
    await page.waitForFunction(() => document.documentElement.lang === 'ja-JP')
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=settings-dialog]').length === 1)
    assert.ok(await dialog.isVisible())
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    await page.reload()
    await page.waitForFunction(() => document.documentElement.lang === 'ja-JP')
    assert.deepEqual(errors, [])
    return geometry
  } finally {
    await page.close()
  }
}

const browser = await chromium.launch()
try {
  for (const width of [1440, 390]) {
    const viewport = { width, height: 844 }
    const expected = await exercise(browser, true, viewport)
    const actual = await exercise(browser, false, viewport)
    console.log(width, 'settings actions matched', { expected, actual })
    if (process.argv.includes('--compare')) assert.deepEqual(actual, expected)
  }
} finally {
  await browser.close()
}
