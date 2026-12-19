// Called by the Linux release process test with isolated accounts and a built portal.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const origin = process.env.ARKIVE_BROWSER_ORIGIN
assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/)
const missing = process.argv[2] === 'missing'
const [, token] = JSON.parse(readFileSync(0, 'utf8'))
const browser = await chromium.launch()
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block' })
  await ctx.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort())
  await ctx.addCookies([{ name:'arkive_auth',value:token,url:origin,httpOnly:true }])
  let page = await ctx.newPage()
  page.setDefaultTimeout(15000)
  const mode = page.waitForResponse(r => r.url().endsWith('/forum/post-intake'))
  await page.goto(origin+'/#forum/new')
  assert.equal((await (await mode).json()).data.enabled,true)
  const png = await page.evaluate(() => {
    const c=document.createElement('canvas');c.width=c.height=64
    const g=c.getContext('2d');g.fillStyle='blue';g.fillRect(0,0,64,64)
    return c.toDataURL().split(',')[1]
  })
  const file={name:'release.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')}
  await page.locator('#forum-post-title').fill('Release browser post')
  await page.locator('#forum-post-content').fill('Synthetic complete release submission')
  const chooser=page.waitForEvent('filechooser')
  await page.locator('.forum-rich-toolbar button:has(svg.tabler-icon-photo)').click()
  await (await chooser).setFiles(file)
  const sent=page.waitForResponse(r=>r.url().endsWith('/forum/posts/submit'))
  await page.locator('.forum-publish-submit').click()
  assert.equal((await sent).status(),missing?503:200)
  if(missing){
    assert.equal(await page.locator('#forum-post-title').inputValue(),'Release browser post')
    assert.equal(await page.locator('.forum-editor-video').count(),1)
  }
  page=await ctx.newPage()
  page.setDefaultTimeout(15000)
  const mapMode=page.waitForResponse(r=>r.url().includes('/map-markers/comment-intake?game=glimmith'))
  await page.goto(origin+'/#glimmith/tutorial')
  await page.getByTestId('marker-search').fill('0479')
  await page.getByTestId('search-results').getByRole('button').first().click()
  await page.getByTestId('marker-detail-drawer').getByRole('tab').nth(1).click()
  assert.equal((await (await mapMode).json()).data.enabled,true)
  await page.getByTestId('marker-comment-body').fill('Release browser map')
  await page.getByTestId('marker-comment-attachment').setInputFiles(file)
  const submitted=page.waitForResponse(r=>r.url().includes('/comments/with-images?'))
  await page.getByTestId('marker-comment-composer').getByRole('button').last().click()
  const receipt=await submitted
  assert.equal(new URL(receipt.url()).searchParams.get('mode'),'private')
  assert.equal(receipt.status(),missing?503:200)
  if(missing){
    await page.getByTestId('marker-comment-submit-error').waitFor()
    assert.equal(await page.getByTestId('marker-comment-body').inputValue(),'Release browser map')
    assert.equal(await page.getByTestId('marker-comment-previews').locator('img').count(),1)
  } else assert.equal((await receipt.json()).data.acceptedImages,1)
} finally { await browser.close() }
