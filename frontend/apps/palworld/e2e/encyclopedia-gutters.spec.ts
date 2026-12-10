import { expect, test } from '@playwright/test'

test('the encyclopedia workspace leaves balanced viewport gutters', async ({ page }) => {
  await page.goto('/pals')
  const rail = page.getByTestId('encyclopedia-rail')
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
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(rail).toBeHidden()
  expect((await results.boundingBox())!.x).toBeGreaterThan(0)
})
