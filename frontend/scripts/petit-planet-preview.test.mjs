import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, expect } from 'vitest'
import { preview } from 'vite'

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
