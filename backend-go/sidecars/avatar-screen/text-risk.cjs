'use strict'
const { join } = require('node:path')
const { createWorker, OEM, PSM } = require('tesseract.js')
const jsQR = require('jsqr')

async function loadText() {
  const worker = await createWorker('eng+chi_sim',OEM.LSTM_ONLY,{
    langPath:join(__dirname,'node_modules','.arkive-ocr'),
    cacheMethod:'none',logging:false,logger:()=>{},errorHandler:()=>{}
  })
  await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT,user_defined_dpi:'300'})
  return worker
}

function category(text) {
  const n=text.normalize('NFKC').toLowerCase()
  // Escalation only. A lone commercial word or an art style is not abuse.
  if (/(?:https?:\/\/|www\.)\S|[a-z0-9.-]+\.(?:com|net|org|xyz|invalid)\b/.test(n)) return 'link'
  if (/(?:bonus|prize|reward|refund|loan|free|sale|\u8fd4\u5229|\u4e2d\u5956|\u8d37\u6b3e)/.test(n) &&
      /(?:claim|pay|click|join|call|send|scan|\u626b\u7801|\u52a0\u7fa4|\u9886\u53d6|\u8f6c\u8d26)/.test(n)) return 'solicitation'
  return n.trim() ? 'text' : 'unread'
}

async function inspect(worker, pixels, encoded) {
  const qr=jsQR(new Uint8ClampedArray(pixels.data),pixels.width,pixels.height)
  if(qr) return 'qr' // Do not use, store, log or dereference the payload.
  const result=await worker.recognize(encoded)
  return category(result.data.text)
}
module.exports={loadText,inspect,category}
