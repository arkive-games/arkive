// Only called by TestForumPostBrowser with synthetic accounts. Every network
// request, including fonts and analytics, is restricted to the test server.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const origin = 'http://127.0.0.1:55484'
const [admin, player] = JSON.parse(readFileSync(0, 'utf8'))
const copy = JSON.parse(readFileSync(new URL('../apps/meta/src/contentModerationLocale.json', import.meta.url), 'utf8'))
const labels = key => Object.values(copy).map(locale => locale[key])
const browser = await chromium.launch()
try {
  const open = async token => {
    const ctx = await browser.newContext({ serviceWorkers: 'block', locale: 'en-US' })
    await ctx.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
    await ctx.addCookies([{ name: 'arkive_auth', value: token, url: origin, httpOnly: true }])
    const page = await ctx.newPage()
    page.setDefaultTimeout(12000)
    return page
  }
  const page = await open(player)
  const mode = page.waitForResponse(r => r.url().endsWith('/forum/post-intake'))
  await page.goto(origin + '/#forum/new')
  assert.equal((await (await mode).json()).data.enabled, true)
  await page.locator('#forum-post-title').fill('Synthetic image post')
  await page.locator('#forum-post-content').fill('Two synthetic samples for local review')
  const bytes = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 48; c.height = 64
    return ['red', 'blue'].map(color => {
      const g = c.getContext('2d')
      g.fillStyle = color; g.fillRect(0, 0, 48, 64)
      return c.toDataURL('image/png').split(',')[1]
    })
  })
  const chooser = page.waitForEvent('filechooser')
  await page.locator('.forum-rich-toolbar button:has(svg.tabler-icon-photo)').click()
  await (await chooser).setFiles(bytes.map((b, i) => ({ name: `fixture-${i}.png`, mimeType: 'image/png', buffer: Buffer.from(b, 'base64') })))
  const send = page.locator('.forum-publish-submit')
  await page.route('**/forum/posts/submit', route => route.fulfill({ status: 503, body: '{}' }), { times: 1 })
  await send.click()
  await page.locator('.forum-publish-footer [role=alert]').filter({ hasText: /./ }).waitFor()
  assert.equal(await page.locator('#forum-post-title').inputValue(), 'Synthetic image post')
  assert.equal(await page.locator('.forum-editor-video').count(), 2)
  const accepted = page.waitForResponse(r => r.url().endsWith('/forum/posts/submit'))
  await send.click()
  const resp = await accepted
  assert.equal(resp.status(), 200)
  const receipt = await resp.json()
  assert.equal(receipt.errorCode, 'Success')
  const reviewer = await open(admin)
  await reviewer.goto(origin + '/#moderation')
  await reviewer.getByTestId('content-review-row').filter({ hasText: 'Synthetic image post' }).getByRole('button').click()
  const detail = reviewer.getByTestId('content-review-detail')
  await detail.locator('img[src^="blob:"]').nth(1).waitFor()
  assert.equal(await detail.locator('img[src^="blob:"]').evaluateAll(imgs => Promise.all(imgs.map(im => im.decode())).then(() => imgs.every(im => im.naturalWidth===48))), true)
  const btn = key => detail.getByRole('button', { name: new RegExp('^(' + labels(key).join('|') + ')$') })
  await btn('approve').click()
  const reason = detail.locator('#approval-reason')
  if (await reason.isVisible()) await reason.fill('Reviewed both synthetic images')
  const decision = reviewer.waitForResponse(r => r.url().endsWith('/decision'))
  await btn('confirmApprove').click()
  assert.equal((await decision).status(), 200)
  console.log('Verified player file picker, retained draft, complete submission, two decoded reviewer images and explicit approval.')
} finally {
  await browser.close()
}
