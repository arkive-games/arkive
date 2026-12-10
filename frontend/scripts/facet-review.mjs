// Local review only: no app imports this server or its stylesheet.
import { createServer } from 'vite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const [app, rawPort] = process.argv.slice(2)
const port = Number(rawPort)
if (!['ro3', 'palworld', 'petit-planet', 'gmzz', 'aion2', 'pbz', 'vrising'].includes(app) ||
    !Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Expected a game and a local port')

const root = fileURLToPath(new URL('../apps/' + app + '/', import.meta.url))
process.chdir(root)
const server = await createServer({
  root,
  define: {
    'import.meta.env.VITE_DATA_BASE_URL': JSON.stringify('https://data-' + app + '.arkive.games'),
    'import.meta.env.VITE_RESOURCE_BASE_URL': JSON.stringify('https://resource-' + app + '.arkive.games'),
  },
  server: { host: '127.0.0.1', port, strictPort: true },
  plugins: [{
    name: 'local-catalog-facet-review',
    apply: 'serve',
    transformIndexHtml() {
      const css = readFileSync(new URL('./facet-review.css', import.meta.url), 'utf8')
      return [{ tag: 'script', injectTo: 'head', children: `
        const variant = new URLSearchParams(location.search).get('facet');
        if (['A','B','C'].includes(variant)) {
          document.documentElement.dataset.facetReview = variant;
          const style = document.createElement('style');
          style.textContent = ${JSON.stringify(css)};
          document.head.append(style);
        }` }]
    },
  }],
})
await server.listen()
server.printUrls()
