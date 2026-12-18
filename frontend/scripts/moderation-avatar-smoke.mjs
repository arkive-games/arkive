// Invoked only by TestPendingAvatarPreview with a synthetic loopback session.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const origin = 'http://127.0.0.1:55484'
const browser = await chromium.launch()
try {
  const context = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block', viewport: { width: 1440, height: 960 } })
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    return url.origin === origin ? route.continue() : route.abort()
  })
  const [admin, author] = JSON.parse(readFileSync(0, 'utf8'))
  const cookie = value => ({ name: 'arkive_auth', value, url: origin, httpOnly: true })
  await context.addCookies([cookie(admin)])
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  const writes = []
  page.on('request', request => { if (request.url().endsWith('/decision')) writes.push(request.method()) })
  await page.goto(origin + '/#moderation')
  const row = page.getByTestId('content-review-row').filter({ hasText: 'uploader' }).getByRole('button')
  const imageResponse = page.waitForResponse(response => /\/revisions\/\d+\/avatar$/.test(response.url()))
  await row.click()
  const response = await imageResponse
  assert.equal(response.headers()['cache-control'], 'private, no-store')
  const detail = page.getByTestId('content-review-detail')
  if (process.argv[2] === 'missing') {
    assert.equal(response.status(), 404)
    await detail.getByRole('status').getByRole('button').waitFor()
    assert.equal(await detail.locator('img[src^="blob:"]').count(), 0)
    assert.equal(await detail.locator('button').last().isDisabled(), true)
  } else {
    assert.equal(response.status(), 200)
    const img = detail.locator('img[src^="blob:"]').first()
    await img.waitFor()
    assert.equal(await img.evaluate(image => image.decode().then(() => image.naturalWidth)), 256)
    assert.equal(await detail.locator('a[href^="blob:"]').count(), 0)
    await img.locator('..').click()
    await page.getByRole('dialog').locator('img[src^="blob:"]').waitFor()
    await page.keyboard.press('Escape')
    const buttons = detail.locator('button')
    await buttons.last().click()
    assert.deepEqual(writes, [])
    const copy = JSON.parse(readFileSync(new URL('../apps/meta/src/contentModerationLocale.json', import.meta.url), 'utf8'))
    const confirmText = await buttons.last().innerText()
    assert.ok(Object.values(copy).some(locale => locale.confirmApprove === confirmText))
  }
  await context.addCookies([cookie(author)])
  await page.reload()
  await page.getByRole('alert').first().waitFor()
  assert.equal(await page.locator('img[src^="blob:"]').count(), 0)
  await context.close()
} finally {
  await browser.close()
}
