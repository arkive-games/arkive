// Local review only: no app imports this server or its stylesheet.
import { createServer } from 'vite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const [app, rawPort] = process.argv.slice(2)
const port = Number(rawPort)
if (!['ro3', 'palworld', 'petit-planet', 'gmzz', 'aion2', 'pbz', 'vrising'].includes(app) ||
    !Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Expected a game and a local port')

const root = fileURLToPath(new URL('../apps/' + app + '/', import.meta.url))
const read = name => readFileSync(new URL(name, import.meta.url), 'utf8')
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
    enforce: 'pre',
    configureServer(server) {
      if (app !== 'petit-planet') return
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0]
        const asset = {
          '/facet-compare': ['text/html', './facet-review-compare.html'],
          '/__facet-review/copy.json': ['application/json', './facet-review.locale.json'],
          '/__facet-review/entry.js': ['text/javascript', './facet-review-client.js'],
        }[path]
        if (!Array.isArray(asset)) return next()
        res.setHeader('Content-Type', asset[0] + '; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        res.end(read(asset[1]))
      })
    },
    transform(code, id) {
      if (id.replaceAll('\\','/').endsWith('/ui/src/catalog-facets.tsx')) {
        const anchor = 'data-catalog-facet-panel="" align="start" sideOffset={8}'
        if (!code.includes(anchor)) throw new Error('Review placement no longer matches the shared popover')
        return {code:code.replace(anchor, `data-catalog-facet-panel="" align="start" {...(() => {
          const shape = document.documentElement.dataset.facetReview
          if (!shape || !open) return { sideOffset:8 }
          const button = document.querySelector('button[data-testid="' + CSS.escape(testId) + '"]')
          if (!button) return { sideOffset:8 }
          const box = button.getBoundingClientRect()
          const available = document.documentElement.clientWidth - box.right
          if (shape === 'B') return { sideOffset:2, alignOffset:(button.parentElement?.getBoundingClientRect().left ?? box.left) - box.left }
          if (shape === 'C' && available > 208) return { side:'right' as const, sideOffset:5 }
          return { sideOffset:shape === 'C' ? 3 : 5 }
        })()}`),map:null}
      }
      if (app !== 'petit-planet' || !id.replaceAll('\\','/').endsWith('/petit-planet/src/App.tsx')) return
      // Preview-only adapter to the live taxonomy, counts and filter callback.
      // Fail loudly if the owning toolbar changes; never serve an empty comparison.
      const anchor = '{!creatureCategory && <CatalogFacetGroup'
      if (code.split(anchor).length !== 2) throw new Error('Review fixture no longer matches the creature toolbar')
      const group = `{document.documentElement.dataset.facetReview && creatureGroups.length > 0 &&
        <CatalogFacetGroup testId="review-classification" label={t('category')} count={Number(Boolean(filter.conditions.group))}>
          {creatureGroups.map(key => <CatalogFacetOption key={key} active={filter.conditions.group === key}
            label={<FacetLabel label={term(language, key)} count={facetCounts.groups[key] ?? 0} />}
            onClick={() => onChange({ ...filter, conditions: { ...filter.conditions, group: filter.conditions.group === key ? '' : key } })} />)}
        </CatalogFacetGroup>}`
      return { code: code.replace(anchor, group + anchor), map: null }
    },
    transformIndexHtml() {
      const css = readFileSync(new URL('./facet-review.css', import.meta.url), 'utf8')
      return [{ tag: 'script', injectTo: 'head', children: `
        const variant = new URLSearchParams(location.search).get('facet');
        if (['A','B','C'].includes(variant)) {
          document.documentElement.dataset.facetReview = variant;
          const style = document.createElement('style');
          style.textContent = ${JSON.stringify(css)};
          document.head.append(style);
          ${app === 'petit-planet' ? "import('/__facet-review/entry.js')" : ''}
        }` }]
    },
  }],
})
await server.listen()
server.printUrls()
