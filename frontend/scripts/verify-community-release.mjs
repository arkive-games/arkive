import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// The release workflow rebuilds from its own clean checkout. Never take an
// artifact path, channel or override from manual-dispatch inputs.
export function verifyRelease(dist, site, revision) {
  const receipt = JSON.parse(readFileSync(join(dist,'arkive-build.json'),'utf8'))
  if (!/^[0-9a-f]{40}$/.test(revision) || receipt.revision !== revision || receipt.site !== site ||
      receipt.communitySource !== 'compatible' || !Object.keys(receipt.scripts).length) throw Error('Wrong build identity')
  const observed = new Set()
  function walk(dir) {
    for (const item of readdirSync(join(dist,dir),{withFileTypes:true})) {
      const name = dir ? dir+'/'+item.name : item.name
      if (item.isSymbolicLink()) throw Error('Unexpected artifact link: '+name)
      if (item.isDirectory()) { walk(name); continue }
      if (!/\.[cm]?js$/i.test(name)) continue
      const bytes = readFileSync(join(dist,name))
      if (/\/forum\/post-intake|\/map-markers\/comment-intake|\/edit-revision|\/forum\/posts\/submit/.test(bytes.toString('utf8')))
        throw Error('Test-only community contract in '+name)
      if (name.startsWith('assets/') || Object.hasOwn(receipt.scripts,name)) {
        if (createHash('sha256').update(bytes).digest('hex') !== receipt.scripts[name]) throw Error('Unexpected script: '+name)
        observed.add(name)
      }
    }
  }
  walk('')
  if (observed.size !== Object.keys(receipt.scripts).length) throw Error('Missing built script')
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, ,site,revision] = process.argv
  if (!/^[a-z0-9-]+$/.test(site)) throw Error('Invalid site')
  verifyRelease(resolve('apps',site,'dist'),site,revision)
}
