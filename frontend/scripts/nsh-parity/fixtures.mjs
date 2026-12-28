import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { digest } from './compare.mjs'

export async function fixtures(context, directory, recording) {
  const store = join(directory, 'blobs')
  const index = join(directory, 'resources.json')
  if (recording) mkdirSync(store, { recursive: true })
  const entries = recording ? {} : JSON.parse(readFileSync(index, 'utf8'))
  const used = new Map()
  const errors = []
  await context.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    const type = request.resourceType()
    if (url.hostname === 'localhost' && !['image', 'font', 'fetch', 'xhr'].includes(type)) return route.continue()
    try {
      assert.ok(['localhost', 'data-palworld.arkive.games', 'resource-palworld.arkive.games'].includes(url.hostname), url.hostname)
      assert.equal(request.method(), 'GET')
      const key = url.origin + url.pathname.replace(/^\/@fs\/.*\/frontend\//, '/@fs/frontend/')
      if (recording && !entries[key]) {
        const response = await route.fetch()
        assert.equal(response.status(), 200, key)
        const body = await response.body()
        const hash = digest(body)
        const contentType = response.headers()['content-type']
        assert.ok(body.length && contentType && !contentType.includes('text/html'), key)
        if (key.endsWith('.json')) JSON.parse(body)
        const file = join(store, hash)
        if (!existsSync(file)) writeFileSync(file, body)
        entries[key] = { type, hash, contentType }
      }
      const entry = entries[key]
      assert.ok(entry, `unrecorded ${key}`)
      assert.match(entry.hash, /^[a-f0-9]{64}$/)
      const body = readFileSync(join(store, entry.hash))
      assert.equal(digest(body), entry.hash, `stale ${key}`)
      used.set(key, entry)
      await route.fulfill({ body, contentType: entry.contentType, headers: { 'access-control-allow-origin': '*' } })
    } catch (error) {
      errors.push(`${request.url()}: ${error.message}`)
      await route.abort()
    }
  })
  return {
    snapshot(step, atlas, locale) {
      assert.deepEqual(errors, [])
      if (step.camera) {
        const world = step.records[0]
        const data = 'https://data-palworld.arkive.games'
        const artwork = 'https://resource-palworld.arkive.games'
        for (const resource of [
          `${data}/atlas/${atlas}/maps.json`, `${data}/atlas/${atlas}/markers/${world}.json`,
          `${data}/atlas/${atlas}/locales/${locale}/markers/${world}.json`,
          `${artwork}/releases/${atlas}/tiles/${world}/z${step.camera.zoom}/${world}_00_00.webp`,
          ...['FTtower', 'tower', 'FTUnlockMap'].map(icon => `${artwork}/icons/T_icon_compass_${icon}.webp`),
        ]) assert.ok(used.has(resource), `missing ${resource}`)
      }
      const resources = [...used.entries()].sort(([left], [right]) => left.localeCompare(right, 'en'))
      const fonts = resources.filter(([, entry]) => entry.type === 'font').map(([, entry]) => entry.hash)
      const tiles = resources.filter(([url]) => url.includes('/tiles/')).map(([url]) => url)
      assert.ok(fonts.length, 'no loaded font files')
      return { fixture: digest(JSON.stringify(resources)), fonts, tiles }
    },
    finish() {
      assert.deepEqual(errors, [])
      if (recording) writeFileSync(index, JSON.stringify(entries, null, 2), { flag: 'wx' })
    },
  }
}
