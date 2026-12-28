import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { compareImage, digest } from './compare.mjs'
import { coverage } from './inventory.mjs'

const root = resolve(import.meta.dirname, '../../nsh')
const output = resolve(root, '../../output/playwright/nsh-parity')
const cases = JSON.parse(readFileSync(new URL('cases.json', import.meta.url)))
const catalog = process.argv.includes('--catalog')
const empty = process.argv.includes('--empty')
assert.ok(!(empty && catalog))
const suite = empty ? cases.empty : catalog ? cases.catalog : cases
const profiles = catalog || empty ? [...cases.profiles, ...cases.catalog.profiles] : cases.profiles
const suiteName = empty ? 'empty-' : catalog ? 'catalog-' : ''
const references = join(output, coverage.react, `${suiteName}v${suite.version}`, 'react')
const compare = process.argv.includes('--compare')
const report = {}
async function exerciseEmpty(page, input, method, clearName, emptyTitle, emptyHint, id) {
  const status = page.getByTestId('catalog-empty')
  for (const { state } of suite.steps) {
    if (state === 'empty') {
      await input.fill(suite.query)
      await status.waitFor({ timeout: 3000 })
      assert.equal(await status.getAttribute('role'), 'status')
      assert.equal(await page.getByTestId('catalog-grid').count(), 0)
    } else {
      const clear = page.getByRole('button', { name: clearName, exact: true })
      if (method === 'touch') await clear.tap()
      else await clear.click()
      await status.waitFor({ state: 'detached', timeout: 3000 })
      await page.waitForFunction(() => document.querySelectorAll('[data-testid="catalog-grid"] img').length === 20)
      assert.equal(await input.inputValue(), '')
    }
    await page.mouse.move(0, 0)
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].map(image => image.decode()))
    })
    assert.ok(await input.evaluate(node => node === document.activeElement))
    if (!compare) continue
    const key = `${id}-${state}`
    const { geometry, text, key: { viewport, scale } } = expected[key]
    const reference = readFileSync(join(references, `${key}.png`))
    assert.equal(digest(reference), expected[key].image)
    const screen = await page.screenshot({ path: join(output, `web-${key}.png`), animations: 'disabled' })
    report[key] = await compareImage(page, reference, screen, viewport, scale, join(output, `web-${key}-diff.png`))
    if (state !== 'empty') continue
    const region = geometry.findIndex(([tag]) => tag === 'DIV')
    assert.ok(region >= 0 && geometry[region + 1][0] === 'svg')
    const bounds = [geometry[region][2], geometry[region + 1][2]]
    const actual = await status.evaluate(node => {
      const bounds = [node, node.querySelector('svg')].map(element => {
        const { x, y, width, height } = element.getBoundingClientRect()
        return [x, y, width, height]
      })
      const lines = [...node.querySelectorAll('.nsh-run')].map(element => {
        const range = new Range()
        range.selectNodeContents(element)
        const style = getComputedStyle(element)
        return [element.textContent.trimEnd(), range.getBoundingClientRect().top, style.fontSize, style.fontWeight, style.lineHeight]
      })
      return { bounds, lines }
    })
    const lines = [emptyTitle, emptyHint].flatMap(label => {
      const row = text.find(record => record[4].map(line => line.content).join('') === label)
      assert.ok(row, `missing reference text: ${label}`)
      return row[4].map(line => [line.content.trimEnd(), line.top, row[1], row[2], row[3]])
    })
    const [left, top, width, height] = bounds[0]
    const crop = [left, top, width, Math.min(height, viewport.height - top)]
    const pixels = await compareImage(page, reference, screen, viewport, scale, join(output, `web-${key}-status-diff.png`), crop)
    const target = { bounds, lines }
    report[`${key}-status`] = { ...pixels, actual, target, aligned: JSON.stringify(actual) === JSON.stringify(target) }
  }
}
async function exerciseResize(page, input) {
  const selected = page.getByTestId('catalog-categories').getByRole('button').nth(3)
  await selected.click()
  await input.fill(cases.query)
  for (const [width, height, cardWidth] of [
    [1280, 740, 287.0625], [1440, 1000, 255], [390, 844, 171.625], [767, 900, 360.125], [768, 900, 224.828125],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(expected => document.querySelector('[data-testid="catalog-palworld"]')?.getBoundingClientRect().width === expected,
      cardWidth, { timeout: 3000 })
    assert.equal(await input.inputValue(), cases.query)
    assert.equal(await selected.getAttribute('aria-pressed'), 'true')
    assert.equal(await input.evaluate(node => node === document.activeElement), true)
    assert.equal(await page.getByTestId('voyage-ship').count(), Number(width >= 768))
  }
}

async function exerciseVoyage(page, viewport) {
  const ship = page.getByTestId('voyage-ship')
  if (viewport.width < 768) {
    assert.equal(await ship.count(), 0)
    return
  }
  if (viewport.width !== 844) return
  const position = () => ship.evaluate(node => {
    const rect = node.getBoundingClientRect()
    return rect.left + rect.width / 2
  })
  assert.equal(await position(), 14)
  await page.mouse.move(viewport.width / 2, viewport.height / 2)
  await page.mouse.wheel(0, viewport.height)
  await page.waitForFunction(() => document.querySelector('[data-testid="voyage-ship"]').getBoundingClientRect().left > 14, null, { timeout: 3000 })
  assert.ok(await position() < viewport.width - 14)
  await page.mouse.wheel(0, viewport.height * 4)
  await page.waitForFunction(() => {
    const rect = document.querySelector('[data-testid="voyage-ship"]').getBoundingClientRect()
    return rect.left + rect.width / 2 === innerWidth - 14
  }, null, { timeout: 3000 })
  assert.equal(await position(), viewport.width - 14)
  await page.getByTestId('footer-home').tap()
  await page.waitForFunction(() => document.querySelector('[data-testid="voyage-ship"]').getBoundingClientRect().left === 1.25,
    null, { timeout: 3000 })
}

async function compareFooter(page, key, reference, screen, prefix) {
  const { viewport, scale } = expected[key].key
  const geometry = expected[key].geometry.filter(([tag]) => tag === 'BUTTON' || tag === 'A')
  const rectangles = geometry.slice(-6).map(([, , rect]) => rect)
  const [brand] = rectangles
  assert.equal(brand[2], 83.125, 'missing reference wordmark')
  const actual = await page.getByTestId('site-footer').locator('[data-testid=footer-home], [data-testid=footer-navigation] > *, [data-testid=footer-metadata] > :last-child').evaluateAll(nodes =>
    nodes.map(node => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return [x, y, width, height]
    }))
  const top = Math.min(...rectangles.map(rect => rect[1])) - 17
  const pixels = await compareImage(page, reference, screen, viewport, scale, join(output, `${prefix}-footer-diff.png`),
    [0, top, viewport.width, viewport.height - top])
  report[`${key}-footer`] = { ...pixels, actual, expected: rectangles, aligned: JSON.stringify(actual) === JSON.stringify(rectangles) }
}

async function compareChrome(page, key, reference, screen, prefix) {
  const { viewport, scale } = expected[key].key
  const geometry = expected[key].geometry
  const desktop = viewport.width >= 768
  if (desktop) {
    const rect = geometry.find(([tag, , bounds]) => tag === 'svg' && bounds[2] === 25.5 && bounds[3] === 27.625)?.[2]
    assert.ok(rect, 'missing reference voyage ship')
    const { x, y, width, height } = await page.getByTestId('voyage-ship').boundingBox()
    const actual = [x, y, width, height]
    const pixels = await compareImage(page, reference, screen, viewport, scale, join(output, `${prefix}-ship-diff.png`), rect)
    report[`${key}-ship`] = { ...pixels, actual, expected: rect, aligned: rect.every((value, axis) => value === actual[axis]) }
  }
  const expectedControls = geometry.slice(0, desktop ? 9 : 7).map(([tag, label, rect], index) => {
    const name = tag === 'A' && !label ? expected[key].text[index][4].map(line => line.content).join(' ') : label
    return [tag === 'A' ? 'link' : tag.toLowerCase(), name, rect]
  })
  const header = page.getByTestId(desktop ? 'catalog-topbar' : 'arkive-mobile-header')
  const controls = await header.locator('[role=link],[role=button],svg').evaluateAll(nodes => nodes.map(node => {
    const { x, y, width, height } = node.getBoundingClientRect()
    return [node.getAttribute('role') ?? node.localName, node.getAttribute('aria-label'), [x, y, width, height]]
  }))
  const pixels = await compareImage(page, reference, screen, viewport, scale, join(output, `${prefix}-header-diff.png`),
    [0, 0, viewport.width, desktop ? 98 : 60])
  report[`${key}-header`] = { ...pixels, controls, expectedControls, aligned: JSON.stringify(controls) === JSON.stringify(expectedControls) }
}

async function exerciseMobileHeader(page, input) {
  const triggers = page.getByTestId('arkive-mobile-header').getByRole('button')
  const sheet = page.getByTestId('mobile-sheet')
  const choices = sheet.getByRole('button')
  const open = async index => {
    await triggers.nth(index).tap()
    await sheet.locator(':focus').waitFor({ timeout: 3000 })
    assert.equal(await triggers.nth(index).getAttribute('aria-expanded'), 'true')
  }
  const restored = async index => {
    await sheet.waitFor({ state: 'detached', timeout: 3000 })
    await page.waitForFunction(index => document.querySelectorAll('[data-testid="arkive-mobile-header"] [role=button]')[index] === document.activeElement,
      index, { timeout: 3000 })
    assert.equal(await page.locator('input').inputValue(), cases.query)
  }
  await input.fill(cases.query)
  await open(1)
  await page.keyboard.press('Shift+Tab')
  assert.ok(await choices.last().evaluate(node => document.activeElement === node))
  await page.keyboard.press('Tab')
  assert.ok(await choices.first().evaluate(node => document.activeElement === node))
  await choices.nth(1).tap()
  await restored(1)
  assert.equal(await page.getByTestId('arkive-mobile-header').evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(252, 252, 252)')
  await open(0)
  await choices.nth(1).tap()
  await restored(0)
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
  await open(2)
  await page.keyboard.press('Escape')
  await restored(2)
  await open(2)
  await choices.last().tap()
  await page.locator('[data-testid="account-close"]:focus').waitFor({ timeout: 3000 })
  await page.getByTestId('account-close').tap({ timeout: 3000 })
  await page.getByTestId('account-dialog').waitFor({ state: 'detached', timeout: 3000 })
  assert.equal(await page.locator('input').inputValue(), cases.query)
}

async function compareSearch(page, key, reference, screen, prefix) {
  const { viewport, scale } = expected[key].key
  const geometry = expected[key].geometry
  const fieldIndex = geometry.findIndex(([tag]) => tag === 'INPUT')
  assert.ok(fieldIndex > 0, 'missing reference search input')
  const parts = geometry.slice(fieldIndex - 1, fieldIndex + (/-idle$|-focus$/.test(key) ? 3 : 5))
  const expectedControls = parts.map(([, label, rect]) => [label, rect])
  const controls = await page.getByTestId('catalog-search-control').locator('img,svg,input,[role=button]').evaluateAll(nodes =>
    nodes.map(node => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return [node.getAttribute('aria-label'), [x, y, width, height]]
    }))
  assert.equal(controls.length, expectedControls.length)
  const [left, top, , iconHeight] = parts[0][2]
  const [right, , submitWidth] = parts.at(-2)[2]
  const crop = [left - 23, top + iconHeight / 2 - 32, right + submitWidth - left + 34, 64]
  const pixels = await compareImage(page, reference, screen, viewport, scale, join(output, `${prefix}-search-diff.png`), crop)
  report[`${key}-search`] = { ...pixels, controls, expectedControls, aligned: JSON.stringify(controls) === JSON.stringify(expectedControls) }
}

async function checkGrid(page, records, profile, prefix) {
  const { locale, theme, viewport, scale } = profile
  const grid = page.getByTestId('catalog-grid')
  const cards = grid.locator(':scope > [data-testid]')
  await grid.locator('img').nth(records.length * 2 - 1).waitFor({ state: 'attached', timeout: 5000 })
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map(image => image.decode()))
  })
  const visible = await cards.evaluateAll(nodes => nodes.map(node => {
    const { x, y, width, height } = node.getBoundingClientRect()
    return { id: node.dataset.testid, name: node.querySelector('[aria-pressed]')?.getAttribute('aria-label'),
      text: node.textContent, rect: [x, y, width, height], images: node.querySelectorAll('img').length }
  }))
  assert.equal(visible.length, records.length)
  for (const [index, [id, , name, , , summary, bookmark, note = '']] of records.entries()) {
    const card = visible[index]
    assert.equal(card.id, `catalog-${id}`)
    assert.equal(card.name, bookmark)
    assert.equal(card.images, 2)
    assert.equal(card.text.replaceAll(/\s/g, ''), (name + note + summary).replaceAll(/\s/g, ''))
  }
  if (!compare) return
  const key = `${locale}-${theme}-${viewport.width}-idle`
  const reference = readFileSync(join(references, `${key}.png`))
  assert.equal(digest(reference), expected[key].image)
  const screen = await page.screenshot({ path: join(output, `${prefix}-idle.png`), animations: 'disabled' })
  report[key] = await compareImage(page, reference, screen, viewport, scale, join(output, `${prefix}-idle-diff.png`))
  await compareSearch(page, key, reference, screen, `${prefix}-idle`)
  await compareChrome(page, key, reference, screen, `${prefix}-idle`)
  const articles = expected[key].geometry.filter(([tag]) => tag === 'ARTICLE')
  assert.equal(articles.length, visible.filter(card => card.rect[1] < viewport.height).length)
  for (const [index, [, , rect]] of articles.entries()) {
    const { id, rect: actual } = visible[index]
    const pixels = await compareImage(page, reference, screen, viewport, scale, join(output, `${prefix}-${id}-diff.png`), rect)
    report[`${key}-${id}`] = { ...pixels, actual, expected: rect, aligned: rect.every((value, axis) => value === actual[axis]) }
  }
}

async function exerciseCategories(page, input, method) {
  const options = page.getByTestId('catalog-categories').getByRole('button')
  const game = page.getByTestId('catalog-palworld')
  const query = await input.inputValue()
  const counts = () => options.evaluateAll(nodes => nodes.map(node => Number(node.textContent.match(/\d+$/)?.[0])))
  assert.deepEqual(await counts(), [1, 0, 0, 1, 0])
  for (const index of [1, 3, 0]) {
    const option = options.nth(index)
    if (method === 'touch') await option.tap({ timeout: 3000 })
    else await option.click({ timeout: 3000 })
    await game.waitFor({ state: index === 1 ? 'hidden' : 'visible', timeout: 3000 })
    assert.equal(await option.getAttribute('aria-pressed'), 'true')
    assert.equal(await input.inputValue(), query)
    assert.deepEqual(await counts(), [1, 0, 0, 1, 0])
  }
  await input.fill('')
  await page.waitForFunction(() => document.querySelector('[data-testid="catalog-categories"]').textContent.includes('10'), null, { timeout: 3000 })
  assert.deepEqual(await counts(), [10, 3, 4, 3, 1])
}

async function exerciseBookmark(page, input, method, labels, capture) {
  const [saveLabel, closeLabel, , , , , , showLabel, hideLabel] = labels
  const bookmark = page.getByRole('button', { name: saveLabel, exact: true })
  const modal = page.getByTestId('account-dialog')
  const close = modal.getByRole('button', { name: closeLabel, exact: true })
  const activate = locator => method === 'touch' ? locator.tap() : locator.click()
  const query = await input.inputValue()
  assert.equal(await bookmark.getAttribute('aria-pressed'), 'false')
  await activate(bookmark)
  await page.waitForFunction(() => document.activeElement.dataset.testid === 'account-close', null, { timeout: 3000 })
  await page.mouse.move(0, 0)
  await page.evaluate(() => document.fonts.ready)
  await capture('bookmark', modal)
  if (method === 'touch') await activate(close)
  else await page.keyboard.press('Escape')
  await modal.waitFor({ state: 'detached', timeout: 3000 })
  assert.equal(await input.inputValue(), query)
  assert.equal(await bookmark.getAttribute('aria-pressed'), 'false')
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BODY')
  await page.mouse.move(0, 0)
  await capture('dismissed')
  await activate(bookmark)
  const password = modal.locator('input').last()
  assert.equal(await password.getAttribute('type'), 'password')
  await password.fill('test-only')
  await activate(modal.getByRole('button', { name: showLabel }))
  await modal.locator('input[type=text]').nth(1).waitFor({ timeout: 3000 })
  assert.equal(await password.inputValue(), 'test-only')
  await activate(modal.getByRole('button', { name: hideLabel }))
  await modal.locator('input[type=password]').waitFor({ timeout: 3000 })
  await activate(close)
  await modal.waitFor({ state: 'detached', timeout: 3000 })
  await activate(bookmark)
  assert.equal(await modal.locator('input[type=password]').inputValue(), '')
  await activate(close)
}

async function compareCardText(page, key, reference, current, prefix, title, description, summary) {
  const { geometry, key: { viewport, scale } } = expected[key]
  const article = geometry.findIndex(([tag]) => tag === 'ARTICLE')
  assert.ok(article >= 0, 'missing reference article')
  const card = geometry[article][2]
  const artwork = geometry.slice(article + 1).filter(([tag]) => tag === 'IMG')
  const clipped = card[1] + card[3] > viewport.height
  const bookmark = geometry.slice(article).find(([tag]) => tag === 'BUTTON')?.[2]
  assert.ok(bookmark || clipped, 'missing reference bookmark')
  for (const [part, locator] of [['title', title], ['summary', description]]) {
    if (clipped && part === 'summary') {
      const bounds = await locator.boundingBox()
      assert.ok(bounds.y >= viewport.height, 'summary unexpectedly visible before scrolling')
      assert.ok(!expected[key].text.some(row => row[4].some(line => line.content === summary)))
      assert.ok(expected[key.replace(/-filtered$/, '-dismissed')]?.text.some(row => row[4].some(line => line.content === summary)),
        'missing scrolled reference summary')
      continue
    }
    const label = await locator.evaluate(element => {
      const range = document.createRange()
      range.selectNodeContents(element)
      const style = getComputedStyle(element)
      return { text: element.textContent, size: style.fontSize, weight: style.fontWeight, height: style.lineHeight,
        lines: [...new Set([...range.getClientRects()].map(rect => rect.top))] }
    })
    const content = part === 'title' ? await title.innerText() : summary
    const referenceText = expected[key].text.find(row => row[4].some(line => line.content === content))
    assert.ok(referenceText, `missing reference ${part}`)
    const [, size, weight, height, lines] = referenceText
    const [, iconTop, , iconHeight] = artwork[1][2]
    const start = part === 'title' ? artwork[1][2][0] + artwork[1][2][2] : artwork[1][2][0]
    const top = part === 'title' ? iconTop : lines[0].top
    const crop = [start, top, (bookmark?.[0] ?? card[0] + card[2]) - start, part === 'title' ? Math.min(iconHeight, viewport.height - top) : parseFloat(height)]
    const pixels = await compareImage(page, reference, current, viewport, scale, join(output, `${prefix}-${part}-diff.png`), crop)
    const aligned = label.text === content && label.size === size && label.weight === weight && label.height === height &&
      label.lines.length === lines.length && lines.every((line, index) => line.top === label.lines[index])
    report[`${key}-${part}`] = { ...pixels, label, aligned }
  }
}

async function compareDialogControls(modal, key) {
  const { geometry, text } = expected[key]
  const start = geometry.findIndex(row => row[5] === '3010')
  assert.ok(start >= 0, 'missing reference dialog')
  const heading = text.findIndex(row => row[0].includes('Arkive Rounded'))
  assert.ok(heading >= 0, 'missing reference heading')
  const expectedText = text.slice(heading).flatMap(([, size, weight, height, lines]) =>
    lines.map(line => [line.content.trimEnd(), line.top, size, weight, height]))
  let field = 2
  let action = 4
  const expectedControls = geometry.slice(start + 1).map(([tag, label, bounds]) => {
    if (tag === 'INPUT') label = text[heading + field++][4][0].content
    if (tag === 'BUTTON' && !label) label = text[heading + action++][4][0].content
    return [tag.toLowerCase(), label, bounds]
  })
  const { controls, lines } = await modal.evaluate(root => {
    const visible = node => {
      const rect = node.getBoundingClientRect()
      return rect.bottom > 0 && rect.top < innerHeight && rect.width && rect.height
    }
    const controls = [...root.querySelectorAll('[role=button],input,svg')].filter(visible).map(node => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return [node.getAttribute('role') ?? node.localName, node.getAttribute('aria-label') ?? (node.textContent || null), [x, y, width, height]]
    })
    const lines = [...root.querySelectorAll('.nsh-run')].filter(visible).map(node => {
      const range = new Range()
      range.selectNodeContents(node)
      const { fontSize, fontWeight, lineHeight } = getComputedStyle(node)
      return [node.textContent.trimEnd(), range.getBoundingClientRect().top, fontSize, fontWeight, lineHeight]
    })
    return { controls, lines }
  })
  return { controls, expectedControls, lines, expectedText,
    aligned: JSON.stringify(controls) === JSON.stringify(expectedControls) && JSON.stringify(lines) === JSON.stringify(expectedText) }
}

async function exerciseSearch(page, input, method, clearName, submitName, captureFocus) {
  const focused = () => input.evaluate(element => element === document.activeElement)
  const submit = page.getByRole('button', { name: submitName, exact: true })
  const clear = page.getByRole('button', { name: clearName, exact: true })
  assert.equal(await submit.count(), 1)
  assert.equal(await clear.count(), 0)
  if (method === 'touch') {
    await input.tap()
  } else {
    await page.keyboard.press('Control+/')
    assert.equal(await focused(), false)
    await page.keyboard.press('/')
    assert.equal(await focused(), true)
    await page.keyboard.press('/')
    assert.equal(await input.inputValue(), '/')
    await page.keyboard.press('Escape')
    assert.equal(await input.inputValue(), '')
    assert.equal(await focused(), true)
    await page.keyboard.press('Escape')
    assert.equal(await focused(), false)
    await page.keyboard.press('/')
  }
  assert.equal(await focused(), true)
  await captureFocus()
  await input.fill(cases.query)
  if (method === 'touch') {
    await clear.tap()
  } else {
    await page.keyboard.press('Enter')
    assert.equal(await input.inputValue(), cases.query)
    assert.equal(await focused(), true)
    await clear.click()
  }
  assert.equal(await input.inputValue(), '')
  assert.equal(await focused(), true)
  assert.equal(await clear.count(), 0)
  await page.mouse.move(0, 0)
}

let expected
if (compare) {
  const manifest = readFileSync(join(references, 'expectations.json'))
  assert.equal(digest(manifest), suite.expectations, 'stale React expectations')
  expected = JSON.parse(manifest)
}
mkdirSync(output, { recursive: true })
const server = await preview({
  root, configFile: false, build: { outDir: '.nsh/out/Arkive' },
  preview: { host: '127.0.0.1', port: 0, strictPort: true },
})
let browser
try {
  browser = await chromium.launch()
  for (const { locale, viewport, theme, scale, input: method } of profiles) {
    const prefix = catalog ? `web-${locale}-${viewport.width}` : `web-${locale}`
    const page = await browser.newPage({ viewport, locale, colorScheme: theme, deviceScaleFactor: scale, reducedMotion: 'reduce', timezoneId: cases.timezone, hasTouch: method === 'touch' })
    await page.clock.setFixedTime(new Date(cases.clock))
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const [placeholder, fieldName, clearName, submitName, emptyTitle, emptyHint, ...account] = readFileSync(join(root, 'locales', `${locale}.txt`), 'utf8').split(/\r?\n/)
    const records = readFileSync(join(root, 'locales', `${locale}.tsv`), 'utf8').trim().split(/\r?\n/).slice(1).map(row => row.split('\t'))
    const [, , name, , , summary, saveLabel] = records.find(([id]) => id === 'palworld')
    account.unshift(saveLabel)
    await page.goto(server.resolvedUrls.local[0])
    const input = page.getByPlaceholder(placeholder)
    await input.waitFor()
    assert.equal(await page.locator('html').getAttribute('lang'), locale)
    const game = page.getByTestId('catalog-palworld')
    const title = game.getByText(name, { exact: true })
    const description = game.getByText(summary, { exact: true })
    await title.waitFor()
    await description.waitFor()
    if (catalog) await checkGrid(page, records, { locale, theme, viewport, scale }, prefix)
    assert.equal(await input.getAttribute('aria-label'), fieldName)
    if (empty) {
      await exerciseEmpty(page, input, method, clearName, emptyTitle, emptyHint, `${locale}-${theme}-${viewport.width}`)
      assert.deepEqual(errors, [])
      await page.close()
      continue
    }
    await exerciseSearch(page, input, method, clearName, submitName, async () => {
      if (!catalog || !compare) return
      const key = `${locale}-${theme}-${viewport.width}-focus`
      const reference = readFileSync(join(references, `${key}.png`))
      assert.equal(digest(reference), expected[key].image)
      const screen = await page.screenshot({ path: join(output, `${prefix}-focus.png`), animations: 'disabled' })
      report[key] = await compareImage(page, reference, screen, viewport, scale, join(output, `${prefix}-focus-diff.png`))
      await compareSearch(page, key, reference, screen, `${prefix}-focus`)
      await compareChrome(page, key, reference, screen, `${prefix}-focus`)
    })
    await input.fill('AION2')
    await title.waitFor({ state: 'hidden' })
    await input.fill(cases.query)
    await title.waitFor()
    await page.evaluate(() => document.fonts.ready)
    const cdp = await page.context().newCDPSession(page)
    if (locale === 'zh-CN') {
      await input.fill('')
      await cdp.send('Input.imeSetComposition', { text: 'hsh', selectionStart: 3, selectionEnd: 3 })
      await title.waitFor({ state: 'hidden' })
      const committed = name.slice(0, 2)
      await cdp.send('Input.insertText', { text: committed })
      await title.waitFor()
      assert.equal(await input.inputValue(), committed)
      assert.equal(await input.evaluate(element => element === document.activeElement), true)
      await input.fill(cases.query)
    }
    await cdp.send('DOM.enable')
    await cdp.send('CSS.enable')
    const { root: documentNode } = await cdp.send('DOM.getDocument')
    await title.evaluate(element => element.setAttribute('data-qa-title', ''))
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: documentNode.nodeId, selector: '[data-qa-title]' })
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
    console.log(locale, 'rendered fonts', fonts)
    assert.ok(fonts.length && fonts.every(face => face.isCustomFont && face.postScriptName === 'NotoSansSC-Thin_SemiBold'), 'title font fallback or incorrect weight')
    assert.equal(fonts.reduce((total, face) => total + face.glyphCount, 0), [...name].length)
    await cdp.detach()
    await page.waitForFunction(() => [...document.images].some(image => image.naturalWidth === 1320))
    const images = await page.evaluate(async () => {
      await Promise.all([...document.images].map(image => image.decode()))
      return [...document.querySelectorAll('[data-testid="catalog-grid"] img')].map(image => {
        const { x, y, width, height } = image.getBoundingClientRect()
        return { source: image.naturalWidth, x, y, width, height }
      })
    })
    assert.deepEqual(images.map(image => image.source), [1320, 128])
    console.log(locale, 'rendered artwork', images)
    const current = await page.screenshot({ path: join(output, `${prefix}.png`), animations: 'disabled' })
    if (compare) {
      const name = `${locale}-${theme}-${viewport.width}-filtered`
      const reference = readFileSync(join(references, name + '.png'))
      assert.equal(digest(reference), expected[name].image)
      report[name] = await compareImage(page, reference, current, viewport, scale, join(output, `${prefix}-diff.png`))
      const geometry = expected[name].geometry
      const fieldIndex = geometry.findIndex(([tag]) => tag === 'INPUT')
      await compareSearch(page, name, reference, current, prefix)
      await compareChrome(page, name, reference, current, prefix)
      if (catalog && viewport.height > 390) await compareFooter(page, name, reference, current, prefix)
      const article = geometry.findIndex(([element]) => element === 'ARTICLE')
      assert.ok(article >= 0, 'missing reference card')
      if (catalog) {
        const buttons = geometry.slice(fieldIndex + 5, article).filter(([tag]) => tag === 'BUTTON').map(row => row[2])
        assert.ok(buttons.length, 'missing reference category buttons')
        const strip = page.getByTestId('catalog-categories')
        const positions = await strip.getByRole('button').evaluateAll(nodes => nodes.map(node => {
          const { x, y, width, height } = node.getBoundingClientRect()
          return [x, y, width, height]
        }))
        const [first, top, , height] = buttons[0]
        const [last, , width] = buttons.at(-1)
        const [lensLeft] = geometry[fieldIndex - 1][2]
        const edge = viewport.width < 768 ? viewport.width - 17 : lensLeft - 18 - 17
        const crop = [first - 5, top - 6, Math.min(last + width + 5, edge) - first + 5, height + 12]
        const pixels = await compareImage(page, reference, current, viewport, scale, join(output, `${prefix}-categories-diff.png`), crop)
        const aligned = buttons.every((rect, index) => rect.every((value, axis) => positions[index]?.[axis] === value))
        report[`${name}-categories`] = { ...pixels, aligned, positions, expected: buttons }
      }
      const card = geometry[article][2]
      const save = geometry.slice(article).find(([tag, label]) => tag === 'BUTTON' && label === account[0])
      if (save) {
        const { x, y, width, height } = await game.getByTestId('catalog-bookmark').boundingBox()
        const actual = [x, y, width, height]
        const pixels = await compareImage(page, reference, current, viewport, scale, join(output, `${prefix}-save-diff.png`), save[2])
        report[`${name}-save`] = { ...pixels, actual, expected: save[2], aligned: actual.every((value, axis) => value === save[2][axis]) }
      }
      report[`${name}-card`] = await compareImage(page, reference, current, viewport, scale, join(output, `${prefix}-card-diff.png`), card)
      const artwork = geometry.slice(article + 1).filter(([element]) => element === 'IMG').slice(0, 2)
      assert.equal(artwork.length, 2, 'missing reference artwork')
      for (const [index, part] of ['cover', 'icon'].entries()) {
        const rect = artwork[index][2]
        const { x, y, width, height } = images[index]
        const actual = [x, y, width, height]
        const pixels = await compareImage(page, reference, current, viewport, scale, join(output, `${prefix}-${part}-diff.png`), rect)
        report[`${name}-${part}`] = { ...pixels, expected: rect, actual, aligned: actual.every((value, axis) => value === rect[axis]) }
      }
      await compareCardText(page, name, reference, current, prefix, title, description, summary)
    }
    if (catalog) await exerciseBookmark(page, input, method, account, async (state, modal) => {
      if (!compare) return
      const key = `${locale}-${theme}-${viewport.width}-${state}`
      const reference = readFileSync(join(references, `${key}.png`))
      assert.equal(digest(reference), expected[key].image)
      const screen = await page.screenshot({ path: join(output, `${prefix}-${state}.png`), animations: 'disabled' })
      report[key] = await compareImage(page, reference, screen, viewport, scale, join(output, `${prefix}-${state}-diff.png`))
      if (state === 'dismissed') {
        await compareChrome(page, key, reference, screen, `${prefix}-${state}`)
        const geometry = expected[key].geometry
        if (geometry.some(([tag]) => tag === 'INPUT')) {
          await compareSearch(page, key, reference, screen, `${prefix}-${state}`)
        } else {
          const article = geometry.findIndex(([tag]) => tag === 'ARTICLE')
          assert.ok(article >= 0, 'missing scrolled card')
          const rect = geometry[article][2]
          const { x, y, width, height } = await game.boundingBox()
          const actual = [x, y, width, height]
          const [, icon] = geometry.slice(article + 1).filter(([tag]) => tag === 'IMG')
          const top = icon[2][1]
          const crop = [rect[0], top, rect[2], rect[1] + rect[3] - top]
          const pixels = await compareImage(page, reference, screen, viewport, scale, join(output, `${prefix}-scrolled-details-diff.png`), crop)
          report[`${key}-scrolled-details`] = { ...pixels, actual, expected: rect, aligned: rect.every((value, axis) => value === actual[axis]) }
          await compareCardText(page, key, reference, screen, `${prefix}-${state}`, title, description, summary)
          await compareFooter(page, key, reference, screen, prefix)
        }
      }
      if (modal) {
        const rect = expected[key].geometry.find(row => row[5] === '3010')[2]
        const { x, y, width, height } = await modal.boundingBox()
        const actual = [x, y, width, height]
        const pixels = await compareImage(page, reference, screen, viewport, scale, join(output, `${prefix}-dialog-diff.png`), rect)
        const form = await compareDialogControls(modal, key)
        report[`${key}-dialog`] = { ...pixels, actual, expected: rect, form, aligned: form.aligned && actual.every((value, axis) => value === rect[axis]) }
      }
    })
    if (catalog) {
      await exerciseCategories(page, input, method)
      await page.mouse.move(1, 1)
      await page.mouse.wheel(0, -viewport.height * 4)
      await exerciseVoyage(page, viewport)
      if (viewport.width === 1280) await exerciseResize(page, input)
      if (viewport.width === 390) await exerciseMobileHeader(page, input)
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  if (compare) {
    writeFileSync(join(output, `web-${suiteName}report.json`), JSON.stringify(report, null, 2))
    console.log(report)
    assert.ok(Object.values(report).every(result => !result.exact && result.aligned !== false), 'filtered catalog differs from React')
  }
} finally {
  await browser?.close()
  await server.close()
}
