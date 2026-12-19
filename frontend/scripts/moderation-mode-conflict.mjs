import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const origin=process.env.ARKIVE_BROWSER_ORIGIN
assert.match(origin??'',/^http:\/\/127\.0\.0\.1:\d+$/)
const [,author]=JSON.parse(readFileSync(0,'utf8'))
const browser=await chromium.launch()
try {
  const ctx=await browser.newContext({serviceWorkers:'block'})
  await ctx.route('**/*', r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  await ctx.addCookies([{name:'arkive_auth',value:author,url:origin,httpOnly:true}])
  for(const forum of [true,false]){
    const page=await ctx.newPage()
    let writes=0
    const endpoint=forum?'/forum/post-intake':'/map-markers/comment-intake'
    page.on('request',r=>{if(r.method()==='POST' && /\/(forum\/posts|map-markers\/comments)/.test(r.url())) writes++})
    const mode=()=>page.waitForResponse(r=>new URL(r.url()).pathname.endsWith(endpoint))
    const initial=mode()
    await page.goto(origin+(forum?'/#forum/new':'/#glimmith/tutorial'))
    if(!forum){
      await page.getByTestId('marker-search').fill('0479')
      await page.getByTestId('search-results').getByRole('button').first().click()
      await page.getByTestId('marker-detail-drawer').getByRole('tab').nth(1).click()
    }
    assert.equal((await (await initial).json()).data.enabled,true)
    const input=forum?page.locator('#forum-post-content'):page.getByTestId('marker-comment-body')
    if(forum) await page.locator('#forum-post-title').fill('Conflicting replicas')
    await input.fill('Keep this local draft')
    const next=mode()
    const rejection=page.waitForResponse(r=>r.request().method()==='POST' && /\/(forum\/posts|map-markers\/comments)/.test(r.url()))
    await (forum?page.locator('.forum-publish-submit'):page.getByTestId('marker-comment-composer').getByRole('button').last()).click()
    assert.equal((await rejection).status(),forum?503:409)
    assert.equal((await (await next).json()).data.enabled,false)
    assert.equal(await input.inputValue(),'Keep this local draft')
    assert.equal(writes,1)
    await page.close()
  }
} finally { await browser.close() }
