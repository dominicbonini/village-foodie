'use client'
// components/loyalty/StampCard.tsx — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): THE STAMP CARD, drawn the same everywhere
// (Manage › Settings › Loyalty's preview, the customer's order confirmation, the dashboard's Loyalty panel). The card is in the truck's
// colour; each circle is a stamp.
// stamps-colour-1 (29 December 2026, docs/stamps-colour-1-report.md, board 2i): IN COLOUR. EARNED = a white circle with the picture
// filling it — the truck's logo in full colour (100%, inside a thin white ring; /api/loyalty/stamp/<truck>, already cropped to a circle,
// a wide logo fitted inside it) or the emoji / star / heart / flame (~70%, the bundled Noto Color Emoji SVG, so it looks the same on
// every phone); TO GO = a dashed circle with the same picture faded (greyscale, 28%). 44 px circles; the rows rule is lib/loyalty/rows.ts,
// the same as the Wallet strip (lib/loyalty/wallet/strip.ts draws the same look server-side).
import type { ReactNode } from 'react'
import { stampRowSizes } from '@/lib/loyalty/rows'

export type StampLook = { kind: 'logo'; url: string } | { kind: 'emoji'; emoji: string; src: string }

export const STAMP_PX = 44
const RING = 2
const EMOJI_SHARE = 0.7
const FADED = 'grayscale(1) opacity(0.28)'

/** The picture alone (no circle), sized to its box: the logo stamp fills it as a circle; an emoji is drawn at `size`. */
export function StampPicture({ look, size, faded = false }: { look: StampLook; size: number; faded?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a tiny fixed-size picture (an SVG / a cached PNG), not a content image
    <img src={look.kind === 'logo' ? look.url : look.src} alt="" aria-hidden="true" width={size} height={size} draggable={false}
      data-stamp-picture={look.kind}
      style={{ display: 'block', width: size, height: size, borderRadius: look.kind === 'logo' ? '9999px' : undefined, objectFit: 'contain', filter: faded ? FADED : undefined }} />
  )
}

/** One stamp: earned (white circle, picture filling it) or to go (dashed circle, picture faded). */
export function Stamp({ look, on, label, size = STAMP_PX }: { look: StampLook; on: boolean; label: string; size?: number }) {
  const inner = look.kind === 'logo' ? size - 2 * RING : Math.round(size * EMOJI_SHARE)
  return (
    <li aria-label={label} data-stamp={on ? 'earned' : 'empty'}
      className="flex items-center justify-center rounded-full shrink-0 box-border"
      style={{ width: size, height: size, background: on ? '#fff' : 'transparent', border: on ? `${RING}px solid #fff` : `${RING}px dashed rgba(255,255,255,0.55)` }}>
      <StampPicture look={look} size={inner} faded={!on} />
    </li>
  )
}

export function StampCircles({ look, target, filled, earnedLabel, emptyLabel }: { look: StampLook; target: number; filled: number; earnedLabel: string; emptyLabel: string }) {
  // loyalty-3: rows of up to 4 (5 for 10, 15 or 20), spread evenly — lib/loyalty/rows.ts, the same as the Wallet strip
  const sizes = stampRowSizes(target)
  const n = sizes.reduce((a, b) => a + b, 0)
  const starts = sizes.map((_, r) => sizes.slice(0, r).reduce((a, b) => a + b, 0))
  return (
    <div className="space-y-2" data-stamp-circles="" data-filled={Math.min(filled, n)} data-target={n} data-rows={sizes.join('+')} data-stamp-kind={look.kind}>
      {sizes.map((size, r) => {
        const start = starts[r]
        return (
          <ul key={r} className="flex gap-2" data-stamp-row={r}>
            {Array.from({ length: size }, (_, j) => {
              const i = start + j
              const on = i < filled
              return <Stamp key={i} look={look} on={on} label={on ? earnedLabel : emptyLabel} />
            })}
          </ul>
        )
      })}
    </div>
  )
}

/** The card itself: a title, the circles, then lines (each a short sentence). */
export function StampCard({ colour, title, look, target, filled, earnedLabel, emptyLabel, top, children }: {
  colour: string; title: string; look: StampLook; target: number; filled: number; earnedLabel: string; emptyLabel: string; top?: ReactNode; children?: ReactNode
}) {
  return (
    <div className="rounded-2xl p-4 text-white space-y-3" style={{ background: colour }} data-stamp-card="">
      <p className="text-base font-bold leading-snug">{title}</p>
      {top}
      <StampCircles look={look} target={target} filled={filled} earnedLabel={earnedLabel} emptyLabel={emptyLabel} />
      {children}
    </div>
  )
}
