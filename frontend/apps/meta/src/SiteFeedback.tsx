import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@gamemap/auth'
import { Button } from '@gamemap/ui'
import { createSiteFeedback, listMySiteFeedback, listSiteFeedbackQueue, resolveSiteFeedback, result, type ApiClient, type FeedbackPage } from '@gamemap/api-core'

export function SiteFeedback() {
  const auth = useAuth()
  const { t } = useTranslation()
  if (!auth.enabled) return null
  if (!auth.user || auth.status !== 'authenticated') return <p className="text-sm text-muted-foreground">{t('siteFeedback.login')}</p>
  return <FeedbackWorkspace key={auth.user.id + String(auth.user.isSuperuser)} client={auth.client.requestClient} admin={auth.user.isSuperuser} />
}

function FeedbackWorkspace({ client, admin }: { client: ApiClient['client']; admin: boolean }) {
  const { t, i18n } = useTranslation()
  const [message, setMessage] = useState('')
  const [view, setView] = useState<'mine' | 'open' | 'resolved'>('mine')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [data, setData] = useState<FeedbackPage | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  useEffect(() => {
    let active = true
    const query = view === 'mine' ? listMySiteFeedback({ client, throwOnError: true, query: { page } })
      : listSiteFeedbackQueue({ client, throwOnError: true, query: { page, status: view } })
    void result(query).then(value => { if (active) setData(value) }, () => { if (active) setLoadError(true) })
    return () => { active = false }
  }, [client, view, page, revision])
  function refresh(next = view, number = page) {
    setData(null); setLoadError(false); setView(next); setPage(number); setRevision(value => value + 1)
  }
  async function write(id?: string) {
    if (lock.current || (!id && !message.trim())) return
    lock.current = true; setBusy(true); setNotice('')
    try {
      if (id) await result(resolveSiteFeedback({ client, throwOnError: true, path: { id } }))
      else {
        await result(createSiteFeedback({ client, throwOnError: true, body: { message: message.trim() } }))
        setMessage('')
      }
      setNotice(id ? 'handled' : 'sent')
      refresh(id ? view : 'mine', 1)
    } catch { setNotice('failed') }
    finally { lock.current = false; setBusy(false) }
  }
  return <section className="grid gap-3 text-sm">
    <h3 className="font-semibold">{t('siteFeedback.title')}</h3>
    <form className="grid gap-2" onSubmit={e => { e.preventDefault(); void write() }}>
      <label className="grid gap-1">{t('siteFeedback.message')}
        <textarea className="rounded-md border bg-background p-2" required rows={3} maxLength={2000} disabled={busy} value={message} onChange={e => setMessage(e.target.value)} />
      </label>
      <Button className="justify-self-start" disabled={busy || !message.trim()}>{t('siteFeedback.submit')}</Button>
    </form>
    {notice && <p role={notice === 'failed' ? 'alert' : 'status'}>{t('siteFeedback.' + notice)}</p>}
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
          {admin && view === 'open' && <Button size="sm" variant="outline" disabled={busy} onClick={() => void write(item.id)}>{t('siteFeedback.resolve')}</Button>}
        </li>)}</ul>
        {(page > 1 || data.hasMore) && <div className="flex gap-2"><Button disabled={busy || page === 1} onClick={() => refresh(view, page - 1)}>{t('siteFeedback.prev')}</Button><Button disabled={busy || !data.hasMore} onClick={() => refresh(view, page + 1)}>{t('siteFeedback.next')}</Button></div>}
      </>}
  </section>
}
