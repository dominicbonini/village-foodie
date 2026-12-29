// lib/loyalty/wallet/strip.ts — loyalty-2 stage 2 (25 December 2026, docs/loyalty-2-report.md): the Apple Wallet STRIP IMAGE — the
// card's stamps drawn server-side exactly as the order confirmation draws them, on the card's colour. loyalty-3: rows of up to 4 (5 for
// targets of 10, 15 or 20) — lib/loyalty/rows.ts. stamps-colour-1 (29 December 2026, docs/stamps-colour-1-report.md): IN COLOUR —
// earned = a white circle with the picture filling it (the logo 100% inside a thin white ring; an emoji / star / heart / flame ~70%);
// to go = a dashed circle with the same picture faded (greyscale, 28%). The picture is the logo stamp (lib/loyalty/mark.ts) or the
// emoji's bundled Noto SVG (lib/loyalty/picture-server.ts) — the same files the pages show.
import 'server-only'
import sharp from 'sharp'
import { stampRowSizes } from '../rows'

/** Apple's store-card strip: 375 × 123 points (750 × 246 at @2x, 1125 × 369 at @3x). */
export const STRIP_W = 375, STRIP_H = 123

export type StripMark = { kind: 'logo'; png: Buffer } | { kind: 'emoji'; svg: Buffer }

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

/** The share of an earned stamp's circle the picture fills: the logo 100% (inside the ring), an emoji ~70%. Faded = to go. */
export const EMOJI_SHARE = 0.7, FADED_OPACITY = 0.28
/** The picture as a size×size RGBA image: in colour, or faded (greyscale at 28%) for a stamp to go. */
export async function stampPicture(mark: StripMark, size: number, ring: number, faded: boolean): Promise<Buffer> {
  const inner = mark.kind === 'logo' ? Math.max(1, size - 2 * ring) : Math.max(1, Math.round(size * EMOJI_SHARE))
  const src = mark.kind === 'logo' ? mark.png : mark.svg
  const { data, info } = await sharp(src, mark.kind === 'emoji' ? { density: 300 } : {}).resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  if (faded) for (let i = 0; i < data.length; i += 4) {
    const l = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])
    data[i] = data[i + 1] = data[i + 2] = l
    data[i + 3] = Math.round(data[i + 3] * FADED_OPACITY)
  }
  const img = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer()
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
  const earned = await stampPicture(a.mark, d, sw, false)
  const toGo = await stampPicture(a.mark, d, sw, true)
  return sharp(base).composite(cells.map((c, i) => ({ input: i < filled ? earned : toGo, left: c.x, top: c.y }))).png().toBuffer()
}
