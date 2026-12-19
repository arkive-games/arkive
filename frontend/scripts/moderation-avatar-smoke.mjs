// Invoked only by TestPendingAvatarPreview with a synthetic loopback session.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const origin = process.env.ARKIVE_BROWSER_ORIGIN
if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(origin ?? '')) throw new Error('Expected a loopback test origin')
const browser = await chromium.launch()
try {
  const scenario = process.argv[2]
  const viewport = scenario === 'ready' ? { width: 2096, height: 1214 } :
    scenario === 'custom-approve' ? { width: 1498, height: 1053 } : { width: 1440, height: 960 }
  const context = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block', viewport })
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
  const legacy = scenario.startsWith('legacy-')
  const step = scenario.replace(/^legacy-/, '')
  const [kind, decision] = step.split('-')
  const privateRequests = []
  page.on('request', request => { if (/\/revisions\/\d+\/avatar$/.test(request.url())) privateRequests.push(request.url()) })
  const needsPrivate = !legacy && (!decision || kind === 'custom')
  if (scenario === 'retry') {
    await page.route('**/revisions/*/avatar', route => route.fulfill({
      status: 503, headers: { 'cache-control': 'private, no-store' }, contentType: 'application/json', body: '{}',
    }), { times: 1 })
  }
  const imageResponse = needsPrivate ? page.waitForResponse(response => /\/revisions\/\d+\/avatar$/.test(response.url())) : null
  const copy = JSON.parse(readFileSync(new URL('../apps/meta/src/contentModerationLocale.json', import.meta.url), 'utf8'))
  const labels = key => Object.values(copy).map(locale => locale[key])
  const rowText = await row.innerText()
  if (needsPrivate) assert.ok(labels('privateAvatarSummary').some(text => rowText.includes(text)))
  await row.click()
  const response = await imageResponse
  if (response) assert.equal(response.headers()['cache-control'], 'private, no-store')
  const detail = page.getByTestId('content-review-detail')
  if (decision) {
    await detail.waitFor()
    const button = key => detail.getByRole('button', { name: new RegExp('^(' + labels(key).join('|') + ')$') })
    if (kind === 'custom' && !legacy) {
      await detail.locator('img[src^="blob:"]').first().waitFor()
      assert.equal(response.status(), 200)
    } else if (kind === 'preset') {
      const image = detail.locator('img[src*="sunlit-scout"]').first()
      await image.waitFor()
      assert.ok(await image.evaluate(img => img.decode().then(() => img.naturalWidth > 0)))
    }
    if (kind === 'custom' && legacy && decision === 'approve') {
      assert.equal(await button('approve').isDisabled(), true)
      assert.equal(await detail.locator('img[src^="blob:"]').count(), 0)
    } else {
      await button(decision).click()
      await button('cancel').click()
      await button(decision).click()
      const confirm = button(decision === 'approve' ? 'confirmApprove' : 'confirmReject')
      assert.deepEqual(writes, [])
      let reason = 'Reviewer inspected ' + step
      const reasonInput = detail.locator(decision === 'approve' ? '#approval-reason' : '#rejection-reason')
      if (decision === 'approve') {
        const expected = kind === 'reset' ? 'avatarResetApprovalReason' : kind === 'preset' ? 'avatarPresetApprovalReason' : 'avatarApprovalReason'
        assert.equal(await reasonInput.inputValue(), copy['en-US'][expected])
        if (kind === 'custom' || kind === 'reset') reason = copy['en-US'][expected]
      } else {
        assert.equal(await reasonInput.inputValue(), '')
      }
      if (decision !== 'approve' || kind === 'preset') {
        await reasonInput.fill('')
        await confirm.click()
        assert.deepEqual(writes, [])
        await reasonInput.fill(reason)
      }
      const receipt = page.waitForResponse(res => res.url().endsWith('/decision') && res.request().method() === 'POST')
      await confirm.click()
      const result = await receipt
      assert.equal(result.status(), 200)
      assert.equal((await result.json()).errorCode, 'Success')
      assert.equal(result.request().postDataJSON().reason, reason)
      assert.deepEqual(writes, ['POST'])
      await row.waitFor({ state: 'detached' })
    }
    assert.equal(privateRequests.length > 0, needsPrivate)
  } else if (scenario === 'missing') {
    assert.equal(response.status(), 404)
    await detail.getByRole('status').getByRole('button').waitFor()
    assert.equal(await detail.locator('img[src^="blob:"]').count(), 0)
    assert.equal(await detail.locator('button').last().isDisabled(), true)
  } else {
    if (scenario === 'retry') {
      assert.equal(response.status(), 503)
      const retryButton = detail.getByRole('status').getByRole('button')
      await retryButton.waitFor()
      assert.equal(await detail.locator('button').last().isDisabled(), true)
      assert.equal(await detail.locator('img[src^="blob:"]').count(), 0)
      assert.deepEqual(writes, [])
      await retryButton.click()
    } else {
      assert.equal(response.status(), 200)
    }
    const img = detail.locator('img[src^="blob:"]').first()
    await img.waitFor()
    assert.equal(await img.evaluate(image => image.decode().then(() => image.naturalWidth)), 256)
    if (scenario === 'ready') {
      assert.ok(await detail.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
    }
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
