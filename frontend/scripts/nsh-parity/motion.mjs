import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { categoryFrames } from './category-frames.mjs'
import { mobileFrames } from './mobile-frames.mjs'
import { openCatalog, settleReference, verifyReactSource } from './catalog-reference.mjs'

const { react } = JSON.parse(readFileSync(new URL('coverage.json', import.meta.url)))
const { clock, timezone } = JSON.parse(readFileSync(new URL('cases.json', import.meta.url)))
verifyReactSource(react)

async function cursor(locator) {
  return locator.evaluate(node => {
    const rect = node.getBoundingClientRect()
    const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
    if (!node.contains(target)) throw new Error('pointer intercepted')
    return getComputedStyle(target).cursor
  })
}

async function tab(page, target) {
  await page.keyboard.press('Tab')
  assert.ok(await target.evaluate(node => node === document.activeElement))
  return target.evaluate(async node => {
    const start = performance.now()
    do {
      await new Promise(requestAnimationFrame)
      if (node !== document.activeElement) throw new Error('Tab focus left the control')
      if (performance.now() - start > 1500) throw new Error('Tab focus did not settle')
    } while (node.getAnimations().some(animation => animation.playState === 'running'))
    const style = getComputedStyle(node)
    return [style.outline, style.outlineOffset]
  })
}

async function focusHalo(control, reduced) {
  return control.evaluate(async (node, reduced) => {
    if (node !== document.activeElement) throw new Error('Unexpected keyboard focus order')
    await new Promise(requestAnimationFrame)
    const shadow = node.getAnimations().find(animation => animation.transitionProperty === 'box-shadow')
    const snapshot = () => {
      const style = getComputedStyle(node)
      const layers = style.boxShadow.split(/, (?=[a-z])/)
      const radius = Math.min(parseFloat(style.borderRadius), node.getBoundingClientRect().height / 2)
      return [radius, node.tagName === 'INPUT' ? style.border : null,
        layers.filter(layer => !layer.startsWith('rgba(0, 0, 0, 0)') && layer !== 'none')]
    }
    if (reduced) {
      if (shadow && shadow.effect.getTiming().duration > 0.01) throw new Error('Focus motion was not reduced')
      await shadow?.finished
      return snapshot()
    }
    if (!shadow) throw new Error('Missing focus animation')
    const { duration, easing } = shadow.effect.getTiming()
    shadow.pause()
    const frames = [45, 90, 135, 180].map(time => {
      shadow.currentTime = time
      return snapshot()
    })
    shadow.finish()
    return { duration, easing, frames }
  }, reduced)
}

async function dropdownHover(page, trigger, reduced) {
  const sample = times => trigger.evaluate(async (button, { times, reduced }) => {
    await new Promise(requestAnimationFrame)
    const snapshot = () => [getComputedStyle(button).backgroundColor, getComputedStyle(button.firstElementChild).transform]
    if (reduced) {
      for (let frame = 0; frame < 5; frame++) {
        const pending = button.getAnimations({ subtree: true })
        if (!pending.length) return [snapshot()]
        if (pending.some(item => item.effect.getTiming().duration > 0.01)) throw new Error('Dropdown hover was not reduced')
        await new Promise(requestAnimationFrame)
      }
      throw new Error('Dropdown hover did not settle')
    }
    const effects = button.getAnimations({ subtree: true })
    const timing = effects.map(item => {
      item.pause()
      const { duration, easing } = item.effect.getTiming()
      return [item.transitionProperty, duration, easing]
    }).sort()
    const frames = times.map(time => {
      for (const item of effects) item.currentTime = time
      return snapshot()
    })
    return { timing, frames }
  }, { times, reduced })
  await trigger.hover()
  const enter = await sample([0, 30, 60, 90])
  await page.mouse.move(0, 0)
  const exit = await sample([0, 30, 60, 90, 120, 150, 180, 210, 240])
  await trigger.evaluate(button => button.getAnimations({ subtree: true }).forEach(item => item.finish()))
  return { enter, exit }
}

async function dropdown(page, name, reduced) {
  const trigger = page.getByRole('button', { name, exact: true })
  const menu = page.getByRole('menu', { name, exact: true })
  const first = menu.getByRole('menuitem').first()
  const hover = await dropdownHover(page, trigger, reduced)
  await trigger.focus({ timeout: 2000 })
  const ring = await focusHalo(trigger, reduced)
  await menu.waitFor({ timeout: 2000 })
  await page.keyboard.press('ArrowDown')
  await first.and(page.locator(':focus')).waitFor({ timeout: 2000 })
  const highlight = row => row.evaluate(async (node, reduced) => {
    await new Promise(requestAnimationFrame)
    const effects = node.getAnimations()
    const snapshot = () => {
      const style = getComputedStyle(node)
      const ring = style.boxShadow.split(/, (?=[a-z])/).find(layer => layer.endsWith(' inset'))
      return [style.backgroundColor, ring]
    }
    if (reduced) {
      if (effects.some(item => item.effect.getTiming().duration > 0.01)) throw new Error('Menu motion was not reduced')
      await Promise.all(effects.map(item => item.finished))
      return [snapshot()]
    }
    const timing = effects.map(item => {
      item.pause()
      const { duration, easing } = item.effect.getTiming()
      return [item.transitionProperty, duration, easing]
    }).sort()
    const frames = [0, 45, 90, 135, 180].map(time => {
      for (const item of effects) item.currentTime = time
      return snapshot()
    })
    for (const item of effects) item.finish()
    return { timing, frames }
  }, reduced)
  const initial = await highlight(first)
  const second = menu.getByRole('menuitem').nth(1)
  await page.keyboard.press('Tab')
  await second.and(page.locator(':focus')).waitFor({ timeout: 2000 })
  const moved = await highlight(second)
  const cursors = [await cursor(trigger), await cursor(first), await cursor(second)]
  await page.keyboard.press('Escape')
  await trigger.and(page.locator(':focus')).waitFor({ timeout: 2000 })
  assert.ok(await menu.isVisible())
  await trigger.hover()
  const appearance = () => trigger.evaluate(async button => {
    await new Promise(requestAnimationFrame)
    await Promise.all(button.getAnimations({ subtree: true }).map(item => item.finished))
    return [getComputedStyle(button).backgroundColor, getComputedStyle(button.firstElementChild).transform]
  })
  const expanded = await appearance()
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden', timeout: 2000 })
  assert.ok(await page.evaluate(() => document.activeElement === document.body))
  const dismissed = await appearance()
  assert.deepEqual(dismissed, expanded, `${name} lost hover after Escape`)
  await page.mouse.move(0, 0)
  const idle = await appearance()
  assert.notDeepEqual(idle, dismissed)
  return { initial, moved, cursors, ring, hover, dismissed, idle }
}

async function sample(trigger, target, axis, milliseconds, reduced) {
  const initial = await target.boundingBox()
  await trigger.hover({ force: true })
  const samples = await target.evaluate(async (node, [axis, duration]) => {
    const start = performance.now()
    const frames = []
    do {
      await new Promise(requestAnimationFrame)
      frames.push(node.getBoundingClientRect()[axis])
    } while (performance.now() - start < duration + 80)
    return frames
  }, [axis, milliseconds])
  const final = await target.boundingBox()
  assert.ok(final.width > 0 && final.height > 0 && final[axis] > initial[axis])
  assert.equal(samples.some(value => value > initial[axis] && value < final[axis]), !reduced, `${axis}: intermediate frame`)
  assert.equal(samples.some(value => value > final[axis]), !reduced, `${axis}: overshoot`)
  return { initial, final }
}

async function submitMotion(page, submit, reduced) {
  const sample = times => submit.evaluate(async (node, { times, reduced }) => {
    await new Promise(requestAnimationFrame)
    const arrow = node.firstElementChild
    const animations = node.getAnimations({ subtree: true })
    const snapshot = () => {
      const style = getComputedStyle(node)
      return [style.transform, style.boxShadow, getComputedStyle(arrow).transform]
    }
    if (reduced) {
      if (animations.some(item => item.effect.getTiming().duration > 0.01)) throw new Error('Search motion was not reduced')
      await Promise.all(animations.map(item => item.finished))
      return [snapshot()]
    }
    const timing = animations.map(item => {
      item.pause()
      const { duration, easing } = item.effect.getTiming()
      return [item.effect.target === arrow ? 'arrow' : item.transitionProperty, duration, easing]
    }).sort()
    const frames = times.map(time => {
      for (const item of animations) item.currentTime = time
      return snapshot()
    })
    return { timing, frames }
  }, { times, reduced })
  await submit.hover()
  const enter = await sample([0, 50, 100])
  if (!reduced) assert.deepEqual(enter.timing.map(([target, duration]) => [target, duration]),
    [['arrow', 350], ['box-shadow', 350], ['transform', 350]])
  await page.mouse.move(0, 0)
  const exit = await sample([0, 50, 100, 150, 200, 300, 350])
  await submit.evaluate(node => node.getAnimations({ subtree: true }).forEach(item => item.finish()))
  return { enter, exit }
}

async function selectCategory(page, categories, index, reduced) {
  const target = categories.nth(index)
  await target.hover()
  await page.mouse.down()
  const pressed = await target.evaluate(node => [node.matches(':active'), node.getAttribute('aria-pressed'),
    getComputedStyle(node).backgroundColor, getComputedStyle(node).transform])
  await page.mouse.up()
  assert.deepEqual(pressed.slice(0, 2), [true, 'false'])
  await target.and(page.locator('[aria-pressed=true]')).waitFor({ timeout: 2000 })
  const selection = await categoryFrames(categories, reduced)
  return { pressed, selection }
}

async function keyboardNavigation(page, links, reduced) {
  const routes = await links.evaluateAll(nodes => nodes.map(node => node.href))
  assert.equal(routes.length, 4)
  await links.nth(1).focus()
  await page.keyboard.press('Tab')
  const frames = await links.nth(2).evaluate(async (target, reduced) => {
    if (target !== document.activeElement) throw new Error('Tab skipped the tool library')
    const indicator = document.querySelector('[data-testid=nav-indicator]')
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    const movement = indicator.getAnimations()
    const color = target.getAnimations({ subtree: true }).filter(animation => animation.transitionProperty === 'color')
    const animations = [...movement, ...color]
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const label = target.querySelector('.nsh-run') ?? target
    const snapshot = () => {
      const rect = indicator.getBoundingClientRect()
      canvas.clearRect(0, 0, 1, 1)
      canvas.fillStyle = getComputedStyle(label).color
      canvas.fillRect(0, 0, 1, 1)
      return [rect.x, rect.width, ...canvas.getImageData(0, 0, 1, 1).data]
    }
    if (reduced) {
      if (animations.some(animation => animation.effect.getTiming().duration > 0.01)) throw new Error('Focus motion was not reduced')
      await Promise.all(animations.map(animation => animation.finished))
      return [snapshot()]
    }
    if (!movement.length || !color.length) throw new Error('Missing focus animation')
    const timing = animations.map(animation => animation.effect.getTiming())
    const samples = [0, 45, 90, 180, 300, 450].map(time => {
      for (const animation of animations) {
        animation.pause()
        animation.currentTime = time
      }
      return snapshot()
    })
    for (const animation of animations) animation.finish()
    return { samples, curves: [...new Set(timing.map(({ duration, easing }) => `${duration}:${easing}`))] }
  }, reduced)
  await page.keyboard.press('Enter')
  await page.waitForURL(routes[2], { timeout: 3000 })
  return { routes, frames }
}

async function iconHover(page, control, reduced) {
  const colors = []
  for (const enter of [true, false]) {
    if (enter) await control.hover()
    else await page.mouse.move(0, 0)
    colors.push(await control.evaluate(async (node, reduced) => {
      await new Promise(requestAnimationFrame)
      const path = node.querySelector('svg path')
      const stroke = () => getComputedStyle(path).stroke
      const transitions = node.getAnimations({ subtree: true }).filter(animation => animation.transitionProperty === 'color')
      if (reduced) {
        if (transitions.some(animation => animation.effect.getTiming().duration > 0.01)) throw new Error('Icon motion was not reduced')
        await Promise.all(transitions.map(animation => animation.finished))
        await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)
        return stroke()
      }
      if (!transitions.length) throw new Error('Missing icon color transition')
      const { duration, easing } = transitions[0].effect.getTiming()
      for (const animation of transitions) animation.pause()
      const frames = [0, 45, 90, 135, 180].map(time => {
        for (const animation of transitions) animation.currentTime = time
        return stroke()
      })
      for (const animation of transitions) animation.finish()
      if (new Set(frames).size < 3) throw new Error('Missing intermediate icon colors')
      return { duration, easing, frames }
    }, reduced))
  }
  if (reduced) assert.notEqual(colors[0], colors[1])
  return colors
}

async function dialogFocus(page, bookmark, reference, reduced) {
  await bookmark.click()
  const panel = page.locator(reference ? '[role=dialog]' : '[data-testid=account-dialog]').last()
  const close = panel.getByRole('button', { name: 'Close', exact: true })
  await close.and(page.locator(':focus')).waitFor({ timeout: 3000 })
  await page.mouse.move(0, 0)
  const reveal = panel.getByRole('button', { name: 'Show password' })
  const inputs = panel.locator('input')
  const controls = [inputs.first(), inputs.last(), reveal]
  const cursors = await Promise.all([close, ...controls].map(cursor))
  const hover = [await iconHover(page, close, reduced), await iconHover(page, reveal, reduced)]
  const rings = []
  for (const control of controls) {
    await page.keyboard.press('Tab')
    rings.push(await focusHalo(control, reduced))
  }
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden', timeout: 3000 })
  await bookmark.click()
  await close.and(page.locator(':focus')).waitFor({ timeout: 3000 })
  for (const [index, name] of ['Email', 'Password'].entries()) {
    const label = panel.getByText(name, { exact: true })
    await label.click()
    await inputs.nth(index).and(page.locator(':focus')).waitFor({ timeout: 2000 })
    cursors.push(await cursor(label))
  }
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden', timeout: 3000 })
  return { cursors, rings, hover }
}

async function cardFocus(cover, reference, reduced) {
  return cover.evaluate(async (node, { reference, reduced }) => {
    await new Promise(requestAnimationFrame)
    const card = node.closest(reference ? 'article' : '[data-testid=catalog-grid] > *')
    const icon = card.querySelector(reference ? '.catalog-bookmark svg' : '[data-testid=catalog-bookmark] svg')
    const summary = card.querySelector(reference ? '.catalog-game-copy small' : '[data-testid=catalog-summary] .nsh-run')
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const rgba = color => {
      canvas.fillStyle = color
      canvas.fillRect(0, 0, 1, 1)
      return [...canvas.getImageData(0, 0, 1, 1).data]
    }
    const tint = card.getAnimations().find(animation => animation.transitionProperty === 'background-color')
    if (reduced) {
      for (let frame = 0; frame < 3; frame++) {
        const animations = card.getAnimations({ subtree: true })
        if (animations.some(animation => animation.effect.getTiming().duration > 0.01)) throw new Error('Card motion was not reduced')
        await new Promise(requestAnimationFrame)
      }
    }
    const result = [rgba(getComputedStyle(icon).stroke), rgba(getComputedStyle(summary).color)]
    if (!tint || reduced) return [...result, getComputedStyle(card).backgroundColor]
    const { duration, easing } = tint.effect.getTiming()
    tint.pause()
    const frames = [0, 50, 100, 150, 200, 300].map(time => {
      tint.currentTime = time
      return getComputedStyle(card).backgroundColor
    })
    tint.finish()
    const curve = easing === 'ease' ? 'cubic-bezier(0.25, 0.1, 0.25, 1)' : easing
    return [...result, { duration, easing: curve, frames }]
  }, { reference, reduced })
}

async function cardMotion(page, cover, reference, reduced) {
  const sample = times => cover.evaluate(async (node, { reference, reduced, times }) => {
    await new Promise(requestAnimationFrame)
    const card = node.closest(reference ? 'article' : '[data-testid=catalog-grid] > *')
    const glass = reference ? node.querySelector('.catalog-game-glass') : node
    const animations = card.getAnimations({ subtree: true })
    const snapshot = () => {
      const style = getComputedStyle(glass, reference ? null : '::after')
      return [getComputedStyle(card).backgroundColor, style.opacity, style.transform]
    }
    if (reduced) {
      if (animations.some(animation => animation.effect.getTiming().duration > 0.01)) throw new Error('Card motion was not reduced')
      await new Promise(requestAnimationFrame)
      const first = snapshot()
      await new Promise(requestAnimationFrame)
      return [first, snapshot()]
    }
    const durations = Object.fromEntries(animations.map(animation => [animation.transitionProperty, animation.effect.getTiming().duration]))
    const frames = times.map(time => {
      for (const animation of animations) {
        animation.pause()
        animation.currentTime = time
      }
      return snapshot()
    })
    return { durations, frames }
  }, { reference, reduced, times })
  await cover.hover()
  const enter = await sample([0, 50, 100])
  await page.mouse.move(0, 0)
  const reverse = await sample([0, 50, 100, 200, 400])
  await cover.hover()
  const full = await sample([0, 150, 200, 300, 375, 750])
  if (!reduced) assert.deepEqual(full.durations, { 'background-color': 300, opacity: 200, transform: 750 })
  await page.mouse.move(0, 0)
  return { enter, reverse, full }
}

async function searchFocus(browser, reference, hasTouch) {
  const viewport = { width: hasTouch ? 390 : 1440, height: 844 }
  const page = await browser.newPage({ viewport, hasTouch, locale: 'en-US', timezoneId: timezone, serviceWorkers: 'block' })
  try {
    if (reference) {
      await openCatalog(page, clock, link => link.click())
      await settleReference(page, viewport, true)
    } else {
      await page.goto('http://127.0.0.1:15192/')
      await page.getByTestId('catalog-grid').waitFor()
    }
    const field = page.locator(reference ? '.catalog-search' : '[data-testid=catalog-search-control]')
    const input = field.locator('input')
    const submit = field.getByRole('button', { name: 'Search', exact: true })
    const clear = field.getByRole('button', { name: 'Clear search', exact: true })
    const categories = page.locator(reference ? '.catalog-categories button' : '[data-testid=catalog-categories] [role=button]')
    const press = control => hasTouch ? control.tap() : control.click()
    const steps = []
    const record = async control => {
      assert.ok(await control.evaluate(node => node === document.activeElement))
      steps.push([await input.inputValue(), await field.evaluate(node => {
        const style = getComputedStyle(node)
        return style.outlineStyle === 'none' ? null : [style.outline, style.outlineOffset]
      })])
    }
    await input.fill('Palworld')
    await input.press('Enter')
    await record(input)
    if (!hasTouch) {
      steps.push([await cursor(clear), await tab(page, clear)])
      await record(clear)
      await input.focus()
    }
    await press(submit)
    await record(submit)
    await page.keyboard.press('Tab')
    await record(categories.first())
    await input.focus()
    await press(categories.nth(1))
    await record(categories.nth(1))
    await press(clear)
    await record(input)
    return steps
  } finally {
    await page.close()
  }
}

async function brandFocus(brand, reduced) {
  await brand.focus()
  const fade = await brand.evaluate(async (node, reduced) => {
    if (!node.matches(':focus-visible')) throw new Error('Wordmark has no keyboard focus')
    const ring = () => getComputedStyle(node).boxShadow.split(/, (?=[a-z])/).filter(layer => layer.includes('0px 0px 0px 2px'))
    const mark = node.firstElementChild
    const opacity = () => getComputedStyle(mark).opacity
    const animation = () => mark.getAnimations().find(item => item.transitionProperty === 'opacity')
    await new Promise(requestAnimationFrame)
    if (reduced) {
      const effects = node.getAnimations({ subtree: true })
      if (effects.some(item => item.effect.getTiming().duration > 0.01)) throw new Error('Wordmark motion was not reduced')
      await Promise.all(effects.map(item => item.finished))
      return { ring: ring(), frames: [opacity()] }
    }
    const focused = ring()
    const entry = animation()
    const { duration, easing } = entry.effect.getTiming()
    entry.pause()
    const frames = [0, 20, 45].map(time => {
      entry.currentTime = time
      return opacity()
    })
    node.blur()
    await new Promise(requestAnimationFrame)
    const exit = animation()
    if (!exit || exit === entry) throw new Error('Missing reversed wordmark transition')
    exit.pause()
    const reverse = exit.effect.getTiming().duration
    for (const time of [0, reverse / 2, reverse]) {
      exit.currentTime = time
      frames.push(opacity())
    }
    exit.finish()
    return { ring: focused, duration, easing, reverse, frames }
  }, reduced)
  if (reduced) await brand.blur()
  assert.equal(await brand.evaluate(async node => {
    await new Promise(requestAnimationFrame)
    await Promise.all(node.getAnimations().map(item => item.finished))
    return getComputedStyle(node).boxShadow.includes('0px 0px 0px 2px')
  }), false)
  return fade
}

async function mobileHeader(page, reference, reduced) {
  const brand = page.getByTestId('mobile-brand-link')
  const actions = page.locator(reference ? '.home-round' : '[data-testid=catalog-utility]')
  const language = actions.first()
  const pointers = []
  for (const control of [brand, actions.first(), actions.nth(1), actions.last()]) pointers.push(await cursor(control))
  await page.keyboard.press('Tab')
  const fade = await brandFocus(brand, reduced)
  const outline = await tab(page, language)
  await language.hover()
  await page.mouse.down()
  const sample = phase => mobileFrames(language, phase, reduced)
  const pressed = await sample('press')
  await page.mouse.up()
  const sheet = page.locator(reference ? '.home-sheet' : '[data-testid=mobile-sheet]')
  await sheet.waitFor({ timeout: 2000 })
  const opened = await sample('open')
  pointers.push(await cursor(sheet.locator('button,[role=button]').first()))
  await page.keyboard.press('Escape')
  await language.and(page.locator(':focus')).waitFor({ timeout: 2000 })
  await sheet.waitFor({ state: 'detached', timeout: 2000 })
  const closed = await sample('exit')
  await page.keyboard.press('Enter')
  await sheet.waitFor({ timeout: 2000 })
  const interrupted = await sample('interrupt')
  await page.keyboard.press('Escape')
  await sheet.waitFor({ state: 'detached', timeout: 2000 })
  await language.and(page.locator(':focus')).waitFor({ timeout: 2000 })
  const reversed = await sample('exit')
  const menu = actions.last()
  await menu.click()
  await sheet.waitFor({ timeout: 2000 })
  const menuOpen = await mobileFrames(menu, 'open', reduced)
  const links = sheet.locator('a[href]')
  await links.first().and(page.locator(':focus')).waitFor({ timeout: 2000 })
  await sheet.evaluate(async node => Promise.all(node.getAnimations().map(item => item.finished)))
  const routes = await links.evaluateAll(nodes => nodes.map(node => [node.innerText, node.href]))
  assert.equal(routes.length, 4)
  await page.keyboard.press('Shift+Tab')
  const login = sheet.getByRole('button', { name: 'Sign in / Sign up' })
  await login.and(page.locator(':focus')).waitFor({ timeout: 2000 })
  const outlines = []
  for (const link of await links.all()) {
    outlines.push(await tab(page, link))
    pointers.push(await cursor(link))
  }
  await page.keyboard.press('Escape')
  await menu.and(page.locator(':focus')).waitFor({ timeout: 2000 })
  await sheet.waitFor({ state: 'detached', timeout: 2000 })
  const menuExit = await mobileFrames(menu, 'exit', reduced)
  await page.keyboard.press('Enter')
  await links.first().and(page.locator(':focus')).waitFor({ timeout: 2000 })
  await tab(page, links.nth(1))
  await tab(page, links.nth(2))
  await page.keyboard.press('Enter')
  await page.waitForURL(routes[2][1], { timeout: 3000 })
  return { pointers, fade, outline, pressed, opened, closed, interrupted, reversed, menuOpen, menuExit, routes, outlines }
}

async function footerControls(page, reference) {
  const controls = page.locator(reference
    ? '[data-testid="compact-site-footer"] :is(a,button)'
    : '[data-testid="site-footer"] :is([role="link"],[role="button"])')
  assert.equal(await controls.count(), 6)
  await page.locator(reference ? '.catalog-bookmark' : '[data-testid="catalog-bookmark"]').last().focus()
  const states = []
  for (const control of await controls.all()) {
    const outline = await tab(page, control)
    await control.hover()
    states.push([await cursor(control), outline])
  }
  const filing = controls.last()
  const hover = await filing.evaluate(async node => {
    await new Promise(requestAnimationFrame)
    await Promise.all(node.getAnimations({ subtree: true }).map(animation => animation.finished))
    const style = getComputedStyle(node)
    return [node.href, style.textDecorationLine, getComputedStyle(node.firstElementChild ?? node).color]
  })
  return { states, hover }
}

async function exercise(browser, profile, reference) {
  const page = await browser.newPage({ ...profile, locale: 'en-US', timezoneId: timezone, serviceWorkers: 'block' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  try {
    if (reference) {
      await openCatalog(page, clock, link => link.click())
      await settleReference(page, profile.viewport, true)
    } else {
      await page.goto('http://127.0.0.1:15192/')
      await page.getByTestId('catalog-grid').waitFor()
      await page.evaluate(() => document.fonts.ready)
    }
    if (profile.viewport.width < 768) {
      const header = await mobileHeader(page, reference, profile.reducedMotion === 'reduce')
      assert.deepEqual(errors, [])
      return header
    }
    const pick = (selector, id) => reference ? page.locator(selector).first() : page.getByTestId(id).first()
    const input = page.locator(reference ? '.catalog-search input' : '[data-testid=catalog-search-control] input')
    const submit = pick('.catalog-search button[type=submit]', 'catalog-submit')
    const categories = page.locator(reference ? '.catalog-categories button' : '[data-testid=catalog-categories] [role=button]')
    const category = categories.first()
    const links = page.locator(reference ? 'a.catalog-game-link' : 'a[data-testid=catalog-game-link]')
    const destinations = await links.evaluateAll(nodes => nodes.map(node => node.href))
    assert.equal(destinations.length, 10)
    const cover = pick('.catalog-game-cover', 'catalog-cover')
    const bookmark = pick('.catalog-bookmark', 'catalog-bookmark')
    const routes = page.locator(reference ? 'header nav a' : '[data-testid=catalog-navigation] [role=link]')
    const forum = routes.last()
    const indicator = page.getByTestId('nav-indicator')
    const reduced = profile.reducedMotion === 'reduce'
    const pointers = await Promise.all([input, submit, category, cover, bookmark, forum].map(cursor))
    const navigation = await sample(forum, indicator, 'x', 450, reduced)
    const search = await sample(submit, submit, 'width', 350, reduced)
    await page.mouse.move(0, 0)
    await page.waitForFunction(left => document.querySelector('[data-testid=nav-indicator]').getBoundingClientRect().x === left,
      navigation.initial.x, { timeout: 2000 })
    search.interrupted = await submitMotion(page, submit, reduced)
    await input.focus()
    const focus = [await tab(page, submit), await tab(page, category)]
    await categories.last().focus()
    focus.push(await tab(page, links.first()), await cardFocus(cover, reference, reduced))
    focus.push(await tab(page, bookmark), await cardFocus(cover, reference, reduced))
    await page.keyboard.press('Shift+Tab')
    assert.ok(await links.first().evaluate(node => node === document.activeElement))
    focus.push(await cardFocus(cover, reference, reduced))
    await page.keyboard.press('Shift+Tab')
    focus.push(await cardFocus(cover, reference, reduced))
    const menus = [await dropdown(page, 'Language', reduced), await dropdown(page, 'Switch theme', reduced)]
    const selection = [await selectCategory(page, categories, 1, reduced), await selectCategory(page, categories, 0, reduced)]
    const card = await cardMotion(page, cover, reference, reduced)
    const dialog = await dialogFocus(page, bookmark, reference, reduced)
    const footer = await footerControls(page, reference)
    const brand = page.getByTestId('brand-link')
    await routes.first().focus()
    await page.keyboard.press('Shift+Tab')
    assert.ok(await brand.evaluate(node => node === document.activeElement))
    const logo = await brandFocus(brand, reduced)
    assert.equal(logo.ring.length, 1)
    pointers.push(await cursor(brand))
    const keyboard = await keyboardNavigation(page, routes, reduced)
    assert.deepEqual(errors, [])
    return { pointers, navigation, search, focus, menus, destinations, selection, card, dialog, footer, logo, keyboard }
  } finally {
    await page.close()
  }
}

const browser = await chromium.launch()
try {
  for (const touch of [false, true]) {
    const expected = await searchFocus(browser, true, touch)
    assert.deepEqual(await searchFocus(browser, false, touch), expected)
    console.log(touch ? 'Touch' : 'Mouse', 'search focus matched')
  }
  for (const colorScheme of ['light', 'dark']) {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      const profile = { colorScheme, reducedMotion, viewport: { width: 1440, height: 1000 } }
      const mobile = { ...profile, viewport: { width: 390, height: 844 } }
      const header = await exercise(browser, mobile, true)
      assert.deepEqual(await exercise(browser, mobile, false), header)
      console.log(colorScheme, reducedMotion, 'mobile header matched')
      const expected = await exercise(browser, profile, true)
      const actual = await exercise(browser, profile, false)
      assert.deepEqual(actual, expected)
      console.log(colorScheme, reducedMotion, 'catalog motion, cursors and keyboard focus matched')
    }
  }
} finally {
  await browser.close()
}
