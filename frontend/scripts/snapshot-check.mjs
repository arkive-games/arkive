import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { JSDOM } from 'jsdom'
import { outputFile, SHELL_FILE, sitemapPaths } from './prerender-lib.mjs'
import { checkConfig, probes, records, required, requireSnapshots } from './snapshot-routes.mjs'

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
    assert(doc.title.trim(), 'Missing title')
    if (selector) {
      const heading = root.querySelector('h1')?.textContent.trim()
      assert(heading && doc.title.includes(heading), 'Title does not name the page')
      assert(root.querySelector(selector)?.textContent.trim(), 'Missing data-backed content')
    }
    root.querySelectorAll('header, nav, footer, [role="banner"], [role="navigation"], [role="contentinfo"], script, style').forEach(node => node.remove())
    const text = root.textContent.replace(/\s+/g, ' ').trim()
    assert(text.length >= 20, `Insufficient content at ${canonical}`)
    return { entry, title: doc.title, body: createHash('sha256').update(text).digest('hex') }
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
