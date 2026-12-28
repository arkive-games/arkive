import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { hanPinyinReadings } from '../../packages/ui/src/pinyin.ts'

test('the native reading table preserves every React homophone and polyphone', () => {
  const table = readFileSync(new URL('../../nsh/locales/pinyin.txt', import.meta.url), 'utf8').trim().split(/\s+/)
  const reference = Array.from({ length: 0x5200 }, (_, index) =>
    hanPinyinReadings(String.fromCodePoint(index + 0x4e00)).join(',') || '-')
  expect(table).toEqual(reference)
})
