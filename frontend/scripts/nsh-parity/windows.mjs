import assert from 'node:assert/strict'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { openCatalog, settleReference, verifyReactSource } from './catalog-reference.mjs'
import { compareImage, digest } from './compare.mjs'
import { fixtures } from './fixtures.mjs'
import { measure } from './measure.mjs'

const { react } = JSON.parse(readFileSync(new URL('coverage.json', import.meta.url)))
const cases = JSON.parse(readFileSync(new URL('cases.json', import.meta.url)))
const frontend = resolve(import.meta.dirname, '../..')
const directory = resolve(process.argv[2] ?? join(frontend, 'nsh'))
const output = join(directory, 'comparison')
const files = readdirSync(directory).filter(name => /^catalog-\d+x\d+-\d+dpi\.png$/.test(name))
assert.equal(files.length, cases.profiles.length, 'expected one native capture per desktop viewport')
verifyReactSource(react)
mkdirSync(output)
const report = {}
const failures = []
const server = process.env.GITHUB_ACTIONS ? await createServer({ root: join(frontend, 'apps/meta'), server: { host: 'localhost' } }) : null
const browser = await chromium.launch({ args: ['--disable-partial-raster', '--disable-checker-imaging'] })
try {
  await server?.listen()
  for (const { viewport } of cases.profiles) {
    const size = `${viewport.width}x${viewport.height}`
    const file = files.find(name => name.startsWith(`catalog-${size}-`))
    assert.ok(file, `missing ${size} native capture`)
    const dpi = Number(file.match(/-(\d+)dpi/)[1])
    assert.ok(dpi > 0)
    const scale = dpi / 96
    const locale = 'en-US'
    const context = await browser.newContext({ locale, viewport, colorScheme: 'light', deviceScaleFactor: scale,
      timezoneId: cases.timezone, reducedMotion: 'reduce', serviceWorkers: 'block' })
    const assets = await fixtures(context, join(output, size), true)
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await openCatalog(page, cases.clock, link => link.click())
    await settleReference(page, viewport, true)
    const layout = await page.evaluate(measure)
    const { state } = layout
    assert.deepEqual(state.viewport, viewport)
    assert.equal(state.scale, scale)
    assert.equal(state.locale, locale)
    assert.equal(state.dark, false)
    assert.equal(state.path, '/#games')
    assert.equal(state.cards.length, 10)
    assert.equal(state.focus, false)
    assert.equal(state.value, '')
    const regions = { screen: undefined, header: [0, 0, viewport.width, 98] }
    for (const [name, selector] of [['search', '.catalog-search'], ['card', '.catalog-game-card']]) {
      const { x, y, width, height } = await page.locator(selector).first().boundingBox()
      regions[name] = [x, y, width, height]
    }
    const reference = await page.screenshot({ path: join(output, `react-${size}.png`), animations: 'disabled' })
    const resources = assets.snapshot(cases.steps[0], cases.atlas, locale)
    assets.finish()
    assert.deepEqual(errors, [])
    const native = readFileSync(join(directory, file))
    const comparisons = {}
    for (const [name, crop] of Object.entries(regions)) {
      const pixels = await compareImage(page, reference, native, viewport, scale, join(output, `${size}-${name}-diff.png`), crop)
      comparisons[name] = { crop, ...pixels }
      console.log(size, name, pixels)
      if (pixels.exact) failures.push(`${size} ${name}: ${pixels.withinLimit ? 'unreviewed differences' : 'pixel limit exceeded'}`)
    }
    report[size] = { react, os: process.platform, chromium: browser.version(), dpi, clock: cases.clock,
      reference: digest(reference), native: digest(native), resources, layout, comparisons }
    await context.close()
  }
  writeFileSync(join(output, 'report.json'), JSON.stringify(report, null, 2))
  assert.equal(process.platform, 'win32', 'only Windows captures on the same runner qualify')
  assert.deepEqual(failures, [], 'Windows catalog differs from React')
} finally {
  await browser.close()
  await server?.close()
}
