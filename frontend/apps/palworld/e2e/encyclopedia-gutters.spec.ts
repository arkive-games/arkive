import { expect, test } from '@playwright/test'

test('the encyclopedia workspace leaves balanced viewport gutters', async ({ page }) => {
  await page.goto('/pals')
  const rail = page.getByTestId('encyclopedia-rail')
  const toggle = rail.locator(':scope > div > button')
  const nav = rail.getByRole('navigation')
  const parentArt = nav.locator('section > button > span:first-child > img').first()
  const center = () => parentArt.evaluate(el => {
    const { left, width } = el.getBoundingClientRect()
    return left + width / 2
  })
  const results = page.locator('[data-encyclopedia-content]')
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(rail).toBeVisible()
    const left = (await rail.boundingBox())!.x
    const box = (await results.boundingBox())!
    const right = width - box.x - box.width
    expect(left).toBeGreaterThan(0)
    expect(left).toBeLessThan(48)
    expect(Math.abs(left - right)).toBeLessThan(1)
    const artX = await center()
    const navX = (await nav.boundingBox())!.x
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect((await nav.boundingBox())!.x).toBe(navX)
    expect(await center()).toBe(artX)
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(rail).toBeHidden()
  expect((await results.boundingBox())!.x).toBeGreaterThan(0)
})

for (const locale of ['zh-CN', 'en-US'] as const) {
  test(`collapsing the directory at 1280x900 (${locale}) does not open a facet popover under a stationary pointer`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 }, locale })
    const page = await context.newPage()
    try {
      await page.goto('/pals')
      const rail = page.getByTestId('encyclopedia-rail')
      const toggle = rail.locator(':scope > div > button')
      const elementsTrigger = page.getByTestId('pal-filter-elements')
      const worksTrigger = page.getByTestId('pal-filter-works')
      await expect(elementsTrigger).toBeVisible()
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')

      // Collapse the directory and leave the pointer stationary in place.
      const clickPosPromise = page.evaluate(() => new Promise<{ x: number; y: number }>(resolve => {
        window.addEventListener('pointerup', event => resolve({ x: event.clientX, y: event.clientY }), { capture: true, once: true })
      }))
      await toggle.click()
      const clickPos = await clickPosPromise
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await page.waitForTimeout(250)
      await expect(page.locator('[data-catalog-facet-panel]')).toHaveCount(0)

      // Nudging the pointer by 2px inside the shifted trigger and pressing Escape within
      // the 80ms dwell window must cancel the pending hover-open and stay closed.
      await page.mouse.move(clickPos.x + 2, clickPos.y)
      await page.waitForTimeout(30)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(200)
      await expect(page.locator('[data-catalog-facet-panel]')).toHaveCount(0)

      // Real pointer movement into the trigger that slid under the cursor opens its popover.
      const shiftedTrigger = locale === 'zh-CN' ? worksTrigger : elementsTrigger
      const adjacentTrigger = locale === 'zh-CN' ? elementsTrigger : worksTrigger
      const shiftedLabel = await shiftedTrigger.getAttribute('aria-label')
      const adjacentLabel = await adjacentTrigger.getAttribute('aria-label')

      await shiftedTrigger.hover()
      await expect(page.locator('[data-catalog-facet-panel]')).toHaveCount(1)
      await expect(page.locator('[data-catalog-facet-panel]')).toHaveAttribute('aria-label', shiftedLabel!)

      // Moving the pointer to another trigger switches smoothly.
      await adjacentTrigger.hover()
      await expect(page.locator('[data-catalog-facet-panel]')).toHaveCount(1)
      await expect(page.locator('[data-catalog-facet-panel]')).toHaveAttribute('aria-label', adjacentLabel!)

      // Re-expanding the directory with a stationary pointer also keeps popovers closed.
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      await page.waitForTimeout(250)
      await expect(page.locator('[data-catalog-facet-panel]')).toHaveCount(0)
    } finally {
      await context.close()
    }
  })
}
