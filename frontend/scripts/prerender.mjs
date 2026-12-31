#!/usr/bin/env node
// Snapshot an app's sitemap pages into static HTML so crawlers that run no
// JavaScript (Baidu, mostly) still read each page's content:
//   node scripts/prerender.mjs --app gmzz
// Runs on a finished production build, after the deploy workflow has copied
// edgeone.json into dist. It serves dist locally, renders every sitemap path
// in headless Chromium against the live data hosts the build points at, and
// writes dist/<path>/index.html, the successful URLs in dist/sitemap.xml and
// their exact rules in dist/edgeone.json.
//
// The snapshot only fills the empty #root; the app still boots exactly as
// before and replaces it, so visitors always see live data. Only optional
// routes may keep the plain shell if rendering fails.
// Nothing is written until every page has rendered, so a crash leaves dist as
// the build produced it.
//
// Two deliberate trade-offs: the snapshot is rendered in Chinese, so a reader
// in another language sees it until the bundle runs and switches; and it holds
// the data as of the last frontend deploy, which only crawlers ever read.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { parseArgs } from './toy-lib.mjs'
import { SHELL_FILE, fillShell, outputFile, prerenderedConfig } from './prerender-lib.mjs'
import { indexPolicy, readIndex, linkedPages, linkMissingEntries, withCanonicals, writeIndex } from './search-index.mjs'
import { checkConfig, records, requireSnapshots } from './snapshot-routes.mjs'

const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.txt': 'text/plain',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}
// Pages render in parallel; a data-heavy route can keep the network busy for a
// while, so idle is waited for up to a bound rather than required.
const CONCURRENCY = 4
const IDLE_TIMEOUT_MS = 20_000
// Below this much text outside the site chrome (header, nav, footer) the page
// is a loading or error state, not content. The chrome alone clears any small
// bound, so it is left out of the count.
const MIN_TEXT = 20
const CHROME = 'header, nav, footer, [role="banner"], [role="navigation"], [role="contentinfo"]'

const inCI = Boolean(process.env.GITHUB_ACTIONS)
const warn = (message) => console.warn(inCI ? `::warning::prerender: ${message}` : `prerender: WARN ${message}`)
function fail(message) {
  console.error(inCI ? `::error::prerender: ${message}` : `prerender: ${message}`)
  process.exit(1)
}

let args
try { args = parseArgs(process.argv.slice(2)) } catch (e) { fail(e.message) }
const app = args.app
if (!app) fail('--app is required (e.g. --app gmzz)')
if (!/^[a-z0-9-]+$/.test(app)) fail(`invalid app name "${app}"`)
const dist = path.join(FRONTEND, 'apps', app, 'dist')
const shellPath = path.join(dist, 'index.html')
const sitemapPath = path.join(dist, 'sitemap.xml')
if (!fs.existsSync(shellPath)) fail(`${shellPath} is missing — build ${app} first`)
if (!fs.existsSync(sitemapPath)) fail(`${sitemapPath} is missing — every deployed app ships one`)

const shell = fs.readFileSync(shellPath, 'utf8')
if (fs.existsSync(path.join(dist, SHELL_FILE))) fail(`${SHELL_FILE} already exists — prerender runs once per build`)
const sitemap = fs.readFileSync(sitemapPath, 'utf8')
const configPath = path.join(dist, 'edgeone.json')
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'))
const policy = indexPolicy(app, fs.readFileSync(path.join(dist, 'robots.txt'), 'utf8'), config)
const routes = readIndex(sitemap, policy)
requireSnapshots(app, routes)

// Serves the build like EdgeOne does before this step: real files as they are,
// every other path as the SPA entry.
const server = http.createServer((req, res) => {
  let url
  // A path that cannot be decoded names no file, so it falls through to the shell.
  try { url = decodeURIComponent((req.url ?? '/').split('?')[0]) } catch { url = null }
  const file = url === null ? null : path.resolve(path.join(dist, url))
  const isFile = file !== null && file.startsWith(dist + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()
  if (isFile) {
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
  } else {
    res.writeHead(200, { 'Content-Type': MIME['.html'] })
    res.end(shell)
  }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${server.address().port}`

const browser = await chromium.launch({
  // The map pages draw with WebGL; software GL lets them start on a GPU-less runner.
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
})
// Chinese is what the sites' searchers read, and the apps pick their language
// from the browser's.
const context = await browser.newContext({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai' })
// A snapshot run is not a visit: keep it out of the traffic report.
await context.route(/hm\.baidu\.com/, (route) => route.abort())
// Build-time snapshot contract: signal AuthProvider to keep identity controls
// neutral and disabled rather than probing live session cookies from 127.0.0.1
// and baking CORS/session failures into shared public HTML.
await context.addInitScript(() => {
  globalThis.__ARKIVE_PRERENDER__ = true
})

async function render(route) {
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    const response = await page.goto(origin + route, { waitUntil: 'load', timeout: 60_000 })
    if (response.status() !== 200 || response.request().redirectedFrom()) return { route, skipped: 'not a direct 200' }
    const detail = !routes.includes(route)
    const group = app === 'aion2' && detail && !/\/\d+$/.test(route)
    let record = records[app]?.[route]
    if (detail) record = 'main h1'
    if (detail && app === 'aion2') record = group
      ? '[data-testid="wiki-group-list"] a[data-testid^="wiki-entry-"]'
      : '[data-testid="wiki-' + route.split('/')[2] + '-page"] h1'
    if (record) {
      // Network idle can time out with only the directory label in #root.
      // Require data-backed content, even if unrelated requests stay busy.
      await page.locator(record).first().waitFor({ state: 'visible', timeout: detail ? 15_000 : 60_000 })
      if (detail) await page.waitForLoadState('networkidle', { timeout: IDLE_TIMEOUT_MS }).catch(() => {})
    } else {
      await page.waitForLoadState('networkidle', { timeout: IDLE_TIMEOUT_MS }).catch(() => {})
    }
    const result = await page.evaluate((chrome) => {
      const root = document.getElementById('root')
      const body = root?.cloneNode(true)
      body?.querySelectorAll(chrome + ', script, style').forEach((element) => element.remove())
      const meta = (selector) => document.querySelector(selector)?.getAttribute('content')?.trim() ?? ''
      const jsonLd = document.querySelector('script[type="application/ld+json"][data-seo-route]')?.textContent?.trim() ?? ''
      return {
        title: document.title,
        heading: root?.querySelector('h1')?.textContent.trim(),
        canonical: document.querySelector('link[rel="canonical"]')?.href,
        excluded: [...document.querySelectorAll('meta[name="robots" i], meta[name="googlebot" i], meta[name="baiduspider" i]')]
          .some(meta => /\b(noindex|none)\b/i.test(meta.content)),
        links: [...new Set([...root.querySelectorAll('a[href]:not([rel~="nofollow"])')].map(a => a.getAttribute('href')))],
        description: meta('meta[name="description"]'),
        keywords: meta('meta[name="keywords"]'),
        jsonLd,
        lang: document.documentElement.lang,
        rootHtml: root?.innerHTML ?? '',
        content: (body?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      }
    }, CHROME)
    if (errors.length) return { route, skipped: `threw: ${errors[0]}` }
    // AION2 writes the initial map selection into history on mount. This is
    // view state, not a redirect or an additional public URL.
    const current = new URL(page.url())
    if (app === 'aion2' && route === '/') current.searchParams.delete('map')
    if (current.href !== origin + route || result.excluded || (result.canonical && result.canonical !== policy.origin + route)) {
      return { route, skipped: 'redirected, noncanonical or excluded' }
    }
    if (detail && !result.heading) return { route, skipped: 'missing record heading' }
    if (detail && !result.title.includes(result.heading)) result.title = result.heading + ' - ' + result.title
    result.text = result.content.length
    if (result.text < MIN_TEXT) return { route, skipped: `rendered only ${result.text} characters` }
    return { route, ...result }
  } catch (e) {
    return { route, skipped: e.message.split('\n')[0] }
  } finally {
    await page.close()
  }
}

const results = []
const attempted = []
const bodies = new Set()
async function renderBatch(paths) {
  attempted.push(...paths)
  const queue = [...paths]
  const batch = new Map()
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    for (let route = queue.shift(); route; route = queue.shift()) batch.set(route, await render(route))
  }))
  for (const route of paths) {
    const page = batch.get(route)
    if (!page.skipped && bodies.has(page.content)) page.skipped = 'duplicate content'
    if (!page.skipped) bodies.add(page.content)
    results.push(page)
  }
  return paths.map(route => batch.get(route)).filter(page => !page.skipped)
}
try {
  const catalogs = await renderBatch(routes)
  const details = await renderBatch(linkedPages(app, catalogs, attempted, policy, config))
  // AION2's wiki links to groups; only those lists expose actual record IDs.
  if (app === 'aion2') await renderBatch(linkedPages(app, details, attempted, policy, config))
} finally {
  await browser.close()
  server.close()
}

const rendered = results.filter((result) => !result.skipped)
for (const { route, skipped } of results.filter((result) => result.skipped)) warn(`${app}${route} kept the plain shell (${skipped})`)
const published = rendered.map(page => page.route)
requireSnapshots(app, published)
const publicMap = writeIndex(published, policy)
const entry = withCanonicals(shell, app, policy.origin, published)
linkMissingEntries(app, rendered)

// Everything that can refuse runs before the first write, so a refusal leaves
// dist as built; past this point only I/O can fail.
for (const result of rendered) {
  const target = path.join(dist, outputFile(result.route))
  if (result.route !== '/' && fs.existsSync(target)) fail(`${target} already exists in the build`)
}
if (app === 'ro3') {
  const { verifyBuildSnapshot } = await import('../apps/ro3/verify-build-snapshot.mjs')
  const result = rendered.find(page => page.route === '/builds')
  if (!result) fail('Missing RO3 build manual snapshot')
  verifyBuildSnapshot(fillShell(entry, { ...result, url: policy.origin + result.route }))
}
let next
try { next = prerenderedConfig(config, published) } catch (e) { fail(e.message) }
checkConfig(app, next)
fs.writeFileSync(path.join(dist, SHELL_FILE), entry)
for (const result of rendered) {
  const target = path.join(dist, outputFile(result.route))
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, fillShell(entry, { ...result, url: policy.origin + result.route }))
  console.log(`prerender: ${app}${result.route} — ${result.text} characters, "${result.title}"`)
}
if (next !== config) fs.writeFileSync(configPath, `${JSON.stringify(next, null, 2)}\n`)
fs.writeFileSync(sitemapPath, publicMap)
console.log(`prerender: ${app} — ${rendered.length} of ${attempted.length} pages indexed`)
