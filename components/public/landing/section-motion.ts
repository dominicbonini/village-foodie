// components/public/landing/section-motion.ts — landing-sections-perf-1 (8 December 2026, docs/landing-sections-perf-1-report.md);
// the play rule added by landing-sections-timing-1; the one-at-a-time coordinator (playInTurn) by landing-sections-sequence-1 (8 Dec 2026).
// SHARED BY THE LANDING SECTIONS' ISLANDS (ChalkboardIsland.tsx, WhatItDoesIsland.tsx) AND THEIR ANIMATORS. Browser-only helpers; small on
// purpose — the islands are part of the first load, the animators are not.
//
// TWO SEPARATE MOMENTS:
//   • APPROACH (whenNear, 800px ahead): the island fetches the animator and switches the handwriting font on — early, out of sight, so
//     both are there before anyone can see the section;
//   • PLAY: each animated unit — a feature card, the chalkboard's stage — becomes READY when it is PROPERLY in view (inFullView: at least
//     90% of it visible, or, when it is taller than 85% of the visible viewport, filling at least 85% of it; held for 150ms, so a fast
//     flick past does not start it) — landing-sections-timing-1;
//   • ONE AT A TIME ON SCREEN (playInTurn, landing-sections-sequence-1): a page-wide coordinator starts the ready units one after another
//     in reading order, never two playing while both are on screen (the rule is written out below). It replaces the earlier stagger.

/** How far ahead of the viewport a section's island loads its animator and switches its handwriting font on. */
export const APPROACH_MARGIN = '800px 0px'

interface NetworkInformationLike { saveData?: boolean; effectiveType?: string }

/** The visitor's connection asks to save data: Save-Data on, or a 2G / slow-2G connection (navigator.connection — Chromium only;
 *  elsewhere it is absent and this is false). */
export function savingData(): boolean {
  if (typeof navigator === 'undefined') return false
  const c = (navigator as Navigator & { connection?: NetworkInformationLike }).connection
  return c?.saveData === true || c?.effectiveType === 'slow-2g' || c?.effectiveType === '2g'
}

/** Whether this visitor should see the animations at all. No when they ask for less: reduced motion, or saving data (above). Then the
 *  section stays in its server-rendered final state and its animator is never fetched. */
export function animationsWanted(): boolean {
  if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  return !savingData()
}

/** Whether the handwritten parts may switch to Caveat (one webfont file of up to 72.8 KB). landing-preview-1 (Dominic, 8 Dec 2026): NOT
 *  when saving data — the handwriting keeps the body font (fixed line heights, nothing shifts). Reduced motion still gets it. */
export function handwritingWanted(): boolean {
  return !savingData()
}

/** Calls `onNear` once, when `el` comes within APPROACH_MARGIN of the viewport (at once if IntersectionObserver is missing). Returns the
 *  clean-up. */
export function whenNear(el: Element, onNear: () => void): () => void {
  if (typeof IntersectionObserver === 'undefined') { const t = setTimeout(onNear, 0); return () => clearTimeout(t) }
  const io = new IntersectionObserver(entries => {
    if (!entries.some(e => e.isIntersecting)) return
    io.disconnect()
    onNear()
  }, { rootMargin: APPROACH_MARGIN })
  io.observe(el)
  return () => io.disconnect()
}

/** The play rule (landing-sections-timing-1, Dominic 8 Dec 2026): the share of a unit that must be visible … */
export const PLAY_SHOWN = 0.9
/** … or, for a unit taller than this share of the visible viewport's height, the share of the viewport it must fill. */
export const PLAY_FILL = 0.85
/** How long the rule must hold before the unit plays — a fast flick past does not start it. */
export const PLAY_HOLD_MS = 150
/** A unit is OFF SCREEN below this share visible: a playing unit then no longer blocks the next, and a waiting one leaves the line. */
export const PLAY_GONE = 0.1
/** The observer's thresholds: every 5%, plus the rules' own 90% and 10%. The observer only says which units touch the viewport and when to look
 *  again; the rule itself is measured (below), against the VISUAL viewport. */
const THRESHOLDS = [...Array.from({ length: 21 }, (_, i) => i / 20), PLAY_SHOWN, PLAY_GONE].sort((a, b) => a - b)

/** The part of the page the visitor actually sees, in the same coordinates as getBoundingClientRect: on iOS Safari the visual viewport
 *  (the toolbars and the on-screen keyboard taken off), elsewhere the window. */
function seen(): { top: number; left: number; width: number; height: number } {
  const v = window.visualViewport
  return v ? { top: v.offsetTop, left: v.offsetLeft, width: v.width, height: v.height } : { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight }
}

/** Whether `el` meets the play rule now: ≥ 90% of it visible; or, when it is taller than 85% of the visible height, filling ≥ 85% of it
 *  (and, either way, ≥ 90% of its width — or of the viewport's, if it is wider — on screen). */
export function inFullView(el: Element): boolean {
  const r = el.getBoundingClientRect()
  if (r.width <= 0 || r.height <= 0) return false
  const v = seen()
  const shownH = Math.max(0, Math.min(r.bottom, v.top + v.height) - Math.max(r.top, v.top))
  const shownW = Math.max(0, Math.min(r.right, v.left + v.width) - Math.max(r.left, v.left))
  const across = shownW / Math.min(r.width, v.width)
  const eps = 0.001
  if (r.height > v.height * PLAY_FILL) return across >= PLAY_SHOWN - eps && shownH >= v.height * PLAY_FILL - eps
  return across * (shownH / r.height) >= PLAY_SHOWN - eps
}

/** The share of `el` the visitor sees (its area, against the visual viewport). */
export function shownFraction(el: Element): number {
  const r = el.getBoundingClientRect()
  if (r.width <= 0 || r.height <= 0) return 0
  const v = seen()
  const h = Math.max(0, Math.min(r.bottom, v.top + v.height) - Math.max(r.top, v.top))
  const w = Math.max(0, Math.min(r.right, v.left + v.width) - Math.max(r.left, v.left))
  return (h * w) / (r.height * r.width)
}

/** Reading order: rows top to bottom (two units share a row when they overlap by more than half the shorter one's height), and in a row
 *  left to right — right to left on a right-to-left page. */
function readingOrder(els: HTMLElement[]): HTMLElement[] {
  const boxes = els.map(el => ({ el, r: el.getBoundingClientRect(), rtl: el.closest('[dir]')?.getAttribute('dir') === 'rtl' })).sort((a, b) => a.r.top - b.r.top)
  const rows: (typeof boxes)[] = []
  for (const b of boxes) {
    const row = rows[rows.length - 1], first = row?.[0]
    if (first && Math.min(b.r.bottom, first.r.bottom) - Math.max(b.r.top, first.r.top) > Math.min(b.r.height, first.r.height) / 2) row.push(b)
    else rows.push([b])
  }
  return rows.flatMap(row => row.sort((a, b) => (a.rtl ? b.r.right - a.r.right : a.r.left - b.r.left))).map(b => b.el)
}

// ── ONE ANIMATION AT A TIME ON SCREEN (landing-sections-sequence-1, Dominic 8 Dec 2026) ─────────────────────────────────────────────────
// One coordinator for the whole page: every animated unit of every landing section (the chalkboard's stage, each feature card) is
// registered here by its animator, with its length.
//   • READY: the unit meets the play rule (inFullView) for PLAY_HOLD_MS. It joins the waiting line.
//   • It STARTS at once if no unit is playing, or if the one playing is OFF SCREEN (under 10% visible). Otherwise it waits.
//   • Several waiting: they start in reading order (rows top to bottom, left to right), each as soon as the one before finishes (its
//     length is over — on a timer, so within a frame or two) or the moment the one before leaves the screen.
//   • A unit that leaves the screen while playing finishes silently (it blocks nothing). A waiting unit that leaves the screen drops out of
//     the line, and becomes ready again when it next meets the rule.
// Each unit carries data-seq: "waiting" | "playing" | "done" (the checks read it; no style uses it).
// (Replaces landing-sections-timing-1's whenInFullView and its stagger — 0.6s, then 0.8s in landing-sections-design-2.)
// landing-hero-1 (8 Dec 2026): a unit may bring its own readiness test (`ready`, instead of inFullView) and be a PRIORITY unit — the
// hero: while it has not played and is on screen (≥ 10%), no other unit starts; off screen it blocks nothing.
// landing-capture-1 (9 Dec 2026): a priority unit may bring its own `blocks` test instead of "≥ 10% on screen" — the hero's stops
// blocking once its devices are scrolled past (cut off at the viewport's top), where it cannot play without the visitor scrolling back;
// a section right below it (the chalkboard, fully in view with the hero's foot still showing) no longer waits for nothing.
interface SeqUnit { el: HTMLElement; ms: number; play: () => void; state: 'idle' | 'waiting' | 'playing' | 'done'; since?: number; priority?: boolean; ready?: (el: HTMLElement) => boolean; holdMs?: number; blocks?: (el: HTMLElement) => boolean }
/** playInTurn's options (landing-hero-1): `ready` replaces the in-view rule for these units; `priority` puts them first; `holdMs`
 *  (landing-hero-2) replaces PLAY_HOLD_MS — how long `ready` must hold; `blocks` (landing-capture-1) replaces "≥ 10% on screen" as the
 *  test of whether a priority unit still holds the others back. */
export interface PlayInTurnOptions { priority?: boolean; ready?: (el: HTMLElement) => boolean; holdMs?: number; blocks?: (el: HTMLElement) => boolean }
const seq = {
  units: new Map<HTMLElement, SeqUnit>(),
  io: null as IntersectionObserver | null,
  frame: 0,
  hold: undefined as ReturnType<typeof setTimeout> | undefined,
  ends: new Map<HTMLElement, ReturnType<typeof setTimeout>>(),
}

function seqCheck() {
  seq.frame = 0
  if (seq.hold) { clearTimeout(seq.hold); seq.hold = undefined }
  const now = performance.now()
  let next = Infinity
  for (const u of seq.units.values()) {
    if (u.state === 'idle') {
      if (!(u.ready ? u.ready(u.el) : inFullView(u.el))) { u.since = undefined; continue }
      u.since ??= now
      const left = (u.holdMs ?? PLAY_HOLD_MS) - (now - u.since)
      if (left <= 0) { u.state = 'waiting'; u.since = undefined; u.el.dataset.seq = 'waiting' } else next = Math.min(next, left)
    } else if (u.state === 'waiting' && shownFraction(u.el) < PLAY_GONE) { u.state = 'idle'; delete u.el.dataset.seq }
  }
  if (next < Infinity) seq.hold = setTimeout(seqCheck, next + 4)
  seqPump()
}

function seqPump() {
  const all = [...seq.units.values()]
  if (all.some(u => u.state === 'playing' && shownFraction(u.el) >= PLAY_GONE)) return
  // a priority unit (the hero) not yet played and on screen goes first — and until it does, nothing else starts
  const held = all.find(u => u.priority && (u.state === 'idle' || u.state === 'waiting') && (u.blocks ? u.blocks(u.el) : shownFraction(u.el) >= PLAY_GONE))
  const waiting = held ? (held.state === 'waiting' ? [held] : []) : all.filter(u => u.state === 'waiting')
  if (!waiting.length) return
  const first = seq.units.get(readingOrder(waiting.map(u => u.el))[0])!
  first.state = 'playing'; first.el.dataset.seq = 'playing'
  first.play()
  seq.ends.set(first.el, setTimeout(() => { first.state = 'done'; first.el.dataset.seq = 'done'; seq.ends.delete(first.el); seqCheck() }, first.ms))
  seqSettle()
}

const seqSoon = () => { if (!seq.frame) seq.frame = requestAnimationFrame(seqCheck) }
/** Asks the coordinator to look again now — for a unit whose own `ready` test can turn true without a scroll (the hero's delay). */
export function nudgeTurns(): void { if (seq.io) seqSoon() }

/** Stops watching once every unit has played (or none is left). */
function seqSettle() {
  if ([...seq.units.values()].some(u => u.state !== 'done')) return
  seq.io?.disconnect(); seq.io = null
  window.removeEventListener('scroll', seqSoon); window.removeEventListener('resize', seqSoon)
  window.visualViewport?.removeEventListener('scroll', seqSoon); window.visualViewport?.removeEventListener('resize', seqSoon)
}

/** Registers a section's animated units with the page's coordinator: `play(el)` is called once for each, when its turn comes; `ms(el)` is
 *  its length (its last keyframe's end). Returns the clean-up (the units leave the coordinator; one already playing finishes on its own). */
export function playInTurn(units: readonly HTMLElement[], ms: (el: HTMLElement) => number, play: (el: HTMLElement) => void, options: PlayInTurnOptions = {}): () => void {
  if (!seq.io) {
    seq.io = new IntersectionObserver(seqSoon, { threshold: THRESHOLDS })
    window.addEventListener('scroll', seqSoon, { passive: true }); window.addEventListener('resize', seqSoon, { passive: true })
    window.visualViewport?.addEventListener('scroll', seqSoon, { passive: true }); window.visualViewport?.addEventListener('resize', seqSoon, { passive: true })
  }
  for (const el of units) { seq.units.set(el, { el, ms: ms(el), play: () => play(el), state: 'idle', priority: options.priority, ready: options.ready, holdMs: options.holdMs, blocks: options.blocks }); seq.io.observe(el) }
  seqSoon()
  return () => {
    for (const el of units) { seq.io?.unobserve(el); seq.units.delete(el); const t = seq.ends.get(el); if (t) { clearTimeout(t); seq.ends.delete(el) } }
    seqSettle()
    seqSoon()
  }
}
