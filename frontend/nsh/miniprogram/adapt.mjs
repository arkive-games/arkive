import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { mobileMotion } from '../mobile-motion.mjs'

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
const template = upstream('pages/index/index.wxml', '21314f0b25680f44fd921f89f8b2fca65674646d7441ab63b76814156f671243')
const styles = upstream('components/nsh-node/index.wxss', '6b273de646321ff6f11af9ec75b864f51ff679cee4e42503ce2113331148f93a')
const component = upstream('components/nsh-node/index.wxml', '135ce5ce74ee59d956faf1ef59ae95a752888f161d992c5c6cb2ebddf2aa1822')
const tree = upstream('nsh/tree.js', 'dd39c4c8f0693202e5914251f27e932ce6179c5ebc0d49149d7a8b811eeae084')
const app = JSON.parse(upstream('app.json', '928189c879defa00e661272c4f25fc5a7f118ae1e1bd21da0362357bebbb2426'))
const startup = JSON.parse(read(resolve(root, 'locales/startup.json')))
const ranges = [...read(resolve(source, 'index.css')).matchAll(/src: url\(.+?(sc|tc)-([\w-]+)-wght.+\n\s*unicode-range: ([^;]+)/g)]
  .reverse().map(([, family, id, range]) => ({ family, id, points: range.split(',').map(item =>
    item.trim().slice(2).split('-').map(value => Number.parseInt(value, 16))) }))
function subsets(locale, data, shared = {}) {
  const family = locale === 'zh-TW' ? 'tc' : 'sc'
  const ids = new Set(['latin'])
  const [categories, ...games] = read(resolve(root, 'locales', `${locale}.tsv`)).trim().split('\n')
  const cards = games.map(row => {
    const [, , name, , , summary, bookmark, note = ''] = row.split('\t')
    return name + summary + bookmark + note
  })
  const labels = read(resolve(root, 'locales', `${locale}.txt`)) + categories + cards.join('')
  for (const glyph of labels.replace(/[\r\n\t]/g, '')) {
    const code = glyph.codePointAt(0)
    const face = ranges.find(entry => entry.family === family && entry.points.some(([low, high = low]) => low <= code && code <= high))
    if (!face && locale === 'ko-KR' && /\p{Script=Hangul}/u.test(glyph)) continue
    assert.ok(face, `No catalog font for U+${code.toString(16)}`)
    ids.add(face.id)
  }
  for (const id of ids) {
    if (!shared[id] && !data[id]) data[id] = readFileSync(resolve(source, `files/noto-sans-${family}-${id}-wght-normal.woff2`), 'base64')
  }
  return [...ids]
}

const shared = resolve(root, '../packages/map-shell/src/assets')
const rounded = readFileSync(resolve(shared, 'resource-han-rounded-titles.woff2'), 'base64')
const data = {}
const names = read(resolve(root, 'locales/languages.txt')).trimEnd().split(/\r?\n/)
const fonts = { version, chinese: subsets('zh-CN', data), english: subsets('en-US', data), data, rounded, names }
const additional = {}
const traditional = {}
subsets('ja-JP', additional, data)
subsets('ko-KR', additional, data)
subsets('zh-TW', traditional)
copyFileSync(resolve(shared, 'resource-han-rounded-titles.LICENSE.txt'), resolve(dist, 'nsh/title-font-license.txt'))
copyFileSync(resolve(source, 'LICENSE.txt'), resolve(dist, 'nsh/font-license.txt'))
copyFileSync(resolve(import.meta.dirname, 'fonts.cjs'), resolve(dist, 'nsh/fonts.js'))
copyFileSync(resolve(import.meta.dirname, 'preferences.cjs'), resolve(dist, 'nsh/preferences.js'))
copyFileSync(resolve(import.meta.dirname, 'viewport.cjs'), resolve(dist, 'nsh/viewport.js'))
writeFileSync(join(dist, 'pages/index/index.wxml'), template.replace('class="nsh-root"', 'class="nsh-root" style="{{viewport}}"'))
writeFileSync(join(dist, 'components/nsh-node/index.wxml'), component
  .replace('class="line"', `class="line {{node.t.limit != null ? 'truncate' : ''}}"`)
  .replace('style="left:{{node.t.x', `style="width:{{node.t.limit != null ? node.t.limit + 'px' : 'auto'}};left:{{node.t.x`)
  .replace('<block wx:if="{{node.in}}">', `<view wx:if="{{node.readonlySearch}}" class="field search-copy" style="{{node.in.css}}{{node.v ? '' : node.in.phs}}">{{node.v || node.in.ph}}</view>
  <block wx:elif="{{node.in && !node.obscured}}">`)
  .replaceAll('class="n"', `class="n {{node.motion || ''}} {{node.pe === 'box-none' || node.pe === 'none' ? 'untouchable' : ''}}"`)
  .replaceAll('<nsh-node wx:for=', `<nsh-node style="pointer-events:{{node.pe === 'box-none' ? 'auto' : node.pe === 'box-only' ? 'none' : 'inherit'}}" wx:for=`)
  .replaceAll(`catchtap="{{node.p ? 'onTap' : ''}}"`, 'catchtap="onTap"'))
writeFileSync(join(dist, 'nsh/tree.js'), tree.replace("case 's':", `case 'pe':
          this.set(id, 'pe', op[2], touch)
          this.set(id, 'motion', ['mobile-sheet', 'catalog-utility', 'dropdown-dismiss'].includes(op[3]) ? op[3] : '', touch)
          break
        $&`))
writeFileSync(join(dist, 'components/nsh-node/index.wxss'), `${styles}
.untouchable { pointer-events: none; }
.search-copy { display: flex; align-items: center; inset: 0; overflow: hidden; white-space: nowrap; pointer-events: none; }
.line { transition: inherit; }
.line.truncate { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
${mobileMotion('.catalog-utility', '.mobile-sheet')}
@media (prefers-reduced-motion: reduce) {
  .n { transition: none !important; animation: none !important; }
}
`)
app.subPackages = ['typefaces', 'additional', 'traditional', 'engine'].map(root => ({ root, pages: [] }))
for (const { root } of app.subPackages) mkdirSync(join(dist, root), { recursive: true })
writeFileSync(join(dist, 'app.json'), JSON.stringify(app, null, 2) + '\n')
writeFileSync(join(dist, 'typefaces/subsets.js'), `module.exports = ${JSON.stringify(fonts)}\n`)
for (const [name, group] of Object.entries({ additional, traditional })) {
  writeFileSync(join(dist, name, 'subsets.js'), `module.exports = ${JSON.stringify(group)}\n`)
}
renameSync(join(dist, 'nsh/app.wasm.br'), join(dist, 'engine/app.wasm.br'))
writeFileSync(join(dist, 'engine/index.js'), `module.exports = '/engine/app.wasm.br'\n`)
writeFileSync(resolve(dist, 'nsh/nsh-mp.js'), runtime
  .replace("const WASM_PATH = '/nsh/app.wasm.br'", '')
  .replace('function start(page, host = wxHost(), path = WASM_PATH) {', 'function start(page, fonts, path, host = wxHost()) {')
  .replace('width: info.windowWidth,\n        height: info.windowHeight,', "...require('./viewport.js')(info),")
  .replace('  const device = () => {', '  let viewport\n$&')
  .replace('    const d = host.device()', `$&
    const style = 'left:' + (d.left || 0) + 'px;top:' + (d.top || 0) + 'px;width:' + d.width + 'px;height:' + d.height + 'px;'
    if (viewport !== style) {
      viewport = style
      for (const target of pages.values()) target.setData({ viewport })
    }`)
  .replace('target.setData({ root: screen', 'target.setData({ viewport, root: screen')
  .replace('tree.add(ops)', `fonts.apply(ops)
    for (const op of ops) {
      if (op[0] === 'in' && op[2].confirm === 'search') op[2].hold = true
      if (op[0] === 'im' && op[2]?.startsWith('arkive-voyage:')) {
        op[2] = 'data:image/svg+xml,' + encodeURIComponent(op[2].slice('arkive-voyage:'.length))
      }
    }
    const previousModal = tree.modals[tree.modals.length - 1]
    tree.add(ops)
    const modal = tree.modals[tree.modals.length - 1]
    if (modal !== previousModal || ops.some(op => op[0] === 'i' || op[0] === 'd' || op[0] === 'in')) {
      const sheet = !modal && Array.from(tree.nodes.values()).some(node => node.motion === 'mobile-sheet')
      for (const node of tree.nodes.values()) {
        if (node.k !== 'input') continue
        const readonlySearch = Boolean(sheet && node.in?.confirm === 'search' && !node.in.pw)
        if (Boolean(node.readonlySearch) !== readonlySearch) tree.update(node.id, 'readonlySearch', readonlySearch)
        let ancestor = node.id
        while (modal && ancestor !== modal.id && tree.parents.has(ancestor)) ancestor = tree.parents.get(ancestor)
        const obscured = Boolean(modal && ancestor !== modal.id)
        if (Boolean(node.obscured) !== obscured) tree.update(node.id, 'obscured', obscured)
      }
    }`)
  .replace('host.measure(read(fp, fl),', 'host.measure(fonts.measure(read(fp, fl)),')
  .replace('instantiate: (path, imports) => WXWebAssembly.instantiate(path, imports),', `preferences: require('./preferences.js').create(wx),
    $&`)
  .replace('exports.nsh_mp_init()', 'host.preferences.restore(exports)\n    exports.nsh_mp_init()')
  .replace('      event(id, name) {', `$&
        if (name === 'onPress') {
          while (!tree.nodes.get(id)?.p) {
            if (!tree.parents.has(id)) return
            id = tree.parents.get(id)
          }
        }`)
  .replace('        const count = name ===', `        if (name === 'onSubmitEditing' && tree.typed.get(id) !== text) {
          this.text(id, 'onChangeText', text)
        }
        if (name === 'onChangeText' && tree.nodes.get(id)?.v !== text) {
          tree.update(id, 'v', text)
          queueFlush()
        }
        const count = name ===`)
  .replace('if (!stopped) withString(name, (ptr, len) => exports.nsh_mp_event(id, ptr, len))', `if (stopped) return
        const dispatch = () => withString(name, (ptr, len) => exports.nsh_mp_event(id, ptr, len))
        if (name !== 'onPress') return dispatch()
        const node = tree.nodes.get(id)
        return fonts.press(node, () => {
          if (stopped || !node || tree.nodes.get(id) !== node) return
          dispatch()
          host.preferences.save(exports)
          return true
        })`))
writeFileSync(resolve(dist, 'pages/index/index.js'), page
  .replace('    start(this)', `    return this.launchCatalog()
  },

  launchCatalog() {
    if (this.unloaded || this.app) return
    return Promise.all([
      require.async('../../typefaces/subsets.js'),
      require.async('../../engine/index.js'),
    ])
      .then(async ([subsets, path]) => {
        if (this.unloaded) return
        const fonts = await require('../../nsh/fonts.js').prepare(wx, subsets, 5000, {
          traditional: () => require.async('../../traditional/subsets.js'),
          additional: () => require.async('../../additional/subsets.js'),
        })
        if (!this.unloaded) return start(this, fonts, path)
      })`)
  .replace('        this.app = app', '        if (this.unloaded && app) app.stop()\n        else this.app = app')
  .replace(".catch((error) => console.error('nsh: the app did not start', error))", `.catch(error => {
        if (this.unloaded) return
        console.error('Arkive: catalog startup failed', error)
        const language = require('../../nsh/preferences.js').language(wx)
        const messages = ${JSON.stringify(startup)}
        const message = messages[language] ?? messages['en-US']
        wx.showModal({
          title: 'Arkive',
          content: message.content,
          confirmText: message.confirmText,
          success: result => { if (result.confirm) this.launchCatalog() },
        })
      })`)
  .replace('  onUnload() {', '  onUnload() {\n    this.unloaded = true'))
console.log('Packaged font subsets:', Object.keys(data))
const sizes = new Map([['main', 0], ...app.subPackages.map(({ root }) => [root, 0])])
for (const item of readdirSync(dist, { recursive: true, withFileTypes: true })) {
  if (!item.isFile()) continue
  const path = join(item.parentPath, item.name)
  const folder = relative(dist, path).split(sep)[0]
  const group = sizes.has(folder) ? folder : 'main'
  sizes.set(group, sizes.get(group) + statSync(path).size)
}
for (const [group, bytes] of sizes) {
  console.log(`${group}: ${bytes} uncompiled bytes`)
  assert.ok(bytes <= 2_000_000, `${group} exceeds the local Mini Program byte budget`)
}
