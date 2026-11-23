import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ArkiveAccountControl } from '@gamemap/auth'
import { ArkiveContentPage, ArkiveMobileHeader, ArkiveSiteFooter, getArkiveBrandName } from '@gamemap/map-shell'
import { TopNav, type NavKey } from './TopNav'
import { SITE_VERSION } from '../lib/siteVersion'
import { ARKIVE_HOME_URL } from '../lib/brand'
import { useSettingsConfig } from '../lib/settings'
import { useSessionScroll, type SessionScrollContext } from '@gamemap/state-memory'
import { referenceScrollRecord } from '../features/cards/memory'
import { EncyclopediaLayout } from './EncyclopediaLayout'
import { isReferenceRoute } from './encyclopediaNavigation'
import { SiteInfoDialog } from './SiteInfo'

export interface ContentPageProps {
  active: NavKey
  /** Mobile header text, and the desktop <h1> when `heading` is set. */
  title: ReactNode
  heading?: boolean
  /** Widen past the default for dense grids. */
  wide?: boolean
  browsing?: SessionScrollContext
  children: ReactNode
}

/** This game's navigation, strings and links, in the shared page shell. */
export function ContentPage({ active, title, heading = false, wide = false, browsing, children }: ContentPageProps) {
  const { t, i18n } = useTranslation()
  const lng = i18n.resolvedLanguage ?? 'en-US'
  const brandName = getArkiveBrandName(lng, t('brand'))
  const settings = useSettingsConfig()
  const scrollRestoration = useSessionScroll(referenceScrollRecord, browsing)
  const reference = isReferenceRoute(active)

  return (
    <ArkiveContentPage
      topBar={<TopNav active={active} />}
      mobileHeader={
        <ArkiveMobileHeader
          homeUrl={ARKIVE_HOME_URL}
          homeLabel={t('brandHome')}
          brandName={brandName}
          pageTitle={title}
          loginLabel={t('login')}
          accountControl={<ArkiveAccountControl language={lng} variant="mobileHeader" homeUrl={ARKIVE_HOME_URL} settings={settings} />}
        />
      }
      footer={
        <ArkiveSiteFooter
          locale={lng}
          settings={settings}
          className="pb-[calc(env(safe-area-inset-bottom)+1rem)] md:pb-4"
          homeUrl={ARKIVE_HOME_URL}
          githubUrl={import.meta.env.VITE_GITHUB_URL}
          icpBeian={import.meta.env.VITE_ICP_BEIAN}
          versionLink={<Link to="/changelog">v{SITE_VERSION}</Link>}
          navigation={<SiteInfoDialog />}
        />
      }
      title={title}
      heading={heading && !reference}
      width={wide || reference ? 'wide' : 'standard'}
      resultsKey={browsing?.resultsKey}
      scrollRestoration={scrollRestoration}
    >
      {reference ? <EncyclopediaLayout active={active}>{children}</EncyclopediaLayout> : children}
    </ArkiveContentPage>
  )
}
