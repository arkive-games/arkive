import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { IconCalendar } from '@tabler/icons-react'
import {
  Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger,
  Popover, PopoverContent, PopoverTrigger, useIsMobile,
  resolvePlatformChangelog, type PlatformChangelogFile, type PlatformTarget,
} from '@gamemap/ui'
import { FooterShore } from './FooterShore'
import { SITES } from './sites'
import { groupDailyChanges, updatesByDate } from './updatesByDate'
import raw from './platform-changelog.json'

const TARGET_KEYS: Record<PlatformTarget, string> = {
  aion2: 'site.aion2.name',
  gmzz: 'site.gmzz.name',
  silverpalace: 'site.silverpalace.name',
  oss: 'site.oss.name',
  glimmith: 'site.glimmith.name',
  palworld: 'site.palworld.name',
  pbz: 'site.pbz.name',
  'petit-planet': 'site.petit-planet.name',
  ro3: 'site.ro3.name',
  sts2: 'site.sts2.name',
  vrising: 'site.vrising.name',
}

// The platform history has the same scope on the web and in the Toy.
const OPEN_GAMES = SITES.filter(site => !site.comingSoon).map(site => site.id)

function GameScope({ targets }: { targets: PlatformTarget[] | null }) {
  const { t } = useTranslation()
  if (targets === null) return <span>{t('nav.allGames')}</span>
  const names = targets.map(target => t(TARGET_KEYS[target])).join(' · ')
  if (targets.length === 1) return <span>{names}</span>
  return <details>
    <summary className="w-fit cursor-pointer rounded-sm hover:text-foreground focus-visible:outline-auto">
      {t('platformUpdates.gameCount', { count: targets.length })}
    </summary>
    <p className="mt-1">{names}</p>
  </details>
}

export function PlatformUpdatesDialog({ linked = false, onDismissLink, children }: {
  linked?: boolean
  onDismissLink?: () => void
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={linked || open} onOpenChange={next => {
      setOpen(next)
      if (!next && linked) onDismissLink?.()
    }}>
      <DialogTrigger asChild><button type="button">{children ?? t('footer.updateHistory')}</button></DialogTrigger>
      <DialogContent
        size="lg"
        className="footer-dialog h-[min(42rem,calc(100dvh-2rem))] grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-0 overflow-hidden pb-0"
        closeButtonProps={{ 'aria-label': t('footerDialogs.close') }}
      >
        <div className="footer-about-hero items-center">
          <span className="footer-about-sun" aria-hidden="true" />
          <DialogTitle className="arkive-dialog-title">{t('footer.updateHistory')}</DialogTitle>
          <DialogDescription className="sr-only">{t('platformUpdates.title')}</DialogDescription>
        </div>
        <UpdateTimeline />
        <FooterShore />
      </DialogContent>
    </Dialog>
  )
}

function UpdateTimeline() {
  const { t, i18n } = useTranslation()
  const mobile = useIsMobile()
  const locale = i18n.resolvedLanguage ?? i18n.language
  const entries = useMemo(() => resolvePlatformChangelog(raw as PlatformChangelogFile, locale), [locale])
  const [mode, setMode] = useState<'all' | 'day' | 'range'>('all')
  const [day, setDay] = useState(entries[0]?.date ?? '')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const start = mode === 'day' ? day : mode === 'range' ? from : ''
  const end = mode === 'day' ? day : mode === 'range' ? to : ''
  const invalid = Boolean(start && end && end < start)
  const days = useMemo(() => updatesByDate(entries, start, end).map(([date, changes]) => ({
    date, groups: groupDailyChanges(changes, OPEN_GAMES),
  })), [entries, start, end])
  const dateControl = 'self-stretch rounded-full border border-muted-foreground bg-background text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
  const inputClass = `${dateControl} w-36 min-w-0 px-3 text-sm tabular-nums max-md:h-10`
  const labelClass = 'inline-flex items-center justify-between gap-2 whitespace-nowrap text-xs text-muted-foreground'
  const dateFields = mode === 'day' ? (
    <label className={labelClass}>
      {t('platformUpdates.date')}
      <input type="date" className={inputClass} value={day} onChange={e => setDay(e.target.value)} />
    </label>
  ) : <>
    <label className={labelClass}>
      {t('platformUpdates.start')}
      <input type="date" className={inputClass} value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} />
    </label>
    <label className={labelClass}>
      {t('platformUpdates.end')}
      <input type="date" className={inputClass} value={to} min={from || undefined} aria-invalid={invalid} onChange={e => setTo(e.target.value)} />
    </label>
  </>

  return <>
    <div className="flex items-center justify-between gap-1 border-b border-border py-3">
      <div className="inline-flex shrink-0 gap-0.5 whitespace-nowrap rounded-full bg-muted p-1 md:gap-1" role="group" aria-label={t('platformUpdates.date')}>
        {(['all', 'day', 'range'] as const).map(option => (
          <button key={option} type="button" aria-pressed={mode === option} onClick={() => setMode(option)}
            className="min-h-8 rounded-full px-1.5 text-sm text-muted-foreground aria-pressed:bg-background aria-pressed:font-semibold aria-pressed:text-foreground aria-pressed:shadow-sm md:px-3">
            {t(`platformUpdates.${option}`)}
          </button>
        ))}
      </div>
      {mode !== 'all' && (mobile ? (
        <Popover key={mode}>
          <PopoverTrigger asChild>
            <button type="button" className={`${dateControl} inline-grid w-10 shrink-0 place-items-center`}
              aria-label={t(`platformUpdates.${mode}`)} title={t(`platformUpdates.${mode}`)}>
              <IconCalendar className="size-5" aria-hidden="true" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" collisionPadding={12} aria-label={t(`platformUpdates.${mode}`)}
            className="z-[calc(var(--arkive-layer-sheet)+1)] grid w-auto gap-2">{dateFields}</PopoverContent>
        </Popover>
      ) : <div className="inline-flex self-stretch gap-3">{dateFields}</div>)}
    </div>
    <div key={JSON.stringify([mode, start, end])} className="min-h-0 overflow-y-auto overscroll-contain pt-3" tabIndex={0} role="region" aria-label={t('platformUpdates.title')}>
      {!invalid && days.length > 0 && (mode !== 'day' || day) ? <ol className="space-y-5">
        {days.map(({ date, groups }) => (
          <li key={date}>
            <h3 className="flex items-center gap-2 text-sm font-bold tabular-nums">
              <span aria-hidden="true" className="size-2 rounded-full bg-primary" />
              <time dateTime={date}>{date}</time>
            </h3>
            <ul className="ml-1 mt-2 space-y-3 border-l border-border pl-4">
              {groups.map(({ kind, scopes }) => (
                <li key={kind} className="space-y-2">
                  <h4 className="text-sm font-semibold">{t(`platformUpdates.kinds.${kind}`)}</h4>
                  {scopes.map(({ key, start, targets, changes }) => (
                    <div key={key} className="space-y-1">
                      <div className="text-xs text-muted-foreground"><GameScope targets={targets} /></div>
                      <ol start={start} className="grid list-decimal gap-x-6 gap-y-1.5 md:grid-cols-2">
                        {changes.map(change => (
                          <li key={change.key} className="ml-5 min-w-0 text-sm leading-relaxed break-words marker:font-semibold marker:text-muted-foreground only:col-span-full">
                            {change.text}
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol> : <p className="py-5 text-center text-sm text-muted-foreground" role="status">
        {t(invalid ? 'platformUpdates.invalidRange' : 'platformUpdates.empty')}
      </p>}
    </div>
  </>
}
