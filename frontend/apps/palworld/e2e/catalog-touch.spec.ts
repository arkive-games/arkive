import { expect, test } from '@playwright/test'

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

test('holding previews a building; taps follow building and material links without passive errors', async ({ page }) => {
  const session = await page.context().newCDPSession(page)
  const errors: string[] = []
  await session.send('Log.enable')
  session.on('Log.entryAdded', ({ entry }) => {
    if (entry.level === 'error' && entry.source === 'javascript') errors.push(entry.text)
  })

  await page.goto('/buildings?lng=en-US')
  await page.locator('input[type=search]:visible').first().fill('Ancient Furnace')
  const tile = page.locator('a[href*="/buildings/AncientBlastFurnace"]').first()
  await tile.scrollIntoViewIfNeeded()
  const box = await tile.boundingBox()
  if (!box) throw new Error('The furnace tile has no hit area')
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  // A small drift while holding must not turn the release into a tap.
  await page.waitForTimeout(110)
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchMove', touchPoints: [{ ...point, x: point.x + 2 }],
  })
  await page.waitForTimeout(750)
  const previewVisible = await page.locator('[data-slot="hover-card-content"]').isVisible()
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  expect.soft(previewVisible).toBe(true)
  await expect(tile).toBeVisible({ timeout: 1500 })

  await tile.tap()
  await expect(page.getByRole('heading', { name: 'Ancient Furnace', exact: true })).toBeVisible()
  await page.locator('a[href*="/items/ManganeseIngot"]').first().tap()
  await expect(page).toHaveURL(/\/items\/ManganeseIngot/)
  expect(errors).toEqual([])
})
