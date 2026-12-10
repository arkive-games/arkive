import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { TriangleAlert } from 'lucide-react'
import { useAuth } from '@gamemap/auth'
import { createSiteFeedback, result } from '@gamemap/api-core'
import { Button, Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from '@gamemap/ui'
import { plantEntryOf, type Section } from './data'
import { creatureById } from './creatures'
import { flowers } from './flowers'
import { specimenByRoute } from './specimens'

const types = ['grade', 'identity', 'details', 'image', 'other'] as const

export function EntryCorrection({
  section,
  id,
  name,
  variant = 'detail',
}: {
  section: Section
  id: string
  name: string
  variant?: 'detail' | 'card-corner' | 'slot-corner'
}) {
  const { t } = useTranslation()
  const auth = useAuth()
  const [type, setType] = useState<string>('details')
  const [description, setDescription] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const local = import.meta.env.DEV || ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
  const plantCategory = flowers.has(id)
    ? 'flowers'
    : specimenByRoute.get(id)?.kind ?? plantEntryOf(id)?.plant
  const category = section === 'creatures'
    ? creatureById.get(id)?.category
    : section === 'plants'
      ? plantCategory
      : undefined
  const categoryName = category ? t('kinds.' + category) : t('sections.' + section)
  const link = location.origin + location.pathname + '#' + section + '/' + encodeURIComponent(id)
  const context = [t('site'), categoryName, name, id, link].join(' · ')
  const prefix = [context, t('correction.' + type)].join('\n') + '\n'
  const ready = local || (auth.enabled && auth.status === 'authenticated' && !!auth.user)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const message = prefix + description.trim()
    if (!ready || lock.current || !description.trim() || message.length > 2000) return
    if (local) {
      setNotice('previewed')
      return
    }
    if (!auth.enabled || !auth.user || auth.status !== 'authenticated') return
    lock.current = true
    setBusy(true)
    setNotice('')
    try {
      const ticket = await result(createSiteFeedback({ client: auth.client.requestClient, throwOnError: true, body: { message } }))
      if (!ticket?.id) throw new Error('No feedback receipt')
      setNotice('sent')
      setDescription('')
    } catch {
      setNotice('failed')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  const ariaLabel = t('correction.entryAria', { name })

  return (
    <Dialog onOpenChange={open => { if (!open) setNotice('') }}>
      <DialogTrigger asChild>
        {variant === 'detail' ? (
          <Button
            type="button"
            variant="outline"
            data-testid="entry-correction"
            aria-label={ariaLabel}
          >
            <TriangleAlert aria-hidden />
            {t('correction.title')}
          </Button>
        ) : (
          <button
            type="button"
            className={variant === 'slot-corner' ? 'series-slot-report-btn' : 'handbook-art-report-btn'}
            data-testid={`entry-correction-${id}`}
            aria-label={ariaLabel}
            title={t('correction.title')}
            onClick={event => event.stopPropagation()}
            onPointerDown={event => event.stopPropagation()}
          >
            <TriangleAlert aria-hidden className="size-3.5" strokeWidth={2} />
          </button>
        )}
      </DialogTrigger>
      <DialogContent
        closeButtonProps={{ 'aria-label': t('dismiss') }}
        className="max-h-[90dvh] overflow-y-auto"
        onClick={event => event.stopPropagation()}
      >
        <DialogTitle>{t('correction.title')}</DialogTitle>
        <DialogDescription className="break-words [overflow-wrap:anywhere]">{context}</DialogDescription>
        <form onSubmit={submit} className="grid gap-3 text-sm">
          <label className="grid gap-1">
            {t('correction.type')}
            <select
              value={type}
              disabled={busy}
              onChange={e => { setType(e.target.value); setNotice('') }}
              className="rounded-md border bg-background p-2"
            >
              {types.map(key => <option key={key} value={key}>{t('correction.' + key)}</option>)}
            </select>
          </label>
          <label className="grid gap-1">
            {t('correction.description')}
            <textarea
              required
              rows={4}
              maxLength={Math.max(0, 2000 - prefix.length)}
              value={description}
              disabled={busy}
              onChange={e => { setDescription(e.target.value); setNotice('') }}
              className="rounded-md border bg-background p-2"
            />
          </label>
          <p className="text-muted-foreground">{t(local ? 'correction.local' : ready ? 'correction.privacy' : 'correction.login')}</p>
          <Button type="submit" disabled={!ready || busy || !description.trim()}>
            {t(local ? 'correction.preview' : 'correction.submit')}
          </Button>
          <p role="status">{notice && t('correction.' + notice)}</p>
        </form>
      </DialogContent>
    </Dialog>
  )
}
