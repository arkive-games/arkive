import { expect, test } from '@playwright/test'

test('the home page opens the card library and preserves the search after a detail visit', async ({ page }) => {
  const manifest = await page.request.get('/data/version.json')
  const { gameVersion } = await manifest.json() as { gameVersion: string }
  expect(gameVersion).toMatch(/^v\d/)
  await page.goto('/')
  await expect(page).toHaveURL(/\/cards$/)
  await expect(page.getByText(`Game ${gameVersion}`, { exact: true })).toBeVisible()
  const rail = page.getByTestId('encyclopedia-rail')
  await expect(rail).toBeVisible()
  await rail.getByRole('button', { name: 'Collapse directory' }).click()
  await expect(rail.getByRole('button', { name: 'Expand directory' })).toBeVisible()
  const search = page.getByTestId('card-search')
  await search.fill('ABRASIVE')
  const card = page.getByTestId('card-tile').filter({ hasText: 'Abrasive' })
  await expect(card.locator('img')).toBeVisible()
  await expect.poll(() => card.locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await card.click()
  await expect(page.getByRole('heading', { name: 'Abrasive', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Description' })).toBeVisible()
  await page.goBack()
  await expect(search).toHaveValue('ABRASIVE')
  await expect(card).toBeVisible()
})

test('a character deck deep link works on a narrow touch viewport', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true })
  try {
    await page.goto('/characters')
    await expect(page.getByTestId('encyclopedia-rail')).toBeHidden()
    const ironclad = page.getByTestId('character-card').filter({ hasText: 'Ironclad' })
    await ironclad.tap()
    await expect(page.getByText('Starting HP', { exact: true })).toBeVisible()
    await page.getByRole('link', { name: /View .*Ironclad.* cards/ }).tap()
    await expect(page).toHaveURL(/\/cards\?deck=ironclad$/)
    await expect(page.getByTestId('catalog-selected-pool-ironclad')).toBeVisible()
    await page.getByTestId('card-filter-cost').tap()
    await page.getByRole('button', { name: 'X', exact: true }).tap()
    await expect(page.getByTestId('catalog-selected-cost--2')).toBeVisible()
    await expect(page.getByTestId('card-tile').first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  } finally {
    await page.close()
  }
})
