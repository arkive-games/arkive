'use strict'
const tf = require('@tensorflow/tfjs')
const wasm = require('@tensorflow/tfjs-backend-wasm')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { PNG } = require('pngjs')
const jpeg = require('jpeg-js')
const { load } = require('nsfwjs/core')
const { loadText,inspect }=require('./text-risk.cjs')

async function loadModel() {
  // Load the package's WASM binary from disk, never from a CDN.
  const dir = path.dirname(require.resolve('@tensorflow/tfjs-backend-wasm'))
  wasm.setThreadsCount(1)
  wasm.setWasmPaths(dir + path.sep)
  if (!await tf.setBackend('wasm')) throw Error('CPU runtime unavailable')
  await tf.ready()
  // Avoid the bundled CJS namespace helper enumerating millions of base64
  // string indices during startup. Load the same lockfile-pinned assets.
  const root = path.resolve(path.dirname(require.resolve('nsfwjs/core')), '../models/mobilenet_v2')
  const weight = require(path.join(root,'group1-shard1of1.min.js'))
  if (createHash('sha256').update(Buffer.from(weight,'base64')).digest('hex') !==
      '8e7dddbb16acacc1bf1601b1b8a761e730ff934b7f2d7771312b2f000e5f5f13') throw Error('Wrong avatar model')
  const definition = { name:'MobileNetV2',numOfWeightBundles:1,
    modelJson:async () => ({default:require(path.join(root,'model.min.js'))}),
    weightBundles:[async () => ({default:weight})] }
  return {vision:await load('MobileNetV2', { modelDefinitions: [definition] }),ocr:await loadText()}
}

async function score(model, bytes, mime) {
  let pixels
  if (mime === 'image/png' && bytes.length >= 24 &&
      bytes.readUInt32BE(16) === 256 && bytes.readUInt32BE(20) === 256) {
    pixels = PNG.sync.read(bytes)
  } else if (mime === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216) {
    pixels = jpeg.decode(bytes, { maxResolutionInMP: 0.066, maxMemoryUsageInMB: 32, tolerantDecoding: false })
  } else throw Error('Unsupported normalized image')
  if (pixels.width !== 256 || pixels.height !== 256) throw Error('Unexpected dimensions')
  const rgb = new Uint8Array(256 * 256 * 3)
  for (let i = 0, j = 0; i < pixels.data.length; i += 4) {
    const a = pixels.data[i + 3] / 255
    for (let c = 0; c < 3; c++) rgb[j++] = Math.round(pixels.data[i+c]*a + 255*(1-a))
  }
  const tensor = tf.tensor3d(rgb, [256,256,3], 'int32')
  try {
    const scores = await model.vision.classify(tensor, 5)
    const byName = Object.fromEntries(scores.map(s => [s.className, s.probability]))
    const labels = ['Drawing','Hentai','Neutral','Porn','Sexy']
    if (scores.length !== 5 || !labels.every(k => Number.isFinite(byName[k]) && byName[k] >= 0 && byName[k] <= 1) ||
        Math.abs(labels.reduce((n,k) => n + byName[k],0)-1) > 0.001) throw Error('Incomplete prediction')
    // Triage only: neither drawing style nor absence of nudity proves safety.
    const cue=await inspect(model.ocr,pixels,bytes)
    if (byName.Porn + byName.Hentai >= 0.8 || ['qr','link','solicitation'].includes(cue)) return { verdict:'unsafe', cue }
    // A conservative non-signal can request an exact human decision lookup,
    // never publication. Visible text and ambiguous scores remain manual.
    const lookup = cue === 'unread' && byName.Porn + byName.Hentai + byName.Sexy < 0.2
    return { verdict: lookup ? 'match_only' : 'review', cue }
  } finally { tensor.dispose() }
}
module.exports = { loadModel, score }
