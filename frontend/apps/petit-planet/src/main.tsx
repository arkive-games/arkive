import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ARKIVE_PRODUCTION_API_URL, AuthProvider, resolveAuthConfig } from '@gamemap/auth'
import { initBaiduAnalytics, ThemeProvider } from '@gamemap/map-shell'
import { createArkiveThemeStorage } from '@gamemap/ui'
import './index.css'
import './i18n'
import { App } from './App'

const resolvedAuth = resolveAuthConfig({
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? (import.meta.env.PROD ? ARKIVE_PRODUCTION_API_URL : undefined),
  isToy: Boolean(import.meta.env.VITE_TOY),
})
const auth = {
  ...resolvedAuth,
  transport: import.meta.env.VITE_AUTH_TRANSPORT === 'bearer' ? 'bearer' as const : resolvedAuth.transport,
}
initBaiduAnalytics({ dev: import.meta.env.DEV, toy: Boolean(import.meta.env.VITE_TOY) })
createRoot(document.getElementById('root')!).render(
  <StrictMode><ThemeProvider defaultTheme="auto" storage={createArkiveThemeStorage()}>
    <AuthProvider {...auth}><App /></AuthProvider>
  </ThemeProvider></StrictMode>,
)
