import { describe, expect, it } from 'vitest'
import en from './en-US.json'
import ja from './ja-JP.json'
import ko from './ko-KR.json'
import pt from './pt-BR.json'
import cn from './zh-CN.json'
import tw from './zh-TW.json'
function paths(value: Record<string, unknown>, prefix = ''): string[] {
 return Object.entries(value).flatMap(([key, val]) => typeof val === 'object' && val !== null ? paths(val as Record<string, unknown>, prefix + key + '.') : [prefix + key]).sort()
}
describe('supported client languages', () => {
 for (const [locale, value] of Object.entries({ ja, ko, pt, cn, tw })) {
  it(locale + ' translates every interface key', () => {
   expect(paths(value)).toEqual(paths(en))
   expect(Object.values(value).filter(v => typeof v === 'string').every(v => v.trim().length > 0)).toBe(true)
  })
 }
})
