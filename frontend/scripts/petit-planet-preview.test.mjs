import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, expect } from 'vitest'
import { preview } from 'vite'
import { flowerArt } from '../apps/petit-planet/src/flowers'

test('every registered flower icon ships as a local asset', async () => {
  const files = await readdir(new URL('../apps/petit-planet/public/assets/flowers/', import.meta.url))
  expect(files.sort()).toEqual([...flowerArt.keys()].map(id => id + '.webp').sort())
})

test('standalone preview serves assets below the portal mount instead of the HTML fallback', async () => {
  const root = fileURLToPath(new URL('../apps/petit-planet/', import.meta.url))
  const outDir = await mkdtemp(path.join(tmpdir(), 'petit-planet-preview-'))
  let server
  try {
    await mkdir(path.join(outDir, 'assets'))
    const image = await readFile(path.join(root, 'public/assets/recipes/porkEgg.png'))
    await Promise.all([
      writeFile(path.join(outDir, 'index.html'), '<title>Guide</title>'),
      writeFile(path.join(outDir, 'assets/entry.js'), 'export default true'),
      writeFile(path.join(outDir, 'assets/dish.png'), image),
    ])
    server = await preview({ root, logLevel: 'silent', build: { outDir }, preview: { port: 0 } })
    const base = 'http://127.0.0.1:' + server.httpServer.address().port + '/petit-planet/'
    const script = await fetch(base + 'assets/entry.js')
    expect(script.headers.get('content-type')).toMatch(/javascript/)
    expect(await script.text()).toBe('export default true')
    const png = await fetch(base + 'assets/dish.png')
    expect(png.headers.get('content-type')).toMatch(/image\/png/)
    expect(Buffer.from(await png.arrayBuffer())).toEqual(image)
  } finally {
    await server?.close()
    await rm(outDir, { recursive: true, force: true })
  }
})

test('narrow mobile handbook layout stacks fields without clipping source triggers or shipping variant switchers', async () => {
  const srcDir = fileURLToPath(new URL('../apps/petit-planet/src/', import.meta.url))
  const [css, appTsx] = await Promise.all([
    readFile(path.join(srcDir, 'index.css'), 'utf8'),
    readFile(path.join(srcDir, 'App.tsx'), 'utf8'),
  ])
  expect(css.length).toBeGreaterThan(1000)

  const narrowBlock = css.match(/@media\s*\(max-width:\s*23\.99rem\)\s*\{[\s\S]*?\r?\n\}/)
  expect(narrowBlock?.[0]).toBeTruthy()
  expect(narrowBlock?.[0]).toMatch(/\.handbook-card\s+\.handbook-field\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)/)

  const triggerBlock = css.match(/\.recipe-source-trigger\s*\{[^}]*\}/)
  expect(triggerBlock?.[0]).toBeTruthy()
  expect(triggerBlock?.[0]).toContain('max-w-full')
  expect(triggerBlock?.[0]).not.toContain('whitespace-nowrap')

  expect(appTsx).not.toMatch(/VariantHub|VariantSwitcher|cardVariants|design=/)
  expect(css).not.toMatch(/variant-switcher|variant-hub|data-variant/)
})

test('every handbook catalog grid stretches cards per row with full-height inner columns', async () => {
  const srcDir = fileURLToPath(new URL('../apps/petit-planet/src/', import.meta.url))
  const css = await readFile(path.join(srcDir, 'index.css'), 'utf8')

  const gridBlock = css.match(/^\.handbook-grid\s*\{[^}]*\}/m)
  expect(gridBlock?.[0]).toBeTruthy()
  expect(gridBlock?.[0]).toContain('items-stretch')
  expect(gridBlock?.[0]).not.toMatch(/\bitems-start\b|align-items:\s*start/)

  const cardBlock = css.match(/^\.handbook-card\s*\{[^}]*\}/m)
  expect(cardBlock?.[0]).toBeTruthy()
  expect(cardBlock?.[0]).toContain('h-full')
  expect(cardBlock?.[0]).toContain('items-stretch')
  expect(cardBlock?.[0]).toMatch(/grid-template-rows:\s*minmax\(0,\s*1fr\)/)

  const plateBlock = css.match(/^\.handbook-plate\s*\{[^}]*\}/m)
  expect(plateBlock?.[0]).toBeTruthy()
  expect(plateBlock?.[0]).toContain('h-full')

  const copyBlock = css.match(/^\.handbook-card\s+\.handbook-copy\s*\{[^}]*\}/m)
  expect(copyBlock?.[0]).toBeTruthy()
  expect(copyBlock?.[0]).toContain('h-full')

  // Plants shares the unified catalog grid, plate geometry, artwork frame, and neutral chrome.
  expect(css).not.toMatch(/--color-lime-600/)
  expect(css).not.toMatch(/data-flower-plate/)
  expect(css).not.toMatch(/\.handbook-grid\[data-section="plants"\]\s*\{[^}]*grid-template-columns/)
})

test('petit-planet keeps a monochrome neutral UI theme with color reserved for confirmed quality grades', async () => {
  const srcDir = fileURLToPath(new URL('../apps/petit-planet/src/', import.meta.url))
  const [css, shellTsx, contribTsx, appTsx] = await Promise.all([
    readFile(path.join(srcDir, 'index.css'), 'utf8'),
    readFile(path.join(srcDir, 'Shell.tsx'), 'utf8'),
    readFile(path.join(srcDir, 'Contribution.tsx'), 'utf8'),
    readFile(path.join(srcDir, 'App.tsx'), 'utf8'),
  ])

  for (const source of [css, shellTsx, contribTsx, appTsx]) {
    expect(source).not.toMatch(/--section-ink|handbook-rail-creatures|color-emerald|color-lime|color-sky/)
  }
  expect(css).not.toMatch(/--binding|--paper|--tab\b/)

  // Every Tailwind chromatic color token in index.css must live inside a [data-quality="..."] rule.
  for (const block of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const [, selector, body] = block
    if (/var\(--color-(?:amber|violet|blue|emerald|lime|sky|rose|teal|orange|green|red|yellow|pink|indigo|cyan|purple)-/.test(body)) {
      expect(selector).toContain('[data-quality=')
    }
  }

  // Confirmed quality tints remain available for verified artwork backdrops and minimum ingredient quality prefixes.
  for (const quality of ['gold', 'purple', 'blue', 'white']) {
    expect(css).toContain(`.handbook-image[data-quality="${quality}"]`)
  }
  for (const quality of ['gold', 'purple', 'blue']) {
    expect(css).toContain(`.formula-prefix[data-quality="${quality}"]`)
  }
})
