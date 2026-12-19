import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const origin = process.env.ARKIVE_BROWSER_ORIGIN
assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/)
const [admin, player] = JSON.parse(readFileSync(0, 'utf8'))
const locale = JSON.parse(readFileSync(new URL('../apps/meta/src/contentModerationLocale.json', import.meta.url), 'utf8'))
const browser = await chromium.launch()
try {
  const open = async token => {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: {width:1440,height:1000} })
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
    if (token) await context.addCookies([{name:'arkive_auth',value:token,url:origin,httpOnly:true}])
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    return page
  }
  const page = await open(player)
  const toMarker = async p => {
    await p.goto(origin + '/#glimmith/tutorial')
    await p.getByTestId('marker-search').fill('0479')
    await p.getByTestId('search-results').getByRole('button').first().click()
    await p.getByTestId('marker-detail-drawer').getByRole('tab').nth(1).click()
    await p.getByTestId('marker-comment-body').waitFor()
  }
  await toMarker(page)
  const body = 'Two synthetic marker attachments'
  await page.getByTestId('marker-comment-body').fill(body)
  const samples = await page.evaluate(() => {
    const c=document.createElement('canvas')
    c.width=48; c.height=64
    const g=c.getContext('2d')
    return ['red','blue'].map(color=>{g.fillStyle=color;g.fillRect(0,0,c.width,c.height);return c.toDataURL().split(',')[1]})
  })
  await page.getByTestId('marker-comment-attachment').setInputFiles(samples.map((b,i)=>({name:'sample-'+i+'.png',mimeType:'image/png',buffer:Buffer.from(b,'base64')})))
  const publish=page.getByTestId('marker-comment-composer').getByRole('button').last()
  await page.route('**/comments/with-images?*',route=>route.fulfill({status:503,body:'{}'}),{times:1})
  await publish.click()
  await page.getByTestId('marker-comment-submit-error').waitFor()
  assert.equal(await page.getByTestId('marker-comment-body').inputValue(),body)
  assert.equal(await page.getByTestId('marker-comment-previews').locator('img').count(),2)
  const received=page.waitForResponse(r=>r.url().includes('/comments/with-images') && r.request().method()==='POST')
  await publish.click()
  const response=await received
  assert.equal(response.status(),200,await response.text())
  const target=new URL(response.url())
  target.pathname=target.pathname.replace('/with-images','')
  const reviewer=await open(admin)
  const attachmentResponses=[]
  reviewer.on('response',r=>{if (/\/revisions\/1\/attachments\//.test(r.url()) && r.status()===200) attachmentResponses.push(r.url())})
  await reviewer.goto(origin+'/#moderation')
  await reviewer.getByTestId('content-review-row').filter({hasText:body}).getByRole('button').click()
  const detail=reviewer.getByTestId('content-review-detail')
  const images=detail.locator('img[src^="blob:"]')
  await images.nth(1).waitFor()
  assert.deepEqual(await images.evaluateAll(arr=>Promise.all(arr.map(async im=>{await im.decode();return im.naturalWidth}))),[48,48])
  const urls=[...new Set(attachmentResponses)].map(url=>new URL('../community/media/'+url.split('/').at(-1),target).pathname)
  assert.equal(urls.length,2)
  const anon=await open()
  await anon.goto(origin)
  const check=async(count,status)=>{
    const actual=await anon.evaluate(async ({target,urls})=>{
      const list=await (await fetch(target,{cache:'no-store'})).json()
      const images=await Promise.all(urls.map(async url=>{const r=await fetch(url,{cache:'no-store'});return [r.status,r.headers.get('cache-control')]}))
      return {count:list.data.count,images,urls:(list.data.results?.[0]?.attachments??[]).map(f=>f.url)}
    },{target:target.href,urls})
    assert.deepEqual({...actual,urls:actual.urls.sort()},{count,images:urls.map(()=>[status,'private, no-store']),urls:count?[...urls].sort():[]})
  }
  await check(0,404)
  const btn=key=>detail.getByRole('button',{name:new RegExp('^('+Object.values(locale).map(x=>x[key]).join('|')+')$')})
  await btn('approve').click()
  const reason=detail.locator('#approval-reason')
  if(await reason.isVisible()) await reason.fill('Reviewed both marker images')
  const decision=reviewer.waitForResponse(r=>r.url().endsWith('/decision'))
  await btn('confirmApprove').click()
  assert.equal((await decision).status(),200)
  await check(1,200)
  await page.reload()
  await toMarker(page)
  page.once('dialog',dialog=>dialog.accept())
  const removed=page.waitForResponse(r=>r.request().method()==='DELETE' && r.url().includes('/map-markers/comments/'))
  await page.getByTestId('marker-comment-delete').click()
  assert.equal((await removed).status(),200)
  await check(0,404)
} finally {
  await browser.close()
}
