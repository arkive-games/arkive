import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { History, Menu, Ticket } from 'lucide-react'
import { ArkiveAccountControl } from '@gamemap/auth'
import {
  ArkiveContentPage, ArkiveEncyclopediaWorkspace, ArkiveMapTopBar, ArkiveMobileHeader,
  ArkiveSiteFooter, ShellBottomNav, getArkiveBrandName, resolveArkiveHomeUrl, useArkiveLanguageSettings,
} from '@gamemap/map-shell'
import { languages, type Section } from './data'
import { applyLanguage, changeLanguage } from './i18n'
import { RouteLink } from './RouteLink'
import { navigate, routeHref } from './router'
import history from './changelog.json'

const homeUrl = resolveArkiveHomeUrl({ envUrl: import.meta.env.VITE_HOME_URL, dev: import.meta.env.DEV, toy: false })
const assetUrl = (file: string) => import.meta.env.BASE_URL + 'assets/' + file
const gameIcon = assetUrl('store-icon/game-icon.jpg')

/** Curated verified in-game artwork representing each catalog category in the sidebar and navigation. */
const categoryArt = {
  neighbors: assetUrl('neighbors/yunguo.png'),
  recipes: assetUrl('recipes/carrotStew.png'),
  plants: assetUrl('crops/30220-plant.png'),
  'plants/crop': assetUrl('crops/30220.png'),
  'plants/flowers': assetUrl('flowers/flower-50202.webp'),
  'plants/scenery': assetUrl('plants/50134.png'),
  'plants/forage': assetUrl('plants/50130.png'),
  creatures: assetUrl('creatures/creature-land-44054.png'),
  'creatures/water': assetUrl('creatures/creature-water-41001.png'),
  'creatures/land': assetUrl('creatures/creature-land-44052.png'),
  'creatures/coast': assetUrl('creatures/creature-coast-43007.png'),
} as const

const railArt = (src: string) => <img src={src} alt="" className="handbook-rail-icon" aria-hidden />
const navArt = (src: string) => <img src={src} alt="" className="handbook-nav-icon" aria-hidden />

const primarySections = ['neighbors', 'recipes'] as const
const plantSubsections = [
  { key: 'plants/crop', kind: 'crop' },
  { key: 'plants/flowers', kind: 'flowers' },
  { key: 'plants/scenery', kind: 'scenery' },
  { key: 'plants/forage', kind: 'forage' },
] as const
const creatureSubsections = [
  { key: 'creatures/water', kind: 'water' },
  { key: 'creatures/land', kind: 'land' },
  { key: 'creatures/coast', kind: 'coast' },
] as const

export function Shell({ section, route, activeNav, children }: {
  section: Section | 'codes' | 'changelog'; route: string; activeNav: string; children: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage!
  const positions = useRef(new Map<string, number>())
  const scrollRestoration = useMemo(() => {
    const key = locale + ':' + route
    return { key, ready: true, read: () => positions.current.get(key) ?? 0, write: (top: number) => { positions.current.set(key, top) } }
  }, [locale, route])
  const [collapsed, setCollapsed] = useState(false)
  useEffect(() => {
    document.documentElement.dataset.ppSection = section
    return () => {
      delete document.documentElement.dataset.ppSection
    }
  }, [section])
  const labels = { 'zh-CN': t('languageNames.zhCN'), 'en-US': t('languageNames.enUS') }
  const language = useArkiveLanguageSettings({ languages, labels, fallback: 'zh-CN', apply: applyLanguage })
  const themes = { auto: t('auto'), light: t('light'), dark: t('dark') }
  const themeOptions = (['auto', 'light', 'dark'] as const).map(value => ({ value, label: themes[value] }))
  const settings = { locale, site: { name: t('site') }, themeOptions, language }
  const languageMenu = { languages: languages.map(code => ({ code, label: labels[code] })), current: locale, onChange: changeLanguage }
  const primaryRailEntries = primarySections.map(key => ({
    key, label: t('sections.' + key), icon: railArt(categoryArt[key]), active: key === activeNav,
  }))
  const plantRailEntries = plantSubsections.map(({ key, kind }) => ({
    key, label: t('kinds.' + kind), icon: railArt(categoryArt[key]), active: key === activeNav,
  }))
  const creatureRailEntries = creatureSubsections.map(({ key, kind }) => ({
    key, label: t('kinds.' + kind), icon: railArt(categoryArt[key]), active: key === activeNav,
  }))
  const primaryNavEntries = primarySections.map(key => ({
    key, label: t('sections.' + key), icon: navArt(categoryArt[key]), active: key === activeNav,
  }))
  const plantsGroupNavEntry = {
    key: 'plants',
    label: t('sections.plants'),
    icon: navArt(categoryArt.plants),
    active: section === 'plants',
    children: plantSubsections.map(({ key, kind }) => ({
      key, label: t('kinds.' + kind), icon: navArt(categoryArt[key]), active: key === activeNav,
    })),
  }
  const creaturesGroupNavEntry = {
    key: 'creatures',
    label: t('sections.creatures'),
    icon: navArt(categoryArt.creatures),
    active: section === 'creatures',
    children: creatureSubsections.map(({ key, kind }) => ({
      key, label: t('kinds.' + kind), icon: navArt(categoryArt[key]), active: key === activeNav,
    })),
  }
  const codesNavEntry = {
    key: 'codes',
    label: t('sections.codes'),
    icon: <Ticket className="size-5 shrink-0" aria-hidden />,
    active: activeNav === 'codes',
  }
  const directNavEntries = [...primaryNavEntries, codesNavEntry]
  const topBarItems = [...primaryNavEntries, plantsGroupNavEntry, creaturesGroupNavEntry, codesNavEntry]
  const name = t('site')
  const shared = { homeUrl, homeLabel: t('home'), loginLabel: t('login'), brandName: getArkiveBrandName(locale, t('brand')) }
  return <ArkiveContentPage width="wide" resultsKey={route} scrollRestoration={scrollRestoration}
    backToTopLabel={t('backToTop')}
    topBar={<ArkiveMapTopBar {...shared} game={{ name, icon: gameIcon }}
      nav={{
        items: topBarItems,
        onDropdownTriggerClick: item => { navigate(item.key) },
        renderItem: (entry, className, labelClassName) => labelClassName
          ? <RouteLink to={entry.key} aria-current={entry.active ? 'page' : undefined} className={className} title={String(entry.label)}>
              <span className="hidden md:max-lg:inline-flex" aria-hidden>{directNavEntries.find(item => item.key === entry.key)?.icon}</span>
              <span data-slot="nav-item-label" className={labelClassName}><span className="md:max-lg:sr-only">{entry.label}</span></span>
            </RouteLink>
          : <RouteLink to={entry.key} aria-current={entry.active ? 'page' : undefined} className={className}>{entry.label}</RouteLink>,
      }}
      languageSwitcher={{ ...languageMenu, menuLabel: t('language'), shortLabel: t('language') }}
      themeSwitcher={{ labels: themes, menuLabel: t('theme') }}
      accountSlot={<ArkiveAccountControl language={locale} settings={settings} homeUrl={homeUrl} />} />}
    mobileHeader={<ArkiveMobileHeader {...shared} pageTitle={name}
      accountControl={<ArkiveAccountControl variant="mobileHeader" language={locale} settings={settings} homeUrl={homeUrl} />} />}
    footer={<ArkiveSiteFooter locale={locale} settings={settings} homeUrl={homeUrl}
      versionLink={<RouteLink to="changelog" aria-label={t('history.title')}>v{history.entries[0].version}</RouteLink>}
      icpBeian={import.meta.env.DEV ? null : import.meta.env.VITE_ICP_BEIAN} />}
    bottomNav={<ShellBottomNav pathname={routeHref(route)} tabs={topBarItems}
      footer={<RouteLink to="changelog">{t('history.title')}</RouteLink>}
      renderTab={(entry, className) => <RouteLink className={className} to={entry.key} aria-current={entry.active ? 'page' : undefined}>{entry.icon}<span>{entry.label}</span></RouteLink>}
      more={{ label: t('more'), title: t('more'), icon: <Menu className="size-5" /> }}
      language={{ ...languageMenu, rowLabel: t('language'), backLabel: t('back') }}
      theme={{ options: themeOptions, rowLabel: t('theme') }} settings={{ config: settings, backLabel: t('back') }} />} >
    <ArkiveEncyclopediaWorkspace
      railClassName="handbook-rail"
      groups={[
        { key: 'wiki', label: t('encyclopedia'), entries: primaryRailEntries },
        { key: 'plants', label: t('sections.plants'), icon: railArt(categoryArt.plants), collapsible: true, entries: plantRailEntries },
        { key: 'creatures', label: t('sections.creatures'), icon: railArt(categoryArt.creatures), collapsible: true, entries: creatureRailEntries },
        { key: 'codes', label: '', entries: [{ key: 'codes', label: t('sections.codes'), icon: <Ticket className="size-5" aria-hidden /> }] },
        { key: 'meta', label: '', entries: [{ key: 'changelog', label: t('history.title'), icon: <History className="size-5" aria-hidden /> }] },
      ]}
      label={t('encyclopedia')}
      active={activeNav} collapsed={collapsed} onCollapsedChange={setCollapsed} collapseLabel={t('collapse')} expandLabel={t('expand')}
      renderLink={(entry, className, content) => <RouteLink to={entry.key} className={className} aria-current={entry.key === activeNav ? 'page' : undefined}>{content}</RouteLink>}>
      {children}
    </ArkiveEncyclopediaWorkspace>
  </ArkiveContentPage>
}
