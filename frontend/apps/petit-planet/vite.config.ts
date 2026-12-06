import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { arkiveFontAssets } from '../../vite/arkive-font-assets.ts'
import { arkiveFavicons } from '../../vite/arkive-favicons.ts'

export default defineConfig({
  server: { host: '0.0.0.0', port: 15182, strictPort: true, allowedHosts: true },
  plugins: [arkiveFavicons(), arkiveFontAssets(), react(), tailwindcss()],
})
