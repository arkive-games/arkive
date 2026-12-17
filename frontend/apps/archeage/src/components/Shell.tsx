import type { ReactNode } from 'react'
import { Link, useLocation } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { BookOpen, History, Info, Map, Menu } from 'lucide-react'
import { ArkiveAccountControl } from '@gamemap/auth'
import { ArkiveContentPage, ArkiveMapTopBar, ArkiveMobileHeader, ShellBottomNav } from '@gamemap/map-shell'
import { SiteFooter } from '@gamemap/ui'
import { changeLanguagePreference, LANGUAGES, LANGUAGE_LABELS, type Language } from '../i18n'
import { ARKIVE_HOME_URL } from '../lib/brand'
import { useSettingsConfig } from '../lib/settings'
export function TopNav() {
 const { t, i18n } = useTranslation()
 const { pathname } = useLocation()
 const settings = useSettingsConfig()
 const items = [{ key: '/', label: t('map'), active: pathname === '/' }, { key: '/wiki', label: t('wiki'), active: pathname.startsWith('/wiki') }, { key: '/about', label: t('about'), active: pathname === '/about' }]
 return <ArkiveMapTopBar homeUrl={ARKIVE_HOME_URL} homeLabel="Arkive.games" game={{ name: 'ArcheAge Chronicles' }}
 nav={{ items, renderItem: (item, className, labelClassName) => <Link to={item.key} className={className}><span className={labelClassName}>{item.label}</span></Link> }}
 languageSwitcher={{ languages: LANGUAGES.map(code => ({ code, label: LANGUAGE_LABELS[code] })), current: i18n.resolvedLanguage ?? 'en-US', onChange: code => void changeLanguagePreference(code), menuLabel: t('language') }}
 themeSwitcher={{ labels: { auto: t('auto'), light: t('light'), dark: t('dark') }, menuLabel: t('theme') }}
 loginLabel={t('login')} accountSlot={<ArkiveAccountControl language={i18n.language} homeUrl={ARKIVE_HOME_URL} settings={settings} />} />
}
export function BottomNav() {
 const { t, i18n } = useTranslation()
 const { pathname } = useLocation()
 const settings = useSettingsConfig()
 const tabs = [{ key: '/', label: t('map'), icon: <Map className="size-5" />, active: pathname === '/' }, { key: '/wiki', label: t('wiki'), icon: <BookOpen className="size-5" />, active: pathname.startsWith('/wiki') }]
 return <ShellBottomNav pathname={pathname} tabs={tabs} renderTab={(tab, cls) => <Link to={tab.key} className={cls}>{tab.icon}<span>{tab.label}</span></Link>}
 more={{ label: t('more'), title: t('more'), icon: <Menu className="size-5" />, active: ['/about', '/changelog'].includes(pathname) }}
 grid={{ items: [{ key: '/about', label: t('about'), icon: <Info className="size-5" /> }, { key: '/changelog', label: t('changelog'), icon: <History className="size-5" /> }], renderItem: (item, cls) => <Link to={item.key} className={cls}>{item.icon}<span>{item.label}</span></Link> }}
 language={{ languages: LANGUAGES.map(code => ({ code, label: LANGUAGE_LABELS[code as Language] })), current: i18n.resolvedLanguage ?? 'en-US', onChange: code => void changeLanguagePreference(code), rowLabel: t('language'), backLabel: t('back') }}
 theme={{ options: [{ value: 'auto', label: t('auto') }, { value: 'light', label: t('light') }, { value: 'dark', label: t('dark') }], rowLabel: t('theme') }} settings={{ backLabel: t('back'), config: settings }} />
}
export function Page({ title, children, toolbar, resultsKey }: { title: string; children: ReactNode; toolbar?: ReactNode; resultsKey?: unknown }) {
 const { t, i18n } = useTranslation()
 const settings = useSettingsConfig()
 return <ArkiveContentPage topBar={<TopNav />} mobileHeader={<ArkiveMobileHeader homeUrl={ARKIVE_HOME_URL} homeLabel="Arkive.games" pageTitle={title} loginLabel={t('login')} accountControl={<ArkiveAccountControl language={i18n.language} variant="mobileHeader" homeUrl={ARKIVE_HOME_URL} settings={settings} />} />}
 title={title} heading width="wide" toolbarLead={toolbar} resultsKey={resultsKey}
 footer={<SiteFooter homeUrl={ARKIVE_HOME_URL} versionLink={<Link to="/changelog">{t('changelog')}</Link>} navigation={<><Link to="/about">{t('about')}</Link><Link to="/changelog">{t('changelog')}</Link></>} />}>
 {children}
 </ArkiveContentPage>
}
export function Status({ error, retry }: { error?: boolean; retry?: () => void }) {
 const { t } = useTranslation()
 return <div role={error ? 'alert' : 'status'} className="flex min-h-40 flex-col items-center justify-center gap-4 text-sm text-muted-foreground"><p>{t(error ? 'error' : 'loading')}</p>{error && <button className="aa-button" onClick={retry}>{t('retry')}</button>}</div>
}
