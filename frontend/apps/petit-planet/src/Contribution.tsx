import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ImagePlus } from 'lucide-react'
import { Button, Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger, Input } from '@gamemap/ui'
import { accessDraft, deleteSectionDraft, loadSectionDraft, type Draft } from './draftStore'
import type { DraftSection, Section } from './data'

type Props = { section: Section; categories: readonly string[]; current: string; entries: {id:string; title:string}[] }
const field = 'w-full min-w-0 rounded-md border border-border bg-background px-3 py-2 text-sm'
function Form({ section, categories, current, entries }: Props) {
  const { t } = useTranslation()
  const [category, setCategory] = useState(current || categories[0])
  const [target, setTarget] = useState('')
  const [name, setName] = useState('')
  const [obtain, setObtain] = useState('')
  const [image, setImage] = useState<Blob>()
  const selection = useRef(0)
  const [preview, setPreview] = useState('')
  const [message, setMessage] = useState('')
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loadedSource, setLoadedSource] = useState<DraftSection | undefined>()
  useEffect(() => {
    let active = true
    loadSectionDraft(section).then(d => {
      if (active && d) {
        setLoadedSource(d.section)
        setCategory(categories.includes(d.category) ? d.category : (current || categories[0]))
        setTarget(entries.some(x => x.id === d.target) ? d.target : '')
        setName(d.name); setObtain(d.obtain); setImage(d.image)
      }
    }).catch(() => { if(active) setMessage('saveError') }).finally(() => { if(active) setReady(true) })
    return () => { active = false }
  }, [section, categories, current, entries])
  useEffect(() => {
    if (!image) { setPreview(''); return }
    const url = URL.createObjectURL(image)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [image])
  async function choose(file?: File) {
    const request = ++selection.current
    setMessage(''); setImage(undefined)
    if (!file) return
    try {
      if (!['image/png','image/jpeg','image/gif','image/webp'].includes(file.type) || file.size > 4 * 1024 * 1024) throw Error()
      const bitmap = await createImageBitmap(file)
      const valid = bitmap.width <= 3000 && bitmap.height <= 3000
      bitmap.close()
      if (!valid) throw Error()
      if (selection.current === request) setImage(file)
    } catch { if (selection.current === request) setMessage('badImage') }
  }
  async function persist(d: Draft | 'delete') {
    setSaving(true)
    try {
      if (d === 'delete') {
        await deleteSectionDraft(section, loadedSource)
        setLoadedSource(undefined)
        setName('');setTarget('');setImage(undefined);setObtain('');setMessage('')
      } else {
        await accessDraft(section, d)
        if (loadedSource && loadedSource !== section) await accessDraft(loadedSource, 'delete')
        setLoadedSource(section)
        setMessage('savedDraft')
      }
    } catch { setMessage('saveError') }
    finally { setSaving(false) }
  }
  return <form onSubmit={e => { e.preventDefault(); if(image && name.trim()) void persist({section,category,target,name:name.trim(),obtain,image}) }}>
    <fieldset disabled={!ready || saving} className="grid min-w-0 gap-3 text-sm" onChange={() => setMessage('')}>
      <label>{t('category')}<select className={field} value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(k=><option key={k} value={k}>{t('kinds.'+k)}</option>)}</select></label>
      <label>{t('target')}<select className={field} value={target} onChange={e=>{setTarget(e.target.value);setName(entries.find(x=>x.id===e.target.value)?.title ?? '')}}>
        <option value="">{t('newEntry')}</option>{entries.map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
      <label>{t('entryName')}<Input required maxLength={120} value={name} onChange={e=>setName(e.target.value)} /></label>
      <label className="grid gap-1">{t('imageFile')}<span className={field+' relative cursor-pointer focus-within:ring-2 focus-within:ring-ring'}>{t('chooseImage')}
        <input className="absolute inset-0 h-full w-full cursor-pointer opacity-0" type="file" accept="image/png,image/webp,image/jpeg,image/gif" onChange={e=>void choose(e.target.files?.[0])}/></span></label>
      {preview && <img className="h-20 max-w-full object-contain" src={preview} alt={name} />}
      <label>{t('obtain')}<textarea className={field} maxLength={1000} value={obtain} onChange={e=>setObtain(e.target.value)} /></label>
      <div className="flex flex-wrap gap-2"><Button disabled={!image || !name.trim()} type="submit">{t('saveDraft')}</Button>
        <Button variant="outline" type="button" onClick={()=>void persist('delete')}>{t('discard')}</Button></div>
    </fieldset>{message && <p role="status" className="mt-2 text-sm">{t(message)}</p>}
  </form>
}

export function Contribution(props: Props) {
  const {t} = useTranslation()
  return <Dialog><DialogTrigger asChild><button type="button" className="group flex h-full min-h-28 w-full items-center justify-center gap-2.5 rounded-[var(--arkive-radius-media)] border border-dashed border-[color-mix(in_srgb,var(--section-ink,var(--foreground))_28%,var(--border))] bg-card/70 px-4 py-3 text-sm font-medium text-muted-foreground transition-colors hover:border-[color-mix(in_srgb,var(--section-ink,var(--primary))_65%,var(--border))] hover:bg-[color-mix(in_srgb,var(--section-ink,var(--arkive-filter-active))_7%,var(--card))] hover:text-foreground focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring">
    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground transition-colors group-hover:bg-[color-mix(in_srgb,var(--section-ink,var(--arkive-filter-active))_15%,var(--background))] group-hover:text-[color-mix(in_srgb,var(--section-ink,var(--arkive-nav-active))_80%,var(--foreground))]"><ImagePlus className="size-4" aria-hidden /></span>
    <span>{t('addDraft')}</span></button></DialogTrigger>
    <DialogContent closeButtonProps={{ 'aria-label': t('dismiss') }} className="max-h-[90dvh] overflow-y-auto"><DialogTitle>{t('addDraft')}</DialogTitle>
      <DialogDescription>{t('privateDraft')}</DialogDescription><Form {...props} /></DialogContent>
  </Dialog>
}
