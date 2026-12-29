#!/usr/bin/env node
// scripts/reports-one-2-pdf.cjs — reports-one-2 (29 December 2026, docs/reports-one-2-report.md §3): THE APPS' SALES SUMMARY IS A REAL PDF.
// The real lib/reports/summary-pdf-canvas.ts and lib/reports/summary-pdf-deliver.ts, bundled with esbuild and run in ONE headless Chromium
// (a canvas needs a browser): the summary drawn for English (40 trading days → 2 pages, the By day header repeated), Arabic (right to left)
// and Japanese; each file is then checked in Node — "%PDF-1.4", every xref offset lands on its "N 0 obj", startxref lands on "xref", one
// /Page per picture, the JPEG pages intact, the title in UTF-16 — and, on a Mac, opened by Apple's own PDF engine (`sips`, the engine iOS
// uses) and turned into a PNG. Then the delivery: the share sheet when the web view takes files (no server call); otherwise the server
// action summary_pdf_link with the file in base64, and its link opened; a closed share sheet does nothing; a failed one falls back.
//   node scripts/reports-one-2-pdf.cjs            OUT=<folder> (default docs/reports-one-2)
// Nothing reaches a server or a database: the page is about:blank and api() is the harness's own function.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')
const OUT = process.env.OUT || path.join(REPO, 'docs/reports-one-2')
fs.mkdirSync(OUT, { recursive: true })
let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)

const words = (lang, dir, n, over = {}) => ({
  title: 'Sales summary', dates: 'Mon 21 Dec – Sun 27 Dec 2026', market: 'Market Square', truckName: 'Test Kitchen', lang, dir,
  tiles: [{ label: 'Sales', value: '£1,234.50' }, { label: 'Profit on items', value: '£612.00', sub: '50% of sales' }, { label: 'Orders', value: '96' }, { label: 'Average order', value: '£12.86' }],
  also: 'Also: £64.00 tips · £18.00 refunded',
  byDayTitle: 'By day', cols: { day: 'Day', market: 'Market', orders: 'Orders', sales: 'Sales', profit: 'Profit on items' },
  days: Array.from({ length: n }, (_, i) => ({ day: `Day ${i + 1}`, markets: i % 3 ? 'Market Square' : 'Royston Market, Fish Hill', orders: String(10 + i), sales: `£${(100 + i * 7).toFixed(2)}`, profit: `£${(50 + i * 3).toFixed(2)}` })),
  total: { label: `${n} trading days · 2 days closed`, orders: '96', sales: '£1,234.50', profit: '£612.00' },
  soldTitle: 'What sold', sold: [{ name: 'Margherita', qty: '40', sales: '£380.00' }, { name: 'Pepperoni', qty: '31', sales: '£341.00' }, { name: 'Garlic Bread', qty: '22', sales: '£99.00' }],
  paidTitle: 'How customers paid', paid: [{ label: 'Card online', pct: '40%', amount: '£493.80' }, { label: 'Card at the truck', pct: '35%', amount: '£432.08' }, { label: 'Cash', pct: '20%', amount: '£246.90', bold: true }, { label: 'Not recorded', pct: '5%', amount: '£61.72' }],
  footer: 'Made with HatchGrab on 29 Dec 2026', ...over,
})
const CASES = [
  { key: 'en', w: words('en-GB', 'ltr', 40), pages: 2 },
  { key: 'ar', w: words('ar-AE', 'rtl', 5, { title: 'ملخص المبيعات', byDayTitle: 'حسب اليوم', cols: { day: 'اليوم', market: 'السوق', orders: 'الطلبات', sales: 'المبيعات', profit: 'الربح' }, soldTitle: 'ما بيع', paidTitle: 'كيف دفع العملاء', footer: 'أُعدّ بواسطة HatchGrab' }), pages: 1 },
  { key: 'ja', w: words('ja-JP', 'ltr', 5, { title: '売上サマリー', byDayTitle: '日別', cols: { day: '日', market: 'マーケット', orders: '注文', sales: '売上', profit: '商品の利益' }, soldTitle: '売れたもの', paidTitle: 'お支払い方法' }), pages: 1 },
]

/** The PDF's own structure, read back. */
function readPdf(buf) {
  const s = buf.toString('latin1')
  const problems = []
  if (!s.startsWith('%PDF-1.4\n')) problems.push('header')
  if (!s.trimEnd().endsWith('%%EOF')) problems.push('%%EOF')
  const sx = Number((s.match(/startxref\n(\d+)\n%%EOF/) || [])[1])
  if (s.slice(sx, sx + 4) !== 'xref') problems.push(`startxref ${sx}`)
  const xr = s.slice(sx).match(/^xref\n0 (\d+)\n/)
  const size = xr ? Number(xr[1]) : 0
  const entries = s.slice(sx).split('\n').slice(3, 2 + size)
  entries.forEach((e, i) => { const off = Number(e.slice(0, 10)); if (!s.startsWith(`${i + 1} 0 obj\n`, off)) problems.push(`object ${i + 1} not at ${off}`) })
  const pages = (s.match(/\/Type \/Page /g) || []).length
  const count = Number((s.match(/\/Count (\d+)/) || [])[1])
  const jpegs = (s.match(/\/Filter \/DCTDecode/g) || []).length
  const soi = (s.match(/stream\n\xff\xd8\xff/g) || []).length
  const title = (s.match(/\/Title <([0-9A-F]+)>/) || [])[1] || ''
  return { problems, size, pages, count, jpegs, soi, title }
}
const utf16 = hex => { let o = ''; for (let i = 4; i < hex.length; i += 4) o += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16)); return o }

;(async () => {
  head('BUNDLE — the real canvas drawing, PDF writer and delivery')
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const res = await esbuild.build({
    stdin: { contents: "import { salesSummaryPdf, drawSummaryPages, PAGE } from '@/lib/reports/summary-pdf-canvas'\nimport { deliverPdf, bytesToBase64 } from '@/lib/reports/summary-pdf-deliver'\nwindow.HG = { salesSummaryPdf, drawSummaryPages, PAGE, deliverPdf, bytesToBase64 }", resolveDir: REPO, loader: 'ts' },
    bundle: true, write: false, platform: 'browser', format: 'iife', target: 'es2020', logLevel: 'silent', alias: { '@': REPO },
    define: { 'process.env.NODE_ENV': '"production"' },
    // the delivery's isNativeApp comes from lib/native/device.ts; the page never asks it, so Capacitor is a stand-in
    plugins: [{ name: 'ro2', setup(b) { b.onResolve({ filter: /^@capacitor\/core$/ }, () => ({ path: 'cap', namespace: 'ro2' })); b.onLoad({ filter: /.*/, namespace: 'ro2' }, () => ({ contents: 'export const Capacitor = { isNativePlatform: () => false, getPlatform: () => "web" }', loader: 'js' })) } }],
  })
  t('bundles (summary-pdf-canvas + pdf-from-jpegs + summary-pdf-deliver)', res.outputFiles?.length === 1)
  const pw = require(path.join(REPO, 'node_modules/playwright'))
  const browser = await pw.chromium.launch()
  try {
    const ctx = await browser.newContext({ locale: 'en-GB' })
    const page = await ctx.newPage()
    await page.route('**/*', r => r.abort())
    await page.setContent('<!doctype html><meta charset="utf-8"><body></body>')
    await page.addScriptTag({ content: res.outputFiles[0].text })

    for (const c of CASES) {
      head(`THE FILE — ${c.key}`)
      const r = await page.evaluate(w => {
        const bytes = window.HG.salesSummaryPdf(w)
        const pages = window.HG.drawSummaryPages(w).map(cv => cv.toDataURL('image/png'))
        return { b64: window.HG.bytesToBase64(bytes), pages, size: [window.HG.PAGE.width, window.HG.PAGE.height] }
      }, c.w)
      const buf = Buffer.from(r.b64, 'base64')
      const file = path.join(OUT, `summary-${c.key}.pdf`)
      fs.writeFileSync(file, buf)
      r.pages.forEach((u, i) => fs.writeFileSync(path.join(OUT, `summary-${c.key}-page${i + 1}.png`), Buffer.from(u.slice(u.indexOf(',') + 1), 'base64')))
      const p = readPdf(buf)
      t(`${c.key}: a PDF 1.4 file, every xref offset on its object, startxref on "xref", %%EOF`, p.problems.length === 0, p.problems)
      t(`${c.key}: ${c.pages} page(s) — /Count, /Page objects and JPEG pictures agree`, p.count === c.pages && p.pages === c.pages && p.jpegs === c.pages && p.soi === c.pages, p)
      t(`${c.key}: the title "${c.w.title} · …" in UTF-16`, utf16(p.title).startsWith(c.w.title), utf16(p.title))
      t(`${c.key}: A4 at 150 dpi (1240×1754), ${Math.round(buf.length / 1024)} KB`, r.size[0] === 1240 && r.size[1] === 1754 && buf.length < 3 * 1024 * 1024)
      if (process.platform === 'darwin') {
        const png = path.join(OUT, `summary-${c.key}-sips.png`)
        try { execFileSync('sips', ['-s', 'format', 'png', file, '--out', png], { stdio: 'pipe' }); t(`${c.key}: Apple's PDF engine (sips) opens it and draws page 1`, fs.existsSync(png) && fs.statSync(png).size > 10_000) }
        catch (e) { t(`${c.key}: Apple's PDF engine (sips) opens it`, false, String(e.stderr || e).slice(0, 300)) }
      }
      console.log(`  · ${path.relative(REPO, file)} (+ page PNGs)`)
    }

    head('THE DELIVERY — share sheet, or the server link')
    const d = await page.evaluate(async () => {
      const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a])
      const out = {}
      const run = async (share, canShare) => {
        const calls = { api: [], opened: [], shared: 0, failed: 0 }
        Object.defineProperty(navigator, 'share', { configurable: true, value: share })
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShare })
        window.HG.deliverPdf(bytes, 'sales-summary-x.pdf', { title: 'T', api: async (a, x) => { calls.api.push([a, x.name, x.pdf]); return { ok: true, url: 'https://example.supabase.co/storage/v1/object/sign/report-pdfs/x.pdf?token=t' } },
          onFailed: () => { calls.failed++ }, open: u => calls.opened.push(u) })
        await new Promise(r => setTimeout(r, 50))
        return calls
      }
      out.share = await run(async () => { out.sharedNow = true }, () => true)
      out.noShare = await run(undefined, undefined)
      out.closed = await run(async () => { const e = new Error('closed'); e.name = 'AbortError'; throw e }, () => true)
      out.broken = await run(async () => { throw new Error('nope') }, () => true)
      out.b64 = window.HG.bytesToBase64(bytes)
      return out
    })
    t('share sheet offered for files → the file goes to it, no server call', d.sharedNow === true && d.share.api.length === 0 && d.share.opened.length === 0)
    t('no share sheet (Android\'s web view) → summary_pdf_link with the file in base64 and its name, then the link is opened', d.noShare.api.length === 1 && d.noShare.api[0][0] === 'summary_pdf_link' && d.noShare.api[0][1] === 'sales-summary-x.pdf' && d.noShare.api[0][2] === d.b64 && d.noShare.opened[0]?.includes('/report-pdfs/'))
    t('the person closes the share sheet → nothing else happens', d.closed.api.length === 0 && d.closed.opened.length === 0 && d.closed.failed === 0)
    t('the share sheet fails → the server link instead', d.broken.api.length === 1 && d.broken.opened.length === 1)
    await ctx.close()
  } finally { await browser.close() }
  console.log(`\n${fail ? '✗' : '✓'} reports-one-2-pdf: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error('✗', e); process.exit(1) })
