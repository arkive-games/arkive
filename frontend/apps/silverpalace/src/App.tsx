import { useEffect, useMemo, useRef, useState } from 'react'
import { ArkiveAccountControl } from '@gamemap/auth'
import { GameMapView, type EngineMarker, type GlMapRef } from '@gamemap/map-engine-gl'
import {
  ArkiveMobileMapControls, FilterPanel, MarkerDetailDrawer, SearchPanel,
  ShellLayout, ShellMapSelect, ShellSidebar, markerDetailLabelsFor, useMapViewMemory,
} from '@gamemap/map-shell'
import {
  createMapSessionRecords, createMapViewStore, defineMemoryRecord, isStringArray, memoryPolicy, useMapSession, useMemoryState,
} from '@gamemap/state-memory'
import { Button, useIsMobile } from '@gamemap/ui'
import { homeUrl, locale, settings, SiteInfoDialog, text, TopBar } from './SiteChrome'
import { assets, groups, iconFor, kinds, makeMarkers, type City } from './map'

const sessionRecords = createMapSessionRecords('silverpalace')
const views = createMapViewStore('silverpalace')
const progress = defineMemoryRecord({
  id: 'completed-markers', namespace: 'silverpalace', surface: 'map',
  ...memoryPolicy.durableProgress('clear-map-progress'),
  schemaVersion: '1.0.0', defaultValue: () => [] as string[], validate: isStringArray,
})
const labels = markerDetailLabelsFor(locale)
const defaults = ['small', 'medium', 'large', 'sky', 'landmark', 'warp']
const groupIds = Object.keys(groups) as (keyof typeof groups)[]

export function App() {
  const [city, setCity] = useState<City>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch(`${import.meta.env.VITE_DATA_BASE_URL ?? '/data'}/city.json?v=3`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error(response.statusText)
        const data: City = await response.json()
        if (!data.map?.id || !data.points?.length) throw new Error('Invalid city data')
        if (!controller.signal.aborted) setCity(data)
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [])
  if (city) return <CityMap city={city} />
  return <><TopBar active="/" /><main role="status" className="grid min-h-[70dvh] place-content-center gap-3">
    {failed ? <>{text.failure}<Button onClick={() => location.reload()}>{text.retry}</Button></> : text.loading}
  </main></>
}

function CityMap({ city }: { city: City }) {
  const mobile = useIsMobile()
  const mapRef = useRef<GlMapRef | null>(null)
  const session = useMapSession(sessionRecords, city.map.id)
  const { initialView, initialMarkerId, saveView, saveMarker } = useMapViewMemory(views, city.map.id)
  const resolveId = useMemo(() => (id: string) => city.aliases?.[id] ?? id, [city])
  const [selection, setSelection] = useState(initialMarkerId ? resolveId(initialMarkerId) : null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const [results, setResults] = useState<string[]>([])
  const [showLabels, setShowLabels] = useState(false)
  const scope = { partition: city.map.id }
  const [filters, setFilters] = useMemoryState(sessionRecords.visibility, scope)
  const [completed, setCompleted] = useMemoryState(progress, scope)
  const visible = useMemo(() => new Set((filters ?? defaults).flatMap(kind =>
    kind === 'quest' || kind === 'flag' ? groups.events.filter(id => id !== 'story') : [kind])), [filters])
  const forced = useMemo(() => new Set(mobile && !searchOpen ? [] : results), [mobile, searchOpen, results])
  const points = useMemo(() => makeMarkers(city, showLabels), [city, showLabels])
  const markers = useMemo(() => {
    const checked = new Set(completed.map(resolveId))
    // The overlay caps labels in marker order. Reserve the first slots for landmarks.
    return points.map(point => ({ ...point, completed: checked.has(point.id) }))
      .sort((a, b) => Number(b.subtype === 'landmark') - Number(a.subtype === 'landmark'))
  }, [completed, points, resolveId])
  const selected = markers.find(m => m.id === selection)
  const items = useMemo(() => points.map(m => ({
    id: m.id, name: m.localizedName, description: m.localizedDescription,
    subtypeLabel: m.subtypeLabel === m.localizedName ? undefined : m.subtypeLabel,
    idLabel: m.subtypeLabel, iconUrl: m.icon, x: m.x, y: m.y, z: m.z || undefined,
  })), [points])

  function select(id: string | null) {
    setSelection(id)
    saveMarker(id)
  }
  function updateFilters(ids: string[], show: boolean) {
    const next = new Set(visible)
    for (const id of ids) {
      if (show) next.add(id)
      else next.delete(id)
    }
    if (selected && !next.has(selected.subtype)) select(null)
    setFilters([...next])
  }

  const categories = useMemo(() => {
    const counts = new Map<string, { total: number; done: number }>()
    for (const marker of markers) {
      const count = counts.get(marker.subtype) ?? { total: 0, done: 0 }
      count.total++
      if (marker.completed) count.done++
      counts.set(marker.subtype, count)
    }
    return groupIds.map(id => ({
      id, label: text[id],
      subtypes: groups[id].map(kind => {
        const count = counts.get(kind)
        return {
          id: kind, label: text.types[kind], active: visible.has(kind),
          icon: <img src={iconFor(kind)} alt="" className="size-5" />,
          badge: `${count?.done ?? 0}/${count?.total ?? 0}`,
        }
      }),
    }))
  }, [markers, visible])

  const picker = <div className="p-3"><ShellMapSelect activeMapId={city.map.id}
    maps={[{ id: city.map.id, label: text.city }]} onSelectMap={() => {}} /></div>
  const filtersPanel = <FilterPanel categories={categories}
    expandedCategoryIds={groupIds.filter(id => !session.categories.includes(id))}
    onExpandedCategoryIdsChange={ids => session.setCategories(groupIds.filter(id => !ids.includes(id)))}
    onToggleSubtype={id => updateFilters([id], !visible.has(id))}
    onSetCategory={(id, show) => updateFilters(groups[id as keyof typeof groups], show)}
    categoryToggleLabels={{ show: text.show, hide: text.hide }}
    controls={[
      { id: 'show-all', label: text.show, onClick: () => updateFilters(kinds, true) },
      { id: 'hide-all', label: text.hide, onClick: () => updateFilters(kinds, false) },
      { id: 'show-tooltip', label: text.labels, active: showLabels, onClick: () => setShowLabels(!showLabels) },
      { id: 'clear-completed', label: text.clear, onClick: () => { if (confirm(text.confirm)) setCompleted([]) } },
    ]}
    classNames={{
      root: 'px-3 pb-4',
      controls: 'grid-cols-2 gap-2 mb-2',
      controlButton: 'justify-center rounded-lg border border-border bg-card text-xs font-semibold hover:bg-[color:var(--arkive-filter-hover)]',
      controlButtonActive: 'border-primary bg-[color:var(--arkive-filter-active)]',
      category: 'border-b border-border py-1.5 last:border-0',
      categoryHeader: 'min-h-10 py-0',
      subtypeGrid: 'gap-1 pb-2',
      subtypeButton: 'text-xs h-auto rounded-md border border-transparent bg-transparent text-muted-foreground hover:bg-card hover:border-border',
      subtypeButtonActive: 'bg-[color:var(--arkive-filter-active)] text-foreground font-semibold border-primary/20 shadow-[inset_0.18rem_0_0_var(--arkive-orange)]',
    }}
  />
  const search = <SearchPanel items={items} searchFields={['name', 'description', 'idLabel']} queryMemory={session.searchMemory}
    variant={mobile ? 'inline' : 'floating'} floatingPlacement="center"
    onResultsChange={setResults}
    onSelect={id => { select(id); setSearchOpen(false); setResults([]) }}
    onFlyTo={pos => mapRef.current?.flyTo(pos.x, pos.y)}
    labels={{ search: text.search, placeholder: text.placeholder, resultsCount: n => `${n} ${text.results}`,
      unnamed: text.map, noDescription: text.city }} />

  function detail(m: EngineMarker) {
    const position = `(${[m.x, m.y, ...(m.z ? [m.z] : [])].map(Math.round).join(', ')})`
    const peers = markers.filter(other => other.id !== m.id && other.x === m.x && other.y === m.y)
    return <MarkerDetailDrawer key={m.id} compact anchored={!mobile} className="[&_section]:bg-transparent"
      icon={<img src={m.icon} alt="" className="size-7" />} name={m.localizedName}
      positionValue={position} positionCopyValue={position} description={m.localizedDescription}
      completeAction={{ completed: !!m.completed, label: text.complete, completedLabel: text.done,
        onToggle: () => setCompleted(prev => m.completed ? prev.filter(id => resolveId(id) !== m.id) : [...prev, m.id]) }}
      labels={labels} onClose={() => select(null)}>
      {peers.length > 0 && <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
        {text.alsoHere}
        {peers.map(peer => <button type="button" key={peer.id} className="text-primary underline"
          onClick={() => select(peer.id)}>{peer.localizedName}</button>)}
      </div>}
    </MarkerDetailDrawer>
  }

  const canvas = <main className="relative flex min-w-0 flex-1 overflow-hidden">
    <h1 className="sr-only">{text.game} {text.map}</h1>
    <GameMapView map={city.map} markers={markers} regions={[]} mapRef={mapRef}
      visibleSubtypes={visible} forceShowIds={forced}
      showLabels showBorders={false} lodEnabled={false}
      selectedMarkerId={selected?.id ?? null} selectedPosition={null}
      initialView={initialView ?? { x: 110000, y: 70000, zoom: -0.65 }}
      onViewChange={saveView} suppressInitialFlyForId={initialMarkerId}
      onToggleMarker={id => select(selection === id ? null : id)}
      assets={assets} subzoneAt={() => ''} flyToDuration={0.4}
      labels={{ ...text, noMapSelected: text.failure }}
      renderPopupContent={marker => mobile || results.length > 0 ? null : detail(marker)}
    />
    {!mobile && search}
    {mobile && selected && detail(selected)}
  </main>

  if (mobile) return <div className="arkive-mobile-map relative flex h-dvh w-screen flex-col overflow-hidden bg-background text-foreground">
    {canvas}
    <ArkiveMobileMapControls
      account={<ArkiveAccountControl language={locale} variant="mobileHeader" homeUrl={homeUrl} settings={settings} />}
      search={{ label: text.search, open: searchOpen, onOpenChange: open => {
        setSearchOpen(open)
        if (!open) setResults([])
      }, content: search }}
      filter={{ label: text.filters, open: filterOpen, onOpenChange: setFilterOpen,
        active: visible.size !== kinds.length, header: picker, content: filtersPanel }}
    />
  </div>

  return <ShellLayout className="arkive-map-page bg-background text-foreground"
    topBar={<TopBar active="/" />}
    sidebar={<ShellSidebar width="20rem" collapsed={session.collapsed} onCollapsedChange={session.setCollapsed}
      scrollMemory={session.scrollMemory} mapSelectorSlot={picker}
      label={text.filters} collapseLabel={text.collapse} expandLabel={text.expand}
      classNames={{ root: 'border-r border-border bg-[color:var(--arkive-sidebar)]',
        collapseButton: 'top-4 border border-l-0 border-border bg-card text-foreground shadow-sm' }}>
      {filtersPanel}
      <div className="px-3 pb-4"><SiteInfoDialog /></div>
    </ShellSidebar>}>
    {canvas}
  </ShellLayout>
}
