'use client'

// components/public/landing/ChalkboardIsland.tsx — landing-sections-perf-1 (8 December 2026, docs/landing-sections-perf-1-report.md); unchanged in
// behaviour by landing-capture-1 (9 December 2026: the animator it imports now plays the phone-camera version)
// THE CHALKBOARD SECTION'S ONLY ALWAYS-LOADED SCRIPT: one IntersectionObserver. When the section comes within 800px of the viewport it
//   1. switches the board to Caveat — data-chalk="1" — if the section's language is one Caveat draws (data-hand="caveat", from the
//      server); the font file is fetched then, not before; this happens whatever the motion setting, but NOT when the visitor is saving
//      data (Save-Data, 2G — landing-preview-1, Dominic 8 Dec 2026): the board then keeps the body font;
//   2. unless the visitor asked for less (reduced motion, Save-Data, 2G — ./section-motion.ts), import()s the animator, a separate chunk
//      the page does not load until this moment, which arms the section and plays it once (when the whole board-and-phone visual has
//      been ≥ 99% visible for 400ms — chalkboard-animator.ts).
// landing-local-1: it also keeps the board's and the phone menu's dish names and the order button whole (./text-fit.ts: --board-fit,
// --menu-fit, --order-fit), whatever
// the motion setting — long names and the wider local prices no longer end in "…".
// It renders one hidden <span> (its anchor in the section) and nothing else.
import { useEffect, useRef } from 'react'
import { animationsWanted, handwritingWanted, whenNear } from './section-motion'
import { fitText, keepFitted } from './text-fit'

export function ChalkboardIsland() {
  const anchor = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const section = anchor.current?.closest('section')
    if (!section) return
    let cancelled = false
    let stop: (() => void) | undefined
    const all = (sel: string) => [...section.querySelectorAll<HTMLElement>(sel)]
    const unfit = keepFitted(section, () => {
      // the full-size board (the viewfinder's and the gallery's are scaled copies of it, so the same factor fits them)
      fitText(section, '--board-fit', () => all('[class*="boardAt"] [class*="boardList"] li > span'), 0.6)
      fitText(section, '--menu-fit', () => all('[class*="menuRows"] [class*="rowName"]'), 0.6)
      fitText(section, '--order-fit', () => all('[class*="__order"]'), 0.65)   // the legal "order with obligation to pay" wordings
    })
    const off = whenNear(section, () => {
      if (section.dataset.hand === 'caveat' && handwritingWanted()) section.dataset.chalk = '1'
      if (!animationsWanted()) return
      import('./chalkboard-animator').then(m => { if (!cancelled) stop = m.animateChalkboard(section) })
    })
    return () => { cancelled = true; off(); stop?.(); unfit() }
  }, [])
  return <span ref={anchor} hidden data-island="chalkboard" />
}
