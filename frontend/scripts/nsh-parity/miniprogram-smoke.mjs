import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'
import { setTimeout as delay } from 'node:timers/promises'
import { brotliDecompressSync } from 'node:zlib'
import { compareCategoryMotion, compareMenuMotion, simulateLayout } from './miniprogram-layout.mjs'

const root = resolve(import.meta.dirname, '../../nsh')
const dist = join(root, 'dist')
const require = createRequire(import.meta.url)
const hooks = registerHooks({
  load(url, context, next) {
    return next(url, url.startsWith(pathToFileURL(dist + '/').href) ? { ...context, format: 'commonjs' } : context)
  },
})
const { prepare } = require(join(dist, 'nsh/fonts.js'))
const preferences = require(join(dist, 'nsh/preferences.js'))
const fonts = require(join(dist, 'typefaces/subsets.js'))
const supplemental = {
  traditional: require(join(dist, 'traditional/subsets.js')),
  additional: require(join(dist, 'additional/subsets.js')),
}
const wasmPath = require(join(dist, 'engine/index.js'))
const { start } = require(join(dist, 'nsh/nsh-mp.js'))
const pagePath = join(dist, 'pages/index/index.js')
const load = createRequire(pagePath)
const config = JSON.parse(readFileSync(join(dist, 'app.json')))
assert.deepEqual(config.subPackages.map(group => group.root).sort(), ['additional', 'engine', 'traditional', 'typefaces'])
assert.ok(!existsSync(join(dist, 'nsh/app.wasm.br')) && !existsSync(join(dist, 'nsh/subsets.js')))
assert.equal(wasmPath, '/engine/app.wasm.br')
const downloads = new Map()
load.async = path => new Promise(resolve => downloads.set(path, () => resolve(load(path))))
let definition
const requestsOnUnload = []
const wx = {
  getAppBaseInfo: () => ({ language: 'en' }),
  loadFontFace: options => requestsOnUnload.push(options),
}
const failures = []
runInNewContext(readFileSync(pagePath, 'utf8'), {
  Page: page => { definition = page }, require: load, wx, console: { error: (...args) => failures.push(args) },
})
const early = { ...definition }
const startup = early.onLoad({})
early.onUnload()
downloads.get('../../typefaces/subsets.js')()
downloads.get('../../engine/index.js')()
await startup
assert.equal(requestsOnUnload.length, 0, 'unloaded during download')
const closedPage = { ...definition }
const launching = closedPage.onLoad({})
downloads.get('../../typefaces/subsets.js')()
await delay(0)
assert.equal(requestsOnUnload.length, 0, 'fonts started before the engine package loaded')
downloads.get('../../engine/index.js')()
await delay(0)
assert.ok(requestsOnUnload.length)
closedPage.onUnload()
for (const request of requestsOnUnload) request.success()
await launching
assert.deepEqual(failures, [])
assert.ok(!closedPage.app, 'page unloaded during font loading must not launch the engine')
let retry
let attempts = 0
let starts = 0
wx.showModal = options => { retry = options.success }
wx.loadFontFace = options => options.success()
load.async = async path => {
  if (path.endsWith('/engine/index.js') && ++attempts === 1) throw new Error('simulated download failure')
  return load(path)
}
let viewportStyle
let resizeWindow
const retryPage = { ...definition, setData(data) { if (data.viewport) viewportStyle = data.viewport } }
const phone = { windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 2 }
const portrait = { ...phone, safeArea: { left: 0, right: 390, top: 47, bottom: 810 } }
let windowInfo = portrait
require(join(dist, 'nsh/viewport.js'))
let component
runInNewContext(readFileSync(join(dist, 'components/nsh-node/index.js'), 'utf8'), {
  Component: definition => { component = definition.methods },
})
function control(node) {
  return {
    ...component, data: { node },
    triggerEvent(name, detail) {
      assert.equal(name, 'nsh')
      retryPage.onNsh({ detail })
    },
  }
}
hooks.deregister()
const compressed = readFileSync(join(dist, wasmPath))
const bytes = brotliDecompressSync(compressed)
const module = new WebAssembly.Module(bytes)
const menuStates = []
globalThis.wx = {
  ...wx,
  createOffscreenCanvas: () => ({ getContext: () => ({ measureText: text => ({ width: text.length * 9 }) }) }),
  getWindowInfo: () => windowInfo,
  onWindowResize(callback) { resizeWindow = callback },
  offWindowResize(callback) { assert.equal(callback, resizeWindow); resizeWindow = undefined },
  setNavigationBarTitle() {},
}
globalThis.WXWebAssembly = {
  instantiate(path, imports) {
    assert.equal(path, wasmPath)
    starts++
    return WebAssembly.instantiate(module, imports)
  },
}
try {
  await retryPage.onLoad({})
  assert.equal(failures.length, 1)
  assert.match(failures[0][1].message, /simulated download failure/)
  assert.equal(starts, 0)
  retry({ confirm: true })
  for (let attempt = 0; attempt < 100 && !retryPage.app; attempt++) await delay(10)
  assert.ok(retryPage.app?.tree.nodes.size, 'expected the packaged catalog after retry')
  assert.equal(starts, 1)
  assert.equal(failures.length, 1)
  const { tree } = retryPage.app
  const nodes = () => [...tree.nodes.values()]
  const checkWindow = async (info, left, top, width, height) => {
    if (info !== windowInfo) {
      windowInfo = info
      resizeWindow()
    }
    for (let attempt = 0; attempt < 100 && tree.root.c[0]?.f[3] !== height; attempt++) await delay(10)
    assert.equal(viewportStyle, `left:${left}px;top:${top}px;width:${width}px;height:${height}px;`)
    assert.deepEqual(tree.root.c[0].f, [0, 0, width, height])
    for (const modal of tree.modals) assert.deepEqual(modal.f, [0, 0, width, height])
  }
  await checkWindow(portrait, 0, 47, 390, 763)
  const header = nodes().find(node => node.c.some(child => child.im?.src.includes('/menu.')))
  assert.ok(header)
  const layer = tree.nodes.get(tree.parents.get(tree.parents.get(header.id)))
  assert.equal(layer.pe, 'box-none')
  assert.equal(header.motion, 'catalog-utility')
  assert.ok(header.tp)
  const menuButton = control(header)
  const recordMenu = panel => menuStates.push({
    button: header.s, icon: header.c[0].s,
    panel: panel && { style: panel.s, width: panel.f[2], height: panel.f[3] },
  })
  recordMenu()
  const unpressed = header.s
  menuButton.onTouchStart()
  for (let attempt = 0; attempt < 100 && header.s === unpressed; attempt++) await delay(10)
  assert.notEqual(header.s, unpressed)
  const sheet = () => nodes().find(node => node.motion === 'mobile-sheet')
  assert.ok(!sheet())
  menuButton.onTouchEnd()
  menuButton.onTap()
  for (let attempt = 0; attempt < 100 && !sheet(); attempt++) await delay(10)
  assert.ok(sheet(), 'Menu tap should mount the animated mobile sheet')
  recordMenu(sheet())
  assert.ok(nodes().find(node => node.in)?.readonlySearch)
  menuButton.onTap()
  for (let attempt = 0; attempt < 100 && sheet(); attempt++) await delay(10)
  assert.ok(!sheet())
  recordMenu()
  assert.equal(nodes().find(node => node.in)?.readonlySearch, false)
  assert.equal(header.s, unpressed)
  const vertical = nodes().find(node => node.k === 'scroll' && !node.h)
  const horizontal = nodes().find(node => node.k === 'scroll' && node.h)
  assert.equal(vertical.f[1] + vertical.f[3], 763)
  assert.ok(vertical.cs[1] > vertical.f[3] && horizontal.cs[0] > horizontal.f[2])
  control(vertical).onScroll({ detail: { scrollLeft: 0, scrollTop: 170 } })
  control(horizontal).onScroll({ detail: { scrollLeft: 80, scrollTop: 0 } })
  assert.deepEqual(tree.offsets.get(vertical.id), [0, 170])
  assert.deepEqual(tree.offsets.get(horizontal.id), [80, 0])
  control(vertical).onScroll({ detail: { scrollLeft: 0, scrollTop: 0 } })
  const input = nodes().find(node => node.in)
  const search = control(input)
  const field = nodes().find(node => node.c.includes(input))
  search.onFocus()
  assert.equal(input.in.confirm, 'search')
  assert.equal(input.in.hold, true)
  const composed = readFileSync(join(root, 'locales/zh-CN.tsv'), 'utf8').split('\n')[1].split('\t')[2]
  search.onInput({ detail: { value: composed.slice(0, 1) } })
  search.onConfirm({ detail: { value: composed } })
  assert.equal(tree.typed.get(input.id), composed)
  assert.equal(input.v, composed)
  const edits = tree.edits.get(input.id)
  search.onConfirm({ detail: { value: composed } })
  assert.equal(tree.edits.get(input.id), edits)
  search.onInput({ detail: { value: 'Palworld' } })
  const nativeBar = { ...portrait, screenTop: 91, windowHeight: 753 }
  await checkWindow(nativeBar, 0, 0, 390, 719)
  await checkWindow({ ...nativeBar, windowHeight: 440 }, 0, 0, 390, 440)
  assert.match(field.s, /4px rgb\(13,116,206\)/)
  assert.ok(input.fo)
  assert.equal(tree.typed.get(input.id), 'Palworld')
  search.onBlur()
  await checkWindow(nativeBar, 0, 0, 390, 719)
  assert.doesNotMatch(field.s, /box-shadow/)
  assert.equal(input.fo, false)
  assert.equal(tree.typed.get(input.id), 'Palworld')
  assert.equal(input.v, 'Palworld')
  control(nodes().find(node => node.im?.src.includes('/bookmark'))).onTap()
  for (let attempt = 0; attempt < 100 && !tree.modals.length; attempt++) await delay(10)
  assert.equal(tree.modals.length, 1)
  const email = nodes().find(node => node.in && node !== input)
  const emailBox = nodes().find(node => node.c.includes(email))
  const idle = emailBox.s
  assert.equal(email.in.hold, false)
  control(emailBox.c.find(child => child.im)).onTap()
  for (let attempt = 0; attempt < 100 && !email.fo; attempt++) await delay(10)
  assert.ok(email.fo, 'Tapping the email icon should request input focus')
  control(email).onFocus()
  await checkWindow({ ...nativeBar, windowHeight: 440 }, 0, 0, 390, 440)
  assert.ok(email.fo)
  assert.match(emailBox.s, /transition-property:box-shadow;transition-duration:180ms/)
  assert.ok(emailBox.s.includes('cubic-bezier(0.16,1,0.3,1)'))
  assert.ok(emailBox.s.includes('3px rgba(13,116,206,0.2)'))
  assert.ok(emailBox.c.some(child => child.s.includes('1px solid rgb(13,116,206)')))
  control(email).onBlur()
  await checkWindow(phone, 0, 0, 390, 844)
  assert.equal(emailBox.s, idle)
  const password = nodes().find(node => node.in && node !== input && node !== email)
  const passwordBox = nodes().find(node => node.c.includes(password))
  control(passwordBox).onTap()
  for (let attempt = 0; attempt < 100 && !password.fo; attempt++) await delay(10)
  assert.ok(password.fo, 'Tapping the password padding should request input focus')
  control(password).onFocus()
  control(password).onBlur()
  await checkWindow({ ...portrait, safeArea: { ...portrait.safeArea, bottom: -1 } }, 0, 0, 390, 844)
  for (const [field, box] of [[email, emailBox], [password, passwordBox]]) {
    const label = nodes().find(node => node.c.includes(box)).c.find(child => child.t)
    assert.ok(!field.fo)
    control(label).onTap()
    for (let attempt = 0; attempt < 100 && !field.fo; attempt++) await delay(10)
    assert.ok(field.fo, 'Tapping a sign-in label should focus its input')
    control(field).onFocus()
    control(field).onBlur()
    await delay(0)
  }
  await checkWindow({
    windowWidth: 844, screenWidth: 844, windowHeight: 390, screenHeight: 390, pixelRatio: 2,
    safeArea: { left: 47, right: 797, top: 0, bottom: 369 },
  }, 47, 0, 750, 369)
  assert.equal(tree.modals.length, 1)
  console.log('Simulated safe areas, scroll events, search focus, keyboard resize and overlay rotation passed')
} finally {
  retryPage.onUnload()
  delete globalThis.WXWebAssembly
  delete globalThis.wx
}
assert.equal(resizeWindow, undefined)
const source = resolve(root, `../apps/meta/public/fonts/noto-sans/${fonts.version}/files`)
assert.deepEqual(Buffer.from(fonts.rounded, 'base64'), readFileSync(resolve(root, '../packages/map-shell/src/assets/resource-han-rounded-titles.woff2')))
for (const [family, data] of [['sc', fonts.data], ['sc', supplemental.additional], ['tc', supplemental.traditional]]) {
  for (const [id, base64] of Object.entries(data)) {
    assert.deepEqual(Buffer.from(base64, 'base64'), readFileSync(join(source, `noto-sans-${family}-${id}-wght-normal.woff2`)))
  }
}
console.log('WASM bytes (compressed, raw):', compressed.length, bytes.length)

const locales = ['en-US', 'zh-CN', 'zh-TW', 'ja-JP', 'ko-KR']
const covers = JSON.parse(readFileSync(new URL('miniprogram-covers.json', import.meta.url)))
assert.equal(covers.react, JSON.parse(readFileSync(new URL('coverage.json', import.meta.url))).react)
const cropDifferences = []

async function verifyCoverReference() {
  const { openCatalog, settleReference, verifyReactSource } = await import('./catalog-reference.mjs')
  const { chromium } = await import('playwright')
  const { clock, timezone } = JSON.parse(readFileSync(new URL('cases.json', import.meta.url)))
  verifyReactSource(covers.react)
  const browser = await chromium.launch()
  try {
    const viewports = [{ width: 390, height: 844 }, { width: 844, height: 390 }]
    const simulation = await browser.newPage({ deviceScaleFactor: covers.scale })
    const { layouts, widths, categories } = await simulateLayout(simulation, dist, fonts, bytes, viewports)
    const page = await browser.newPage({ locale: 'en-US', colorScheme: 'light', deviceScaleFactor: covers.scale, timezoneId: timezone })
    await openCatalog(page, clock, link => link.click())
    for (const [index, viewport] of viewports.entries()) {
      await page.setViewportSize(viewport)
      await settleReference(page, viewport, true)
      const measured = await page.locator('.catalog-game-cover img').evaluateAll(images => {
        const snap = value => Math.round(value * devicePixelRatio) / devicePixelRatio
        return Object.fromEntries(images.map(image => {
          const clip = image.parentElement.getBoundingClientRect()
          const box = image.getBoundingClientRect()
          const style = getComputedStyle(image)
          if (style.objectFit !== 'cover' || !/^[\d.]+% [\d.]+%$/.test(style.objectPosition)) {
            throw new Error(`Unexpected cover style for ${image.src}`)
          }
          const [horizontal, vertical] = style.objectPosition.split(' ').map(value => parseFloat(value) / 100)
          const scale = Math.max(box.width / image.naturalWidth, box.height / image.naturalHeight)
          const width = image.naturalWidth * scale
          const height = image.naturalHeight * scale
          const left = box.left + (box.width - width) * horizontal
          const top = box.top + (box.height - height) * vertical
          return [new URL(image.src).pathname.split('/').pop(), [
            snap(clip.left), snap(clip.top),
            snap(clip.right) - snap(clip.left), snap(clip.bottom) - snap(clip.top),
            snap(left) - snap(clip.left), snap(top) - snap(clip.top),
            snap(left + width) - snap(left), snap(top + height) - snap(top),
          ]]
        }))
      })
      const bounds = Object.fromEntries(Object.entries(measured).map(([name, rect]) => [name, rect.slice(2)]))
      assert.deepEqual(bounds, covers[`${viewport.width}x${viewport.height}`])
      assert.deepEqual(layouts[index], measured)
    }
    console.log('Packaged font simulation matched all 20 React cover positions and crops')
    await simulation.addStyleTag({ path: join(dist, 'components/nsh-node/index.wxss') })
    await compareCategoryMotion(simulation, page, categories)
    console.log('Simulated category colors matched React in both directions with normal and reduced motion')
    await page.setViewportSize(viewports[0])
    await compareMenuMotion(simulation, page, menuStates)
    console.log('Simulated menu icon, button and sheet matched React on opening and dismissal')
    return widths
  } finally {
    await browser.close()
  }
}

const widths = process.argv.includes('--compare') ? await verifyCoverReference() : null

function compareCovers(nodes, viewport) {
  const size = `${viewport.width}x${viewport.height}`
  const expected = covers[size]
  assert.equal(Object.keys(expected).length, 10)
  for (const [name, bounds] of Object.entries(expected)) {
    const image = nodes.find(node => node.im?.src.endsWith(`/${name}`))
    assert.equal(image?.im.mode, 'scaleToFill', name)
    const frame = nodes.find(parent => parent.c.includes(image))
    assert.match(frame.s, /overflow:hidden;/)
    const actual = [...frame.f.slice(2), ...image.f]
    const [width, height, left, top, imageWidth, imageHeight] = actual
    assert.ok(left <= 0 && top <= 0 && left + imageWidth >= width && top + imageHeight >= height, name)
    if (actual.some((value, index) => value !== bounds[index])) cropDifferences.push({ size, name, bounds, actual })
  }
}

assert.deepEqual(preferences.languages, locales)
for (const language of locales) {
  const labels = readFileSync(join(root, 'locales', `${language}.txt`), 'utf8').split(/\r?\n/)
  const [placeholder, , , , emptyTitle] = labels
  const records = readFileSync(join(root, 'locales', `${language}.tsv`), 'utf8').trim().split(/\r?\n/).slice(1)
  const title = records.find(row => row.startsWith('palworld\t')).split('\t')[2]
  const requests = []
  const storage = new Map()
  const api = {
    getAppBaseInfo: () => ({ language }),
    getStorageSync: key => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: key => storage.delete(key),
    loadFontFace(options) {
      requests.push(options)
      if (options.family.includes('-traditional-') || options.family.includes('-additional-')) options.success()
    },
  }
  let ready = false
  const downloads = []
  const packages = Object.fromEntries(Object.entries(supplemental).map(([name, data]) => [name, async () => {
    downloads.push(name)
    return data
  }]))
  const pending = prepare(api, fonts, 5000, packages).then(result => { ready = true; return result })
  const last = requests.at(-1)
  for (const request of requests) {
    assert.deepEqual(request.scopes, ['native', 'webview'])
    assert.ok(request.global)
    if (request !== last) request.success()
  }
  await delay(10)
  assert.equal(ready, false, 'started before the last face was available')
  last.success()
  const adapter = await pending
  const extra = language === 'zh-TW' ? 'traditional' : ['ja-JP', 'ko-KR'].includes(language) ? 'additional' : null
  assert.deepEqual(downloads, extra ? [extra] : [])
  const measured = new Set()
  const errors = []
  let viewport = { width: 390, height: 844 }
  let measuringCovers = language === 'en-US' && widths !== null
  let resize
  const host = {
    preferences: preferences.create(api),
    instantiate(path, imports) {
      assert.equal(path, wasmPath)
      return WebAssembly.instantiate(module, imports)
    },
    device: () => ({ ...viewport, pixelRatio: 2, dark: language === 'en-US', os: 'ios' }),
    onThemeChange: () => () => {},
    onResize(callback) {
      resize = callback
      return () => { resize = undefined }
    },
    now: () => performance.now(), setTimeout, clearTimeout,
    error: message => errors.push(message),
    log: (level, message) => { if (level <= 2) errors.push(message) },
    measure(font, text) {
      measured.add(font)
      const width = widths?.get(JSON.stringify([font, text]))
      if (measuringCovers) assert.ok(Number.isFinite(width), `Missing packaged width for ${text}`)
      return width ?? text.length * 9
    },
  }
  const app = await start({ setData() {} }, adapter, wasmPath, host)
  try {
    const nodes = () => [...app.tree.nodes.values()]
    const visible = () => nodes().some(node => node.t?.runs.some(([text]) => text === title))
    const waitFor = async check => {
      for (let attempt = 0; attempt < 100 && !check(); attempt++) await delay(10)
      assert.ok(check(), 'expected a catalog transition')
    }
    await waitFor(visible)
    function checkLabels() {
      for (const row of records) {
        const [, , name, , , summary, , notice] = row.split('\t')
        for (const label of [name, summary]) {
          const node = nodes().find(item => item.t?.runs[0]?.[0] === label)
          assert.ok(node, `Missing full single-line label: ${label}`)
          assert.equal(node.t.runs.length, 1)
          assert.ok(node.t.limit > 0 && node.t.limit === node.f[2], `Incorrect clipping width: ${label}`)
        }
        if (notice) {
          const note = nodes().find(item => item.t?.runs.map(run => run[0]).join('').trim() === notice)
          assert.ok(note && !note.t.limit, `Expected wrapping notice: ${notice}`)
        }
      }
    }
    checkLabels()
    if (language === 'en-US') {
      assert.equal(host.device().pixelRatio, covers.scale)
      compareCovers(nodes(), viewport)
      const cover = () => nodes().find(node => node.im?.src.endsWith('/petit-planet-catalog.jpg'))
      const portraitWidth = cover().f[2]
      viewport = { width: 844, height: 390 }
      resize()
      await waitFor(() => cover()?.f[2] > portraitWidth)
      compareCovers(nodes(), viewport)
      checkLabels()
      measuringCovers = false
      viewport = { width: 390, height: 844 }
      resize()
      await waitFor(() => cover()?.f[2] === portraitWidth)
    }
    const artwork = nodes().flatMap(node => node.im && !node.im.src.endsWith('.svg') ? [node.im.src] : [])
    assert.equal(new Set(artwork).size, records.length * 2)
    for (const url of artwork) {
      const filename = url.split('/').at(-1)
      const folder = filename === 'game-icon.jpg' ? 'petit-planet/public/assets/store-icon'
        : filename === 'game.png' ? 'silverpalace/src' : 'meta/src/assets'
      assert.equal(url, `/assets/@arkive-nsh/${filename}`)
      assert.deepEqual(readFileSync(join(dist, url)), readFileSync(join(root, '../apps', folder, filename)))
    }
    const input = nodes().find(node => node.in?.ph === placeholder)
    assert.ok(input, 'wrong input locale')
    const catalogRequests = requests.filter(request => request.family !== 'Arkive-Rounded')
    const familyList = group => [...new Set(requests.filter(request => request.family.includes(`-${fonts.version}-${group}`))
      .map(request => `'${request.family}'`))].join(',')
    const base = familyList('').split(',').filter(name => !name.includes('-traditional-') && !name.includes('-additional-')).join(',')
    const stackFor = locale => locale === 'zh-TW' ? familyList('traditional-')
      : ['ja-JP', 'ko-KR'].includes(locale) ? `${familyList('additional-')},${base}` : base
    const stack = stackFor(language)
    const registeredData = { ...fonts.data }
    if (extra) for (const [id, data] of Object.entries(supplemental[extra])) registeredData[`${extra}-${id}`] = data
    for (const [id, data] of Object.entries(registeredData)) {
      const registered = catalogRequests.filter(request => request.family === `Arkive-${fonts.version}-${id}`)
      assert.deepEqual(registered.map(request => request.desc.weight).sort(), ['400', '500', '600', '700'])
      assert.ok(registered.every(request => request.source.includes(data)))
    }
    assert.ok(stack && measured.size && [...measured].every(font => font.includes(stack)))
    const styles = nodes().flatMap(node => node.t?.styles ?? []).concat(input.in.css)
    for (const style of styles) {
      assert.ok(style.includes(`font-family:${stack},`))
      const weight = style.match(/font-weight:(\d+)/)[1]
      assert.ok(catalogRequests.some(request => request.desc.weight === weight))
    }
    app.event(input.id, 'onFocus')
    app.text(input.id, 'onChangeText', 'zzz-no-match')
    const empty = () => nodes().some(node => node.t?.runs.some(([text]) => text === emptyTitle))
    await waitFor(empty)
    const ring = language === 'en-US' ? 'rgb(112,184,255)' : 'rgb(13,116,206)'
    assert.ok(nodes().some(node => node.c.includes(input) && node.s.includes(`4px ${ring}`)))
    assert.ok(nodes().some(node => node.im?.src.includes('/empty-search')))
    assert.ok(!visible())
    app.text(input.id, 'onChangeText', 'AION2')
    await waitFor(() => !empty() && !visible())
    app.text(input.id, 'onChangeText', 'Palworld')
    await waitFor(visible)
    const categories = nodes().filter(node => node.p && node.c.length === 2 && node.c.every(child => child.t))
    assert.equal(categories.length, 5)
    app.event(categories[1].id, 'onPress')
    await waitFor(() => !visible())
    app.event(categories[3].id, 'onPress')
    await waitFor(visible)
    assert.equal(app.tree.typed.get(input.id), 'Palworld')
    const theme = language === 'en-US' ? 'dark' : 'light'
    const wordmark = `/assets/@arkive-nsh/wordmark-${theme}.svg`
    assert.equal(nodes().filter(node => node.im?.src === wordmark).length, 2)
    const svg = readFileSync(join(dist, wordmark), 'utf8')
    const logo = readFileSync(join(root, '../packages/map-shell/src/assets/arkive-logo.svg'), 'utf8')
    assert.ok(svg.includes(logo.slice(logo.indexOf('<path'), logo.indexOf('</svg>'))))
    assert.ok(svg.includes(theme === 'dark' ? 'fill="white"' : 'fill="url(#brand)"'))
    const images = nodes().filter(node => node.im && node.im.src !== wordmark).map(node => node.im.src)
    assert.equal(images.length, 9)
    for (const icon of ['language', 'theme-auto', 'menu']) {
      assert.ok(images.includes(`/assets/@arkive-nsh/${icon}${theme === 'dark' ? '-inverse' : ''}.svg`))
    }
    for (const url of images) {
      assert.ok(url.startsWith('/assets/@arkive-nsh/'), `invalid asset: ${url}`)
      const original = url.endsWith('.webp') ? '../apps/meta/src/assets' : 'icons'
      const filename = url.split('/').at(-1)
      if (filename.endsWith('-inverse.svg')) {
        const markup = readFileSync(join(root, original, filename.replace('-inverse.svg', '.svg')), 'utf8')
        assert.equal(readFileSync(join(dist, url), 'utf8'), markup.replace('#202020', '#eeeeee'))
      } else {
        assert.deepEqual(readFileSync(join(dist, url)), readFileSync(join(root, original, filename)))
      }
    }
    const clearIcon = language === 'en-US' ? '/clear-dark.svg' : '/clear.svg'
    const clearButton = () => nodes().find(node => node.p && node.c.some(child => child.im?.src.endsWith(clearIcon)))
    const clear = clearButton()
    assert.ok(clear, 'missing clear action')
    app.event(input.id, 'onBlur')
    app.event(clear.c.find(child => child.im?.src.endsWith(clearIcon)).id, 'onPress')
    await waitFor(() => !clearButton() && input.fo && input.v === '')
    assert.ok(visible())
    const save = nodes().find(node => node.p && node.c.some(child => child.im?.src.includes('/bookmark')))
    assert.ok(save, 'missing bookmark action')
    app.event(save.id, 'onPress')
    await waitFor(() => app.tree.modals.length === 1)
    assert.equal(nodes().filter(node => node.in).length, 3)
    assert.equal(input.obscured, true)
    assert.equal(nodes().filter(node => node.in && !node.obscured).length, 2)
    assert.ok([...measured].some(font => font.includes("'Arkive-Rounded'")), 'heading measurement fallback')
    assert.ok(nodes().some(node => node.t?.styles.some(style => style.includes("'Arkive-Rounded'"))), 'heading rendering fallback')
    const accountIcon = name => `/assets/@arkive-nsh/${name}${theme === 'dark' ? '-inverse' : ''}.svg`
    for (const name of ['close', 'mail', 'lock', 'eye']) {
      assert.ok(nodes().some(node => node.im?.src === accountIcon(name)), `missing dialog icon: ${name}`)
    }
    const reveal = nodes().find(node => node.p && node.c.some(child => child.im?.src === accountIcon('eye')))
    app.event(reveal.id, 'onPress')
    await waitFor(() => nodes().some(node => node.im?.src === accountIcon('eye-off')))
    const dismiss = nodes().find(node => node.p && node.c.some(child => child.c?.some(icon => icon.im?.src === accountIcon('close'))))
    assert.ok(dismiss, 'missing dialog close action')
    app.event(dismiss.id, 'onPress')
    await waitFor(() => !app.tree.modals.length)
    assert.equal(nodes().filter(node => node.in).length, 1)
    assert.equal(input.obscured, false)
    app.text(input.id, 'onChangeText', 'Palworld')
    await waitFor(() => app.tree.typed.get(input.id) === 'Palworld')
    const search = () => nodes().find(node => node.in?.ph === placeholder)
    const previousWidth = search().f[2]
    viewport = { width: 430, height: 932 }
    resize()
    await waitFor(() => search()?.f[2] > previousWidth)
    assert.equal(app.tree.typed.get(search().id), 'Palworld')
    assert.equal(search().v, 'Palworld')
    assert.ok(visible())
    const languages = readFileSync(join(root, 'locales/languages.txt'), 'utf8').trim().split(/\r?\n/)
    const languageChoice = locale => nodes().find(node => node.p && node.c.some(child =>
      child.t?.runs.some(([text]) => text === languages[locales.indexOf(locale)])))
    assert.equal(storage.size, 0, 'device defaults must not become preferences')
    const action = label => nodes().find(node => node.p && node.c.some(child => child.t?.runs.some(([text]) => text === label)))
    const press = async locate => {
      await waitFor(locate)
      await app.event(locate().id, 'onPress')
    }
    await press(() => action(labels[20]))
    await waitFor(() => app.tree.modals.length === 1)
    const themeCard = label => nodes().find(node => node.p && node.c.some(child =>
      child.t?.runs.some(([text]) => text.length > 1 && label.startsWith(text))))
    await press(() => themeCard(labels[29]))
    assert.equal(storage.get('arkive.memory.site.interface.theme'), 'light')
    await press(() => themeCard(labels[28]))
    assert.equal(storage.get('arkive.memory.site.interface.theme'), 'auto')
    await press(() => nodes().find(node => node.p && node.c.some(child => child.im?.src.endsWith('/chevron.svg'))))
    const [reset, clearAll, , , , , keep] = labels.slice(55)
    await press(() => action(clearAll))
    await waitFor(() => app.tree.modals.length === 2)
    await press(() => action(keep))
    await waitFor(() => app.tree.modals.length === 1)
    assert.equal(storage.get('arkive.memory.site.interface.theme'), 'auto')
    await press(() => action(reset))
    assert.equal(storage.size, 0)
    await press(() => nodes().find(node => node.p && node.c.some(child => child.c.some(icon => icon.im?.src === accountIcon('close')))))
    await waitFor(() => app.tree.modals.length === 0)
    assert.equal(app.tree.typed.get(search().id), 'Palworld')
    console.log(language, 'simulated settings cancellation and reset passed')
    if (language === 'zh-CN') {
      const mobileLanguage = () => nodes().find(node => node.p && node.c.some(child => child.im?.src.endsWith('/language.svg')))
      app.event(mobileLanguage().id, 'onPress')
      await waitFor(() => languageChoice('zh-TW'))
      assert.ok(search().readonlySearch)
      assert.equal(search().v, 'Palworld')
      let release
      packages.traditional = () => new Promise(resolve => { release = () => resolve(supplemental.traditional) })
      const delayed = app.event(languageChoice('zh-TW').id, 'onPress')
      await delay(0)
      app.event(mobileLanguage().id, 'onPress')
      await waitFor(() => !languageChoice('zh-TW'))
      assert.equal(search().readonlySearch, false)
      release()
      await delayed
      assert.equal(storage.size, 0, 'a closed language picker must not commit a late choice')
      assert.equal(app.tree.typed.get(search().id), 'Palworld')
      assert.ok(visible())
      assert.equal(nodes().filter(node => node.im?.src.endsWith('.webp')).length, 2)
    }
    if (language === 'en-US') {
      const mobileLanguage = () => nodes().find(node => node.p && node.c.some(child => child.im?.src.endsWith('/language-inverse.svg')))
      app.event(mobileLanguage().id, 'onPress')
      await waitFor(() => languageChoice('zh-TW'))
      let release
      packages.traditional = () => new Promise(resolve => { release = () => resolve(supplemental.traditional) })
      const delayed = app.event(languageChoice('zh-TW').id, 'onPress')
      assert.equal(storage.size, 0)
      await app.event(languageChoice('ja-JP').id, 'onPress')
      release()
      await delayed
      const japanese = readFileSync(join(root, 'locales/ja-JP.txt'), 'utf8').split('\n')[0]
      await waitFor(() => nodes().some(node => node.in?.ph === japanese && node.v === 'Palworld'))
      assert.equal(storage.get('arkive.memory.site.interface.language'), 'ja-JP')
      assert.deepEqual(downloads, ['additional'])
      app.event(mobileLanguage().id, 'onPress')
      await waitFor(() => languageChoice('en-US'))
      await app.event(languageChoice('en-US').id, 'onPress')
      await waitFor(() => search()?.v === 'Palworld')
    }
    viewport = { width: 844, height: 390 }
    resize()
    const voyage = () => nodes().filter(node => node.im?.src.startsWith('data:image/svg+xml,'))
    await waitFor(() => voyage().length === 3)
    for (const icon of ['language', 'theme-auto']) {
      const url = `/assets/@arkive-nsh/${icon}-desktop${theme === 'dark' ? '-inverse' : ''}.svg`
      assert.ok(nodes().some(node => node.im?.src === url), `missing landscape action: ${icon}`)
      const source = readFileSync(join(root, 'icons', `${icon}.svg`), 'utf8')
      const markup = source.replace('stroke-width="1.9"', 'stroke-width="1.8"')
      assert.equal(readFileSync(join(dist, url), 'utf8'), theme === 'dark' ? markup.replace('#202020', '#eeeeee') : markup)
    }
    const vectors = voyage().map(node => decodeURIComponent(node.im.src.split(',')[1]))
    assert.equal(vectors.filter(svg => svg.includes("width='844'")).length, 2)
    assert.ok(vectors.some(svg => svg.includes("viewBox='0 0 24 26'")))
    assert.ok(!nodes().some(node => node.im?.src.includes('nsh-key=')))
    assert.equal(app.tree.typed.get(search().id), 'Palworld')
    const other = language === 'en-US' ? 'zh-CN' : 'en-US'
    const backdrop = () => nodes().find(node => node.p && node.motion === 'dropdown-dismiss')
    const languageTrigger = () => nodes().find(node => node.p && node.c.some(child => child.im?.src.includes('/language-desktop')))
    assert.notEqual(languageTrigger().motion, 'catalog-utility')
    app.event(languageTrigger().id, 'onPress')
    await waitFor(() => languageChoice(other) && backdrop())
    app.event(backdrop().id, 'onPress')
    await waitFor(() => !languageChoice(other) && !backdrop())
    assert.equal(app.tree.typed.get(search().id), 'Palworld')
    for (const locale of [other, language]) {
      app.event(languageTrigger().id, 'onPress')
      await waitFor(() => languageChoice(locale))
      measured.clear()
      app.event(languageChoice(locale).id, 'onPress')
      const nextPlaceholder = readFileSync(join(root, 'locales', `${locale}.txt`), 'utf8').split(/\r?\n/)[0]
      const localized = () => nodes().find(node => node.in?.ph === nextPlaceholder)
      await waitFor(localized)
      assert.equal(storage.get('arkive.memory.site.interface.language'), locale)
      assert.equal(localized().v, 'Palworld')
      const activeStack = stackFor(locale)
      assert.ok(activeStack && measured.size && [...measured].every(font => font.includes(activeStack)))
      assert.ok(nodes().flatMap(node => node.t?.styles ?? []).every(style => style.includes(`font-family:${activeStack},`)))
    }
    app.text(search().id, 'onChangeText', 'AION2')
    await waitFor(() => !visible())
    assert.ok(!nodes().some(node => node.im?.src.endsWith('/aion2-icon.webp')))
    const themeTrigger = nodes().find(node => node.p && node.c.some(child => child.im?.src.includes('/theme-auto-desktop')))
    assert.notEqual(themeTrigger.motion, 'catalog-utility')
    app.event(themeTrigger.id, 'onPress')
    const choices = readFileSync(join(root, 'locales', `${language}.txt`), 'utf8').split(/\r?\n/)
    const opposite = theme === 'dark' ? 'light' : 'dark'
    const label = choices[opposite === 'light' ? 29 : 30]
    const option = () => nodes().find(node => node.p && node.c.some(child => child.t?.runs.some(([text]) => text === label)))
    await waitFor(() => option() && backdrop())
    app.event(backdrop().id, 'onPress')
    await waitFor(() => !option() && !backdrop())
    app.event(themeTrigger.id, 'onPress')
    await waitFor(option)
    app.event(option().id, 'onPress')
    await waitFor(() => nodes().some(node => node.im?.src.endsWith(`/wordmark-${opposite}.svg`)))
    assert.equal(storage.get('arkive.memory.site.interface.theme'), opposite)
    assert.deepEqual(errors, [])
    console.log(language, 'simulated catalog passed:', requests.length, 'font registrations,', artwork.length, 'catalog images')
  } finally {
    app.stop()
    assert.equal(resize, undefined)
  }
  const restored = await start({ setData() {} }, adapter, wasmPath, {
    ...host,
    preferences: preferences.create({ ...api, getAppBaseInfo: () => ({ language: language === 'en-US' ? 'zh-CN' : 'en-US' }) }),
  })
  try {
    const nodes = [...restored.tree.nodes.values()]
    assert.ok(nodes.some(node => node.in?.ph === placeholder), 'restored saved language')
    const opposite = language === 'en-US' ? 'light' : 'dark'
    assert.ok(nodes.some(node => node.im?.src.endsWith(`/wordmark-${opposite}.svg`)), 'restored saved theme')
    assert.ok(nodes.some(node => node.im?.src.includes(`/theme-${opposite}-desktop`)), 'restored theme choice')
    assert.deepEqual(errors, [])
    console.log(language, 'simulated cold start restored language and theme')
  } finally {
    restored.stop()
  }
}

for (const failure of ['timeout', 'rejected']) {
  const family = "'Noto Sans TC Thin','PingFang SC','Helvetica Neue',Helvetica,Arial,sans-serif"
  const adapter = await prepare({
    getAppBaseInfo: () => ({ language: 'zh_TW' }),
    loadFontFace: options => options.success(),
  }, fonts, 10, {
    traditional: () => failure === 'timeout' ? new Promise(() => {}) : Promise.reject(new Error('simulated font download failure')),
  })
  const text = ['t', 1, { styles: [family] }]
  adapter.apply([text])
  assert.equal(adapter.measure(family), text[2].styles[0])
  assert.ok(text[2].styles[0].startsWith("'PingFang SC'"))
  console.log(failure, 'simulated supplemental package fallback passed')
}

for (const failure of ['timeout', 'rejected']) {
  const late = []
  const fallback = await prepare({
    getAppBaseInfo: () => ({ language: 'en' }),
    loadFontFace(options) {
      if (failure === 'rejected') options.fail('simulated rejection')
      else late.push(options.success)
    },
  }, fonts, 10)
  for (const success of late) success()
  const family = "'Noto Sans SC Thin','PingFang SC','Helvetica Neue',Helvetica,Arial,sans-serif"
  const operation = ['in', 1, { css: family }]
  fallback.apply([operation])
  assert.equal(fallback.measure(family), operation[2].css)
  assert.ok(operation[2].css.startsWith("'PingFang SC'"))
  console.log(failure, 'simulated fallback passed')
}

console.log(widths ? 'Measured font replay' : 'Approximate fixed-width replay', 'cover bounds differing from React:', cropDifferences.length, 'of 20')
if (process.argv.includes('--compare')) assert.deepEqual(cropDifferences, [])
