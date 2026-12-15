'use client'

// components/public/landing/HeroIsland.tsx — landing-hero-1 (8 December 2026, docs/landing-hero-1-report.md)
// THE HERO'S ONLY ALWAYS-LOADED SCRIPT. It renders one hidden <span> (its anchor in the section) and:
//   • reduced motion, Save-Data or 2G (section-motion.ts animationsWanted): shows the END frame — data-phase="end" — and stops;
//   • otherwise registers the hero with the page's play coordinator (playInTurn) as the FIRST, priority unit — while the hero has not
//     played and is on screen, nothing else on the page starts; off screen (under 10% visible) it blocks nothing — and, after the
//     window's load event plus an idle moment, import()s hero-animator.ts (its own chunk).
//   • landing-hero-2 (the v2 mockup's rule; it replaced landing-hero-1's "600ms after the animator, ≥ 50% of the hero in view"): the hero
//     is READY once the animator has loaded and the WHOLE DEVICE GROUP (tablet + phone, the role="img") has been fully in view — at least
//     99% visible — for 400ms; a device group taller than the visible viewport uses the coordinator's rule instead (inFullView: it fills
//     at least 85% of it). Then the animator plays it, once per visit.
//   • landing-capture-1: it holds the other animations back only while its devices are not scrolled past (heroBlocks).
// Without JavaScript nothing happens: the server's start frame stays.
import { useEffect, useRef } from 'react'
import { animationsWanted, inFullView, nudgeTurns, PLAY_GONE, playInTurn, shownFraction } from './section-motion'
import { cutOff, fitText, keepFitted } from './text-fit'

/** The animation's length — the last keyframe's end in hero.module.css (the new row's tint, 5.40s + 2.2s). */
const HERO_LENGTH_MS = 7600
/** How much of the device group must be visible … */
const HERO_FULL = 0.99
/** … and for how long, before the hero starts. */
const HERO_HOLD_MS = 400

/** The device group meets the rule: ≥ 99% visible; taller than the visible viewport, the coordinator's rule (fills ≥ 85% of it). */
function devicesInView(group: Element): boolean {
  const vh = window.visualViewport?.height ?? window.innerHeight
  return group.getBoundingClientRect().height > vh ? inFullView(group) : shownFraction(group) >= HERO_FULL
}

/** Whether the unplayed hero still holds the page's other animations back (landing-capture-1): while it is on screen (≥ 10%) and its
 *  devices are not scrolled past — once their top is above the visible viewport's top the hero cannot play where it is, so the section
 *  below it (the chalkboard) may go; scrolled back, the hero still plays first. */
function heroBlocks(section: Element, group: Element): boolean {
  const top = window.visualViewport?.offsetTop ?? 0
  return shownFraction(section) >= PLAY_GONE && group.getBoundingClientRect().top >= top - 1
}

type Animator = typeof import('./hero-animator')

export function HeroIsland() {
  const anchor = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const section = anchor.current?.closest<HTMLElement>('[data-hero]')
    if (!section) return
    // landing-local-1 (./text-fit.ts), whatever the motion setting: the phone's dish names (--menu-fit, else two lines), "Order from Forno Lupo"
    // (--title-fit) and "Place order · price" / "Order placed" (--add-fit; still too long at the floor: without " · price") kept whole
    const all = (sel: string) => () => [...section.querySelectorAll<HTMLElement>(sel)]
    const unfit = keepFitted(section, () => {
      // the menu: names (and prices) smaller, down to 70 %; a name still cut takes two lines in place of its description (data-long)
      const names = all('[class*="itemName"]')
      names().forEach(n => delete n.closest<HTMLElement>('[class*="menuItem"]')?.dataset.long)
      if (!fitText(section, '--menu-fit', names, 0.7)) names().filter(cutOff).forEach(n => { const it = n.closest<HTMLElement>('[class*="menuItem"]'); if (it) it.dataset.long = '' })
      fitText(section, '--title-fit', all('[class*="menuTitle"]'), 0.6)
      delete section.dataset.addShort
      if (!fitText(section, '--add-fit', all('[class*="addLabel"], [class*="addedLabel"]'), 0.8)) {
        section.dataset.addShort = ''
        fitText(section, '--add-fit', all('[class*="addLabel"], [class*="addedLabel"]'), 0.6)
      }
    })
    if (!animationsWanted()) { section.dataset.phase = 'end'; return unfit }
    const group = section.querySelector('[role="img"]') ?? section
    let animator: Animator | null = null, cancelled = false
    const timers: ReturnType<typeof setTimeout>[] = []
    const stop = playInTurn([section], () => HERO_LENGTH_MS, el => animator?.playHero(el), {
      priority: true,
      ready: () => animator !== null && devicesInView(group),
      holdMs: HERO_HOLD_MS,
      blocks: el => heroBlocks(el, group),
    })
    const load = () => {
      if (cancelled) return
      import('./hero-animator').then(m => {
        if (cancelled) return
        animator = m
        nudgeTurns()   // the devices may already be in full view: look now, not at the next scroll
      })
    }
    const idle = () => {
      const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
      if (ric) ric(load, { timeout: 1500 }); else timers.push(setTimeout(load, 200))
    }
    if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle, { once: true })
    return () => { cancelled = true; stop(); unfit(); window.removeEventListener('load', idle); timers.forEach(clearTimeout) }
  }, [])
  return <span ref={anchor} hidden data-island="hero" />
}
