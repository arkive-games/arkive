import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChefHat, Menu, Users, Sprout, Fish, History } from 'lucide-react'
import { ArkiveAccountControl } from '@gamemap/auth'
import {
  ArkiveContentPage, ArkiveEncyclopediaWorkspace, ArkiveMapTopBar, ArkiveMobileHeader,
  ArkiveSiteFooter, ShellBottomNav, getArkiveBrandName, resolveArkiveHomeUrl, useArkiveLanguageSettings,
} from '@gamemap/map-shell'
import { languages, type Section } from './data'
import { applyLanguage, changeLanguage } from './i18n'
import history from './changelog.json'

const homeUrl = resolveArkiveHomeUrl({ envUrl: import.meta.env.VITE_HOME_URL, dev: import.meta.env.DEV, toy: false })
const gameIcon = import.meta.env.BASE_URL + 'assets/store-icon/game-icon.jpg'
const sections = [{ key: 'neighbors', Icon: Users }, { key: 'recipes', Icon: ChefHat }, { key: 'plants', Icon: Sprout }, { key: 'creatures', Icon: Fish }] as const

export function Shell({ section, route, children }: { section: Section | 'changelog'; route: string; children: ReactNode }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage!
  const positions = useRef(new Map<string, number>())
  const scrollRestoration = useMemo(() => {
    const key = locale + ':' + route
    return { key, ready: true, read: () => positions.current.get(key) ?? 0, write: (top: number) => { positions.current.set(key, top) } }
  }, [locale, route])
  const [collapsed, setCollapsed] = useState(false)
  const labels = { 'zh-CN': t('languageNames.zhCN'), 'en-US': t('languageNames.enUS') }
  const language = useArkiveLanguageSettings({ languages, labels, fallback: 'zh-CN', apply: applyLanguage })
  const themes = { auto: t('auto'), light: t('light'), dark: t('dark') }
  const themeOptions = (['auto', 'light', 'dark'] as const).map(value => ({ value, label: themes[value] }))
  const settings = { locale, site: { name: t('site') }, themeOptions, language }
  const languageMenu = { languages: languages.map(code => ({ code, label: labels[code] })), current: locale, onChange: changeLanguage }
  const entries = sections.map(({ key, Icon }) => ({
    key, label: t('sections.' + key), icon: <Icon className="size-5" aria-hidden />, active: key === section,
  }))
  const name = t('site')
  const shared = { homeUrl, homeLabel: t('home'), loginLabel: t('login'), brandName: getArkiveBrandName(locale, t('brand')) }
  return <ArkiveContentPage width="wide" resultsKey={route} scrollRestoration={scrollRestoration}
    topBar={<ArkiveMapTopBar {...shared} game={{ name, icon: gameIcon }}
      nav={{ items: entries, renderItem: (entry, className, labelClassName) =>
        <a href={'#' + entry.key} aria-current={entry.active ? 'page' : undefined} className={className} title={t('sections.' + entry.key)}>
          <span className="hidden md:max-lg:inline-flex" aria-hidden>{entries.find(item => item.key === entry.key)?.icon}</span>
          <span data-slot="nav-item-label" className={labelClassName}><span className="md:max-lg:sr-only">{entry.label}</span></span>
        </a> }}
      languageSwitcher={{ ...languageMenu, menuLabel: t('language'), shortLabel: t('language') }}
      themeSwitcher={{ labels: themes, menuLabel: t('theme') }}
      accountSlot={<ArkiveAccountControl language={locale} settings={settings} homeUrl={homeUrl} />} />}
    mobileHeader={<ArkiveMobileHeader {...shared} pageTitle={name}
      accountControl={<ArkiveAccountControl variant="mobileHeader" language={locale} settings={settings} homeUrl={homeUrl} />} />}
    footer={<ArkiveSiteFooter locale={locale} settings={settings} homeUrl={homeUrl}
      versionLink={<a href="#changelog" aria-label={t('history.title')}>v{history.entries[0].version}</a>}
      icpBeian={import.meta.env.DEV ? null : import.meta.env.VITE_ICP_BEIAN} />}
    bottomNav={<ShellBottomNav pathname={route} tabs={entries}
      footer={<a href="#changelog">{t('history.title')}</a>}
      renderTab={(entry, className) => <a className={className} href={'#' + entry.key}>{entry.icon}<span>{entry.label}</span></a>}
      more={{ label: t('more'), title: t('more'), icon: <Menu className="size-5" /> }}
      language={{ ...languageMenu, rowLabel: t('language'), backLabel: t('back') }}
      theme={{ options: themeOptions, rowLabel: t('theme') }} settings={{ config: settings, backLabel: t('back') }} />} >
    <ArkiveEncyclopediaWorkspace railClassName="handbook-rail" groups={[{ key: 'wiki', label: t('encyclopedia'), entries }, { key: 'about', label: t('history.aboutTitle'), entries: [{ key: 'changelog', label: t('history.title'), icon: <History className="size-5" aria-hidden /> }] }]} label={t('encyclopedia')}
      active={section} collapsed={collapsed} onCollapsedChange={setCollapsed} collapseLabel={t('collapse')} expandLabel={t('expand')}
      renderLink={(entry, className, content) => <a href={'#' + entry.key} className={className} aria-current={entry.key === section ? 'page' : undefined}>{content}</a>}>
      {children}
    </ArkiveEncyclopediaWorkspace>
  </ArkiveContentPage>
}
