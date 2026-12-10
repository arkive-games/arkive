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
