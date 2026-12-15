// Every language base that a switched-on country serves (one country each), at 721–1440: nothing in the footer overflows its column,
// the base row or the screen; the three headings are there in the page's language; the columns sit side by side (one row).
const fs = require('fs'), path = require('path')
const REPO = '/Users/dominicbonini/dev/village-foodie'
const pw = require(path.join(REPO, 'node_modules/playwright'))
const src = fs.readFileSync(path.join(REPO, 'lib/marketing-country.ts'), 'utf8')
const SEG = Object.fromEntries([...src.match(/COUNTRY_PATH_SEGMENTS[^{]*\{([^}]*)\}/)[1].matchAll(/([A-Z]{2}): *'([a-z-]+)'/g)].map(x => [x[1], x[2]]))
const BY_LOCALE = JSON.parse(process.argv[2])   // { locale: countryCode }
const engine = process.argv[3] || 'chromium'
const WIDTHS = [721, 768, 820, 899, 900, 1024, 1280, 1440]
;(async () => {
  const b = await pw[engine].launch(); const out = []; let bad = 0
  for (const [loc, cc] of Object.entries(BY_LOCALE)) {
    const want = require(path.join(REPO, 'messages', loc + '.json')).landingFooter.columns
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage()
    await p.goto(`http://hatchgrab.localhost:3100/${SEG[cc]}`, { waitUntil: 'load', timeout: 180000 }); await p.evaluate(() => document.fonts.ready)
    for (const w of WIDTHS) {
      await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(80)
      const m = await p.evaluate(() => {
        const f = [...document.querySelectorAll('footer')].pop(); const vw = document.documentElement.clientWidth
        const cols = [...f.querySelectorAll('.foot-group')].map(c => c.getBoundingClientRect())
        const over = []
        for (const c of f.querySelectorAll('.foot-group')) { const r = c.getBoundingClientRect(); for (const e of c.children) { const q = e.getBoundingClientRect(); if (q.left < r.left - .5 || q.right > r.right + .5 || e.scrollWidth > e.clientWidth + 1) over.push((e.textContent || '').trim()) } }
        for (const e of f.querySelectorAll('.foot-base > *, .foot-links > .cc, .foot-apps, .foot-brand')) { const q = e.getBoundingClientRect(); if (q.left < -.5 || q.right > vw + .5) over.push(e.className) }
        const base = f.querySelector('.foot-base').getBoundingClientRect(), pill = f.querySelector('.foot-links > .cc')?.getBoundingClientRect()
        const vf = f.querySelector('.foot-base .vf').getBoundingClientRect()
        const pillHitsCredit = pill ? !(pill.right <= vf.left || pill.left >= vf.right || pill.bottom <= vf.top || pill.top >= vf.bottom) : false
        return { heads: [...f.querySelectorAll('.foot-h')].map(h => h.textContent), oneRow: new Set(cols.map(c => Math.round(c.top))).size === 1,
          over, pillHitsCredit, pillInBase: pill ? pill.top >= base.top && pill.bottom <= base.bottom + 1 : null, pageSW: document.documentElement.scrollWidth, vw, dir: document.documentElement.dir || 'ltr' }
      })
      const ok = m.heads.join('|') === [want.product, want.company, want.legal].join('|') && m.oneRow && !m.over.length && !m.pillHitsCredit && m.pillInBase && m.pageSW <= m.vw
      if (!ok) { bad++; console.log(`🔴 ${loc} ${SEG[cc]} ${w}`, JSON.stringify(m)) }
      out.push({ loc, seg: SEG[cc], w, ok, ...m })
    }
    await ctx.close()
  }
  fs.writeFileSync(path.join(process.argv[4], `langs-${engine}.json`), JSON.stringify(out, null, 1))
  console.log(`${engine}: ${Object.keys(BY_LOCALE).length} languages × ${WIDTHS.length} widths — ${out.length - bad} ok, ${bad} not`)
  await b.close(); process.exit(bad ? 1 : 0)
})()
