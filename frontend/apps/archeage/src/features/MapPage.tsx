import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ArkiveAccountControl } from '@gamemap/auth'
import { GameMapView, type EngineMarker, type GlMapRef } from '@gamemap/map-engine-gl'
import { ArkiveMobileMapControls, FilterPanel, SearchPanel, ShellGameHeader, ShellLayout, ShellSidebar, type FilterCategory } from '@gamemap/map-shell'
import { useIsMobile } from '@gamemap/ui'
import { TopNav, Status } from '../components/Shell'
import { MarkerDetail } from './MarkerDetail'
import { ARKIVE_HOME_URL } from '../lib/brand'
import { useSettingsConfig } from '../lib/settings'
import { enumLabel, fetchData, iconUrl, plain, resourceUrl, useData, type Entry, type Manifest, type Text, type WorldPoint } from '../lib/data'
import { readCompleted, readFilters, readView, writeCompleted, writeFilters, writeView } from '../lib/storage'
import { archeageMapAssets } from '../lib/mapAssets'
const BASE_GROUPS = ['AdventureObject', 'Doodad', 'Npc', 'TradingPost']
const DEFAULT = ['AdventureObject:TearsOfNui', 'AdventureObject:NuiIdol', 'AdventureObject:MessagePage', 'AdventureObject:RecordStone', 'TradingPost:TradingPost']
const SEARCH_FIELDS = ['name', 'idLabel'] as ('name' | 'idLabel')[]
const assets = archeageMapAssets
interface NamedPoint extends WorldPoint { localizedName: string; localizedDescription?: string }
function usePosition(x: number | undefined, y: number | undefined) {
 return useMemo(() => x === undefined || y === undefined ? null : { x, y }, [x, y])
}
function useWorld(language: string, gathering: boolean) {
 const [state, setState] = useState<{ key: string; points?: NamedPoint[]; error?: boolean }>({ key: '' })
 const [attempt, setAttempt] = useState(0)
 const key = language + gathering
 useEffect(() => {
  let active = true
  const groups = gathering ? [...BASE_GROUPS, 'Gathering'] : BASE_GROUPS
  void Promise.all(groups.map(async table => {
   const [points, texts, rows] = await Promise.all([fetchData<WorldPoint[]>('map/' + table + '.json'), fetchData<Record<string, Text>>('locales/' + language + '/' + table + '.json'), fetchData<Entry[]>('wiki/' + table + '.json')])
   const index = new Map(rows.map(row => [row.id, row]))
   return points.filter(p => table !== 'Npc' || index.get(p.recordId)?.public).map(p => ({ ...p, subtype: table + ':' + p.subtype, localizedName: plain(p.npcCandidates?.map(n => texts[n.id]?.name).filter(Boolean).join(' / ') || texts[p.recordId]?.name || ''), localizedDescription: plain(texts[p.recordId]?.desc ?? '') }))
  })).then(groups => { if (active) setState({ key, points: groups.flat() }) }, () => { if (active) setState({ key, error: true }) })
  return () => { active = false }
 }, [language, gathering, key, attempt])
 return { points: state.key === key ? state.points : undefined, error: state.key === key && state.error, retry: () => setAttempt(n => n + 1) }
}
export default function MapPage() {
 const { data, error, retry } = useData<Manifest>('manifest.json')
 return data ? <Atlas manifest={data} /> : <ShellLayout topBar={<TopNav />} sidebar={null}><Status error={error} retry={retry} /></ShellLayout>
}
function Atlas({ manifest }: { manifest: Manifest }) {
 const { t, i18n } = useTranslation()
 const language = i18n.resolvedLanguage ?? 'en-US'
 const { data: labels } = useData<Record<string, string>>('locales/' + language + '/labels.json')
 const [visible, setVisible] = useState(() => new Set(readFilters() ?? DEFAULT))
 const [completed, setCompleted] = useState(() => new Set(readCompleted()))
 const [showLabels, setShowLabels] = useState(false)
 const [mobileOpen, setMobileOpen] = useState(false)
 const [forcedIds, setForcedIds] = useState<string[]>([])
 const [searchOpen, setSearchOpen] = useState(false)
 const isMobile = useIsMobile()
 const settings = useSettingsConfig()
 const [initialView] = useState(() => readView() ?? { x: -180000, y: 250000, zoom: -0.7 })
 const mapRef = useRef<GlMapRef | null>(null)
 const search = useSearch({ strict: false })
 const navigate = useNavigate()
 const gathering = [...visible].some(s => s.startsWith('Gathering:')) || search.group === 'Gathering'
 const { points, error, retry } = useWorld(language, gathering)
 const coordinate = useMemo<NamedPoint | null>(() => {
  if (typeof search.x !== 'number' || typeof search.y !== 'number') return null
  return { id: `coordinate-${search.x}-${search.y}`, x: search.x, y: search.y, z: search.z ?? 0, table: 'Coordinate', recordId: '', subtype: 'Coordinate', layer: 'wiki', localizedName: search.label || t('coordinates'), localizedDescription: '' }
 }, [search.x, search.y, search.z, search.label, t])
 const subtypeLabel = (type: string, table: string) => type === 'None' || type === table ? t('tables.' + table, { defaultValue: table }) : enumLabel(labels, type, table === 'AdventureObject' ? 'EX5AdventureObjectType' : 'EX5MapMarkerType')
 const markers = useMemo<(EngineMarker & NamedPoint)[]>(() => {
  const mapped = (points ?? []).map((point, index) => ({ ...point, tier: point.table === 'TradingPost' ? 1 : point.table === 'Gathering' || point.table === 'Npc' ? 3 : 2, images: [], contributors: [], indexInSubtype: index, subtypeLabel: point.subtype.split(':')[1], completed: completed.has(point.id), subtypeMeta: { id: point.subtype, name: point.subtype, icon: point.icon, color: point.table === 'Gathering' ? '#438b62' : point.table === 'Npc' ? '#b35d5d' : '#5087a0', pinVariant: point.icon ? ('image' as const) : ('pin' as const), iconScale: 0.85, canComplete: true } }))
  if (!coordinate) return mapped
  return [...mapped, { ...coordinate, tier: 0, images: [], contributors: [], indexInSubtype: 0, subtypeLabel: t('coordinates'), subtypeMeta: { id: 'Coordinate:Coordinate', name: 'Coordinate', color: '#d97706', pinVariant: 'pin' as const, iconScale: 1, canComplete: false } }]
 }, [points, completed, coordinate, t])
 const selected = markers.find(m => m.id === search.marker || (coordinate && m.id === coordinate.id))
 const selectedPosition = usePosition(selected?.x, selected?.y)
 const selectedPoint = selected?.table === 'Coordinate' ? coordinate ?? undefined : points?.find(p => p.id === selected?.id)
 const forceShow = useMemo(() => new Set([...forcedIds, ...(coordinate ? [coordinate.id] : [])]), [forcedIds, coordinate])
 const select = (id: string | null) => {
  const point = points?.find(p => p.id === id)
  void navigate({ to: '/', search: id ? { marker: id, group: point?.table ?? search.group } : {}, replace: true })
  setMobileOpen(false)
  setSearchOpen(false)
 }
 const setFilters = (next: Set<string>) => { setVisible(next); writeFilters([...next]) }
 const toggle = (id: string) => { const next = new Set(visible); if (next.has(id)) next.delete(id); else next.add(id); setFilters(next) }
 const categories: FilterCategory[] = manifest.markerGroups.map(group => ({ id: group.table, label: t('tables.' + group.table, { defaultValue: group.table }), subtypes: Object.entries(group.subtypes).map(([type, count]) => ({ id: group.table + ':' + type, label: subtypeLabel(type, group.table), count, active: visible.has(group.table + ':' + type) })) }))
 const toggleCompleted = (id: string) => { const next = new Set(completed); if (next.has(id)) next.delete(id); else next.add(id); setCompleted(next); writeCompleted([...next]) }
 const markerDetailFor = (marker: EngineMarker, anchored: boolean) => <MarkerDetail key={marker.id} marker={marker} point={marker.id === selected?.id ? selectedPoint : points?.find(p => p.id === marker.id)} anchored={anchored} onClose={() => select(null)} onComplete={() => toggleCompleted(marker.id)} />
 const searchItems = useMemo(() => markers.map(m => ({ id: m.id, name: m.localizedName || m.subtypeLabel, idLabel: m.recordId, x: m.x, y: m.y, z: m.z, iconUrl: m.icon ? iconUrl(m.icon) : undefined })), [markers])
 const filters = <div className="space-y-4 p-4"><FilterPanel categories={categories} onToggleSubtype={toggle} onSetCategory={(id, enabled) => { const next = new Set(visible); categories.find(c => c.id === id)?.subtypes.forEach(s => { if (enabled) next.add(s.id); else next.delete(s.id) }); setFilters(next) }} categoryToggleLabels={{ show: t('showAll'), hide: t('hideAll') }} controls={[{ id: 'all', label: t('showAll'), onClick: () => setFilters(new Set(categories.flatMap(c => c.subtypes.map(s => s.id)))) }, { id: 'none', label: t('hideAll'), onClick: () => setFilters(new Set()) }]} /><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showLabels} onChange={e => setShowLabels(e.target.checked)} />{t('labels')}</label><p className="text-xs text-muted-foreground">{t('completed')}: {completed.size.toLocaleString()}</p>{completed.size > 0 && <button className="aa-button" onClick={() => { setCompleted(new Set()); writeCompleted([]) }}>{t('reset')}</button>}<p className="text-xs leading-relaxed text-muted-foreground">{t('mapNote')}</p><Link className="aa-link text-sm" to="/about">{t('about')}</Link></div>
 const header = <ShellGameHeader backgroundUrl={resourceUrl('world.webp')} logo={<img src={resourceUrl('UI/Graphic/Texture/Common/Server/UI_BG_TitleLogo.webp')} alt="ArcheAge Chronicles" className="max-h-12 max-w-full object-contain" />} gameName="ArcheAge Chronicles" subtitle={t('map')} />
 const searchPanel = (inline = false) => <SearchPanel items={searchItems} onSelect={select} onFlyTo={p => mapRef.current?.flyTo(p.x, p.y)} searchFields={SEARCH_FIELDS} onResultsChange={setForcedIds} initialQuery={search.q} variant={inline ? 'inline' : 'floating'} labels={{ search: t('searchAction'), placeholder: t('search'), resultsCount: n => t('count', { count: n }), unnamed: t('notFound'), noDescription: '' }} />
 return <ShellLayout className="aa-map-shell arkive-mobile-map" topBar={<TopNav />} sidebar={<ShellSidebar width="20rem" classNames={{ root: 'hidden border-r border-border bg-background md:flex', collapseButton: 'top-4 border border-l-0 border-border bg-card text-foreground shadow-sm [&>span]:sr-only' }} label={t('filters')} collapseLabel={t('collapse')} expandLabel={t('expand')} headerSlot={header}>{filters}</ShellSidebar>}>
 <div className="aa-map">
 <GameMapView map={manifest.map} markers={markers} regions={[]} visibleSubtypes={visible} showLabels={showLabels} showBorders={false} lodEnabled={true} selectedMarkerId={selected?.id ?? null} forceShowIds={forceShow} selectedPosition={selectedPosition} initialView={initialView} onViewChange={writeView} onToggleMarker={select} subzoneAt={() => ''} flyToDuration={0.4} mapRef={mapRef} assets={assets} exposeTestHandle={import.meta.env.DEV}
 labels={{ copyPosition: t('position'), noMapSelected: t('map'), zoomIn: t('zoomIn'), zoomOut: t('zoomOut') }}
 renderPopupContent={marker => isMobile ? null : markerDetailFor(marker, true)} />
 {isMobile && selected ? markerDetailFor(selected, false) : null}
 <div className="hidden md:block">{searchPanel()}</div>
 {!points && <div className="absolute inset-x-0 bottom-8 mx-auto w-fit rounded bg-background/95 px-4 shadow"><Status error={error} retry={retry} /></div>}
 </div>
 {isMobile && <ArkiveMobileMapControls account={<ArkiveAccountControl language={language} variant="mobileHeader" homeUrl={ARKIVE_HOME_URL} settings={settings} />} search={{ label: t('searchAction'), open: searchOpen, onOpenChange: setSearchOpen, content: searchPanel(true) }} filter={{ label: t('filters'), open: mobileOpen, onOpenChange: setMobileOpen, header, content: filters }} />}
 </ShellLayout>
}
