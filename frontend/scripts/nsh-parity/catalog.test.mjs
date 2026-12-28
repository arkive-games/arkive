import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { VISIBLE_SITES } from '../../apps/meta/src/sites'
import * as catalog from '../../apps/meta/src/gameCatalog'
import i18n from '../../apps/meta/src/i18n'
import { catalogFixture } from './catalog.mjs'

it.each(['en-US', 'zh-CN'])('uses published %s catalog fields and categories', locale => {
  const fixture = readFileSync(new URL(`../../nsh/locales/${locale}.tsv`, import.meta.url), 'utf8')
  expect(fixture).toBe(catalogFixture(VISIBLE_SITES, catalog, i18n.getFixedT(locale), locale))
})
