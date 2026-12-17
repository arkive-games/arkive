import { Fragment, useMemo } from 'react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Package } from 'lucide-react'
import { iconUrl, plain, useData, type Entry, type Manifest, type Text } from '../lib/data'
export function EntryIcon({ icon, large = false }: { icon?: string; large?: boolean }) {
 return <span className={large ? 'flex size-24 shrink-0 items-center justify-center bg-muted rounded-md' : 'flex size-12 shrink-0 items-center justify-center bg-muted rounded'}>{icon ? <img className={large ? 'size-20 object-contain' : 'aa-icon'} src={iconUrl(icon)} alt="" loading="lazy" onError={e => { e.currentTarget.style.visibility = 'hidden' }} /> : <Package className={large ? 'size-10 text-muted-foreground' : 'size-5 text-muted-foreground'} />}</span>
}
export function RecordLink({ table, id, count }: { table: string; id: string | number; count?: number }) {
 const { i18n } = useTranslation()
 const { data: manifest } = useData<Manifest>('manifest.json')
 const exists = manifest?.tables.some(t => t.id === table)
 const { data: rows } = useData<Entry[]>(exists ? 'wiki/' + table + '.json' : null)
 const { data } = useData<Record<string, Text>>(exists ? 'locales/' + (i18n.resolvedLanguage ?? 'en-US') + '/' + table + '.json' : null)
 const row = rows?.find(r => r.id === String(id) || (table === 'Zone' && r.fields.zoneKey === id))
 const name = row ? data?.[row.id]?.name : undefined
 if (!row) return <span>{count !== undefined ? count + ' \u00d7 ' : ''}{table + ' #' + id}</span>
 return <Link className="aa-link" to="/wiki/$table/$id" params={{ table, id: row.id }}>{count !== undefined && <span className="tabular-nums">{count} × </span>}{name ? plain(name) : table + ' #' + id}</Link>
}
// The client's rich text is parsed into React nodes; game strings never become HTML.
export function RichText({ text }: { text: string }) {
 const pieces = useMemo(() => text.split(/(<Ref\b[^>]*\/>)/gi), [text])
 return <div className="aa-rich">{pieces.map((piece, i) => {
  const table = /table=['"]([A-Za-z0-9_]+)['"]/i.exec(piece)?.[1]
  const id = /id=['"]([0-9]+)['"]/i.exec(piece)?.[1]
  return <Fragment key={i}>{piece.startsWith('<Ref') && table && id ? <RecordLink table={table} id={id} /> : plain(piece)}</Fragment>
 })}</div>
}
