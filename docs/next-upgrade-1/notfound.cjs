// next-upgrade-1: the 404 pages on `next start` (:3300) — status, <html lang/dir>, <title>, the visible text, and a screenshot at 1280 and
// 390 (Chromium). node notfound.cjs <outdir>
const fs = require('fs'), path = require('path')
const pw = require('/Users/dominicbonini/dev/village-foodie/node_modules/playwright')
const H = 'http://hatchgrab.localhost:3300'
const PATHS = ['/de/does-not-exist', '/ae/does-not-exist', '/uk/does-not-exist', '/de/features/nothing', '/ae/features/nothing', '/fr/features/nothing', '/uk/features/nothing', '/de/vergleich/nothing', '/zz/does-not-exist', '/no-such-page']
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true })
;(async () => {
  const b = await pw.chromium.launch(); const res = {}
  for (const p of PATHS) {
    const r = await fetch(H + p, { redirect: 'manual' }); const html = await r.text()
    const info = { status: r.status, lang: (/<html[^>]*\blang="([^"]*)"/.exec(html) || [])[1], dir: (/<html[^>]*\bdir="([^"]*)"/.exec(html) || [])[1] || null, title: (/<title>([^<]*)<\/title>/.exec(html) || [])[1] }
    for (const w of [1280, 390]) {
      const ctx = await b.newContext({ viewport: { width: w, height: 900 } }); const pg = await ctx.newPage()
      await pg.goto(H + p, { waitUntil: 'load' }); await pg.evaluate(() => document.fonts.ready); await pg.waitForTimeout(300)
      if (w === 1280) info.text = (await pg.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').trim().slice(0, 400)
      await pg.screenshot({ path: path.join(out, `${p.replace(/\//g, '_')}-${w}.png`), fullPage: true }); await ctx.close()
    }
    res[p] = info; console.log(p.padEnd(22), JSON.stringify(info).slice(0, 260))
  }
  fs.writeFileSync(path.join(out, 'notfound.json'), JSON.stringify(res, null, 1)); await b.close()
})().catch(e => { console.error(e); process.exit(1) })
