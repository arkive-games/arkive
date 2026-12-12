import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertCircle, CheckCircle2, Info, Loader2, LogIn, Send } from 'lucide-react'
import { AccountDialog, authStringsFor, useOptionalAuth } from '@gamemap/auth'
import { ApiError, createSiteFeedback, result } from '@gamemap/api-core'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@gamemap/ui'
import { routeHref } from './router'
import {
  MAX_FEEDBACK_MESSAGE_LENGTH,
  REDEEM_CODE_MAX_LENGTH,
  REDEEM_NOTES_MAX_LENGTH,
  REDEEM_REWARDS_MAX_LENGTH,
  findDuplicateActiveCode,
  formatRedeemCodeSubmissionMessage,
  normalizeRedeemCodeInput,
  type RedeemCodeEntry,
  type RedeemServer,
} from './redeemCodes'

type SubmitErrorKey = 'empty' | 'duplicate' | 'tooLong' | 'sessionExpired' | 'rateLimited' | 'invalid' | 'failed'

type SubmitNotice =
  | { kind: 'success'; key: 'success' }
  | { kind: 'error'; key: SubmitErrorKey }

function classifySubmissionError(caught: unknown): SubmitErrorKey {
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

export interface RedeemCodeSubmitDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultServer: RedeemServer
  entries: readonly RedeemCodeEntry[]
  nowMs: number
}

export function RedeemCodeSubmitDialog({
  open,
  onOpenChange,
  defaultServer,
  entries,
  nowMs,
}: RedeemCodeSubmitDialogProps) {
  const { t, i18n } = useTranslation()
  const auth = useOptionalAuth()
  const [server, setServer] = useState<RedeemServer>(defaultServer)
  const [code, setCode] = useState('')
  const [rewards, setRewards] = useState('')
  const [notes, setNotes] = useState('')
  const [notice, setNotice] = useState<SubmitNotice | null>(null)
  const [busy, setBusy] = useState(false)
  const [authDialogOpen, setAuthDialogOpen] = useState(false)
  const lockRef = useRef(false)
  const returnAfterAuthRef = useRef(false)
  const wasOpenRef = useRef(false)

  const serverGroupId = useId()
  const codeInputId = useId()
  const duplicateHintId = useId()
  const rewardsInputId = useId()
  const notesInputId = useId()

  const isUnavailable = !auth?.enabled
  const isLoadingSession = Boolean(auth?.enabled && auth.status === 'loading')
  const isAuthenticated = Boolean(auth?.enabled && auth.status === 'authenticated' && auth.user)
  const needsLogin = Boolean(auth?.enabled && !isLoadingSession && !isAuthenticated)

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      if (returnAfterAuthRef.current) {
        returnAfterAuthRef.current = false
      } else {
        setServer(defaultServer)
        setNotice(null)
      }
    }
    if (!open && wasOpenRef.current && !returnAfterAuthRef.current) {
      setNotice(null)
    }
    wasOpenRef.current = open
  }, [open, defaultServer])

  useEffect(() => {
    if (returnAfterAuthRef.current && isAuthenticated) {
      setAuthDialogOpen(false)
      onOpenChange(true)
    }
  }, [isAuthenticated, onOpenChange])

  const normalizedCode = normalizeRedeemCodeInput(code)
  const duplicateEntry = useMemo(
    () => findDuplicateActiveCode(entries, normalizedCode, nowMs),
    [entries, normalizedCode, nowMs],
  )
  const isDuplicate = Boolean(duplicateEntry)

  const canSubmit = isAuthenticated && !busy && normalizedCode.length > 0 && !isDuplicate

  function handleOpenSignIn() {
    returnAfterAuthRef.current = true
    onOpenChange(false)
    setAuthDialogOpen(true)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!isAuthenticated || !auth || lockRef.current) return
    if (!normalizedCode) {
      setNotice({ kind: 'error', key: 'empty' })
      return
    }
    if (isDuplicate) {
      setNotice({ kind: 'error', key: 'duplicate' })
      return
    }

    const pageUrl = `${location.origin}${routeHref('codes')}`
    const message = formatRedeemCodeSubmissionMessage({
      server,
      code: normalizedCode,
      rewards,
      notes,
      pageUrl,
      labels: {
        site: t('site'),
        tag: t('redeemCodes.submitModal.feedbackTag'),
        serverLabel: t('redeemCodes.submitModal.serverLabel'),
        serverName: t('redeemCodes.servers.' + server),
        codeLabel: t('redeemCodes.submitModal.codeLabel'),
        rewardsLabel: t('redeemCodes.submitModal.rewardsLabel'),
        notesLabel: t('redeemCodes.submitModal.notesLabel'),
      },
    })

    if (message.length > MAX_FEEDBACK_MESSAGE_LENGTH) {
      setNotice({ kind: 'error', key: 'tooLong' })
      return
    }

    lockRef.current = true
    setBusy(true)
    setNotice(null)
    try {
      const ticket = await result(createSiteFeedback({
        client: auth.client.requestClient,
        throwOnError: true,
        body: { message },
      }))
      if (!ticket?.id) throw new Error('No feedback receipt')
      setNotice({ kind: 'success', key: 'success' })
      setCode('')
      setRewards('')
      setNotes('')
    } catch (caught) {
      setNotice({ kind: 'error', key: classifySubmissionError(caught) })
    } finally {
      lockRef.current = false
      setBusy(false)
    }
  }

  const showSignInCta = needsLogin || (notice?.kind === 'error' && notice.key === 'sessionExpired')

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          size="default"
          closeButtonProps={{ 'aria-label': t('dismiss'), 'data-testid': 'code-submit-close' }}
          className="code-submit-dialog max-h-[90dvh] overflow-y-auto"
          data-testid="code-submit-dialog"
        >
          <DialogHeader>
            <DialogTitle className="code-submit-dialog-title">
              {t('redeemCodes.submitModal.title')}
            </DialogTitle>
            <DialogDescription>
              {t('redeemCodes.submitModal.description')}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} noValidate className="code-submit-form" data-testid="code-submit-form">
            <div className="code-submit-field">
              <span id={serverGroupId} className="code-submit-label">
                <span>{t('redeemCodes.submitModal.serverLabel')}</span>
                <span className="code-submit-required" aria-hidden>*</span>
              </span>
              <div
                className="code-submit-server-track"
                role="radiogroup"
                aria-labelledby={serverGroupId}
                data-testid="code-submit-server-group"
              >
                {(['cn', 'global'] as const).map(option => {
                  const selected = server === option
                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={busy}
                      data-server={option}
                      data-active={selected ? 'true' : undefined}
                      data-testid={`code-submit-server-${option}`}
                      className="code-submit-server-pill"
                      onClick={() => {
                        setServer(option)
                        setNotice(null)
                      }}
                    >
                      {t('redeemCodes.servers.' + option)}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="code-submit-field">
              <label htmlFor={codeInputId} className="code-submit-label">
                <span>{t('redeemCodes.submitModal.codeLabel')}</span>
                <span className="code-submit-required" aria-hidden>*</span>
              </label>
              <input
                id={codeInputId}
                type="text"
                required
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={REDEEM_CODE_MAX_LENGTH}
                disabled={busy}
                value={code}
                aria-invalid={isDuplicate ? 'true' : undefined}
                aria-describedby={isDuplicate ? duplicateHintId : undefined}
                placeholder={t('redeemCodes.submitModal.codePlaceholder')}
                data-testid="code-submit-input-code"
                className="code-submit-input code-submit-input-mono text-base"
                onChange={event => {
                  setCode(normalizeRedeemCodeInput(event.target.value))
                  setNotice(null)
                }}
              />
              {isDuplicate && (
                <p
                  id={duplicateHintId}
                  role="status"
                  data-testid="code-submit-duplicate"
                  className="code-submit-inline-hint"
                >
                  <Info className="size-4 shrink-0" aria-hidden />
                  <span>{t('redeemCodes.submitModal.duplicate')}</span>
                </p>
              )}
            </div>

            <div className="code-submit-field">
              <label htmlFor={rewardsInputId} className="code-submit-label">
                <span>{t('redeemCodes.submitModal.rewardsLabel')}</span>
                <span className="code-submit-optional">{t('redeemCodes.submitModal.optional')}</span>
              </label>
              <input
                id={rewardsInputId}
                type="text"
                autoComplete="off"
                maxLength={REDEEM_REWARDS_MAX_LENGTH}
                disabled={busy}
                value={rewards}
                placeholder={t('redeemCodes.submitModal.rewardsPlaceholder')}
                data-testid="code-submit-input-rewards"
                className="code-submit-input text-base"
                onChange={event => {
                  setRewards(event.target.value)
                  setNotice(null)
                }}
              />
            </div>

            <div className="code-submit-field">
              <label htmlFor={notesInputId} className="code-submit-label">
                <span>{t('redeemCodes.submitModal.notesLabel')}</span>
                <span className="code-submit-optional">{t('redeemCodes.submitModal.optional')}</span>
              </label>
              <textarea
                id={notesInputId}
                rows={3}
                maxLength={REDEEM_NOTES_MAX_LENGTH}
                disabled={busy}
                value={notes}
                placeholder={t('redeemCodes.submitModal.notesPlaceholder')}
                data-testid="code-submit-input-notes"
                className="code-submit-input code-submit-textarea text-base"
                onChange={event => {
                  setNotes(event.target.value)
                  setNotice(null)
                }}
              />
            </div>

            <p className="code-submit-guidance" data-testid="code-submit-guidance">
              {isUnavailable
                ? t('redeemCodes.submitModal.unavailable')
                : isLoadingSession
                  ? t('redeemCodes.submitModal.checkingSession')
                  : needsLogin
                    ? t('redeemCodes.submitModal.loginHint')
                    : t('redeemCodes.submitModal.reviewHint')}
            </p>

            {notice && (
              <div
                role={notice.kind === 'error' ? 'alert' : 'status'}
                data-testid="code-submit-status"
                data-kind={notice.kind}
                className={notice.kind === 'success' ? 'code-submit-banner code-submit-banner-success' : 'code-submit-banner code-submit-banner-error'}
              >
                {notice.kind === 'success'
                  ? <CheckCircle2 className="size-4 shrink-0" aria-hidden />
                  : <AlertCircle className="size-4 shrink-0" aria-hidden />}
                <span>{t('redeemCodes.submitModal.' + notice.key)}</span>
              </div>
            )}

            <div className="code-submit-actions">
              {showSignInCta && (
                <Button
                  type="button"
                  variant="outline"
                  className="code-submit-signin-btn rounded-full"
                  data-testid="code-submit-signin"
                  onClick={handleOpenSignIn}
                >
                  <LogIn className="size-4 shrink-0" aria-hidden />
                  <span>{t('redeemCodes.submitModal.signIn')}</span>
                </Button>
              )}
              <button
                type="submit"
                disabled={!canSubmit}
                data-testid="code-submit-btn"
                className="arkive-dialog-primary code-submit-primary-btn"
              >
                {busy
                  ? <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
                  : <Send className="size-4 shrink-0" aria-hidden />}
                <span>{busy ? t('redeemCodes.submitModal.submitting') : t('redeemCodes.submitModal.submit')}</span>
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {authDialogOpen && (
        <AccountDialog
          open={authDialogOpen}
          onOpenChange={nextOpen => {
            setAuthDialogOpen(nextOpen)
            if (!nextOpen && !isAuthenticated) returnAfterAuthRef.current = false
          }}
          strings={authStringsFor(i18n?.resolvedLanguage)}
        />
      )}
    </>
  )
}
