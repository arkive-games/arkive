import { useId, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@gamemap/ui'

export interface EncyclopediaEntry { key: string; label: string; icon: ReactNode; children?: readonly EncyclopediaEntry[] }
export interface EncyclopediaGroup { key: string; label: string; icon?: ReactNode; collapsible?: boolean; entries: readonly EncyclopediaEntry[] }
const currentEntry = (entry: EncyclopediaEntry, active: string): boolean => entry.key === active || Boolean(entry.children?.some(child => currentEntry(child, active)))
const desktopQuery = '(min-width: 1024px)'
function subscribeDesktop(changed: () => void) {
  const media = window.matchMedia(desktopQuery)
  media.addEventListener('change', changed)
  return () => media.removeEventListener('change', changed)
}
/** Mount a toolbar in only one place when an app adapts its existing mobile shell. */
export function useEncyclopediaDesktop() {
  return useSyncExternalStore(subscribeDesktop, () => window.matchMedia(desktopQuery).matches, () => false)
}

function DirectoryGroup({ group, collapsed, active, compactGroups, children }: { group: EncyclopediaGroup; collapsed: boolean; active: string; compactGroups: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(true)
  const id = useId()
  if (collapsed && compactGroups && group.collapsible) return <section className="mb-4">
    <button type="button" aria-label={group.label} title={group.label} aria-expanded={open} aria-controls={id}
      onClick={() => setOpen(value => !value)}
      className="mb-2 flex min-h-11 w-full items-center rounded-lg px-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
      <span className="grid size-7 shrink-0 place-items-center" aria-hidden>{group.icon}</span>
    </button>
    <div id={id} hidden={!open} className="space-y-1">{children}</div>
  </section>
  if (!group.collapsible || collapsed) return <div className="mb-4 space-y-1">
    {!collapsed && group.label && <p className="px-2 py-1 text-xs font-semibold text-muted-foreground">{group.label}</p>}
    {children}
  </div>
  return <section className="mb-4">
    <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}
      className={cn('flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring',
        group.entries.some(entry => currentEntry(entry, active)) ? 'text-foreground' : 'text-muted-foreground')}>
      <span className="grid size-7 shrink-0 place-items-center" aria-hidden>{group.icon}</span>
      <span className="min-w-0 flex-1 break-words">{group.label}</span>
      <ChevronDown className={cn('size-4 shrink-0 transition-transform', !open && '-rotate-90')} aria-hidden />
    </button>
    <div id={id} hidden={!open} className="ml-5 mt-1 space-y-1 border-l border-border pl-2">{children}</div>
  </section>
}

export interface EncyclopediaWorkspaceProps {
  groups: readonly EncyclopediaGroup[]; active: string; label: string;
  collapsed: boolean; onCollapsedChange: (collapsed: boolean) => void;
  collapseLabel: string; expandLabel: string;
  renderLink: (entry: EncyclopediaEntry, className: string, children: ReactNode) => ReactNode;
  /** Keep game-owned subsection portals mounted while the directory folds. */
  renderSubnavigation?: (entry: EncyclopediaEntry) => ReactNode;
  /** Game artwork hooks only. Do not override the shared guide, inset or rail width. */
  railClassName?: string;
  /** Optional game-owned reading history, hidden with the expanded labels. */
  railFooter?: ReactNode;
  /** Preserve row pitch and nested space for a fixed directory of single-line entries. */
  stableRows?: boolean;
  appearance?: 'framed' | 'quiet';
  children: ReactNode;
}

/** Compose inside ArkiveContentPage. The shell owns both rail states and their common leading edge. */
export function ArkiveEncyclopediaWorkspace({ groups, active, label, collapsed, onCollapsedChange, collapseLabel, expandLabel, renderLink, renderSubnavigation, railClassName, railFooter, stableRows, appearance = 'quiet', children }: EncyclopediaWorkspaceProps) {
  const navId = useId()
  const entryLink = (entry: EncyclopediaEntry, className: string, content: ReactNode, iconOnly: boolean) => {
    const link = renderLink(entry, className, content)
    return iconOnly && appearance === 'quiet' ? <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger><TooltipContent side="right" sideOffset={12}>{entry.label}</TooltipContent>
    </Tooltip> : link
  }
  return <TooltipProvider delayDuration={150}><div data-encyclopedia-workspace data-collapsed={collapsed}
    className="lg:grid lg:grid-cols-[var(--arkive-encyclopedia-rail-size)_minmax(0,1fr)] lg:items-start lg:gap-[var(--arkive-encyclopedia-desktop-gutter)]"
    style={{ '--arkive-encyclopedia-rail-size': collapsed ? 'var(--arkive-encyclopedia-rail-collapsed)' : 'var(--arkive-encyclopedia-rail-expanded)' } as CSSProperties}>
    <aside className={cn('arkive-page-rail hidden flex-col [scrollbar-width:none] lg:flex', stableRows && 'overflow-x-hidden', railClassName)} data-testid="encyclopedia-rail">
      <div className={cn('flex gap-2', appearance === 'quiet' ? 'mb-4 items-start' : 'mb-3 min-h-10 items-center', collapsed ? 'justify-center' : 'justify-between px-2')}>
        {!collapsed && <h2 className="flex items-center gap-2 text-2xl font-extrabold leading-tight">
          <span aria-hidden className="h-[1.15em] w-1.5 shrink-0 rounded-full bg-[image:var(--arkive-warm-search)]" />{label}</h2>}
        <button type="button" onClick={() => onCollapsedChange(!collapsed)} aria-expanded={!collapsed} aria-controls={navId}
          aria-label={collapsed ? expandLabel : collapseLabel} title={collapsed ? expandLabel : collapseLabel}
          className={cn('grid shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring',
            appearance === 'quiet' ? 'size-8 rounded-full' : 'size-8')}>
          {appearance === 'quiet' ? (collapsed
            ? <ChevronRight data-slot="encyclopedia-collapse-icon" className="size-5" strokeWidth={1.8} aria-hidden />
            : <ChevronLeft data-slot="encyclopedia-collapse-icon" className="size-5" strokeWidth={1.8} aria-hidden />)
            : (<svg data-slot="encyclopedia-collapse-icon" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="3" y="4" width="18" height="16" rx="3" />
            <path d={collapsed ? 'M9 4v16m4-11 3 3-3 3' : 'M9 4v16m7-11-3 3 3 3'} />
          </svg>) }
        </button>
      </div>
      <nav id={navId} aria-label={label}>
        {groups.map(group => <DirectoryGroup key={group.key} group={{ ...group, label: group.label === label && !group.collapsible ? '' : group.label }} collapsed={collapsed} active={active} compactGroups={appearance === 'quiet'}>
          {group.entries.map(entry => {
            const iconOnly = collapsed
            return <div key={entry.key}>
            {entryLink(entry, cn('group flex items-center text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring',
              appearance === 'quiet' ? cn('min-h-10 rounded-lg px-2 font-medium', stableRows && 'min-h-11') : 'min-h-12 rounded-xl px-1 font-semibold',
              iconOnly ? appearance === 'quiet' ? 'size-11' : 'w-full justify-center' : 'gap-3',
              currentEntry(entry, active) ? appearance === 'quiet' ? 'bg-[color:var(--arkive-filter-active)] font-semibold text-[color:var(--arkive-nav-active)]' : 'bg-card text-[color:var(--arkive-nav-active)] shadow-sm ring-1 ring-inset ring-border' : 'text-muted-foreground hover:bg-muted hover:text-foreground'),
              <><span className={cn('grid shrink-0 place-items-center', appearance === 'quiet' ? 'size-7' : 'size-9 rounded-lg', appearance === 'framed' && (currentEntry(entry, active) ? 'bg-[color:var(--arkive-filter-active)]' : 'bg-muted group-hover:bg-card'))}>{entry.icon}</span>
                <span className={iconOnly ? 'sr-only' : 'min-w-0 break-words'}>{entry.label}</span></>, iconOnly)}
            {!iconOnly && currentEntry(entry, active) && entry.children && <div className="my-1 ml-6 space-y-1 border-l-2 border-border pl-2">
              {entry.children.map(child => <div key={child.key}>{renderLink(child,
                cn('flex min-h-9 items-center gap-2 rounded-lg px-2 text-sm', child.key === active ? 'bg-[color:var(--arkive-filter-active)] font-semibold text-[color:var(--arkive-nav-active)]' : 'text-muted-foreground hover:bg-muted'),
                <><span className="grid size-5 shrink-0 place-items-center">{child.icon}</span><span className="min-w-0 break-words">{child.label}</span></>)}</div>)}
            </div>}
            {currentEntry(entry, active) && renderSubnavigation && <div hidden={iconOnly && !stableRows} className={cn(iconOnly && stableRows && 'invisible w-[var(--arkive-encyclopedia-rail-expanded)]')}>{renderSubnavigation(entry)}</div>}
          </div>})}
        </DirectoryGroup>)}
      </nav>
      {!collapsed && railFooter}
    </aside>
    <div className="min-w-0" data-encyclopedia-content>{children}</div>
  </div></TooltipProvider>
}
