import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { stage } from './stage-nsh.mjs'

const { app, adapt, source } = stage('miniprogram')
const lock = JSON.parse(readFileSync(join(app, 'nsh.lock'), 'utf8'))
const extension = lock.packages.find(item => item.platform === 'miniprogram')
assert.equal(extension.commit, '4818282b7ea42bb5611f1678e175d15293f82438')
const installed = join(import.meta.dirname, '.nsh/platforms/miniprogram')
const upstream = existsSync(installed) ? installed : join(homedir(), '.nsh/nshms', extension.dir)
const platform = join(app, '../platform')
const encoder = readFileSync(join(upstream, 'src/encode.rs'), 'utf8')
assert.equal(createHash('sha256').update(encoder).digest('hex'), 'd062cbe6be2cb54ec939759966a509ee02cebc7b88601905dd49d3dfb3a4d07d')
mkdirSync(platform, { recursive: true })
for (const file of ['Cargo.toml', 'src']) cpSync(join(upstream, file), join(platform, file), { recursive: true, preserveTimestamps: true })
writeFileSync(join(platform, 'src/encode.rs'), encoder.replace('MountItem::ViewStyle { id, style } =>', `MountItem::ViewProps { id, props } => {
            use nsh_core::PointerEvents;
            let mode = match props.pointer_events {
                PointerEvents::Auto => "auto",
                PointerEvents::BoxNone => "box-none",
                PointerEvents::BoxOnly => "box-only",
                PointerEvents::None => "none",
            };
            json!(["pe", id, mode])
        }
        $&`))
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
  cwd: app, stdio: 'inherit', env: { ...process.env, NSH_MINIPROGRAM_SOURCE: platform },
})
await import('./miniprogram/adapt.mjs')
