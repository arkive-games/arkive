import { WikiSessionProvider } from './WikiSessionProvider'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { trackPageview } from '@gamemap/map-shell'
// Encyclopedias are independent entry points. Keeping them behind lazy
// boundaries prevents the home page from downloading every catalog and its
// data-loader code before the visitor has chosen a section.
const PetWiki = lazy(() => import('./PetWiki').then(({ PetWiki }) => ({ default: PetWiki })))
const MonsterWiki = lazy(() => import('./MonsterWiki').then(({ MonsterWiki }) => ({ default: MonsterWiki })))
const ProfessionWiki = lazy(() => import('./ProfessionWiki').then(({ ProfessionWiki }) => ({ default: ProfessionWiki })))
const TalentWiki = lazy(() => import('./TalentWiki').then(({ TalentWiki }) => ({ default: TalentWiki })))
const CardWiki = lazy(() => import('./CardWiki').then(({ CardWiki }) => ({ default: CardWiki })))
const EquipmentWiki = lazy(() => import('./EquipmentWiki').then(({ EquipmentWiki }) => ({ default: EquipmentWiki })))
const SoulWiki = lazy(() => import('./SoulWiki').then(({ SoulWiki }) => ({ default: SoulWiki })))
const BuildManual = lazy(() => import('./BuildManual').then(({ BuildManual }) => ({ default: BuildManual })))
const ChangelogPage = lazy(() => import('./ChangelogPage'))
import { ContentPage } from './components/ContentPage'
import { EncyclopediaWorkspace, HeaderActionProvider, SectionSidebar, SectionStrip, SidebarSubProvider, type SectionNavEntry } from './components/SectionNav'
import { professionHref, type ProfessionTarget } from './professionLinks'
import { HomeHero, HomePage } from './HomePage'
import {
  hrefFor,
  LEGACY_HOME_PATH,
  locationForKey,
  navKeyFor,
  readLocation,
  WIKI_VIEWS,
  type Location,
  type NavKey,
  type WikiView,
} from './navigation'
import homeSkills from './assets/home/skills.webp'
import homeTalents from './assets/home/talents.webp'
import homeCards from './assets/home/cards.webp'
import homePets from './assets/home/pets.webp'
import homeMonsters from './assets/home/monsters.webp'
import homeEquipment from './assets/home/equipment.webp'
import homeSouls from './assets/home/souls.webp'
import homeBuilds from './assets/home/builds.webp'
import content from './locales/zh-CN.json'

import { canLeaveBuild, requestBuildDeparture } from './lib/buildNavigation'
import { guardedHistory } from './lib/guardedHistory'
import { SITE_VERSION } from './lib/siteVersion'

const HOME_ART: Record<WikiView | 'builds', string> = {
  skills: homeSkills,
  talents: homeTalents,
  cards: homeCards,
  pets: homePets,
  monsters: homeMonsters,
  equipment: homeEquipment,
  souls: homeSouls,
  builds: homeBuilds,
}

const WIKI_ENTRIES: SectionNavEntry[] = WIKI_VIEWS.map((view) => ({
  key: `wiki-${view}` as NavKey,
  label: content.wiki.tabs[view],
  art: HOME_ART[view],
}))

const BUILD_ENTRIES: SectionNavEntry[] = [
  { key: 'builds', label: content.builds.title, art: HOME_ART.builds },
]

function pageTitle({ page, view }: Location): string {
  if (page === 'wiki') return content.wiki.tabs[view]
  if (page === 'builds') return content.builds.title
  if (page === 'changelog') return content.changelog.title
  return content.pageTitle
}

/** The browser tab and search title: the page first, then the site brand. */
function documentTitle(location: Location): string {
  return location.page === 'overview'
    ? content.documentTitle
    : content.pageDocumentTitle.replace('{page}', pageTitle(location))
}

function App() {
  const [location, setLocation] = useState<Location>(readLocation)
  const active = navKeyFor(location)

  // The home page moved from /overview to /; old links still land on it, under
  // the one address it has now.
  useEffect(() => {
    if (window.location.pathname.replace(/\/+$/, '') === LEGACY_HOME_PATH) {
      window.history.replaceState(window.history.state, '', `/${window.location.search}${window.location.hash}`)
    }
  }, [])

  useEffect(() => {
    document.title = documentTitle(location)
  }, [location])

  const navigationHistory = useRef<ReturnType<typeof guardedHistory> | null>(null)
  useEffect(() => {
    const controller = guardedHistory(window, canLeaveBuild, () => {
      setLocation(readLocation())
      window.dispatchEvent(new Event('ro3:location-adopted'))
      trackPageview()
    }, requestBuildDeparture)
    navigationHistory.current = controller
    return () => { controller.dispose(); navigationHistory.current = null }
  }, [])

  // The phone wiki header's action slot, handed down to whichever page wants it.
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null)
  // And the sidebar's, under the lit entry, for a page's own sub-pages.
  const [sidebarSlot, setSidebarSlot] = useState<HTMLElement | null>(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)

  const navigate = (key: NavKey, profession?: ProfessionTarget) => {
    const next = locationForKey(key)
    if (!next) return
    const href = profession && key === 'wiki-skills' ? professionHref(profession) : hrefFor(next.page, next.view)
    requestBuildDeparture(() => {
      if (href !== `${window.location.pathname}${window.location.search}`) {
        if (!navigationHistory.current?.push(href)) return
        trackPageview()
      }
      setLocation(next)
      window.dispatchEvent(new Event('ro3:location-adopted'))
    })
  }

  return (
    <WikiSessionProvider key={active} section={active}>
      <ContentPage
        active={active}
        onNavigate={navigate}
        title={pageTitle(location)}
        // The home page carries its own, visually hidden, heading; the wiki's
        // is the lit entry of its sidebar.
        heading={location.page !== 'overview' && location.page !== 'wiki' && location.page !== 'builds'}
        wide={location.page === 'wiki' || location.page === 'builds'}
        version={SITE_VERSION}
        hero={location.page === 'overview' ? <HomeHero onNavigate={navigate} /> : undefined}
      >
        {location.page === 'wiki' ? (
          <EncyclopediaWorkspace entries={WIKI_ENTRIES} active={active} onNavigate={navigate} label={content.nav.wiki} onSubSlot={setSidebarSlot}>
            <h1 className="sr-only">{pageTitle(location)}</h1>
            <div className="min-w-0">
              <SectionStrip entries={WIKI_ENTRIES} active={active} onNavigate={navigate} label={content.nav.wiki} onSlot={setHeaderSlot} />
              <HeaderActionProvider value={headerSlot}>
                <SidebarSubProvider value={sidebarSlot}>
                  <WikiPage view={location.view} />
                </SidebarSubProvider>
              </HeaderActionProvider>
            </div>
          </EncyclopediaWorkspace>
        ) : location.page === 'builds' ? (
          <div className={sidebarCollapsed ? 'ro3-sidebar-layout lg:grid lg:grid-cols-[4rem_minmax(0,1fr)] lg:gap-4' : 'ro3-sidebar-layout lg:grid lg:grid-cols-[var(--arkive-page-rail-width)_minmax(0,1fr)] lg:gap-8'}>
            <h1 className="sr-only">{pageTitle(location)}</h1>
            <SectionSidebar entries={BUILD_ENTRIES} active={active} onNavigate={navigate} label={content.home.tools} onSubSlot={setSidebarSlot} collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(value => !value)} />
            <div className="min-w-0">
              <SectionStrip entries={BUILD_ENTRIES} active={active} onNavigate={navigate} label={content.home.tools} onSlot={setHeaderSlot} />
              <HeaderActionProvider value={headerSlot}>
                <SidebarSubProvider value={sidebarSlot}>
                  <BuildManual />
                </SidebarSubProvider>
              </HeaderActionProvider>
            </div>
          </div>
        ) : location.page === 'changelog' ? (
          <ChangelogPage />
        ) : (
          <HomePage onNavigate={navigate} />
        )}
      </ContentPage>
    </WikiSessionProvider>
  )
}

function WikiPage({ view }: { view: WikiView }) {
  return (
    <Suspense fallback={<div className="min-h-80" aria-busy="true" />}>
      <div className="wiki-page">
        {view === 'skills' ? <ProfessionWiki /> : view === 'talents' ? <TalentWiki /> : view === 'cards' ? <CardWiki /> : view === 'pets' ? <PetWiki /> : view === 'monsters' ? <MonsterWiki /> : view === 'equipment' ? <EquipmentWiki /> : <SoulWiki />}
      </div>
    </Suspense>
  )
}

export default App
