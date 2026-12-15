// The pill is the topmost element at its own centre; the open box and its dim cover the sticky header. Every page × width given.
const pw = require('/Users/dominicbonini/dev/village-foodie/node_modules/playwright')
const [engine = 'chromium'] = process.argv.slice(2)
;(async () => { const b = await pw[engine].launch(); let bad = 0
for (const path of ['/uk', '/ae', '/kr', '/privacy']) for (const w of [390, 820, 1280]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 } }); const p = await ctx.newPage()
  await p.goto('http://hatchgrab.localhost:3100' + path, { waitUntil: 'networkidle' }); const btn = p.locator('footer .cc-btn'); await btn.scrollIntoViewIfNeeded()
  const hit = await btn.evaluate(e => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === e || e.contains(t)) })
  await btn.click(); await p.waitForTimeout(250)
  const top = await p.evaluate(() => { const t = document.elementFromPoint(innerWidth / 2, 20); return !!t?.closest('.cc-dlg') })
  const vis = await p.locator('.cc-box').isVisible()
  await p.keyboard.press('Escape'); await p.waitForTimeout(150)
  const closed = !(await p.locator('.cc-box').isVisible()); const focusBack = await p.evaluate(() => document.activeElement?.classList.contains('cc-btn'))
  const ok = hit && top && vis && closed && focusBack; if (!ok) bad++
  console.log(`${engine} ${path} ${w}: pill on top ${hit}, box opens ${vis}, dim over the header ${top}, Escape closes ${closed}, focus back ${focusBack}`)
  await ctx.close() }
await b.close(); process.exit(bad ? 1 : 0) })()
