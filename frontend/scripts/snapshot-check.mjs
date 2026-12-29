import { checkBuildControls } from '../apps/ro3/build-controls.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { JSDOM } from 'jsdom'
import { outputFile, SHELL_FILE, sitemapPaths } from './prerender-lib.mjs'
import { checkConfig, probes, records, required, requireSnapshots } from './snapshot-routes.mjs'

// Reviewed public copy is independent of both dist and the deployed response.
// Snapshot rendering always uses zh-CN; runtime language selection is separate.
const metadata = JSON.parse(readFileSync(new URL('./snapshot-zh-CN.json', import.meta.url), 'utf8'))

function checkPublicControls(root, route) {
  const fault = root.querySelector('[data-testid="account-menu"], [data-testid^="collection-auth-"], [data-testid^="collection-sync-"], [data-auth-unknown="true"]')
  assert(!fault, 'Unexpected account state in public snapshot')
  if (route !== '/codes') return
  const cards = root.querySelectorAll('[data-testid="codes-grid"] article[data-code]')
  assert(cards.length && root.querySelector('[data-testid="code-submit-card"]:disabled'), 'Expected disabled public submission')
  for (const card of cards) {
    const stamp = card.querySelector('[data-testid^="code-owned-"]')
    assert(stamp?.disabled && stamp.getAttribute('aria-pressed') === 'false' && !card.hasAttribute('data-owned'),
      'Expected neutral collection stamp')
  }
}

function checkHistory(root, app) {
  const file = new URL(`../apps/${app}/src/changelog.json`, import.meta.url)
  const { version, date, commit, changes } = JSON.parse(readFileSync(file, 'utf8')).entries[0]
  const latest = root.querySelector('[data-testid="changelog-entry"]')
  assert.equal(latest?.dataset.version, version, 'Wrong release version')
  assert.equal(latest.querySelector('time')?.dateTime, date, 'Wrong release date')
  assert(latest.querySelector(`a[href$="/commit/${commit}"]`), 'Wrong release commit')
  for (const change of changes) {
    assert(latest.querySelector('ul')?.textContent.includes(change.text['zh-CN']), 'Missing release notes')
  }
}

export function inspect(html, selector, canonical) {
  const { window } = new JSDOM(html)
  try {
    const doc = window.document
    const root = doc.getElementById('root')
    const entry = doc.querySelector('script[type="module"][src]')?.getAttribute('src')
    assert.match(entry ?? '', /^\/assets\/[\w.-]+\.js$/)
    assert(root, 'Missing #root')
    if (!canonical) {
      assert.equal(root.innerHTML.trim(), '', 'Expected empty SPA shell')
      return { entry }
    }
    const links = doc.querySelectorAll('link[rel="canonical"]')
    assert.equal(links.length, 1, 'Expected one canonical')
    assert.equal(links[0].getAttribute('href'), canonical, 'Wrong canonical')
    const expected = metadata[canonical]
    assert(expected, `No reviewed metadata for ${canonical}`)
    const route = new URL(canonical).pathname
    const descriptions = doc.querySelectorAll('meta[name="description"]')
    assert.equal(descriptions.length, 1, 'Expected one description')
    const description = descriptions[0].content.trim()
    assert.equal(description, expected.description, 'Wrong description')
    assert.equal(doc.querySelectorAll('title:not(svg title)').length, 1, 'Expected one title')
    assert.equal(doc.title.trim(), expected.title, 'Title does not match route')
    const headings = [...root.querySelectorAll('h1')].map(node => node.textContent.trim())
    assert.deepEqual(headings, expected.heading ? [expected.heading] : [], 'Wrong route heading')
    checkPublicControls(root, route)
    if (expected.app === 'ro3' && route === '/builds') checkBuildControls(root)
    root.querySelectorAll('header, nav, footer, [role="banner"], [role="navigation"], [role="contentinfo"], script, style').forEach(node => node.remove())
    const record = records[expected.app]?.[route]
    assert(record && (!selector || selector === record), 'Wrong record policy')
    assert(root.querySelector(record)?.textContent.trim(), 'Missing data-backed content')
    if (route === '/changelog') checkHistory(root, expected.app)
    if (route === '/breeding') {
      for (const mode of ['recipes', 'chains']) {
        assert(root.querySelector(`button[data-testid="breeding-mode-${mode}"]`)?.textContent.trim(), 'Missing breeding controls')
      }
    }
    const text = root.textContent.replace(/\s+/g, ' ').trim()
    assert(text.length >= 20, `Insufficient content at ${canonical}`)
    return { entry, title: doc.title, description, body: createHash('sha256').update(text).digest('hex') }
  } finally {
    window.close()
  }
}

export function inspectBuild(app, origin, dist) {
  const read = file => readFileSync(join(dist, file), 'utf8')
  requireSnapshots(app, sitemapPaths(read('sitemap.xml')))
  checkConfig(app, JSON.parse(read('edgeone.json')))
  const shell = inspect(read(SHELL_FILE))
  const bundle = readFileSync(join(dist, shell.entry))
  assert(bundle.length, 'Missing entry bundle')
  const pages = new Map()
  for (const route of required[app]) {
    const page = inspect(read(outputFile(route)), records[app]?.[route], origin + route)
    assert.equal(page.entry, shell.entry, route)
    pages.set(route, page)
  }
  return { shell, pages, bundle }
}

export function checkFirstHop(response, url, location) {
  assert.equal(response.status, location ? 301 : 200, `Unexpected status at ${url}`)
  if (location) {
    const actual = response.headers.get('location')
    assert(actual && new URL(actual, url).href === new URL(location, url).href, `Wrong redirect at ${url}: ${actual}`)
  }
}

export async function checkLive(app, origin, build, request = fetch) {
  const get = path => request(origin + path, { redirect: 'manual', signal: AbortSignal.timeout(20_000) })
  const asset = await get(build.shell.entry)
  checkFirstHop(asset, origin + build.shell.entry)
  assert(build.bundle.equals(Buffer.from(await asset.arrayBuffer())), 'Entry bundle differs from build')
  for (const { path, location, route } of probes(app)) {
    const response = await get(path)
    checkFirstHop(response, origin + path, location)
    if (location) {
      // The canonical landing page is a separate, mandatory 200 probe.
      await response.body?.cancel()
    } else {
      const page = inspect(await response.text(), records[app]?.[route], route && origin + route)
      assert.deepEqual(page, route ? build.pages.get(route) : build.shell, `Unexpected HTML at ${path}`)
    }
    console.log(`${origin}${path} ${response.status} ${location ?? route ?? 'SPA'}`)
  }
}
