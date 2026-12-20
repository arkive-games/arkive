import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const origin = process.env.ARKIVE_BROWSER_ORIGIN
assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:\d+$/)
const [, token] = JSON.parse(readFileSync(0, 'utf8'))
const browser = await chromium.launch()
try {
  const user = await browser.newContext({ serviceWorkers: 'block' })
  await user.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort())
  await user.addCookies([{ name: 'arkive_auth', value: token, url: origin, httpOnly: true }])
  const page = await user.newPage()
  await page.goto(origin + '/#account/edit')
  const editor = page.locator('.profile-avatar-editor')
  await editor.getByRole('button').click()
  const dialog = page.getByRole('dialog')
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')
    g.fillStyle = '#498da1'
    g.fillRect(0, 0, 256, 256)
    return c.toDataURL('image/png').split(',')[1]
  })
  await dialog.locator('input[type=file]').setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  const response = page.waitForResponse(r => r.request().method() === 'PUT' && new URL(r.url()).pathname.endsWith('/users/me/avatar'))
  await dialog.locator('.arkive-dialog-primary').click()
  const saved = await response
  assert.equal(saved.status(), 200)
  const { data } = await saved.json()
  assert.match(data.avatarUrl, /\/avatars\/u\//)
  await dialog.waitFor({ state: 'hidden' })
  await page.reload()
  await editor.locator('img').waitFor()
  assert.equal(await editor.locator('img').getAttribute('src'), data.avatarUrl)
  const visitor = await browser.newContext({ serviceWorkers: 'block' })
  const profile = await visitor.request.get(origin + '/api/v1/core/users/uid/' + data.uid)
  assert.equal(profile.status(), 200)
  assert.equal((await profile.json()).data.avatarUrl, data.avatarUrl)
  const url = new URL(data.avatarUrl, origin)
  assert.equal(url.origin, origin)
  const guest = await visitor.newPage()
  await guest.goto(url.href)
  assert.deepEqual(await guest.locator('img').evaluate(async img => {
    await img.decode()
    return [img.naturalWidth, img.naturalHeight]
  }), [256, 256])
} finally {
  await browser.close()
}
