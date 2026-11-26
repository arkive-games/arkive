import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IconDots, IconFlag } from '@tabler/icons-react'
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@gamemap/ui'
import { reportForumContent, result, type ApiClient, type ReportBody } from '@gamemap/api-core'

type Target = { postNo: number; commentId?: never } | { commentId: string; postNo?: never }
const reasons = ['spam', 'abuse', 'offtopic', 'illegal', 'other'] as const

export function ForumReportAction({ client, target, signedIn, onAuthRequired }: {
  client: ApiClient['client'] | null
  target: Target
  signedIn: boolean
  onAuthRequired: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<ReportBody['reason'] | ''>('')
  const [detail, setDetail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'failed' | 'sent'>('idle')
  const trigger = useRef<HTMLButtonElement>(null)
  const busy = useRef(false)
  const opening = useRef(false)
  const title = t(target.postNo !== undefined ? 'forum.report.post' : 'forum.report.comment')
  const submit = async () => {
    if (!reason || busy.current) return
    busy.current = true
    setState('sending')
    try {
      if (!client) throw new Error('Forum API unavailable')
      await result(reportForumContent({ client, throwOnError: true, body: { ...target, reason, detail: detail.trim() || undefined } }))
      setState('sent')
    } catch {
      setState('failed')
    } finally {
      busy.current = false
    }
  }
  const sending = state === 'sending'
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><button ref={trigger} type="button" className="forum-report-trigger" title={t('forum.report.more')} aria-label={t('forum.report.more')}><IconDots className="size-5" aria-hidden="true" /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" onCloseAutoFocus={event => { if (opening.current) event.preventDefault(); opening.current = false }}>
        <DropdownMenuItem onSelect={() => {
          opening.current = true
          if (!signedIn) { onAuthRequired(); return }
          setReason(''); setDetail(''); setState('idle'); setOpen(true)
        }}><IconFlag aria-hidden="true" />{title}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <Dialog open={open} onOpenChange={next => { if (!busy.current) setOpen(next) }}>
      {open && <DialogContent size="sm" showCloseButton={false} onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus() }}>
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{t(state === 'sent' ? 'forum.report.sent' : 'forum.report.hint')}</DialogDescription></DialogHeader>
        {state === 'sent' ? <DialogFooter><Button onClick={() => setOpen(false)}>{t('forum.report.done')}</Button></DialogFooter> :
          <form className="grid gap-4" onSubmit={event => { event.preventDefault(); void submit() }}>
            <label className="grid gap-1 text-sm">{t('forum.report.reason')}
              <select required className="rounded-md border bg-background p-2" disabled={sending} value={reason} onChange={event => setReason(event.target.value as ReportBody['reason'])}>
                <option value="" disabled>{t('forum.report.choose')}</option>
                {reasons.map(key => <option key={key} value={key}>{t(`forum.report.${key}`)}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm">{t('forum.report.detail')}<textarea className="rounded-md border bg-background p-2" rows={3} maxLength={2000} disabled={sending} value={detail} onChange={event => setDetail(event.target.value)} /></label>
            {state === 'failed' && <p className="text-sm text-destructive" role="alert">{t('forum.report.failed')}</p>}
            <DialogFooter><Button type="button" variant="outline" disabled={sending} onClick={() => setOpen(false)}>{t('forum.composer.cancel')}</Button><Button type="submit" disabled={!reason || sending}>{t(sending ? 'forum.detailExtra.sending' : 'forum.report.submit')}</Button></DialogFooter>
          </form>}
      </DialogContent>}
    </Dialog>
  </>
}
