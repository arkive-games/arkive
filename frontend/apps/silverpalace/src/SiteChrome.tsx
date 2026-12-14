import { History, Map as MapIcon, Menu } from 'lucide-react'
import { ArkiveAccountControl } from '@gamemap/auth'
import { ARKIVE_FEEDBACK_QQ_GROUP, ARKIVE_ICP_RECORD } from '@gamemap/ui'
import { ArkiveSiteInfo, ArkiveSiteInfoDialog, ShellBottomNav, resolveArkiveHomeUrl } from '@gamemap/map-shell'
import { ArkiveMapTopBar, useTheme } from '@gamemap/map-shell'
import { detectLanguagePreference, saveLanguagePreference } from '@gamemap/state-memory'
import en from './locales/en-US.json'
import zh from './locales/zh-CN.json'
import gameIcon from './game.png'
import history from './changelog.json'

const supported = ['en-US', 'zh-CN'] as const
export const locale = detectLanguagePreference(supported, 'en-US')
export const text = locale === 'zh-CN' ? zh : en
document.documentElement.lang = locale
const languages = supported.map(code => ({ code, label: new Intl.DisplayNames([code], { type: 'language' }).of(code)! }))
function onChange(code: string) {
  saveLanguagePreference(code, supported)
  const url = new URL(location.href)
  url.searchParams.set('lng', code)
  location.assign(url)
}

export const homeUrl = resolveArkiveHomeUrl({ envUrl: import.meta.env.VITE_ARKIVE_HOME_URL, dev: import.meta.env.DEV, toy: Boolean(import.meta.env.VITE_TOY) })
export const settings = { locale, site: { name: text.game } }

export function SiteInfo() {
  return <ArkiveSiteInfo
    strings={text.siteInfo} arkiveName={text.brand} arkiveHomeUrl={homeUrl}
    gameName={text.game} developerName="Silver Studio" version={(history.entries as { version: string }[])[0]?.version ?? '0.1.0'}
    gameUpdatesUrl="/changelog" icpRecord={ARKIVE_ICP_RECORD}
    feedbackGroup={{ label: text.siteInfo.feedbackGroupLabel, number: ARKIVE_FEEDBACK_QQ_GROUP, copyLabel: text.siteInfo.copy, copiedLabel: text.siteInfo.copied }}
  />
}

export function SiteInfoDialog() {
  return <ArkiveSiteInfoDialog labels={{ trigger: text.siteInfo.tab, title: text.siteInfo.aboutTitle, close: text.siteInfo.close }}><SiteInfo /></ArkiveSiteInfoDialog>
}

export function MobileMenu() {
  const pathname = window.location.pathname
  return <ShellBottomNav
    pathname={pathname}
    tabs={[
      { key: '/', label: text.map, icon: <MapIcon className="size-5" />, active: pathname === '/' },
      { key: '/changelog', label: text.changelog, icon: <History className="size-5" />, active: pathname.startsWith('/changelog') },
      { key: homeUrl, label: text.home, icon: <MapIcon className="size-5" /> },
    ]}
    renderTab={(tab, className) => <a href={tab.key} className={className}>{tab.icon}<span>{tab.label}</span></a>}
    more={{ label: text.menu, title: text.menu, icon: <Menu className="size-5" /> }}
    language={{ languages, current: locale, onChange, rowLabel: text.language, backLabel: text.back }}
    theme={{ options: [{ value: 'auto', label: text.auto }, { value: 'light', label: text.light }, { value: 'dark', label: text.dark }], rowLabel: text.theme }}
    settings={{ backLabel: text.back, config: settings }}
    footer={<><ArkiveAccountControl language={locale} homeUrl={homeUrl} settings={settings} /><SiteInfo /></>}
  />
}
const navItems = [{ key: '/', label: text.map }, { key: '/changelog', label: text.changelog }]

export function TopBar({ active }: { active: string }) {
  const { theme, setTheme } = useTheme()
  return <ArkiveMapTopBar
    homeUrl={homeUrl} homeLabel={text.home} brandName={text.brand}
    game={{ name: text.game, icon: gameIcon }}
    nav={{ items: navItems.map(item => ({ ...item, active: item.key === active })), renderItem: (item, className, labelClassName) => <a href={item.key} className={className}><span data-slot="nav-item-label" className={labelClassName}>{item.label}</span></a> }}
    languageSwitcher={{ languages, current: locale, onChange, menuLabel: text.language }}
    themeSwitcher={{ current: theme, onChange: setTheme, labels: { auto: text.auto, light: text.light, dark: text.dark }, menuLabel: text.theme }}
    loginLabel={text.account} accountSlot={<ArkiveAccountControl language={locale} homeUrl={homeUrl} settings={settings} />}
  />
}
