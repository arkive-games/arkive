export function settingsLabels(settings, local) {
  return [settings.title, settings.close, settings.lede, settings.theme, settings.themeHint, settings.language,
    settings.localData, settings.localDataSummary, local.recent, local.drafts, local.preferences, local.everything,
    local.clearRecent, local.clearDrafts, local.resetPreferences, local.clearAll, local.clear, local.reset,
    local.clearEverything, local.confirmTitle, local.confirmDescription, local.progress, local.confirmWarning,
    local.cancel, local.confirm, local.cleared]
}

export function catalogLabels(translate, auth, settings, local) {
  const labels = [
    translate('catalog.searchPlaceholder'), translate('catalog.searchLabel'), translate('catalog.clearSearch'),
    translate('catalog.searchAction'), translate('catalog.emptyTitle'), translate('catalog.emptyDescription'),
    auth.close, auth.loginTitle, auth.loginSubtitle, auth.emailLabel, auth.passwordLabel, auth.passwordPlaceholder,
    auth.showPassword, auth.hidePassword, auth.loginSubmit, auth.switchToRegister, auth.forgotPassword,
    translate('footer.aboutArkive'), translate('footer.contact'), translate('footer.updateHistory'), settings.title,
    translate('footer.icp'), translate('brand.name'), translate('language'), translate('theme.menu'),
    translate('landing.menu.open'), translate('landing.menu.close'), translate('landing.menu.label'),
    translate('theme.auto'), translate('theme.light'), translate('theme.dark'), translate('landing.menu.discover'),
    translate('landing.menu.allGames'), translate('landing.menu.tools'), translate('landing.menu.forum'),
    settings.title, translate('landing.menu.login'), translate('nav.tools'),
    ...settingsLabels(settings, local),
  ]
  if (labels.some(value => !value || /[\t\r\n]/.test(value))) throw new Error('Invalid catalog label')
  return labels.join('\n') + '\n'
}

export function catalogFixture(sites, catalog, translate, locale) {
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
      translate(`catalog.summary.${site.id}`, { defaultValue: translate(site.descKey) }),
      translate('action.favorite', { game: translate(site.nameKey) }),
      site.guideLanguage && site.guideLanguage !== locale ? translate('catalogStatus.chineseOnly') : '',
    ]),
  ]
  if (fields.flat().some(value => /[\t\r\n]/.test(value))) throw new Error('Invalid catalog field')
  return fields.map(row => row.join('\t').trimEnd()).join('\n') + '\n'
}
