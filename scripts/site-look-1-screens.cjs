#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/site-look-1-screens.cjs — site-look-1 (9 December 2026, docs/site-look-1-report.md)
// The dev-only "new look" switch for the public marketing pages (components/public/landing/site-look.ts → MarketingFrame), /features'
// compact plan table (FeaturesPlanTable.tsx) and the "More than just online ordering." heading. On the RUNNING dev server (it never
// starts one; H default http://hatchgrab.localhost:3000, B default http://localhost:3000). Reads docs/site-look-1/baseline/ (full-page
// Chromium screenshots of every page taken BEFORE the change); writes docs/site-look-1/ (screenshots + checks.json). FAILS when:
//   1 · [server] a marketing page without the cookie has the new header / footer, or with hg-look=new lacks them or still has the live
//       ones; an excluded page (truck ordering, login, kitchen screen, dashboard) shows the switch or the toggle with the cookie set; the
//       code: something outside the marketing pages / the preview imports the switch, or the kit is not behind NODE_ENV !== 'production';
//   2 · [Chromium 1440 / 390] switch OFF: any page differs by one pixel from its baseline; switch ON: the page between the header and
//       the footer differs from OFF (on /features: above and below the table);
//   3 · [Chromium + WebKit, /features ON] a Free trial column; the trial note missing (390 and 1440); at 390 the plan header not
//       "per month" + three ~62px columns with the prices and a navy rule, or not pinned under the header while scrolling; not one row per
//       feature, the ticks not under the plan names, the name not 14.5px semi-bold navy (≤ 2 lines, unhyphenated), a description shown
//       before a tap, a row not a button with aria-expanded, tapping / Enter / Space not opening and closing (several at once), the hint
//       missing; at 1440 the descriptions not visible or the compact rows shown;
//   4 · RTL (/ae/features) and pseudo (hg-look-pseudo=1) at 390 / 320: the page scrolls sideways, the ▾ not at the start, a word split;
//   5 · the kitchen screen, an operator page and a truck ordering page differ from their baselines with the switch ON;
//   6 · CLS > 0 (Chromium, ON: /features 390 / 1440, /uk/faq 390, the comparison page 390);
//   7 · the live landing differs from docs/landing-preview-1's and the baseline's screenshots (switch on or off);
//   8 · /dev/landing-preview does not switch it on by itself, the toggle or ?look=new does not, "More than just online ordering." absent.

require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/site-look-1'), BASE_DIR = path.join(OUT, 'baseline')
const H = process.env.H || 'http://hatchgrab.localhost:3000'
const B = process.env.B || 'http://localhost:3000'
const NAVY = 'rgb(22, 49, 79)'   // landing.css --head
// site-look-1 Decision 1 → 1B (Dominic, 9 Dec 2026): 58px plan columns, so every English name fits in two lines at 390
fs.mkdirSync(OUT, { recursive: true })

const PAGES = [['features', '/uk/features'], ['faq', '/uk/faq'], ['compare', '/uk/compare'], ['about', '/about'], ['contact', '/contact'],
  ['terms', '/terms'], ['privacy', '/privacy'], ['country-terms', '/country-terms'], ['de-terms', '/de/terms'],
  ['comparison', '/uk/comparison/food-truck-ordering-system'], ['ae-features', '/ae/features']]
const EXCLUDED = [['ex-order', '/trucks/test-kitchen/order', 'truck ordering page'], ['ex-login', '/login', 'operator sign-in (where /dashboard sends a signed-out visitor)'],
  ['ex-kds', '/kds/abc123', 'kitchen screen (signed out → /login)'], ['ex-dashboard', '/dashboard', 'operator dashboard (signed out → /login)']]

const results = {}, evidence = {}
let failed = 0
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${scope}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 700)}` : ''}`)
}
const note = (scope, key, value) => { (evidence[scope] ||= {})[key] = value }
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol
const get = (url, cookie) => new Promise((resolve, reject) => {
  const req = http.get(url, { timeout: 240000, headers: cookie ? { cookie } : {} }, res => { const c = []; res.on('data', d => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString(), location: res.headers.location })) })
  req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout')))
})
const walkFiles = (dir, out = []) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { if (e.name === 'node_modules' || e.name.startsWith('.')) continue; const p = path.join(dir, e.name); if (e.isDirectory()) walkFiles(p, out); else if (/\.(tsx?|css)$/.test(e.name)) out.push(p) } return out }

;(async () => {
  // ── 1 · the server HTML, and the code ──
  for (const [, p] of PAGES) {
    const off = await get(H + p), on = await get(H + p, 'hg-look=new')
    const has = (b, re) => re.test(b)
    check('server', `${p}: OFF — the live header and footer, no new ones (toggle "${(off.body.match(/data-site-look-toggle="(\w+)"/) || [])[1]}")`,
      off.status === 200 && has(off.body, /class="nav-in"/) && !has(off.body, /data-landing-header/) && !has(off.body, /data-new-footer/) && has(off.body, /data-site-look-toggle="off"/), off.status)
    check('server', `${p}: ON — the new header and footer, not the live ones`,
      on.status === 200 && has(on.body, /data-landing-header/) && has(on.body, /data-new-footer/) && !has(on.body, /class="nav-in"/) && has(on.body, /data-site-look-toggle="on"/), on.status)
  }
  for (const [, p, label] of EXCLUDED) {
    const r = await get(B + p, 'hg-look=new'), r2 = r.status >= 300 && r.status < 400 && r.location ? await get(new URL(r.location, B + p).href, 'hg-look=new') : r
    check('server', `excluded — ${label} ${p} (${r.status}${r.location ? ' → ' + r.location : ''}) with hg-look=new: no new header / footer, no toggle`,
      !/data-landing-header|data-new-footer|data-site-look-toggle/.test(r.body + r2.body), r.status)
  }
  { const r = await get(H + '/trucks/test-kitchen/order', 'hg-look=new')
    check('server', `excluded — the truck ordering page on the HatchGrab host (${r.status}) with hg-look=new: no switch`, !/data-landing-header|data-new-footer|data-site-look-toggle/.test(r.body), r.status) }
  { // the code: who imports the switch / the kit / the frame
    const files = [...walkFiles(path.join(REPO, 'app')), ...walkFiles(path.join(REPO, 'components')), ...walkFiles(path.join(REPO, 'lib'))]
    const rel = f => path.relative(REPO, f)
    const users = re => files.filter(f => re.test(fs.readFileSync(f, 'utf8'))).map(rel)
    const kitUsers = users(/public\/landing\/(site-look|site-look-chrome|features-look|SiteLookToggle|SiteLookAutoOn)['"]|from '\.\/(site-look|site-look-names|SiteLookAutoOn|SiteLookToggle|FeaturesPlanTable|FeaturesCompactRows)'/)
    note('code', 'switchUsers', kitUsers)
    const allowed = /^(components\/landing\/MarketingFrame\.tsx|app\/\(public\)\/\(site\)\/features\/page\.tsx|components\/public\/landing\/)/
    check('code', `the switch is imported only by MarketingFrame, the /features page and components/public/landing/ (${kitUsers.length} files)`, kitUsers.every(f => allowed.test(f)), kitUsers)
    const frameUsers = users(/from '@\/components\/landing\/MarketingFrame'/)
    note('code', 'frameUsers', frameUsers)
    const excludedRe = /^app\/\(app\)\/(manage|dashboard|admin|kds|o|order|trucks|try|setup|signup|login|venues|hire|domain|p|app)\//
    check('code', `MarketingFrame (the only place the switch acts) is used by no excluded area: ${frameUsers.length} files`, frameUsers.every(f => !excludedRe.test(f)), frameUsers)
    const frame = fs.readFileSync(path.join(REPO, 'components/landing/MarketingFrame.tsx'), 'utf8')
    const page = fs.readFileSync(path.join(REPO, 'app/(public)/(site)/features/page.tsx'), 'utf8')
    const look = fs.readFileSync(path.join(REPO, 'components/public/landing/site-look.ts'), 'utf8')
    check('code', 'production: the frame and the page import the kit only behind NODE_ENV !== "production" (dynamic import), and siteLook() returns OFF in production before reading a cookie',
      /const dev = process\.env\.NODE_ENV !== 'production'/.test(frame) && /dev && !landing \? await import\('@\/components\/public\/landing\/site-look-chrome'\)/.test(frame) && !/^import .*public\/landing/m.test(frame)
        && /process\.env\.NODE_ENV !== 'production' \? await import\('@\/components\/public\/landing\/features-look'\)/.test(page) && !/^import .*public\/landing/m.test(page)
        && /if \(process\.env\.NODE_ENV === 'production'\) return OFF\n\s+const \{ cookies \}/.test(look))
    check('code', 'the shared PlanTable (Manage › Billing) and the live LandingNav / LandingFooter are not edited (git diff empty)',
      require('child_process').execSync('git diff --name-only -- components/pricing/PlanTable.tsx components/landing/LandingNav.tsx components/landing/LandingFooter.tsx components/pricing/plan-table.css', { cwd: REPO }).toString().trim() === '')
  }
  { // item C — the preview's server HTML
    const r = await get(B + '/dev/landing-preview')
    const sec = (r.body.match(/data-hg-section="more-built-in"[\s\S]*?<\/h2>[\s\S]*?<\/p>/) || [''])[0]
    check('server', 'C: "More than just online ordering." ("More than" the accent) and "Stock, events, staff and paperwork, all in one place."; "And there’s more" gone',
      /<span class="[^"]*">More than<\/span><span>\s*just online ordering\.<\/span>/.test(sec) && sec.includes('Stock, events, staff and paperwork, all in one place.') && !sec.includes('And there’s'), sec.slice(0, 400))
  }

  const pw = require('playwright')
  const { PNG } = require('pngjs')
  const HIDE = 'nextjs-portal,[data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}'
  const ctxOf = async (browser, w, h, { on = false, pseudo = false, reducedMotion = 'reduce', dpr = 1 } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h ?? (w < 500 ? 900 : 1000) }, deviceScaleFactor: dpr, reducedMotion })
    const cookies = []
    for (const url of [H, B]) {
      if (on) cookies.push({ name: 'hg-look', value: 'new', url })
      if (pseudo) cookies.push({ name: 'hg-look-pseudo', value: '1', url })
    }
    if (cookies.length) await ctx.addCookies(cookies)
    return ctx
  }
  // the baseline's capture, exactly (sl1 baseline: walk the page, fonts, 1.2 s, full page, animations off)
  const capture = async (page, url, file, { goto = true } = {}) => {
    if (goto) {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      await page.addStyleTag({ content: HIDE })
      await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 100)) } window.scrollTo(0, 0) })
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(1200)
    }
    await page.screenshot({ path: file, fullPage: true, animations: 'disabled' })
    return PNG.sync.read(fs.readFileSync(file))
  }
  // FOR THE ON-vs-OFF COMPARISON ONLY (the plain captures are checked against the baseline first). Two things that are the header's or
  // the table's own would otherwise move everything after them by a fraction or by 12px, and text drawn at another sub-pixel position
  // anti-aliases differently (measured: identical words, up to 91/255 on glyph edges): (a) the new header is 60px on phones, the live
  // one 72px — held at 72px; its "Try free" shadow (8px below the header at 1440) is switched off; (b) /features' tables have
  // fractional heights (OFF 7736.094, ON 2748.297) — each is held at its height rounded up, so the footnotes start on a whole pixel.
  const steady = (page, on) => page.evaluate(on => {
    const st = document.createElement('style')
    st.textContent = on ? '[data-landing-header]{height:72px!important} [data-landing-header], [data-landing-header] *{box-shadow:none!important}' : ''
    document.head.appendChild(st)
    const t = document.querySelector(on ? '[data-features-table]' : '.pt-features')
    if (t) t.style.height = Math.ceil(t.getBoundingClientRect().height) + 'px'
    window.scrollTo(0, 0)
  }, on).then(() => page.waitForTimeout(300))
  const diffAll = (a, c) => { if (a.width !== c.width || a.height !== c.height) return -1; let d = 0; for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== c.data[i] || a.data[i + 1] !== c.data[i + 1] || a.data[i + 2] !== c.data[i + 2]) d++; return d }
  const diffRows = (a, ya, c, yc, h) => {   // rows [ya, ya+h) of a vs [yc, yc+h) of c
    if (a.width !== c.width || ya + h > a.height || yc + h > c.height || h < 0) return { d: -1 }
    // d = pixels that differ by more than 2/255 in a channel; faint = by 1–2/255 (compositing noise, reported, not failed)
    let d = 0, first = -1, faint = 0
    for (let y = 0; y < h; y++) for (let x = 0; x < a.width; x++) { const i = ((ya + y) * a.width + x) * 4, j = ((yc + y) * c.width + x) * 4; const m = Math.max(Math.abs(a.data[i] - c.data[j]), Math.abs(a.data[i + 1] - c.data[j + 1]), Math.abs(a.data[i + 2] - c.data[j + 2])); if (m > 2) { d++; if (first < 0) first = y } else if (m) faint++ }
    return { d, first, faint }
  }
  const bounds = on => {
    const doc = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top + scrollY), bottom: Math.round(r.bottom + scrollY) } }
    const header = on ? document.querySelector('[data-landing-header]') : document.querySelector('.hg-landing nav')
    const footer = on ? document.querySelector('[data-new-footer]') : document.querySelector('.hg-landing footer:not([data-new-footer])')
    const table = on ? document.querySelector('[data-features-table]') : document.querySelector('.pt-features')
    return { header: doc(header), footer: doc(footer), table: doc(table), sw: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }
  }

  // ── 2 · pixels: OFF = the baseline; ON = OFF between the header and the footer ──
  { const browser = await pw.chromium.launch()
    for (const [name, p] of PAGES) for (const w of [1440, 390]) {
      const scope = `chromium ${w}`, ref = path.join(BASE_DIR, `${name}-${w}.png`)
      const cOff = await ctxOf(browser, w), pOff = await cOff.newPage()
      const off0 = await capture(pOff, H + p, path.join(OUT, `off-${name}-${w}.png`))
      await steady(pOff, false); const off = await capture(pOff, null, path.join(OUT, `cmp-off-${name}-${w}.png`), { goto: false }); const bo = await pOff.evaluate(bounds, false); await cOff.close()
      const base = fs.existsSync(ref) ? PNG.sync.read(fs.readFileSync(ref)) : null
      const d = base ? diffAll(base, off0) : -2
      check(scope, `${p} OFF: identical to today's (${off0.width} × ${off0.height}; ${d} differing pixels)`, d === 0, { d, base: base && `${base.width}×${base.height}` })
      const cOn = await ctxOf(browser, w, undefined, { on: true }), pOn = await cOn.newPage()
      await capture(pOn, H + p, path.join(OUT, `on-${name}-${w}.png`))
      await steady(pOn, true); const on = await capture(pOn, null, path.join(OUT, `cmp-on-${name}-${w}.png`), { goto: false }); const bn = await pOn.evaluate(bounds, true); await cOn.close()
      note(scope, `${name}`, { off: bo, on: bn })
      if (!bo.header || !bo.footer || !bn.header || !bn.footer) { check(scope, `${p} ON: header / footer found`, false, { bo, bn }); continue }
      const segs = /features/.test(name) && bo.table && bn.table
        ? [['above the table', bo.header.bottom, bn.header.bottom, bo.table.top - bo.header.bottom, bn.table.top - bn.header.bottom], ['below the table', bo.table.bottom, bn.table.bottom, bo.footer.top - bo.table.bottom, bn.footer.top - bn.table.bottom]]
        : [['between the header and the footer', bo.header.bottom, bn.header.bottom, bo.footer.top - bo.header.bottom, bn.footer.top - bn.header.bottom]]
      for (const [label, yo, yn, ho, hn] of segs) {
        const r = ho === hn ? diffRows(off, yo, on, yn, ho) : { d: -1 }
        check(scope, `${p} ON: ${label} the same as OFF (${ho}px / ${hn}px high; ${r.d} differing pixels${r.first >= 0 ? ', first at +' + r.first : ''}${r.faint ? `; ${r.faint} more by only 1–2/255` : ''}); header held at ${bn.header.bottom - bn.header.top}px`, ho === hn && r.d === 0, { ho, hn, r })
      }
      check(scope, `${p} ON: no sideways scroll (${bn.sw})`, bn.sw <= w, bn.sw)
    }
    // ── 5 · excluded areas with the switch ON = their baselines ──
    for (const [name, p, label] of EXCLUDED) for (const w of [1440, 390]) {
      const ctx = await ctxOf(browser, w, undefined, { on: true }), page = await ctx.newPage()
      const img = await capture(page, H + p, path.join(OUT, `on-${name}-${w}.png`)); await ctx.close()
      const ref = path.join(BASE_DIR, `${name}-${w}.png`), d = fs.existsSync(ref) ? diffAll(PNG.sync.read(fs.readFileSync(ref)), img) : -2
      check(`chromium ${w}`, `excluded — ${label} ${p} with the switch ON: identical to its baseline (${d} differing pixels)`, d === 0, d)
    }
    // ── 7 · the live landing ──
    for (const w of [1440, 390]) for (const on of [false, true]) {
      const ctx = await ctxOf(browser, w, w === 390 ? 900 : 1000, { on }), page = await ctx.newPage()
      const img = await capture(page, H + '/uk', path.join(OUT, `live-${on ? 'on' : 'off'}-${w}.png`)); await ctx.close()
      const base = PNG.sync.read(fs.readFileSync(path.join(BASE_DIR, `landing-${w}.png`))), d = diffAll(base, img)
      check('live', `/uk at ${w}, switch ${on ? 'ON' : 'OFF'}: identical to the baseline (${d} differing pixels)`, d === 0, d)
    }
    for (const w of [1440, 390]) {   // landing-page-8's reference capture
      const ref = path.join(REPO, `docs/landing-preview-1/fidelity-live-${w}-chromium.png`)
      const ctx = await ctxOf(browser, w, w === 390 ? 900 : 1000, { on: true }), page = await ctx.newPage()
      await page.goto(H + '/uk', { waitUntil: 'networkidle', timeout: 240000 })
      await page.addStyleTag({ content: '[data-dev-toolbar], nextjs-portal { display: none !important; }' })
      await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)) } window.scrollTo(0, 0) })
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(1500)
      const p = path.join(OUT, `live-lp1-${w}.png`); await page.screenshot({ path: p, fullPage: true }); await ctx.close()
      const d = diffAll(PNG.sync.read(fs.readFileSync(ref)), PNG.sync.read(fs.readFileSync(p)))
      check('live', `/uk at ${w} (switch cookie set) = docs/landing-preview-1/fidelity-live-${w}-chromium.png (${d} differing pixels)`, d === 0, d)
    }
    // ── 6 · CLS, switch ON ──
    const init = () => { window.__cls = 0; window.__shifts = []; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__cls += e.value; window.__shifts.push(+e.value.toFixed(4)) } }).observe({ type: 'layout-shift', buffered: true }) }
    for (const [p, w] of [['/uk/features', 390], ['/uk/features', 1440], ['/uk/faq', 390], ['/uk/comparison/food-truck-ordering-system', 390], ['/terms', 390]]) {
      const ctx = await ctxOf(browser, w, undefined, { on: true, reducedMotion: 'no-preference' }), page = await ctx.newPage()
      await page.addInitScript(init)
      await page.goto(H + p, { waitUntil: 'networkidle', timeout: 240000 })
      await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 300) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 50)) } })
      await page.waitForTimeout(1500)
      const r = await page.evaluate(() => ({ cls: window.__cls, shifts: window.__shifts }))
      check(`chromium ${w}`, `CLS ${r.cls.toFixed(4)} loading and scrolling ${p} with the switch ON`, r.cls === 0, r)
      await ctx.close()
    }
    await browser.close() }

  // ── 3 / 4 · /features ON: the compact rows (Chromium + WebKit) ──
  const compact = () => {
    const box = document.querySelector('[data-features-compact]'), head = box.querySelector('[data-compact-head]')
    const shown = el => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0
    const rect = el => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left * 10) / 10, r: Math.round(r.right * 10) / 10, t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width * 10) / 10, h: Math.round(r.height) } }
    // a name's lines, from its words only (a raised footnote mark ¹ has a box of its own a few px higher)
    const lines = el => { const tops = []; const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n; (n = tw.nextNode());) { if (n.parentElement.closest('sup')) continue; const rg = document.createRange(); rg.selectNodeContents(n); for (const x of rg.getClientRects()) { if (x.width < 1) continue; if (!tops.some(t => Math.abs(t - x.top) < 4)) tops.push(x.top) } } return tops.length }
    const cols = [...head.children].slice(1)
    const centre = el => { const r = el.getBoundingClientRect(); return r.left + r.width / 2 }
    const buttons = [...box.querySelectorAll('button[data-compact-row]')]
    const misaligned = []
    for (const b of buttons) { const cells = [...b.children].slice(1); cells.forEach((c, i) => { const g = c.querySelector('[aria-hidden="true"]') || c; if (Math.abs(centre(g) - centre(cols[i])) > 1.5) misaligned.push({ row: b.dataset.compactRow, i, d: +(centre(g) - centre(cols[i])).toFixed(1) }) }) }
    const nameEls = buttons.map(b => b.querySelector('span > span:nth-child(2)'))
    const ns = getComputedStyle(nameEls[0])
    const chev = buttons[0].querySelector('[aria-hidden="true"]'), nameR = nameEls[0].getBoundingClientRect(), chevR = chev.getBoundingClientRect()
    const desk = document.querySelector('[data-features-desk]'), noteEl = document.querySelector('[data-features-trial-note]')
    const hs = getComputedStyle(head)
    const hdr = document.querySelector('[data-landing-header]')
    return {
      dir: getComputedStyle(box).direction, shown: shown(box), deskShown: shown(desk), note: noteEl && noteEl.textContent, noteShown: shown(noteEl), noteAbove: noteEl && noteEl.getBoundingClientRect().bottom <= head.getBoundingClientRect().top,
      perMonth: head.children[0].textContent, plans: cols.map(c => ({ name: c.children[0].textContent, price: c.children[1].textContent, w: rect(c).w })),
      rule: { w: hs.borderBottomWidth, c: hs.borderBottomColor, style: hs.borderBottomStyle }, headPos: hs.position, headerBottom: Math.round(hdr.getBoundingClientRect().bottom),
      rows: buttons.length, plainRows: box.querySelectorAll('div[data-compact-row]').length, groups: [...box.querySelectorAll('h2')].map(h => h.textContent),
      misaligned: misaligned.slice(0, 6), misalignedCount: misaligned.length,
      name: { size: ns.fontSize, weight: ns.fontWeight, color: ns.color, hyphens: ns.hyphens || ns.webkitHyphens, maxLines: Math.max(...nameEls.map(lines)), over2: nameEls.filter(n => lines(n) > 2).map(n => n.textContent).slice(0, 5) },
      chevAtStart: getComputedStyle(box).direction === 'rtl' ? chevR.left > nameR.left : chevR.right <= nameR.left + 0.5, chev: chev.textContent,
      expanded: buttons.map(b => b.getAttribute('aria-expanded')), panelsShown: [...box.querySelectorAll('[data-compact-detail]')].filter(shown).length,
      panels: box.querySelectorAll('[data-compact-detail]').length, controls: buttons.every(b => document.getElementById(b.getAttribute('aria-controls'))),
      hint: box.lastElementChild.textContent, trialText: /trial/i.test(head.textContent), sw: document.documentElement.scrollWidth,
    }
  }
  const splitWords = sel => {   // words broken across two lines inside the compact table
    const root = document.querySelector(sel), out = []
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let n; (n = walker.nextNode());) {
      const p = n.parentElement; if (!p || p.closest('[hidden]') || getComputedStyle(p).display === 'none' || p.closest('[class*="sr"]')) continue
      const t = n.textContent, re = /[^\s\-‐–—/​]+/g
      for (let m; (m = re.exec(t));) {
        if (m[0].length < 4) continue
        const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length)
        const rows = []; for (const x of r.getClientRects()) { if (x.width < 0.5) continue; if (!rows.some(v => Math.min(v.b, x.bottom) - Math.max(v.t, x.top) > 0.5 * Math.min(v.b - v.t, x.height))) rows.push({ t: x.top, b: x.bottom }) }
        if (rows.length > 1) out.push(m[0])
      }
    }
    return out.slice(0, 8)
  }
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    for (const [label, p, w, pseudo] of [['390', '/uk/features', 390, false], ['320', '/uk/features', 320, false], ['rtl 390', '/ae/features', 390, false], ['pseudo 390', '/uk/features', 390, true], ['de 390', '/de/features', 390, false]]) {
      const scope = `${engine} ${label}`
      const ctx = await ctxOf(browser, w, 844, { on: true, pseudo, dpr: 2 }), page = await ctx.newPage()
      await page.goto(H + p, { waitUntil: 'networkidle', timeout: 240000 })
      await page.addStyleTag({ content: HIDE }); await page.evaluate(() => document.fonts.ready)
      const m = await page.evaluate(compact)
      note(scope, 'compact', m)
      const english = !/rtl|de/.test(label)
      check(scope, `compact rows shown, the desktop table hidden; no Free trial column (${m.plans.map(p => p.name).join(' · ')})`, m.shown && !m.deskShown && m.plans.length === 3 && !m.trialText, m.plans)
      check(scope, `the note above the table: "${m.note}"`, m.noteShown && m.noteAbove && (pseudo ? /3/.test(m.note) : m.note === '🎁 Your 3-month free trial includes everything.'), m.note)
      check(scope, `the plan header: "${m.perMonth}", columns ${m.plans.map(p => `${p.w}px ${p.price}`).join(' / ')}, a ${m.rule.w} ${m.rule.style} rule ${m.rule.c}, ${m.headPos}`,
        (english && !pseudo ? m.perMonth === 'per month' : m.perMonth.length > 0) && m.plans.every(p => near(p.w, w >= 390 ? 58 : Math.max(50, 0.149 * w), 0.6) && /\d/.test(p.price)) && m.rule.w === '2px' && m.rule.c === NAVY && m.headPos === 'sticky', m)
      check(scope, `one row per feature: ${m.rows} buttons (+ ${m.plainRows} "What you pay" rows) in ${m.groups.length} sections; every ✓ / — / Soon under its plan (${m.misalignedCount} off by > 1.5px)`, m.rows >= 25 && m.plainRows === 3 && m.misalignedCount === 0, m.misaligned)
      // "may wrap to two lines": checked on the English page at 390; narrower phones and longer languages are reported (report §2)
      check(scope, `names ${m.name.size} ${m.name.weight} ${m.name.color}, hyphens ${m.name.hyphens}, at most ${m.name.maxLines} lines${m.name.over2.length ? ` (over two: ${m.name.over2.join(' / ')})` : ''}; the ▾ at the start (${m.chevAtStart})`,
        m.name.size === '14.5px' && m.name.weight === '600' && m.name.color === NAVY && m.name.hyphens === 'none' && (label !== '390' || m.name.maxLines <= 2) && m.chevAtStart && m.chev === '▾', m.name)
      check(scope, `descriptions hidden until tapped (${m.panelsShown} of ${m.panels} shown; aria-expanded all "false"; aria-controls resolve); hint "${m.hint}"`,
        m.panelsShown === 0 && m.panels === m.rows && m.expanded.every(x => x === 'false') && m.controls && (pseudo || !english ? m.hint.length > 0 : m.hint === 'Tap a feature to see what it does.'), m.expanded.slice(0, 3))
      const splits = await page.evaluate(splitWords, '[data-features-compact]')
      check(scope, `no word split across two lines in the compact table; no sideways scroll (${m.sw})`, splits.length === 0 && m.sw <= w, splits)
      if (label === '390' || label === 'rtl 390') {
        // sticky while scrolling: the plan header pinned under the site header, mid-table
        const pin = await page.evaluate(async () => {
          const box = document.querySelector('[data-features-compact]'), head = box.querySelector('[data-compact-head]'), hdr = document.querySelector('[data-landing-header]')
          const out = []
          for (const f of [0.35, 0.7]) { window.scrollTo(0, box.getBoundingClientRect().top + scrollY + box.offsetHeight * f); await new Promise(r => setTimeout(r, 200)); out.push({ head: Math.round(head.getBoundingClientRect().top), hdr: Math.round(hdr.getBoundingClientRect().bottom), hdrTop: Math.round(hdr.getBoundingClientRect().top) }) }
          return out
        })
        check(scope, `the plan header stays pinned under the site header while scrolling: ${pin.map(x => `${x.head}px (header bottom ${x.hdr}px)`).join(', ')}`, pin.every(x => x.hdrTop === 0 && near(x.head, x.hdr, 1.5)), pin)
        await page.screenshot({ path: path.join(OUT, `features-${label.replace(' ', '-')}-scrolled-${engine}.png`) })
        // tap: open, a second, close the first
        await page.evaluate(() => window.scrollTo(0, 0))
        const btn = i => page.locator('button[data-compact-row]').nth(i)
        const state = () => page.evaluate(() => [...document.querySelectorAll('button[data-compact-row]')].slice(0, 3).map(b => ({ x: b.getAttribute('aria-expanded'), shown: !document.getElementById(b.getAttribute('aria-controls')).hidden, bg: getComputedStyle(document.getElementById(b.getAttribute('aria-controls'))).backgroundColor, text: document.getElementById(b.getAttribute('aria-controls')).textContent.slice(0, 40) })))
        await btn(0).click(); const s1 = await state()
        await btn(1).click(); const s2 = await state()
        await page.screenshot({ path: path.join(OUT, `features-${label.replace(' ', '-')}-open-${engine}.png`) })
        await btn(0).click(); const s3 = await state()
        check(scope, `tap opens the description in a cream panel (${s1[0].bg}: "${s1[0].text}…"), a second stays open with it, tapping again closes`,
          s1[0].x === 'true' && s1[0].shown && s1[0].bg === 'rgb(255, 249, 243)' && s2[0].shown && s2[1].shown && s3[0].x === 'false' && !s3[0].shown && s3[1].shown, { s1, s2, s3 })
        await btn(1).click()
        // keyboard: Tab to the third row, Enter opens, Space closes
        // WebKit (as Safari by default) does not Tab to buttons, so there the third row is focused directly
        await page.evaluate(webkit => { const b = document.querySelectorAll('button[data-compact-row]'); b[webkit ? 2 : 1].focus() }, engine === 'webkit')
        if (engine !== 'webkit') await page.keyboard.press('Tab')
        await page.waitForTimeout(100)
        const focused = await page.evaluate(() => document.activeElement && document.activeElement.dataset.compactRow)
        await page.keyboard.press('Enter'); await page.waitForTimeout(150); const k1 = await state()
        await page.keyboard.press('Space'); await page.waitForTimeout(150); const k2 = await state()
        check(scope, `keyboard: ${engine === 'webkit' ? 'focused' : 'Tab reaches'} the next row (${focused}), Enter opens it, Space closes it`, !!focused && k1[2].x === 'true' && k1[2].shown && k2[2].x === 'false' && !k2[2].shown, { focused, k1: k1[2], k2: k2[2] })
      }
      await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(OUT, `features-${label.replace(' ', '-')}-${engine}.png`), fullPage: true })
      await ctx.close()
    }
    // desktop: the table with descriptions, no trial column, the note; compact rows hidden
    for (const [label, p] of [['1440', '/uk/features'], ['rtl 1440', '/ae/features']]) {
      const ctx = await ctxOf(browser, 1440, 1000, { on: true }), page = await ctx.newPage()
      await page.goto(H + p, { waitUntil: 'networkidle', timeout: 240000 }); await page.addStyleTag({ content: HIDE })
      const d = await page.evaluate(() => {
        const t = document.querySelector('[data-features-desk] .pt-features'), shown = el => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0
        return { shown: shown(t), compact: shown(document.querySelector('[data-features-compact]')), cols: [...t.querySelectorAll('.pt-col')].map(c => c.textContent), trial: !!t.querySelector('.pt-trial'),
          descs: [...t.querySelectorAll('.pt-desc')].filter(shown).length, note: document.querySelector('[data-features-trial-note]')?.textContent, sw: document.documentElement.scrollWidth,
          noteAbove: document.querySelector('[data-features-trial-note]').getBoundingClientRect().bottom <= t.getBoundingClientRect().top }
      })
      check(`${engine} ${label}`, `desktop: the table (${d.cols.length} plan columns: ${d.cols.join(' · ')}), no trial column, ${d.descs} descriptions visible, the note above ("${d.note}"), compact rows hidden; no sideways scroll`,
        d.shown && !d.compact && d.cols.length === 3 && !d.trial && d.descs >= 25 && d.noteAbove && /3/.test(d.note || '') && d.sw <= 1440, d)
      await page.screenshot({ path: path.join(OUT, `features-${label.replace(' ', '-')}-${engine}.png`) })
      await ctx.close()
    }
    await browser.close()
  }

  // ── 8 · the preview switches it on; the toggle; ?look=new ──
  { const browser = await pw.chromium.launch()
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } }), page = await ctx.newPage()
    await page.goto(H + '/dev/landing-preview', { waitUntil: 'networkidle', timeout: 240000 }); await page.waitForTimeout(500)
    const ck = (await ctx.cookies(H)).find(c => c.name === 'hg-look')
    await page.goto(H + '/uk/faq', { waitUntil: 'networkidle', timeout: 240000 })
    const after = await page.evaluate(() => ({ header: !!document.querySelector('[data-landing-header]'), footer: !!document.querySelector('[data-new-footer]') }))
    check('switch', `/dev/landing-preview sets hg-look=${ck && ck.value} by itself; the next marketing page (/uk/faq) then has the new header and footer`, ck && ck.value === 'new' && after.header && after.footer, { ck, after })
    // the toggle: off, then on again
    await page.locator('[data-site-look-toggle]').click(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(400)
    const t1 = await page.evaluate(() => ({ toggle: document.querySelector('[data-site-look-toggle]').dataset.siteLookToggle, header: !!document.querySelector('[data-landing-header]'), live: !!document.querySelector('.hg-landing nav .nav-in') }))
    await page.locator('[data-site-look-toggle]').click(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(400)
    const t2 = await page.evaluate(() => ({ toggle: document.querySelector('[data-site-look-toggle]').dataset.siteLookToggle, header: !!document.querySelector('[data-landing-header]') }))
    check('switch', `the dev toggle turns it off (${JSON.stringify(t1)}) and on again (${JSON.stringify(t2)})`, t1.toggle === 'off' && !t1.header && t1.live && t2.toggle === 'on' && t2.header, { t1, t2 })
    await ctx.close()
    const c2 = await browser.newContext({ viewport: { width: 390, height: 844 } }), p2 = await c2.newPage()
    await p2.goto(H + '/about?look=new', { waitUntil: 'networkidle', timeout: 240000 }); await p2.waitForTimeout(1500); await p2.waitForLoadState('networkidle')
    const q = await p2.evaluate(() => !!document.querySelector('[data-landing-header]'))
    await p2.goto(H + '/about?look=old', { waitUntil: 'networkidle', timeout: 240000 }); await p2.waitForTimeout(1500); await p2.waitForLoadState('networkidle')
    const q2 = await p2.evaluate(() => !!document.querySelector('[data-landing-header]'))
    check('switch', `?look=new turns it on (${q}), ?look=old off again (${!q2})`, q && !q2, { q, q2 })
    await c2.close()
    await browser.close() }

  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ H, B, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nsite-look-1: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
