'use strict'

const system = "'PingFang SC','Helvetica Neue',Helvetica,Arial,sans-serif"
const catalog = "'Noto Sans SC Thin'," + system
const title = "'Resource Han Rounded CN'," + system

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

async function prepare(api, fonts, timeout = 5000) {
  const chinese = /^zh(?:[-_]|$)/i.test(api.getAppBaseInfo().language)
  const subsets = [...new Set([...fonts.english, ...fonts.chinese])]
  const families = subsets.map(id => `'Arkive-${fonts.version}-${id}'`)
  let stack = system
  let heading = system
  try {
    await Promise.all([
      ...subsets.flatMap(id => ['400', '500', '600', '700'].map(weight =>
        loadFace(api, fonts.data[id], `Arkive-${fonts.version}-${id}`, weight, timeout))),
      loadFace(api, fonts.rounded, 'Arkive-Rounded', '700', timeout),
    ])
    stack = families.join(',') + ',' + system
    heading = "'Arkive-Rounded'," + stack
  } catch (error) {
    console.error('Arkive: catalog font unavailable; using system fonts for this session', error)
  }
  const resolve = style => {
    if (style.includes(title)) return style.replace(title, heading)
    return style.includes(catalog) ? style.replace(catalog, stack) : style.replace(system, stack)
  }
  return {
    chinese,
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
