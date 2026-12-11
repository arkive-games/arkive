import { expect, test } from '@playwright/test'

test('the encyclopedia workspace leaves balanced viewport gutters', async ({ page }) => {
  await page.goto('/pals')
  const scroller = page.locator('[data-content-scroll]')
  const rail = page.getByTestId('encyclopedia-rail')
  const toggle = rail.locator(':scope > div > button')
  const nav = rail.getByRole('navigation')
  const parentArt = nav.locator('section > button > span:first-child > img').first()
  const measureArt = () => parentArt.evaluate(el => {
    const { left, width } = el.getBoundingClientRect()
    return { left, center: left + width / 2 }
  })
  const measureScroller = () => scroller.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return { left: rect.left, innerRight: rect.left + el.clientWidth }
  })
  const results = page.locator('[data-encyclopedia-content]')
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(rail).toBeVisible()
    const bounds = await measureScroller()
    const expandedRail = (await rail.boundingBox())!
    const expandedResults = (await results.boundingBox())!
    const expandedLeft = expandedRail.x - bounds.left
    const expandedGap = expandedResults.x - (expandedRail.x + expandedRail.width)
    const expandedRight = bounds.innerRight - (expandedResults.x + expandedResults.width)
    expect(expandedLeft).toBeGreaterThan(0)
    expect(expandedLeft).toBeLessThan(48)
    expect(Math.abs(expandedLeft - expandedGap)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(expandedLeft - expandedRight)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(expandedGap - expandedRight)).toBeLessThanOrEqual(0.5)

    const artExpanded = await measureArt()
    const navX = (await nav.boundingBox())!.x
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect((await nav.boundingBox())!.x).toBe(navX)
    const artCollapsed = await measureArt()
    expect(artCollapsed.left).toBe(artExpanded.left)
    expect(artCollapsed.center).toBe(artExpanded.center)

    const collapsedBounds = await measureScroller()
    const collapsedRail = (await rail.boundingBox())!
    const collapsedResults = (await results.boundingBox())!
    const collapsedToggle = (await toggle.boundingBox())!
    const collapsedParentButton = (await nav.locator('section > button').first().boundingBox())!
    const collapsedLink = (await nav.locator('a').first().boundingBox())!
    const rootFontSize = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))
    expect(Math.abs(collapsedRail.width - 2.75 * rootFontSize)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(collapsedParentButton.width - collapsedRail.width)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(collapsedLink.width - collapsedRail.width)).toBeLessThanOrEqual(0.5)
    expect(Math.abs((collapsedToggle.x + collapsedToggle.width / 2) - (collapsedRail.x + collapsedRail.width / 2))).toBeLessThanOrEqual(0.5)
    const railOverflow = await rail.evaluate(el => el.scrollWidth - el.clientWidth)
    expect(railOverflow).toBeLessThanOrEqual(0.5)

    const collapsedLeft = collapsedRail.x - collapsedBounds.left
    const collapsedGap = collapsedResults.x - (collapsedRail.x + collapsedRail.width)
    const collapsedRight = collapsedBounds.innerRight - (collapsedResults.x + collapsedResults.width)
    expect(Math.abs(collapsedLeft - collapsedGap)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(collapsedLeft - collapsedRight)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(collapsedGap - collapsedRight)).toBeLessThanOrEqual(0.5)

    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(rail).toBeHidden()
  expect((await results.boundingBox())!.x).toBeGreaterThan(0)
  const mobileScroll = await scroller.evaluate(el => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }))
  expect(mobileScroll.scrollWidth).toBe(mobileScroll.clientWidth)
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
