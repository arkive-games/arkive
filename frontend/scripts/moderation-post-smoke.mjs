// Only called by TestForumPostBrowser with synthetic accounts. Every network
// request, including fonts and analytics, is restricted to the test server.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const origin = process.env.ARKIVE_BROWSER_ORIGIN
assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/)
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
  await page.goto(origin + '/#forum/new')
  await page.locator('#forum-post-title').fill('All clear')
  await page.locator('#forum-post-content').fill('All synthetic samples are accounted for')
  const selectSafe = page.waitForEvent('filechooser')
  await page.locator('.forum-rich-toolbar button:has(svg.tabler-icon-photo)').click()
  await (await selectSafe).setFiles(bytes.map((b, i) => ({ name: `safe-${i}.png`, mimeType: 'image/png', buffer: Buffer.from(b, 'base64') })))
  const safe = page.waitForResponse(r => r.url().endsWith('/forum/posts/submit'))
  await send.click()
  const submittedResponse = await safe
  const submitted = await submittedResponse.json()
  assert.ok(Number.isSafeInteger(submitted.data.postNo))
  const anonDetail = new URL('./' + submitted.data.postNo, submittedResponse.url()).href
  const visible = await page.evaluate(async url => {
    const post = await fetch(url, { credentials: 'omit', cache: 'no-store' })
    if (!post.ok) return { status: post.status }
    const { data } = await post.json()
    const images = await Promise.all(data.images.map(i => fetch(i.url, { credentials: 'omit', cache: 'no-store' }).then(r => r.status)))
    return { status: post.status, title: data.title, images }
  }, anonDetail)
  assert.deepEqual(visible, { status: 200, title: 'All clear', images: [200, 200] })
  await page.goto(origin + '/#forum')
  await page.getByText('All clear', {exact:true}).first().click()
  const editing = page.waitForResponse(r => r.url().endsWith('/edit-revision') && r.request().method()==='GET')
  await page.locator('.forum-detail-owner-actions button').first().click()
  assert.equal((await editing).status(),200)
  await page.locator('.forum-detail-edit-title').fill('Missing result')
  await page.locator('.forum-detail-edit-body').fill('Revised synthetic text')
  await page.locator('.forum-detail-edit-actions input[type=file]').nth(1).setInputFiles({name:'replacement.png',mimeType:'image/png',buffer:Buffer.from(bytes[0],'base64')})
  const saved = page.waitForResponse(r => r.url().endsWith('/edit-revision') && r.request().method()==='PUT')
  await page.locator('.forum-detail-edit-actions button:has(svg.tabler-icon-check)').click()
  const savedResponse = await saved
  assert.equal(savedResponse.status(),200)
  const edit = (await savedResponse.json()).data
  assert.equal(edit.revision,2)
  assert.equal(edit.images.length,2)
  const readPublicTitle=()=>page.evaluate(async url=>(await (await fetch(url,{credentials:'omit',cache:'no-store'})).json()).data.title,anonDetail)
  assert.equal(await readPublicTitle(),'All clear')
  await reviewer.reload()
  await reviewer.getByTestId('content-review-row').filter({hasText:'Missing result'}).getByRole('button').click()
  await detail.locator('img[src^="blob:"]').nth(1).waitFor()
  await btn('approve').click()
  if (await reason.isVisible()) await reason.fill('Reviewed complete replacement')
  const approved=reviewer.waitForResponse(r=>r.url().endsWith('/decision'))
  await btn('confirmApprove').click()
  assert.equal((await approved).status(),200)
  assert.equal(await readPublicTitle(),'Missing result')
  console.log('Verified retained draft, two reviewed images, explicit approval and automatic publication of a second complete player submission.')
} finally {
  await browser.close()
}
