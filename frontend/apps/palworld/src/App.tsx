import { CommunityMarkerDetail } from '@gamemap/map-community'
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearch } from '@tanstack/react-router'
// The map engine is code-split: three.js is ~1.5 MB that only the map route
// needs, so it must not sit in the entry chunk — the Paldeck and catalog routes
// never fetch it. Type imports erase at build time and cost nothing, but
// `worldToPixel` is a VALUE, so it comes from the three-free `/coords` subpath
// rather than the barrel (which would pull the engine in here).
import type { EngineMarker, GameMapViewProps, GlMapRef } from '@gamemap/map-engine-gl'
import { worldToPixel } from '@gamemap/map-engine-gl/coords'
const GameMapView = lazy(() => import('./features/map/GlMapView'))
import { ArkiveMobileMapControls, canUseLodTiers, FilterPanel, MarkerDetailCollapsibleSection, markerDetailLabelsFor, SearchPanel, ShellGameHeader, ShellLayout, ShellMapSelect, ShellSidebar, formatCoords, resolveRememberedMap, readMapView, useMapViewMemory, type FilterCategory, type MapViewState, type MarkerDetailLabels, type SearchItem } from '@gamemap/map-shell'
import type { MarkerTypeSubtype, RegionInstance } from '@gamemap/data-contract'
import {
  loadStatic, loadMarkers, loadRegions,
  type MapMeta, type Taxonomy, type TypesLocale, type MapsLocale, type MarkerRow, type MarkerLocale, type RegionLocale
} from './lib/data'
import { palworldAssets, workIconUrl, noteImageUrl } from './lib/assets'
import { loadPals, type PalsBundle } from './lib/pals'
import { ElementBadge } from './features/pals/components'
import { toGameCoords } from './lib/coords'
import { palworldTheme } from './theme'
import { formatPalId, palIdText } from './lib/palId'
import { MAX_BREEDING_POWER_DISTANCE } from './lib/breedingSearch'
import { TopNav } from './components/TopNav'
import { InfoSidebar } from './components/InfoSidebar'
import { PalDropBadges, RewardBadges, EffigyItemBadge } from './components/RewardBadges'
import { MarkerLootSummary } from './components/MarkerLootSummary'
import { markerLootKind } from './lib/markerLoot'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  useIsMobile,
} from '@gamemap/ui'
import {
  browserMemory,
  createMapSessionRecords,
  useMapSession,
  defineMemoryRecord,
  isBoolean,
  createMapViewStore,
  isStringArray,
  memoryPolicy,
  parseJson,
  useMemoryState,
} from '@gamemap/state-memory'
import { Eraser, Moon } from 'lucide-react'
import { useCompletedMarkers } from './lib/completedMarkers'
import { mapMarkerLodTier } from './lib/mapMarkerLod'

// Ray-casting point-in-polygon (point + ring both in map-pixel space).
function pointInPolygon(x: number, y: number, poly: number[][]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

// Explicit "No.123" queries remain exact. Bare numbers are handled separately
// as a combined exact-Paldeck and breeding-power proximity search.
const explicitPalIdLookup = (q: string) =>
  /^no\.?\s*\d+[a-z]?$/i.test(q)
    ? { fields: ['idLabel'], prefix: false, fuzzy: false }
    : undefined

// Require all space-separated query tokens (AND) while keeping the shared
// precision-first fuzzy search (pinyin, subsequence, typo tolerance) enabled.
// Explicit "No.123" queries still switch to strict exact-id lookup above.
const PAL_SEARCH_OPTIONS = { combineWith: 'AND' } as const

function MarkerDetailBridge({ marker, render }: { marker: EngineMarker; render: (marker: EngineMarker) => ReactNode }) {
  return render(marker)
}

type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number
  cancelIdleCallback?: (id: number) => void
}

/** Start non-critical encyclopedia work after the map's first frame. */
function scheduleIdle(callback: () => void, timeout = 2500): () => void {
  const idleWindow = window as IdleWindow
  if (idleWindow.requestIdleCallback) {
    const id = idleWindow.requestIdleCallback(callback, { timeout })
    return () => idleWindow.cancelIdleCallback?.(id)
  }
  const id = window.setTimeout(callback, Math.min(timeout, 1200))
  return () => window.clearTimeout(id)
}

// Categories that start collapsed in the filter sidebar (stable identity so the
// FilterPanel sync effect doesn't re-run each render).
const PAL_COLLAPSED_CATEGORIES = ['pal']

// Persist the map's visible-subtype selection across reloads. The selection is
// global (subtypes are a shared taxonomy, not reset on map switch), so a single
// key suffices.
const MAP_VISIBLE_KEY = 'palworld.map.visibleSubtypes'
const visibleSubtypesRecord = defineMemoryRecord({
  id: 'visible-subtypes',
  namespace: 'palworld',
  surface: 'map',
  ...memoryPolicy.userPreference('clear-map-filters'),
  schemaVersion: '1.0.0',
  defaultValue: () => null as string[] | null,
  validate: (value: unknown): value is string[] | null => value === null || isStringArray(value),
  legacyKeys: [MAP_VISIBLE_KEY],
  migrateLegacy: parseJson,
})

const collapsedFilterCategoriesRecord = defineMemoryRecord({
  id: 'collapsed-filter-categories',
  namespace: 'palworld',
  surface: 'map',
  ...memoryPolicy.userPreference('clear-map-filters'),
  schemaVersion: '1.0.0',
  defaultValue: () => PAL_COLLAPSED_CATEGORIES,
  validate: isStringArray,
})

/** Read the persisted set of visible subtypes; null when nothing is saved yet. */
function readStoredSubtypes(): Set<string> | null {
  const value = browserMemory.read(visibleSubtypesRecord)
  return value === null ? null : new Set(value)
}

// Per-map view + selection persistence (center, zoom, selected marker), fed
// into useMapViewMemory. The storage-free shell hook gets storage through this
// adapter, same as the theme.
const palMapSession = createMapSessionRecords('palworld', {
  categories: () => browserMemory.read(collapsedFilterCategoriesRecord),
  visibility: () => { const legacy = readStoredSubtypes(); return legacy === null ? null : [...legacy] },
})
const MAP_VIEW_KEY = 'palworld.map.view'
const mapViewStore = createMapViewStore('palworld', { legacyKeys: [MAP_VIEW_KEY] })

const showLabelsRecord = defineMemoryRecord({
  id: 'show-labels',
  namespace: 'palworld',
  surface: 'map',
  ...memoryPolicy.userPreference('reset-map-labels'),
  schemaVersion: '1.0.0',
  defaultValue: () => false,
  validate: isBoolean,
})

const showRegionsRecord = defineMemoryRecord({
  id: 'show-regions',
  namespace: 'palworld',
  surface: 'map',
  ...memoryPolicy.userPreference('reset-map-boundaries'),
  schemaVersion: '1.0.0',
  defaultValue: () => false,
  validate: isBoolean,
})

export default function App() {
  const { t, i18n } = useTranslation()
  const lng = i18n.resolvedLanguage ?? 'en-US'
  const glMapRef = useRef<GlMapRef | null>(null)
  const isMobile = useIsMobile()
  const [filterSheetOpen, setFilterSheetOpen] = useState(false)
  const [searchSheetOpen, setSearchSheetOpen] = useState(false)
  const [clearCompletedOpen, setClearCompletedOpen] = useState(false)
  // Deep-link params (?map=… & ?q=…): open a given map with the search box
  // prefilled — used by the Paldeck "view on full map" link.
  const { q: initialQuery, map: mapParam, marker: requestedMarker, x: positionX, y: positionY } = useSearch({ from: '/' })

  const [staticData, setStaticData] = useState<{
    maps: MapMeta[]; types: Taxonomy; mapsL10n: MapsLocale; typesL10n: TypesLocale
  } | null>(null)
  const [mapId, setMapId] = useState(() => mapParam ?? (browserMemory.read(palMapSession.lastMap) || 'MainWorld'))
  const mapSession = useMapSession(palMapSession, mapId)
  const [entryMapId] = useState(mapId)
  // ?map= is read once as the initial state above; a later in-app navigation
  // (e.g. picking a marker in the global search while already on the map)
  // changes only the URL, so sync it back into state here.
  useEffect(() => {
    if (mapParam && mapParam !== mapId) setMapId(mapParam)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapParam])
  // Per-map completed-marker ids (effigies/bosses), restored as durable progress.
  const { completed, toggleCompleted, clearCompleted, progressError, retryProgress } = useCompletedMarkers(mapId)
  // Per-map view (center/zoom) + selected marker, persisted across reloads.
  const { initialView, saveView, saveMarker } = useMapViewMemory(mapViewStore, mapId)

  // The view handed to the engine currently mounted. `initialView` is frozen at
  // page mount, but `onViewChange` streams the live camera into storage — so the
  // engine gets a FRESH read on a map switch, otherwise it would restore the
  // camera the page loaded with and the switch would jump. Adjusted during render
  // (React's "adjust state when a prop changes" escape hatch) because the engine
  // reads `initialView` while mounting: an effect fires one commit too late.
  const [mountView, setMountView] = useState<MapViewState | null>(initialView)
  const [mountedForMapId, setMountedForMapId] = useState(`${mapId}:${isMobile}`)
  if (mountedForMapId !== `${mapId}:${isMobile}`) {
    setMountedForMapId(`${mapId}:${isMobile}`)
    // Reads the new map's own remembered view, which is exactly what
    // `initialView` just re-read.
    setMountView(readMapView(mapViewStore, mapId).view)
  }
  // Marker id restored from storage for the current markers load — passed to
  // the engine so the restore does NOT fly (the restored center wins). Cleared
  // when a reload starts and set again by each restore, which re-arms the
  // engine's one-shot suppression (e.g. across a locale switch).
  const [restoredMarkerId, setRestoredMarkerId] = useState<string | null>(null)
  // Ids of the markers currently in the search results — forced onto the map so
  // a hit shows even when its subtype filter is off (see SearchPanel).
  const [searchResultIds, setSearchResultIds] = useState<string[]>([])
  const [palsBundle, setPalsBundle] = useState<PalsBundle | null>(null)
  const palsLoadId = useRef(0)
  // `mapId` records which map the loaded markers belong to — the selection
  // persistence below must not write while markers and mapId disagree (the
  // one-commit window right after a map switch).
  const [markerData, setMarkerData] = useState<{ mapId: string; markers: MarkerRow[]; archived?: MarkerRow[]; l10n: MarkerLocale } | null>(null)
  const [storedVisible, setStoredVisible] = useMemoryState(palMapSession.visibility, { partition: mapId })
  const defaultVisible = useMemo(() => staticData?.types.subtypes.filter(subtype => subtype.defaultActive).map(subtype => subtype.id) ?? [], [staticData])
  const visible = useMemo(() => new Set(storedVisible ?? defaultVisible), [storedVisible, defaultVisible])
  const setVisible = useCallback((action: Set<string> | ((previous: Set<string>) => Set<string>)) => setStoredVisible(previous => {
    const next = typeof action === 'function' ? action(new Set(previous ?? defaultVisible)) : action
    return [...next]
  }), [setStoredVisible, defaultVisible])
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null)
  const [selectedPosition, setSelectedPosition] = useState<{ x: number; y: number } | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  // When on, marker names show as permanent labels; when off, they appear on
  // hover (handled by the engine). Off by default to keep the map uncluttered.
  const [showLabels, setShowLabels] = useMemoryState(showLabelsRecord)
  // Named-region overlay (borders + hover highlight). Off by default.
  const [showRegions, setShowRegions] = useMemoryState(showRegionsRecord)
  const { categories: collapsedFilterCategories, setCategories: setCollapsedFilterCategories } = mapSession
  const [regionData, setRegionData] = useState<{ mapId: string; regions: RegionInstance[]; l10n: RegionLocale } | null>(null)

  const pendingPositionLink = useRef<{ mapId: string; x: number; y: number } | null>(null)
  useEffect(() => {
    pendingPositionLink.current = positionX !== undefined && positionY !== undefined
      ? { mapId: mapParam ?? entryMapId, x: positionX, y: positionY }
      : null
  }, [mapParam, entryMapId, positionX, positionY])

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    loadStatic(lng)
      .then((d) => {
        if (cancelled) return
        setStaticData(d)
      })
      .catch((err) => {
        if (cancelled) return
        console.error(err)
        setLoadError(t('loadError'))
      })
    return () => { cancelled = true }
  }, [lng, t])

  // Encyclopedia data is useful for marker enrichment, but its full bundle
  // includes multi-megabyte item and skill catalogs. Let the map and its first
  // tiles win the initial network/parse budget, then fill this in during idle
  // time. Selecting a marker below makes the same request immediately.
  const ensurePalsBundle = useCallback(() => {
    const loadId = ++palsLoadId.current
    loadPals(lng)
      .then((b) => { if (loadId === palsLoadId.current) setPalsBundle(b) })
      .catch((err) => console.error(err))
    return () => {
      if (loadId === palsLoadId.current) palsLoadId.current += 1
    }
  }, [lng])

  useEffect(() => {
    setPalsBundle(null)
    const cancelIdle = scheduleIdle(() => { void ensurePalsBundle() })
    return () => {
      cancelIdle()
      palsLoadId.current += 1
    }
  }, [ensurePalsBundle])

  useEffect(() => {
    if (!selectedMarkerId || palsBundle) return
    return ensurePalsBundle()
  }, [ensurePalsBundle, palsBundle, selectedMarkerId])

  // A marker to select once the NEXT map's markers finish loading — set when
  // following a cross-map warp-altar link (the map switch below clears the
  // current selection first).
  const pendingSelectRef = useRef<string | null>(null)

  // Clear selection on map switch (and on locale reload — the popup teardown
  // fires a deselect anyway), then restore once the markers arrive: a pending
  // cross-map warp-link target wins; otherwise the stored selection reopens,
  // with the fly suppressed so the restored center stays put. Storage is
  // re-read here (not the mount snapshot) so a deselect saved since then isn't
  // resurrected by a locale switch.
  useEffect(() => {
    setMarkerData(null)
    setSelectedMarkerId(null)
    setSelectedPosition(null)
    setRestoredMarkerId(null)
    let cancelled = false
    loadMarkers(mapId, lng)
      .then((d) => {
        if (cancelled) return
        setMarkerData({ mapId, ...d })
        const positionLink = pendingPositionLink.current
        const pending = pendingSelectRef.current
        const explicit = requestedMarker && [...d.markers, ...(d.archived ?? [])].find(row => row.id === requestedMarker)
        if (explicit) {
          setSelectedMarkerId(explicit.id)
          setSelectedPosition({ x: explicit.x, y: explicit.y })
        } else if (positionLink?.mapId === mapId) {
          pendingPositionLink.current = null
          setSelectedPosition({ x: positionLink.x, y: positionLink.y })
        } else if (pending) {
          pendingSelectRef.current = null
          const target = d.markers.find((m) => m.id === pending)
          if (target) {
            setSelectedMarkerId(target.id)
            setSelectedPosition({ x: target.x, y: target.y })
          }
        } else {
          const stored = readMapView(mapViewStore, mapId).marker
          if (stored && [...d.markers, ...(d.archived ?? [])].some((m) => m.id === stored)) {
            setRestoredMarkerId(stored)
            setSelectedMarkerId(stored)
          }
        }
      })
      .catch((err) => {
        if (cancelled) return
        console.error(err)
        setLoadError(t('loadError'))
      })
    return () => { cancelled = true }
  }, [mapId, lng, t, mapParam, requestedMarker, positionX, positionY])

  // Named regions for the current map (best-effort — the map renders without
  // them). Feeds the region overlay, the marker-popup region line, and the
  // cursor status bar's subzone lookup.
  useEffect(() => {
    let cancelled = false
    setRegionData(null)
    loadRegions(mapId, lng)
      .then((d) => { if (!cancelled) setRegionData({ mapId, ...d }) })
      .catch((err) => console.error(err))
    return () => { cancelled = true }
  }, [mapId, lng])

  // Persist the selection per map. Guarded on the loaded markers belonging to
  // the CURRENT map: right after a map switch the old selection coexists with
  // the new mapId for one commit, and writing then would corrupt the new
  // map's stored entry before its own restore ran.
  useEffect(() => {
    if (!markerData || markerData.mapId !== mapId) return
    saveMarker(selectedMarkerId)
  }, [markerData, mapId, selectedMarkerId, saveMarker])

  // Resolve stale links/saved ids against the loaded inventory before persisting.
  useEffect(() => {
    if (!staticData) return
    const valid = resolveRememberedMap(staticData.maps, mapId, browserMemory.read(palMapSession.lastMap), 'MainWorld')
    if (!valid) return
    if (valid.id !== mapId) setMapId(valid.id)
    else browserMemory.write(palMapSession.lastMap, mapId)
  }, [staticData, mapId])

  const map = staticData?.maps.find((m) => m.id === mapId) ?? undefined

  const subtypeMetaMap = useMemo(() => {
    if (!staticData) return new Map<string, MarkerTypeSubtype>()
    return new Map(staticData.types.subtypes.map((s) => [s.id, s]))
  }, [staticData])

  // Raw marker rows by id, for resolving a warp altar's partner (popup line +
  // on-map link line).
  const markerRowById = useMemo(() => {
    const map = new Map<string, MarkerRow>()
    for (const m of markerData?.markers ?? []) map.set(m.id, m)
    for (const m of markerData?.archived ?? []) map.set(m.id, m)
    return map
  }, [markerData])

  // Marker count per subtype on the current map drives both the filter count
  // and a presentation-only LOD tier for mobile map density.
  const countBySubtype = useMemo(() => {
    const counts = new Map<string, number>()
    if (!markerData) return counts
    for (const m of markerData.markers) counts.set(m.subtype, (counts.get(m.subtype) ?? 0) + 1)
    return counts
  }, [markerData])

  const defaultActiveSubtypes = useMemo(
    () => new Set(staticData?.types.subtypes.filter((s) => s.defaultActive).map((s) => s.id) ?? []),
    [staticData],
  )

  const engineMarkers: EngineMarker[] = useMemo(() => {
    if (!staticData || !markerData) return []
    const restored = markerData.archived?.find(m => m.id === selectedMarkerId)
    const rows = restored ? [...markerData.markers, restored] : markerData.markers
    return rows.map((m) => {
      const loc = markerData.l10n[m.id]
      const subtypeL10n = staticData.typesL10n.subtypes[m.subtype]
      const subLabel = subtypeL10n?.name ?? m.subtype
      const subtypeMeta = subtypeMetaMap.get(m.subtype)
      return {
        id: m.id,
        subtype: m.subtype,
        category: m.category,
        x: m.x,
        y: m.y,
        z: m.z,
        region: m.region,
        tier: mapMarkerLodTier(
          countBySubtype.get(m.subtype) ?? 0,
          defaultActiveSubtypes.has(m.subtype) || m.category === 'boss',
        ),
        // Wanted fugitives share one map symbol. Existing data artifacts still
        // carry individual portraits, so ignore those until they are regenerated.
        icon: m.subtype === 'wanted' ? undefined : m.icon,
        image: m.image,
        indexInSubtype: m.indexInSubtype,
        images: [] as string[],
        contributors: [] as string[],
        // Warp altars carry no per-marker names; number the fallback
        // ("Altar #3") to match the partner-link labels.
        localizedName: loc?.name ?? (m.warpTo ? `${subLabel} #${m.indexInSubtype}` : subLabel),
        // Fall back to the subtype's shared description (e.g. an effigy's buff)
        // when a marker has no description of its own.
        localizedDescription: loc?.description ?? subtypeL10n?.description,
        subtypeLabel: subLabel,
        subtypeMeta,
        completed: completed.has(m.id),
        zukanIndex: m.zukanIndex,
        zukanIndexSuffix: m.zukanIndexSuffix,
        count: m.count,
        nightOnly: m.nightOnly,
        reward: m.reward,
        pal: m.pal,
        drops: m.drops,
        warpTo: m.warpTo,
        dungeonArea: m.dungeonArea,
        lootArea: m.lootArea,
      }
    })
  }, [staticData, markerData, subtypeMetaMap, completed, countBySubtype, defaultActiveSubtypes, selectedMarkerId])

  const forceShowIds = useMemo(() => new Set(searchResultIds), [searchResultIds])
  const selectedMarker = useMemo(
    () => engineMarkers.find((marker) => marker.id === selectedMarkerId),
    [engineMarkers, selectedMarkerId],
  )

  const searchItems: SearchItem[] = useMemo(() => {
    if (!staticData) return []
    return engineMarkers.map((m) => {
      const catId = m.subtypeMeta?.category ?? m.category
      const iconName = m.icon || m.subtypeMeta?.icon || ''
      const pal = catId === 'pal' ? palsBundle?.byId.get(m.subtype) : undefined
      const breedingPower = pal ? palsBundle?.breedingPower.get(pal.id) : undefined
      const suffixOrder = pal?.zukanIndexSuffix
        ? pal.zukanIndexSuffix.toUpperCase().charCodeAt(0) - 64
        : 0
      return {
        id: m.id,
        name: m.localizedName || '',
        idLabel: palIdText(formatPalId(m.zukanIndex ?? m.subtypeMeta?.zukanIndex, m.zukanIndexSuffix ?? m.subtypeMeta?.zukanIndexSuffix)),
        description: m.localizedDescription,
        subtypeLabel: m.subtypeLabel ?? m.subtype,
        categoryLabel: catId ? (staticData.typesL10n.categories[catId]?.name ?? catId) : '',
        iconUrl: iconName && map ? palworldAssets.markerIconUrl(iconName, map) : undefined,
        x: m.x,
        y: m.y,
        z: m.z,
        proximityValue: breedingPower,
        proximityKey: breedingPower === undefined ? undefined : m.subtype,
        proximityOrder: pal && pal.zukanIndex > 0
          ? pal.zukanIndex * 100 + suffixOrder
          : undefined,
        proximityLabel: breedingPower === undefined
          ? undefined
          : `${t('breeding.breedingPower')}: ${breedingPower}`,
        numericId: pal && pal.zukanIndex > 0 ? pal.zukanIndex : undefined,
      }
    })
  }, [engineMarkers, staticData, map, palsBundle, t])

  const searchLabels = useMemo(() => ({
    search: t('search'),
    placeholder: t('mapSearchPlaceholder'),
    resultsCount: (n: number) => t('resultsCount', { count: n }),
    unnamed: t('unnamed'),
    noDescription: t('noDescription'),
    exactNumericMatches: (value: number) =>
      palIdText(formatPalId(value, '')) ?? `No.${value}`,
    nearbyNumericMatches: (value: number) =>
      `${t('breeding.breedingPower')} ≈ ${value}`,
  }), [t])

  const onToggle = useCallback((id: string) => {
    setVisible((v) => {
      const next = new Set(v)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }, [setVisible])

  const onSetCategory = useCallback((categoryId: string, show: boolean) => {
    setVisible((v) => {
      if (!staticData) return v
      const next = new Set(v)
      for (const s of staticData.types.subtypes) {
        if (s.category !== categoryId) continue
        if (show) next.add(s.id); else next.delete(s.id)
      }
      return next
    })
  }, [staticData, setVisible])

  // Completed count per subtype on the current map (X in the X/N filter badge).
  const completedBySubtype = useMemo(() => {
    const counts = new Map<string, number>()
    if (!markerData) return counts
    for (const m of markerData.markers) {
      if (completed.has(m.id)) counts.set(m.subtype, (counts.get(m.subtype) ?? 0) + 1)
    }
    return counts
  }, [markerData, completed])

  const filterCategories: FilterCategory[] = useMemo(() => {
    if (!staticData) return []
    return staticData.types.categories
      .map((cat) => ({
        id: cat.id,
        label: staticData.typesL10n.categories[cat.id]?.name ?? cat.id,
        subtypes: staticData.types.subtypes
          .filter((s) => s.category === cat.id)
          .filter((s) => (countBySubtype.get(s.id) ?? 0) > 0)
          .map((s) => ({
            id: s.id,
            label: staticData.typesL10n.subtypes[s.id]?.name ?? s.id,
            active: visible.has(s.id),
            // Pal buttons show the Paldeck id chip; everything else shows a count.
            idLabel: formatPalId(s.zukanIndex, s.zukanIndexSuffix),
            // Completable subtypes show progress (X/N) instead of a plain count.
            badge: s.canComplete
              ? `${completedBySubtype.get(s.id) ?? 0}/${countBySubtype.get(s.id) ?? 0}`
              : undefined,
            count: cat.id === 'pal' || s.canComplete ? undefined : (countBySubtype.get(s.id) ?? 0),
          })),
      }))
      .filter((cat) => cat.subtypes.length > 0)
  }, [staticData, visible, countBySubtype, completedBySubtype])

  const onToggleMarker = useCallback((id: string | null) => {
    setSelectedMarkerId((cur) => (cur === id ? null : id))
  }, [])

  // Follow a warp altar's link to its partner: same map → select + fly to it;
  // other map (World Tree entrance/exit) → switch maps, then select once the
  // new map's markers arrive (pendingSelectRef).
  const followWarpLink = useCallback((warpTo: { map: string; id: string }) => {
    if (warpTo.map === mapId) {
      const target = markerRowById.get(warpTo.id)
      setSelectedMarkerId(warpTo.id)
      if (target) setSelectedPosition({ x: target.x, y: target.y })
    } else {
      pendingSelectRef.current = warpTo.id
      setMapId(warpTo.map)
    }
  }, [mapId, markerRowById])

  // Dashed link line between a selected warp altar and its same-map partner.
  // Cross-map pairs draw nothing (the popup's "connects to" handles those).
  const overlayLines = useMemo(() => {
    if (!selectedMarkerId) return undefined
    const sel = markerRowById.get(selectedMarkerId)
    if (!sel?.warpTo || sel.warpTo.map !== mapId) return undefined
    const target = markerRowById.get(sel.warpTo.id)
    if (!target) return undefined
    return [{
      id: `warp-${sel.id}`,
      from: { x: sel.x, y: sel.y },
      to: { x: target.x, y: target.y },
      color: '#FFC53D',
    }]
  }, [selectedMarkerId, markerRowById, mapId])

  // Show the game's in-game map coordinates in the readout (cursor + copy +
  // search). The cursor has no height, so `z` is only supplied for markers.
  const displayCoords = useCallback(
    (x: number, y: number, z?: number) => toGameCoords(mapId, x, y, z),
    [mapId],
  )

  // Localized region name by id (from regions/<map>.json l10n).
  const regionName = useCallback(
    (id?: string) => (id && regionData?.l10n[id]?.name) || '',
    [regionData],
  )

  // Cursor → localized region name for the status bar. The cursor is in DATA
  // (world) space; region borders are map-pixel polygons, so project the
  // cursor with the same world→pixel transform, then pick the smallest-area
  // SURFACE region containing it (interior cave/dungeon/tower volumes overlap
  // in 2D and the flat cursor has no Z to disambiguate). Surface regions are
  // pre-sorted by pixel area ascending so the first hit is the most specific.
  const surfaceRegionsByArea = useMemo(() => {
    if (!regionData || regionData.mapId !== mapId) return []
    const area = (ring: number[][]) => {
      let s = 0
      for (let i = 0; i < ring.length - 1; i++) {
        s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
      }
      return Math.abs(s) / 2
    }
    return regionData.regions
      .filter((r) => r.type === 'region')
      .map((r) => ({ r, a: r.borders.reduce((sum, p) => sum + area(p), 0) }))
      .sort((x, y) => x.a - y.a)
      .map((x) => x.r)
  }, [regionData, mapId])

  const subzoneAt = useCallback(
    (x: number, y: number) => {
      if (!map || !surfaceRegionsByArea.length) return ''
      const p = worldToPixel(map, x, y)
      for (const r of surfaceRegionsByArea) {
        if (r.borders.some((ring) => pointInPolygon(p.x, p.y, ring))) {
          return regionName(r.id) || r.name
        }
      }
      return ''
    },
    [map, surfaceRegionsByArea, regionName],
  )

  const labels = useMemo(() => ({
    copyPosition: t('copyPosition'),
    noMapSelected: t('noMapSelected'),
    zoomIn: t('zoomIn'),
    zoomOut: t('zoomOut'),
  }), [t])

  const renderMarkerDetail = useCallback((marker: EngineMarker) => {
    const idLabel = formatPalId(marker.zukanIndex ?? marker.subtypeMeta?.zukanIndex, marker.zukanIndexSuffix ?? marker.subtypeMeta?.zukanIndexSuffix)
    const catId = marker.subtypeMeta?.category ?? marker.category
    const catLabel = catId ? (staticData?.typesL10n.categories[catId]?.name ?? catId) : ''
    const subLabel = marker.subtypeLabel ?? marker.subtype
    const g = toGameCoords(mapId, marker.x, marker.y, marker.z)
    const { text: coordText, aria: coordAria } = formatCoords(g.x, g.y, g.z)
    const catText = [catLabel, subLabel].filter(Boolean).join(' / ')
    const regionLabel = regionName(marker.region)
    const metaLine = (
      <>
        {catText}
        {regionLabel ? (
          <span className="text-muted-foreground" data-testid="marker-region">
            {catText ? ' / ' : ''}{regionLabel}
          </span>
        ) : null}
      </>
    )
    const count = marker.count
    const isPal = catId === 'pal'
    const isEffigy = catId === 'effigy'
    const pal = isPal && palsBundle ? palsBundle.byId.get(marker.subtype) : undefined
    // Kill drops: wild spawns key the pal by subtype; field bosses and
    // predators link their catchable pal via `pal`; wanted criminals (human
    // bosses, no pal to look up) carry their drops on the marker itself.
    // Effigies also carry marker.pal (for pal-detail page links) but must NOT
    // resolve drops from it — they show the relic item via EffigyItemBadge.
    const dropsPal = pal ?? (!isEffigy && marker.pal && palsBundle ? palsBundle.byId.get(marker.pal) : undefined)
    const drops = dropsPal?.drops ?? marker.drops
    const lootKind = markerLootKind(marker.subtype)
    const iconName = marker.icon || marker.subtypeMeta?.icon || ''
    const iconUrl = iconName && map ? palworldAssets.markerIconUrl(iconName, map) : undefined
    // Palworld supplies its marker copy; shared labels cover account and
    // moderation actions for persistent contributions.
    const detailLabels: MarkerDetailLabels = {
      ...markerDetailLabelsFor(lng),
      close: t('markerDetail.close'), position: t('position'), copyPosition: t('copyPosition'), copied: t('copied'), copyFailed: t('copyFailed'),
      details: t('markerDetail.details'), comments: t('markerDetail.comments'), scrollArea: t('markerDetail.scrollArea'),
      collapseSection: (title) => t('markerDetail.collapseSection', { title }), expandSection: (title) => t('markerDetail.expandSection', { title }),
      description: t('markerDetail.description'), gallery: t('markerDetail.gallery'), galleryDescription: t('markerDetail.galleryDescription'),
      uploadImage: t('markerDetail.uploadImage'), galleryReviewNote: t('markerDetail.galleryReviewNote'), commentCount: (value) => t('markerDetail.commentCount', { count: value }),
      popular: t('markerDetail.popular'), latest: t('markerDetail.latest'), like: t('markerDetail.like'), reply: t('markerDetail.reply'),
      viewReplies: (value) => t('markerDetail.viewReplies', { count: value }), commentPlaceholder: t('markerDetail.commentPlaceholder'),
      attachImages: t('markerDetail.attachImages'), attachmentLimit: t('markerDetail.attachmentLimit'), removeImage: t('markerDetail.removeImage'), publish: t('markerDetail.publish'),
      emptyDetails: t('markerDetail.emptyDetails'), emptyComments: t('markerDetail.emptyComments'), guestAuthor: t('markerDetail.guestAuthor'),
      justNow: t('markerDetail.justNow'), awaitingReview: t('markerDetail.awaitingReview'),
    }
    const facts = pal || (count && count > 1) || marker.nightOnly ? (
      <div className="flex flex-wrap items-center gap-1.5">
        {pal?.elements.map((e) => <ElementBadge key={e} element={e} label={palsBundle!.enums.elements[e] ?? e} size={16} />)}
        {pal?.bestWork ? <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-1 text-xs text-secondary-foreground"><img src={workIconUrl(pal.bestWork)} alt="" width={16} height={16} className="object-contain" />{palsBundle!.enums.work[pal.bestWork] ?? pal.bestWork}</span> : null}
        {count && count > 1 ? <span className="rounded-full bg-secondary px-2 py-1 text-xs text-secondary-foreground">{t('spawnCount', { count })}</span> : null}
        {marker.nightOnly ? <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/10 px-2 py-1 text-xs text-indigo-600 dark:text-indigo-400" data-testid="marker-night-only"><Moon className="size-3.5" aria-hidden />{t('pal.nightOnlyNote')}</span> : null}
      </div>
    ) : undefined
    const hasGameExtensions = isPal || isEffigy || marker.reward || marker.warpTo || marker.dungeonArea
    return (
      <CommunityMarkerDetail game="palworld" mapId={mapId} markerId={marker.id} language={lng}
        idLabel={idLabel}
        name={marker.localizedName || t('unnamed')}
        icon={iconUrl ? <img src={iconUrl} alt="" className="size-7 object-contain" /> : undefined}
        eyebrow={metaLine}
        positionValue={<span aria-label={coordAria} title={coordAria}>{coordText}</span>}
        positionCopyValue={coordText}
        description={marker.localizedDescription}
        facts={facts}
        gallery={{ markerId: marker.id, images: marker.image ? [{ id: `${marker.id}-image`, markerId: marker.id, url: noteImageUrl(marker.image), alt: marker.localizedName || t('unnamed'), moderationStatus: 'published' }] : [] }}
        completeAction={marker.subtypeMeta?.canComplete ? { completed: Boolean(marker.completed), label: t('markerActions.markCompleted'), completedLabel: t('markerActions.completed'), onToggle: () => toggleCompleted(marker.id) } : undefined}
        labels={detailLabels}
        onClose={() => setSelectedMarkerId(null)}
        anchored={!isMobile}
      >
        {drops && drops.length > 0 && palsBundle ? (
          <MarkerDetailCollapsibleSection key={marker.id} labels={detailLabels} section={{ id: 'drops', title: t('markerDetail.drops'), accessibleTitle: t('markerDetail.drops'), defaultExpanded: drops.length <= 2, collapsedContent: drops.length > 2 ? <PalDropBadges drops={drops.slice(0, 2)} bundle={palsBundle} variant="detail" /> : undefined, content: <PalDropBadges drops={drops} bundle={palsBundle} variant="detail" /> }} />
        ) : null}
        {hasGameExtensions ? <div className="border-b border-border bg-card px-4 py-3">{isEffigy ? (
          <EffigyItemBadge icon={marker.subtypeMeta?.icon} name={marker.subtypeLabel ?? marker.subtype} />
        ) : null}
        {marker.reward ? (
          // Ancient Shrine: the unlocked item, the schematic itself, and Dog Coins.
          <RewardBadges reward={marker.reward} />
        ) : null}
        {marker.warpTo ? (() => {
          // Warp altar: name the partner altar and jump to it on click. Same
          // map → "<subtype> #<n> (coords)"; other map → the map's name.
          const warpTo = marker.warpTo
          const target = warpTo.map === mapId ? markerRowById.get(warpTo.id) : undefined
          let targetLabel: string
          if (warpTo.map !== mapId) {
            targetLabel = staticData?.mapsL10n[warpTo.map]?.name ?? warpTo.map
          } else if (target) {
            const tg = toGameCoords(mapId, target.x, target.y)
            // formatCoords().text already wraps the numbers in parentheses.
            targetLabel = `${subLabel} #${target.indexInSubtype} ${formatCoords(tg.x, tg.y).text}`
          } else {
            targetLabel = warpTo.id
          }
          return (
            <button
              type="button"
              data-testid="marker-warp-link"
              onClick={() => followWarpLink(warpTo)}
              className="mt-2 inline-flex items-center gap-1 self-start text-sm text-primary hover:underline"
            >
              {t('markerActions.connectsTo')}: {targetLabel}
            </button>
          )
        })() : null}
        {isPal ? (
          <Link
            to="/pals/$id"
            params={{ id: marker.subtype }}
            data-testid="marker-paldeck-link"
            className="mt-2 inline-block text-sm text-primary hover:underline"
          >
            {t('pal.viewInEncyclopedia')}
          </Link>
        ) : null}
        {marker.dungeonArea ? (
          <Link
            to="/dungeons/$id"
            params={{ id: marker.dungeonArea }}
            data-testid="marker-dungeon-link"
            className="mt-2 inline-block text-sm text-primary hover:underline"
          >
            {t('dungeon.viewLoot')}
          </Link>
        ) : null}
        </div> : null}
        {lootKind && marker.lootArea ? <MarkerLootSummary lootArea={marker.lootArea} kind={lootKind} /> : null}
      </CommunityMarkerDetail>
    )
  }, [staticData, t, mapId, map, palsBundle, toggleCompleted, markerRowById, followWarpLink, regionName, isMobile, lng])

  if (loadError) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background text-destructive">
        {loadError}
      </div>
    )
  }

  if (!staticData) return <div className="flex min-h-dvh items-center justify-center bg-background text-muted-foreground">Loading…</div>

  const mapSelect = (
    <div className="px-3 py-3 max-md:pr-8">
      <ShellMapSelect
        classNames={{
          trigger: 'min-h-11 rounded-xl border-[color:var(--pal-divider)] bg-card px-3 text-base font-semibold shadow-none hover:border-primary/50 hover:bg-[color:var(--pal-cyan-soft)]',
          content: 'border-[color:var(--pal-divider)]',
          item: 'data-[state=checked]:bg-[color:var(--pal-cyan-soft)] data-[state=checked]:text-[color:var(--pal-ocean)]',
        }}
        maps={staticData.maps.map((m) => ({
          id: m.id,
          label: staticData.mapsL10n[m.id]?.shortName ?? staticData.mapsL10n[m.id]?.name ?? m.id,
        }))}
        activeMapId={mapId}
        onSelectMap={setMapId}
      />
    </div>
  )

  const filterPanel = (
    <>
    <FilterPanel
      categories={filterCategories}
      onToggleSubtype={onToggle}
      onSetCategory={onSetCategory}
      // The pal list is huge; keep it collapsed by default so the smaller
      // location/other categories stay readable. Users can still open it.
      defaultCollapsedCategoryIds={PAL_COLLAPSED_CATEGORIES}
      expandedCategoryIds={filterCategories
        .map((category) => category.id)
        .filter((id) => !collapsedFilterCategories.includes(id))}
      onExpandedCategoryIdsChange={(expandedIds) => {
        const expanded = new Set(expandedIds)
        const currentIds = new Set(filterCategories.map((category) => category.id))
        setCollapsedFilterCategories((previous) => [
          ...previous.filter((id) => !currentIds.has(id)),
          ...filterCategories.map((category) => category.id).filter((id) => !expanded.has(id)),
        ])
      }}
      categoryToggleLabels={{ show: t('showAll'), hide: t('hideAll') }}
      controls={[
        {
          id: 'show-all',
          label: t('showAll'),
          onClick: () => setVisible(new Set(staticData.types.subtypes.map((s) => s.id))),
          testId: 'map-show-all',
        },
        {
          id: 'hide-all',
          label: t('hideAll'),
          onClick: () => setVisible(new Set()),
          testId: 'map-hide-all',
        },
        {
          id: 'show-names',
          label: t('mapControls.showMarkerNames'),
          onClick: () => setShowLabels((v) => !v),
          active: showLabels,
          testId: 'map-show-labels',
        },
        {
          id: 'clear-completed',
          label: t('mapControls.clearCompleted'),
          onClick: () => setClearCompletedOpen(true),
          testId: 'map-clear-completed',
        },
        {
          id: 'show-borders',
          label: t('mapControls.showBorders'),
          onClick: () => setShowRegions((v) => !v),
          active: showRegions,
          testId: 'map-show-regions',
        },
      ]}
      classNames={{
        root: 'px-3 pb-4',
        controls: 'mb-2 grid-cols-2 gap-2',
        controlButton: 'h-9 min-h-9 justify-center rounded-lg border border-[color:var(--arkive-divider)] bg-card px-2 text-xs font-semibold text-muted-foreground shadow-none hover:border-primary/35 hover:bg-[color:var(--arkive-filter-hover)] hover:text-foreground',
        controlButtonActive: 'border-primary/40 bg-[color:var(--arkive-filter-active)] text-primary shadow-none hover:bg-[color:var(--arkive-filter-active)]',
        category: 'border-b border-[color:var(--arkive-divider)] py-1.5 last:border-b-0',
        categoryHeader: 'min-h-10 pt-0 pb-0 text-foreground [&>svg]:size-5 [&>svg]:text-foreground/55',
        categoryEyeToggle: 'text-foreground/55 hover:bg-[color:var(--arkive-filter-hover)] hover:text-primary',
        subtypeGrid: 'gap-x-2 gap-y-1.5 pb-2',
        subtypeButton: 'h-auto min-h-9 rounded-md border border-transparent bg-transparent px-2 text-xs font-medium text-muted-foreground opacity-65 hover:border-[color:var(--arkive-divider)] hover:bg-card hover:text-foreground hover:opacity-100',
        subtypeButtonActive: 'border-primary/20 bg-[color:var(--arkive-filter-active)] font-semibold text-foreground opacity-100 shadow-[inset_0.18rem_0_0_var(--arkive-orange)]',
      }}
    />
    <AlertDialog open={clearCompletedOpen} onOpenChange={setClearCompletedOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/10 text-destructive">
            <Eraser aria-hidden="true" />
          </AlertDialogMedia>
          <AlertDialogTitle>{t('mapControls.clearCompleted')}</AlertDialogTitle>
          <AlertDialogDescription>{t('mapControls.clearCompletedBody')}<CloudClearNotice /></AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('mapControls.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            data-testid="confirm-clear-completed"
            onClick={clearCompleted}
          >
            {t('mapControls.confirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  )

  const searchPanel = (variant: 'floating' | 'inline') => (
    <SearchPanel
      items={markerData?.mapId === mapId ? searchItems : []}
      onSelect={setSelectedMarkerId}
      onFlyTo={setSelectedPosition}
      onResultsChange={setSearchResultIds}
      key={mapId}
      queryMemory={mapSession.searchMemory}
      initialQuery={(mapParam ? mapParam === mapId : entryMapId === mapId) ? initialQuery ?? (positionX !== undefined && positionY !== undefined ? '' : undefined) : undefined}
      labels={searchLabels}
      displayCoords={displayCoords}
      // Palworld's `description` is a spawn level range ("Lv.10–14"), not
      // real text — searching it makes a numeric query match every marker
      // of that level. Search name + Paldeck id only.
      searchFields={['name', 'idLabel']}
      resolveSearchOptions={explicitPalIdLookup}
      searchOptions={PAL_SEARCH_OPTIONS}
      maxProximityDistance={MAX_BREEDING_POWER_DISTANCE}
      variant={variant}
      floatingPlacement="center"
      classNames={variant === 'inline' ? { root: 'palworld-map-search max-h-[calc(70dvh-5.5rem)]' } : undefined}
    />
  )

  const mapProps: Omit<GameMapViewProps, 'mapRef'> = {
    map,
    markers: engineMarkers,
    regions: showRegions && regionData?.mapId === mapId ? regionData.regions : [],
    visibleSubtypes: visible,
    showLabels,
    showBorders: showRegions,
    lodEnabled: isMobile && canUseLodTiers(engineMarkers),
    selectedMarkerId,
    forceShowIds,
    selectedPosition,
    initialView: mountView,
    onViewChange: saveView,
    suppressInitialFlyForId: restoredMarkerId,
    overlayLines,
    onToggleMarker,
    subzoneAt,
    displayCoords,
    flyToDuration: 0.5,
    assets: palworldAssets,
    theme: palworldTheme,
    exposeTestHandle: import.meta.env.DEV,
    renderPopupContent: isMobile || searchResultIds.length > 0 ? () => null : renderMarkerDetail,
    labels,
  }

  // The engine sits behind a lazy boundary (see features/map/GlMapView), so it
  // needs a Suspense fallback for the one chunk fetch. The fallback just holds the
  // map area open, borrowing the `.gmgl-map-root` void colour from index.css
  // (`flex-1` stands in for the sizing engine-gl.css normally supplies, since that
  // stylesheet arrives with the chunk) so there is no flash of a
  // differently-coloured panel.
  const mapView = (
    <>
    {progressError && <ProgressWarning retry={retryProgress} />}
    <Suspense
      fallback={
        <div className="gmgl-map-root flex-1" role="status" aria-label={t('catalogLoading')} />
      }
    >
      <GameMapView {...mapProps} mapRef={glMapRef} />
    </Suspense>
    </>
  )
  const markerDetail = isMobile && searchResultIds.length === 0 && selectedMarker
    ? <MarkerDetailBridge marker={selectedMarker} render={renderMarkerDetail} />
    : null

  if (isMobile) {
    const defaultVisible = staticData.types.subtypes.filter((subtype) => subtype.defaultActive)
    const filtersActive =
      showLabels ||
      showRegions ||
      visible.size !== defaultVisible.length ||
      defaultVisible.some((subtype) => !visible.has(subtype.id))

    return (
      <div className="arkive-map-page arkive-mobile-map relative flex h-dvh w-screen flex-col overflow-hidden bg-background text-foreground">
        <h1 className="sr-only">{t('title')}</h1>
        {/* Same flex chain as the desktop ShellLayout so the map root (flex:1)
            gets a definite height and the engine sizes correctly on mount. */}
        <main className="relative flex min-w-0 flex-1 overflow-hidden">{mapView}{markerDetail}</main>

        <ArkiveMobileMapControls
          search={{
            label: t('search'),
            open: searchSheetOpen,
            onOpenChange: (open) => {
              setSearchSheetOpen(open)
              if (!open) setSearchResultIds([])
            },
            content: searchPanel('inline'),
          }}
          filter={{
            label: t('filter'),
            open: filterSheetOpen,
            onOpenChange: setFilterSheetOpen,
            active: filtersActive,
            header: mapSelect,
            content: filterPanel,
          }}
        />
      </div>
    )
  }

  const [mapGameName, ...mapSubtitleParts] = t('mapHeader').split(' · ')
  const mapSubtitle = mapSubtitleParts.join(' · ')

  return (
    <>
    <h1 className="sr-only">{t('title')}</h1>
    <ShellLayout
      className="arkive-map-page palworld-map-page bg-background text-foreground"
      topBar={<TopNav active="/" />}
      sidebar={
        <ShellSidebar
          width={320}
          collapsed={mapSession.collapsed}
          onCollapsedChange={mapSession.setCollapsed}
          scrollMemory={{ ...mapSession.scrollMemory, ready: !mapSession.collapsed && markerData?.mapId === mapId }}
          collapseLabel={t('collapse')}
          expandLabel={t('expand')}
          classNames={{
            root: 'border-r border-border bg-[color:var(--pal-sidebar)] font-sans text-sm text-foreground',
            scrollArea: 'palworld-filter-scroll',
            collapseButton: 'top-4 border border-l-0 border-border bg-card text-foreground shadow-sm dark:text-white',
            content: 'pb-2',
          }}
          headerSlot={
            <ShellGameHeader
              backgroundUrl={`${import.meta.env.BASE_URL}images/palworld-map-header.webp`}
              backgroundPosition="center 42%"
              shadeClassName="bg-[linear-gradient(180deg,rgba(4,35,48,0.12),rgba(4,35,48,0.88))]"
              logo={
                <img
                  src={`${import.meta.env.BASE_URL}images/palworld-logo.webp`}
                  alt="Palworld"
                  className="max-h-12 w-auto max-w-52 object-contain object-left drop-shadow-md brightness-0 invert"
                />
              }
              gameName={mapGameName}
              subtitle={mapSubtitle}
            />
          }
          mapSelectorSlot={mapSelect}
        >
          {filterPanel}
        </ShellSidebar>
      }
      rightSidebar={<InfoSidebar />}
    >
      <main className="relative flex min-w-0 flex-1 overflow-hidden">
        {mapView}
        {searchPanel('floating')}
      </main>
    </ShellLayout>
    </>
  )
}
import { CloudClearNotice, ProgressWarning } from '@gamemap/map-community'
