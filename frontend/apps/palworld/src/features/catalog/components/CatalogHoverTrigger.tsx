import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { HoverCardTrigger } from '@gamemap/ui'

// Radix injects a touchstart preventDefault into its trigger. React delegates
// touchstart passively, so leave that handler off the actual link. Slot keeps
// the link's own handlers, ref and desktop hover/focus behavior intact.
function CatalogTarget(props: ComponentProps<typeof Slot>) {
  const timer = useRef<number | undefined>(undefined)
  const held = useRef(false)
  const cancel = () => {
    window.clearTimeout(timer.current)
    timer.current = undefined
  }
  useEffect(() => cancel, [])

  return (
    <Slot
      {...props}
      onTouchStart={undefined}
      onPointerDown={event => {
        cancel()
        held.current = false
        if (event.pointerType !== 'touch' || !event.isPrimary) return
        const target = event.currentTarget
        timer.current = window.setTimeout(() => {
          held.current = true
          target.focus({ preventScroll: true })
        }, 450)
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onPointerMove={cancel}
      onContextMenu={event => {
        if (timer.current !== undefined || held.current) event.preventDefault()
      }}
      onClickCapture={event => {
        // A long press can still synthesize a click on release.
        if (held.current && event.detail > 0) event.preventDefault()
        held.current = false
      }}
    />
  )
}

export function CatalogHoverTrigger({ children }: { children: ReactNode }) {
  return (
    <HoverCardTrigger asChild>
      <CatalogTarget>{children}</CatalogTarget>
    </HoverCardTrigger>
  )
}
