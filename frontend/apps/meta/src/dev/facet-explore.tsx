import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CatalogFacetMenu, CatalogFacetTrack, CatalogSelectedFilters } from '@gamemap/ui'
import {
  IconAdjustmentsHorizontal,
  IconArrowUpRight,
  IconCheck,
  IconMoon,
  IconRotateClockwise,
  IconSearch,
  IconSun,
  IconX,
} from '@tabler/icons-react'
import { FEATURES, featureHref, localize, type FeatureKind } from '../featureCatalog'
import { GAME_LOGOS, VISIBLE_SITES } from '../sites'
import i18n from '../i18n'
import strings from './locales/facet-explore.json'
import '../index.css'
import './facet-explore.css'

const PROPOSALS = ['flow', 'ledger', 'deck'] as const
type Proposal = (typeof PROPOSALS)[number]
// Middle slot holds the long list so all three anchors (trigger-start, track-flush,
// trigger-centered) stay visually unmistakable in side-by-side comparison.
const FIELDS = ['kinds', 'sections', 'games'] as const
type Field = (typeof FIELDS)[number]
const KIND_ORDER: readonly FeatureKind[] = ['tool', 'wiki', 'map']

const params = new URLSearchParams(location.search)
const lang = params.get('lng') === 'en-US' ? 'en-US' : 'zh-CN'
const dark = params.get('theme') === 'dark'
const initialPreset: Field = FIELDS.includes(params.get('open') as Field)
  ? (params.get('open') as Field)
  : 'sections'

const copy = strings[lang]
const siteName = i18n.getFixedT(lang)

// Build real Arkive-wide catalog records, strictly excluding petit-planet.
const records = FEATURES.flatMap((feature) => {
  if (feature.gameId === 'petit-planet') return []
  const site = VISIBLE_SITES.find((item) => item.id === feature.gameId)
  const href = featureHref(feature, site)
  if (!site || !href) return []
  return [
    {
      id: feature.id,
      kind: feature.kind,
      gameId: site.id,
      gameLabel: siteName(site.nameKey),
      gameIcon: site.icon ?? GAME_LOGOS[site.id],
      label: localize(feature.name, lang),
      canonicalSection: localize(feature.name, 'en-US'),
      href,
    },
  ]
})

type CatalogRecord = (typeof records)[number]
type Selection = Record<Field, string[]>

interface FacetOption {
  key: string
  label: string
  count: number
  kind?: FeatureKind
  context?: string
}

const EMPTY_SELECTION: Selection = { kinds: [], games: [], sections: [] }

function initialSelectionFor(preset: Field): Selection {
  if (preset === 'sections') {
    return { kinds: [], games: [], sections: ['Breeding Calculator', 'Paldeck'] }
  }
  if (preset === 'games') return { kinds: [], games: ['palworld'], sections: [] }
  return { kinds: ['tool'], games: [], sections: [] }
}

function keyOf(record: CatalogRecord, field: Field): string {
  if (field === 'kinds') return record.kind
  if (field === 'games') return record.gameId
  return record.canonicalSection
}

function labelOf(record: CatalogRecord, field: Field): string {
  if (field === 'kinds') return copy.kinds[record.kind]
  if (field === 'games') return record.gameLabel
  return record.label
}

function matchesField(record: CatalogRecord, field: Field, selection: Selection): boolean {
  return selection[field].length === 0 || selection[field].includes(keyOf(record, field))
}

function buildUrl(changes: Record<string, string | null>): string {
  const next = new URL(location.href)
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) next.searchParams.delete(key)
    else next.searchParams.set(key, value)
  }
  return next.href
}

document.documentElement.lang = lang
document.documentElement.classList.toggle('dark', dark)
document.title = copy.title

function buildOptions(field: Field, selection: Selection): FacetOption[] {
  const otherFields = FIELDS.filter((item) => item !== field)
  const map = new Map<string, FacetOption & { games: Set<string> }>()

  for (const record of records) {
    const key = keyOf(record, field)
    const entry = map.get(key) ?? {
      key,
      label: labelOf(record, field),
      count: 0,
      kind: field === 'sections' ? record.kind : undefined,
      games: new Set<string>(),
    }
    if (otherFields.every((other) => matchesField(record, other, selection))) {
      entry.count += 1
      entry.games.add(record.gameLabel)
    }
    map.set(key, entry)
  }

  const list: FacetOption[] = [...map.values()]
    .filter((option) => option.count > 0 || selection[field].includes(option.key))
    .map(({ games, ...option }) => ({
      ...option,
      context:
        field === 'sections'
          ? games.size === 1
            ? [...games][0]
            : games.size > 1
              ? lang === 'en-US'
                ? `${games.size} games`
                : `${games.size} 款游戏`
              : undefined
          : undefined,
    }))

  if (field === 'kinds') {
    list.sort(
      (a, b) =>
        KIND_ORDER.indexOf(a.key as FeatureKind) - KIND_ORDER.indexOf(b.key as FeatureKind),
    )
  } else if (field === 'games') {
    list.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, lang))
  } else {
    list.sort(
      (a, b) =>
        KIND_ORDER.indexOf(a.kind ?? 'wiki') - KIND_ORDER.indexOf(b.kind ?? 'wiki') ||
        b.count - a.count ||
        a.label.localeCompare(b.label, lang),
    )
  }

  return list
}

function ProposalSample({ proposal }: { proposal: Proposal }) {
  const [opened, setOpened] = useState<Field | null>(initialPreset)
  const [selection, setSelection] = useState<Selection>(() => initialSelectionFor(initialPreset))
  const [bucket, setBucket] = useState<'all' | FeatureKind>('all')
  const [query, setQuery] = useState('')
  const [trackOffset, setTrackOffset] = useState(0)
  const trackWrapRef = useRef<HTMLDivElement>(null)
  const allowAutoFocusRef = useRef(false)

  const results = useMemo(
    () => records.filter((record) => FIELDS.every((field) => matchesField(record, field, selection))),
    [selection],
  )

  // Compute real anchor geometry for Track-Flush (ledger) and Dynamic Caret (deck).
  useLayoutEffect(() => {
    if (!opened) return
    const syncAnchors = () => {
      const trigger = document.querySelector<HTMLElement>(
        `button[data-testid="explore-${proposal}-${opened}"]`,
      )
      const track = trackWrapRef.current?.firstElementChild as HTMLElement | null
      if (proposal === 'ledger' && trigger && track) {
        const delta = Math.round(
          track.getBoundingClientRect().left - trigger.getBoundingClientRect().left,
        )
        setTrackOffset(delta)
      }
      if (proposal === 'deck' && trigger) {
        const panel = document.querySelector<HTMLElement>('.fe-menu-deck')
        if (panel) {
          const triggerRect = trigger.getBoundingClientRect()
          const panelRect = panel.getBoundingClientRect()
          const center = triggerRect.left + triggerRect.width / 2 - panelRect.left
          const clamped = Math.max(18, Math.min(panelRect.width - 18, center))
          panel.style.setProperty('--fe-caret-x', `${Math.round(clamped)}px`)
        }
      }
    }

    const frame = requestAnimationFrame(syncAnchors)
    const timer = setTimeout(syncAnchors, 45)
    window.addEventListener('resize', syncAnchors)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      window.removeEventListener('resize', syncAnchors)
    }
  }, [opened, proposal, bucket, query, selection])

  function toggle(field: Field, key: string) {
    setSelection((current) => ({
      ...current,
      [field]: current[field].includes(key)
        ? current[field].filter((item) => item !== key)
        : [...current[field], key],
    }))
  }

  function clearField(field: Field) {
    setSelection((current) => ({ ...current, [field]: [] }))
  }

  const activeChoices = useMemo(() => {
    const items: { key: string; label: string; onRemove: () => void }[] = []
    for (const field of FIELDS) {
      const options = buildOptions(field, EMPTY_SELECTION)
      for (const selectedKey of selection[field]) {
        const found = options.find((opt) => opt.key === selectedKey)
        if (!found) continue
        items.push({
          key: `${field}:${selectedKey}`,
          label: found.label,
          onRemove: () => toggle(field, selectedKey),
        })
      }
    }
    return items
  }, [selection])

  return (
    <main className="fe-sample" data-proposal={proposal}>
      <div className="fe-stage">
        <div className="fe-track-wrap" ref={trackWrapRef}>
          <CatalogFacetTrack className="fe-track">
            {FIELDS.map((field) => {
              const allOptions = buildOptions(field, selection)
              const selectedKeys = selection[field]
              const isLong = allOptions.length > 12
              const showSearch = proposal === 'deck' && allOptions.length > 8
              const showPinned = proposal === 'deck' && isLong && selectedKeys.length > 0
              const showCounts = field !== 'sections'
              const needle = query.trim().toLocaleLowerCase()

              const filteredOptions = allOptions.filter((option) => {
                if (proposal === 'ledger' && isLong && bucket !== 'all' && option.kind !== bucket) {
                  return false
                }
                if (showSearch && needle) {
                  const hay = `${option.label} ${option.context ?? ''}`.toLocaleLowerCase()
                  return hay.includes(needle)
                }
                return true
              })

              const preventInitialFocus = (event: Event) => {
                if (!allowAutoFocusRef.current) event.preventDefault()
              }

              const popoverProps =
                proposal === 'flow'
                  ? {
                      side: 'bottom' as const,
                      align: 'start' as const,
                      sideOffset: 6,
                      collisionPadding: 12,
                      onOpenAutoFocus: preventInitialFocus,
                    }
                  : proposal === 'ledger'
                    ? {
                        side: 'bottom' as const,
                        align: 'start' as const,
                        alignOffset: opened === field ? trackOffset : 0,
                        sideOffset: 6,
                        collisionPadding: 12,
                        onOpenAutoFocus: preventInitialFocus,
                      }
                    : {
                        side: 'bottom' as const,
                        align: 'center' as const,
                        sideOffset: 10,
                        collisionPadding: 12,
                        onOpenAutoFocus: preventInitialFocus,
                      }

              const groupedFlow =
                proposal === 'flow' && isLong
                  ? KIND_ORDER.map((kind) => ({
                      kind,
                      label: copy.kinds[kind],
                      items: filteredOptions.filter((opt) => opt.kind === kind),
                    })).filter((group) => group.items.length > 0)
                  : null

              const ledgerColumns = filteredOptions.length <= 5 ? 'single' : 'double'
              const deckColumns = !isLong && filteredOptions.length >= 6 ? 'double' : 'single'

              return (
                <CatalogFacetMenu
                  key={field}
                  testId={`explore-${proposal}-${field}`}
                  label={copy.facets[field]}
                  count={selectedKeys.length}
                  open={opened === field}
                  restoreFocus={opened === field || !opened}
                  onOpenChange={(next) => {
                    allowAutoFocusRef.current = true
                    setOpened((current) => (next ? field : current === field ? null : current))
                    if (next && opened !== field) {
                      setQuery('')
                      setBucket('all')
                    }
                  }}
                  popoverProps={popoverProps}
                  contentClassName={`fe-menu fe-menu-${proposal} ${isLong ? 'is-long' : 'is-compact'}`}
                >
                  {proposal === 'flow' && (
                    <>
                      <div className="fe-flow-body" role="group" aria-label={copy.facets[field]}>
                        {groupedFlow ? (
                          groupedFlow.map((group) => (
                            <div key={group.kind} className="fe-flow-group">
                              <div className="fe-flow-group-label">{group.label}</div>
                              <div className="fe-flow-chips">
                                {group.items.map((opt) => {
                                  const active = selectedKeys.includes(opt.key)
                                  const displayCount = showCounts || opt.count > 1
                                  return (
                                    <button
                                      key={opt.key}
                                      type="button"
                                      className="fe-flow-chip"
                                      aria-pressed={active}
                                      onClick={() => toggle(field, opt.key)}
                                    >
                                      {active && (
                                        <IconCheck className="fe-flow-check" stroke={2.4} aria-hidden="true" />
                                      )}
                                      <span className="fe-flow-label">{opt.label}</span>
                                      {displayCount && <span className="fe-flow-count">{opt.count}</span>}
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="fe-flow-chips">
                            {filteredOptions.map((opt) => {
                              const active = selectedKeys.includes(opt.key)
                              return (
                                <button
                                  key={opt.key}
                                  type="button"
                                  className="fe-flow-chip"
                                  aria-pressed={active}
                                  onClick={() => toggle(field, opt.key)}
                                >
                                  {active && (
                                    <IconCheck className="fe-flow-check" stroke={2.4} aria-hidden="true" />
                                  )}
                                  <span className="fe-flow-label">{opt.label}</span>
                                  <span className="fe-flow-count">{opt.count}</span>
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </div>
                      {selectedKeys.length > 0 && (
                        <div className="fe-flow-foot">
                          <span>{copy.selectedCount.replace('{{count}}', String(selectedKeys.length))}</span>
                          <button type="button" onClick={() => clearField(field)}>
                            {copy.clearFacet}
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  {proposal === 'ledger' && (
                    <>
                      {isLong && (
                        <div className="fe-ledger-tabs" role="group" aria-label={copy.facets.kinds}>
                          {(['all', ...KIND_ORDER] as const).map((tab) => (
                            <button
                              key={tab}
                              type="button"
                              aria-pressed={bucket === tab}
                              onClick={() => setBucket(tab)}
                            >
                              {copy.kinds[tab]}
                            </button>
                          ))}
                          {selectedKeys.length > 0 && (
                            <button
                              type="button"
                              className="fe-ledger-reset"
                              onClick={() => clearField(field)}
                            >
                              {copy.clearFacet}
                            </button>
                          )}
                        </div>
                      )}
                      <div
                        className={`fe-ledger-grid is-${ledgerColumns}`}
                        role="group"
                        aria-label={copy.facets[field]}
                      >
                        {filteredOptions.map((opt) => {
                          const active = selectedKeys.includes(opt.key)
                          const displayCount = showCounts || opt.count > 1 || active
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              className="fe-ledger-row"
                              aria-pressed={active}
                              onClick={() => toggle(field, opt.key)}
                            >
                              <span className="fe-ledger-label">{opt.label}</span>
                              {displayCount && <span className="fe-ledger-count">{opt.count}</span>}
                            </button>
                          )
                        })}
                        {!filteredOptions.length && (
                          <p className="fe-empty" role="status">
                            {copy.empty}
                          </p>
                        )}
                      </div>
                    </>
                  )}

                  {proposal === 'deck' && (
                    <>
                      <span className="fe-deck-caret" aria-hidden="true" />
                      {(showSearch || showPinned) && (
                        <div className="fe-deck-top">
                          {showSearch && (
                            <label className="fe-deck-search">
                              <IconSearch className="fe-deck-search-icon" stroke={1.8} aria-hidden="true" />
                              <input
                                type="search"
                                value={query}
                                onChange={(event) => setQuery(event.target.value)}
                                onKeyDown={(event) => {
                                  if (event.key === 'Escape' && query) {
                                    event.stopPropagation()
                                    setQuery('')
                                  }
                                }}
                                aria-label={copy.searchLabel}
                                placeholder={copy.searchPlaceholder}
                                autoComplete="off"
                              />
                              {query && (
                                <button
                                  type="button"
                                  className="fe-deck-search-clear"
                                  aria-label={copy.clearSearch}
                                  onClick={() => setQuery('')}
                                >
                                  <IconX stroke={2} aria-hidden="true" />
                                </button>
                              )}
                            </label>
                          )}
                          {showPinned && (
                            <div className="fe-deck-pinned">
                              <div className="fe-deck-pinned-list">
                                {selectedKeys.map((key) => {
                                  const opt = allOptions.find((item) => item.key === key)
                                  if (!opt) return null
                                  return (
                                    <button
                                      key={key}
                                      type="button"
                                      className="fe-deck-pin"
                                      onClick={() => toggle(field, key)}
                                      aria-label={`${copy.clearFacet}: ${opt.label}`}
                                    >
                                      <span>{opt.label}</span>
                                      <IconX stroke={2.2} aria-hidden="true" />
                                    </button>
                                  )
                                })}
                              </div>
                              <button
                                type="button"
                                className="fe-deck-clear"
                                onClick={() => clearField(field)}
                              >
                                {copy.clearFacet}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                      <div
                        className={`fe-deck-list is-${deckColumns}`}
                        role="group"
                        aria-label={copy.facets[field]}
                      >
                        {filteredOptions.map((opt) => {
                          const active = selectedKeys.includes(opt.key)
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              className="fe-deck-item"
                              aria-pressed={active}
                              onClick={() => toggle(field, opt.key)}
                            >
                              <span className="fe-deck-badge" aria-hidden="true">
                                {active && <IconCheck stroke={2.5} />}
                              </span>
                              <span className="fe-deck-text">
                                <span className="fe-deck-label">{opt.label}</span>
                                {opt.context && <span className="fe-deck-context">{opt.context}</span>}
                              </span>
                              {showCounts && <span className="fe-deck-count">{opt.count}</span>}
                            </button>
                          )
                        })}
                        {!filteredOptions.length && (
                          <p className="fe-empty" role="status">
                            {copy.empty}
                          </p>
                        )}
                      </div>
                    </>
                  )}
                </CatalogFacetMenu>
              )
            })}
          </CatalogFacetTrack>
        </div>
      </div>

      <section className="fe-results">
        <header className="fe-results-head">
          <h2>
            {copy.results}
            <output aria-live="polite">{results.length}</output>
          </h2>
          <button
            type="button"
            disabled={activeChoices.length === 0}
            onClick={() => {
              setSelection(EMPTY_SELECTION)
              setQuery('')
              setBucket('all')
            }}
          >
            <IconRotateClockwise stroke={1.8} aria-hidden="true" />
            {copy.clearAll}
          </button>
        </header>
        {activeChoices.length > 0 && (
          <div className="fe-selected-strip">
            <CatalogSelectedFilters
              label={copy.activeFilters}
              clearLabel={copy.clearAll}
              choices={activeChoices}
              onClear={() => {
                setSelection(EMPTY_SELECTION)
                setQuery('')
                setBucket('all')
              }}
            />
          </div>
        )}
        <ul className="fe-results-list">
          {results.map((record) => (
            <li key={record.id}>
              <a href={record.href} target="_blank" rel="noreferrer">
                <img src={record.gameIcon} alt="" />
                <span className="fe-results-name">{record.label}</span>
                <span className="fe-results-game">{record.gameLabel}</span>
                <IconArrowUpRight stroke={1.8} aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}

function ComparisonBoard() {
  return (
    <main className="fe-board">
      <header className="fe-board-head">
        <div className="fe-board-title">
          <IconAdjustmentsHorizontal stroke={1.8} aria-hidden="true" />
          <h1>{copy.title}</h1>
        </div>
        <div className="fe-board-controls">
          <nav className="fe-preset-nav" aria-label={copy.title}>
            {(['sections', 'games', 'kinds'] as const).map((preset) => (
              <a
                key={preset}
                href={buildUrl({ open: preset, sample: null })}
                aria-current={initialPreset === preset ? 'page' : undefined}
              >
                {copy.presets[preset]}
              </a>
            ))}
          </nav>
          <div className="fe-utility-nav">
            <a href={buildUrl({ lng: lang === 'en-US' ? 'zh-CN' : 'en-US' })}>
              {copy.language}
            </a>
            <a href={buildUrl({ theme: dark ? 'light' : 'dark' })}>
              {dark ? <IconSun stroke={1.8} aria-hidden="true" /> : <IconMoon stroke={1.8} aria-hidden="true" />}
              {dark ? copy.light : copy.dark}
            </a>
          </div>
        </div>
      </header>

      <div className="fe-columns">
        {PROPOSALS.map((proposal) => {
          const info = copy.proposals[proposal]
          return (
            <section key={proposal} className="fe-column">
              <header className="fe-column-head">
                <div className="fe-column-copy">
                  <h2>{info.name}</h2>
                  <p>{info.meta}</p>
                </div>
                <a
                  href={buildUrl({ sample: proposal })}
                  aria-label={`${copy.open}: ${info.name}`}
                  title={copy.open}
                >
                  <IconArrowUpRight stroke={1.8} aria-hidden="true" />
                </a>
              </header>
              <iframe
                src={buildUrl({ sample: proposal, open: initialPreset })}
                title={info.name}
              />
            </section>
          )
        })}
      </div>
    </main>
  )
}

const sample = PROPOSALS.find((item) => item === params.get('sample'))
createRoot(document.getElementById('root')!).render(
  sample ? <ProposalSample proposal={sample} /> : <ComparisonBoard />,
)
