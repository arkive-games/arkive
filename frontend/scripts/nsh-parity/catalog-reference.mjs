import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

export function verifyReactSource(revision) {
  execFileSync('git', ['diff', '--exit-code', revision, '--', 'frontend/apps', 'frontend/packages', 'frontend/vite',
    'frontend/pnpm-lock.yaml', 'frontend/package.json', 'frontend/pnpm-workspace.yaml'],
  { cwd: resolve(import.meta.dirname, '../../..'), stdio: 'ignore' })
}

export async function openCatalog(page, clock, activate) {
  await page.clock.setFixedTime(new Date(clock))
  await page.goto('http://localhost:15172')
  await page.waitForLoadState('networkidle')
  await activate(page.locator('a[href="#games"]:visible').first())
  const card = page.locator('.catalog-game-link[href*="localhost:15174"]')
  await card.waitFor()
  return card
}

export async function settleReference(page, viewport, idle) {
  await page.mouse.move(0, 0)
  await page.evaluate(() => document.querySelectorAll('img').forEach(image => { image.loading = 'eager' }))
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map(image => image.decode()))
  })
  if (idle) {
    await page.setViewportSize({ ...viewport, width: viewport.width + 1 })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await page.setViewportSize(viewport)
  }
  await page.waitForFunction(() => document.getAnimations().every(animation =>
    animation.playState !== 'running' || animation.effect?.getTiming().iterations === Infinity))
}
