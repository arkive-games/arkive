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

test('a card shows its effect and previews changes without resizing', async ({ page }) => {
  await page.goto('/cards')
  const search = page.getByTestId('card-search')
  await search.fill('Bash')
  const bash = page.locator('[data-testid="card-tile"][href="/cards/BASH"]')
  const base = bash.locator('[data-card-face="base"]')
  const upgraded = bash.locator('[data-card-face="upgrade"]')
  await expect(base).toContainText('Deal 8 damage.')
  await expect(base.locator('[data-spire-color="gold"]')).toHaveCSS('color', 'rgb(239, 200, 81)')
  await expect(upgraded).toBeHidden()
  const initial = await bash.boundingBox()
  await bash.hover()
  await expect(base).toBeHidden()
  await expect(upgraded).toContainText('Deal 10 damage.')
  await expect(upgraded.getByText('10', { exact: true })).toHaveCSS('color', 'rgb(127, 255, 0)')
  expect(await bash.boundingBox()).toEqual(initial)
  await search.hover()
  await expect(base).toBeVisible()
  await expect(upgraded).toBeHidden()

  await search.fill('Body Slam')
  const bodySlam = page.locator('[data-testid="card-tile"][href="/cards/BODY_SLAM"]')
  await expect(bodySlam.locator('[data-card-face="base"] [title="Cost: 1"]')).toBeVisible()
  await bodySlam.hover()
  await expect(bodySlam.locator('[data-card-face="upgrade"] [title="Cost: 0"]'))
    .toHaveCSS('color', 'rgb(127, 255, 0)')

  await search.fill('Armaments')
  const armaments = page.locator('[data-testid="card-tile"][href="/cards/ARMAMENTS"]')
  await expect(armaments.locator('[data-card-face="base"]')).toContainText('a card')
  await armaments.hover()
  await expect(armaments.locator('[data-card-face="upgrade"]')).toContainText('ALL cards')
})

test('card details distinguish timeline rewards from starting and special cards', async ({ page }) => {
  const examples = [
    ['MOLTEN_FIST', /Beat Act 1 with the Ironclad/],
    ['AUTOMATION', /Earn 200 points at this step/],
    ['ACROBATICS', /Play a run with the Ironclad/],
    ['BASH', /Available from the start/],
    ['ABUNDANCE', /Obtained from special encounters or rewards/],
  ] as const
  for (const [card, requirement] of examples) {
    await page.goto(`/cards/${card}`)
    await expect(page.getByRole('heading', { name: 'How to unlock' })).toBeVisible()
    await expect(page.getByText(requirement)).toBeVisible()
  }
})
