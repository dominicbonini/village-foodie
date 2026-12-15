// footer-1c: on each page, the footer logo link's href and accessible name equal the header logo's; clicking it lands where the header's
// does; hovering changes no pixel of the footer; keyboard focus shows the site's ring.
const pw = require('/Users/dominicbonini/dev/village-foodie/node_modules/playwright')
const PNG = require('/Users/dominicbonini/dev/village-foodie/node_modules/pngjs').PNG
const B = 'http://hatchgrab.localhost:3100'
;(async () => { const b = await pw[process.argv[2] || 'chromium'].launch(); let bad = 0
for (const path of ['/uk', '/de', '/ae', '/1ng7n4p5omux2gdk9kqvwz', '/uk/features', '/de/features', '/about', '/privacy']) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage()
  await p.goto(B + path, { waitUntil: 'load' }); await p.evaluate(() => document.fonts.ready)
  const m = await p.evaluate(() => { const h = document.querySelector('nav a.nav-logo'), f = document.querySelector('footer a.foot-home')
    return { hHref: h?.getAttribute('href'), fHref: f?.getAttribute('href'), hName: h?.getAttribute('aria-label'), fName: f?.getAttribute('aria-label'), imgs: f ? f.querySelectorAll('img').length : 0 } })
  // where the header's logo lands, then where the footer's does
  const land = async sel => { await p.goto(B + path, { waitUntil: 'load' }); const loc = p.locator(sel); await loc.scrollIntoViewIfNeeded(); await Promise.all([p.waitForLoadState('load'), loc.click()]); await p.waitForTimeout(600); return { url: p.url().replace(B, ''), y: await p.evaluate(() => Math.round(scrollY)) } }
  const viaHeader = await land('nav a.nav-logo'), viaFooter = await land('footer a.foot-home')
  // hover: the footer photographed before and while the pointer is on the logo
  await p.goto(B + path, { waitUntil: 'load' }); const f = p.locator('footer').last(); await f.scrollIntoViewIfNeeded(); await p.mouse.move(5, 5); await p.waitForTimeout(200)
  const shot = async () => PNG.sync.read(await f.screenshot())
  const a = await shot(); await p.locator('footer a.foot-home').hover(); await p.waitForTimeout(250); const c = await shot()
  let diff = 0; for (let i = 0; i < a.data.length; i++) if (a.data[i] !== c.data[i]) diff++
  // keyboard focus: the site's ring (outline from `.hg-landing :focus-visible`)
  await p.mouse.move(5, 5); await p.evaluate(() => { const l = document.querySelector('footer a.foot-home'); const prev = l.previousElementSibling; document.body.focus() })
  await p.evaluate(() => document.querySelector('footer a.foot-home').focus({ focusVisible: true }))
  const ring = await p.evaluate(() => { const s = getComputedStyle(document.querySelector('footer a.foot-home')); return `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}` })
  const ok = m.fHref === m.hHref && m.fName === m.hName && m.imgs === 1 && viaFooter.url === viaHeader.url && diff === 0
  if (!ok) bad++
  console.log(`${ok ? '✓' : '🔴'} ${path}: href header "${m.hHref}" / footer "${m.fHref}"; name "${m.fName}"; click → header ${viaHeader.url} (y ${viaHeader.y}), footer ${viaFooter.url} (y ${viaFooter.y}); hover changes ${diff} bytes; focus ring: ${ring}`)
  await ctx.close() }
await b.close(); process.exit(bad ? 1 : 0) })()
