import type { ReactNode } from 'react'
import { Hint, TooltipProvider } from '@gamemap/ui'

/**
 * A tooltip that also works on a phone, which has no hover.
 *
 * On a desktop it is the ordinary hover tooltip. On a phone it opens the same
 * text in a bottom sheet, the way every other site's hints do, and how it is
 * opened depends on whether the thing it explains does something when tapped:
 *
 * - inert (a value, a badge, a truncated line): a tap opens the sheet;
 * - `press` (a portrait that deploys, a star, a × that removes): the tap keeps
 *   doing its job, and a long press opens the sheet instead, so explaining a
 *   control never also fires it.
 */
export default function Tip({ content, title, press = false, children }: {
  content: ReactNode
  /** The sheet's heading on a phone; the tooltip shows `content` alone. */
  title?: ReactNode
  press?: boolean
  children: ReactNode
}) {
  return (
    <TooltipProvider delayDuration={150}>
      <Hint content={content} title={title} srTitle={typeof content === 'string' ? content : ''}
        mobileTrigger={press ? 'press' : 'child'} contentClassName="max-w-xs whitespace-pre-line">
        {children}
      </Hint>
    </TooltipProvider>
  )
}
