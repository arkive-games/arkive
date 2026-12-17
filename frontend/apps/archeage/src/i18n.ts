import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { createLanguagePreference, detectLanguagePreference } from '@gamemap/state-memory'
import { bindArkiveDocumentLocale } from '@gamemap/map-shell'
import en from './locales/en-US.json'
import ja from './locales/ja-JP.json'
import ko from './locales/ko-KR.json'
import pt from './locales/pt-BR.json'
import cn from './locales/zh-CN.json'
import tw from './locales/zh-TW.json'
export const LANGUAGES = ['en-US', 'ja-JP', 'ko-KR', 'pt-BR', 'zh-CN', 'zh-TW'] as const
export type Language = typeof LANGUAGES[number]
export const LANGUAGE_LABELS: Record<Language, string> = {
 'en-US': 'English', 'ja-JP': '日本語', 'ko-KR': '한국어', 'pt-BR': 'Português (Brasil)', 'zh-CN': '简体中文', 'zh-TW': '繁體中文',
}
const preference = createLanguagePreference(LANGUAGES, 'en-US')
export function changeLanguagePreference(code: string) {
 if (!LANGUAGES.includes(code as Language)) return
 preference.setFromSiteControl(code as Language)
 return i18n.changeLanguage(code)
}
export const applyLanguage = (code: string) => i18n.changeLanguage(code)
void i18n.use(initReactI18next).init({
 lng: detectLanguagePreference(LANGUAGES, 'en-US'), supportedLngs: [...LANGUAGES], fallbackLng: 'en-US',
 resources: Object.fromEntries(Object.entries({ 'en-US': en, 'ja-JP': ja, 'ko-KR': ko, 'pt-BR': pt, 'zh-CN': cn, 'zh-TW': tw }).map(([key, value]) => [key, { translation: value }])),
 interpolation: { escapeValue: false },
})
bindArkiveDocumentLocale(i18n)
export default i18n
