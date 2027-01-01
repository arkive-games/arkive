import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const workflow = '.github/workflows/deploy.yml'
const install = new Set([workflow, '.github/scripts/moderation-deploy-scope.mjs', 'frontend/scripts/moderation-deploy-scope.test.mjs'])
const portal = /^frontend\/apps\/meta\/src\/(?:moderation\/[^/]+\.(?:ts|tsx)|ContentModerationPage(?:\.test)?\.tsx|contentModerationLocale\.json|platform-changelog\.json)$/

// Pin both regular-file blobs, not the commit IDs: landing the selector first
// changes the parent of the proof. Only the reviewed edit and its undo qualify.
const portalEntry = 'frontend/apps/meta/index.html'
const original = '412c7274e9879727d4f877402d1ca32bf9420791'
const verified = '4a2fed027362323fe84c594f81405e805058fb49'
export function isPortalVerification(change) {
  const edit = (from, to) => `:100644 100644 ${from} ${to} M\0${portalEntry}\0`
  return change === edit(original, verified) || change === edit(verified, original)
}

// This release also adds a backend route and its generated clients. Do not
// generally exempt shared SDK or Go paths: only this signed feature tree was reviewed.
const avatarBase = '316bd43799d415a2b87dd7bb0024766a770e104f'
const avatarFeature = '339ef2da86b81b564b983d2bb9810f1335ee4060'
const releaseOnly = new Set([
  '.github/scripts/moderation-deploy-scope.mjs',
  'frontend/scripts/moderation-deploy-scope.test.mjs',
  'frontend/apps/meta/src/platform-changelog.json',
])

export function isAvatarRelease(before, commonAncestor, afterFeature) {
  return before === avatarBase && commonAncestor === avatarFeature &&
    afterFeature.every(path => releaseOnly.has(path))
}

export function classify(paths, installation = false) {
  // These paths are not inputs to any game bundle. A shared package, build
  // workflow or unrecognized path still selects the full matrix.
  const companion = path => path.startsWith('backend-go/') || path.startsWith('docs/') ||
    ['frontend/apps/meta/src/dev/moderation-fixture.ts','frontend/apps/meta/src/dev/moderation-review.tsx',
     'frontend/scripts/moderation-avatar-smoke.mjs','.github/scripts/moderation-deploy-scope.mjs',
     'frontend/scripts/moderation-deploy-scope.test.mjs'].includes(path)
  return paths.some(path => portal.test(path)) &&
    paths.every(path => portal.test(path) || companion(path) || (installation && install.has(path))) ? 'meta' : 'all'
}

export function deploymentScope(event, before, head) {
  if (event !== 'push' || /^0{40}$/.test(before)) return 'all'
  if (![before, head].every(sha => /^[a-f0-9]{40}$/.test(sha))) throw new Error('Missing push revision')
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })
  if (before === avatarBase && isAvatarRelease(before, git('merge-base', avatarFeature, head).trim(),
    git('diff', '--name-only', '--no-renames', '-z', avatarFeature, head).split('\0').filter(Boolean))) return 'meta'
  // Do not truncate large pushes or lose the source side of a rename.
  const paths = git('diff', '--name-only', '--no-renames', '-z', before, head).split('\0').filter(Boolean)
  if (paths.length === 1 && paths[0] === portalEntry) {
    const change = git('diff', '--raw', '--no-abbrev', '--no-renames', '-z', before, head)
    return isPortalVerification(change) ? 'meta' : 'all'
  }
  // This first release installs its selector too. Only the reviewed workflow
  // transition is exempt; a future workflow or mixed change retains all sites.
  const installation = paths.includes(workflow) &&
    git('rev-parse', before + ':' + workflow).trim() === 'cfa71457a35159bf8c2d7945c29700bfe658b3cd' &&
    git('rev-parse', head + ':' + workflow).trim() === '266ec5f9a8c2be1a9c77cb0ffe0a5ec10ccd287e'
  return classify(paths, installation)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const target = deploymentScope(process.env.GITHUB_EVENT_NAME, process.env.BEFORE, process.env.GITHUB_SHA)
  appendFileSync(process.env.GITHUB_OUTPUT, 'target=' + target + '\n')
  console.log('Release scope: ' + target)
}
