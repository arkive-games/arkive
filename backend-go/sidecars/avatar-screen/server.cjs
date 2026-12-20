'use strict'
const http = require('node:http')
const { Worker, parentPort, isMainThread } = require('node:worker_threads')
const POLICY = 'arkive-avatar-mobilenet-ocr7-qr-triage-v3'
const LIMIT = 512 * 1024

async function runWorker() {
  const { loadModel, score } = require('./model.cjs')
  const model = await loadModel()
  parentPort.on('message', async ({ data, type }) => {
    try { parentPort.postMessage((await score(model, Buffer.from(data,'base64'), type)).verdict) }
    catch { parentPort.postMessage(null) }
  })
  parentPort.postMessage('ready')
}

async function serve(port) {
  const worker = new Worker(__filename)
  let ready = false, admitted = 0, tail = Promise.resolve(), finish
  worker.on('message', result => {
    if (result === 'ready') { ready = true; return }
    const done = finish
    finish = undefined
    done?.(result)
  })
  worker.on('error', () => { ready = false })
  worker.on('exit', () => { ready = false; finish?.(null); finish = undefined; server.close(); process.exitCode = 1 })
  const server = http.createServer({ maxHeaderSize: 2048, requestTimeout: 2000, headersTimeout: 2000 }, async (req,res) => {
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Connection','close')
    const end = (code,body) => { if (!res.destroyed && !res.writableEnded) { res.writeHead(code,{'Content-Type':'application/json'}); res.end(body) } }
    if (req.method === 'GET' && req.url === '/readyz') return end(ready ? 200 : 503)
    if (req.method !== 'POST' || req.url !== '/v1/screen') return end(404)
    if (!ready || admitted >= 2) return end(503)
    if (req.headers['content-type'] !== 'application/json' || !/^[1-9]\d*$/.test(req.headers['content-length'] || '') ||
        Number(req.headers['content-length']) > LIMIT) return end(400)
    admitted++
    let expired = false, running = false
    const timer = setTimeout(() => {
      expired = true
      end(503)
      req.destroy()
      if (running) void worker.terminate() // Supervisor reloads a stuck model.
    }, 1700)
    try {
      const chunks = []
      let size = 0
      for await (const part of req) {
        size += part.length
        if (size > LIMIT) throw Error()
        chunks.push(part)
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (Object.keys(body).sort().join() !== 'items,policy,request' || body.policy !== POLICY ||
          typeof body.request !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(body.request) ||
          !Array.isArray(body.items) || body.items.length !== 1) throw Error()
      const item = body.items[0]
      if (Object.keys(item).sort().join() !== 'image,type' || !['image/jpeg','image/png'].includes(item.type) ||
          typeof item.image !== 'string' || !item.image.length || item.image.length % 4 ||
          !/^[a-zA-Z0-9+/]+={0,2}$/.test(item.image)) throw Error()
      const job = tail.then(async () => {
        if (expired || res.destroyed || !ready) return null
        running = true
        try {
          return await new Promise(resolve => { finish = resolve; worker.postMessage({ data:item.image, type:item.type }) })
        } finally { running = false }
      })
      tail = job.catch(() => null)
      const result = await job
      if (!['unsafe','review','match_only'].includes(result)) return end(422)
      end(200, JSON.stringify({ request:body.request, policy:POLICY, results:[{ index:0, verdict:result }] }))
    } catch { end(400) }
    finally { clearTimeout(timer); admitted-- }
  })
  server.maxConnections = 8
  server.listen(port,'127.0.0.1')
  return server
}
module.exports = { serve, POLICY }
if (!isMainThread) runWorker().catch(() => process.exit(1))
else if (require.main === module) {
  const port = Number(process.env.MODERATION_AVATAR_TRIAGE_PORT)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Set a loopback port')
  serve(port).catch(() => process.exit(1))
}
