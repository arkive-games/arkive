import type { ReactElement, ReactNode } from 'react'
import { Hint, TooltipProvider, useIsMobile } from '@gamemap/ui'
import { IconHelpCircle, IconInfoCircle } from '@tabler/icons-react'
import { useTranslation } from 'react-i18next'
import type { ModeScores } from './data'

// A group tab or a card already owns the tap on a phone. Its details
// offer the same comparison without opening a second sheet over the editor.
export function ScoreHover({ scores, children, detail }: {
  scores?: ModeScores; children: ReactElement; detail?: ReactNode
}) {
  if (!scores) return children
  return <HoverTip content={<><ScorePair scores={scores} />{detail}</>}>{children}</HoverTip>
}

export function HoverTip({ title, content, children }: { title?: string; content: ReactNode; children: ReactElement }) {
  return useIsMobile() ? children : <TipOn title={title} content={content}>{children}</TipOn>
}

export function ScorePair({ scores }: { scores: ModeScores }) {
  const { t } = useTranslation()
  return (
    <span className="grid grid-cols-[1fr_auto] gap-x-4 tabular-nums">
      <span>{t('score.pve')}</span><strong className="text-right">{scores.pve.toLocaleString()}</strong>
      <span>{t('score.pvp')}</span><strong className="text-right">{scores.pvp.toLocaleString()}</strong>
    </span>
  )
}

/**
 * Every tooltip on the score page goes through these two, so a hover on a
 * desktop and a tap on a phone (where the same content opens as a sheet)
 * behave the same everywhere. Never put an explanation only in `aria-label`:
 * what a screen reader is told, a sighted visitor must be able to read too.
 */

const BODY = 'max-w-xs whitespace-pre-line text-xs leading-5'

/**
 * A small circled mark whose tooltip holds `content`: a question mark for how
 * a number is calculated (`kind="formula"`, the default), an ⓘ for a plain
 * explanation. `on` tints the mark when it points at something in effect.
 */
export function Tip({ content, title, kind = 'formula', on = false, testId, label }: {
  content: ReactNode
  /** The sheet heading on phones; defaults to "Formula" for a formula mark. */
  title?: string
  kind?: 'formula' | 'info'
  on?: boolean
  testId?: string
  /** The mark's accessible name; defaults to the title. */
  label?: string
}) {
  const { t } = useTranslation()
  const heading = title ?? (kind === 'formula' ? t('score.formula') : undefined)
  const Icon = kind === 'formula' ? IconHelpCircle : IconInfoCircle
  return (
    <TooltipProvider delayDuration={150}>
      <Hint content={<div className={BODY}>{content}</div>} title={heading} srTitle={label ?? heading ?? ''}>
        {/* A span, not a button: a button inside a read-only view's
            `<fieldset disabled>` is disabled too and never shows its tooltip. */}
        <span role="button" tabIndex={0} aria-label={label ?? heading} data-testid={testId} className={`gz-tip ${on ? 'on' : ''}`}
          onClick={(event) => event.stopPropagation()}>
          <Icon stroke={1.8} aria-hidden />
        </span>
      </Hint>
    </TooltipProvider>
  )
}

/**
 * Turns an inert element (a value, a label, a badge) into a tooltip trigger.
 * The child must be one element that can take a ref; it is cloned, not wrapped.
 */
export function TipOn({ content, title, children }: { content: ReactNode; title?: string; children: ReactElement }) {
  return (
    <TooltipProvider delayDuration={150}>
      <Hint content={<div className={BODY}>{content}</div>} title={title} srTitle={title ?? ''}>
        {children}
      </Hint>
    </TooltipProvider>
  )
}
