import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from '@tanstack/react-router'
import { AuthProvider } from '@gamemap/auth'
import { createArkiveThemeStorage } from '@gamemap/ui'
import { initBaiduAnalytics, ThemeProvider, trackPageview } from '@gamemap/map-shell'
import { AUTH_CONFIG } from './lib/auth'
import './index.css'
import './i18n'
import HomePage from './features/home/HomePage'
import BuildPage, { SavedBuildPage } from './features/builds/BuildPage'
import TrainTradeGoodsPage from './features/traintrade/TrainTradeGoodsPage'
import TrainTradeStationToolPage from './features/traintrade/TrainTradeStationToolPage'
import UtopiaPage from './features/utopia/UtopiaPage'
import FusionPage from './features/relics/FusionPage'
import ReforgePage from './features/reforge/ReforgePage'
import ScorePage, { SavedScorePage } from './features/score/ScorePage'
import ChangelogPage from './features/changelog/ChangelogPage'
import LeaguePointsPage from './features/league/LeaguePointsPage'
import AutoChessRulesPage from './features/autochess/AutoChessRulesPage'
import AutoChessPiecesPage from './features/autochess/AutoChessPiecesPage'
import { pieceSearch } from './features/autochess/data'
import AutoChessBondsPage from './features/autochess/AutoChessBondsPage'
import AutoChessItemsPage from './features/autochess/AutoChessItemsPage'
import AutoChessTalentsPage from './features/autochess/AutoChessTalentsPage'
import SecretPartnersPage from './features/secretpartners/SecretPartnersPage'
import FellowsPage from './features/fellows/FellowsPage'
import FellowRelationsPage from './features/fellows/FellowRelationsPage'
import ManagedTradePage from './features/managedtrade/ManagedTradePage'
import { managedTradeSearch } from './features/managedtrade/data'
import { initDataVersion } from './lib/urls'
import { BottomTabBar } from './components/BottomTabBar'

const themeStorage = createArkiveThemeStorage({ legacyKeys: ['gmzz.theme'] })

const rootRoute = createRootRoute({
  component: () => (
    <>
      <Outlet />
      <BottomTabBar />
    </>
  ),
})

const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: HomePage })
const buildRoute = createRoute({ getParentRoute: () => rootRoute, path: '/tools/build', component: BuildPage })
const savedBuildRoute = createRoute({ getParentRoute: () => rootRoute, path: '/tools/build/c/$id', component: SavedBuildPage })
const trainTradeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/traintrade', component: TrainTradeGoodsPage })
const stationToolRoute = createRoute({ getParentRoute: () => rootRoute, path: '/tools/traintrade-station', component: TrainTradeStationToolPage })
const utopiaRoute = createRoute({ getParentRoute: () => rootRoute, path: '/utopia', component: UtopiaPage })
const fusionRoute = createRoute({ getParentRoute: () => rootRoute, path: '/fusion', component: FusionPage })
const reforgeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/reforge', component: ReforgePage })
// `?draft` opens the local draft even for a player with saved characters.
const scoreRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/score',
  validateSearch: (search: Record<string, unknown>): { draft?: boolean } =>
    search.draft === true || search.draft === 'true' ? { draft: true } : {},
  component: ScorePage,
})
// A saved character, by the public id it is shared with.
const savedScoreRoute = createRoute({ getParentRoute: () => rootRoute, path: '/score/c/$id', component: SavedScorePage })
const changelogRoute = createRoute({ getParentRoute: () => rootRoute, path: '/changelog', component: ChangelogPage })
const leaguePointsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/tools/league-points', component: LeaguePointsPage })

// 愚者棋局. Five pages rather than one: the mode carries 53 pieces, 28 bonds,
// 107 items and 181 talents, and a single scroll of all of it is not something
// a player can look one thing up in.
const autoChessRoute = createRoute({ getParentRoute: () => rootRoute, path: '/autochess', component: AutoChessRulesPage })
const autoChessPiecesRoute = createRoute({ getParentRoute: () => rootRoute, path: '/autochess/chess', validateSearch: pieceSearch, component: AutoChessPiecesPage })
const autoChessBondsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/autochess/bonds', component: AutoChessBondsPage })
const autoChessItemsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/autochess/items', component: AutoChessItemsPage })
const autoChessTalentsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/autochess/talents', component: AutoChessTalentsPage })

// 人脉. Two pages: the roster, and the relations, which carry their own
// per-member effects and enough story text to crowd a card list.
const fellowsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/fellows', component: FellowsPage })
const fellowRelationsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/fellows/relations', component: FellowRelationsPage })

// 贸易战. One page: the sections are tabs carried in `?tab=`, so each can be
// linked without a route of its own.
const managedTradeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/managedtrade', validateSearch: managedTradeSearch, component: ManagedTradePage })

const routeTree = rootRoute.addChildren([
  buildRoute,
  savedBuildRoute,
  homeRoute, trainTradeRoute, stationToolRoute, utopiaRoute, fusionRoute, reforgeRoute, scoreRoute, savedScoreRoute, changelogRoute, leaguePointsRoute,
  autoChessRoute, autoChessPiecesRoute, autoChessBondsRoute, autoChessItemsRoute, autoChessTalentsRoute,
  fellowsRoute, fellowRelationsRoute, managedTradeRoute,
  createRoute({ getParentRoute: () => rootRoute, path: '/secretpartners', component: SecretPartnersPage }),
])

// Resolve the public snapshot file before the router matches the first URL.
if (!import.meta.env.VITE_TOY && location.pathname === '/reforge/index.html') {
  history.replaceState(history.state, '', '/reforge' + location.search + location.hash)
}
const router = createRouter({ routeTree, basepath: import.meta.env.BASE_URL })
declare module '@tanstack/react-router' {
  interface Register { router: typeof router }
}

// Baidu Tongji counts the entry page only, so the router reports every
// client-side navigation after it.
initBaiduAnalytics({
  dev: import.meta.env.DEV,
  toy: Boolean(import.meta.env.VITE_TOY),
})
router.subscribe('onResolved', () => trackPageview())
if (!import.meta.env.VITE_TOY) {
  router.subscribe('onResolved', ({ toLocation }) => {
    const reforge = 'https://gmzz.arkive.games/reforge'
    const link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (toLocation.pathname.replace(/\/$/, '') === '/reforge') {
      const canonical = link ?? document.head.appendChild(document.createElement('link'))
      canonical.rel = 'canonical'
      canonical.href = reforge
    } else if (link?.href === reforge) {
      link.remove()
    }
  })
}

// Resolve the data-artifact version before first render so every data fetch
// carries its ?v= cache-buster (initDataVersion never rejects and times out
// internally, so a slow data host can't block the app).
void initDataVersion().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ThemeProvider defaultTheme="auto" storage={themeStorage}>
        {/* Mounted unconditionally, with `enabled` doing the gating: mounting
            the provider conditionally would change hook order between the Toy
            build and the normal one. */}
        <AuthProvider
          baseUrl={AUTH_CONFIG.baseUrl}
          transport={AUTH_CONFIG.transport}
          enabled={AUTH_CONFIG.enabled}
        >
          <RouterProvider router={router} />
        </AuthProvider>
      </ThemeProvider>
    </StrictMode>,
  )
})
