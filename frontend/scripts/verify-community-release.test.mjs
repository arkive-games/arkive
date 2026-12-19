import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { verifyRelease } from './verify-community-release.mjs'

it('requires the compatible bundle of this site and revision, including its script inventory', () => {
  const dist = mkdtempSync(join(tmpdir(),'arkive-release-check-'))
  const revision = 'a'.repeat(40), key = 'assets/app.js', source = 'console.log("fixture")'
  mkdirSync(join(dist,'assets'))
  writeFileSync(join(dist,key),source)
  const receipt = { site:'meta',revision,communitySource:'compatible',
    scripts:{ [key]:createHash('sha256').update(source).digest('hex') } }
  const stamp = delta => writeFileSync(join(dist,'arkive-build.json'),JSON.stringify({...receipt,...delta}))
  const verify = () => verifyRelease(dist,'meta',revision)
  expect(verify).toThrow()
  for(const delta of [{communitySource:'candidate'},{site:'pbz'},{revision:'b'.repeat(40)}]){
    stamp(delta);expect(verify).toThrow('Wrong build identity')
  }
  stamp({});verify()
  writeFileSync(join(dist,key),source+';')
  expect(verify).toThrow('Unexpected script')
  writeFileSync(join(dist,key),source)
  writeFileSync(join(dist,'assets','extra.js'),'fetch("/forum/post-intake")')
  expect(verify).toThrow('Test-only community contract')
})
