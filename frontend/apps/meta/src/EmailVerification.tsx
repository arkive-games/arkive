import { useState } from 'react'
import { useAuth } from '@gamemap/auth'
import { Button } from '@gamemap/ui'
import { useTranslation } from 'react-i18next'

export function EmailVerification() {
  const {user, client, refresh} = useAuth()
  const {t} = useTranslation()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  if (!user || user.isVerified) return null
  const run = async (confirm: boolean) => {
    setBusy(true); setMessage('')
    try {
      if (!confirm) {
        await client.requestVerification(user.email)
        setMessage('requested')
      } else {
        await client.verify(code.trim())
        setCode('')
        await refresh({preserveOnError:true, expectedUserId:user.id})
      }
    } catch { setMessage('failed') }
    finally { setBusy(false) }
  }
  return <section className="user-panel grid gap-2">
    <h2>{t('emailVerify.title')}</h2>
    <div><Button type="button" disabled={busy} onClick={() => void run(false)}>{t('emailVerify.request')}</Button></div>
    <form className="flex flex-wrap items-end gap-2" onSubmit={event => {event.preventDefault();void run(true)}}>
      <label className="grid gap-1 text-sm">{t('emailVerify.code')}<input className="rounded-md border bg-background p-2" autoComplete="off" spellCheck={false} value={code} onChange={e=>setCode(e.target.value)} /></label>
      <Button type="submit" disabled={!code.trim() || busy}>{t('emailVerify.confirm')}</Button>
    </form>
    {message && <p role="status">{t('emailVerify.' + message)}</p>}
  </section>
}
