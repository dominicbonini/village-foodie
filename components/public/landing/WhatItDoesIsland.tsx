'use client'

// components/public/landing/WhatItDoesIsland.tsx — landing-sections-perf-1 (8 December 2026, docs/landing-sections-perf-1-report.md)
// THE FEATURE CARDS' ONLY ALWAYS-LOADED SCRIPT: two IntersectionObservers.
//   1. When the social card comes within 800px of the viewport, its sketch switches to Caveat — data-chalk="1" on the section — if the
//      language is one Caveat draws (data-hand="caveat", from the server); the font file is fetched then, not before; whatever the motion
//      setting, but NOT when the visitor is saving data (Save-Data, 2G — landing-preview-1, Dominic 8 Dec 2026).
//   2. When the section comes within 800px, and the visitor has not asked for less (reduced motion, Save-Data, 2G — ./section-motion.ts),
//      it import()s the animator (what-it-does-animator.ts), a separate chunk the page does not load until this moment.
// It renders one hidden <span> (its anchor in the section) and nothing else.
import { useEffect, useRef } from 'react'
import { animationsWanted, handwritingWanted, whenNear } from './section-motion'

export function WhatItDoesIsland() {
  const anchor = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const section = anchor.current?.closest('section')
    const social = section?.querySelector('[data-card="3"]')
    if (!section || !social) return
    let cancelled = false
    let stop: (() => void) | undefined
    const offChalk = whenNear(social, () => { if (section.dataset.hand === 'caveat' && handwritingWanted()) section.dataset.chalk = '1' })
    const offAnim = whenNear(section, () => {
      if (!animationsWanted()) return
      import('./what-it-does-animator').then(m => { if (!cancelled) stop = m.animateWhatItDoes(section) })
    })
    return () => { cancelled = true; offChalk(); offAnim(); stop?.() }
  }, [])
  return <span ref={anchor} hidden data-island="what-it-does" />
}
