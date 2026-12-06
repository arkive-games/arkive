import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AuthProvider, resolveAuthConfig } from '@gamemap/auth'
import { initBaiduAnalytics, ThemeProvider } from '@gamemap/map-shell'
import { createArkiveThemeStorage } from '@gamemap/ui'
import './index.css'
import './i18n'
import { App } from './App'

const auth = resolveAuthConfig({ apiBaseUrl: import.meta.env.VITE_API_BASE_URL, isToy: Boolean(import.meta.env.VITE_TOY) })
initBaiduAnalytics({ dev: import.meta.env.DEV, toy: Boolean(import.meta.env.VITE_TOY) })
createRoot(document.getElementById('root')!).render(
  <StrictMode><ThemeProvider defaultTheme="auto" storage={createArkiveThemeStorage()}>
    <AuthProvider {...auth}><App /></AuthProvider>
  </ThemeProvider></StrictMode>,
)
