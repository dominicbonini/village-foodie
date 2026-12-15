// footer-1b checks per page × width: logo height and ratio; at ≥900 the three gaps (badges→Product, Product→Company, Company→Legal)
// equal; the Legal column's text end = the divider's end = the pill's end (logical: right in LTR, left in RTL); nothing overflows.
const pw = require('/Users/dominicbonini/dev/village-foodie/node_modules/playwright')
const [engine = 'chromium', ...pages] = process.argv.slice(2)
const WIDTHS = (process.env.WIDTHS || '1440,1280,1024,900,899,820,721').split(',').map(Number)
;(async () => { const b = await pw[engine].launch(); let bad = 0; const out = []
for (const path of pages) for (const w of WIDTHS) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 } }); const p = await ctx.newPage()
  await p.goto('http://hatchgrab.localhost:3100' + path, { waitUntil: 'load', timeout: 180000 }); await p.evaluate(() => document.fonts.ready)
  const m = await p.evaluate(() => {
    const f = [...document.querySelectorAll('footer')].pop(), rtl = document.documentElement.dir === 'rtl'
    const R = e => e.getBoundingClientRect()
    const logo = R(f.querySelector('.foot-logo')), apps = f.querySelector('.foot-apps'), base = R(f.querySelector('.foot-base')), pill = R(f.querySelector('.foot-links > .cc .cc-btn'))
    // a column's text extent: the union of its heading's and links' text ranges (Range boxes, not the element boxes)
    const textBox = el => { const rs = [...el.querySelectorAll('h2, a')].map(x => { const r = document.createRange(); r.selectNodeContents(x); const q = r.getBoundingClientRect(); return q }); return { left: Math.min(...rs.map(r => r.left)), right: Math.max(...rs.map(r => r.right)) } }
    const cols = [...f.querySelectorAll('.foot-group')].map(textBox)
    const badges = apps ? (() => { const bs = [...apps.querySelectorAll('img')].map(R); return { left: Math.min(...bs.map(r => r.left)), right: Math.max(...bs.map(r => r.right)) } })() : { left: logo.left, right: logo.right }
    const seq = rtl ? [badges, ...cols].map(r => ({ s: -r.right, e: -r.left })) : [badges, ...cols].map(r => ({ s: r.left, e: r.right }))
    const gaps = seq.slice(1).map((r, i) => +(r.s - seq[i].e).toFixed(1))
    const end = rtl ? -cols[2].left : cols[2].right, baseEnd = rtl ? -base.left : base.right, pillEnd = rtl ? -pill.left : pill.right
    const over = [...f.querySelectorAll('.foot-group > *')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent)
    return { rtl, logoH: +logo.height.toFixed(1), logoRatio: +(logo.width / logo.height).toFixed(3), gaps, legalEnd: +end.toFixed(1), divEnd: +baseEnd.toFixed(1), pillEnd: +pillEnd.toFixed(1), over, pageSW: document.documentElement.scrollWidth, vw: innerWidth,
      oneRow: new Set(cols.map((c, i) => Math.round(R(f.querySelectorAll('.foot-group')[i]).top))).size === 1 }
  })
  const wide = w >= 900
  const ok = Math.abs(m.logoH - 40) < 0.6 && Math.abs(m.logoRatio - 127 / 28) < 0.02 && !m.over.length && m.pageSW <= m.vw && m.oneRow
    && (!wide || (Math.max(...m.gaps) - Math.min(...m.gaps) <= 1 && Math.min(...m.gaps) >= 31.5 && Math.abs(m.legalEnd - m.divEnd) <= 1 && Math.abs(m.pillEnd - m.divEnd) <= 1))
  if (!ok) bad++
  out.push({ path, w, ok, ...m })
  console.log(`${ok ? '✓' : '🔴'} ${engine} ${path} ${w}: logo ${m.logoH}px (${m.logoRatio}), gaps ${m.gaps.join(' / ')}, Legal end ${m.legalEnd} · divider ${m.divEnd} · pill ${m.pillEnd}${m.over.length ? ' OVER ' + m.over : ''}${m.rtl ? ' (rtl)' : ''}`)
  await ctx.close() }
require('fs').writeFileSync(process.env.OUT || '/dev/null', JSON.stringify(out, null, 1))
await b.close(); process.exit(bad ? 1 : 0) })()
