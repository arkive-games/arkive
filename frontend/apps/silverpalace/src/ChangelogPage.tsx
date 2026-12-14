import { VersionHistory, resolveChangelog, type ChangelogFile } from '@gamemap/ui'
import { TopBar, locale, text, SiteInfo } from './SiteChrome'
import raw from './changelog.json'

const entries = resolveChangelog(raw as ChangelogFile, locale)

export function ChangelogPage() {
  return <div className="flex min-h-dvh flex-col bg-background text-foreground">
    <TopBar active="/changelog" />
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <h1 className="mb-6 text-2xl font-bold">{text.changelog}</h1>
      <VersionHistory entries={entries} labels={{
        current: text.current,
        kinds: { feature: text.feature, improvement: text.improvement, fix: text.fix, data: text.data },
      }} />
      <div className="mt-8 border-t border-border pt-6"><SiteInfo /></div>
    </main>
  </div>
}
