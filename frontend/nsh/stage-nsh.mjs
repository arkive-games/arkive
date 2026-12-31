import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = import.meta.dirname

export function stage(target) {
  const run = (command, args, cwd = root) => execFileSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  const read = path => readFileSync(path, 'utf8')
  const manifest = read(join(root, 'Cargo.toml'))
  const revision = manifest.match(/nsh-core = .*rev = "([a-f0-9]{40})"/)[1]
  const metadata = JSON.parse(run('cargo', ['metadata', '--locked', '--format-version', '1']))
  const core = metadata.packages.find(item => item.name === 'nsh-core' && item.source?.endsWith('#' + revision))
  assert.ok(core, 'Missing pinned NSH source')
  const checkout = resolve(core.manifest_path, '../../..')
  const build = join(root, '.nsh', `fractional-${target}`)
  const source = join(build, revision)
  const app = join(build, 'app')
  mkdirSync(app, { recursive: true })
  if (!existsSync(source)) {
    const staging = mkdtempSync(join(build, 'source-'))
    const input = execFileSync('git', ['archive', revision], { cwd: checkout, maxBuffer: 128 * 1024 * 1024 })
    execFileSync('tar', ['-xf', '-'], { cwd: staging, input })
    renameSync(staging, source)
  }
  const adapted = new Set()
  function adapt(file, edits) {
    assert.ok(!adapted.has(file), `Combine all edits to ${file} into one adaptation`)
    adapted.add(file)
    const path = join(source, file)
    let text = run('git', ['show', `${revision}:${file}`], checkout)
    for (const [before, after] of edits) {
      assert.equal(text.split(before).length, 2, `Unexpected ${file}: ${before}`)
      text = text.replace(before, after)
    }
    if (read(path) !== text) writeFileSync(path, text)
  }

  for (const name of ['src', 'locales', 'icons', '../apps', '../packages']) {
    if (!existsSync(join(app, name))) symlinkSync(join(root, name), join(app, name), process.platform === 'win32' ? 'junction' : 'dir')
  }
  for (const name of ['build.rs', 'nsh.json', 'nsh.lock', 'rust-toolchain.toml', 'Cargo.lock']) {
    copyFileSync(join(root, name), join(app, name))
  }
  const local = manifest.replace(/^(nsh-(?:base|core)) = \{ git = .+ \}$/gm,
    `$1 = { path = "../${revision}/crates/$1" }`)
  assert.equal(local.match(/path = /g)?.length, 2)
  writeFileSync(join(app, 'Cargo.toml'), local)
  return { app, adapt, source }
}
