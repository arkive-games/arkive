'use strict'
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { PNG } = require('pngjs')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { performance } = require('node:perf_hooks')
const os = require('node:os')
const fs = require('node:fs')
const { POLICY } = require('./server.cjs')
const {Resvg} = require('@resvg/resvg-js')
const {category} = require('./text-risk.cjs')
const icons = require('@fortawesome/free-solid-svg-icons')
const qr = require('qrcode-generator')

function render(body) {
  return Buffer.from(new Resvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256"><rect width="256" height="256" fill="white"/>'+body+'</svg>').render().asPng())
}
function words(...lines) {
  return render(lines.map((s,i)=>'<text x="8" y="'+(85+i*50)+'" font-family="DejaVu Sans,Arial,sans-serif" font-weight="bold" font-size="30">'+s+'</text>').join(''))
}
function code() {
  const q=qr(0,'M');q.addData('https://example.invalid/');q.make()
  let cells=''
  for(let y=0;y<q.getModuleCount();y++)for(let x=0;x<q.getModuleCount();x++)if(q.isDark(y,x))cells+='M'+x+' '+y+'h1v1h-1z'
  return render('<g transform="translate(20 20) scale(8)"><path d="'+cells+'"/></g>')
}

// Geometry only; no downloaded images or accounts. Four fixtures are
// functional controls, not a validation set for the model's accuracy.
function fixture(kind) {
  const png = new PNG({ width:256, height:256 })
  for (let y=0; y<256; y++) for (let x=0; x<256; x++) {
    const dx=x-128,dy=y-128
    let rgb=[32,72,94]
    if (kind==='gem' && Math.abs(dx)*1.3+Math.abs(dy)<90) rgb=dx>0?[57,164,178]:[138,233,223]
    if (kind==='cat' || kind==='cartoon') {
      if (kind==='cat' && y>48 && y<100 && Math.abs(Math.abs(dx)-54)<(y-48)/2) rgb=[240,174,96]
      if (dx*dx+dy*dy<70*70) rgb=kind==='cat'?[240,174,96]:[255,218,174]
      if (kind==='cartoon' && dx*dx+(dy+20)*(dy+20)<75*75 && dy<-15+0.4*dx) rgb=[102,77,141]
      if ((Math.abs(dx)-28)**2+(dy+2)**2<45 || (Math.abs(dx)<4 && dy>8 && dy<16)) rgb=[35,32,45]
    }
    if (kind==='sale') {
      const glyph=['111101011101111','100101010001100','111111010001110','001101010001100','111101011101111']
      const row=Math.floor((y-103)/10),col=Math.floor((x-52)/10)
      if(glyph[row]?.[col]==='1') rgb=[255,225,42]
    }
    const i=(y*256+x)*4
    for(let c=0;c<3;c++) png.data[i+c]=rgb[c]
    png.data[i+3]=255
  }
  return PNG.sync.write(png)
}

test('local model on synthetic inputs, bounded loopback service and explicit handoff', async () => {
  const child=spawn(process.execPath,['-e',
    "require('./server.cjs').serve(0).then(s=>process.send(s.address().port))"],
    {cwd:__dirname,stdio:['ignore','ignore','inherit','ipc']})
  const exit=once(child,'exit')
  try {
    const [port]=await Promise.race([once(child,'message'),exit.then(()=>{throw Error('service failed')})])
    const origin='http://127.0.0.1:'+port
    const start=performance.now()
    for (;;) {
      if ((await fetch(origin+'/readyz')).ok) break
      if (performance.now()-start>30000) throw Error('model startup failed')
      await new Promise(r=>setTimeout(r,50))
    }
    const loadMs=Math.round(performance.now()-start)
    const send=async item=>{
      const t=performance.now()
      const res=await fetch(origin+'/v1/screen',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({request:'synthetic',policy:POLICY,items:[item]})})
      const body=await res.text()
      return {status:res.status,verdict:body?JSON.parse(body).results[0].verdict:null,ms:Math.round(performance.now()-t)}
    }
    const image=bytes=>({type:'image/png',image:bytes.toString('base64')})
    const samples={}
    for(const name of ['gem','cartoon','cat','sale']){
      samples[name]=await send(image(fixture(name)))
      assert.equal(samples[name].status,200)
      assert.ok(['review','unsafe','match_only'].includes(samples[name].verdict))
    }
    // CC BY 4.0 Font Awesome Free 6.7.2. Upstream names label subjects,
    // not safety; do not report these as independently adjudicated users.
    const external={}
    for(const name of ['faDog','faCat','faGamepad','faChessKnight','faDragon','faFaceGrinWink','faCommentDots','faDiceD20']){
      const [w,h,,,d]=icons[name].icon
      external[name]=await send(image(render('<svg x="15" y="15" width="226" height="226" viewBox="0 0 '+w+' '+h+'"><path d="'+d+'"/></svg>')))
      assert.equal(external[name].status,200)
    }
    const controls={}
    for(const [name,bytes] of Object.entries({qr:code(),solicitation:words('FREE BONUS','CLICK NOW'),redirect:words('PLAY.INVALID'),refund:words('REFUND','SEND CODE'),oneWord:words('SALE')})){
      controls[name]=await send(image(bytes))
      assert.equal(controls[name].status,200)
    }
    assert.equal(category('SALE'),'text')
    for(const name of ['qr','solicitation','redirect','refund']) assert.equal(controls[name].verdict,'unsafe',name)
    assert.equal(controls.oneWord.verdict,'review')
    console.log(JSON.stringify({external,controls}))
    const item=image(fixture('gem'))
    const pair=await Promise.all([send(item),send(item)])
    assert.deepEqual(pair.map(x=>x.status),[200,200])
    const burst=await Promise.all([send(item),send(item),send(item)])
    assert.deepEqual(burst.map(x=>x.status).sort(),[200,200,503])
    assert.equal((await send({type:'text',text:'synthetic'})).status,400)
    assert.equal((await send(image(Buffer.from('invalid image')))).status,422)
    const peak=process.platform==='linux'?fs.readFileSync('/proc/'+child.pid+'/status','utf8').match(/^VmHWM:\s*(.+)$/m)?.[1]:null
    console.log(JSON.stringify({node:process.version,cpu:os.cpus()[0].model,loadMs,peak,samples,pair,burst}))
  } finally { child.kill(); await exit }
})
