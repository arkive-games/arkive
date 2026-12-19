// Runs after the release browser has published one image in each editor and
// the release executable has restarted with intake off against the same DB.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const origin = process.env.ARKIVE_BROWSER_ORIGIN
assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/)
const [admin, author] = JSON.parse(readFileSync(0, 'utf8'))
const postNo = process.argv[2]
assert.match(postNo, /^[1-9]\d*$/)
const copy = JSON.parse(readFileSync(new URL('../apps/meta/src/contentModerationLocale.json', import.meta.url)))
const browser = await chromium.launch()
try {
  const open = async token => {
    const context = await browser.newContext({ serviceWorkers: 'block', locale: 'en-US' })
    await context.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort())
    await context.addCookies([{ name:'arkive_auth', value:token, url:origin, httpOnly:true }])
    return context.newPage()
  }
  const page = await open(author), reviewer = await open(admin)
  await page.goto(origin)
  const bytes = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width=72; c.height=66
    const g=c.getContext('2d'); g.fillStyle='orange'; g.fillRect(0,0,72,66)
    return c.toDataURL().split(',')[1]
  })
  const replacement = {name:'replacement.png', mimeType:'image/png', buffer:Buffer.from(bytes,'base64')}
  for (const forum of [true,false]) {
    let previous = forum ? 'Release browser post' : 'Release browser map'
    for (const remove of [false,true]) {
      const text = (forum?'Forum':'Map')+(remove?' removed':' replaced')
      await page.goto('about:blank')
      await page.goto(origin+(forum?'/#forum':'/#glimmith/tutorial'))
      if (forum) {
        const card = page.locator(`.forum-post-list article[data-post-no="${postNo}"]`)
        const link = card.getByRole('link').filter({has: page.getByRole('heading',{name:previous,exact:true})})
        await link.click()
        await page.locator(`#forum-discussion-${postNo}`).waitFor({state:'visible'})
        await page.locator('.forum-detail-owner-actions button').first().click()
        await page.locator('.forum-detail-edit-title').fill(text)
        const group = page.locator('.forum-detail-edit-actions fieldset')
        if (remove) {
          await group.getByRole('button',{name:'Remove image 1',exact:true}).click()
          const confirm = group.locator('input[type=checkbox]')
          await confirm.check()
        } else await group.locator('input[type=file]').first().setInputFiles(replacement)
      } else {
        await page.getByTestId('marker-search').fill('0479')
        await page.getByTestId('search-results').getByRole('button').first().click()
        await page.getByTestId('marker-detail-drawer').getByRole('tab').nth(1).click()
        await page.getByTestId('marker-comments').locator('article').filter({hasText:previous}).getByTestId('marker-comment-edit').click()
        await page.getByTestId('marker-comment-edit-body').fill(text)
        await page.getByTestId('marker-edit-remove').click()
        if (remove) await page.getByTestId('marker-comments').getByRole('checkbox').check()
        else await page.getByTestId('marker-edit-files').setInputFiles(replacement)
      }
      const receipt = page.waitForResponse(r=>r.url().endsWith('/edit-revision') && r.request().method()==='PUT')
      await (forum?page.locator('.forum-detail-edit-actions button:has(svg.tabler-icon-check)'):page.getByTestId('marker-edit-submit')).click()
      const r=await receipt; assert.equal(r.status(),200,await r.text())
      if (forum) assert.equal(new URL(r.url()).pathname,`/api/v1/core/forum/posts/${postNo}/edit-revision`)
      const state=(await r.json()).data
      assert.equal(state.complete,true); assert.equal(state.images.length,remove?0:1)
      assert.equal(state.revision,remove?3:2)
      await reviewer.goto('about:blank'); await reviewer.goto(origin+'/#moderation')
      await reviewer.getByTestId('content-review-row').filter({hasText:text}).getByRole('button').click()
      const detail=reviewer.getByTestId('content-review-detail'), images=detail.locator('img[src^="blob:"]')
      if (remove) assert.equal(await images.count(),0)
      else { await images.first().waitFor(); assert.equal(await images.first().evaluate(async i=>{await i.decode();return i.naturalWidth}),72) }
      const button=k=>detail.getByRole('button',{name:new RegExp('^('+Object.values(copy).map(x=>x[k]).join('|')+')$')})
      await button('approve').click()
      const reason=detail.locator('#approval-reason')
      if(await reason.isVisible()) await reason.fill('Reviewed complete synthetic maintenance edit')
      const approved=reviewer.waitForResponse(r=>r.url().endsWith('/decision'))
      await button('confirmApprove').click(); assert.equal((await approved).status(),200)
      previous=text
    }
  }
} finally { await browser.close() }
