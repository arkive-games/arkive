import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { HoverCardTrigger } from '@gamemap/ui'

const HOLD_SLOP = 8 // CSS pixels from the initial contact, not the previous move.

// Radix injects a touchstart preventDefault into its trigger. React delegates
// touchstart passively, so leave that handler off the actual link. Slot keeps
// the link's own handlers, ref and desktop hover/focus behavior intact.
function CatalogTarget(props: ComponentProps<typeof Slot>) {
  const press = useRef<{ timer: number; x: number; y: number } | null>(null)
  const suppressClick = useRef(false)
  const cancel = () => {
    window.clearTimeout(press.current?.timer)
    press.current = null
  }
  useEffect(() => cancel, [])

  return (
    <Slot
      {...props}
      onTouchStart={undefined}
      onPointerDown={event => {
        cancel()
        suppressClick.current = false
        if (event.pointerType !== 'touch' || !event.isPrimary) return
        const target = event.currentTarget
        const timer = window.setTimeout(() => {
          suppressClick.current = true
          target.focus({ preventScroll: true })
        }, 450)
        press.current = { timer, x: event.clientX, y: event.clientY }
      }}
      onPointerUp={cancel}
      onPointerCancel={() => {
        if (press.current) suppressClick.current = true
        cancel()
      }}
      onPointerMove={event => {
        const start = press.current
        if (!start || event.pointerType !== 'touch' || !event.isPrimary) return
        const { clientX: x, clientY: y } = event
        // Touch implicitly captures the pointer even after it leaves the link.
        const rect = event.currentTarget.getBoundingClientRect()
        const outside = x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom
        if (outside || Math.hypot(x - start.x, y - start.y) > HOLD_SLOP) {
          suppressClick.current = true
          cancel()
        }
      }}
      onContextMenu={event => {
        if (press.current) event.preventDefault()
      }}
      onClickCapture={event => {
        // A hold or a short drag can still synthesize a click on release.
        if (suppressClick.current && event.detail > 0) event.preventDefault()
        suppressClick.current = false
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
