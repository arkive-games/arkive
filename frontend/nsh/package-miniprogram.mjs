import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { stage } from './stage-nsh.mjs'

const { app, adapt, source } = stage('miniprogram')
mkdirSync(join(app, '.cargo'), { recursive: true })
writeFileSync(join(app, '.cargo/config.toml'), `[patch."https://github.com/longbridge/nsh"]
nsh-core = { path = ${JSON.stringify(join(source, 'crates/nsh-core'))} }
nsh-engine = { path = ${JSON.stringify(join(source, 'crates/nsh-engine'))} }
`)
adapt('crates/nsh-core/src/core/mod.rs', [
  ['((p * 64.0).round() / 64.0 + 0.5).floor()', '(p + 0.5).floor()'],
  ['fn ceil_to_pixel(value: Points, ratio: f32) -> Points {', `$&
    if cfg!(target_arch = "wasm32") {
        return value;
    }`],
])
execFileSync('nsh', ['package', '--target', 'miniprogram', '--out', join(import.meta.dirname, 'dist')], {
  cwd: app, stdio: 'inherit',
})
await import('./miniprogram/adapt.mjs')
