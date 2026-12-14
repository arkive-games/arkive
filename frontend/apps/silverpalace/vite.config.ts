import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { arkiveFontAssets } from '../../vite/arkive-font-assets.ts'
import { arkiveFavicons } from '../../vite/arkive-favicons.ts'

export default defineConfig({
  plugins: [arkiveFavicons(), arkiveFontAssets(), react(), tailwindcss()],
  server: { port: 15183, strictPort: true },
})
