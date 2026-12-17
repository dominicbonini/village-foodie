// scripts/landing-page-14-screens.cjs — landing-page-14 (11 December 2026, docs/landing-page-14-report.md). By hand, on the ALREADY-RUNNING dev
// server (http://localhost:3000; nothing is started or restarted): `OUT=<folder> node scripts/landing-page-14-screens.cjs` (E=webkit for WebKit).
// Checks Dominic's 11 Dec notes on the new landing (background work, /dev/landing-preview only):
//   1 Getting going — the orange segment above each step is as wide as the step number's own box (desktop / tablet: 86px against
//     the 85.8px digit), phones keep 40px; at the inline start (the right in Arabic)
//   2 Feature strip — circles 64px / icons 28px / headings 22px / 400 on desktop; phones: circles 46px / icons 22px / headings 14px / 500
//     (13px below 360) in ONE ROW of four where every word fits a quarter, else the 2 × 2 (never 3 + 1), English one row at every phone
//     width; no word split; the "Works on any device" icon is the screen-and-phone drawing (not the handset); EVERY heading on two lines in
//     English from 760px up; in every other checked language no heading that fits its column stays on one line there; against the old
//     rule (switched off on the same page by an injected style) no heading gains a line except 1 → 2; no sideways scroll from the strip
const { chromium, webkit } = require('playwright')
const fs = require('fs'), path = require('path')
const B = 'http://localhost:3000', OUT = process.env.OUT || path.join(__dirname, '..', 'docs', 'landing-page-14')
const engine = process.env.E === 'webkit' ? webkit : chromium
fs.mkdirSync(OUT, { recursive: true })
let pass = 0, fail = 0; const results = []
const check = (scope, label, ok, detail) => { (ok ? pass++ : fail++); results.push({ scope, label, ok, detail }); console.log(`${ok ? '✅' : '❌'} [${scope}] ${label}${ok ? '' : ' — ' + JSON.stringify(detail)}`) }
const ENGLISH = ['uk', 'us', 'ng']
const OTHERS = ['de', 'fr', 'ae', 'eg', 'es', 'it', 'nl', 'pl', 'pt', 'br', 'jp', 'kr', 'th', 'ua', 'gr', 'tr', 'il', 'fi', 'se', 'cz', 'hu', 'ro', 'ge', 'am', 'id', 'bd', 'tw']
const WIDTHS = [1440, 1024, 390, 360, 320]   // a11y-1 (17 Dec 2026): the strip's headings are h2 (were h3) — OFF and readStrip below
const OFF = '[data-hg-section="feature-strip"] h2{inline-size:auto!important;max-inline-size:none!important;margin-inline:0!important} [data-hg-section="feature-strip"] h2>span{max-inline-size:none!important}'

const readStrip = () => {
  const strip = document.querySelector('[data-hg-section="feature-strip"]'); if (!strip) return null
  // line count = the heading's height ÷ its line-height (WebKit's Range.getClientRects adds a rect for the block span, so counting rect
  // tops over-counts there)
  const lines = el => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight))
  return { items: [...strip.querySelectorAll('[data-strip-icon]')].map(li => { const h = li.querySelector('h2'), c = li.querySelector('span'), svg = c.querySelector('svg'), sp = h.firstElementChild
    const k = sp.cloneNode(true); Object.assign(k.style, { overflowWrap: 'normal', wordBreak: 'normal', position: 'absolute', width: sp.getBoundingClientRect().width + 'px', minWidth: '0', maxWidth: 'none' }); h.appendChild(k); const split = k.scrollWidth > Math.ceil(sp.getBoundingClientRect().width) + 1; k.remove()
    return { text: h.textContent, lines: lines(h), size: getComputedStyle(h).fontSize, weight: getComputedStyle(h).fontWeight, top: Math.round(li.getBoundingClientRect().top), split, circle: Math.round(c.getBoundingClientRect().width), icon: Math.round(svg.getBoundingClientRect().width), svg: svg.innerHTML, colW: li.getBoundingClientRect().width, hW: h.firstElementChild.getBoundingClientRect().width } }),
    hscroll: document.documentElement.scrollWidth > innerWidth, stripRight: Math.max(...[...strip.querySelectorAll('h2 > span')].map(s => s.getBoundingClientRect().right)), stripLeft: Math.min(...[...strip.querySelectorAll('h2 > span')].map(s => s.getBoundingClientRect().left)) }
}
const readGoing = () => [...document.querySelectorAll('ol li')].filter(li => li.querySelector('[class*="number"]')).map(li => {
  const n = li.querySelector('[class*="number"]'), r = document.createRange(); r.selectNodeContents(n); const nb = r.getBoundingClientRect(), lb = li.getBoundingClientRect(), b = getComputedStyle(li, '::before')
  return { digit: n.textContent.trim(), digitW: +nb.width.toFixed(1), digitL: nb.left - lb.left, digitR: lb.right - nb.right, segW: parseFloat(b.width), segL: b.left, segR: b.right, dir: getComputedStyle(li).direction }
})

;(async () => {
  const browser = await engine.launch()
  const eng = process.env.E === 'webkit' ? 'webkit' : 'chromium'
  for (const c of [...ENGLISH, ...OTHERS]) {
    const page = await browser.newPage({ viewport: { width: WIDTHS[0], height: 900 } })
    await page.goto(`${B}/dev/landing-preview?country=${c}`, { waitUntil: 'networkidle', timeout: 300000 })
    for (const w of WIDTHS) {
      const scope = `${eng} ${c} ${w}`, desk = w >= 760
      await page.setViewportSize({ width: w, height: 900 }); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(150)
      const s = await page.evaluate(readStrip)
      if (!s) { check(scope, 'the strip renders', false, null); break }
      if (ENGLISH.includes(c) || ['de', 'ae'].includes(c)) {
        const hs = desk ? 22 : w < 360 ? 13 : 14, hw = desk ? '400' : '500'
        check(scope, `strip: circles ${desk ? 64 : 46}px, icons ${desk ? 28 : 22}px, headings ${hs}px / ${hw}`, s.items.every(i => i.circle === (desk ? 64 : 46) && i.icon === (desk ? 28 : 22) && i.size === `${hs}px` && i.weight === hw), s.items.map(i => [i.circle, i.icon, i.size, i.weight]))
        check(scope, 'strip: "Works on any device" icon is the screen and phone (a <rect> phone, no handset path)', /<rect/.test(s.items[0].svg) && !/M20 15\.9/.test(s.items[0].svg), s.items[0].svg.slice(0, 90))
      }
      const tops = [...new Set(s.items.map(i => i.top))]
      if (!desk) check(scope, `strip on phones: ${tops.length === 1 ? 'one row of four' : '2 × 2'}${ENGLISH.includes(c) ? ' (English: one row)' : ''}, no word split (lines ${s.items.map(i => i.lines).join('/')})`,
        (tops.length === 1 || (tops.length === 2 && s.items[0].top === s.items[1].top && s.items[2].top === s.items[3].top)) && (!ENGLISH.includes(c) || tops.length === 1) && s.items.every(i => !i.split), s.items.map(i => [i.text, i.lines, i.top, i.split]))
      else if (ENGLISH.includes(c)) check(scope, `strip: every heading on 2 lines (${s.items.map(i => i.lines).join('/')})`, s.items.every(i => i.lines === 2), s.items.map(i => [i.text, i.lines]))
      else check(scope, `strip: no heading on one line (${s.items.map(i => i.lines).join('/')})`, s.items.every(i => i.lines >= 2 || !/\s/.test(i.text)), s.items.map(i => [i.text, i.lines]))
      await page.evaluate(css => { const st = document.createElement('style'); st.id = 'lp14-old-rule'; st.textContent = css; document.head.appendChild(st) }, OFF); await page.waitForTimeout(60)
      const before = await page.evaluate(readStrip)
      await page.evaluate(() => document.getElementById('lp14-old-rule').remove()); await page.waitForTimeout(60)
      const grew = s.items.map((it, i) => [it.text, before.items[i].lines, it.lines]).filter(([, b, a]) => a !== b && !(b === 1 && a === 2))
      // on phones the overlay changes the items' minimum widths and so can flip the row / 2 × 2 choice — the comparison only means something from 760px
      if (desk) check(scope, 'strip: against the old rule, a heading only ever goes 1 → 2 lines', !grew.length, grew)
      check(scope, 'strip: heading text inside the viewport; sideways scroll unchanged by the rule', s.stripLeft >= -0.5 && s.stripRight <= w + 0.5 && s.hscroll === before.hscroll, { left: s.stripLeft, right: s.stripRight, hscroll: [before.hscroll, s.hscroll] })
      if (['uk', 'ae', 'de'].includes(c) && w !== 360) {
        const g = await page.evaluate(readGoing)
        const rtl = g[0]?.dir === 'rtl'
        check(scope, `Getting going: segment ${desk ? '= the number\'s box' : '40px'} (${g.map(x => `${x.digit}: ${x.segW} vs ${x.digitW}`).join(', ')}), at the inline start (${rtl ? 'right' : 'left'})`,
          g.length === 3 && g.every(x => (desk ? Math.abs(x.segW - x.digitW) <= 1 && x.segW === 86 : x.segW === 40) && (rtl ? parseFloat(x.segR) === 0 : parseFloat(x.segL) === 0)), g)
      }
      if (['uk', 'ae'].includes(c) && [1440, 390].includes(w)) {
        await page.addStyleTag({ content: '[data-dev-toolbar],[data-dev-toolbar-open]{display:none!important}' })
        await page.locator('[data-hg-section="feature-strip"]').screenshot({ path: path.join(OUT, `${eng}-strip-${c}-${w}.png`) })
      }
    }
    await page.close()
  }
  await browser.close()
  fs.writeFileSync(path.join(OUT, `checks-${eng}.json`), JSON.stringify({ pass, fail, results }, null, 1))
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})()
