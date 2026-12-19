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
    return ['red','blue','green'].map(color=>{g.fillStyle=color;g.fillRect(0,0,c.width,c.height);return c.toDataURL().split(',')[1]})
  })
  await page.getByTestId('marker-comment-attachment').setInputFiles(samples.slice(0,2).map((b,i)=>({name:'sample-'+i+'.png',mimeType:'image/png',buffer:Buffer.from(b,'base64')})))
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
  const parentId=(await response.json()).data.comment.id
  const api=target.pathname.split('/map-markers/')[0]
  const call=async(p,path,method='GET',payload)=>{
    const res=await p.request.fetch(origin+path,{method,...(payload?{data:payload}:{})})
    return {status:res.status(),data:res.headers()['content-type']?.includes('json')?(await res.json()).data:null}
  }
  const read=async(p,path)=>{const res=await call(p,path);assert.equal(res.status,200,path);return res.data}
  const upload={name:'replacement.png',mimeType:'image/png',buffer:Buffer.from(samples[2],'base64')}
  const row=(p,body)=>p.getByTestId('marker-comments').locator('article').filter({hasText:body})
  const refresh=async p=>{await p.reload();await toMarker(p)}
  await refresh(page)
  const sendReply=async(text,wait=true)=>{
    await row(page,body).locator('button:has(svg.tabler-icon-arrow-back-up)').click()
    await page.getByTestId('marker-comment-body').fill(text)
    await page.getByTestId('marker-comment-attachment').setInputFiles(upload)
    const receipt=page.waitForResponse(r=>r.url().includes('/comments/with-images') && r.request().method()==='POST')
    await publish.click()
    if (!wait) return {receipt}
    const reply=await receipt
    assert.equal(reply.status(),200,await reply.text())
    await page.getByTestId('marker-comment-replying').waitFor({state:'hidden'})
    return (await reply.json()).data.comment.id
  }
  const units=async text=>(await read(reviewer,api+'/moderation/units?state=pending')).results.find(x=>x.candidate.body===text)
  const decide=async(u,decision)=>call(reviewer,api+'/moderation/units/'+u.id+'/decision','POST',{
    expectedRevision:u.revision,decision,classification:decision==='approve'?'quality':'serious',reason:'Synthetic decision',evidence:'Synthetic evidence',qualificationCredit:false,
  })
  const correct=async(u)=>{
    const appeal=await call(page,api+'/moderation/cases/appeals','POST',{unitId:u.id,reason:'Synthetic appeal'})
    assert.equal(appeal.status,201)
    const correction=await call(reviewer,api+'/moderation/cases/'+appeal.data.id+'/decision','POST',{expectedRevision:1,outcome:'overturned',reason:'Correct synthetic penalty',reviewedContentRevision:u.revision})
    assert.equal(correction.status,200)
  }
  const children=()=>read(anon,api+'/map-markers/comments/'+parentId+'/replies')
  await sendReply('Published reply')
  const published=(await children()).results[0]
  assert.equal(published.body,'Published reply')
  await sendReply('Expired reply')
  const expired=await units('Expired reply')
  assert.equal((await decide(expired,'reject')).status,200)
  assert.equal((await call(page,'/api/fixture/expire','POST')).status,200)
  await correct(expired)
  assert.equal((await children()).count,1)
  await sendReply('Stale appeal')
  const stale=await units('Stale appeal')
  await row(page,body).getByTestId('marker-comment-edit').click()
  const editBody=page.getByTestId('marker-comment-edit-body')
  const save=page.getByTestId('marker-edit-submit')
  await editBody.fill('Replacement parent')
  await page.getByTestId('marker-edit-remove').nth(1).click()
  await page.getByTestId('marker-edit-files').setInputFiles(upload)
  await page.route('**/edit-revision',route=>route.request().method()==='PUT'?route.fulfill({status:503,body:'{}'}):route.continue(),{times:1})
  await save.click()
  await page.getByTestId('marker-comment-error').waitFor()
  assert.equal(await editBody.inputValue(),'Replacement parent')
  assert.equal(await page.getByTestId('marker-edit-remove').count(),2)
  assert.ok(await page.getByText(upload.name,{exact:true}).isVisible())
  const submitEdit=async()=>{
    const saved=page.waitForResponse(r=>r.request().method()==='PUT' && r.url().endsWith('/edit-revision'))
    await save.click()
    const r=await saved
    assert.equal(r.status(),200,await r.text())
    await editBody.waitFor({state:'hidden'})
    return (await r.json()).data
  }
  const candidate=await submitEdit()
  assert.equal(candidate.revision,2)
  const current=()=>read(anon,target.pathname+target.search)
  assert.equal((await current()).results[0].body,body)
  await toMarker(anon)
  await row(anon,body).waitFor()
  await check(1,200)
  const publicMedia=id=>api+'/community/media/'+id
  for(const f of candidate.images) assert.equal((await anon.request.get(origin+publicMedia(f.id))).status(),404)
  await reviewer.reload()
  await reviewer.getByTestId('content-review-row').filter({hasText:'Replacement parent'}).getByRole('button').click()
  await images.nth(1).waitFor()
  assert.deepEqual(await images.evaluateAll(arr=>Promise.all(arr.map(async im=>{await im.decode();return im.naturalWidth}))),[48,48])
  await btn('approve').click()
  if(await reason.isVisible()) await reason.fill('Verified complete replacement')
  const {receipt:late}=await sendReply('Late reply',false)
  assert.equal((await page.request.get(origin+'/api/fixture/check-started',{timeout:5000})).status(),200)
  const replaced=reviewer.waitForResponse(r=>r.url().endsWith('/decision'))
  await btn('confirmApprove').click()
  assert.equal((await replaced).status(),200)
  assert.equal((await call(page,'/api/fixture/release','POST')).status,200)
  assert.equal((await late).status(),200)
  const live=(await current()).results[0]
  assert.equal(live.body,'Replacement parent')
  await refresh(anon)
  await row(anon,live.body).waitFor()
  assert.deepEqual(live.attachments.map(f=>f.id),candidate.images.map(f=>f.id))
  for(const url of urls) assert.equal((await anon.request.get(origin+url)).status(),404)
  assert.deepEqual((await children()).results.map(x=>x.id),[published.id])
  const old=await units('Late reply')
  assert.equal((await decide(old,'approve')).status,409)
  assert.equal((await decide(stale,'reject')).status,200)
  await correct(stale)
  assert.equal((await children()).count,1)
  const editReply=async(before,after,replace)=>{
    await refresh(page)
    const parent=row(page,'Replacement parent')
    await parent.getByRole('button').last().click()
    await row(page,before).getByTestId('marker-comment-edit').click()
    await editBody.fill(after)
    if(replace){
      await page.getByTestId('marker-edit-remove').click()
      await page.getByTestId('marker-edit-files').setInputFiles(upload)
    }
    return submitEdit()
  }
  await editReply('Late reply','Reconfirmed reply',false)
  await editReply('Expired reply','Replacement after appeal',true)
  const finalChildren=(await children()).results
  assert.deepEqual(finalChildren.map(x=>x.body).sort(),['Published reply','Reconfirmed reply','Replacement after appeal'].sort())
  await page.reload()
  await toMarker(page)
  page.once('dialog',dialog=>dialog.accept())
  const removed=page.waitForResponse(r=>r.request().method()==='DELETE' && r.url().includes('/map-markers/comments/'))
  await page.getByTestId('marker-comment-delete').click()
  assert.equal((await removed).status(),200)
  await check(0,404)
  assert.equal((await call(anon,api+'/map-markers/comments/'+parentId+'/replies')).status,404)
  for(const f of [...live.attachments,...finalChildren.flatMap(x=>x.attachments)]) assert.equal((await anon.request.get(origin+f.url)).status(),404)
  assert.equal((await call(page,'/api/fixture/historical','POST')).status,200)
  await refresh(page)
  await row(page,'Historical comment').getByTestId('marker-comment-edit').click()
  await editBody.fill('Historical without images')
  assert.equal(await save.isDisabled(),true)
  const noImages=page.getByTestId('marker-comment-editor').getByRole('checkbox')
  await noImages.check()
  await submitEdit()
  assert.equal((await current()).results[0].body,'Historical comment')
  const historical=await units('Historical without images')
  assert.equal((await decide(historical,'approve')).status,200)
  assert.equal((await current()).results[0].body,'Historical without images')
  assert.equal((await current()).results[0].managedImages,true)
} finally {
  await browser.close()
}
