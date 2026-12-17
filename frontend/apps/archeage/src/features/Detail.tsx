import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, MapPin } from 'lucide-react'
import { GameMapEmbed, type EmbedPin } from '@gamemap/map-engine-gl'
import { Page, Status } from '../components/Shell'
import { EntryIcon, RecordLink, RichText } from '../components/Record'
import { enumLabel, plain, useCatalog, useData, type CoordinatePoint, type Entry, type Manifest, type WorldPoint } from '../lib/data'
import { referenceIds, referenceTarget } from '../lib/references'
import { archeageMapAssets } from '../lib/mapAssets'
export default function DetailPage() {
 const { table = '', id = '' } = useParams({ strict: false })
 const { data, error, retry } = useData<Manifest>('manifest.json')
 const { t } = useTranslation()
 if (!data) return <Page title={t('wiki')}><Status error={error} retry={retry} /></Page>
 if (!data.tables.some(row => row.id === table)) return <Page title={t('wiki')}><p>{t('notFound')}</p></Page>
 return <Detail key={table + '/' + id} table={table} id={id} manifest={data} />
}
function Detail({ table, id, manifest }: { table: string; id: string; manifest: Manifest }) {
 const { t, i18n } = useTranslation()
 const language = i18n.resolvedLanguage ?? 'en-US'
 const { rows, text, error, retry } = useCatalog(table, language)
 const { data: labels } = useData<Record<string, string>>('locales/' + language + '/labels.json')
 const row = rows?.find(r => r.id === id)
 const title = text?.[id]?.name ? plain(text[id].name) : t('tables.' + table, { defaultValue: table })
 const refs = row ? Object.entries(row.fields).flatMap(([field, value]) => {
  const target = referenceTarget(field, manifest.tables.map(r => r.id))
  return target && target !== 'Icon' ? referenceIds(value).map(ref => ({ field, table: target, id: ref })) : []
 }) : []
 const attributes = row ? Object.entries(row.fields).filter(([key, value]) => !key.startsWith('FK_') && !['id', 'name', 'comment', 'craftId'].includes(key) && typeof value !== 'object' && !/path|asset|movie|model|materialId|materialCnt/i.test(key)) : []
 return <Page title={title} resultsKey={table + id}>
 <Link to="/wiki/$table" params={{ table }} className="mb-6 inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft className="size-4" />{t('tables.' + table, { defaultValue: table })}</Link>
 {!rows || !text ? <Status error={error} retry={retry} /> : !row ? <p>{t('notFound')}</p> : <>
 <div className="mb-8 flex items-center gap-5"><EntryIcon icon={row.icon} large /><div className="min-w-0"><h1 className="break-words text-2xl font-bold">{title}</h1><p className="mt-2 text-sm text-muted-foreground">{t('tables.' + table, { defaultValue: table })} / #{id}</p></div></div>
 <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"><div className="min-w-0 space-y-8">
 {Object.entries(text[id] ?? {}).filter(([key, val]) => key !== 'name' && key !== 'title' && val).map(([key, val]) => <section key={key}><h2 className="mb-3 text-lg font-semibold">{t('description')}</h2><RichText text={val!} /></section>)}
 {table === 'ItemCraft' && <Recipe row={row} />}
 {table === 'Item' && <UsedIn id={id} language={language} />}
 {row.coordinates && <CoordinateLinks coordinates={row.coordinates} label={title} map={manifest.map} />}
 {table === 'Quest' && <QuestSteps id={id} language={language} />}
 {Array.isArray(row.fields.entries) && <GroupedEntries entries={row.fields.entries} tables={manifest.tables.map(r => r.id)} />}
 <Locations row={row} table={table} />
 {refs.length > 0 && <section><h2 className="mb-3 text-lg font-semibold">{t('related')}</h2><ul className="space-y-2 text-sm">{refs.map((ref, index) => <li key={index}><RecordLink table={ref.table} id={ref.id} /><span className="ml-2 text-xs text-muted-foreground">{ref.field.replace('FK_', '')}</span></li>)}</ul></section>}
 </div><div className="min-w-0"><h2 className="mb-3 text-lg font-semibold">{t('attributes')}</h2><table className="aa-table"><tbody>{attributes.map(([key, value]) => <tr key={key}><th className="w-1/2">{t('fields.' + key, { defaultValue: key.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ') })}</th><td>{typeof value === 'boolean' ? <input type="checkbox" disabled checked={value} aria-label={key} /> : typeof value === 'string' ? enumLabel(labels, value) : String(value)}</td></tr>)}</tbody></table><details className="mt-8"><summary className="cursor-pointer text-sm text-muted-foreground">{t('database')}</summary><pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-4 text-xs">{JSON.stringify(row.fields, null, 2)}</pre></details></div></div>
 </>}
 </Page>
}
function Recipe({ row }: { row: Entry }) {
 const { t } = useTranslation()
 const [quantity, setQuantity] = useState(1)
 const f = row.fields
 return <section className="space-y-4"><div className="flex items-center justify-between gap-4"><h2 className="text-lg font-semibold">{t('tables.ItemCraft')}</h2><label className="flex items-center gap-2 text-sm">{t('quantity')}<input type="number" min={1} max={1000} className="aa-input w-24" value={quantity} onChange={e => setQuantity(Math.max(1, Math.min(1000, Math.floor(Number(e.target.value) || 1))))} /></label></div><h3 className="text-sm text-muted-foreground">{t('output')}</h3><RecordLink table="Item" id={String(f.FK_item)} count={Number(f.itemCount ?? 1) * quantity} /><h3 className="text-sm text-muted-foreground">{t('ingredients')}</h3><ul className="space-y-2">{[1,2,3,4,5].map(n => String(n).padStart(2, '0')).filter(n => Number(f['materialId' + n]) > 0).map(n => <li key={n}><RecordLink table="Item" id={String(f['materialId' + n])} count={Number(f['materialCnt' + n] ?? 1) * quantity} /></li>)}</ul>{f.costValue ? <p className="text-sm">{Number(f.costValue) * quantity} {String(f.costType ?? '')}</p> : null}</section>
}
function UsedIn({ id, language }: { id: string; language: string }) {
 const { t } = useTranslation()
 const { rows, text } = useCatalog('ItemCraft', language)
 const matches = rows?.filter(row => Object.entries(row.fields).some(([k, value]) => (k === 'FK_item' || k.startsWith('materialId')) && String(value) === id)) ?? []
 if (!matches.length) return null
 return <section><h2 className="mb-3 text-lg font-semibold">{t('tables.ItemCraft')}</h2><ul className="space-y-2">{matches.map(row => <li key={row.id}><Link to="/wiki/$table/$id" params={{ table: 'ItemCraft', id: row.id }} className="aa-link">{text?.[row.id]?.name ?? '#' + row.id}</Link></li>)}</ul></section>
}
function CoordinateLinks({ coordinates, label, map }: { coordinates: CoordinatePoint[]; label: string; map: Manifest['map'] }) {
 const { t } = useTranslation()
 const navigate = useNavigate()
 const pins = useMemo<EmbedPin[]>(() => coordinates.map((point, index) => ({ id: String(index), x: point.x, y: point.y, variant: 'pin', color: '#d97706', tooltip: `${label} ${index + 1}` })), [coordinates, label])
 return <section className="space-y-4"><h2 className="text-lg font-semibold">{t('coordinates')}</h2><div className="h-64 min-h-64 overflow-hidden rounded-md border border-border bg-muted"><GameMapEmbed map={map} assets={archeageMapAssets} pins={pins} onPinClick={id => { const point = coordinates[Number(id)]; if (point) void navigate({ to: '/', search: { x: point.x, y: point.y, z: point.z, label } }) }} initialFit="pins" className="h-full w-full" /></div><ul className="space-y-2">{coordinates.map((point, index) => <li key={index}><Link className="aa-link inline-flex items-center gap-2 text-sm" to="/" search={{ x: point.x, y: point.y, z: point.z, label }}><MapPin className="size-4" />{t('findMap')} <span className="text-xs tabular-nums text-muted-foreground">{Math.round(point.x)}, {Math.round(point.y)}</span>{point.source && <span className="text-xs text-muted-foreground">{point.source}</span>}</Link></li>)}</ul></section>
}
function Locations({ row, table }: { row: Entry; table: string }) {
 const { t } = useTranslation()
 const { data, error, retry } = useData<WorldPoint[]>(row.locations ? 'locations/' + table + '/' + row.id + '.json' : null)
 if (!row.locations) return null
 return <section><h2 className="mb-3 text-lg font-semibold">{t('locations')} <span className="text-sm text-muted-foreground">({row.locations})</span></h2>{!data ? <Status error={error} retry={retry} /> : <ul className="max-h-72 space-y-2 overflow-auto">{data.slice(0,100).map(point => <li key={point.id}><Link className="aa-link inline-flex items-center gap-2 text-sm" to="/" search={{ group: table, marker: point.id }}><MapPin className="size-4" />{t('findMap')} <span className="text-xs tabular-nums text-muted-foreground">{Math.round(point.x)}, {Math.round(point.y)}</span></Link></li>)}</ul>}</section>
}

function QuestSteps({ id, language }: { id: string; language: string }) {
 const { t } = useTranslation()
 const { rows, text } = useCatalog('QuestProgress', language)
 const steps = rows?.filter(row => String(row.fields.id) === id && text?.[row.id]?.progressdesc) ?? []
 if (!steps.length) return null
 return <section><h2 className="mb-3 text-lg font-semibold">{t('tables.Quest')}</h2><ol className="list-decimal space-y-3 pl-5">{steps.map(row => <li key={row.id}><RichText text={text![row.id].progressdesc!} /></li>)}</ol></section>
}
function GroupedEntries({ entries, tables }: { entries: unknown[]; tables: string[] }) {
 const { t } = useTranslation()
 const rows = entries.filter((entry): entry is Record<string, unknown> => entry !== null && typeof entry === 'object' && !Array.isArray(entry))
 const columns = [...new Set(rows.flatMap(row => Object.keys(row)))]
 return <section><h2 className="mb-3 text-lg font-semibold">{t('related')}</h2><div className="overflow-auto"><table className="aa-table"><thead><tr>{columns.map(column => <th key={column}>{t('fields.' + column, { defaultValue: column.replace(/^FK_/, '').replace(/([a-z])([A-Z])/g, '$1 $2') })}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index}>{columns.map(column => {
  const target = referenceTarget(column, tables)
  const ids = target ? referenceIds(row[column]) : []
  return <td key={column}>{target && ids.length ? ids.map(id => <span className="mr-2" key={id}><RecordLink table={target} id={id} /></span>) : typeof row[column] === 'object' ? JSON.stringify(row[column]) : String(row[column] ?? '')}</td>
 })}</tr>)}</tbody></table></div></section>
}
