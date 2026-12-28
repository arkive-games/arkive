import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { compareCapture, digest } from './compare.mjs'
import { fixtures } from './fixtures.mjs'
import { coverage, inventory } from './inventory.mjs'
import { measure } from './measure.mjs'

const cases = JSON.parse(readFileSync(new URL('cases.json', import.meta.url)))
const routes = inventory()
const root = resolve(import.meta.dirname, '../../..')
const args = process.argv.slice(2)
assert.ok(args.every(arg => ['--catalog', '--empty', '--record-react'].includes(arg)))
const catalog = args.includes('--catalog')
const empty = args.includes('--empty')
assert.ok(!(empty && catalog))
const suite = empty ? cases.empty : catalog ? cases.catalog : cases
const profiles = catalog || empty ? [...cases.profiles, ...cases.catalog.profiles] : cases.profiles
const steps = catalog ? [...cases.steps.filter(step => !step.camera), ...suite.steps] : suite.steps
const directory = join(root, 'output/playwright/nsh-parity', coverage.react, `${empty ? 'empty-' : catalog ? 'catalog-' : ''}v${suite.version}`)
const recording = args.includes('--record-react')
const mode = recording ? 'react' : 'replay'
const folder = join(directory, mode)
const manifest = join(directory, 'react', 'expectations.json')
if (recording) {
  assert.ok(!existsSync(manifest), 'reference exists; review before incrementing cases.version')
  execFileSync('git', ['diff', '--exit-code', coverage.react, '--', 'frontend/apps', 'frontend/packages', 'frontend/vite', 'frontend/pnpm-lock.yaml'], { cwd: root, stdio: 'ignore' })
}
mkdirSync(folder, { recursive: true })
const expected = recording ? {} : JSON.parse(readFileSync(manifest, 'utf8'))
if (!recording) assert.equal(digest(readFileSync(manifest)), suite.expectations, 'stale React expectations')
const browser = await chromium.launch({ args: ['--disable-partial-raster', '--disable-checker-imaging'] })
const reports = {}
try {
  for (const profile of profiles) {
    const { locale, viewport, theme, scale } = profile
    const touch = profile.input === 'touch'
    const activate = locator => touch ? locator.tap() : locator.click()
    const context = await browser.newContext({ locale, viewport, colorScheme: theme, deviceScaleFactor: scale,
      timezoneId: cases.timezone, reducedMotion: 'reduce', serviceWorkers: 'block', hasTouch: touch })
    const id = `${locale}-${theme}-${viewport.width}`
    const assets = await fixtures(context, join(directory, id), recording)
    const page = await context.newPage()
    const transitions = []
    const search = page.locator('.catalog-search input')
    const card = page.locator('.catalog-game-link[href*="localhost:15174"]')
    await page.clock.setFixedTime(new Date(cases.clock))
    await page.goto('http://localhost:15172')
    await page.waitForLoadState('networkidle')
    await activate(page.locator('a[href="#games"]:visible').first())
    await card.waitFor()
    for (const step of steps) {
      assert.ok(routes.has(step.host + step.route))
      const name = `${id}-${step.state}`
      console.log(mode, name)
      if (step.state === 'focus') await activate(search)
      if (step.state === 'empty') {
        await search.fill(suite.query)
        await page.locator('.catalog-empty[role=status]').waitFor()
      }
      if (step.state === 'cleared') {
        await activate(page.locator('.catalog-search-clear'))
        await card.waitFor()
      }
      if (step.state === 'filtered') {
        await search.fill(cases.query)
        await page.waitForFunction(() => document.querySelectorAll('.catalog-game-link').length === 1 &&
          (innerWidth < 1024 || document.querySelector('[data-ship]')?.getBoundingClientRect().right >= innerWidth - 4))
      }
      if (step.state === 'bookmark') {
        await activate(page.locator('.catalog-bookmark'))
        await page.getByRole('dialog').waitFor()
        await page.locator('[data-slot="dialog-close"]:focus').waitFor()
      }
      if (step.state === 'dismissed') {
        if (touch) await activate(page.locator('[data-slot="dialog-close"]'))
        else await page.keyboard.press('Escape')
        await page.getByRole('dialog').waitFor({ state: 'hidden' })
        await page.waitForFunction(() => document.activeElement === document.body)
        assert.equal(await search.inputValue(), cases.query)
        assert.equal(await page.locator('.catalog-bookmark').getAttribute('aria-pressed'), 'false')
      }
      if (step.state === 'map') {
        await card.click()
        await page.waitForURL('http://localhost:15174/')
        await page.waitForFunction(() => Boolean(window.__glMap))
      }
      await page.mouse.move(0, 0)
      await page.evaluate(() => document.querySelectorAll('img').forEach(image => { image.loading = 'eager' }))
      await page.waitForLoadState('networkidle')
      await page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all([...document.images].map(image => image.decode()))
      })
      if (step.state === 'idle') {
        await page.setViewportSize({ ...viewport, width: viewport.width + 1 })
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        await page.setViewportSize(viewport)
      }
      await page.waitForFunction(() => document.getAnimations().every(animation =>
        animation.playState !== 'running' || animation.effect?.getTiming().iterations === Infinity))
      const resources = assets.snapshot(step, cases.atlas, locale)
      const { state, ...layout } = await page.evaluate(measure)
      assert.equal(state.path, step.route)
      assert.equal(state.port, step.camera ? '15174' : '15172')
      assert.equal(state.locale, locale)
      assert.equal(state.dark, theme === 'dark')
      assert.deepEqual(state.viewport, viewport)
      assert.equal(state.scale, scale)
      assert.equal(state.focus, ['focus', 'filtered', 'empty', 'cleared'].includes(step.state))
      if (empty) {
        assert.equal(state.cards.length, step.state === 'empty' ? 0 : 10)
        assert.equal(state.value, step.state === 'empty' ? suite.query : '')
      }
      if (step.state === 'filtered') assert.deepEqual(state.cards, ['http://localhost:15174/'])
      if (step.camera) {
        assert.deepEqual(layout.camera, step.camera)
        assert.deepEqual(layout.layers, step.layers)
      }
      transitions.push(state)
      const key = { react: coverage.react, clock: cases.clock, timezone: cases.timezone, os: process.platform, browser: browser.version(), ...profile, ...step }
      const image = await page.screenshot({ path: join(folder, name + '.png'), animations: 'disabled' })
      const capture = { key, ...resources, ...layout, transitions: [...transitions] }
      if (recording) expected[name] = { ...capture, image: digest(image) }
      else {
        reports[name] = await compareCapture(page, expected[name], { ...capture, image }, directory, name)
        if (reports[name].exact) {
          reports[name].image = digest(image)
          console.log(reports[name])
        }
      }
    }
    assets.finish()
    await context.close()
  }
  if (recording) writeFileSync(manifest, JSON.stringify(expected, null, 2), { flag: 'wx' })
  else {
    writeFileSync(join(folder, 'report.json'), JSON.stringify(reports, null, 2))
    assert.deepEqual(Object.keys(reports), Object.keys(expected), 'incomplete replay')
    for (const [name, report] of Object.entries(reports)) assert.ok(report.withinLimit, `${name}: pixel limit exceeded`)
    for (const [name, report] of Object.entries(reports)) assert.equal(report.exact, 0, `${name}: unreviewed React rasterization`)
  }
  console.log('React expectations:', digest(readFileSync(manifest)))
} finally {
  await browser.close()
}
