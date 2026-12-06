import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { arkiveFontAssets } from '../../vite/arkive-font-assets.ts'
import { arkiveFavicons } from '../../vite/arkive-favicons.ts'

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/petit-planet/' : '/',
  server: { host: '127.0.0.1', port: 15182, strictPort: true, allowedHosts: ['localhost', '127.0.0.1'] },
  preview: { host: '127.0.0.1', port: 15182, strictPort: true, allowedHosts: ['localhost', '127.0.0.1'] },
  plugins: [arkiveFavicons(), arkiveFontAssets({ hostsFonts: true, previewPortalFonts: true }), react(), tailwindcss()],
}))
