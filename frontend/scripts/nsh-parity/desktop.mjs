import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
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
const mac = process.argv[2] === '--macos'
const dark = process.argv.includes('--dark')
if (dark) assert.deepEqual(process.argv.slice(2), ['--macos', '--dark'])
const colorScheme = dark ? 'dark' : 'light'
const directory = mac ? resolve(frontend, '../output/playwright/nsh-parity', dark ? 'macos-dark' : 'macos') : resolve(process.argv[2] ?? join(frontend, 'nsh'))
const output = join(directory, 'comparison')
verifyReactSource(react)
const sizes = cases.profiles.map(({ viewport }) => `${viewport.width}x${viewport.height}`)
if (mac) {
  assert.equal(process.platform, 'darwin')
  mkdirSync(directory, { recursive: true })
  assert.deepEqual(readdirSync(directory), [], 'archive or remove previous Mac captures first')
  execFileSync('swift', [join(import.meta.dirname, 'mac-capture.swift'), join(frontend, 'nsh/.nsh/out/Arkive.app'), directory, ...sizes], { stdio: 'inherit' })
}
const pattern = mac ? /^catalog-(\d+)x(\d+)-([12])x\.png$/ : /^catalog-(\d+)x(\d+)-(\d+)dpi\.png$/
const files = readdirSync(directory).filter(name => pattern.test(name))
assert.equal(files.length, sizes.length, 'expected one native capture per desktop viewport')
mkdirSync(output)
const report = {}
const failures = []
const server = process.env.GITHUB_ACTIONS ? await createServer({ root: join(frontend, 'apps/meta'), server: { host: 'localhost' } }) : null
const browser = await chromium.launch({ args: ['--disable-partial-raster', '--disable-checker-imaging'] })
try {
  await server?.listen()
  for (const file of files) {
    const [, width, height, units] = file.match(pattern)
    const viewport = { width: Number(width), height: Number(height) }
    const size = `${width}x${height}`
    const scale = mac ? Number(units) : Number(units) / 96
    assert.ok(scale > 0 && !report[size])
    const locale = 'en-US'
    const context = await browser.newContext({ locale, viewport, colorScheme, deviceScaleFactor: scale,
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
    assert.equal(state.dark, dark)
    assert.equal(state.path, '/#games')
    assert.equal(state.cards.length, 10)
    assert.equal(state.focus, false)
    assert.equal(state.value, '')
    const regions = { screen: undefined, header: [0, 0, viewport.width, 98] }
    for (const [name, selector] of [['search', '.catalog-search'], ['card', '.catalog-game-card']]) {
      const { x, y, width, height } = await page.locator(selector).first().boundingBox()
      regions[name] = [x, y, width, height]
    }
    if (mac) {
      const cover = page.locator('.catalog-game-cover:has(> img[src*="ro3-catalog"])')
      assert.equal(await cover.locator('img').evaluate(image => getComputedStyle(image).scale), '1.5')
      const { x, y, width, height } = await cover.boundingBox()
      assert.ok(x >= 0 && y >= 0 && x + width <= viewport.width && y + height <= viewport.height)
      regions['ro3-cover'] = [x, y, width, height]
    }
    const reference = await page.screenshot({ path: join(output, `react-${size}.png`), animations: 'disabled' })
    const resources = assets.snapshot(cases.steps[0], cases.atlas, locale)
    assets.finish()
    assert.deepEqual(errors, [])
    const native = readFileSync(join(directory, file))
    if (mac) {
      const gutter = await page.evaluate(async ({ png, scale }) => {
        const image = new Image()
        image.src = `data:image/png;base64,${png}`
        await image.decode()
        const context = document.createElement('canvas').getContext('2d')
        context.drawImage(image, 10 * scale, 120 * scale, 1, 1, 0, 0, 1, 1)
        return Array.from(context.getImageData(0, 0, 1, 1).data)
      }, { png: native.toString('base64'), scale })
      assert.ok(gutter[3] === 255 && gutter.slice(0, 3).every(channel => dark ? channel < 80 : channel > 200),
        `Expected ${colorScheme} Mac catalog background, got ${gutter}`)
    }
    const comparisons = {}
    for (const [name, crop] of Object.entries(regions)) {
      const pixels = await compareImage(page, reference, native, viewport, scale, join(output, `${size}-${name}-diff.png`), crop)
      comparisons[name] = { crop, ...pixels }
      console.log(size, name, pixels)
      if (pixels.exact) failures.push(`${size} ${name}: ${pixels.withinLimit ? 'unreviewed differences' : 'pixel limit exceeded'}`)
    }
    report[size] = { react, os: process.platform, chromium: browser.version(), scale, clock: cases.clock,
      reference: digest(reference), native: digest(native), resources, layout, comparisons }
    await context.close()
  }
  writeFileSync(join(output, 'report.json'), JSON.stringify(report, null, 2))
  assert.equal(process.platform, mac ? 'darwin' : 'win32', 'only desktop captures on the same OS qualify')
  for (const size of sizes) if (!report[size]) failures.push(`missing required size ${size}`)
  assert.deepEqual(failures, [], 'desktop catalog differs from React')
} finally {
  await browser.close()
  await server?.close()
}
