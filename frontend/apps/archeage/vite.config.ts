import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { arkiveFontAssets } from '../../vite/arkive-font-assets.ts'

function siblingRepo(name: string): string {
 let dir = __dirname
 for (let i = 0; i < 8; i++) {
  const candidate = path.join(dir, name)
  if (fs.existsSync(candidate)) return candidate
  dir = path.dirname(dir)
 }
 const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: __dirname, encoding: 'utf8' }).trim()
 return path.resolve(common, '../..', name)
}
function artifacts(prefix: string, directory: string): Plugin {
  const root = path.resolve(directory)
  return { name: 'archeage-' + prefix, configureServer(server) {
    server.middlewares.use('/' + prefix, (req, res, next) => {
      let pathname: string
      try { pathname = decodeURIComponent((req.url ?? '').split('?')[0]) } catch { res.statusCode = 400; res.end(); return }
      const file = path.resolve(root, '.' + pathname)
      const relative = path.relative(root, file)
      if (relative.startsWith('..') || path.isAbsolute(relative)) { res.statusCode = 403; res.end(); return }
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { next(); return }
      res.setHeader('Content-Type', file.endsWith('.json') ? 'application/json' : file.endsWith('.webp') ? 'image/webp' : 'application/octet-stream')
      res.setHeader('Cache-Control', 'no-cache')
      fs.createReadStream(file).pipe(res)
    })
  } }
}
export default defineConfig({
  plugins: [react(), tailwindcss(), arkiveFontAssets(), artifacts('data', process.env.ARCHEAGE_DATA_DIR ?? siblingRepo('data-archeage')), artifacts('archeageres', process.env.ARCHEAGE_RES_DIR ?? siblingRepo('resource-archeage'))],
  server: { host: '0.0.0.0', port: 15182, strictPort: true },
})
