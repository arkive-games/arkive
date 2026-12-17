import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { createHashHistory, createRootRoute, createRoute, createRouter, lazyRouteComponent, Outlet, RouterProvider, useLocation } from '@tanstack/react-router'
import { AuthProvider } from '@gamemap/auth'
import { initBaiduAnalytics, ThemeProvider, trackPageview } from '@gamemap/map-shell'
import { useTranslation } from 'react-i18next'
import { AUTH_CONFIG } from './lib/auth'
import { themeStorage } from './lib/storage'
import { BottomNav, Page } from './components/Shell'
import { WikiHome, CatalogPage } from './features/Wiki'
import './i18n'
import './index.css'
function Root() {
 const { pathname } = useLocation()
 const { t, i18n } = useTranslation()
 useEffect(() => { document.title = 'ArcheAge Chronicles / ' + t(pathname === '/' ? 'map' : 'wiki') + ' | Arkive'; }, [pathname, t, i18n.language])
 return <><Outlet /><BottomNav /></>
}
const rootRoute = createRootRoute({ component: Root, notFoundComponent: () => <Page title="404"><a href="/wiki">ArcheAge Chronicles</a></Page> })
interface SiteSearch { q?: string; category?: string; page?: number; internal?: boolean; marker?: string; group?: string; x?: number; y?: number; z?: number; label?: string }
function validateSearch(s: Record<string, unknown>): SiteSearch {
 return {
  q: typeof s.q === 'string' ? s.q.slice(0, 200) : undefined,
  category: typeof s.category === 'string' ? s.category.slice(0, 100) : undefined,
  page: typeof s.page === 'number' && Number.isFinite(s.page) ? Math.max(1, Math.floor(s.page)) : undefined,
  internal: s.internal === true || undefined,
  marker: typeof s.marker === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(s.marker) ? s.marker : undefined,
  group: typeof s.group === 'string' && ['Npc', 'AdventureObject', 'Doodad', 'Gathering', 'TradingPost'].includes(s.group) ? s.group : undefined,
  x: typeof s.x === 'number' && Number.isFinite(s.x) ? s.x : undefined,
  y: typeof s.y === 'number' && Number.isFinite(s.y) ? s.y : undefined,
  z: typeof s.z === 'number' && Number.isFinite(s.z) ? s.z : undefined,
  label: typeof s.label === 'string' ? s.label.slice(0, 160) : undefined,
 }
}
const routes = [
 createRoute({ getParentRoute: () => rootRoute, path: '/', validateSearch, component: lazyRouteComponent(() => import('./features/MapPage')) }),
 createRoute({ getParentRoute: () => rootRoute, path: '/wiki', component: WikiHome }),
 createRoute({ getParentRoute: () => rootRoute, path: '/wiki/$table', validateSearch, component: CatalogPage }),
 createRoute({ getParentRoute: () => rootRoute, path: '/wiki/$table/$id', component: lazyRouteComponent(() => import('./features/Detail')) }),
 createRoute({ getParentRoute: () => rootRoute, path: '/about', component: lazyRouteComponent(() => import('./features/About')) }),
 createRoute({ getParentRoute: () => rootRoute, path: '/changelog', component: lazyRouteComponent(() => import('./features/About')) }),
]
const routeTree = rootRoute.addChildren(routes)
const router = createRouter({ routeTree, basepath: import.meta.env.BASE_URL, ...(import.meta.env.VITE_TOY ? { history: createHashHistory() } : {}) })
declare module '@tanstack/react-router' { interface Register { router: typeof router } }
initBaiduAnalytics({ dev: import.meta.env.DEV, toy: Boolean(import.meta.env.VITE_TOY) })
router.subscribe('onResolved', () => trackPageview())
createRoot(document.getElementById('root')!).render(<StrictMode><ThemeProvider defaultTheme="auto" storage={themeStorage}><AuthProvider baseUrl={AUTH_CONFIG.baseUrl} transport={AUTH_CONFIG.transport} enabled={AUTH_CONFIG.enabled}><RouterProvider router={router} /></AuthProvider></ThemeProvider></StrictMode>)
