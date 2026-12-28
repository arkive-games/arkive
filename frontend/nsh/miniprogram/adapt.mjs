import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const dist = resolve(root, 'dist')
const read = path => readFileSync(path, 'utf8')
const version = '2088de758f2d1c3f'
const source = resolve(root, '../apps/meta/public/fonts/noto-sans', version)
const lock = JSON.parse(read(resolve(root, 'nsh.lock')))
assert.equal(lock.packages.find(item => item.platform === 'miniprogram')?.commit,
  '4818282b7ea42bb5611f1678e175d15293f82438')

function upstream(path, hash) {
  const text = read(resolve(dist, path))
  assert.equal(createHash('sha256').update(text).digest('hex'), hash,
    `Unexpected ${path}. Repackage with the pinned extension before adapting it.`)
  return text
}

const runtime = upstream('nsh/nsh-mp.js', 'b37db447720b09cf19fda210ba4522bdb342fabbc0125757e68bffd5940a9fea')
const page = upstream('pages/index/index.js', 'e8037e01c009ea4b09561c86db1950dcca987ab99c6af8f7651eec9686f66d6b')
const ranges = [...read(resolve(source, 'index.css')).matchAll(/src: url\(.+?sc-([\w-]+)-wght.+\n\s*unicode-range: ([^;]+)/g)]
  .reverse().map(([, id, range]) => ({ id, points: range.split(',').map(item =>
    item.trim().slice(2).split('-').map(value => Number.parseInt(value, 16))) }))
const data = {}
function subsets(locale) {
  const ids = new Set(['latin'])
  const [categories, ...games] = read(resolve(root, 'locales', `${locale}.tsv`)).trim().split('\n')
  const cards = games.map(row => {
    const [, , name, , , summary, bookmark, note = ''] = row.split('\t')
    return name + summary + bookmark + note
  })
  const labels = read(resolve(root, 'locales', `${locale}.txt`)) + categories + cards.join('')
  for (const glyph of labels.replace(/[\r\n\t]/g, '')) {
    const code = glyph.codePointAt(0)
    const face = ranges.find(({ points }) => points.some(([low, high = low]) => low <= code && code <= high))
    assert.ok(face, `No catalog font for U+${code.toString(16)}`)
    ids.add(face.id)
  }
  for (const id of ids) {
    data[id] = readFileSync(resolve(source, `files/noto-sans-sc-${id}-wght-normal.woff2`), 'base64')
  }
  return [...ids]
}

const shared = resolve(root, '../packages/map-shell/src/assets')
const rounded = readFileSync(resolve(shared, 'resource-han-rounded-titles.woff2'), 'base64')
const fonts = { version, chinese: subsets('zh-CN'), english: subsets('en-US'), data, rounded }
copyFileSync(resolve(shared, 'resource-han-rounded-titles.LICENSE.txt'), resolve(dist, 'nsh/title-font-license.txt'))
copyFileSync(resolve(source, 'LICENSE.txt'), resolve(dist, 'nsh/font-license.txt'))
copyFileSync(resolve(import.meta.dirname, 'fonts.cjs'), resolve(dist, 'nsh/fonts.js'))
writeFileSync(resolve(dist, 'nsh/subsets.js'), `module.exports = ${JSON.stringify(fonts)}\n`)
writeFileSync(resolve(dist, 'nsh/nsh-mp.js'), runtime
  .replace('function start(page, host = wxHost(), path = WASM_PATH) {', 'function start(page, fonts, host = wxHost(), path = WASM_PATH) {')
  .replace('tree.add(ops)', `fonts.apply(ops)
    for (const op of ops) {
      if (op[0] === 'im' && op[2]?.startsWith('arkive-voyage:')) {
        op[2] = 'data:image/svg+xml,' + encodeURIComponent(op[2].slice('arkive-voyage:'.length))
      }
    }
    tree.add(ops)`)
  .replace('host.measure(read(fp, fl),', 'host.measure(fonts.measure(read(fp, fl)),')
  .replace('exports.nsh_mp_init()', 'exports.arkive_set_chinese(Number(fonts.chinese))\n    exports.nsh_mp_init()'))
writeFileSync(resolve(dist, 'pages/index/index.js'), page
  .replace('    start(this)', `    require('../../nsh/fonts.js').prepare(wx, require('../../nsh/subsets.js'))
      .then(fonts => !this.unloaded && start(this, fonts))`)
  .replace('        this.app = app', '        if (this.unloaded && app) app.stop()\n        else this.app = app')
  .replace('  onUnload() {', '  onUnload() {\n    this.unloaded = true'))
console.log('Packaged font subsets:', Object.keys(data))
