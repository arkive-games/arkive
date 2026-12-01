import { useEffect, useState } from 'react'
import { useAuth } from '@gamemap/auth'
import { Button } from '@gamemap/ui'
import { useTranslation } from 'react-i18next'

export function EmailVerification() {
  const {user, client, refresh} = useAuth()
  const {t} = useTranslation()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [seconds, setSeconds] = useState(0)
  const [resendAt, setResendAt] = useState(0)
  useEffect(() => {
    if (!resendAt) return
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000))
      setSeconds(remaining)
      if (!remaining) window.clearInterval(timer)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [resendAt])
  if (!user) return null
  if (message === 'verified') return <p role="status">{t('emailVerify.verified')}</p>
  if (user.isVerified) return null
  const run = async (confirm: boolean) => {
    setBusy(true); setMessage('')
    try {
      if (!confirm) {
        await client.requestVerification(user.email)
        setSeconds(60)
        setResendAt(Date.now() + 60_000)
        setMessage('requested')
      } else {
        await client.verify(code.trim())
        setMessage('verified')
        setCode('')
        await refresh({preserveOnError:true, expectedUserId:user.id})
      }
    } catch { setMessage('failed') }
    finally { setBusy(false) }
  }
  return <section className="user-panel grid gap-2">
    <h2>{t('emailVerify.title')}</h2>
    <div><Button type="button" disabled={busy || seconds > 0} onClick={() => void run(false)}>
      {seconds > 0 ? t('emailVerify.resend', {seconds}) : t('emailVerify.request')}
    </Button></div>
    <form className="flex flex-wrap items-end gap-2" onSubmit={event => {event.preventDefault();void run(true)}}>
      <label className="grid gap-1 text-sm">{t('emailVerify.code')}<input className="rounded-md border bg-background p-2" autoComplete="off" spellCheck={false} value={code} onChange={e=>setCode(e.target.value)} /></label>
      <Button type="submit" disabled={!code.trim() || busy}>{t('emailVerify.confirm')}</Button>
    </form>
    {message && <p role="status">{t('emailVerify.' + message)}</p>}
  </section>
}
