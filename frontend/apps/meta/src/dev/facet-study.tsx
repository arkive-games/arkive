import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CatalogFacetMenu } from '@gamemap/ui'
import { ArrowUpRight, Check, ListFilter, Moon, RotateCcw, Search, Sun } from 'lucide-react'
import { FEATURES, featureHref, localize } from '../featureCatalog'
import { GAME_LOGOS, VISIBLE_SITES } from '../sites'
import i18n from '../i18n'
import strings from './locales/facet-study.json'
import '../index.css'
import './facet-study.css'

const shapes = ['A', 'B', 'C'] as const
type Shape = typeof shapes[number]
type Field = 'games' | 'entries'
const params = new URLSearchParams(location.search)
const lang = params.get('lng') === 'en-US' ? 'en-US' : 'zh-CN'
const dark = params.get('theme') === 'dark'
const c = strings[lang]
const siteName = i18n.getFixedT(lang)
const records = FEATURES.flatMap(f => {
  const site = VISIBLE_SITES.find(s => s.id === f.gameId)
  const href = featureHref(f, site)
  return site && href && f.kind !== 'map' && f.path !== '/' ? [{ feature:f, site, href, name:localize(f.name, lang) }] : []
})
type RecordItem = typeof records[number]
const fields: Field[] = ['games','entries']
const keyOf = (r: RecordItem, field:Field) => field === 'games' ? r.site.id : r.name
const labelOf = (r:RecordItem, field:Field) => field === 'games' ? siteName(r.site.nameKey) : r.name
type Selection = Record<Field, string[]>
const empty: Selection = {games:[], entries:[]}
const matches = (r:RecordItem, field:Field, s:Selection) => !s[field].length || s[field].includes(keyOf(r, field))
function url(changes: Record<string,string>) {
  const href = new URL(location.href)
  for (const [k,v] of Object.entries(changes)) href.searchParams.set(k,v)
  return href.href
}
document.documentElement.lang = lang
document.documentElement.classList.toggle('dark', dark)
document.title = c.title

function Sample({ shape }: { shape:Shape }) {
  const [opened, setOpened] = useState<Field | null>('games')
  const [selection, setSelection] = useState<Selection>(empty)
  const [search, setSearch] = useState('')
  const results = records.filter(r => fields.every(f => matches(r,f,selection)))
  function toggle(f:Field, key:string) {
    setSelection(s => ({...s,[f]:s[f].includes(key) ? s[f].filter(k => k !== key) : [...s[f], key]}))
  }
  return <main className="fs-sample" data-shape={shape}>
    <div className="fs-stage"><div className="fs-track">
      {fields.map(field => {
        const other = field === 'games' ? 'entries' : 'games'
        const options = new Map<string,{label:string,count:number}>()
        for (const r of records) {
          const key = keyOf(r,field)
          const option = options.get(key) ?? {label:labelOf(r,field),count:0}
          if (matches(r,other,selection)) option.count++
          options.set(key,option)
        }
        const visible = [...options].filter(([key,v]) => (v.count || selection[field].includes(key)) &&
          (shape !== 'C' || v.label.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())))
        return <CatalogFacetMenu key={field} testId={'study-'+field} label={c[field]} count={selection[field].length}
          open={opened === field} restoreFocus={opened === field || !opened}
          onOpenChange={next => { setOpened(current => next ? field : current === field ? null : current); if (next && opened !== field) setSearch('') }}
          contentClassName={'fs-menu fs-'+shape}>
          <div className="fs-cap"><strong>{c[field]}</strong><span>{selection[field].length ? c.selected+' '+selection[field].length : c.all}</span></div>
          {shape === 'C' && <label className="fs-search"><Search aria-hidden="true"/><input value={search} onChange={e=>setSearch(e.target.value)} aria-label={c.search} placeholder={c.search}/></label>}
          <div className="fs-options" role="group" aria-label={c[field]}>
            {visible.map(([key,v]) => <button key={key} type="button" aria-pressed={selection[field].includes(key)} onClick={()=>toggle(field,key)}>
              {shape !== 'A' && <span className="fs-tick" aria-hidden="true"><Check/></span>}
              <span>{v.label}</span><small>{v.count}</small>
            </button>)}
            {!visible.length && <p role="status">{c.empty}</p>}
          </div>
        </CatalogFacetMenu>
      })}
    </div></div>
    <section className="fs-results">
      <header><h2>{c.results} <output aria-live="polite">{results.length}</output></h2>
        <button disabled={!selection.games.length && !selection.entries.length} onClick={()=>{setSelection(empty);setSearch('')}}><RotateCcw/>{c.clear}</button>
      </header>
      <ul>{results.map(r=><li key={r.feature.id}><a href={r.href} target="_blank" rel="noreferrer">
        <img src={r.site.icon ?? GAME_LOGOS[r.site.id]} alt=""/><span>{r.name}</span><ArrowUpRight/>
      </a></li>)}</ul>
    </section>
  </main>
}

function Comparison() {
  return <main className="fs-compare">
    <header className="fs-head"><h1><ListFilter/>{c.title}</h1><nav>
      <a href={url({lng:lang === 'en-US' ? 'zh-CN':'en-US'})}>{c.language}</a>
      <a href={url({theme:dark?'light':'dark'})}>{dark?<Sun/>:<Moon/>}{dark?c.light:c.dark}</a>
    </nav></header>
    <div className="fs-columns">{shapes.map(shape=><section key={shape}>
      <header><h2><span>{shape}</span>{c.names[shape]}</h2>
        <a href={url({sample:shape})} aria-label={c.open+' · '+c.names[shape]} title={c.open}><ArrowUpRight/></a>
      </header>
      <iframe src={url({sample:shape})} title={c.names[shape]}/>
    </section>)}</div>
  </main>
}
const shape = shapes.find(v => v === params.get('sample'))
createRoot(document.getElementById('root')!).render(shape ? <Sample shape={shape}/> : <Comparison/>)
