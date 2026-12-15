// components/public/landing/what-it-does-animator.ts — landing-sections-perf-1 (8 December 2026, docs/landing-sections-perf-1-report.md);
// the queue replaced by the play rule in landing-sections-timing-1 (8 December 2026, docs/landing-sections-timing-1-report.md).
// THE FEATURE CARDS' ANIMATOR — its own chunk, import()ed by WhatItDoesIsland.tsx only when the section is within 800px of the viewport
// and the visitor has not asked for less. It works on the server-rendered DOM through each card's data-state ("final" → "armed" → "go");
// every visual is CSS (what-it-does.module.css).
//
// EACH CARD PLAYS ONCE, ONE AT A TIME ON SCREEN (landing-sections-sequence-1). Every card is armed at once (its start state), then handed
// to the page's coordinator (./section-motion.ts playInTurn) with its length: a card becomes ready when it is properly in view (≥ 90%
// visible, or filling ≥ 85% of a short viewport, for 150ms) and starts when no other unit on screen is playing — cards ready together go
// in reading order, each as soon as the one before ends (desktop: capacity then times — landing-page-10; devices, social, then WhatsApp). A card that
// leaves the screen while playing finishes silently. (It replaced landing-sections-timing-1's stagger — 0.6s, then 0.8s.) When a card's
// last keyframe has ended (CARD_MS — keep in step with the CSS) it gets data-done="1", which changes nothing visible.
import { playInTurn } from './section-motion'

/** Each card's length from its own start (ms) = its last keyframe's end in what-it-does.module.css. Indexed by data-card (not DOM order): times, capacity, devices,
 *  social, WhatsApp, no signal. Times 2.85s (landing-sections-polish-1: pop-ins 0.5s, 0.45s apart; 12:45 already full; the selection at 2.4s);
 *  devices 2.1s (landing-sections-design-2); social 3.4s and no signal 2.92s (landing-sections-timing-1). */
const CARD_MS = [2850, 2400, 2100, 3400, 1950, 2920] as const

/** Arms every card and hands them to the page's coordinator. Returns the clean-up. */
export function animateWhatItDoes(section: HTMLElement): () => void {
  const cards = [...section.querySelectorAll<HTMLElement>('[data-card]')]
  const ends: ReturnType<typeof setTimeout>[] = []
  const length = (card: HTMLElement) => CARD_MS[Number(card.dataset.card)] ?? 0
  for (const c of cards) c.dataset.state = 'armed'
  const stop = playInTurn(cards, length, card => {
    card.dataset.state = 'go'
    ends.push(setTimeout(() => { card.dataset.done = '1' }, length(card)))
  })
  return () => { stop(); ends.forEach(clearTimeout) }
}
