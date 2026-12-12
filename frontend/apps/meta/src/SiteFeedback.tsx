import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@gamemap/auth'
import { Button } from '@gamemap/ui'
import { createSiteFeedback, listMySiteFeedback, listSiteFeedbackQueue, resolveSiteFeedback, result, type ApiClient, type FeedbackTicket, type FeedbackPage } from '@gamemap/api-core'

// Keep private drafts in this page only, across dialog and account changes.
const drafts = new Map<string, { message: string; uncertain: boolean }>()

const ticketId = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i
const timestamp = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i

function isTicket(value: unknown): value is FeedbackTicket {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const { id, message, status, createdAt } = value as Partial<FeedbackTicket>
  if (typeof createdAt !== 'string') return false
  const date = timestamp.exec(createdAt)?.[1]
  // Date.parse alone accepts numbers and rolls invalid dates into the next month.
  return typeof id === 'string' && ticketId.test(id)
    && typeof message === 'string' && !!message.trim() && Array.from(message).length <= 2000
    && (status === 'open' || status === 'resolved')
    && !!date && Number.isFinite(Date.parse(createdAt)) && new Date(date).toISOString().startsWith(date)
}

export function SiteFeedback() {
  const auth = useAuth()
  const { t } = useTranslation()
  if (!auth.enabled) return null
  if (!auth.user || auth.status !== 'authenticated') return <p className="text-sm text-muted-foreground">{t('siteFeedback.login')}</p>
  return <FeedbackWorkspace key={auth.user.id + String(auth.user.isSuperuser)} owner={auth.user.id} client={auth.client.requestClient} admin={auth.user.isSuperuser} />
}

function FeedbackWorkspace({ owner, client, admin }: { owner: string; client: ApiClient['client']; admin: boolean }) {
  const { t, i18n } = useTranslation()
  const [message, setMessage] = useState(() => drafts.get(owner)?.message ?? '')
  const [view, setView] = useState<'mine' | 'open' | 'resolved'>('mine')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [data, setData] = useState<FeedbackPage | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [notice, setNotice] = useState(() => drafts.get(owner)?.uncertain ? 'uncertain' : '')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    let active = true
    const query = view === 'mine' ? listMySiteFeedback({ client, throwOnError: true, query: { page } })
      : listSiteFeedbackQueue({ client, throwOnError: true, query: { page, status: view } })
    void result(query).then(value => {
      if (!active) return
      if (typeof value?.hasMore !== 'boolean' || (value.items !== null && (!Array.isArray(value.items) || !value.items.every(isTicket)))) {
        setLoadError(true)
      } else setData(value)
    }, () => { if (active) setLoadError(true) })
    return () => { active = false }
  }, [client, view, page, revision])
  function refresh(next = view, number = page) {
    setData(null); setLoadError(false); setView(next); setPage(number); setRevision(value => value + 1)
  }
  function edit(value: string) {
    if (value) drafts.set(owner, { message: value, uncertain: false })
    else drafts.delete(owner)
    setMessage(value)
    setNotice('')
  }
  async function write(item?: FeedbackTicket) {
    const text = message.trim()
    if (pending.current || (!item && !text)) return
    const request = new AbortController()
    pending.current = request
    setBusy(true)
    setNotice('')
    // Closing a dialog can cancel the response but cannot undo the POST.
    if (!item) drafts.set(owner, { message, uncertain: true })
    const options = { client, throwOnError: true, signal: request.signal, timeout: 30_000 } as const
    try {
      const receipt = item
        ? await result(resolveSiteFeedback({ ...options, path: { id: item.id } }))
        : await result(createSiteFeedback({ ...options, body: { message: text } }))
      if (request.signal.aborted) return
      if (!isTicket(receipt) || (item
        ? receipt.status !== 'resolved' || receipt.id !== item.id || receipt.message !== item.message
        : receipt.status !== 'open' || receipt.message !== text)) {
        setNotice(item ? 'failed' : 'uncertain')
        return
      }
      if (!item) edit('')
      setNotice(item ? 'handled' : 'sent')
      refresh(item ? view : 'mine', 1)
    } catch (error) {
      if (request.signal.aborted) return
      const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined
      if (item) setNotice('failed')
      else if (status === 401 || status === 404 || status === 422 || status === 429) {
        drafts.set(owner, { message, uncertain: false })
        setNotice(String(status))
      } else setNotice('uncertain')
    } finally {
      pending.current = null
      setBusy(false)
    }
  }
  return <section className="grid gap-3 text-sm">
    <h3 className="font-semibold">{t('siteFeedback.title')}</h3>
    <form className="grid gap-2" onSubmit={e => { e.preventDefault(); void write() }}>
      <label className="grid gap-1">{t('siteFeedback.message')}
        <textarea className="rounded-md border bg-background p-2" required rows={3} maxLength={2000} disabled={busy} value={message} onChange={e => edit(e.target.value)} />
      </label>
      <Button className="justify-self-start" disabled={busy || !message.trim()}>{t('siteFeedback.submit')}</Button>
    </form>
    {notice && <p role={notice === 'sent' || notice === 'handled' ? 'status' : 'alert'}>{t('siteFeedback.' + notice)}</p>}
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label={t('siteFeedback.list')} className="rounded-md border bg-background p-2" disabled={busy} value={view} onChange={e => refresh(e.target.value as typeof view, 1)}>
        <option value="mine">{t('siteFeedback.mine')}</option>
        {admin && <><option value="open">{t('siteFeedback.queue')}</option><option value="resolved">{t('siteFeedback.archive')}</option></>}
      </select>
      <Button variant="ghost" disabled={busy} onClick={() => refresh()}>{t('siteFeedback.refresh')}</Button>
    </div>
    {loadError ? <p role="alert">{t('siteFeedback.loadFailed')}</p> : !data ? <p role="status">{t('forum.loading')}</p>
      : <>{!data.items?.length && <p>{t('siteFeedback.empty')}</p>}
        <ul className="divide-y">{data.items?.map(item => <li key={item.id} className="space-y-1 py-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString(i18n.language)}</time><span>{t('siteFeedback.' + item.status)}</span></div>
          <p className="whitespace-pre-wrap break-words">{item.message}</p>
          {admin && view === 'open' && <Button size="sm" variant="outline" disabled={busy} onClick={() => void write(item)}>{t('siteFeedback.resolve')}</Button>}
        </li>)}</ul>
        {(page > 1 || data.hasMore) && <div className="flex gap-2"><Button disabled={busy || page === 1} onClick={() => refresh(view, page - 1)}>{t('siteFeedback.prev')}</Button><Button disabled={busy || !data.hasMore} onClick={() => refresh(view, page + 1)}>{t('siteFeedback.next')}</Button></div>}
      </>}
  </section>
}
