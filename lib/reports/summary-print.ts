// lib/reports/summary-print.ts — reports-one-1 (29 December 2026, docs/reports-one-1-report.md): Download › "Sales summary (PDF)" — ONE
// PRINTABLE A4 PAGE of what Reports › Sales shows for the chosen dates and market: the four figures (with the change on the period before),
// tips and refunds, By day, What sold (top 10) and How customers paid. PURE: it returns an HTML document; the screen prints it (the
// browser's "Save as PDF"), so every language and script prints as the screen shows it, with no font files. Every value is escaped.
export interface SummaryWords {
  title: string; dates: string; market: string | null; truckName: string
  tiles: { label: string; value: string; sub?: string | null }[]
  also: string | null
  byDayTitle: string; cols: { day: string; market: string; orders: string; sales: string; profit: string }
  days: { day: string; markets: string; orders: string; sales: string; profit: string }[]
  total: { label: string; orders: string; sales: string; profit: string }
  soldTitle: string; sold: { name: string; qty: string; sales: string }[]
  paidTitle: string; paid: { label: string; pct: string; amount: string; bold?: boolean }[]
  footer: string
  /** 'rtl' for Arabic and Hebrew */
  dir: 'ltr' | 'rtl'
  lang: string
}
const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function summaryHtml(w: SummaryWords): string {
  const tiles = w.tiles.map(t => `<div class="tile"><div class="l">${esc(t.label)}</div><div class="v">${esc(t.value)}</div>${t.sub ? `<div class="s">${esc(t.sub)}</div>` : ''}</div>`).join('')
  const days = w.days.map(d => `<tr><td>${esc(d.day)}</td><td>${esc(d.markets)}</td><td class="n">${esc(d.orders)}</td><td class="n">${esc(d.sales)}</td><td class="n">${esc(d.profit)}</td></tr>`).join('')
  const sold = w.sold.map(s => `<tr><td>${esc(s.name)}</td><td class="n">${esc(s.qty)}</td><td class="n">${esc(s.sales)}</td></tr>`).join('')
  const paid = w.paid.map(p => `<tr${p.bold ? ' class="b"' : ''}><td>${esc(p.label)}</td><td class="n">${esc(p.pct)}</td><td class="n">${esc(p.amount)}</td></tr>`).join('')
  return `<!DOCTYPE html><html lang="${esc(w.lang)}" dir="${w.dir}"><head><meta charset="utf-8"><title>${esc(w.title)} · ${esc(w.dates)}</title><style>
@page{size:A4;margin:14mm}
*{box-sizing:border-box}body{font:11px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Noto Sans",Arial,sans-serif;color:#14171F;margin:0}
h1{font-size:20px;margin:0}h2{font-size:12px;margin:14px 0 6px;text-transform:uppercase;letter-spacing:.04em;color:#5D6472}
.head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #F26B1D;padding-bottom:8px}
.head .r{text-align:end;color:#5D6472}.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:12px}
.tile{border:1px solid #E2E8F0;border-radius:8px;padding:8px}.tile .l{color:#5D6472}.tile .v{font-size:17px;font-weight:800}.tile .s{color:#5D6472;font-size:10px}
.also{margin-top:6px;color:#5D6472}table{width:100%;border-collapse:collapse}td,th{padding:3px 4px;border-bottom:1px solid #F1F5F9;text-align:start;vertical-align:top}
th{color:#5D6472;font-weight:600;border-bottom:1px solid #CBD5E1}.n{text-align:end;white-space:nowrap;font-variant-numeric:tabular-nums}tr.t td{font-weight:700;border-top:1px solid #CBD5E1}
tr.b td{font-weight:700}.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}.foot{margin-top:14px;color:#94A3B8;font-size:9px}
</style></head><body>
<div class="head"><div><h1>${esc(w.title)}</h1><div>${esc(w.truckName)}</div></div><div class="r"><div><b>${esc(w.dates)}</b></div>${w.market ? `<div>${esc(w.market)}</div>` : ''}</div></div>
<div class="tiles">${tiles}</div>${w.also ? `<div class="also">${esc(w.also)}</div>` : ''}
<h2>${esc(w.byDayTitle)}</h2>
<table><thead><tr><th>${esc(w.cols.day)}</th><th>${esc(w.cols.market)}</th><th class="n">${esc(w.cols.orders)}</th><th class="n">${esc(w.cols.sales)}</th><th class="n">${esc(w.cols.profit)}</th></tr></thead>
<tbody>${days}<tr class="t"><td colspan="2">${esc(w.total.label)}</td><td class="n">${esc(w.total.orders)}</td><td class="n">${esc(w.total.sales)}</td><td class="n">${esc(w.total.profit)}</td></tr></tbody></table>
<div class="cols"><div><h2>${esc(w.soldTitle)}</h2><table><tbody>${sold}</tbody></table></div>
<div><h2>${esc(w.paidTitle)}</h2><table><tbody>${paid}</tbody></table></div></div>
<div class="foot">${esc(w.footer)}</div>
</body></html>`
}
