import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { createLanguagePreference, detectLanguagePreference } from '@gamemap/state-memory'
import { bindArkiveDocumentLocale } from '@gamemap/map-shell'
import { catalogText, languages, type Language } from './data'

const preference = createLanguagePreference(languages, 'zh-CN')
export function applyLanguage(code: string) { return i18n.changeLanguage(code) }
export function changeLanguage(code: string) {
  if (!languages.includes(code as Language)) return
  preference.setFromSiteControl(code as Language)
  void applyLanguage(code)
}
void i18n.use(initReactI18next).init({
  lng: detectLanguagePreference(languages, 'zh-CN'),
  resources: Object.fromEntries(languages.map(code => [code, { translation: catalogText[code] }])),
  supportedLngs: [...languages], fallbackLng: false,
  interpolation: { escapeValue: false },
})
bindArkiveDocumentLocale(i18n)
