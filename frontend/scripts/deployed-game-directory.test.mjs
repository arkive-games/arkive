import { readFileSync } from 'node:fs'
import { validateChangelog } from '../packages/ui/src/changelog'
import { afterEach, expect, it, vi } from 'vitest'
import { checkDirectory, destinations, matrix } from './game-directory.mjs'
import { apps, games, checkInventory } from './app-inventory.mjs'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it('matches every production card and approved destination in both directions', async () => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_TOY', '')
  const { SITES, VISIBLE_SITES, siteHref } = await import('../apps/meta/src/sites')
  checkDirectory(SITES, VISIBLE_SITES, siteHref)
  for (const id of [...matrix.app, ...(matrix.include.find(row => row.app === 'meta').portal_games ?? [])]) {
    expect(apps).toContain(id)
  }
})

it.each(games)('requires a valid game history for %s even before deployment', id => {
  const file = new URL('../apps/' + id + '/src/changelog.json', import.meta.url)
  expect(validateChangelog(JSON.parse(readFileSync(file, 'utf8')))).toEqual([])
})

const cards = [...destinations(matrix)].map(([id, url]) => ({ id, url }))
const verify = (visible, sites = visible) => checkDirectory(sites, visible, card => card.url)
it('rejects missing, duplicated, hidden, unowned and misrouted games', () => {
  const hidden = { id: 'unreleased', comingSoon: true }
  expect(() => verify(cards, [...cards, hidden])).not.toThrow()
  expect(() => verify([...cards, hidden])).toThrow(/hidden/)
  expect(() => verify([...cards, { id: 'unreleased', url: 'https://future.invalid' }])).toThrow(/owners/)
  expect(() => verify(cards.slice(1))).toThrow(/owners/)
  expect(() => verify([...cards, cards[0]])).toThrow(/duplicate/)
  for (const id of ['glimmith', 'oss']) {
    expect(() => verify(cards.map(card => card.id === id ? { id, url: card.url + 'typo' } : card))).toThrow(/wrong destination/)
  }
})

it('requires CI coverage for new workspace apps without granting deployment', () => {
  const names = ['meta', 'unreleased']
  const manifest = name => ({ name, scripts: { lint: 'eslint', build: 'vite build' } })
  const scripts = {}
  for (const name of names) for (const action of ['lint', 'build']) {
    scripts[action + ':' + name] = 'pnpm --filter ' + name + ' ' + action
  }
  checkInventory(names, scripts, manifest)
  for (const action of ['lint', 'build']) {
    const incomplete = { ...scripts }
    delete incomplete[action + ':unreleased']
    expect(() => checkInventory(names, incomplete, manifest)).toThrow(/scripts/)
  }
  expect(destinations(matrix).has('unreleased')).toBe(false)
})
