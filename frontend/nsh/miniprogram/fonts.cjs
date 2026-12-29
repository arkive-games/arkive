'use strict'

const system = "'PingFang SC','Helvetica Neue',Helvetica,Arial,sans-serif"
const catalog = "'Noto Sans SC Thin'," + system
const traditional = "'Noto Sans TC Thin'," + system
const title = "'Resource Han Rounded CN'," + system
const preferences = require('./preferences.js')

function loadFace(api, source, family, weight, timeout) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Font timeout: ${family} ${weight}`)), timeout)
    const finish = callback => value => {
      clearTimeout(timer)
      callback(value)
    }
    try {
      api.loadFontFace({
        family,
        source: `url("data:font/woff2;base64,${source}")`,
        global: true,
        scopes: ['native', 'webview'],
        desc: { style: 'normal', weight },
        success: finish(resolve),
        fail: finish(reject),
      })
    } catch (error) {
      finish(reject)(error)
    }
  })
}

async function prepare(api, fonts, timeout = 5000, packages = {}) {
  const subsets = [...new Set([...fonts.english, ...fonts.chinese])]
  const family = id => `Arkive-${fonts.version}-${id}`
  const register = (id, source) => ['400', '500', '600', '700'].map(weight =>
    loadFace(api, source, family(id), weight, timeout))
  const combine = (ids, fallback) => [...ids.map(id => `'${family(id)}'`), fallback].join(',')
  const pending = new Map()
  const stacks = new Map()
  let generation = 0
  let stack = system
  const group = locale => locale === 'zh-TW' ? 'traditional'
    : locale === 'ja-JP' || locale === 'ko-KR' ? 'additional' : 'base'
  async function load(name) {
    if (stacks.has(name) || !stacks.has('base')) return
    if (pending.has(name)) return pending.get(name)
    const request = (async () => {
      let timer
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Font package timeout: ${name}`)), timeout)
      })
      const data = await Promise.race([Promise.resolve().then(packages[name]), deadline]).finally(() => clearTimeout(timer))
      const ids = Object.keys(data)
      await Promise.all(ids.flatMap(id => register(`${name}-${id}`, data[id])))
      stacks.set(name, combine(ids.map(id => `${name}-${id}`), name === 'traditional' ? system : stacks.get('base')))
    })().catch(error => {
      console.error('Arkive: language fonts unavailable; using system fonts', error)
    }).finally(() => pending.delete(name))
    pending.set(name, request)
    return request
  }
  try {
    await Promise.all([
      ...subsets.flatMap(id => register(id, fonts.data[id])),
      loadFace(api, fonts.rounded, 'Arkive-Rounded', '700', timeout),
    ])
    stacks.set('base', combine(subsets, system))
    const initial = group(preferences.language(api))
    await load(initial)
    stack = stacks.get(initial) ?? system
  } catch (error) {
    console.error('Arkive: catalog font unavailable; using system fonts for this session', error)
  }
  const resolve = style => {
    if (style.includes(title)) return style.replace(title, stacks.has('base') ? "'Arkive-Rounded'," + stack : system)
    if (style.includes(traditional)) return style.replace(traditional, stack)
    return style.includes(catalog) ? style.replace(catalog, stack) : style.replace(system, stack)
  }
  return {
    async press(node, dispatch) {
      const visit = ++generation
      const label = node?.c?.find(child => child.t)?.t.runs[0]?.[0]
      const locale = preferences.languages[fonts.names.indexOf(label)]
      if (!locale) return dispatch()
      const selected = group(locale)
      await load(selected)
      if (visit !== generation) return
      const previous = stack
      stack = stacks.get(selected) ?? system
      if (!dispatch()) stack = previous
    },
    measure: resolve,
    apply(operations) {
      for (const [kind, , value] of operations) {
        if (kind === 't' && value) value.styles = value.styles.map(resolve)
        if (kind === 'in' && value) value.css = resolve(value.css)
      }
    },
  }
}

module.exports = { prepare }
