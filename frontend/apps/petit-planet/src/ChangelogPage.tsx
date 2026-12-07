import { ArkiveSiteInfo, resolveArkiveHomeUrl } from '@gamemap/map-shell'
import { ARKIVE_FEEDBACK_QQ_GROUP, VersionHistory, resolveChangelog, type ChangelogFile } from '@gamemap/ui'
import { catalogText, type Language } from './data'
import history from './changelog.json'

export function ChangelogPage({ language }: { language: Language }) {
  const { history: text, brand, site } = catalogText[language]
  return <article className="max-w-3xl">
    <h1 className="mb-6 text-2xl font-bold">{text.title}</h1>
    <VersionHistory className="handbook-history" entries={resolveChangelog(history as ChangelogFile, language)} labels={text} />
    <ArkiveSiteInfo className="mt-8 border-t border-border pt-6" strings={text}
      arkiveName={brand} gameName={site} developerName="HoYoverse"
      arkiveHomeUrl={resolveArkiveHomeUrl({ envUrl: import.meta.env.VITE_HOME_URL, dev: import.meta.env.DEV, toy: false })}
      version={history.entries[0].version} gameUpdatesUrl="#changelog"
      feedbackGroup={{ label: text.group, number: ARKIVE_FEEDBACK_QQ_GROUP, copyLabel: text.copy, copiedLabel: text.copied }} />
  </article>
}
