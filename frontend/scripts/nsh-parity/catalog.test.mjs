import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { VISIBLE_SITES } from '../../apps/meta/src/sites'
import * as catalog from '../../apps/meta/src/gameCatalog'
import i18n, { LANGUAGES, LANGUAGE_LABELS } from '../../apps/meta/src/i18n'
import { authStringsFor } from '../../packages/auth/src/locales'
import { settingsStringsFor } from '../../packages/map-shell/src/settingsStrings'
import { localDataStringsFor } from '../../packages/map-shell/src/LocalDataControls'
import { catalogFixture, catalogLabels } from './catalog.mjs'

it.each(LANGUAGES)('uses published %s catalog fields and categories', locale => {
  const fixture = readFileSync(new URL(`../../nsh/locales/${locale}.tsv`, import.meta.url), 'utf8')
  const labels = readFileSync(new URL(`../../nsh/locales/${locale}.txt`, import.meta.url), 'utf8')
  const translate = i18n.getFixedT(locale)
  expect(fixture).toBe(catalogFixture(VISIBLE_SITES, catalog, translate, locale))
  expect(labels).toBe(catalogLabels(translate, authStringsFor(locale), settingsStringsFor(locale), localDataStringsFor(locale)))
})

it('keeps the language picker in portal order', () => {
  const names = readFileSync(new URL('../../nsh/locales/languages.txt', import.meta.url), 'utf8')
  expect(names.trimEnd().split('\n')).toEqual(LANGUAGES.map(locale => LANGUAGE_LABELS[locale]))
})
