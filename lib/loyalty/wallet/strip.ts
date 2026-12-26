// lib/loyalty/wallet/strip.ts — loyalty-2 stage 2 (25 December 2026, docs/loyalty-2-report.md): the Apple Wallet STRIP IMAGE — the
// card's stamps drawn server-side exactly as the order confirmation draws them: earned = the black mark on a white circle; to go = a faint
// (28%) white mark in a dashed white circle; on the card's colour. loyalty-3: rows of up to 4 (5 for targets of 10, 15 or 20) — lib/loyalty/rows.ts.
// The mark is the truck's logo mark (lib/loyalty/mark.ts: black ink on transparent) or one of the stamp icons (lib/loyalty/icons.ts).
import 'server-only'
import sharp from 'sharp'
import { iconSvg, type StampIcon } from '../icons'
import { stampRowSizes } from '../rows'

/** Apple's store-card strip: 375 × 123 points (750 × 246 at @2x, 1125 × 369 at @3x). */
export const STRIP_W = 375, STRIP_H = 123

export type StripMark = { kind: 'logo'; png: Buffer } | { kind: 'icon'; icon: StampIcon }

/** The circles' geometry at `scale` (1, 2 or 3): loyalty-3 — rows of up to 4 (5 for 10, 15 or 20), as on every card (lib/loyalty/rows.ts). */
export function stripLayout(target: number, scale: number): { d: number; cells: { x: number; y: number }[] } {
  const W = STRIP_W * scale, H = STRIP_H * scale
  const sizes = stampRowSizes(target)
  const rows = sizes.length
  const perRow = Math.max(...sizes)
  const gap = 8 * scale, margin = 12 * scale
  const d = Math.floor(Math.min((W - 2 * margin - (perRow - 1) * gap) / perRow, (H - 2 * margin - (rows - 1) * gap) / rows, 48 * scale))
  const cells: { x: number; y: number }[] = []
  const blockH = rows * d + (rows - 1) * gap
  sizes.forEach((inRow, r) => {
    const rowW = inRow * d + (inRow - 1) * gap
    for (let c = 0; c < inRow; c++) cells.push({ x: Math.round((W - rowW) / 2 + c * (d + gap)), y: Math.round((H - blockH) / 2 + r * (d + gap)) })
  })
  return { d, cells }
}

/** The mark as a size×size RGBA image in one colour (black or white) at `opacity`. */
async function markImage(mark: StripMark, size: number, colour: 'black' | 'white', opacity: number): Promise<Buffer> {
  const inner = Math.round(size * 0.62)
  let alpha: Buffer
  if (mark.kind === 'logo') {
    alpha = await sharp(mark.png).resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).ensureAlpha().extractChannel(3).raw().toBuffer()
  } else {
    alpha = await sharp(Buffer.from(iconSvg(mark.icon, inner, '#000'))).resize(inner, inner).ensureAlpha().extractChannel(3).raw().toBuffer()
  }
  if (opacity < 1) for (let i = 0; i < alpha.length; i++) alpha[i] = Math.round(alpha[i] * opacity)
  const v = colour === 'white' ? 255 : 0
  const img = await sharp({ create: { width: inner, height: inner, channels: 3, background: { r: v, g: v, b: v } } })
    .joinChannel(alpha, { raw: { width: inner, height: inner, channels: 1 } }).png().toBuffer()
  const pad = size - inner
  return sharp(img).extend({ top: Math.floor(pad / 2), bottom: Math.ceil(pad / 2), left: Math.floor(pad / 2), right: Math.ceil(pad / 2), background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
}

/** The strip PNG at `scale`: the card colour, `target` circles, the first `filled` earned. */
export async function stripPng(a: { colour: string; target: number; filled: number; mark: StripMark; scale?: number }): Promise<Buffer> {
  const scale = a.scale ?? 2
  const W = STRIP_W * scale, H = STRIP_H * scale
  const { d, cells } = stripLayout(a.target, scale)
  const filled = Math.max(0, Math.min(cells.length, a.filled))
  const sw = Math.max(1, Math.round(1.5 * scale)), r = d / 2
  const circles = cells.map((c, i) => i < filled
    ? `<circle cx="${c.x + r}" cy="${c.y + r}" r="${r}" fill="#ffffff"/>`
    : `<circle cx="${c.x + r}" cy="${c.y + r}" r="${r - sw / 2}" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="${sw}" stroke-dasharray="${3 * scale} ${2.5 * scale}"/>`).join('')
  const base = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="${a.colour}"/>${circles}</svg>`)
  const earned = await markImage(a.mark, d, 'black', 1)
  const toGo = await markImage(a.mark, d, 'white', 0.28)
  return sharp(base).composite(cells.map((c, i) => ({ input: i < filled ? earned : toGo, left: c.x, top: c.y }))).png().toBuffer()
}
