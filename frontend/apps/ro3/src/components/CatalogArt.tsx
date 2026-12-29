import { ARKIVE_PRERENDER_GLOBAL } from '@gamemap/auth'
import { useEffect, useRef, useState } from 'react'

// Only originals are published. Limit prefetch to about one row rather
// than asking the browser to preload several screens of full-size art.
const reveal = new Map<Element, () => void>()
let observer: IntersectionObserver | undefined

export function CatalogArt({ src, className, eager = false }: { src: string; className?: string; eager?: boolean }) {
  const frame = useRef<HTMLSpanElement>(null)
  const [visible, setVisible] = useState(() => eager || typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const target = frame.current
    if (!target || visible) return
    // The snapshot is desktop-sized even on phones. Don't preload its
    // off-screen rows before the actual viewport can be measured.
    if ((globalThis as Record<string, unknown>)[ARKIVE_PRERENDER_GLOBAL]) return
    observer ??= new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) reveal.get(entry.target)?.()
    }, { root: target.closest('[data-content-scroll]'), rootMargin: '160px 0px' })
    reveal.set(target, () => setVisible(true))
    observer.observe(target)
    return () => {
      observer?.unobserve(target)
      reveal.delete(target)
      if (!reveal.size) {
        observer?.disconnect()
        observer = undefined
      }
    }
  }, [visible])

  return <span ref={frame} className="block size-full">
    {visible && <img src={src} alt="" width={512} height={512} decoding="async" className={className} />}
  </span>
}
