import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { brotliDecompressSync } from 'node:zlib'

const root = resolve(import.meta.dirname, '../../nsh')
const dist = join(root, 'dist')
const require = createRequire(import.meta.url)
const hooks = registerHooks({
  load(url, context, next) {
    return next(url, url.startsWith(pathToFileURL(dist + '/').href) ? { ...context, format: 'commonjs' } : context)
  },
})
const { prepare } = require(join(dist, 'nsh/fonts.js'))
const fonts = require(join(dist, 'nsh/subsets.js'))
const { start } = require(join(dist, 'nsh/nsh-mp.js'))
let definition
globalThis.Page = page => { definition = page }
require(join(dist, 'pages/index/index.js'))
delete globalThis.Page
hooks.deregister()
const compressed = readFileSync(join(dist, 'nsh/app.wasm.br'))
const bytes = brotliDecompressSync(compressed)
const module = new WebAssembly.Module(bytes)
const source = resolve(root, `../apps/meta/public/fonts/noto-sans/${fonts.version}/files`)
assert.deepEqual(Buffer.from(fonts.rounded, 'base64'), readFileSync(resolve(root, '../packages/map-shell/src/assets/resource-han-rounded-titles.woff2')))
for (const [id, base64] of Object.entries(fonts.data)) {
  assert.deepEqual(Buffer.from(base64, 'base64'), readFileSync(join(source, `noto-sans-sc-${id}-wght-normal.woff2`)))
}
console.log('WASM bytes (compressed, raw):', compressed.length, bytes.length)

const requestsOnUnload = []
let canvasCreated = false
globalThis.wx = {
  getAppBaseInfo: () => ({ language: 'en' }),
  loadFontFace: options => requestsOnUnload.push(options),
  createOffscreenCanvas() { canvasCreated = true },
}
const closedPage = { ...definition }
closedPage.onLoad({})
assert.ok(requestsOnUnload.length)
closedPage.onUnload()
for (const request of requestsOnUnload) request.success()
await delay(0)
assert.equal(canvasCreated, false, 'page unloaded during font loading must not launch the engine')
delete globalThis.wx

for (const language of ['zh-CN', 'en-US']) {
  const [placeholder] = readFileSync(join(root, 'locales', `${language}.txt`), 'utf8').split(/\r?\n/)
  const records = readFileSync(join(root, 'locales', `${language}.tsv`), 'utf8').trim().split(/\r?\n/).slice(1)
  const title = records.find(row => row.startsWith('palworld\t')).split('\t')[2]
  const requests = []
  const api = { getAppBaseInfo: () => ({ language }), loadFontFace: options => requests.push(options) }
  let ready = false
  const pending = prepare(api, fonts).then(result => { ready = true; return result })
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
  const measured = new Set()
  const errors = []
  let viewport = { width: 390, height: 844 }
  let resize
  const host = {
    instantiate: (_, imports) => WebAssembly.instantiate(module, imports),
    device: () => ({ ...viewport, pixelRatio: 2, dark: language === 'en-US', os: 'ios' }),
    onThemeChange: () => () => {},
    onResize(callback) {
      resize = callback
      return () => { resize = undefined }
    },
    now: () => performance.now(), setTimeout, clearTimeout,
    error: message => errors.push(message),
    log: (level, message) => { if (level <= 2) errors.push(message) },
    measure(font, text) { measured.add(font); return text.length * 9 },
  }
  const app = await start({ setData() {} }, adapter, host)
  try {
    const nodes = () => [...app.tree.nodes.values()]
    const visible = () => nodes().some(node => node.t?.runs.some(([text]) => text === title))
    const waitFor = async check => {
      for (let attempt = 0; attempt < 100 && !check(); attempt++) await delay(10)
      assert.ok(check(), 'expected a catalog transition')
    }
    await waitFor(visible)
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
    const stack = [...new Set(requests.filter(request => request.desc.weight !== '700').map(request => `'${request.family}'`))].join(',')
    assert.ok(stack && measured.size && [...measured].every(font => font.includes(stack)))
    const styles = nodes().flatMap(node => node.t?.styles ?? []).concat(input.in.css)
    for (const style of styles) {
      assert.ok(style.includes(`font-family:${stack},`))
      const weight = style.match(/font-weight:(\d+)/)[1]
      assert.ok(requests.some(request => request.desc.weight === weight))
    }
    app.event(input.id, 'onFocus')
    app.text(input.id, 'onChangeText', 'AION2')
    await waitFor(() => !visible())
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
    app.event(clear.id, 'onPress')
    await waitFor(() => !clearButton() && input.fo && input.v === '')
    assert.ok(visible())
    const save = nodes().find(node => node.p && node.c.some(child => child.im?.src.includes('/bookmark')))
    assert.ok(save, 'missing bookmark action')
    app.event(save.id, 'onPress')
    await waitFor(() => app.tree.modals.length === 1)
    assert.equal(nodes().filter(node => node.in).length, 3)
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
    app.text(input.id, 'onChangeText', 'Palworld')
    await waitFor(() => app.tree.typed.get(input.id) === 'Palworld')
    const search = () => nodes().find(node => node.in?.ph === placeholder)
    const previousWidth = search().f[2]
    viewport = { width: 430, height: 932 }
    resize()
    await waitFor(() => search()?.f[2] > previousWidth)
    assert.equal(app.tree.typed.get(search().id), 'Palworld')
    assert.ok(visible())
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
    app.text(search().id, 'onChangeText', 'AION2')
    await waitFor(() => !visible())
    assert.ok(!nodes().some(node => node.im?.src.endsWith('/aion2-icon.webp')))
    assert.deepEqual(errors, [])
    console.log(language, 'simulated catalog passed:', requests.length, 'font registrations,', artwork.length, 'catalog images')
  } finally {
    app.stop()
    assert.equal(resize, undefined)
  }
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
