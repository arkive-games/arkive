import { test, expect } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 } })

test('the menu button is visible and desktop nav is hidden on mobile', async ({ page }) => {
  await page.goto('/pals')
  await expect(page.getByTestId('tab-more')).toBeVisible()
  // No bottom tab bar on the phone website: sections live in the menu drawer.
  await expect(page.getByTestId('bottom-tab-bar')).toHaveCount(0)
  // Desktop top bar (map-shell header) is hidden < md.
  await expect(page.getByTestId('lang-menu')).toBeHidden()
})

test('drawer sections navigate and close the drawer', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('tab-more').click()
  await page.getByTestId('tab-/passives').click()
  await expect(page).toHaveURL(/\/passives$/)
  await expect(page.getByTestId('more-sheet')).toHaveCount(0)
  await page.getByTestId('tab-more').click()
  await page.getByTestId('tab-/partner-skills').click()
  await expect(page).toHaveURL(/\/partner-skills$/)
})

test('More sheet opens and navigates to a secondary route', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('tab-more').click()
  await expect(page.getByTestId('more-sheet')).toBeVisible()
  await page.getByTestId('more-/buildings').click()
  await expect(page).toHaveURL(/\/buildings$/)
})

// Every page the desktop nav offers must be reachable from the phone through
// the menu drawer.
test('More sheet exposes every secondary page', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('tab-more').click()
  for (const key of [
    '/pals',
    '/technology',
    '/items',
    '/buildings',
    '/merchants',
    '/dungeons',
    '/quests',
    '/active-skills',
    '/stat-simulator',
    '/research',
    '/basecamp',
    '/raids',
    '/fishing',
  ]) {
    await expect(page.getByTestId(`more-${key}`)).toHaveAttribute('href', new RegExp(`${key}$`))
  }
})

test('the drawer marks the open secondary page', async ({ page }) => {
  await page.goto('/fishing')
  await expect(page.getByTestId('tab-more')).toHaveAttribute('data-active', 'true')
  await page.getByTestId('tab-more').click()
  await expect(page.getByTestId('more-/fishing')).toHaveClass(/bg-primary/)
  await expect(page.getByTestId('tab-/passives')).not.toHaveClass(/bg-primary/)
})

test('the language picker is a sub-page of the same sheet', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('tab-more').click()
  // Main body: one row, not a wall of language pills.
  await expect(page.getByTestId('more-lang-zh-CN')).toHaveCount(0)
  await page.getByTestId('more-lang-open').click()
  // Still the same sheet — no second modal on top of it.
  await expect(page.getByTestId('more-sheet')).toHaveCount(1)
  await expect(page.getByTestId('more-/pals')).toHaveCount(0)
  await page.getByTestId('more-lang-back').click()
  await expect(page.getByTestId('more-/pals')).toBeVisible()

  await page.getByTestId('more-lang-open').click()
  await page.getByTestId('more-lang-zh-CN').click()
  // Picking a language applies it and drops back to the main body.
  await expect(page.getByTestId('more-/pals')).toBeVisible()
  await expect(page.getByTestId('more-lang-open')).toContainText('简体中文')

  // Reopening always starts on the main body, never on the sub-page.
  await page.keyboard.press('Escape')
  await page.getByTestId('tab-more').click()
  await expect(page.getByTestId('more-lang-open')).toBeVisible()
})

test('theme is a segmented control with the active tab pressed', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('tab-more').click()
  await expect(page.getByTestId('more-theme-auto')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('more-theme-dark').click()
  await expect(page.getByTestId('more-theme-dark')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('more-theme-auto')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('html')).toHaveClass(/dark/)
})

test('the More sheet omits duplicate brand and renderer controls', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('tab-more').click()
  await expect(page.getByTestId('more-brand')).toHaveCount(0)
  await expect(page.locator('[data-testid^="more-engine-"]')).toHaveCount(0)
})

test('active skills render as cards, not the wide table', async ({ page }) => {
  await page.goto('/active-skills')
  await expect(page.getByTestId('active-skill-row').first()).toBeVisible()
  await expect(page.locator('table')).toHaveCount(0)
})

test('partner skills render as cards, not the wide table', async ({ page }) => {
  await page.goto('/partner-skills')
  await expect(page.getByTestId('partner-skill-row').first()).toBeVisible()
  await expect(page.locator('table')).toHaveCount(0)
})

test('stat simulator distinguishes an empty 200 response from a usable picker', async ({ page }) => {
  await page.addInitScript(() => { Object.assign(window, { __ARKIVE_PRERENDER__: true }) })
  await page.route(
    url => url.pathname === '/data/pals.json' || url.pathname === '/pals.json',
    route => route.fulfill({ status: 200, json: { pals: [], filters: {} } }),
    { times: 1 },
  )
  await page.goto('/stat-simulator')
  const picker = page.getByTestId('sim-pal-picker')
  await expect(picker).toHaveAttribute('data-has-options', 'false')
  await page.reload()
  await expect(picker).toHaveAttribute('data-has-options', 'true')
  await picker.click()
  await expect(page.getByRole('option').first()).toBeVisible()
})

test('stat simulator keeps the in-game column pinned inside the viewport', async ({ page }) => {
  await page.goto('/stat-simulator?pal=Anubis')
  const input = page.getByTestId('sim-results-mobile').getByTestId('sim-ingame-hp')
  await input.scrollIntoViewIfNeeded()
  await expect(input).toBeVisible()
  // Sticky right column: the IV-solver input must sit fully inside the
  // 390px viewport without horizontal scrolling.
  const box = (await input.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
})

// The map surface itself is covered by map.spec.ts, which drives the canvas; the
// tests here are about the mobile chrome laid over it, so they only need the map
// to be up.
test('map page shows FABs that open filter and search sheets', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('gl-map-canvas')).toBeVisible({ timeout: 20_000 })
  await page.getByTestId('map-fab-filter').click()
  await expect(page.getByTestId('filter-sheet')).toBeVisible()
  // Close (Escape) then open search.
  await page.keyboard.press('Escape')
  await page.getByTestId('map-fab-search').click()
  await expect(page.getByTestId('search-sheet')).toBeVisible()
  await expect(page.getByTestId('marker-search')).toBeVisible()
})

test('map controls form one ordered stack inside the viewport', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('gl-map-canvas')).toBeVisible({ timeout: 20_000 })

  const barTop = page.viewportSize()!.height
  const zoom = (await page.locator('.gmgl-zoom-pill').boundingBox())!
  const search = (await page.getByTestId('map-fab-search').boundingBox())!
  const filter = (await page.getByTestId('map-fab-filter').boundingBox())!

  expect(zoom.y + zoom.height).toBeLessThanOrEqual(search.y)
  expect(search.y + search.height).toBeLessThanOrEqual(filter.y)
  expect(filter.y + filter.height).toBeLessThanOrEqual(barTop)
})

test('map sheets stay inside the viewport and the filter action exposes changed state', async ({ page }) => {
  await page.goto('/')
  const barTop = page.viewportSize()!.height
  const filterAction = page.getByTestId('map-fab-filter')

  await expect(filterAction).toHaveAttribute('data-active', 'false')
  await page.getByTestId('map-fab-search').click()
  const searchSheet = page.getByTestId('search-sheet')
  await expect(searchSheet).toBeVisible()
  const searchBox = (await searchSheet.boundingBox())!
  expect(searchBox.y + searchBox.height).toBeLessThanOrEqual(barTop)

  await page.keyboard.press('Escape')
  await filterAction.click()
  const filterSheet = page.getByTestId('filter-sheet')
  await expect(filterSheet).toBeVisible()
  const filterBox = (await filterSheet.boundingBox())!
  expect(filterBox.y + filterBox.height).toBeLessThanOrEqual(barTop)
  await filterSheet.getByTestId('map-hide-all').click()
  await page.keyboard.press('Escape')

  await expect(filterAction).toHaveAttribute('data-active', 'true')
  await expect(page.getByTestId('map-filter-active-indicator')).toBeVisible()
})

// Markers are drawn into the canvas, so density is asserted through the engine's
// own count of what it drew rather than by counting DOM nodes. `lodEnabled` is on
// for phones, so the overview must stay well below the full marker set.
test('mobile overview uses adaptive marker density', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('gl-map-canvas')).toBeVisible({ timeout: 20_000 })
  const labels = page.locator('.gmgl-label:visible')
  await expect.poll(() => labels.count(), { timeout: 15_000 }).toBeLessThan(100)
})

test('an open map sheet does not survive the landscape breakpoint', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('map-fab-filter').click()
  await expect(page.getByTestId('filter-sheet')).toBeVisible()
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(page.getByTestId('filter-sheet')).toHaveCount(0)
})
