// components/public/landing/hero-animator.ts — landing-hero-1 (8 December 2026, docs/landing-hero-1-report.md); landing-hero-3
// THE HERO'S ANIMATOR — its own chunk, import()ed by HeroIsland.tsx only after the window's load event and an idle moment, and run by
// the page's play coordinator when the hero's turn comes. Every visual is CSS (hero.module.css, keyed on the section's data-phase):
// this only switches the section to "go", once. The timeline (seconds from the start; transform / opacity / clip-path only):
//   0.40–1.70 the menu scrolls up 78px · 1.80 a tap on Margherita (the row tints) · 2.15–2.60 the dish screen slides in, the menu
//   shifts 30% behind it · 3.00 a tap on 17:30, 3.15 the selection moves from 17:15 · 3.85 a tap on "Place order · £8.50", 3.95 it
//   presses, 4.05 "Order placed ✓", 6.15 back · 4.25–5.00 the ticket flies to the tablet · 4.75–5.15 the rows from 17:45 slide down a row
//   and the card grows a row · 4.95 Ben Hughes's New row (orange tint fading 5.40–7.60) · 5.05 Orders 5 → 6, New 0 → 1. Then still.
//   (landing-hero-3: the v3 words; the timings unchanged.)

/** Plays the hero once (its data-phase "go"). */
export function playHero(section: HTMLElement): void {
  section.dataset.phase = 'go'
}
