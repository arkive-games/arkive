'use strict'

const languageKey = 'arkive.memory.site.interface.language'
const themeKey = 'arkive.memory.site.interface.theme'
const themes = ['auto', 'light', 'dark']
const languages = ['en-US', 'zh-CN', 'zh-TW', 'ja-JP', 'ko-KR']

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
  if (languages.includes(saved)) return saved
  const tag = api.getAppBaseInfo().language.toLowerCase().replaceAll('_', '-')
  if (/^zh-(hant|tw|hk|mo)(-|$)/.test(tag)) return 'zh-TW'
  return languages.find(locale => locale.startsWith(tag.split('-')[0] + '-')) ?? 'en-US'
}

function create(api) {
  return {
    restore(exports) {
      const index = Math.max(0, themes.indexOf(read(api, themeKey)))
      exports.arkive_init_preferences(languages.indexOf(language(api)), index)
    },
    save(exports) {
      if (exports.arkive_take_reset()) {
        for (const key of [languageKey, themeKey]) {
          try {
            api.removeStorageSync(key)
          } catch {
            console.warn('Arkive: could not remove saved preference')
          }
        }
      }
      const index = exports.arkive_take_language()
      const theme = exports.arkive_take_theme()
      if (languages[index]) write(api, languageKey, languages[index])
      if (theme >= 0) write(api, themeKey, themes[theme])
    },
  }
}

module.exports = { create, language, languages }
