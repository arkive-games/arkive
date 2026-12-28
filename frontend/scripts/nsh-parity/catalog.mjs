export function catalogFixture(sites, catalog, translate) {
  const categories = catalog.GAME_CATEGORIES.filter(category => category === 'all' ||
    sites.some(site => catalog.getGameCategories(site.id).includes(category)))
  const fields = [
    [translate('catalog.categoryLabel'), ...categories.map(category => translate(`catalog.genre.${category}`))],
    ...sites.map(site => [
      site.id,
      catalog.getGameCategories(site.id).map(category => categories.indexOf(category)).join(','),
      translate(site.nameKey),
      translate(site.descKey),
      translate(`catalog.alias.${site.id}`, { defaultValue: '' }),
    ]),
  ]
  if (fields.flat().some(value => /[\t\r\n]/.test(value))) throw new Error('Invalid catalog field')
  return fields.map(row => row.join('\t').trimEnd()).join('\n') + '\n'
}
