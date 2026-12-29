import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export async function simulateLayout(page, dist, fonts, bytes, viewports) {
  const names = ['preferences', 'fonts', 'tree', 'canvas', 'viewport', 'nsh-mp']
  const modules = names.map(name => [name, readFileSync(join(dist, 'nsh', `${name}.js`), 'utf8')])
  const measurements = await page.evaluate(async ({ modules, fonts, wasm, viewports }) => {
    const loaded = new Map()
    for (const [name, source] of modules) {
      const unit = {}
      new Function('require', 'module', source)(path => loaded.get(path), unit)
      loaded.set(`./${name}.js`, unit.exports)
    }
    const context = document.createElement('canvas').getContext('2d')
    const errors = []
    const widths = new Map()
    const api = {
      getAppBaseInfo: () => ({ language: 'en' }),
      loadFontFace({ family, source, desc, success, fail }) {
        const face = new FontFace(family, source, desc)
        document.fonts.add(face)
        face.load().then(success, error => {
          errors.push(error.message)
          fail(error)
        })
      },
    }
    const adapter = await loaded.get('./fonts.js').prepare(api, fonts)
    let viewport = viewports[0]
    let resize
    const host = {
      preferences: loaded.get('./preferences.js').create(api),
      instantiate: (_, imports) => WebAssembly.instantiate(Uint8Array.from(atob(wasm), char => char.charCodeAt(0)), imports),
      device: () => ({ ...viewport, pixelRatio: devicePixelRatio, dark: false, os: 'ios' }),
      now: () => performance.now(),
      onResize(callback) { resize = callback },
      onThemeChange() {},
      setTimeout: window.setTimeout.bind(window),
      clearTimeout: window.clearTimeout.bind(window),
      measure(font, text) {
        context.font = font
        if (!font.includes('Arkive-')) errors.push(`Unexpected fallback: ${font}`)
        const width = context.measureText(text).width
        widths.set(JSON.stringify([font, text]), width)
        return width
      },
      log(level, text) { if (level <= 2) errors.push(text) },
      error: text => errors.push(text),
    }
    const app = await loaded.get('./nsh-mp.js').start({ setData() {} }, adapter, '', host)
    try {
      const layouts = []
      for (viewport of viewports) {
        resize()
        await new Promise(requestAnimationFrame)
        const nodes = [...app.tree.nodes.values()]
        const cards = {}
        for (const image of nodes) {
          if (!image.im || image.f[2] < 100 || !/\.(jpg|webp)$/.test(image.im.src)) continue
          const frame = nodes.find(item => item.c.includes(image))
          const origin = [0, 0]
          for (let parent = frame; parent; parent = nodes.find(item => item.c.includes(parent))) {
            origin[0] += parent.f[0]
            origin[1] += parent.f[1]
          }
          cards[image.im.src.split('/').at(-1)] = [...origin, ...frame.f.slice(2), ...image.f]
        }
        layouts.push(cards)
      }
      return { layouts, errors, widths: [...widths] }
    } finally {
      app.stop()
    }
  }, { modules, fonts, wasm: bytes.toString('base64'), viewports })
  assert.deepEqual(measurements.errors, [])
  return { layouts: measurements.layouts, widths: new Map(measurements.widths) }
}
