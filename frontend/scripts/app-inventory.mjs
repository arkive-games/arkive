import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(import.meta.dirname, '..')
const read = file => JSON.parse(readFileSync(path.join(root, file), 'utf8'))
export const apps = readdirSync(path.join(root, 'apps'), { withFileTypes: true })
  .filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules')
  .map(entry => entry.name).sort()
export const games = apps.filter(name => name !== 'meta')

export function checkInventory(names, scripts, manifest) {
  assert.ok(names.includes('meta'), 'missing portal')
  for (const action of ['lint', 'build']) {
    const registered = Object.keys(scripts).filter(key => key.startsWith(action + ':')).map(key => key.split(':')[1])
    assert.deepEqual(registered.sort(), [...names].sort(), action + ' scripts must match apps/')
    for (const name of names) {
      assert.match(name, /^[a-z0-9-]+$/)
      const pkg = manifest(name)
      assert.equal(pkg.name, name)
      assert.ok(pkg.scripts?.[action], name + ': missing ' + action)
      assert.equal(scripts[action + ':' + name], 'pnpm --filter ' + name + ' ' + action)
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  checkInventory(apps, read('package.json').scripts, name => read('apps/' + name + '/package.json'))
  console.log(apps.join(' '))
}
