// lib/loyalty/mark.ts — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): THE LOGO STAMP and THE CARD'S COLOUR, server-side.
//
// THE LOGO STAMP — stamps-colour-1 (29 December 2026, docs/stamps-colour-1-report.md, board 2i): the truck's real logo IN FULL COLOUR,
// flattened on white, trimmed of its plain border and cropped to a circle that it FILLS (a page draws a thin white ring round it). A
// wide logo (a wordmark: more than 1.2 : 1 either way) is never cut off: it is fitted INSIDE the white circle instead. One 256 px PNG,
// transparent outside the circle, cached; served by /api/loyalty/stamp/<truck> and drawn into the Wallet strip. (loyalty-2's "logo
// turned into one black shape" — the mask, its ink / photo checks and the "doesn't work well this small" fallback — is gone.)
//
// THE COLOUR: there is no truck colour in HatchGrab (no column, no setting), so the card takes the logo's dominant colour, darkened
// until white text on it reads (contrast ≥ 4.5:1); no logo, or a black/white/grey one → navy #0F2440 (loyalty-3; was HatchGrab's dark
// orange).
import 'server-only'
import sharp from 'sharp'

/** The logo stamp's size (px, square; the circle fills it). */
export const STAMP_PX = 256
/** Wider (or taller) than this after trimming: fitted inside the circle instead of filling it. */
export const WIDE_ASPECT = 1.2
// loyalty-3 (26 December 2026, the loyalty-2 review): no logo (or a grey one) → navy #0F2440 (contrast with white 15.9:1), not orange.
export const DEFAULT_CARD_COLOUR = '#0F2440'

export interface LogoStamp { ok: boolean; fit: 'fill' | 'inside' | null; aspect: number; png: Buffer | null; colour: string | null }

// ── colour ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
export const luminance = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
export const contrastWithWhite = (r: number, g: number, b: number) => 1.05 / (luminance(r, g, b) + 0.05)
const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()

/** A colour white text can sit on: darken (keeping the hue) until the contrast is at least 4.5:1. Greys → null (no colour of its own). */
export function cardColourFrom(r: number, g: number, b: number): string | null {
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const sat = max === 0 ? 0 : (max - min) / max
  if (sat < 0.25 || max < 40) return null
  return darkenForWhite(r, g, b)
}
/** loyalty-3: darkened (hue kept) until white text has AT LEAST 4.5:1 — checked on the rounded colour that is actually used. */
export function darkenForWhite(r: number, g: number, b: number): string {
  for (let k = 1; k > 0; k -= 0.02) {
    const rr = Math.round(r * k), gg = Math.round(g * k), bb = Math.round(b * k)
    if (contrastWithWhite(rr, gg, bb) >= 4.5) return hex(rr, gg, bb)
  }
  return '#000000'
}
/** Any card colour made safe for white text (a stored or computed one): darkened until 4.5:1; unreadable input → navy. */
export function readableCardColour(c: string | null | undefined): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(c ?? '').trim())
  if (!m) return DEFAULT_CARD_COLOUR
  return darkenForWhite(parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16))
}

// ── the logo stamp ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** The logo's dominant saturated colour (bins of 16 per channel, averaged), as a card colour white text reads on — or null. */
async function logoColour(input: Buffer): Promise<string | null> {
  const { data, info } = await sharp(input, { failOn: 'none' }).flatten({ background: '#ffffff' }).removeAlpha()
    .resize(256, 256, { fit: 'inside' }).raw().toBuffer({ resolveWithObject: true })
  const W = info.width, H = info.height, C = info.channels
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>()
  for (let i = 0, p = 0; p < W * H; i += C, p++) {
    const r = data[i], g = data[i + 1] ?? r, b = data[i + 2] ?? r
    const max = Math.max(r, g, b), min = Math.min(r, g, b)
    if (max >= 40 && (max - min) / max >= 0.25) {
      const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
      const e = bins.get(k) ?? { n: 0, r: 0, g: 0, b: 0 }
      e.n++; e.r += r; e.g += g; e.b += b; bins.set(k, e)
    }
  }
  let top: { n: number; r: number; g: number; b: number } | null = null
  for (const e of bins.values()) if (!top || e.n > top.n) top = e
  return top && top.n >= W * H * 0.01 ? cardColourFrom(top.r / top.n, top.g / top.n, top.b / top.n) : null
}

const circleMask = (px: number) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}"><circle cx="${px / 2}" cy="${px / 2}" r="${px / 2}" fill="#fff"/></svg>`)

/** A logo image (any format sharp reads) → the stamp: full colour on white, cropped to a circle it fills (or, wide, fitted inside it),
 *  transparent outside the circle; plus the card colour. Never throws. */
export async function logoToStamp(input: Buffer, px = STAMP_PX): Promise<LogoStamp> {
  try {
    const flat = await sharp(input, { failOn: 'none' }).flatten({ background: '#ffffff' }).removeAlpha().png().toBuffer()
    let trimmed = flat
    try { trimmed = await sharp(flat).trim({ background: '#ffffff', threshold: 12 }).png().toBuffer() } catch { /* all one colour: keep it whole */ }
    const meta = await sharp(trimmed).metadata()
    const w = meta.width ?? 0, h = meta.height ?? 0
    if (!w || !h) return { ok: false, fit: null, aspect: 0, png: null, colour: null }
    const aspect = Math.max(w, h) / Math.min(w, h)
    const fit: 'fill' | 'inside' = aspect > WIDE_ASPECT ? 'inside' : 'fill'
    let square: Buffer
    if (fit === 'fill') {
      square = await sharp(trimmed).resize(px, px, { fit: 'cover', position: 'centre' }).png().toBuffer()
    } else {
      // fitted inside the circle: the logo's box (its diagonal at 88% of the diameter), centred on white
      const k = (px * 0.88) / Math.hypot(w, h)
      const fw = Math.max(1, Math.round(w * k)), fh = Math.max(1, Math.round(h * k))
      const logo = await sharp(trimmed).resize(fw, fh, { fit: 'fill' }).png().toBuffer()
      square = await sharp({ create: { width: px, height: px, channels: 3, background: '#ffffff' } })
        .composite([{ input: logo, left: Math.floor((px - fw) / 2), top: Math.floor((px - fh) / 2) }]).png().toBuffer()
    }
    const png = await sharp(square).ensureAlpha().composite([{ input: circleMask(px), blend: 'dest-in' }]).png().toBuffer()
    return { ok: true, fit, aspect, png, colour: await logoColour(input) }
  } catch {
    return { ok: false, fit: null, aspect: 0, png: null, colour: null }
  }
}

// ── the cache (per server instance; the route also sends long-lived cache headers keyed on the logo's path) ─────────────────
const cache = new Map<string, { at: number; result: LogoStamp }>()
const CACHE_MAX = 200, CACHE_MS = 6 * 3600_000

/** The logo stamp for a logo URL (fetched from the truck's public media bucket), cached by URL. */
export async function stampForLogo(url: string, fetchImpl: typeof fetch = fetch): Promise<LogoStamp> {
  const hit = cache.get(url)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.result
  let result: LogoStamp
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error(String(res.status))
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length > 8 * 1024 * 1024) throw new Error('too big')
    result = await logoToStamp(buf)
  } catch {
    result = { ok: false, fit: null, aspect: 0, png: null, colour: null }
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string)
  cache.set(url, { at: Date.now(), result })
  return result
}
