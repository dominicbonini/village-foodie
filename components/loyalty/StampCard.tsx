'use client'
// components/loyalty/StampCard.tsx — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): THE STAMP CARD, drawn the same everywhere
// (Manage › Settings › Loyalty's preview and the customer's order confirmation). The card is in the truck's colour; each circle is a
// stamp: EARNED = the black mark on a white circle; TO GO = the white mark at 28% opacity in a dashed circle. The mark is the truck's
// logo turned into one black shape on the server (/api/loyalty/mark/<truck>, a PNG mask) or one of our icons — drawn with a CSS mask,
// so one image serves both colours.
import type { ReactNode } from 'react'
import { iconDataUrl, type StampIcon } from '@/lib/loyalty/icons'
import { stampRowSizes } from '@/lib/loyalty/rows'

export type StampLook = { kind: 'logo'; url: string } | { kind: 'icon'; icon: StampIcon }

const maskOf = (look: StampLook) => look.kind === 'logo' ? look.url : iconDataUrl(look.icon)

/** One mark, in one colour, sized to its box (the mask keeps the shape, the background paints it). */
export function StampMark({ look, colour, size, opacity = 1 }: { look: StampLook; colour: string; size: number; opacity?: number }) {
  const url = `url("${maskOf(look)}")`
  return (
    <span aria-hidden="true" style={{
      display: 'block', width: size, height: size, background: colour, opacity,
      WebkitMaskImage: url, maskImage: url, WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
      WebkitMaskPosition: 'center', maskPosition: 'center', WebkitMaskSize: 'contain', maskSize: 'contain',
    }} />
  )
}

export function StampCircles({ look, target, filled, earnedLabel, emptyLabel }: { look: StampLook; target: number; filled: number; earnedLabel: string; emptyLabel: string }) {
  // loyalty-3: rows of up to 4 (5 for 10, 15 or 20), spread evenly — lib/loyalty/rows.ts, the same as the Wallet strip
  const sizes = stampRowSizes(target)
  const n = sizes.reduce((a, b) => a + b, 0)
  const starts = sizes.map((_, r) => sizes.slice(0, r).reduce((a, b) => a + b, 0))
  return (
    <div className="space-y-2" data-stamp-circles="" data-filled={Math.min(filled, n)} data-target={n} data-rows={sizes.join('+')}>
      {sizes.map((size, r) => {
        const start = starts[r]
        return (
          <ul key={r} className="flex gap-2" data-stamp-row={r}>
            {Array.from({ length: size }, (_, j) => {
              const i = start + j
              const on = i < filled
              return (
                <li key={i} aria-label={on ? earnedLabel : emptyLabel} data-stamp={on ? 'earned' : 'empty'}
                  className="flex items-center justify-center rounded-full"
                  style={{ width: 34, height: 34, background: on ? '#fff' : 'transparent', border: on ? '2px solid #fff' : '2px dashed rgba(255,255,255,0.55)' }}>
                  <StampMark look={look} colour={on ? '#000' : '#fff'} opacity={on ? 1 : 0.28} size={20} />
                </li>
              )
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
