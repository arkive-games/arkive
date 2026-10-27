"use client"

import * as React from "react"
import { InfoIcon } from "lucide-react"

import { Sheet, SheetContent, SheetHeader, SheetTitle } from "./sheet"
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip"
import { useIsMobile } from "./use-is-mobile"
import { cn } from "./utils"

/**
 * How the hint is opened on a phone.
 *
 * - `child` — the child element itself becomes the tap target. Use when the
 *   child is inert (a badge, a value, a `cursor-help` span): there is no
 *   behaviour to steal.
 * - `icon` — the child is rendered untouched and a small ⓘ button is placed
 *   next to it. Use when the child already does something on tap (a filter
 *   chip, a text input, a link): hijacking that tap would either break the
 *   control or fire two actions at once.
 * - `press` — the child keeps its tap, and a long press opens the sheet
 *   instead. Use when the child does something on tap but sits in a dense grid
 *   (portraits, stars, small icon buttons) where an ⓘ beside every cell would
 *   crowd it out. The click that ends a long press is swallowed, so a press
 *   never also fires the tap action.
 */
export type HintMobileTrigger = "child" | "icon" | "press"

/** How long a touch must be held to count as a long press. */
export const HINT_LONG_PRESS_MS = 450
/** A touch that travels further than this is a scroll, not a press. */
const LONG_PRESS_SLOP_PX = 10

export interface HintProps {
  /** The explanatory body. Identical on both breakpoints. */
  content: React.ReactNode
  /** The trigger. Must be a single element for `mobileTrigger="child"`. */
  children: React.ReactNode
  /**
   * Sheet heading, shown above `content` on mobile. Usually the subject being
   * explained (the badge's own label). This package is i18n-free, so pass a
   * translated node — never rely on a default.
   */
  title?: React.ReactNode
  /**
   * Accessible name for the sheet when there is no visible {@link title}:
   * rendered as an `sr-only` heading so Radix always finds a title. Also
   * injected — the package invents no copy.
   */
  srTitle?: string
  /**
   * Accessible name for the ⓘ button in `mobileTrigger="icon"` mode. Defaults
   * to `title`/`srTitle` when either is a plain string.
   */
  iconLabel?: string
  /** @default "child" */
  mobileTrigger?: HintMobileTrigger
  /** Extra classes for the desktop tooltip (e.g. `max-w-xs`). */
  contentClassName?: string
  /** Extra classes for the mobile sheet body. */
  bodyClassName?: string
  /** Extra classes for the mobile sheet panel. */
  sheetClassName?: string
  /** Extra classes for the ⓘ button (icon mode). */
  iconClassName?: string
  /** Tooltip placement passthrough — desktop only. */
  side?: React.ComponentProps<typeof TooltipContent>["side"]
  align?: React.ComponentProps<typeof TooltipContent>["align"]
  sideOffset?: number
  /** @default "hint-sheet" */
  sheetTestId?: string
  /** `data-testid` for the ⓘ button (icon mode). */
  iconTestId?: string
}

/**
 * Handlers that call `onPress` once a touch has been held still for
 * {@link HINT_LONG_PRESS_MS}, and swallow the click the lifted finger then
 * produces so the pressed element's own tap action does not run as well.
 * Mouse and pen input are ignored: they have hover, so the tooltip is theirs.
 */
function useLongPress(onPress: () => void) {
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const origin = React.useRef<{ x: number; y: number } | null>(null)
  const fired = React.useRef(false)
  const cancel = React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    origin.current = null
  }, [])
  React.useEffect(() => cancel, [cancel])
  return {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerType !== "touch") return
      cancel()
      fired.current = false
      origin.current = { x: event.clientX, y: event.clientY }
      timer.current = setTimeout(() => {
        timer.current = null
        fired.current = true
        onPress()
      }, HINT_LONG_PRESS_MS)
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const start = origin.current
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > LONG_PRESS_SLOP_PX) cancel()
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onClickCapture: (event: React.MouseEvent<HTMLElement>) => {
      if (!fired.current) return
      fired.current = false
      event.preventDefault()
      event.stopPropagation()
    },
    // The platform's own long-press menu (copy image, open link) would cover the sheet.
    onContextMenu: (event: React.MouseEvent<HTMLElement>) => {
      if (fired.current || timer.current) event.preventDefault()
    },
  }
}

/** Props this component merges onto a cloned child trigger. */
type TriggerProps = {
  role?: string
  tabIndex?: number
  onClick?: React.MouseEventHandler<HTMLElement>
  onKeyDown?: React.KeyboardEventHandler<HTMLElement>
}

/**
 * One explanatory hint, reachable on both input models.
 *
 * Desktop (>= 768px) renders the plain Radix hover tooltip — byte-for-byte the
 * behaviour a bare `Tooltip`/`TooltipTrigger asChild`/`TooltipContent` trio
 * gives. A touch screen has no hover at all, so below that width the trigger
 * becomes tappable and the same `content` opens in a bottom sheet, matching the
 * app's other bottom-sheet surfaces (the "More" menu, the mobile filter sheet).
 *
 * Requires a `TooltipProvider` ancestor, exactly like the primitives it wraps.
 *
 * The hint uses the nested-overlay token, one rung above the shared Sheet, so a
 * hint opened from *inside* another sheet (filter chips move into one on phones)
 * paints above it. Its own overlay stays at 3000 but is portalled later, so it
 * still covers the sheet underneath — and because both layers are modal Radix
 * dialogs, the topmost one keeps `pointer-events: auto` and taps land on it.
 */
export function Hint({
  content,
  children,
  title,
  srTitle,
  iconLabel,
  mobileTrigger = "child",
  contentClassName,
  bodyClassName,
  sheetClassName,
  iconClassName,
  side,
  align,
  sideOffset,
  sheetTestId = "hint-sheet",
  iconTestId,
}: HintProps) {
  const isMobile = useIsMobile()
  const [open, setOpen] = React.useState(false)
  const press = useLongPress(() => setOpen(true))

  // Drop the open state when the viewport leaves mobile, or it survives the
  // trip and reopens on the way back: rotating a phone crosses this breakpoint
  // (a 390x844 handset is 844px wide in landscape), so the sheet would pop up
  // again by itself after a rotate out and back. Declared before the early
  // return below so the hook order never changes.
  React.useEffect(() => {
    if (!isMobile) setOpen(false)
  }, [isMobile])

  // Both breakpoints need a single real element to attach to: Radix `asChild`
  // throws on a string or an array, and a Fragment — which passes
  // `isValidElement` — silently drops any prop but `key`/`children` at render,
  // so cloning one yields an inert trigger. Anything else gets a plain span.
  const canAttach = React.isValidElement(children) && children.type !== React.Fragment
  const wrapped = canAttach ? children : <span className="inline-flex">{children}</span>

  if (!isMobile) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{wrapped}</TooltipTrigger>
        <TooltipContent
          className={contentClassName}
          side={side}
          align={align}
          {...(sideOffset === undefined ? {} : { sideOffset })}
        >
          {content}
        </TooltipContent>
      </Tooltip>
    )
  }

  const openSheet = () => setOpen(true)

  // Radix requires a Title in every Dialog; when the caller has no visible
  // heading to show, keep it for screen readers only.
  const heading = title ?? srTitle ?? ""
  const headingHidden = title === undefined || title === null
  const label =
    iconLabel ?? (typeof title === "string" ? title : undefined) ?? srTitle

  let trigger: React.ReactNode
  if (mobileTrigger === "press") {
    // A wrapper rather than a clone: the child may be a disabled button, which
    // receives no pointer events of its own, and its handlers stay untouched.
    trigger = (
      <span
        className="inline-flex select-none [-webkit-touch-callout:none]"
        data-hint-press=""
        {...press}
      >
        {children}
      </span>
    )
  } else if (mobileTrigger === "icon") {
    trigger = (
      <span className="inline-flex items-center gap-1">
        {children}
        <button
          type="button"
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={open}
          data-testid={iconTestId}
          onClick={openSheet}
          className={cn(
            // `size-6` matches the height of the chips/inputs this sits beside,
            // which keeps the row aligned while still giving a real tap target.
            "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground",
            iconClassName,
          )}
        >
          <InfoIcon className="size-4" aria-hidden />
        </button>
      </span>
    )
  } else if (canAttach) {
    // Clone rather than wrap so the trigger's own layout/`data-testid` survive
    // untouched — the same contract `TooltipTrigger asChild` has on desktop.
    const child = children as React.ReactElement<TriggerProps>
    trigger = React.cloneElement(child, {
      role: child.props.role ?? "button",
      tabIndex: child.props.tabIndex ?? 0,
      "aria-haspopup": "dialog",
      "aria-expanded": open,
      onClick: (event: React.MouseEvent<HTMLElement>) => {
        child.props.onClick?.(event)
        openSheet()
      },
      onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
        child.props.onKeyDown?.(event)
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          openSheet()
        }
      },
    } as TriggerProps)
  } else {
    // A fragment or bare text can't be cloned; give it a focusable wrapper.
    trigger = (
      <span
        role="button"
        tabIndex={0}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openSheet}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            openSheet()
          }
        }}
        className="inline-flex"
      >
        {children}
      </span>
    )
  }

  return (
    <>
      {trigger}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          data-testid={sheetTestId}
          className={cn("z-[var(--arkive-layer-nested-overlay)] max-h-[85dvh] overflow-y-auto", sheetClassName)}
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)" }}
        >
          {/* `pr-8` keeps the heading clear of the sheet's absolute close button. */}
          <SheetHeader className="pr-8">
            <SheetTitle className={headingHidden ? "sr-only" : undefined}>{heading}</SheetTitle>
          </SheetHeader>
          <div className={cn("text-sm whitespace-pre-line", bodyClassName)}>{content}</div>
        </SheetContent>
      </Sheet>
    </>
  )
}
