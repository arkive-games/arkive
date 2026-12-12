import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { TriangleAlert } from 'lucide-react'
import { AccountDialog, authStringsFor, useAuth } from '@gamemap/auth'
import { ApiError, createSiteFeedback, result } from '@gamemap/api-core'
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@gamemap/ui'
import { plantEntryOf, type Section } from './data'
import { creatureById } from './creatures'
import { flowers } from './flowers'
import { routeHref } from './router'
import { specimenByRoute } from './specimens'

const types = ['grade', 'identity', 'details', 'image', 'other'] as const
const MAX_FEEDBACK_LENGTH = 2000

type FeedbackErrorKey = 'empty' | 'tooLong' | 'sessionExpired' | 'rateLimited' | 'invalid' | 'failed'

type FeedbackNotice =
  | { kind: 'success'; key: 'sent' }
  | { kind: 'error'; key: FeedbackErrorKey }

function classifyFeedbackError(caught: unknown): FeedbackErrorKey {
  if (caught instanceof ApiError) {
    if (caught.status === 401 || caught.code === 'UnauthorizedError') return 'sessionExpired'
    if (caught.status === 429 || caught.code === 'RateLimitExceededError') return 'rateLimited'
    if (caught.status === 422 || caught.code === 'ValidationError') return 'invalid'
    return 'failed'
  }
  if (caught && typeof caught === 'object') {
    const candidate = caught as { status?: unknown; code?: unknown }
    if (candidate.status === 401 || candidate.code === 'UnauthorizedError') return 'sessionExpired'
    if (candidate.status === 429 || candidate.code === 'RateLimitExceededError') return 'rateLimited'
    if (candidate.status === 422 || candidate.code === 'ValidationError') return 'invalid'
  }
  return 'failed'
}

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
  const { t, i18n } = useTranslation()
  const auth = useAuth()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [authDialogOpen, setAuthDialogOpen] = useState(false)
  const returnAfterAuth = useRef(false)
  const [type, setType] = useState<string>('details')
  const [description, setDescription] = useState('')
  const [notice, setNotice] = useState<FeedbackNotice | null>(null)
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)

  const plantCategory = flowers.has(id)
    ? 'flowers'
    : specimenByRoute.get(id)?.kind ?? plantEntryOf(id)?.plant
  const category = section === 'creatures'
    ? creatureById.get(id)?.category
    : section === 'plants'
      ? plantCategory
      : undefined
  const categoryName = category ? t('kinds.' + category) : t('sections.' + section)
  const scopeTag = category ? `${section}/${category}` : section
  const link = `${location.origin}${routeHref(`${section}/${encodeURIComponent(id)}`)}`
  const displayContext = [t('site'), categoryName, name, id].join(' · ')
  const header = `[petit-planet] ${t('site')} · ${scopeTag} (${categoryName}) · ${name} (${id})`
  const prefix = `${header}\n${link}\n${t('correction.type')}: ${t('correction.' + type)}\n`
  const maxDescriptionLength = Math.max(0, MAX_FEEDBACK_LENGTH - prefix.length)

  const isPrerender = auth.sessionState === 'prerender'
  const isUnavailable = !auth.enabled
  const isLoadingSession = auth.enabled && auth.status === 'loading'
  const isAuthenticated = auth.enabled && auth.status === 'authenticated' && Boolean(auth.user)
  const needsLogin = auth.enabled && !isLoadingSession && !isAuthenticated

  useEffect(() => {
    if (returnAfterAuth.current && isAuthenticated) {
      returnAfterAuth.current = false
      setAuthDialogOpen(false)
      setDialogOpen(true)
    }
  }, [isAuthenticated])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!isAuthenticated || lock.current) return
    const trimmed = description.trim()
    if (!trimmed) {
      setNotice({ kind: 'error', key: 'empty' })
      return
    }
    const message = prefix + trimmed
    if (message.length > MAX_FEEDBACK_LENGTH) {
      setNotice({ kind: 'error', key: 'tooLong' })
      return
    }
    lock.current = true
    setBusy(true)
    setNotice(null)
    try {
      const ticket = await result(createSiteFeedback({
        client: auth.client.requestClient,
        throwOnError: true,
        body: { message },
      }))
      if (!ticket?.id) throw new Error('No feedback receipt')
      setNotice({ kind: 'success', key: 'sent' })
      setDescription('')
    } catch (caught) {
      setNotice({ kind: 'error', key: classifyFeedbackError(caught) })
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  function handleOpenSignIn() {
    returnAfterAuth.current = true
    setDialogOpen(false)
    setAuthDialogOpen(true)
  }

  const ariaLabel = t('correction.entryAria', { name })
  const canSubmit = isAuthenticated && !busy && description.trim().length > 0 && description.trim().length <= maxDescriptionLength

  return (
    <>
      <Dialog
        open={dialogOpen}
        onOpenChange={open => {
          setDialogOpen(open)
          if (!open) setNotice(null)
        }}
      >
        <DialogTrigger asChild>
          {variant === 'detail' ? (
            <Button
              type="button"
              variant="outline"
              disabled={isPrerender}
              data-testid="entry-correction"
              aria-label={ariaLabel}
            >
              <TriangleAlert aria-hidden />
              {t('correction.title')}
            </Button>
          ) : (
            <button
              type="button"
              disabled={isPrerender}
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
          <DialogDescription className="break-words [overflow-wrap:anywhere]">{displayContext}</DialogDescription>
          <form onSubmit={submit} noValidate className="grid gap-3 text-sm">
            <label className="grid gap-1">
              <span className="font-medium text-foreground">{t('correction.type')}</span>
              <select
                value={type}
                disabled={busy}
                onChange={e => { setType(e.target.value); setNotice(null) }}
                className="rounded-md border border-border bg-background p-2 text-foreground"
              >
                {types.map(key => <option key={key} value={key}>{t('correction.' + key)}</option>)}
              </select>
            </label>
            <label className="grid gap-1">
              <span className="flex items-center justify-between gap-2">
                <span className="font-medium text-foreground">{t('correction.description')}</span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {description.trim().length} / {maxDescriptionLength}
                </span>
              </span>
              <textarea
                required
                rows={4}
                maxLength={maxDescriptionLength}
                value={description}
                placeholder={t('correction.descriptionPlaceholder')}
                disabled={busy}
                onChange={e => { setDescription(e.target.value); setNotice(null) }}
                className="rounded-md border border-border bg-background p-2 text-foreground placeholder:text-muted-foreground"
              />
            </label>
            <p className="text-xs text-muted-foreground" data-testid="entry-correction-guidance">
              {isUnavailable
                ? t('correction.unavailable')
                : isLoadingSession
                  ? t('correction.checkingSession')
                  : needsLogin
                    ? t('correction.login')
                    : t('correction.privacy')}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {needsLogin && (
                <Button
                  type="button"
                  variant="outline"
                  data-testid="entry-correction-signin"
                  onClick={handleOpenSignIn}
                >
                  {t('correction.signIn')}
                </Button>
              )}
              <Button type="submit" disabled={!canSubmit}>
                {busy ? t('correction.submitting') : t('correction.submit')}
              </Button>
            </div>
            {notice && (
              <p
                role={notice.kind === 'error' ? 'alert' : 'status'}
                data-testid="entry-correction-status"
                className={
                  notice.kind === 'error'
                    ? 'rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive'
                    : 'rounded-md border border-primary/20 bg-primary/10 px-3 py-2 text-sm text-foreground'
                }
              >
                {t('correction.' + notice.key)}
              </p>
            )}
          </form>
        </DialogContent>
      </Dialog>
      {authDialogOpen && (
        <AccountDialog
          open={authDialogOpen}
          onOpenChange={open => {
            setAuthDialogOpen(open)
            if (!open && !isAuthenticated) returnAfterAuth.current = false
          }}
          strings={authStringsFor(i18n?.resolvedLanguage)}
        />
      )}
    </>
  )
}
