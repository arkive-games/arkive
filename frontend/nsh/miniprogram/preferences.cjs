'use strict'

const languageKey = 'arkive.memory.site.interface.language'
const themeKey = 'arkive.memory.site.interface.theme'
const themes = ['auto', 'light', 'dark']

function read(api, key) {
  try {
    return api.getStorageSync?.(key)
  } catch {
    return undefined
  }
}

function write(api, key, value) {
  try {
    api.setStorageSync(key, value)
  } catch {
    console.warn('Arkive: preference applies for this session only')
  }
}

function language(api) {
  const saved = read(api, languageKey)
  if (saved === 'zh-CN' || saved === 'en-US') return saved
  return /^zh(?:[-_]|$)/i.test(api.getAppBaseInfo().language) ? 'zh-CN' : 'en-US'
}

function create(api) {
  return {
    restore(exports) {
      const index = Math.max(0, themes.indexOf(read(api, themeKey)))
      exports.arkive_init_preferences(Number(language(api) === 'zh-CN'), index)
    },
    save(exports) {
      const chinese = exports.arkive_take_language()
      const theme = exports.arkive_take_theme()
      if (chinese >= 0) write(api, languageKey, chinese ? 'zh-CN' : 'en-US')
      if (theme >= 0) write(api, themeKey, themes[theme])
    },
  }
}

module.exports = { create, language }
