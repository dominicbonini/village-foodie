// lib/reports/summary-pdf-canvas.ts — reports-one-2 (29 December 2026, docs/reports-one-2-report.md §3): Download › "Sales summary (PDF)"
// IN THE APPS, as a real PDF file. The same content as the printable page (lib/reports/summary-print.ts, the same SummaryWords): the title,
// truck, dates and market; the four tiles; tips and refunds; By day (its header repeated on every page); What sold beside How customers
// paid; the footer. Drawn on A4 canvases at 150 dpi with the PHONE'S OWN FONTS — so Thai, Japanese, Arabic, Georgian… come out as the
// screen shows them (the server's PDF Chromium has only Open Sans: Latin, Greek and Cyrillic, lib/plans-pdf.ts) — then wrapped into a PDF
// by lib/reports/pdf-from-jpegs.ts. Right-to-left languages are mirrored (dir 'rtl').
// ⚠️ SYNCHRONOUS on purpose: the share sheet (navigator.share) needs the tap's activation, so the file is made in the tap itself.
// Client only (a canvas).
import type { SummaryWords } from '@/lib/reports/summary-print'
import { pdfFromJpegs, type PdfPage } from '@/lib/reports/pdf-from-jpegs'

export const PAGE = { width: 1240, height: 1754, margin: 83 }   // A4 at 150 dpi; 14 mm margins, as the printable page's @page
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif'
const INK = '#14171F', MUTED = '#5D6472', LINE = '#E2E8F0', RULE = '#CBD5E1', ORANGE = '#F26B1D', FAINT = '#94A3B8'

type Align = 'start' | 'end' | 'center'

/** The pages as canvases (the harness photographs them); salesSummaryPdf wraps them into the file. */
export function drawSummaryPages(w: SummaryWords, doc: Document = document): HTMLCanvasElement[] {
  const { width: W, height: H, margin: M } = PAGE
  const rtl = w.dir === 'rtl'
  const pages: HTMLCanvasElement[] = []
  let ctx = null as unknown as CanvasRenderingContext2D
  let y = 0
  const bottom = H - M - 36   // room for the page number

  const newPage = () => {
    const c = doc.createElement('canvas'); c.width = W; c.height = H
    ctx = c.getContext('2d') as CanvasRenderingContext2D
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H)
    ctx.direction = rtl ? 'rtl' : 'ltr'; ctx.textBaseline = 'alphabetic'
    pages.push(c); y = M
  }
  const X = (x: number) => (rtl ? W - x : x)
  const setFont = (px: number, weight = 400) => { ctx.font = `${weight} ${px}px ${FONT}` }
  const fit = (s: string, max: number) => {
    if (ctx.measureText(s).width <= max) return s
    const cps = Array.from(s)
    let lo = 0, hi = cps.length
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (ctx.measureText(cps.slice(0, mid).join('') + '…').width <= max) lo = mid; else hi = mid - 1 }
    return cps.slice(0, lo).join('') + '…'
  }
  const text = (s: string, x: number, yy: number, o: { px: number; weight?: number; color?: string; align?: Align; max?: number }) => {
    setFont(o.px, o.weight); ctx.fillStyle = o.color ?? INK
    const a = o.align ?? 'start'
    ctx.textAlign = a === 'center' ? 'center' : (a === 'start') !== rtl ? 'left' : 'right'
    ctx.fillText(o.max ? fit(s, o.max) : s, X(x), yy)
  }
  /** Words onto lines no wider than max (a language without spaces breaks between characters). */
  const wrap = (s: string, max: number, px: number, weight = 400): string[] => {
    setFont(px, weight)
    const words = /\s/.test(s) ? s.split(/(\s+)/) : Array.from(s)
    const lines: string[] = []
    let cur = ''
    for (const piece of words) {
      const next = cur + piece
      if (cur && ctx.measureText(next.trimEnd()).width > max) { lines.push(cur.trimEnd()); cur = piece.trimStart() } else cur = next
    }
    if (cur.trim()) lines.push(cur.trimEnd())
    return lines
  }
  const hline = (x0: number, x1: number, yy: number, color = LINE, h = 1.5) => { ctx.fillStyle = color; ctx.fillRect(Math.min(X(x0), X(x1)), yy, Math.abs(x1 - x0), h) }
  const box = (x: number, yy: number, bw: number, bh: number) => {
    const left = rtl ? W - x - bw : x, r = 12
    ctx.strokeStyle = LINE; ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(left + r, yy); ctx.arcTo(left + bw, yy, left + bw, yy + bh, r); ctx.arcTo(left + bw, yy + bh, left, yy + bh, r)
    ctx.arcTo(left, yy + bh, left, yy, r); ctx.arcTo(left, yy, left + bw, yy, r); ctx.closePath(); ctx.stroke()
  }
  const heading = (s: string) => { y += 50; text(s.toLocaleUpperCase(w.lang || undefined), M, y, { px: 21, weight: 700, color: MUTED, max: W - 2 * M }); y += 14 }

  newPage()
  // ── the head ──
  const half = (W - 2 * M) / 2 - 12
  y += 34
  text(w.title, M, y, { px: 40, weight: 800, max: half })
  text(w.dates, W - M, y, { px: 23, weight: 700, align: 'end', max: half })
  y += 34
  text(w.truckName, M, y, { px: 22, max: half })
  if (w.market) text(w.market, W - M, y, { px: 22, color: MUTED, align: 'end', max: half })
  y += 18; hline(M, W - M, y, ORANGE, 4); y += 24

  // ── the four tiles ──
  const gap = 16, tw = (W - 2 * M - gap * (w.tiles.length - 1)) / Math.max(1, w.tiles.length)
  const th = w.tiles.some(t => t.sub) ? 124 : 100
  w.tiles.forEach((t, i) => {
    const x0 = M + i * (tw + gap)
    box(x0, y, tw, th)
    text(t.label, x0 + 16, y + 34, { px: 20, color: MUTED, max: tw - 32 })
    text(t.value, x0 + 16, y + 76, { px: 34, weight: 800, max: tw - 32 })
    if (t.sub) text(t.sub, x0 + 16, y + 106, { px: 18, color: MUTED, max: tw - 32 })
  })
  y += th
  if (w.also) for (const l of wrap(w.also, W - 2 * M, 20)) { y += 30; text(l, M, y, { px: 20, color: MUTED }) }

  // ── By day ──
  const profitR = W - M, salesR = profitR - 200, ordersR = salesR - 200, marketX = M + 250, marketMax = ordersR - 140 - marketX
  const rowH = 38
  const tableHead = () => {
    y += 38
    text(w.cols.day, M, y, { px: 19, weight: 600, color: MUTED, max: 240 })
    text(w.cols.market, marketX, y, { px: 19, weight: 600, color: MUTED, max: marketMax })
    text(w.cols.orders, ordersR, y, { px: 19, weight: 600, color: MUTED, align: 'end', max: 180 })
    text(w.cols.sales, salesR, y, { px: 19, weight: 600, color: MUTED, align: 'end', max: 190 })
    text(w.cols.profit, profitR, y, { px: 19, weight: 600, color: MUTED, align: 'end', max: 190 })
    y += 12; hline(M, W - M, y, RULE)
  }
  heading(w.byDayTitle)
  tableHead()
  const row = (cells: { day: string; markets: string; orders: string; sales: string; profit: string }, bold: boolean) => {
    if (y + rowH > bottom) { newPage(); tableHead() }
    y += rowH - 10
    const weight = bold ? 700 : 400
    text(cells.day, M, y, { px: 20, weight, max: bold ? marketMax + 240 : 240 })
    if (!bold) text(cells.markets, marketX, y, { px: 20, weight, max: marketMax })
    text(cells.orders, ordersR, y, { px: 20, weight, align: 'end', max: 180 })
    text(cells.sales, salesR, y, { px: 20, weight, align: 'end', max: 190 })
    text(cells.profit, profitR, y, { px: 20, weight, align: 'end', max: 190 })
    y += 10; hline(M, W - M, y, bold ? RULE : '#F1F5F9')
  }
  for (const d of w.days) row(d, false)
  row({ day: w.total.label, markets: '', orders: w.total.orders, sales: w.total.sales, profit: w.total.profit }, true)

  // ── What sold beside How customers paid ──
  const colGap = 32, colW = (W - 2 * M - colGap) / 2
  const needed = 64 + Math.max(w.sold.length, w.paid.length, 1) * rowH + 20
  if (y + needed > bottom) newPage()
  y += 50   // the two headings go side by side
  const top = y
  const column = (x: number, title: string, rows: { a: string; b: string; c: string; bold?: boolean }[]) => {
    let yy = top
    text(title.toLocaleUpperCase(w.lang || undefined), x, yy, { px: 21, weight: 700, color: MUTED, max: colW })
    yy += 14
    for (const r of rows) {
      yy += rowH - 10
      const weight = r.bold ? 700 : 400
      text(r.a, x, yy, { px: 20, weight, max: colW - 300 })
      text(r.b, x + colW - 170, yy, { px: 20, weight, color: r.bold ? INK : MUTED, align: 'end', max: 120 })
      text(r.c, x + colW, yy, { px: 20, weight, align: 'end', max: 160 })
      yy += 10; hline(x, x + colW, yy, '#F1F5F9')
    }
    return yy
  }
  const endA = column(M, w.soldTitle, w.sold.map(s => ({ a: s.name, b: s.qty, c: s.sales })))
  const endB = column(M + colW + colGap, w.paidTitle, w.paid.map(p => ({ a: p.label, b: p.pct, c: p.amount, bold: p.bold })))
  y = Math.max(endA, endB)

  // ── the footer, and page numbers when there is more than one page ──
  if (y + 50 > bottom) newPage()
  for (const l of wrap(w.footer, W - 2 * M, 17)) { y += 40; text(l, M, y, { px: 17, color: FAINT }) }
  if (pages.length > 1) pages.forEach((c, i) => { ctx = c.getContext('2d') as CanvasRenderingContext2D; ctx.direction = rtl ? 'rtl' : 'ltr'; text(`${i + 1} / ${pages.length}`, W - M, H - M + 20, { px: 17, color: FAINT, align: 'end' }) })
  return pages
}

/** "data:image/jpeg;base64,…" → bytes */
function dataUrlBytes(u: string): Uint8Array {
  const b64 = u.slice(u.indexOf(',') + 1)
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** The Sales summary as a PDF file's bytes (A4, one picture per page). */
export function salesSummaryPdf(w: SummaryWords, doc: Document = document): Uint8Array {
  const pages: PdfPage[] = drawSummaryPages(w, doc).map(c => ({ jpeg: dataUrlBytes(c.toDataURL('image/jpeg', 0.9)), width: c.width, height: c.height }))
  return pdfFromJpegs(pages, { title: `${w.title} · ${w.dates}` })
}
