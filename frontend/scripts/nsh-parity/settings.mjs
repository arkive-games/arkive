import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { openCatalog, settleReference, verifyReactSource } from './catalog-reference.mjs'

const { react } = JSON.parse(readFileSync(new URL('coverage.json', import.meta.url)))
const { clock, timezone } = JSON.parse(readFileSync(new URL('cases.json', import.meta.url)))
verifyReactSource(react)

async function confirmationFrames(page, reference) {
  const panel = page.getByRole('alertdialog')
  const badge = panel.locator(reference ? '.arkive-clear-badge' : '[data-testid=local-data-badge]')
  const frames = await badge.evaluate(async node => {
    await new Promise(requestAnimationFrame)
    const spin = node.getAnimations({ subtree: true }).find(item => item.effect.getTiming().iterations === Infinity)
    if (!spin) throw new Error('Missing warning ring animation')
    const { duration, easing } = spin.effect.getTiming()
    spin.pause()
    const samples = [0, 2250, 4500, 9000, 13500, 18000].map(time => {
      spin.currentTime = time
      const style = getComputedStyle(spin.effect.target, spin.effect.pseudoElement)
      return style.transform
    })
    spin.play()
    return { duration, easing, samples }
  })
  assert.equal(frames.duration, 18000)
  assert.equal(frames.easing, 'linear')
  assert.notEqual(frames.samples[0], frames.samples[2])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await badge.evaluate(async node => {
    await new Promise(requestAnimationFrame)
    if (node.getAnimations({ subtree: true }).some(item => item.effect.getTiming().iterations === Infinity)) {
      throw new Error('Warning ring still rotating with reduced motion')
    }
  })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const rect = await panel.locator(reference ? '.arkive-clear-chips li' : '[data-testid=local-data-chip]').evaluateAll(nodes =>
    nodes.map(node => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return [node.innerText, x, y, width, height]
    }))
  assert.equal(rect.length, 4)
  const bounds = reference ? panel : panel.getByTestId('local-data-confirm')
  return { frames, chips: rect, badge: await badge.boundingBox(), bounds: await bounds.boundingBox() }
}

async function confirmationControls(page, mobile) {
  const cancel = page.getByRole('button', { name: 'Keep it', exact: true })
  const clear = page.getByRole('button', { name: 'Clear data', exact: true })
  const samples = [await cancel.evaluate(node => node.matches(':focus-visible'))]
  for (const reduced of [false, true]) {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' })
    const record = async (target, property) => {
      samples.push(await target.evaluate(async (node, { reduced, property }) => {
        await new Promise(requestAnimationFrame)
        const animations = node.getAnimations({ subtree: true }).filter(item => item.transitionProperty)
        const rect = node.getBoundingClientRect()
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
        const snapshot = () => {
          const style = getComputedStyle(node)
          const border = getComputedStyle(node.querySelector(':scope > .nsh-border') ?? node)
          return [getComputedStyle(hit).cursor, node === document.activeElement, style.backgroundColor,
            border.borderWidth === '0px' ? null : border.border, style.outlineStyle,
            style.boxShadow.split(/, (?=[a-z])/).filter(layer => !layer.startsWith('rgba(0, 0, 0, 0)'))]
        }
        if (reduced || !property) {
          if (reduced && animations.some(item => item.effect.getTiming().duration > 0.01)) throw new Error('Unexpected confirmation motion')
          await Promise.all(animations.map(item => item.finished))
          return snapshot()
        }
        const transition = animations.find(item => item.transitionProperty === property)
        if (!transition) throw new Error(`Missing ${property} on ${node.innerText}`)
        const { duration, easing } = transition.effect.getTiming()
        for (const item of animations) item.pause()
        const frames = [0, 45, 90, 135, 180].map(time => {
          for (const item of animations) item.currentTime = time
          return snapshot()
        })
        for (const item of animations) item.finish()
        return { duration, easing, frames }
      }, { reduced, property }))
    }
    await page.keyboard.press('Tab')
    await record(clear)
    await page.keyboard.press('Shift+Tab')
    await record(cancel, 'box-shadow')
    if (!mobile) {
      for (const target of [cancel, clear]) {
        await target.hover()
        await record(target, 'background-color')
        await page.mouse.move(0, 0)
        await record(target, 'background-color')
      }
    }
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  return samples
}

async function settingsFocus(page, mobile) {
  const stops = []
  for (let index = 0; index < 9; index++) {
    if (index) await page.keyboard.press('Tab')
    stops.push(await page.evaluate(() => {
      const node = document.activeElement
      const style = getComputedStyle(node)
      const rect = node.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
      return {
        cursor: getComputedStyle(hit).cursor,
        pressed: node.getAttribute('aria-pressed'),
        outline: style.outlineStyle === 'none' ? null : style.outline,
        shadows: style.boxShadow.split(/, (?=[a-z])/).filter(layer => !layer.startsWith('rgba(0, 0, 0, 0)')),
      }
    }))
  }
  if (mobile) return { stops }
  const light = page.getByTestId('settings-general-theme-light')
  const frames = []
  for (const reduced of [false, true]) {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' })
    for (const enter of [true, false]) {
      if (enter) await light.hover()
      else await page.mouse.move(0, 0)
      frames.push(await light.evaluate(async (node, reduced) => {
        await new Promise(requestAnimationFrame)
        const animation = node.getAnimations().find(item => item.transitionProperty === 'transform')
        const position = () => new DOMMatrix(getComputedStyle(node).transform).m42
        if (reduced) {
          if (animation && animation.effect.getTiming().duration > 0.01) throw new Error('Theme motion was not reduced')
          await animation?.finished
          return position()
        }
        if (!animation) throw new Error('Missing theme hover motion')
        const { duration, easing } = animation.effect.getTiming()
        animation.pause()
        const samples = [0, 45, 90, 135, 180].map(time => {
          animation.currentTime = time
          return position()
        })
        animation.finish()
        return { duration, easing, samples }
      }, reduced))
    }
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  return { stops, frames }
}

async function exercise(browser, reference, viewport, colorScheme) {
  const mobile = viewport.width < 768
  const page = await browser.newPage({ viewport, locale: 'en-US', timezoneId: timezone, hasTouch: mobile, colorScheme })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const activate = target => mobile ? target.tap() : target.click()
  const dialog = page.getByTestId('settings-dialog')
  const button = name => page.getByRole('button', { name, exact: true })
  const focused = control => control.and(page.locator(':focus')).waitFor()
  const keys = () => page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('settings-probe')).sort())
  try {
    if (reference) {
      await openCatalog(page, clock, activate)
      await settleReference(page, viewport, true)
    } else {
      await page.goto('http://127.0.0.1:15192/')
      await page.getByTestId('catalog-grid').waitFor()
    }
    await page.evaluate(() => {
      window.dialogMotion = []
      const record = event => {
        if (!event.target.matches('[role=dialog], [role=alertdialog], [aria-modal=true], [data-testid=settings-dialog], [data-testid=local-data-confirm]')) return
        if (event.animationName || ['transform', 'translate', 'opacity', 'scale'].includes(event.propertyName)) {
          window.dialogMotion.push(event.animationName ?? event.propertyName)
        }
      }
      document.addEventListener('transitionrun', record, true)
      document.addEventListener('animationstart', record, true)
    })
    if (mobile) {
      await activate(button('Open menu'))
      await activate(page.locator(reference ? '.home-sheet' : '[data-testid=mobile-sheet]').getByRole('button', { name: 'Site settings' }))
    } else await activate(button('Site settings'))
    await focused(dialog.getByRole('button', { name: 'Close' }))
    await page.keyboard.press('Tab')
    const auto = page.getByTestId('settings-general-theme-auto')
    await focused(auto)
    assert.equal(await auto.getAttribute('aria-pressed'), 'true')
    await dialog.evaluate(async node => {
      for (let parent = node; parent; parent = parent.parentElement) {
        await Promise.all(parent.getAnimations().map(animation => animation.finished))
      }
    })
    const geometry = await dialog.boundingBox()
    const focus = await settingsFocus(page, mobile)
    const nextTheme = colorScheme === 'light' ? 'dark' : 'light'
    const theme = page.getByTestId(`settings-general-theme-${nextTheme}`)
    await activate(theme)
    const color = await dialog.evaluate(async root => {
      const title = root.querySelector('h2, [data-testid=settings-title] .nsh-run')
      await new Promise(requestAnimationFrame)
      const transitions = root.getAnimations({ subtree: true }).filter(animation =>
        animation.transitionProperty === 'color' && [title, root].includes(animation.effect.target))
      if (!transitions.length) throw new Error('Missing theme color transition')
      const { duration, easing } = transitions[0].effect.getTiming()
      const samples = [0, 45, 90, 135, 180].map(time => {
        for (const transition of transitions) {
          transition.pause()
          transition.currentTime = time
        }
        return getComputedStyle(title).color
      })
      for (const transition of transitions) transition.finish()
      return { duration, easing, samples }
    })
    assert.equal(color.duration, 180)
    assert.equal(new Set(color.samples).size, 5)
    await theme.and(page.locator('[aria-pressed=true]')).waitFor()
    await activate(dialog.getByText('Local data', { exact: true }))
    await page.evaluate(() => {
      localStorage.setItem('settings-probe', 'unrelated')
      for (const stateClass of ['recent_activity', 'task_draft', 'user_preference', 'durable_progress']) {
        localStorage.setItem(`arkive.memory.site.settings-probe.${stateClass}`, JSON.stringify({
          stateClass, schemaVersion: '1.0.0', value: 'fixture', writtenAt: Date.now(),
        }))
      }
    })
    const all = page.getByTestId('local-data-clear-all')
    const before = await keys()
    assert.equal(before.length, 5)
    await activate(all)
    await focused(button('Keep it'))
    const confirmation = await confirmationFrames(page, reference)
    confirmation.controls = await confirmationControls(page, mobile)
    await focused(button('Keep it'))
    await page.keyboard.press('Tab')
    await focused(button('Clear data'))
    await page.keyboard.down('Space')
    await page.keyboard.press('Shift+Tab')
    await focused(button('Keep it'))
    await page.keyboard.up('Space')
    assert.deepEqual(await keys(), before, 'Moving focus must cancel a pending Clear data press')
    await focused(button('Keep it'))
    await page.keyboard.press('Escape')
    await focused(all)
    assert.deepEqual(await keys(), before)
    await activate(all)
    await focused(button('Keep it'))
    await activate(button('Keep it'))
    await focused(all)
    assert.deepEqual(await keys(), before)
    for (const [action, record] of [['clear-recent', 'recent_activity'], ['clear-drafts', 'task_draft'], ['reset-preferences', 'user_preference']]) {
      const previous = await keys()
      await activate(page.getByTestId(`local-data-${action}`))
      assert.deepEqual(await keys(), previous.filter(key => !key.endsWith(record)))
    }
    await activate(all)
    await focused(button('Keep it'))
    await activate(button('Clear data'))
    await focused(all)
    assert.deepEqual(await keys(), ['settings-probe'])
    await activate(dialog.getByText('Local data', { exact: true }))
    await activate(dialog.getByText('日本語', { exact: true }))
    await page.waitForFunction(() => document.documentElement.lang === 'ja-JP')
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=settings-dialog]').length === 1)
    assert.ok(await dialog.isVisible())
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    const motion = await page.evaluate(() => window.dialogMotion)
    await page.reload()
    await page.waitForFunction(() => document.documentElement.lang === 'ja-JP')
    assert.deepEqual(errors, [])
    return { geometry, confirmation, motion, color, focus }
  } finally {
    await page.close()
  }
}

const browser = await chromium.launch()
try {
  for (const [width, colorScheme] of [[1440, 'light'], [390, 'light'], [1440, 'dark'], [390, 'dark']]) {
    const viewport = { width, height: 844 }
    const expected = await exercise(browser, true, viewport, colorScheme)
    const actual = await exercise(browser, false, viewport, colorScheme)
    assert.deepEqual(actual.focus, expected.focus)
    assert.deepEqual(actual.motion, expected.motion)
    assert.deepEqual(actual.color, expected.color)
    assert.deepEqual(actual.confirmation.frames, expected.confirmation.frames)
    assert.deepEqual(actual.confirmation.controls, expected.confirmation.controls)
    console.log(width, colorScheme, 'settings actions and warning motion matched', { settings: actual.geometry, confirmation: actual.confirmation.bounds })
    if (process.argv.includes('--compare')) assert.deepEqual(actual, expected)
  }
} finally {
  await browser.close()
}
