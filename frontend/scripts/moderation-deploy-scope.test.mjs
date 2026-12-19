import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { classify, deploymentScope, isAvatarRelease, isPortalPublisherInstall } from '../../.github/scripts/moderation-deploy-scope.mjs'

const page = 'frontend/apps/meta/src/moderation/ReviewDetail.tsx'
const history = 'frontend/apps/meta/src/platform-changelog.json'
const workflow = '.github/workflows/deploy.yml'
const installer = [workflow, '.github/scripts/moderation-deploy-scope.mjs', 'frontend/scripts/moderation-deploy-scope.test.mjs']

describe('protected moderation release scope', () => {
  it('narrows the exact portal publisher installation, not other release or app changes', () => {
    const before = '26ab466729a2030ce0dffdbd06e09bf3ab0aa95e'
    const after = 'd6113e89ca082a101cf44f647b0d44fbb9fa30e0'
    expect(isPortalPublisherInstall(installer, before, after)).toBe(true)
    expect(isPortalPublisherInstall([...installer, 'frontend/apps/oss/src/App.tsx'], before, after)).toBe(false)
    expect(isPortalPublisherInstall(installer, after, before)).toBe(false)
  })
  it('narrows the exact avatar feature but not a mixed push or changed base', () => {
    const base = '316bd43799d415a2b87dd7bb0024766a770e104f', feature = '339ef2da86b81b564b983d2bb9810f1335ee4060'
    expect(isAvatarRelease(base, feature, [history, ...installer.slice(1)])).toBe(true)
    for (const path of [workflow, page, 'backend-go/internal/core/policy/service.go', 'frontend/packages/api-core/src/generated/sdk.gen.ts']) {
      expect(isAvatarRelease(base, feature, [history, path])).toBe(false)
    }
    expect(isAvatarRelease(feature, feature, [])).toBe(false)
    expect(isAvatarRelease(base, base, [])).toBe(false)
  })
  it('narrows only a portal review change, including its exact initial installation', () => {
    expect(classify([page, history])).toBe('meta')
    expect(classify([page, history, ...installer], true)).toBe('meta')
    expect(classify([page, ...installer])).toBe('all')
    expect(classify(installer, true)).toBe('all')
  })
  it.each(['frontend/apps/meta/public/fonts/file', 'frontend/apps/meta/src/assets/oss-launcher.png',
    'frontend/apps/oss/src/App.tsx', 'frontend/packages/ui/src/dialog.tsx', 'frontend/pnpm-lock.yaml',
    'frontend/apps/meta/src/moderationish.ts', 'frontend/packages/api-core/src/generated/sdk.gen.ts',
  ])('does not narrow shared, unknown or mixed changes: %s', path => {
    expect(classify([page, path], true)).toBe('all')
  })
  it('preserves the manual matrix and stops on incomplete push metadata', () => {
    expect(classify([page, 'backend-go/internal/core/policy/service.go', 'docs/backend-komodo.md'])).toBe('meta')
    expect(classify(['backend-go/internal/core/policy/service.go'])).toBe('all')
    expect(deploymentScope('workflow_dispatch')).toBe('all')
    expect(() => deploymentScope('push', '', '')).toThrow()
  })
  it('uses the same approved project, permissions, concurrency and release steps', () => {
    const { parse } = createRequire(new URL('../apps/aion2/package.json', import.meta.url))('yaml')
    const config = parse(readFileSync(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8'))
    const full = config.jobs['build-deploy'], meta = config.jobs['meta-deploy']
    expect(config.permissions).toEqual({ contents: 'read' })
    expect(meta.strategy.matrix.include).toEqual([full.strategy.matrix.include.find(row => row.app === 'meta')])
    expect(meta.steps).toEqual(full.steps)
    for (const job of [full, meta]) {
      const publishers = job.steps.filter(step => step.env?.EDGEONE_API_TOKEN || step.run?.includes('makers deploy'))
      expect(publishers).toHaveLength(1)
      expect(publishers[0].if).toBeUndefined()
      expect(publishers[0].run.trim().split('\n')[0]).toBe('node scripts/verify-community-release.mjs ${{ matrix.app }} "$GITHUB_SHA"')
      const [linked, other] = publishers[0].run.split('\nelse\n')
      expect(linked).toContain("if [[ '${{ matrix.app }}' == meta ]]")
      expect(linked).toContain('"ProjectId":"makers-smfzbdtfok95"')
      expect(linked).toContain('EDGEONE_NON_INTERACTIVE=1')
      expect(linked).toMatch(/edgeone@1\.7\.11 makers deploy "\$dist" -t /)
      expect(other).toContain('edgeone@1.6.21 makers deploy apps/${{ matrix.app }}/dist -n ${{ matrix.project }}')
      expect(job.steps.find(s => s.run?.includes('--live')).if).toBeUndefined()
    }
    expect(meta.concurrency).toEqual(full.concurrency)
    expect([full.needs, meta.needs]).toEqual(['scope', 'scope'])
    expect([full.if, meta.if]).toEqual(['all', 'meta'].map(value => "github.ref == 'refs/heads/master' && needs.scope.outputs.target == '" + value + "'"))
  })
})
