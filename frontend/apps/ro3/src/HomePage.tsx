import type { MouseEvent } from 'react'
import { ArrowRight, ArrowUpRight, ChevronRight } from 'lucide-react'
import { browserMemory } from '@gamemap/state-memory'
import { cn } from '@gamemap/ui'
import heroKv from './assets/home/hero-kv.webp'
import officialLogo from './assets/home/official-logo.webp'
import buildsArt from './assets/home/builds.webp'
import buildsKnight from './assets/home/builds-knight.webp'
import content from './locales/zh-CN.json'
import { hrefForKey, navigateOnClick, type NavKey } from './navigation'
import { PROFESSION_LINES } from './professionCatalog'
import { wikiContextRecord } from './wikiMemory'
import {
  HOME_CLASS_ENTRIES,
  OFFICIAL_GUILD_RALLY_URL,
  OFFICIAL_NEWS,
  OFFICIAL_NEWS_URL,
  OFFICIAL_SITE_URL,
  PRIMARY_WIKI_ENTRIES,
  resolveOfficialMilestone,
  SECONDARY_WIKI_ENTRIES,
  type HomeClassEntry,
  type HomeWikiEntry,
  type OfficialNewsKind,
} from './homeData'
import './home.css'

const homeText = content.home

const TILE_TONE_CLASS: Record<HomeWikiEntry['tone'], string> = {
  amber: 'ro3-home-tile-amber',
  sky: 'ro3-home-tile-sky',
  slate: 'ro3-home-tile-slate',
  rose: 'ro3-home-tile-rose',
  violet: 'ro3-home-tile-violet',
  gold: 'ro3-home-tile-gold',
  teal: 'ro3-home-tile-teal',
}

const NEWS_TAG_CLASS: Record<OfficialNewsKind, string> = {
  preview: 'ro3-home-tag-preview',
  event: 'ro3-home-tag-event',
  notice: 'ro3-home-tag-notice',
}

function SectionHeading({
  id,
  title,
  meta,
  action,
}: {
  id: string
  title: string
  meta?: string
  action?: React.ReactNode
}) {
  return (
    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden="true" className="ro3-home-section-bar h-4 w-1 shrink-0 rounded-full" />
        <h2 id={id} className="text-base font-bold tracking-tight text-foreground md:text-lg">
          {title}
        </h2>
        {meta ? (
          <span className="hidden text-xs text-muted-foreground sm:inline">{meta}</span>
        ) : null}
      </div>
      {action}
    </div>
  )
}

export function HomeHero({
  onNavigate,
  now,
}: {
  onNavigate: (key: NavKey) => void
  now?: Date
}) {
  const phase = resolveOfficialMilestone(now)

  return (
    <section
      aria-label={homeText.title}
      className="ro3-home-hero shrink-0"
    >
      <div className="ro3-home-hero-art" aria-hidden="true">
        <img
          src={heroKv}
          alt=""
          decoding="async"
          fetchPriority="high"
          className="ro3-home-hero-img"
        />
      </div>
      <div className="ro3-home-hero-scrim" aria-hidden="true" />

      <div className="relative mx-auto flex w-full max-w-[var(--arkive-content-standard)] flex-col justify-center px-4 py-4 md:min-h-[14rem] md:px-6 md:py-5 xl:px-8">
        <div className="flex max-w-2xl flex-col items-start gap-2 md:gap-2.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <img
              src={officialLogo}
              alt={content.pageTitle}
              className="ro3-home-logo h-10 w-auto object-contain md:h-[4rem]"
            />
            {phase !== 'expired' ? (
              <a
                href={phase === 'recruiting' ? OFFICIAL_GUILD_RALLY_URL : OFFICIAL_NEWS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="ro3-home-hero-pill inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium text-white transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    phase === 'recruiting' ? 'bg-red-400' : 'bg-sky-300',
                  )}
                />
                <span className="sm:hidden">
                  {phase === 'recruiting'
                    ? homeText.hero.milestoneRecruitingShort
                    : homeText.hero.milestoneUpcomingShort}
                </span>
                <span className="hidden sm:inline">
                  {phase === 'recruiting'
                    ? homeText.hero.milestoneRecruiting
                    : homeText.hero.milestoneUpcoming}
                </span>
              </a>
            ) : null}
          </div>

          <div className="space-y-1">
            <p className="text-sm font-medium text-white/95 md:text-base">
              {homeText.hero.subtitle}
            </p>
            <p className="hidden text-xs text-white/80 md:block md:text-sm">
              {homeText.hero.summary}
            </p>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <a
              href={hrefForKey('builds')}
              onClick={navigateOnClick('builds', onNavigate)}
              className="ro3-home-hero-cta-primary inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-sm font-bold transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:min-h-10 md:px-5"
            >
              <span>{homeText.hero.primaryCta}</span>
              <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
            </a>
            <a
              href={hrefForKey('wiki-skills')}
              onClick={navigateOnClick('wiki-skills', onNavigate)}
              className="ro3-home-hero-cta-secondary inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:min-h-10 md:px-5"
            >
              <span>{homeText.hero.secondaryCta}</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}

export function HomePage({
  onNavigate,
  now,
}: {
  onNavigate: (key: NavKey) => void
  now?: Date
}) {
  const phase = resolveOfficialMilestone(now)

  const openClassSkills = (entry: HomeClassEntry) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    // Pre-seed the profession wiki's session state so /skills opens directly on the chosen class.
    const defaultLine = PROFESSION_LINES[0]
    browserMemory.write(wikiContextRecord('skills.line', defaultLine.id), entry.id)
    browserMemory.write(wikiContextRecord('skills.route', defaultLine.routes[0].id), entry.defaultRouteId)
    onNavigate('wiki-skills')
  }

  return (
    <div className="flex flex-col gap-4 pb-2 md:gap-5">
      {/* Screen-reader document heading; visible branding is carried by the top bar and official logo. */}
      <h1 className="sr-only">{homeText.title}</h1>

      <div className="grid items-start gap-4 md:gap-5 lg:grid-cols-[minmax(0,1.92fr)_minmax(18.5rem,1fr)] lg:gap-6">
        {/* Left workbench column: flagship Build Manual + 7 encyclopedias */}
        <div className="flex min-w-0 flex-col gap-4 md:gap-5">
          {/* Section 1: Flagship tool — Build Manual */}
          <section aria-labelledby="home-tools">
            <div className="hidden md:block">
              <SectionHeading
                id="home-tools"
                title={homeText.toolsSection}
                action={
                  <span className="hidden text-xs text-muted-foreground sm:inline">
                    {homeText.buildsCard.cloudHint}
                  </span>
                }
              />
            </div>

            <a
              href={hrefForKey('builds')}
              onClick={navigateOnClick('builds', onNavigate)}
              data-testid="home-builds-card"
              className="ro3-home-builds-card group block p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:p-4"
            >
              {/* Desktop right-side official Knight artwork */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 hidden w-44 overflow-hidden md:block xl:w-52"
              >
                <div className="ro3-home-builds-art-glow absolute -inset-y-4 -right-6 w-52 rounded-full" />
                <img
                  src={buildsKnight}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute right-0 bottom-0 h-[106%] w-auto max-w-none object-contain transition-transform duration-300 group-hover:scale-[1.03]"
                />
              </div>

              <div className="relative flex items-center gap-3 md:items-start md:gap-4 md:pr-40 xl:pr-48">
                <span className="grid size-12 shrink-0 place-items-center rounded-[var(--arkive-radius-media)] border border-border bg-card shadow-xs md:size-15">
                  <img
                    src={buildsArt}
                    alt=""
                    className="size-9 object-contain md:size-11"
                  />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold text-foreground md:text-xl">
                      {content.builds.title}
                    </span>
                    <span className="rounded-full bg-[color:var(--arkive-filter-active)] px-2.5 py-0.5 text-xs font-medium text-[color:var(--arkive-nav-active)]">
                      {homeText.buildsCard.badge}
                    </span>
                  </div>

                  <p className="mt-0.5 text-xs leading-snug text-muted-foreground md:hidden">
                    {homeText.buildsCard.mobileDescription}
                  </p>
                  <p className="mt-1 hidden text-sm leading-relaxed text-muted-foreground md:block">
                    {homeText.buildsCard.description}
                  </p>

                  <div className="mt-3 hidden flex-wrap items-center gap-2 md:flex">
                    {homeText.buildsCard.capabilities.map((cap) => (
                      <span
                        key={cap}
                        className="rounded-full border border-border bg-background/85 px-2.5 py-1 text-xs font-medium text-foreground/85"
                      >
                        {cap}
                      </span>
                    ))}
                    <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-foreground px-3.5 py-1.5 text-xs font-bold text-background transition-transform group-hover:translate-x-0.5">
                      <span>{homeText.buildsCard.cta}</span>
                      <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
                    </span>
                  </div>
                </div>

                <ArrowRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-[color:var(--arkive-nav-active)] md:hidden"
                />
              </div>
            </a>
          </section>

          {/* Section 2: 7-category Encyclopedia */}
          <section aria-labelledby="home-wiki">
            <SectionHeading
              id="home-wiki"
              title={homeText.wikiSection}
              meta={homeText.wikiMeta}
              action={
                <a
                  href={hrefForKey('wiki-skills')}
                  onClick={navigateOnClick('wiki-skills', onNavigate)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[color:var(--arkive-nav-active)] hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring md:text-sm"
                >
                  <span>{homeText.wikiAllLink}</span>
                  <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
                </a>
              }
            />

            {/* Mobile compact grid (< md): 2-col on 320px narrow screens, 4+3 balanced rows from 370px+ */}
            <div className="flex flex-col gap-2 md:hidden">
              <div className="grid grid-cols-2 gap-2 min-[370px]:grid-cols-4">
                {[...PRIMARY_WIKI_ENTRIES, SECONDARY_WIKI_ENTRIES[0]].map((entry) => {
                  const meta = homeText.wikiCards[entry.view]
                  return (
                    <a
                      key={entry.key}
                      href={hrefForKey(entry.key)}
                      onClick={navigateOnClick(entry.key, onNavigate)}
                      className="flex flex-col items-center rounded-[var(--arkive-radius-media)] border border-border bg-card px-2 py-2.5 text-center transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span
                        className={cn(
                          'grid size-10 place-items-center rounded-[var(--arkive-radius-standard)] border',
                          TILE_TONE_CLASS[entry.tone],
                        )}
                      >
                        <img src={entry.art} alt="" className="size-8 object-contain" />
                      </span>
                      <span className="mt-2 text-xs font-bold leading-tight text-foreground">
                        {content.wiki.tabs[entry.view]}
                      </span>
                      <span className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                        {meta.shortCount}
                      </span>
                    </a>
                  )
                })}
              </div>

              <div className="grid grid-cols-2 gap-2 min-[370px]:grid-cols-3">
                {SECONDARY_WIKI_ENTRIES.slice(1).map((entry, idx) => {
                  const meta = homeText.wikiCards[entry.view]
                  return (
                    <a
                      key={entry.key}
                      href={hrefForKey(entry.key)}
                      onClick={navigateOnClick(entry.key, onNavigate)}
                      className={cn(
                        'flex flex-col items-center rounded-[var(--arkive-radius-media)] border border-border bg-card px-2 py-2.5 text-center transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring',
                        idx === 2 && 'col-span-2 flex-row justify-center gap-3 min-[370px]:col-span-1 min-[370px]:flex-col min-[370px]:gap-0',
                      )}
                    >
                      <span
                        className={cn(
                          'grid size-10 shrink-0 place-items-center rounded-[var(--arkive-radius-standard)] border',
                          TILE_TONE_CLASS[entry.tone],
                        )}
                      >
                        <img src={entry.art} alt="" className="size-8 object-contain" />
                      </span>
                      <span
                        className={cn(
                          'flex flex-col',
                          idx === 2 ? 'items-start text-left min-[370px]:items-center min-[370px]:text-center' : 'items-center',
                        )}
                      >
                        <span className={cn('text-xs font-bold leading-tight text-foreground', idx === 2 ? 'min-[370px]:mt-2' : 'mt-2')}>
                          {content.wiki.tabs[entry.view]}
                        </span>
                        <span className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                          {meta.shortCount}
                        </span>
                      </span>
                    </a>
                  )
                })}
              </div>
            </div>

            {/* Desktop & tablet structured 3 + 4 grid (md+) */}
            <div className="hidden flex-col gap-3.5 md:flex">
              {/* Row 1: 3 primary encyclopedias */}
              <div className="grid grid-cols-3 gap-3.5">
                {PRIMARY_WIKI_ENTRIES.map((entry) => {
                  const meta = homeText.wikiCards[entry.view]
                  return (
                    <a
                      key={entry.key}
                      href={hrefForKey(entry.key)}
                      onClick={navigateOnClick(entry.key, onNavigate)}
                      data-testid={`home-wiki-${entry.view}`}
                      className="group flex flex-col rounded-[var(--arkive-radius-media)] border border-border bg-card p-4 transition-[border-color,background-color,transform] duration-180 hover:-translate-y-0.5 hover:border-[color:var(--arkive-nav-active)]/45 focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={cn(
                            'grid size-12 shrink-0 place-items-center rounded-[var(--arkive-radius-standard)] border',
                            TILE_TONE_CLASS[entry.tone],
                          )}
                        >
                          <img src={entry.art} alt="" className="size-9 object-contain transition-transform duration-200 group-hover:scale-105" />
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                          <strong className="whitespace-nowrap text-base font-bold leading-tight text-foreground group-hover:text-[color:var(--arkive-nav-active)]">
                            {content.wiki.tabs[entry.view]}
                          </strong>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium leading-none tabular-nums text-muted-foreground">
                            {meta.count}
                          </span>
                        </div>
                      </div>

                      <p className="mt-2.5 flex-1 text-xs leading-relaxed text-muted-foreground">
                        {meta.description}
                      </p>

                      {'tags' in meta && meta.tags.length > 0 ? (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {meta.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </a>
                  )
                })}
              </div>

              {/* Row 2: 4 secondary encyclopedias */}
              <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
                {SECONDARY_WIKI_ENTRIES.map((entry) => {
                  const meta = homeText.wikiCards[entry.view]
                  return (
                    <a
                      key={entry.key}
                      href={hrefForKey(entry.key)}
                      onClick={navigateOnClick(entry.key, onNavigate)}
                      data-testid={`home-wiki-${entry.view}`}
                      className="group flex flex-col rounded-[var(--arkive-radius-media)] border border-border bg-card p-3.5 transition-[border-color,background-color,transform] duration-180 hover:-translate-y-0.5 hover:border-[color:var(--arkive-nav-active)]/45 focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={cn(
                            'grid size-11 shrink-0 place-items-center rounded-[var(--arkive-radius-standard)] border',
                            TILE_TONE_CLASS[entry.tone],
                          )}
                        >
                          <img src={entry.art} alt="" className="size-8 object-contain transition-transform duration-200 group-hover:scale-105" />
                        </span>
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                          {meta.count}
                        </span>
                      </div>

                      <strong className="mt-3 text-sm font-bold text-foreground group-hover:text-[color:var(--arkive-nav-active)]">
                        {content.wiki.tabs[entry.view]}
                      </strong>
                      <p className="mt-1 flex-1 text-xs leading-relaxed text-muted-foreground">
                        {meta.description}
                      </p>
                      <span className="mt-2.5 inline-flex items-center gap-0.5 text-xs font-medium text-[color:var(--arkive-nav-active)]">
                        <span>{meta.action}</span>
                        <ChevronRight className="size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                      </span>
                    </a>
                  )
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Right column: official news + 6 base classes quick jump */}
        <div className="flex min-w-0 flex-col gap-4 md:gap-5">
          {/* Section 3: Official News */}
          <section aria-labelledby="home-news">
            <SectionHeading
              id="home-news"
              title={homeText.newsSection}
              action={
                <a
                  href={OFFICIAL_NEWS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[color:var(--arkive-nav-active)] hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring md:text-sm"
                >
                  <span>{homeText.newsAllLink}</span>
                  <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
                </a>
              }
            />

            <div className="overflow-hidden rounded-[var(--arkive-radius-floating)] border border-border bg-card">
              {phase !== 'expired' ? (
                <div className="p-3 pb-1 md:p-3 md:pb-1">
                  <a
                    href={phase === 'recruiting' ? OFFICIAL_GUILD_RALLY_URL : OFFICIAL_NEWS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="home-official-milestone"
                    className="ro3-home-milestone block px-3 py-2 transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold leading-none',
                          phase === 'recruiting' ? 'ro3-home-badge-recruiting' : 'ro3-home-badge-upcoming',
                        )}
                      >
                        {phase === 'recruiting'
                          ? homeText.news.statusRecruiting
                          : homeText.news.statusUpcoming}
                      </span>
                      <strong className="text-sm font-bold leading-snug">
                        {homeText.news.milestoneTitle}
                      </strong>
                    </div>
                    <p className="ro3-home-milestone-sub mt-1 text-xs leading-snug">
                      {phase === 'recruiting'
                        ? homeText.news.milestoneRecruitingDetail
                        : homeText.news.milestoneUpcomingDetail}
                    </p>
                  </a>
                </div>
              ) : null}

              <ul className="divide-y divide-border px-3.5 py-0.5">
                {OFFICIAL_NEWS.map((item) => {
                  const copy = homeText.news.items[item.id as keyof typeof homeText.news.items]
                  return (
                    <li key={item.id}>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group block py-2 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold leading-none',
                              NEWS_TAG_CLASS[item.kind],
                            )}
                          >
                            {homeText.news.kinds[item.kind]}
                          </span>
                          <time
                            dateTime={item.date}
                            className="font-mono text-xs tabular-nums text-muted-foreground"
                          >
                            <span className="md:hidden">{item.shortDate}</span>
                            <span className="hidden md:inline">{item.date}</span>
                          </time>
                        </div>
                        <p className="mt-1 text-sm font-bold leading-snug text-foreground group-hover:text-[color:var(--arkive-nav-active)]">
                          {copy.title}
                        </p>
                        <p className="mt-0.5 hidden text-xs leading-snug text-muted-foreground sm:block">
                          {copy.digest}
                        </p>
                      </a>
                    </li>
                  )
                })}
              </ul>

              <div className="border-t border-border bg-muted/40 px-3.5 py-2">
                <a
                  href={OFFICIAL_SITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-[color:var(--arkive-nav-active)] focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span>{homeText.news.officialSiteLink}</span>
                  <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
                </a>
              </div>
            </div>
          </section>

          {/* Section 4: 6 Base Classes Quick Jump */}
          <section aria-labelledby="home-classes">
            <SectionHeading
              id="home-classes"
              title={homeText.classesSection}
              action={
                <span className="text-xs text-muted-foreground">{homeText.classesHint}</span>
              }
            />

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
              {HOME_CLASS_ENTRIES.map((entry) => {
                const label = content.wiki.professions.lines[entry.id]
                const summary = homeText.classSummaries[entry.id]
                return (
                  <a
                    key={entry.id}
                    href={hrefForKey('wiki-skills')}
                    onClick={openClassSkills(entry)}
                    data-testid={`home-class-${entry.id}`}
                    className="group flex flex-col gap-1.5 rounded-[var(--arkive-radius-standard)] border border-border bg-card p-2.5 transition-[border-color,background-color] duration-180 hover:border-[color:var(--arkive-nav-active)]/45 hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <div className="flex items-center gap-2">
                      <img
                        src={entry.emblem}
                        alt=""
                        className="size-8 shrink-0 rounded-full object-cover"
                      />
                      <strong className="truncate text-sm font-bold text-foreground group-hover:text-[color:var(--arkive-nav-active)]">
                        {label}
                      </strong>
                    </div>
                    <span className="truncate text-xs text-muted-foreground">
                      {summary}
                    </span>
                  </a>
                )
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
