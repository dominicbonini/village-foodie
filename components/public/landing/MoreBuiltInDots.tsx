'use client'
// components/public/landing/MoreBuiltInDots.tsx — landing-page-7 (9 December 2026, docs/landing-page-7-report.md); restored in landing-page-8
// (Dominic, 9 Dec 2026: "don't say swipe for more, have the dots … like before").
// The phone scroller's position dots, under "And there's more"'s cards: DECORATIVE (aria-hidden), shown only on phones (CSS).
// The server HTML has every dot, the first one lit, so nothing moves when this hydrates; then one passive scroll listener lights the dot
// of the card at the scroller's start (the last one once it is scrolled to the end). RTL: scrollLeft runs negative, so its size is used.
import { useEffect, useState } from 'react'

export function MoreBuiltInDots({ count, scrollerId, className, dotClassName, activeClassName }: {
  count: number
  scrollerId: string
  className: string
  dotClassName: string
  activeClassName: string
}) {
  const [on, setOn] = useState(0)
  useEffect(() => {
    const el = document.getElementById(scrollerId)
    if (!el) return
    let raf = 0
    const read = () => {
      raf = 0
      const first = el.firstElementChild as HTMLElement | null
      if (!first) return
      const step = first.getBoundingClientRect().width + (parseFloat(getComputedStyle(el).columnGap) || 0)
      const x = Math.abs(el.scrollLeft), end = el.scrollWidth - el.clientWidth
      setOn(end > 0 && x >= end - 2 ? count - 1 : Math.min(count - 1, Math.max(0, Math.round(x / step))))
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(read) }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => { el.removeEventListener('scroll', onScroll); if (raf) cancelAnimationFrame(raf) }
  }, [count, scrollerId])
  return (
    <div className={className} aria-hidden="true" data-more-dots="">
      {Array.from({ length: count }, (_, i) => <span key={i} className={i === on ? `${dotClassName} ${activeClassName}` : dotClassName} />)}
    </div>
  )
}
