// components/public/landing/chalkboard-animator.ts — landing-sections-perf-1 (8 December 2026, docs/landing-sections-perf-1-report.md);
// landing-capture-1 (9 December 2026, docs/landing-capture-1-report.md): the phone-camera version and its play rule.
// THE "SEE YOUR MENU LIVE" SECTION'S ANIMATOR — its own chunk, import()ed by ChalkboardIsland.tsx only when the section is within 800px
// of the viewport and the visitor has not asked for less. It works on the server-rendered DOM through one attribute; every visual is
// CSS (chalkboard-to-menu.module.css, keyed on data-phase):
//   • data-phase="armed" at once — the animated parts take their start positions (the phone below and hidden, the menu page down);
//   • data-phase="go" when the VISUAL (data-stage: the board and the phone) has its turn in the page's coordinator (./section-motion.ts
//     playInTurn) — ready only when the WHOLE visual has been at least 99% visible for 400ms (taller than the visible viewport: the
//     coordinator's rule, filling ≥ 85% of it), the hero's rule (landing-hero-2). The keyframes run once and hold their end.
import { inFullView, playInTurn, shownFraction } from './section-motion'

/** The whole sequence: Place order at 5.20s plus its 0.35s (the last keyframe in the stylesheet). The coordinator holds the next unit until then. */
const LENGTH_MS = 5550
/** How much of the visual must be visible … */
const FULL = 0.99
/** … and for how long, before it plays. */
const HOLD_MS = 400

/** The visual meets the rule: ≥ 99% visible; taller than the visible viewport, the coordinator's rule (fills ≥ 85% of it). */
function visualInView(stage: Element): boolean {
  const vh = window.visualViewport?.height ?? window.innerHeight
  return stage.getBoundingClientRect().height > vh ? inFullView(stage) : shownFraction(stage) >= FULL
}

/** Arms the section and plays it once when its visual's turn comes. Returns the clean-up. */
export function animateChalkboard(section: HTMLElement): () => void {
  const stage = section.querySelector<HTMLElement>('[data-stage]') ?? section
  section.dataset.phase = 'armed'
  return playInTurn([stage], () => LENGTH_MS, () => { section.dataset.phase = 'go' }, { ready: visualInView, holdMs: HOLD_MS })
}
