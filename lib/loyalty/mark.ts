// lib/loyalty/mark.ts — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): THE STAMP MARK and THE CARD'S COLOUR, server-side.
//
// THE MARK (Dominic): the truck's existing logo turned into a single black mark — flattened on white, greyscale, thresholded, trimmed and
// fitted in a circle — and cached. It is returned as a MASK (black ink, transparent elsewhere) so a page can draw it black on a white
// circle (an earned stamp) or faint white in a dashed circle (a stamp to go) with one image.
// A poor result falls back to an icon automatically: ink under ~5% or over ~70% of the trimmed area, or wider than 2.5:1. Settings then
// says "Your logo doesn't work well this small, so we've used an icon. You can change it."
//
// THE COLOUR: there is no truck colour in HatchGrab (no column, no setting), so the card takes the logo's dominant colour, darkened
// until white text on it reads (contrast ≥ 4.5:1); no logo, or a black/white/grey one → navy #0F2440 (loyalty-3; was HatchGrab's dark
// orange).
import 'server-only'
import sharp from 'sharp'
import { iconForCuisine, type StampIcon } from './icons'
import type { StampStyle } from './model'

export const MARK_SIZE = 128
export const INK_MIN = 0.05
export const INK_MAX = 0.70
export const ASPECT_MAX = 2.5
/** More than this share of the trimmed box's edge inked = a dark plate or a photo (a black square at stamp size). */
export const EDGE_MAX = 0.6
/** A photo: over 45% mid-tones and a weak split into ink and paper (Otsu separability under 0.85). */
export const PHOTO_MID = 0.45
export const PHOTO_SPLIT = 0.85
// loyalty-3 (26 December 2026, the loyalty-2 review): no logo (or a grey one) → navy #0F2440 (contrast with white 15.9:1), not orange.
export const DEFAULT_CARD_COLOUR = '#0F2440'

export interface MarkResult { ok: boolean; reason: 'ok' | 'ink_low' | 'ink_high' | 'too_wide' | 'photo' | 'unreadable'; ink: number; aspect: number; png: Buffer | null; colour: string | null }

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

// ── the mark ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Otsu's threshold over a greyscale histogram. */
function otsu(hist: number[], total: number): number {
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let sumB = 0, wB = 0, best = 0, cut = 128
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue
    const wF = total - wB; if (!wF) break
    sumB += t * hist[t]
    const mB = sumB / wB, mF = (sum - sumB) / wF
    const between = wB * wF * (mB - mF) ** 2
    if (between > best) { best = between; cut = t }
  }
  return cut
}

/** Turn a logo image (any format sharp reads) into the stamp mask, with its quality check and the card colour. Never throws. */
export async function logoToMark(input: Buffer): Promise<MarkResult> {
  try {
    const { data, info } = await sharp(input, { failOn: 'none' }).flatten({ background: '#ffffff' }).removeAlpha()
      .resize(256, 256, { fit: 'inside' }).raw().toBuffer({ resolveWithObject: true })
    const W = info.width, H = info.height, C = info.channels
    // the colour: the most common saturated colour (bins of 16 per channel), averaged
    const bins = new Map<number, { n: number; r: number; g: number; b: number }>()
    const lum = new Uint8Array(W * H)
    const hist = new Array<number>(256).fill(0)
    for (let i = 0, p = 0; p < W * H; i += C, p++) {
      const r = data[i], g = data[i + 1] ?? r, b = data[i + 2] ?? r
      const l = Math.round(0.299 * r + 0.587 * g + 0.114 * b)
      lum[p] = l; hist[l]++
      const max = Math.max(r, g, b), min = Math.min(r, g, b)
      if (max >= 40 && (max - min) / max >= 0.25) {
        const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
        const e = bins.get(k) ?? { n: 0, r: 0, g: 0, b: 0 }
        e.n++; e.r += r; e.g += g; e.b += b; bins.set(k, e)
      }
    }
    let top: { n: number; r: number; g: number; b: number } | null = null
    for (const e of bins.values()) if (!top || e.n > top.n) top = e
    const colour = top && top.n >= W * H * 0.01 ? cardColourFrom(top.r / top.n, top.g / top.n, top.b / top.n) : null
    // the ink: darker than Otsu's threshold (never above 230, so a near-white page is not all ink)
    const cut = Math.min(230, otsu(hist, W * H))
    // a photo, not a logo: lots of mid-tones and no clean split into ink and paper (Otsu's separability)
    const N = W * H
    let lsum = 0, lsq = 0, midTones = 0
    for (let i = 0; i < 256; i++) { lsum += i * hist[i]; lsq += i * i * hist[i]; if (i >= 60 && i < 196) midTones += hist[i] }
    const varT = lsq / N - (lsum / N) ** 2
    let wb = 0, sb = 0
    for (let i = 0; i <= cut; i++) { wb += hist[i]; sb += i * hist[i] }
    const wf = N - wb
    const between = wb && wf ? (wb / N) * (wf / N) * (sb / wb - (lsum - sb) / wf) ** 2 : 0
    const photo = midTones / N > PHOTO_MID && (varT > 0 ? between / varT : 1) < PHOTO_SPLIT
    let x0 = W, y0 = H, x1 = -1, y1 = -1
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (lum[y * W + x] <= cut) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
    }
    if (x1 < 0) return { ok: false, reason: 'ink_low', ink: 0, aspect: 0, png: null, colour }
    const w = x1 - x0 + 1, h = y1 - y0 + 1
    const mask = Buffer.alloc(w * h)
    let ink = 0
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const on = lum[(y + y0) * W + (x + x0)] <= cut
      if (on) { mask[y * w + x] = 255; ink++ }
    }
    const coverage = ink / (w * h)
    const aspect = Math.max(w, h) / Math.max(1, Math.min(w, h))
    // a logo printed on a dark rectangle (or a photo) inks the whole edge of its box: at stamp size it reads as a black square
    let edgeInk = 0, edgeAll = 0
    for (let x = 0; x < w; x++) { edgeAll += 2; edgeInk += (mask[x] ? 1 : 0) + (mask[(h - 1) * w + x] ? 1 : 0) }
    for (let y = 1; y < h - 1; y++) { edgeAll += 2; edgeInk += (mask[y * w] ? 1 : 0) + (mask[y * w + w - 1] ? 1 : 0) }
    const plate = edgeAll > 0 && edgeInk / edgeAll > EDGE_MAX
    // coverage = the share of the trimmed mark's box that is ink (a solid block reads as a blob; a hairline outline disappears)
    const reason: MarkResult['reason'] = photo ? 'photo' : (w / h) > ASPECT_MAX ? 'too_wide' : coverage < INK_MIN ? 'ink_low' : (coverage > INK_MAX || plate) ? 'ink_high' : 'ok'
    // fitted inside the circle: the box's diagonal at 78% of the diameter, centred
    const scale = (MARK_SIZE * 0.78) / Math.hypot(w, h)
    const fw = Math.max(1, Math.round(w * scale)), fh = Math.max(1, Math.round(h * scale))
    const alpha = await sharp(mask, { raw: { width: w, height: h, channels: 1 } }).resize(fw, fh, { fit: 'fill', kernel: 'lanczos3' })
      .extend({ top: Math.floor((MARK_SIZE - fh) / 2), bottom: Math.ceil((MARK_SIZE - fh) / 2), left: Math.floor((MARK_SIZE - fw) / 2), right: Math.ceil((MARK_SIZE - fw) / 2), background: { r: 0, g: 0, b: 0, alpha: 1 } })
      .extractChannel(0).raw().toBuffer()
    const png = await sharp({ create: { width: MARK_SIZE, height: MARK_SIZE, channels: 3, background: '#000000' } })
      .joinChannel(alpha, { raw: { width: MARK_SIZE, height: MARK_SIZE, channels: 1 } }).png().toBuffer()
    return { ok: reason === 'ok', reason, ink: coverage, aspect, png, colour }
  } catch {
    return { ok: false, reason: 'unreadable', ink: 0, aspect: 0, png: null, colour: null }
  }
}

// ── the cache (per server instance; the route also sends long-lived cache headers keyed on the logo's path) ─────────────────
const cache = new Map<string, { at: number; result: MarkResult }>()
const CACHE_MAX = 200, CACHE_MS = 6 * 3600_000

/** The mark for a logo URL (fetched from the truck's public media bucket), cached by URL. */
export async function markForLogo(url: string, fetchImpl: typeof fetch = fetch): Promise<MarkResult> {
  const hit = cache.get(url)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.result
  let result: MarkResult
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error(String(res.status))
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length > 8 * 1024 * 1024) throw new Error('too big')
    result = await logoToMark(buf)
  } catch {
    result = { ok: false, reason: 'unreadable', ink: 0, aspect: 0, png: null, colour: null }
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string)
  cache.set(url, { at: Date.now(), result })
  return result
}

/** What the stamps actually show: the chosen style, with 'logo' (or automatic) falling back to the cuisine icon when the logo is
 *  missing or poor. `fallback` = the logo was wanted but did not work (Settings says so). */
export function resolveStampStyle(style: StampStyle | null, logo: MarkResult | null, cuisine: string | null | undefined):
  { kind: 'logo' } | { kind: 'icon'; icon: StampIcon; fallback: boolean } {
  if (style && style !== 'logo') return { kind: 'icon', icon: style, fallback: false }
  if (logo?.ok) return { kind: 'logo' }
  return { kind: 'icon', icon: iconForCuisine(cuisine), fallback: style === 'logo' || (!!logo && !logo.ok && logo.reason !== 'unreadable') }
}
