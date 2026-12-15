#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-hero-4-screens.cjs — landing-hero-4 (9 December 2026, docs/landing-hero-4-report.md)
// The hero's two v4 layout fixes (hero-mockup-v4-desktop / -mobile.html): the tablet's count boxes and list run the screen's FULL width
// (16px margins), passing behind the phone, with the columns at the mockup's x positions; and the NARROW drawing (below 760px) at
// 520 × 440 — the tablet 520 × 364 at y 38, the phone at x 245, a strip of the tablet with both right-hand corners showing beyond the
// phone; all four tabs and the price column; rows 32 apart; the ticket and the row slide re-aimed. On the running dev server's
// /dev/hero-section. Run by hand: node scripts/landing-hero-4-screens.cjs  (BASE, default http://localhost:3000; the live landing on
// LIVE, default http://hatchgrab.localhost:3000/uk; it never starts a server).
// Writes docs/landing-hero-4/ (screenshots + checks.json; a re-run overwrites). FAILS (exit 1) when:
//   1 · /dev/hero-section does not answer 200;
//   2 · at 1440 / 768 / 390: something scrolls sideways; the drawing is not 952 × 480 (≥ 760) / 520 × 440 (< 760) scaled uniformly;
//       the tablet, phone, boxes or card are not at the mockup's design positions; the boxes and card do not run the screen's full width
//       (16 px margins) behind the phone; the five columns are not at 16 / 120 / 290 / 470 / 620 (desktop) or 10 / 52 / 150 / 290 / 380
//       (narrow); not four tabs, the first "Orders (5)" (the key's bracketed form, crossfading to 6); rows not 40 / 32 apart; [narrow] no strip of the tablet beyond the phone (58 design px, both corners);
//   3 · the frames at 0 / 4.6 / 8s (the hero's own animations seeked there) don't show the story, the rows don't slide exactly one row,
//       or the ticket does not land on Ben H.'s row;
//   4 · reduced motion does not show the END frame (the animator not fetched);
//   5 · RTL (?country=ae) is not mirrored — the phone on the left, the strip of tablet beyond it on the LEFT at 390 — or ?pseudo=1
//       overflows the section;
//   6 · [Chromium] the LCP element is not the H1, or any layout shift happens loading and playing the hero;
//   7 · the live landing (LIVE) differs from docs/landing-preview-1's screenshots of it (taken before this work), pixel for pixel.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/landing-hero-4')
const BASE = process.env.BASE || 'http://localhost:3000'
const LIVE = process.env.LIVE || 'http://hatchgrab.localhost:3000/uk'
const PAGE = `${BASE}/dev/hero-section`
fs.mkdirSync(OUT, { recursive: true })

// the v4 mockups' design px (the tablet's screen is inset 14)
const DESIGN = {
  desktop: { w: 952, h: 480, tablet: [0, 0, 810, 407], phone: [735, 38], boxes: [16, 60, 750], card: [16, 112, 750], cols: [16, 120, 290, 470, 620], row: 40 },
  narrow: { w: 520, h: 440, tablet: [0, 38, 520, 364], phone: [245, 0], boxes: [16, 50, 460], card: [16, 98, 460], cols: [10, 52, 150, 290, 380], row: 32 },
}
// landing-local-1 (14 Dec 2026): the sample customers are first name + initial (components/public/landing/sample-data.ts)
const END_ORDER = 'Sarah M. / James C. / Ben H. / Emma W. / Tom D. / Lisa B.'

const results = {}, evidence = {}
let failed = 0
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${scope}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 700)}` : ''}`)
}
const note = (scope, key, value) => { (evidence[scope] ||= {})[key] = value }
const get = url => new Promise((resolve, reject) => {
  const req = http.get(url, { timeout: 180000 }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)) })
  req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout')))
})

// the drawing's geometry in design px (relative to the device group; the tablet's content relative to its screen), read in the page
function geometry(designW) {
  const sec = document.querySelector('[data-hero]'), q = s => sec.querySelector(s)
  const g = q('[role="img"]').getBoundingClientRect(), u = g.width / designW
  const rel = (el, o = g) => { const b = el.getBoundingClientRect(); return { x: +((b.left - o.left) / u).toFixed(1), y: +((b.top - o.top) / u).toFixed(1), w: +(b.width / u).toFixed(1), h: +(b.height / u).toFixed(1), r: +((b.right - o.left) / u).toFixed(1) } }
  const tabletEl = q('[class*="tablet"]:not([class*="tabletScreen"]):not([class*="tabletLogo"])'), screenEl = q('[class*="tabletScreen"]')
  const phoneEl = q('[class*="phone"]:not([class*="phoneScreen"])'), screen = screenEl.getBoundingClientRect()
  const card = q('[class*="card"]:not([class*="cardFoot"])')
  const rows = [...card.children].filter(r => r.querySelector('[class*="rowName"]'))
  const cardBox = card.getBoundingClientRect()
  const cols = [...rows[0].children].map(c => c.firstElementChild || c).map(c => +((c.getBoundingClientRect().left - cardBox.left) / u).toFixed(1))
  const colsRtl = [...rows[0].children].map(c => c.firstElementChild || c).map(c => +((cardBox.right - c.getBoundingClientRect().right) / u).toFixed(1))
  const tabs = [...q('[class*="tabs"]').children].filter(t => getComputedStyle(t).display !== 'none').map(t => t.textContent)
  const pb = phoneEl.getBoundingClientRect(), tb = tabletEl.getBoundingClientRect()
  return {
    group: [Math.round(g.width), Math.round(g.height)], ratio: +(g.width / g.height).toFixed(3),
    tablet: rel(tabletEl), phone: rel(phoneEl),
    boxes: rel(q('[class*="counts"]'), screen), card: rel(card, screen), screenW: +(screen.width / u).toFixed(1),
    cols, colsRtl, tabs, rowGap: +((rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top) / u).toFixed(1),
    // the strip of tablet beyond the phone, on the phone's far side (LTR: right; RTL: left)
    stripRight: +((tb.right - pb.right) / u).toFixed(1), stripLeft: +((pb.left - tb.left) / u).toFixed(1), phoneLeftOfTablet: pb.left < tb.left,
    cardUnderPhone: cardBox.right > pb.left && cardBox.left < pb.right,
    sw: document.documentElement.scrollWidth,
  }
}

function heroState() {
  const sec = document.querySelector('[data-hero]'), q = s => sec.querySelector(s), cs = el => getComputedStyle(el)
  const tx = el => { const m = /matrix\(([^)]+)\)/.exec(cs(el).transform); return m ? m[1].split(',').map(Number) : [1, 0, 0, 1, 0, 0] }
  const op = el => +(+cs(el).opacity).toFixed(2)
  const dish = q('[class*="dish"]:not([class*="dishPhoto"]):not([class*="dishName"]):not([class*="dishDesc"]):not([class*="dishPrice"])')
  const dishIn = Math.abs(dish.getBoundingClientRect().left - q('[class*="phoneScreen"]').getBoundingClientRect().left) < 2
  const rows = [...sec.querySelectorAll('[class*="card"] > [class*="row"]')].filter(r => r.querySelector('[class*="rowName"]') && op(r) > 0.5)
    .map(r => ({ y: r.getBoundingClientRect().top, name: r.querySelector('[class*="rowName"]').textContent, status: r.querySelector('[class*="rowStatus"]').textContent })).sort((a, b) => a.y - b.y)
  const nr = q('[class*="newRow"]').getBoundingClientRect(), tk = q('[class*="ticket"]').getBoundingClientRect()
  return {
    phase: sec.dataset.phase || 'start', menuY: +tx(q('[class*="menuList"]'))[5].toFixed(1), dishIn,
    slotSel: [1, 2].map(i => op(q(`[class*="slot${i}"] [class*="slotSel"]`))), placed: op(q('[class*="addedLabel"]')),
    ticket: op(q('[class*="ticket"]')), newRow: op(q('[class*="newRow"]')),
    orders6: op(q('[class*="tabs"] [class*="countTo"]')), new1: op(q('[class*="counts"] [class*="countTo"]')),
    rowsShifted: +tx(q('[class*="shift"]'))[5].toFixed(2), order: rows.map(r => r.name).join(' / '), thirdStatus: rows[2] ? rows[2].status : null,
    ticketOnRow: Math.abs((tk.top + tk.bottom) / 2 - (nr.top + nr.bottom) / 2) <= nr.height / 2,
  }
}

const near = (a, b, tol = 1) => Math.abs(a - b) <= tol

;(async () => {
  for (const u of [PAGE, `${PAGE}?country=ae`, `${PAGE}?pseudo=1`]) {
    let s; try { s = await get(u) } catch (e) { s = e.message }
    check('server', `${u.replace(BASE, '')} → ${s}`, s === 200)
  }
  const pw = require('playwright')
  const { PNG } = require('pngjs')
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    const open = async (url, w, h, opts = {}) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: opts.reducedMotion || 'no-preference' })
      const page = await ctx.newPage()
      if (opts.init) await page.addInitScript(opts.init)
      if (opts.blockAnimator) await page.route('**/*hero-animator*', r => r.abort())
      if (opts.onResponse) page.on('response', opts.onResponse)
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      if (!opts.noStyle) await page.addStyleTag({ content: 'nextjs-portal{display:none!important} div:has(> [data-dev-replay]){display:none!important} html{scroll-behavior:auto!important}' })
      return { page, close: () => ctx.close() }
    }
    const shot = (page, name) => { const p = path.join(OUT, `${name}-${engine}.png`); return page.screenshot({ path: p }).then(() => console.log('    ' + path.relative(REPO, p))) }
    const shotDevices = async (page, name) => { const p = path.join(OUT, `${name}-${engine}.png`); await (await page.$('[data-hero] [class*="stage"]')).screenshot({ path: p }); console.log('    ' + path.relative(REPO, p)) }

    // ── 2 · layout at 1440 / 768 / 390 (the start frame; the animator kept out) ──
    for (const [w, h] of [[1440, 1300], [768, 1100], [390, 900]]) {
      const { page, close } = await open(PAGE, w, h, { blockAnimator: true })
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300)
      const kind = w >= 760 ? 'desktop' : 'narrow', D = DESIGN[kind]
      const m = await page.evaluate(geometry, D.w)
      const pos = near(m.ratio, +(D.w / D.h).toFixed(3), 0.005) && (kind === 'narrow' ? m.group[0] === w - 40 : w >= 1000 ? m.group[0] === 952 : m.group[0] < 952)
        && near(m.tablet.x, D.tablet[0]) && near(m.tablet.y, D.tablet[1]) && near(m.tablet.w, D.tablet[2]) && near(m.tablet.h, D.tablet[3])
        && near(m.phone.x, D.phone[0]) && near(m.phone.y, D.phone[1])
      check(`${engine} ${w}`, `${kind} drawing ${m.group.join(' × ')} (ratio ${m.ratio}); tablet ${m.tablet.w} × ${m.tablet.h} at ${m.tablet.x}, ${m.tablet.y}; phone at ${m.phone.x}, ${m.phone.y} (design px)`, pos, m)
      const full = near(m.boxes.x, 16) && near(m.boxes.y, D.boxes[1]) && near(m.boxes.w, D.boxes[2]) && near(m.screenW - m.boxes.r, 16)
        && near(m.card.x, 16) && near(m.card.y, D.card[1]) && near(m.card.w, D.card[2]) && near(m.screenW - m.card.r, 16) && m.cardUnderPhone
      check(`${engine} ${w}`, `the boxes and the list run the screen's full width (boxes ${m.boxes.w} at ${m.boxes.x}, card ${m.card.w} at ${m.card.x}; ${+(m.screenW - m.card.r).toFixed(1)} px to the screen's end), passing behind the phone (${m.cardUnderPhone})`, full, { boxes: m.boxes, card: m.card, screenW: m.screenW })
      const cols = m.cols.every((x, i) => near(x, D.cols[i], 1.5))
      check(`${engine} ${w}`, `five columns at ${m.cols.join(' / ')} (the mockup: ${D.cols.join(' / ')}); ${m.tabs.length} tabs (${m.tabs.join(' | ')} — "Orders (5)" crossfading to "(6)", Dominic 9 Dec: A); rows ${m.rowGap} apart`, cols && m.cols.length === 5 && m.tabs.length === 4 && m.tabs[0] === 'Orders (56)' && near(m.rowGap, D.row, 0.6), { cols: m.cols, tabs: m.tabs, rowGap: m.rowGap })
      if (kind === 'narrow') check(`${engine} ${w}`, `a strip of the tablet shows beyond the phone: ${m.stripRight} design px on the right (520 − 245 − 217 = 58), both right-hand corners`, near(m.stripRight, 58), m.stripRight)
      check(`${engine} ${w}`, `no sideways scroll (${m.sw})`, m.sw <= w, m.sw)
      note(`${engine} ${w}`, 'geometry', m)
      await shot(page, `start-${w}`); await shotDevices(page, `devices-start-${w}`)
      await close()
    }

    // ── 3 · frames at 0 / 4.6 / 8s ──
    for (const [w, h] of [[1440, 1300], [768, 1100], [390, 900]]) {
      const { page, close } = await open(PAGE, w, h)
      // the play rule needs the whole device group in view (≥ 99%, 400ms): at 390 × 900 the narrow drawing's foot is below the fold on
      // load (recorded), so the page is scrolled to put the devices in view, as a visitor would
      await page.waitForTimeout(1500)
      const fold = await page.evaluate(() => { const g = document.querySelector('[data-hero] [role="img"]').getBoundingClientRect(); return { phase: document.querySelector('[data-hero]').dataset.phase || 'start', groupBottom: Math.round(g.bottom), viewport: innerHeight } })
      note(`${engine} ${w}`, 'on load', fold)
      if (fold.phase !== 'go') await page.evaluate(() => { const g = document.querySelector('[data-hero] [role="img"]').getBoundingClientRect(); window.scrollTo(0, g.top + scrollY - (innerHeight - g.height) / 2) })
      const went = await page.waitForFunction(() => document.querySelector('[data-hero]').dataset.phase === 'go', null, { timeout: 15000 }).then(() => true, () => false)
      check(`${engine} ${w}`, `the hero plays once the devices are in full view (${fold.phase === 'go' ? 'on load' : `after scrolling: on load the devices ended at ${fold.groupBottom}px of a ${fold.viewport}px viewport`})`, went, fold)
      const f = {}
      for (const t of [0, 4.6, 4.85, 8]) {
        await page.evaluate(ms => { for (const a of document.querySelector('[data-hero]').getAnimations({ subtree: true })) { a.pause(); a.currentTime = ms } }, t * 1000)
        f[t] = await page.evaluate(heroState)
        if (t !== 4.85) await shotDevices(page, `frame-${String(t).replace('.', '_')}s-${w}`)
      }
      const D = DESIGN[w >= 760 ? 'desktop' : 'narrow']
      const u = await page.evaluate(dw => document.querySelector('[data-hero] [role="img"]').getBoundingClientRect().width / dw, D.w)
      const story = f[0].menuY === 0 && !f[0].dishIn && f[0].slotSel[0] === 1 && f[0].newRow === 0 && f[0].orders6 === 0 && f[0].new1 === 0
        && f[4.6].dishIn && f[4.6].slotSel[1] === 1 && f[4.6].placed === 1 && f[4.6].ticket > 0.5 && f[4.6].rowsShifted === 0
        && f[8].newRow === 1 && f[8].orders6 === 1 && f[8].new1 === 1 && f[8].placed === 0 && f[8].ticket === 0 && f[8].order === END_ORDER && f[8].thirdStatus === 'New'
        && near(f[8].rowsShifted, D.row * u, 0.6)
      check(`${engine} ${w}`, `frames: 0s the menu, 17:15, Orders 5, New 0; 4.6s the dish screen, 17:30, "Order placed ✓", the ticket flying; 8s ${f[8].order} (the third "${f[8].thirdStatus}"), rows down ${f[8].rowsShifted}px = ${D.row} design px, Orders 6, New 1`, story, f)
      check(`${engine} ${w}`, `the ticket lands on Ben H.'s row (4.85s, the end of its flight): ${f[4.85].ticketOnRow}`, f[4.85].ticketOnRow && f[4.85].ticket === 1, f[4.85])
      note(`${engine} ${w}`, 'frames', f)
      await close()
    }

    // ── 4 · reduced motion: the END frame ──
    for (const [w, h] of [[1440, 1300], [390, 900]]) {
      const reqs = []
      const { page, close } = await open(PAGE, w, h, { reducedMotion: 'reduce', onResponse: r => { if (/hero-animator/.test(r.url())) reqs.push(r.url()) } })
      await page.waitForTimeout(2000)
      const st = await page.evaluate(heroState)
      check(`${engine} ${w}`, `reduced motion: the END frame (dish screen, 17:30, Ben H.'s New row third, Orders 6, New 1), no animator fetched (${reqs.length})`,
        st.phase === 'end' && st.dishIn && st.slotSel[1] === 1 && st.newRow === 1 && st.orders6 === 1 && st.new1 === 1 && st.order === END_ORDER && reqs.length === 0, st)
      await shotDevices(page, `end-reduced-motion-${w}`)
      await close()
    }

    // ── 5 · RTL and pseudo ──
    for (const [label, q, w, h] of [['rtl 1440', '?country=ae', 1440, 1300], ['rtl 390', '?country=ae', 390, 900], ['pseudo 1440', '?pseudo=1', 1440, 1300], ['pseudo 390', '?pseudo=1', 390, 900]]) {
      const { page, close } = await open(PAGE + q, w, h, { reducedMotion: 'reduce' })
      await page.waitForTimeout(800)
      const D = DESIGN[w >= 760 ? 'desktop' : 'narrow']
      const m = await page.evaluate(geometry, D.w)
      const outside = await page.evaluate(() => { const sec = document.querySelector('[data-hero]'), sr = sec.getBoundingClientRect(); return [...sec.querySelectorAll('*')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < sr.left - 1 || b.right > sr.right + 1) }).length })
      const rtl = label.startsWith('rtl')
      const ok = m.sw <= w && outside === 0 && (rtl ? (w >= 760 ? m.phoneLeftOfTablet : near(m.stripLeft, 58)) && m.colsRtl.every((x, i) => near(x, D.cols[i], 1.5)) : true)
      check(`${engine} ${label}`, rtl ? `RTL: ${w < 760 ? `the phone toward the left, the strip of tablet beyond it on the LEFT (${m.stripLeft} design px)` : 'the phone on the left of the tablet'}; the columns mirrored (${m.colsRtl.join(' / ')} from the right); no sideways scroll (${m.sw}); nothing outside the section`
        : `pseudo-localised: no sideways scroll (${m.sw}), nothing outside the section (${outside})`, ok, { ...m, outside })
      await shot(page, label.replace(' ', '-')); await shotDevices(page, `devices-${label.replace(' ', '-')}`)
      await close()
    }

    // ── 6 · [Chromium] LCP = H1; CLS 0 ──
    if (engine === 'chromium') {
      const init = () => { window.__lcp = []; window.__cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lcp.push({ tag: e.element && e.element.tagName, t: Math.round(e.startTime) }) }).observe({ type: 'largest-contentful-paint', buffered: true }); new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true }) }
      for (const [w, h] of [[1440, 1300], [390, 900]]) {
        const { page, close } = await open(PAGE, w, h, { init, noStyle: true })
        await page.waitForFunction(() => document.querySelector('[data-hero]').dataset.phase === 'go', null, { timeout: 15000 }).catch(() => {})
        await page.waitForTimeout(8200)
        const r = await page.evaluate(() => ({ lcp: window.__lcp, cls: window.__cls }))
        const last = r.lcp[r.lcp.length - 1]
        check(`chromium ${w}`, `the LCP element is the H1 (${last && last.tag}); CLS ${r.cls.toFixed(4)} loading and playing`, last && last.tag === 'H1' && r.cls === 0, r)
        await close()
      }
    }
    await browser.close()
  }

  // ── 7 · the live landing unchanged ──
  { const b = await require('playwright').chromium.launch()
    for (const w of [1440, 390]) {
      const ref = path.join(REPO, `docs/landing-preview-1/fidelity-live-${w}-chromium.png`)
      if (!fs.existsSync(ref)) { check('live', `${w}: reference screenshot missing`, false); continue }
      const ctx = await b.newContext({ viewport: { width: w, height: w === 390 ? 900 : 1000 }, deviceScaleFactor: 1, reducedMotion: 'reduce' }), page = await ctx.newPage()
      await page.goto(LIVE, { waitUntil: 'networkidle', timeout: 240000 })
      await page.addStyleTag({ content: '[data-dev-toolbar], nextjs-portal { display: none !important; }' })
      await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)) } window.scrollTo(0, 0) })
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(1500)
      const p = path.join(OUT, `live-${w}-chromium.png`); await page.screenshot({ path: p, fullPage: true })
      const a = PNG.sync.read(fs.readFileSync(ref)), c = PNG.sync.read(fs.readFileSync(p))
      let diff = 0
      if (a.width === c.width && a.height === c.height) for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== c.data[i] || a.data[i + 1] !== c.data[i + 1] || a.data[i + 2] !== c.data[i + 2]) diff++
      check('live', `${LIVE} at ${w}: the same size as before (${c.width} × ${c.height}) and ${diff} differing pixels`, a.width === c.width && a.height === c.height && diff === 0, { diff })
      await ctx.close()
    }
    await b.close() }

  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ base: BASE, live: LIVE, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nlanding-hero-4: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
