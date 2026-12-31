import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { categoryFrames } from './category-frames.mjs'
import { mobileFrames } from './mobile-frames.mjs'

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
      const categories = ['All', 'MMORPG'].map(label => {
        const title = [...app.tree.nodes.values()].find(node => node.t?.runs[0]?.[0] === label)
        return app.tree.nodes.get(app.tree.parents.get(title.id))
      })
      const snapshot = () => categories.map(node => ({
        style: node.s,
        labels: node.c.map(child => [child.s, child.t.styles[0], child.t.runs[0][0]]),
      }))
      const initial = snapshot()
      app.event(categories[1].id, 'onPress')
      await new Promise(requestAnimationFrame)
      return { layouts, errors, widths: [...widths], categories: [initial, snapshot()] }
    } finally {
      app.stop()
    }
  }, { modules, fonts, wasm: bytes.toString('base64'), viewports })
  assert.deepEqual(measurements.errors, [])
  return { layouts: measurements.layouts, widths: new Map(measurements.widths), categories: measurements.categories }
}

export async function compareCategoryMotion(simulation, reference, states) {
  const buttons = reference.locator('.catalog-categories button')
  const colors = frames => frames.map(pair => pair.map(([, ...values]) => values))
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const reduced = reducedMotion === 'reduce'
    await reference.emulateMedia({ reducedMotion })
    await simulation.emulateMedia({ reducedMotion })
    for (const [step, index] of [0, 1, 0].entries()) {
      await simulation.evaluate(state => {
        state.forEach(({ style, labels }, position) => {
          let button = document.body.children[position]
          if (!button) {
            button = document.createElement('div')
            button.className = 'n'
            button.innerHTML = '<div class="n"><span class="line"></span></div>'.repeat(labels.length)
            document.body.append(button)
          }
          button.style.cssText = style
          labels.forEach(([container, ink, text], offset) => {
            const label = button.children[offset]
            label.style.cssText = container
            label.firstChild.style.cssText = ink
            label.firstChild.textContent = text
          })
        })
        document.body.getBoundingClientRect()
      }, states[index])
      if (step === 0) continue
      const actual = await categoryFrames(simulation.locator('body > .n'), reduced)
      await buttons.nth(index).click()
      await buttons.nth(index).and(reference.locator('[aria-pressed=true]')).waitFor()
      const expected = await categoryFrames(buttons, reduced)
      assert.deepEqual(colors(actual), colors(expected))
    }
  }
}

export async function compareMenuMotion(simulation, reference, states) {
  const menu = reference.locator('.home-round').last()
  const trigger = simulation.locator('.catalog-utility')
  await simulation.evaluate(() => {
    document.body.innerHTML = '<div class="n catalog-utility"><div class="n"></div></div>'
  })
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const reduced = reducedMotion === 'reduce'
    await reference.emulateMedia({ reducedMotion })
    await simulation.emulateMedia({ reducedMotion })
    for (const [index, state] of states.entries()) {
      await trigger.evaluate((node, { button, icon, panel }) => {
        node.style.cssText = button
        node.firstChild.style.cssText = icon
        document.querySelector('.mobile-sheet')?.remove()
        if (panel) {
          const sheet = document.createElement('div')
          sheet.className = 'n mobile-sheet'
          sheet.style.cssText = panel.style
          sheet.style.width = `${panel.width}px`
          sheet.style.height = `${panel.height}px`
          document.body.append(sheet)
        }
        node.getBoundingClientRect()
      }, state)
      if (index === 0) {
        await trigger.evaluate(node => Promise.all(node.getAnimations({ subtree: true }).map(item => item.finished)))
        continue
      }
      const phase = state.panel ? 'open' : 'exit'
      const actual = await mobileFrames(trigger, phase, reduced, true)
      if (state.panel) await menu.click()
      else await reference.keyboard.press('Escape')
      await reference.locator('.home-sheet').waitFor({ state: state.panel ? 'visible' : 'detached', timeout: 2000 })
      assert.deepEqual(actual, await mobileFrames(menu, phase, reduced, true))
    }
  }
}
