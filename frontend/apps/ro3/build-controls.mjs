import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

export function checkBuildControls(root) {
  const copy = JSON.parse(readFileSync(new URL('./src/locales/zh-CN.json', import.meta.url), 'utf8'))
  const { cloud, manual: labels } = copy.builds
  const manuals = root.querySelectorAll('main .ro3-bm')
  assert.equal(manuals.length, 1, 'Missing data-backed public build manual')
  const manual = manuals[0]
  const tabs = [labels.rec, labels.mine, labels.fav]
  const jobs = ['swordman', 'magician', 'archer', 'acolyte', 'thief', 'merchant']
    .map(key => copy.wiki.professions.stages[key])
  const text = node => node.textContent.trim()
  const loading = manual.querySelector(':scope > p.bm-note[role="status"]')
  assert.equal(loading?.textContent, cloud.loading, 'Expected neutral list loading')
  assert.equal(root.querySelectorAll('[role="status"]').length, 1)
  assert.equal(manual.children.length, 3, 'Unexpected build content')
  assert.deepEqual([...manual.querySelectorAll('button')].map(text),
    [...tabs, labels.all, ...jobs, labels.allJobs, labels.newBuild], 'Unexpected build actions')
  assert.equal(text(manual).replace(/\s+/g, ''), [...tabs, labels.all, ...jobs, labels.allJobs, labels.newBuild, cloud.loading].join(''),
    'Unexpected player or failure text')
  assert.equal(manual.querySelector('.bm-track.sm button.on')?.textContent, labels.rec)
  assert.equal(manual.querySelector('.bm-track.cls button.on')?.textContent, labels.all)
  const search = manual.querySelector('.bm-controls .bm-search input')
  assert.equal(search?.getAttribute('aria-label'), labels.searchPlaceholder)
  assert.equal(search.placeholder, labels.searchPlaceholder)
  assert.equal(search.value, '')
  assert.equal(root.querySelectorAll('input, textarea').length, 1)
  assert.ok(!search.disabled && search.type === 'text' && !search.closest('[hidden], [aria-hidden="true"]'))
  assert.ok(!root.querySelector('[role="alert"], [role="dialog"], .bm-empty, .bm-rows, .bm-row, .bm-editor, [data-user-id], [data-build-id]'))
  const accounts = root.querySelectorAll('[data-testid="account-loading"]')
  assert.ok(accounts.length && [...accounts].every(node => node.disabled && !text(node)), 'Expected anonymous controls')
  for (const message of [cloud.failed, cloud.listFailed, cloud.retry, cloud.unauthorized]) {
    assert.ok(message && !root.textContent.includes(message), 'Unexpected identity failure or retry')
  }
}
