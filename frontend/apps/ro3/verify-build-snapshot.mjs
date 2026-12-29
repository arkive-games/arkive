import { inspect } from '../../scripts/snapshot-check.mjs'

// Prerender, the upload check and the live probe must enforce the same policy.
export function verifyBuildSnapshot(html) {
  return inspect(html, undefined, 'https://ro3.arkive.games/builds')
}
