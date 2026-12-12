#!/usr/bin/env node
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from './toy-lib.mjs'
import { checkLive, inspectBuild } from './snapshot-check.mjs'

const { app, domain, live } = parseArgs(process.argv.slice(2), ['live'])
if (!app || !domain) throw new Error('--app and --domain are required')
const origin = 'https://' + domain
const dist = fileURLToPath(new URL(`../apps/${app}/dist/`, import.meta.url))
const build = inspectBuild(app, origin, dist)
console.log(`Verified ${app}: ${[...build.pages.keys()].join(', ')}; ${build.shell.entry}`)

if (live) {
  for (let attempt = 1; ; attempt++) {
    try {
      await checkLive(app, origin, build)
      break
    } catch (error) {
      if (attempt >= 6) throw error
      console.warn(`Attempt ${attempt}: ${error.message}; waiting for propagation`)
      await delay(20_000)
    }
  }
}
