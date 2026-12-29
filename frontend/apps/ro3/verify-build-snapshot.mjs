import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

const copy = JSON.parse(readFileSync(new URL('./src/locales/zh-CN.json', import.meta.url), 'utf8'))
const template = new JSDOM(readFileSync(new URL('./index.html', import.meta.url), 'utf8')).window.document

export function verifyBuildSnapshot(html) {
  const { document } = new JSDOM(html).window
  const manual = document.querySelector('main .ro3-bm')
  const { title, cloud } = copy.builds
  assert.equal(document.title, copy.pageDocumentTitle.replace('{page}', title))
  assert.equal(document.querySelector('main h1')?.textContent, title)
  assert.equal(document.querySelector('link[rel="canonical"]')?.href, 'https://ro3.arkive.games/builds')
  assert.equal(document.querySelector('meta[name="description"]')?.content, template.querySelector('meta[name="description"]').content)
  assert.ok(manual?.querySelector('.bm-search input'))
  assert.equal(manual.querySelector('[role="status"]')?.textContent, cloud.loading)
  assert.ok(!manual.querySelector('.bm-empty, .bm-rows'))
  for (const message of [cloud.failed, cloud.listFailed, cloud.retry]) {
    assert.ok(!document.body.textContent.includes(message), 'Unexpected failure or retry in build snapshot')
  }
}
