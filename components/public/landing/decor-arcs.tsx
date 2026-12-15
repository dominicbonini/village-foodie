// components/public/landing/decor-arcs.tsx — landing-page-13 (10 December 2026, docs/landing-page-13-report.md)
// THE THIN DECORATIVE ARCS from the designer's Figma (figma-getting-going.png, figma-feature-cards-curves.png): white at low opacity at
// the bottom-left of Getting going's navy band, and two in orange at low opacity behind the cards of "Everything else you need" (More;
// desktop and tablets) or "What it does" (phones).
// BACKGROUND WORK — only the new landing's sections use them; nothing on the live landing.
//
// 🔴 DECORATIVE ONLY: aria-hidden, no text, pointer-events none; an absolutely positioned layer (inset 0, overflow hidden) — clipped to its
// section, out of the flow (no layout shift), painted BEHIND the section's content (the content sits above it, z-index 1). They never
// cross text: Getting going's arc stays inside the band's bottom padding wherever the steps' text can be (desktop: below 110px of the
// 120px padding; phones: below 55px of 64px), and the card arcs run along the bottom and the sides, behind the cards' opaque fill (the
// sections' headings, lines and links are above them). RIGHT TO LEFT: each drawing is anchored to the inline start / end and mirrored.
// 35.ap-1: a server component, no script. Geometry in CSS px (viewBox = the box), so the strokes never scale.
import s from './decor-arcs.module.css'

/** Getting going: one white arc at the bottom-left (bottom-right in RTL). Desktop 320 × 120 box; phones 180 × 60. */
export function GettingGoingArcs() {
  return (
    <div className={s.layer} aria-hidden="true" data-decor-arcs="getting-going">
      {/* desktop: a circle centred 40px in and 260px below the band's bottom, r 370 → 110px tall at most, meets the bottom 303px in */}
      <svg className={`${s.arc} ${s.start} ${s.ggWide}`} width="320" height="120" viewBox="0 0 320 120" focusable="false">
        <path d="M0 12.2A370 370 0 0 1 303 120" />
      </svg>
      {/* phones: centred 20px in and 170px below, r 225 → 55px tall at most, meets the bottom 167px in */}
      <svg className={`${s.arc} ${s.start} ${s.ggNarrow}`} width="180" height="60" viewBox="0 0 180 60" focusable="false">
        <path d="M0 5.9A225 225 0 0 1 167.4 60" />
      </svg>
    </div>
  )
}

/** The orange card arcs: a double arc at the bottom-left and one at the bottom-right (mirrored in RTL), behind the cards.
 *  Dominic, 10 Dec 2026 (landing-page-13): on desktop and tablets (760px and up) they sit in "Everything else you need" (More) — What it
 *  does and More are both cream there, so arcs clipped at What it does' bottom edge stopped abruptly mid-cream; More's bottom edge meets
 *  Getting going's navy. On phones More is a white band with its link at the bottom, so there they stay behind What it does' cards (its
 *  bottom edge meets More's white). `where` picks the section; each copy shows only at its own widths. */
export function CardArcs({ where }: { where: 'what-it-does' | 'more' }) {
  return (
    <div className={`${s.layer} ${where === 'more' ? s.wideOnly : s.narrowOnly}`} aria-hidden="true" data-decor-arcs={where}>
      {/* bottom-left: circles centred 60px outside the start edge and 260px below the bottom, r 520 / 510 (256px tall at the edge, meeting the bottom ≈ 390px in) */}
      <svg className={`${s.arc} ${s.start} ${s.card}`} width="420" height="300" viewBox="0 0 420 300" focusable="false">
        <path d="M0 43.5A520 520 0 0 1 390 300" />
        <path d="M0 53.5A510 510 0 0 1 378.7 300" />
      </svg>
      {/* bottom-right: circles centred 60px outside the end edge and 300px below the bottom, r 580 / 570 (277px tall at the edge, meeting the bottom ≈ 436px in) */}
      <svg className={`${s.arc} ${s.end} ${s.card}`} width="500" height="320" viewBox="0 0 500 320" focusable="false">
        <path d="M500 43.1A580 580 0 0 0 63.6 320" />
        <path d="M500 53.2A570 570 0 0 0 75.3 320" />
      </svg>
    </div>
  )
}
