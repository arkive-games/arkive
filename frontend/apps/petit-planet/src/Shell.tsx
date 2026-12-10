import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Bug, ChefHat, Fish, Flower2, History, Leaf, Menu, Shell as ShellIcon, Sprout, Trees, Users, Waves } from 'lucide-react'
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
const primarySections = [{ key: 'neighbors', Icon: Users }, { key: 'recipes', Icon: ChefHat }] as const
const plantSubsections = [
  { key: 'plants/crop', kind: 'crop', Icon: Sprout },
  { key: 'plants/flowers', kind: 'flowers', Icon: Flower2 },
  { key: 'plants/scenery', kind: 'scenery', Icon: Trees },
  { key: 'plants/forage', kind: 'forage', Icon: Leaf },
] as const
const creatureSubsections = [
  { key: 'creatures/water', kind: 'water', Icon: Waves },
  { key: 'creatures/land', kind: 'land', Icon: Bug },
  { key: 'creatures/coast', kind: 'coast', Icon: ShellIcon },
] as const

export function Shell({ section, route, activeNav, children }: {
  section: Section | 'changelog'; route: string; activeNav: string; children: ReactNode
}) {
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
  const primaryEntries = primarySections.map(({ key, Icon }) => ({
    key, label: t('sections.' + key), icon: <Icon className="size-5" aria-hidden />, active: key === activeNav,
  }))
  const plantEntries = plantSubsections.map(({ key, kind, Icon }) => ({
    key, label: t('kinds.' + kind), icon: <Icon className="size-4" aria-hidden />, active: key === activeNav,
  }))
  const plantsGroupEntry = {
    key: 'plants',
    label: t('sections.plants'),
    icon: <Sprout className="size-5" aria-hidden />,
    active: section === 'plants',
    children: plantEntries,
  }
  const creatureEntries = creatureSubsections.map(({ key, kind, Icon }) => ({
    key, label: t('kinds.' + kind), icon: <Icon className="size-4" aria-hidden />, active: key === activeNav,
  }))
  const creaturesGroupEntry = {
    key: 'creatures',
    label: t('sections.creatures'),
    icon: <Fish className="size-5" aria-hidden />,
    active: section === 'creatures',
    children: creatureEntries,
  }
  const topBarItems = [...primaryEntries, plantsGroupEntry, creaturesGroupEntry]
  const name = t('site')
  const shared = { homeUrl, homeLabel: t('home'), loginLabel: t('login'), brandName: getArkiveBrandName(locale, t('brand')) }
  return <ArkiveContentPage width="wide" resultsKey={route} scrollRestoration={scrollRestoration}
    topBar={<ArkiveMapTopBar {...shared} game={{ name, icon: gameIcon }}
      nav={{
        items: topBarItems,
        onDropdownTriggerClick: item => { location.hash = item.key },
        renderItem: (entry, className, labelClassName) => labelClassName
          ? <a href={'#' + entry.key} aria-current={entry.active ? 'page' : undefined} className={className} title={String(entry.label)}>
              <span className="hidden md:max-lg:inline-flex" aria-hidden>{primaryEntries.find(item => item.key === entry.key)?.icon}</span>
              <span data-slot="nav-item-label" className={labelClassName}><span className="md:max-lg:sr-only">{entry.label}</span></span>
            </a>
          : <a href={'#' + entry.key} aria-current={entry.active ? 'page' : undefined} className={className}>{entry.label}</a>,
      }}
      languageSwitcher={{ ...languageMenu, menuLabel: t('language'), shortLabel: t('language') }}
      themeSwitcher={{ labels: themes, menuLabel: t('theme') }}
      accountSlot={<ArkiveAccountControl language={locale} settings={settings} homeUrl={homeUrl} />} />}
    mobileHeader={<ArkiveMobileHeader {...shared} pageTitle={name}
      accountControl={<ArkiveAccountControl variant="mobileHeader" language={locale} settings={settings} homeUrl={homeUrl} />} />}
    footer={<ArkiveSiteFooter locale={locale} settings={settings} homeUrl={homeUrl}
      versionLink={<a href="#changelog" aria-label={t('history.title')}>v{history.entries[0].version}</a>}
      icpBeian={import.meta.env.DEV ? null : import.meta.env.VITE_ICP_BEIAN} />}
    bottomNav={<ShellBottomNav pathname={route} tabs={topBarItems}
      footer={<a href="#changelog">{t('history.title')}</a>}
      renderTab={(entry, className) => <a className={className} href={'#' + entry.key} aria-current={entry.active ? 'page' : undefined}>{entry.icon}<span>{entry.label}</span></a>}
      more={{ label: t('more'), title: t('more'), icon: <Menu className="size-5" /> }}
      language={{ ...languageMenu, rowLabel: t('language'), backLabel: t('back') }}
      theme={{ options: themeOptions, rowLabel: t('theme') }} settings={{ config: settings, backLabel: t('back') }} />} >
    <ArkiveEncyclopediaWorkspace
      railClassName="handbook-rail"
      groups={[
        { key: 'wiki', label: t('encyclopedia'), entries: primaryEntries },
        { key: 'plants', label: t('sections.plants'), icon: <Sprout className="size-5" aria-hidden />, collapsible: true, entries: plantEntries },
        { key: 'creatures', label: t('sections.creatures'), icon: <Fish className="size-5" aria-hidden />, collapsible: true, entries: creatureEntries },
        { key: 'meta', label: '', entries: [{ key: 'changelog', label: t('history.title'), icon: <History className="size-5" aria-hidden /> }] },
      ]}
      label={t('encyclopedia')}
      active={activeNav} collapsed={collapsed} onCollapsedChange={setCollapsed} collapseLabel={t('collapse')} expandLabel={t('expand')}
      renderLink={(entry, className, content) => <a href={'#' + entry.key} className={className} aria-current={entry.key === activeNav ? 'page' : undefined}>{content}</a>}>
      {children}
    </ArkiveEncyclopediaWorkspace>
  </ArkiveContentPage>
}
