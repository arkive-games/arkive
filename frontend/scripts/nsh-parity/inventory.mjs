import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { apps } from '../app-inventory.mjs'
import { destinations, matrix } from '../game-directory.mjs'

export const coverage = JSON.parse(readFileSync(new URL('coverage.json', import.meta.url)))
const kinds = ['portal', 'map', 'tool', 'wiki', 'detail', 'history', 'community', 'account', 'legacy']

export function inventory({ hosts, targets, unpublished, progress, version } = coverage) {
  assert.equal(version, 1)
  assert.deepEqual(targets, ['windows', 'web', 'miniprogram'])
  assert.deepEqual(Object.keys(hosts).sort(), [...matrix.app].sort(), 'deployment coverage')
  assert.deepEqual([...Object.keys(hosts), ...unpublished].sort(), apps, 'unclassified workspace app')
  const routes = new Map()
  for (const { app, domain } of matrix.include) {
    for (const [kind, paths] of Object.entries(hosts[app])) {
      assert.ok(kinds.includes(kind) && Array.isArray(paths) && paths.length, `${app}: invalid class ${kind}`)
      for (const path of paths) {
        assert.match(path, /^\/(?!\/)[\w/$#-]*$/)
        const key = domain + path
        assert.ok(!routes.has(key), `duplicate ${key}`)
        const status = Object.fromEntries(targets.map(target => [target, 'unported']))
        for (const [target, value] of Object.entries(progress[key] ?? {})) {
          assert.ok(targets.includes(target) && ['unported', 'blocked', 'candidate', 'verified'].includes(value), key)
          status[target] = value
        }
        routes.set(key, { app, path, kind, status })
      }
    }
    assert.ok(routes.has(domain + '/'), `missing ${domain} root`)
  }
  for (const key of Object.keys(progress)) assert.ok(routes.has(key), `orphan progress: ${key}`)
  for (const url of destinations(matrix).values()) {
    const { host, pathname, hash } = new URL(url)
    assert.ok(routes.has(host + pathname + hash), `missing card destination ${url}`)
  }
  return routes
}

if (import.meta.main) console.log(JSON.stringify(Object.fromEntries(inventory()), null, 2))
