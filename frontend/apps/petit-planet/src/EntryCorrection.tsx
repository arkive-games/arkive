import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Flag } from 'lucide-react'
import { useAuth } from '@gamemap/auth'
import { createSiteFeedback, result } from '@gamemap/api-core'
import { Button, Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from '@gamemap/ui'
import type { Section } from './data'
import { creatureById } from './creatures'
import { flowers } from './flowers'

const types = ['grade', 'identity', 'details', 'image', 'other'] as const

export function EntryCorrection({ section, id, name }: { section: Section; id: string; name: string }) {
  const { t } = useTranslation()
  const auth = useAuth()
  const [type, setType] = useState<string>('details')
  const [description, setDescription] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const local = import.meta.env.DEV || ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
  const category = section === 'creatures' ? creatureById.get(id)?.category : section === 'plants' && flowers.has(id) ? 'flowers' : undefined
  const categoryName = category ? t('kinds.' + category) : t('sections.' + section)
  const link = location.origin + location.pathname + '#' + section + '/' + encodeURIComponent(id)
  const context = [t('site'), categoryName, name, id, link].join(' · ')
  const prefix = [context, t('correction.' + type)].join('\n') + '\n'
  const ready = local || (auth.enabled && auth.status === 'authenticated' && !!auth.user)
  async function submit(event: FormEvent) {
    event.preventDefault()
    const message = prefix + description.trim()
    if (!ready || lock.current || !description.trim() || message.length > 2000) return
    if (local) { setNotice('previewed'); return }
    if (!auth.enabled || !auth.user || auth.status !== 'authenticated') return
    lock.current = true
    setBusy(true)
    setNotice('')
    try {
      const ticket = await result(createSiteFeedback({ client: auth.client.requestClient, throwOnError: true, body: { message } }))
      if (!ticket?.id) throw new Error('No feedback receipt')
      setNotice('sent')
      setDescription('')
    } catch { setNotice('failed') }
    finally { lock.current = false; setBusy(false) }
  }
  return <Dialog><DialogTrigger asChild><Button variant="outline" data-testid="entry-correction"><Flag aria-hidden />{t('correction.title')}</Button></DialogTrigger>
    <DialogContent closeButtonProps={{ 'aria-label': t('dismiss') }} className="max-h-[90dvh] overflow-y-auto">
      <DialogTitle>{t('correction.title')}</DialogTitle>
      <DialogDescription className="break-words [overflow-wrap:anywhere]">{context}</DialogDescription>
      <form onSubmit={submit} className="grid gap-3 text-sm">
        <label className="grid gap-1">{t('correction.type')}
          <select value={type} disabled={busy} onChange={e => { setType(e.target.value); setNotice('') }} className="rounded-md border bg-background p-2">
            {types.map(key => <option key={key} value={key}>{t('correction.' + key)}</option>)}
          </select></label>
        <label className="grid gap-1">{t('correction.description')}
          <textarea required rows={4} maxLength={Math.max(0, 2000 - prefix.length)} value={description} disabled={busy}
            onChange={e => { setDescription(e.target.value); setNotice('') }} className="rounded-md border bg-background p-2" /></label>
        <p className="text-muted-foreground">{t(local ? 'correction.local' : ready ? 'correction.privacy' : 'correction.login')}</p>
        <Button type="submit" disabled={!ready || busy || !description.trim()}>{t(local ? 'correction.preview' : 'correction.submit')}</Button>
        <p role="status">{notice && t('correction.' + notice)}</p>
      </form>
    </DialogContent></Dialog>
}
