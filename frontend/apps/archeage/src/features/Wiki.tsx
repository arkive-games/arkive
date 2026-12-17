import { useDeferredValue, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ArrowRight, BookOpen, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { Page, Status } from '../components/Shell'
import { EntryIcon } from '../components/Record'
import { enumLabel, plain, useCatalog, useData, type Manifest } from '../lib/data'
export function WikiHome() {
 const { t } = useTranslation()
 const { data, error, retry } = useData<Manifest>('manifest.json')
 const [query, setQuery] = useState('')
 const tables = data?.tables.filter(row => row.count && (row.id + t('tables.' + row.id, { defaultValue: row.id })).toLocaleLowerCase().includes(query.toLocaleLowerCase()))
 return <Page title={'ArcheAge Chronicles / ' + t('wiki')}>
 {!data ? <Status error={error} retry={retry} /> : <>
 <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-muted-foreground">{data.tables.length.toLocaleString()} / {t('database')}</span><label className="relative"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><input className="aa-input pl-9" aria-label={t('search')} placeholder={t('search')} value={query} onChange={e => setQuery(e.target.value)} /></label></div>
 <div className="grid grid-cols-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-3">{tables?.filter(row => row.primary && row.publicCount > 0).map(row => <Link key={row.id} to="/wiki/$table" params={{ table: row.id }} className="flex items-center gap-4 border-b border-border py-5 hover:bg-muted/40"><BookOpen className="size-5 text-primary" /><span className="min-w-0 flex-1 font-semibold">{t('tables.' + row.id, { defaultValue: row.id })}</span><span className="text-sm tabular-nums text-muted-foreground">{row.publicCount.toLocaleString()}</span><ArrowRight className="size-4" /></Link>)}</div>
 <details className="mt-10" open={query ? true : undefined}><summary className="cursor-pointer text-lg font-semibold">{t('database')}</summary><div className="mt-4 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">{tables?.map(row => <Link key={row.id} to="/wiki/$table" params={{ table: row.id }} className="flex justify-between gap-4 border-b border-border py-2 text-sm hover:text-primary"><span className="break-all">{t('tables.' + row.id, { defaultValue: row.id })}</span><span className="text-muted-foreground">{row.count.toLocaleString()}</span></Link>)}</div></details>
 </>}
 </Page>
}
export function CatalogPage() {
 const { table = '' } = useParams({ strict: false })
 const { data, error, retry } = useData<Manifest>('manifest.json')
 const { t } = useTranslation()
 if (!data) return <Page title={t('wiki')}><Status error={error} retry={retry} /></Page>
 if (!data.tables.some(row => row.id === table)) return <Page title={t('wiki')}><p>{t('notFound')}</p><Link className="aa-link" to="/wiki">{t('back')}</Link></Page>
 return <Catalog key={table} table={table} manifest={data} />
}
function Catalog({ table, manifest }: { table: string; manifest: Manifest }) {
 const { t, i18n } = useTranslation()
 const language = i18n.resolvedLanguage ?? 'en-US'
 const { rows, text, error, retry } = useCatalog(table, language)
 const { data: labels } = useData<Record<string, string>>('locales/' + language + '/labels.json')
 const search = useSearch({ strict: false })
 const navigate = useNavigate()
 const q = search.q ?? ''
 const query = useDeferredValue(q.toLocaleLowerCase(language))
 const meta = manifest.tables.find(r => r.id === table)!
 const internal = search.internal || meta.publicCount === 0
 const category = search.category ?? ''
 const page = search.page ?? 1
 const update = (patch: Record<string, unknown>) => void navigate({ to: '/wiki/$table', params: { table }, search: { ...search, page: 1, ...patch }, replace: true })
 const categories = useMemo(() => [...new Set((rows ?? []).filter(r => internal || r.public).map(r => String(r.fields.category ?? r.fields.type ?? r.fields.expertiseType ?? '')).filter(Boolean))].sort(), [rows, internal])
 const filtered = useMemo(() => (rows ?? []).filter(row => (internal || row.public) && (!category || String(row.fields.category ?? row.fields.type ?? row.fields.expertiseType ?? '') === category) && (!query || (plain(text?.[row.id]?.name ?? '') + ' ' + row.id + ' ' + plain(text?.[row.id]?.desc ?? '')).toLocaleLowerCase(language).includes(query))), [rows, text, internal, category, query, language])
 const pages = Math.max(1, Math.ceil(filtered.length / 48))
 const current = Math.min(page, pages)
 const title = t('tables.' + table, { defaultValue: table })
 const toolbar = <div className="space-y-3 py-3"><Link to="/wiki" className="inline-flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="size-4" />{t('wiki')}</Link><div className="flex flex-wrap items-center gap-3"><label className="relative min-w-48 flex-1"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><input type="search" className="aa-input w-full pl-9" aria-label={t('search')} placeholder={t('search')} value={q} onChange={e => update({ q: e.target.value || undefined })} /></label>{categories.length > 1 && <select className="aa-input max-w-full" aria-label={t('category')} value={category} onChange={e => update({ category: e.target.value || undefined })}><option value="">{t('all')}</option>{categories.map(c => <option key={c} value={c}>{enumLabel(labels, c)}</option>)}</select>}<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={internal} disabled={meta.publicCount === 0} onChange={e => update({ internal: e.target.checked || undefined })} />{t('internal')}</label></div></div>
 return <Page title={title} toolbar={toolbar} resultsKey={table + current + category + query}>
 {!rows || !text ? <Status error={error} retry={retry} /> : <>
 <div className="mb-4 flex items-center justify-between gap-4"><h1 className="text-xl font-semibold md:hidden">{title}</h1><p className="text-sm text-muted-foreground">{t('count', { count: filtered.length })}</p></div>
 {filtered.length === 0 && <p className="py-12 text-center text-muted-foreground">{t('noResults')}</p>}
 <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 xl:grid-cols-3">{filtered.slice((current - 1) * 48, current * 48).map(row => <Link key={row.id} to="/wiki/$table/$id" params={{ table, id: row.id }} className="flex min-w-0 items-center gap-3 border-b border-border py-4 hover:bg-muted/50"><EntryIcon icon={row.icon} /><div className="min-w-0 flex-1"><h2 className="break-words text-sm font-semibold">{plain(text[row.id]?.name ?? table + ' #' + row.id)}</h2><p className="mt-1 text-xs text-muted-foreground">{[row.fields.grade ? enumLabel(labels, row.fields.grade) : '', row.fields.level ? t('level') + ' ' + row.fields.level : '', row.fields.category ? enumLabel(labels, row.fields.category) : ''].filter(Boolean).join(' / ') || '#' + row.id}</p></div><ChevronRight className="size-4 shrink-0 text-muted-foreground" /></Link>)}</div>
 <nav aria-label={t('catalog')} className="mt-6 flex items-center justify-center gap-4"><button className="aa-button" disabled={current <= 1} onClick={() => update({ page: current - 1 })} aria-label={t('previous')} title={t('previous')}><ChevronLeft className="size-4" /></button><span className="text-sm tabular-nums">{current} / {pages}</span><button className="aa-button" disabled={current >= pages} onClick={() => update({ page: current + 1 })} aria-label={t('next')} title={t('next')}><ChevronRight className="size-4" /></button></nav>
 </>}
 </Page>
}
