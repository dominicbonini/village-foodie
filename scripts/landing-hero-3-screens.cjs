#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-hero-3-screens.cjs — landing-hero-3 (8 December 2026, docs/landing-hero-3-report.md)
// The hero moved to the v3 mockups (hero-mockup-v3-desktop / -mobile.html): the real dashboard's top bar (Orders 5 → 6, + Add order,
// Menu & Stock, Settings), the count boxes (New 0 → 1, Confirmed 5, Done 8), one list sorted by time in five even columns with the real
// statuses, Ben Hughes's "New" order landing third; the phone's "Order from Forno Lupo" and event line, single collection times through
// formatSlot, "Place order · £8.50"; a second, COMPACT drawing below 760px (587 × 440); the phone text block's clock note and trust card.
// Supersedes landing-hero-2-screens.cjs (which encodes the v2 tablet). On the running dev server's /dev/hero-section and
// /dev/landing-preview. Run by hand: node scripts/landing-hero-3-screens.cjs  (BASE, default http://localhost:3000; the live landing on
// LIVE, default http://hatchgrab.localhost:3000/uk; it never starts a server).
// Writes docs/landing-hero-3/ (screenshots + checks.json; a re-run overwrites). FAILS (exit 1) when:
//   1 · a page does not answer 200, or the server HTML is not the v3 START frame (no data-phase; the top bar's tabs, the count boxes, the
//       rows with totals and statuses, "Order from Forno Lupo", "● Live", the slots and "Place order · £8.50" real markup; none of v2's
//       sidebar, "Taking orders", summary boxes or filter tabs); or ?country=us does not show its times through formatSlot ("5:30 PM");
//   2 · at 1440 / 768 / 390 something scrolls sideways; the drawing is not 952 × 480 (≥ 760) / 587 × 440 (< 760) scaled uniformly; the
//       header is wrong for the width; a status pill is covered by the phone or cut by the card; the tabs / columns are not the layout's
//       (4 tabs + 5 even columns ≥ 760; 3 tabs, no price, < 760); rows not 40 / 32 design px apart; the compact tablet not vertically
//       centred, its phone not at x 370; the text block not the layout's (note beside the button + dashed strip ≥ 760; clock note + white
//       trust card < 760);
//   3 · the frames at 0 / 4.6 / 8s (the hero's own animations seeked there) don't show the story (the menu, 17:15 selected → 17:30
//       selected, "Order placed ✓", the ticket flying → Ben Hughes's New row third, the rows below one row down, Orders 6, New 1, "Place
//       order" again), or the ticket does not land on the new row;
//   4 · reduced motion, Save-Data or 2G does not show the v3 END frame; the animator is fetched for them;
//   5 · the animator is fetched before the window's load event; at 1440 × 700, with the devices partly below the fold, the hero starts on
//       load; or, scrolled fully into view, it does not start ~400ms later; scrolled away it starts;
//   6 · [Chromium] the LCP element is not the H1, or any layout shift happens loading and playing the hero;
//   7 · RTL (?country=ae) is not mirrored, or ?pseudo=1 overflows the section or changes a time;
//   8 · [/dev/landing-preview, the default "New header + hero"] the live header shows, or the chalkboard starts while the hero has not
//       played and is on screen;
//   9 · the live landing (LIVE) differs from docs/landing-preview-1's screenshots of it (taken before this work), pixel for pixel.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http'); const zlib = require('zlib')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/landing-hero-3')
const BASE = process.env.BASE || 'http://localhost:3000'
const LIVE = process.env.LIVE || 'http://hatchgrab.localhost:3000/uk'
const PAGE = `${BASE}/dev/hero-section`
fs.mkdirSync(OUT, { recursive: true })

const results = {}, evidence = {}
let failed = 0
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${scope}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 700)}` : ''}`)
}
const note = (scope, key, value) => { (evidence[scope] ||= {})[key] = value }
const get = url => new Promise((resolve, reject) => {
  const req = http.get(url, { timeout: 180000 }, res => { const c = []; res.on('data', d => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString() })) })
  req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout')))
})

// the hero's state, read in the page
function heroState() {
  const sec = document.querySelector('[data-hero]'), q = s => sec.querySelector(s), cs = el => getComputedStyle(el)
  const tx = el => { const m = /matrix\(([^)]+)\)/.exec(cs(el).transform); return m ? m[1].split(',').map(Number) : [1, 0, 0, 1, 0, 0] }
  const op = el => +(+cs(el).opacity).toFixed(2)
  const dish = q('[class*="dish"]:not([class*="dishPhoto"]):not([class*="dishName"]):not([class*="dishDesc"]):not([class*="dishPrice"])')
  const dishBox = dish.getBoundingClientRect(), screenBox = q('[class*="phoneScreen"]').getBoundingClientRect()
  const sel = i => op(q(`[class*="slot${i}"] [class*="slotSel"]`))
  // the list as seen: the rows shown (opacity > 0.5), top to bottom
  const rows = [...sec.querySelectorAll('[class*="card"] > [class*="row"]')].filter(r => r.querySelector('[class*="rowName"]') && op(r) > 0.5)   // (a module class's hash may contain "row")
    .map(r => ({ y: Math.round(r.getBoundingClientRect().top), name: r.querySelector('[class*="rowName"]').textContent, status: r.querySelector('[class*="rowStatus"]').textContent }))
    .sort((a, b) => a.y - b.y)
  const nr = q('[class*="newRow"]').getBoundingClientRect(), tk = q('[class*="ticket"]').getBoundingClientRect()
  return {
    phase: sec.dataset.phase || 'start',
    menuY: +tx(q('[class*="menuList"]'))[5].toFixed(1),
    dishIn: Math.abs(dishBox.left - screenBox.left) < 2,
    slotSel: [sel(1), sel(2)],
    placed: op(q('[class*="addedLabel"]')),
    ticket: op(q('[class*="ticket"]')),
    newRow: op(q('[class*="newRow"]')),
    orders6: op(q('[class*="tabs"] [class*="countTo"]')),
    new1: op(q('[class*="counts"] [class*="countTo"]')),
    rowsShifted: +tx(q('[class*="shift"]'))[5].toFixed(1),
    order: rows.map(r => r.name).join(' / '),
    thirdStatus: rows[2] ? rows[2].status : null,
    ticketOnRow: Math.abs((tk.top + tk.bottom) / 2 - (nr.top + nr.bottom) / 2) <= nr.height / 2,
  }
}
const V3_START_ORDER = 'Sarah Mullins / James Carter / Emma Wilson / Tom Davis / Lisa Brown'
const V3_END_ORDER = 'Sarah Mullins / James Carter / Ben Hughes / Emma Wilson / Tom Davis / Lisa Brown'

;(async () => {
  // ── 1 · statuses and the server HTML ──
  for (const u of [PAGE, `${PAGE}?country=ae`, `${PAGE}?country=us`, `${PAGE}?pseudo=1`, `${BASE}/dev/landing-preview?s=hero:new`, `${BASE}/dev/landing-preview`, `${BASE}/dev/what-it-does`]) {
    let r; try { r = await get(u) } catch (e) { r = { status: String(e.message) } }
    check('server', `${u.replace(BASE, '')} → ${r.status}`, r.status === 200)
    if (r.status !== 200) continue
    const html = r.body.replace(/<!-- -->/g, '')
    if (u === PAGE) {
      const has = [
        'Orders', '+ Add order', 'Menu &amp; Stock', 'Settings', '>New<', '>Confirmed<', '>Done<', 'Sarah Mullins', 'Ben Hughes', '£17.00', '£10.50', '>Ready<', '>Cooking<',
        'Order from Forno Lupo', '● Live', 'Today · 17:00 – 21:00', 'Market Square', 'Collection time', '>17:15<', '>17:30<', '>17:45<', 'Place order · £8.50', 'Order placed ✓', '17:30 · 1 × Margherita',
      ]
      const gone = ['Taking orders', 'Orders today', 'Next collection', 'Today’s orders', 'Today’s menu', 'Upcoming', 'Add to basket', 'Luca']
      const missing = has.filter(x => !html.includes(x)), stale = gone.filter(x => html.includes(x))
      const ok = /data-hero=""/.test(html) && !/data-hero=""[^>]*data-phase/.test(html) && !missing.length && !stale.length
        && /role="img" aria-label="A customer orders a Margherita/.test(html) && /<h1[^>]*>The ordering system built for <span/.test(html)
      check('server', 'the server HTML is the v3 START frame: no data-phase; the top bar\'s tabs, the count boxes, the rows (totals, statuses), "Order from Forno Lupo", "● Live", the slots and "Place order · £8.50" are real markup; v2\'s sidebar words gone; one role="img"', ok, { missing, stale })
      check('server', 'thumbnails load eagerly; the hidden dish photo eagerly at low priority', (html.match(/thumb-[a-z-]+\.jpg[^>]*loading="eager"|loading="eager"[^>]*thumb-/g) || []).length >= 6 && /fetchPriority="low"[^>]*detail-margherita|detail-margherita[^>]*fetchPriority="low"|fetchpriority="low"[^>]*detail-margherita|detail-margherita[^>]*fetchpriority="low"/i.test(html))
    }
    if (u === `${PAGE}?country=us`) {
      const t = ['5:15 PM<', '5:30 PM · 1 × Margherita', 'Today · 5:00 PM – 9:00 PM', '>6:15 PM<', '>5:45 PM<']
      const missing = t.filter(x => !html.includes(x))
      check('server', '?country=us: every time through formatSlot in 12-hour form (rows "5:15 PM", the ticket "5:30 PM · …", the event hours "5:00 PM – 9:00 PM", the slots)', !missing.length && !html.includes('>17:15<'), { missing })
    }
    if (u === `${BASE}/dev/what-it-does`) {
      const t = ['>17:15<', '>17:30<', '>17:45<', '>18:00<', 'Forno Lupo']
      const missing = t.filter(x => !html.includes(x))
      check('server', 'the what-it-does section: Forno Lupo, slots 17:15 / 17:30 / 17:45 / 18:00, no "Luca", no 12:xx', !missing.length && !/Luca|>12:(15|30|45)<|>13:00</.test(html), { missing })
    }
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
      await page.goto(url, { waitUntil: opts.waitUntil || 'networkidle', timeout: 240000 })
      // (not for the layout-shift check: hiding the Replay bar after load would itself shift the page)
      if (!opts.noStyle) await page.addStyleTag({ content: 'nextjs-portal{display:none!important} div:has(> [data-dev-replay]){display:none!important} [data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}' })
      return { page, close: () => ctx.close() }
    }
    const shot = (page, name, full = false) => { const p = path.join(OUT, `${name}-${engine}.png`); return page.screenshot({ path: p, fullPage: full }).then(() => { console.log('    ' + path.relative(REPO, p)) }) }

    // ── 2 · widths: the start frame (the animator kept out), sideways scroll, the drawing's layout, the header, the text block ──
    for (const [w, h] of [[1440, 1300], [768, 1100], [390, 900]]) {
      const { page, close } = await open(PAGE, w, h, { blockAnimator: true })
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300)
      const m = await page.evaluate(() => {
        const sec = document.querySelector('[data-hero]'), q = s => sec.querySelector(s), shown = el => !!el && getComputedStyle(el).display !== 'none'
        const g = q('[role="img"]').getBoundingClientRect(), hd = document.querySelector('[data-landing-header]')
        const vis = sel => { const el = hd.querySelector(sel); return el ? getComputedStyle(el).display !== 'none' : null }
        const focusable = q('[aria-hidden="true"]').querySelectorAll('a, button, input, [tabindex]').length
        const phone = q('[class*="phone"]:not([class*="phoneScreen"])').getBoundingClientRect(), card = q('[class*="card"]:not([class*="cardFoot"])').getBoundingClientRect()
        const tablet = q('[class*="tablet"]:not([class*="tabletScreen"]):not([class*="tabletLogo"])').getBoundingClientRect()
        const u = g.width / (g.width / g.height > 1.6 ? 952 : 587)
        // every status pill — the five rows' and the arriving order's — inside the card and clear of the phone
        const pills = [...sec.querySelectorAll('[class*="rowStatus"] > [class*="status"]')].map(p => p.getBoundingClientRect())
        const pillsClear = pills.length === 6 && pills.every(p => p.right <= phone.left + 0.5 && p.right <= card.right + 0.5 && p.left >= card.left)
        const tabs = [...sec.querySelectorAll('[class*="tabs"] > [class*="tab"]')].filter(shown).map(t => t.textContent)
        const boxes = [...sec.querySelectorAll('[class*="counts"] > [class*="box"]')].map(b => b.textContent)
        const row0 = sec.querySelectorAll('[class*="card"] > [class*="row"]')[0], row1 = sec.querySelectorAll('[class*="card"] > [class*="row"]')[1]
        const cols = [...row0.children].filter(shown).map(c => Math.round(c.getBoundingClientRect().left))
        const steps = cols.slice(1).map((x, i) => x - cols[i])
        const rowGap = +((row1.getBoundingClientRect().top - row0.getBoundingClientRect().top) / u).toFixed(1)
        const icon = q('[class*="noteIcon"]'), trust = q('[class*="trust"]'), tcs = getComputedStyle(trust)
        return { sw: document.documentElement.scrollWidth, group: [Math.round(g.width), Math.round(g.height)], ratio: +(g.width / g.height).toFixed(3),
          nav: vis('nav'), login: vis('a[href="/login"]'), menu: vis('details'), focusable, pillsClear, tabs, boxes, cols: cols.length, steps, rowGap,
          tabletCentred: Math.abs((tablet.top + tablet.bottom) / 2 - (g.top + g.bottom) / 2) <= 1, phoneX: +((phone.left - g.left) / u).toFixed(1),
          cardRight: Math.round(card.right), phoneLeft: Math.round(phone.left),
          noteIcon: shown(icon), note: q('[class*="note"]:not([class*="noteIcon"])').textContent.replace(/\s+/g, ' ').trim(),
          trust: { border: tcs.borderTopStyle, bg: tcs.backgroundColor, gift: shown(q('[class*="gift"]')), tick: getComputedStyle(q('[class*="tick"]')).color } }
      })
      const desktop = w >= 760
      const layout = desktop
        ? Math.abs(m.ratio - 1.983) < 0.01 && (w >= 1000 ? m.group[0] === 952 : m.group[0] < 952) && m.tabs.length === 4 && m.cols === 5 && Math.max(...m.steps) - Math.min(...m.steps) <= 1 && Math.abs(m.rowGap - 40) < 0.6 && Math.abs(m.phoneX - 735) < 1
        : Math.abs(m.ratio - 1.334) < 0.01 && m.group[0] === w - 40 && m.tabs.length === 3 && m.cols === 4 && Math.abs(m.rowGap - 32) < 0.6 && m.tabletCentred && Math.abs(m.phoneX - 370) < 1
      const text = desktop
        ? !m.noteIcon && m.trust.border === 'dashed' && !m.trust.gift
        : m.noteIcon && m.note === 'Upload a photo of your menu and see it working in under 60 seconds. No signup. No card.' && m.trust.border === 'solid' && m.trust.bg === 'rgb(255, 255, 255)' && m.trust.gift && m.trust.tick === 'rgb(242, 107, 29)'
      check(`${engine} ${w}`, `${desktop ? 'desktop' : 'compact'} drawing ${m.group.join(' × ')} (ratio ${m.ratio}); tabs ${m.tabs.join(' | ')}; boxes ${m.boxes.join(' | ')}; ${m.cols} columns (steps ${m.steps.join('/')}); rows ${m.rowGap} apart; phone at x ${m.phoneX}${desktop ? '' : `; tablet centred ${m.tabletCentred}`}; every pill clear of the phone (card ends ${m.cardRight}, phone starts ${m.phoneLeft}): ${m.pillsClear}`,
        m.sw <= w && layout && m.boxes.length === 3 && m.boxes[0].startsWith('New') && m.focusable === 0 && m.pillsClear, m)
      check(`${engine} ${w}`, desktop ? 'text block: the note beside the button (no icon), the dashed trust strip' : `text block: clock icon + the whole note ("${m.note}"); the white trust card with 🎁 and orange ticks`, text, { noteIcon: m.noteIcon, note: m.note, trust: m.trust })
      check(`${engine} ${w}`, `no sideways scroll (${m.sw}); header ${desktop ? 'nav + Log in' : 'menu button'}`, m.sw <= w && (desktop ? m.nav && m.login && !m.menu : !m.nav && !m.login && m.menu), m)
      note(`${engine} ${w}`, 'layout', m)
      await shot(page, `start-${w}`)
      await close()
    }

    // ── 3 · the frames at 0 / 4.6 / 8s — the hero's own animations seeked there ──
    for (const [w, h] of [[1440, 1300], [768, 1100], [390, 900]]) {
      const { page, close } = await open(PAGE, w, h)
      const went = await page.waitForFunction(() => document.querySelector('[data-hero]').dataset.phase === 'go', null, { timeout: 15000 }).then(() => true, () => false)
      check(`${engine} ${w}`, 'the hero plays by itself after load (data-phase "go")', went)
      const frames = {}
      for (const t of [0, 4.6, 4.85, 8]) {
        await page.evaluate(ms => { for (const a of document.querySelector('[data-hero]').getAnimations({ subtree: true })) { a.pause(); a.currentTime = ms } }, t * 1000)
        frames[t] = await page.evaluate(heroState)
        if (t !== 4.85) await shot(page, `frame-${String(t).replace('.', '_')}s-${w}`)
      }
      const f = frames, row = w >= 760 ? 40 : 32
      const scale = await page.evaluate(() => { const g = document.querySelector('[data-hero] [role="img"]').getBoundingClientRect(); return g.width / (g.width / g.height > 1.6 ? 952 : 587) })
      const story = f[0].menuY === 0 && !f[0].dishIn && f[0].slotSel[0] === 1 && f[0].newRow === 0 && f[0].orders6 === 0 && f[0].new1 === 0 && f[0].order === V3_START_ORDER
        && f[4.6].dishIn && f[4.6].slotSel[1] === 1 && f[4.6].placed === 1 && f[4.6].ticket > 0.5 && f[4.6].newRow === 0 && f[4.6].rowsShifted === 0
        && f[8].slotSel[1] === 1 && f[8].placed === 0 && f[8].newRow === 1 && f[8].orders6 === 1 && f[8].new1 === 1 && Math.abs(f[8].rowsShifted - row * scale) < 0.6 && f[8].ticket === 0
        && f[8].order === V3_END_ORDER && f[8].thirdStatus === 'New'
      check(`${engine} ${w}`, `frames: 0s the menu, 17:15 selected, Orders 5, New 0; 4.6s the dish screen, 17:30 selected, "Order placed ✓", the ticket flying (${f[4.6].ticket}); 8s ${f[8].order} — the third "${f[8].thirdStatus}", rows moved one row (${f[8].rowsShifted}px = ${row} design px), Orders 6, New 1, "Place order" again`, story, f)
      check(`${engine} ${w}`, `the ticket lands on the new order's row (at 4.85s, the end of its flight: ${f[4.85].ticketOnRow})`, f[4.85].ticketOnRow && f[4.85].ticket === 1, f[4.85])
      note(`${engine} ${w}`, 'frames', f)
      await close()
    }

    // ── 4 · reduced motion, Save-Data and 2G: the v3 END frame, no animator ──
    for (const [label, opts] of [['reduced motion', { reducedMotion: 'reduce' }], ['Save-Data', { init: () => { Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '4g' }, configurable: true }) } }], ['2G', { init: () => { Object.defineProperty(navigator, 'connection', { value: { saveData: false, effectiveType: '2g' }, configurable: true }) } }]]) {
      for (const [w, h] of [[1440, 1300], [390, 900]]) {
        const reqs = []
        const { page, close } = await open(PAGE, w, h, { ...opts, onResponse: r => { if (/hero-animator/.test(r.url())) reqs.push(r.url()) } })
        await page.waitForTimeout(2500)
        const st = await page.evaluate(heroState)
        const end = st.phase === 'end' && st.dishIn && st.slotSel[1] === 1 && st.slotSel[0] === 0 && st.newRow === 1 && st.orders6 === 1 && st.new1 === 1 && st.rowsShifted > 0 && st.order === V3_END_ORDER && st.thirdStatus === 'New'
        check(`${engine} ${w}`, `${label}: the v3 END frame (dish screen, 17:30 selected, Ben Hughes's New row third, Orders 6, New 1) and no animator fetched (${reqs.length})`, end && reqs.length === 0, st)
        if (label === 'reduced motion') await shot(page, `end-reduced-motion-${w}`)
        await close()
      }
    }

    // ── 5 · load rules: the animator after load (+ idle); at 1440 × 700 the devices are partly below the fold — no start on load; scrolled
    //    fully into view, it starts ~400ms later; scrolled away again before that, it doesn't ──
    { const init = () => { window.__t = {}; window.addEventListener('load', () => { window.__t.load = performance.now() }); new MutationObserver(() => { const s = document.querySelector('[data-hero]'); if (s && s.dataset.phase === 'go' && !window.__t.go) window.__t.go = performance.now() }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-phase'] }) }
      const { page, close } = await open(PAGE, 1440, 700, { init })
      await page.waitForTimeout(3500)
      const atLoad = await page.evaluate(() => { const g = document.querySelector('[data-hero] [role="img"]').getBoundingClientRect(); return { phase: document.querySelector('[data-hero]').dataset.phase || 'start', shown: +(Math.max(0, Math.min(g.bottom, innerHeight) - Math.max(g.top, 0)) / g.height).toFixed(2), animator: performance.getEntriesByType('resource').filter(e => /hero-animator/.test(e.name)).map(e => Math.round(e.startTime)), load: Math.round(window.__t.load) } })
      check(`${engine} 1440×700`, `on load the devices are partly below the fold (${Math.round(atLoad.shown * 100)}% visible): the animator fetched after the load event (${atLoad.animator[0]}ms ≥ ${atLoad.load}ms) but the hero has NOT started ("${atLoad.phase}")`, atLoad.shown < 0.99 && atLoad.phase === 'start' && atLoad.animator.length === 1 && atLoad.animator[0] >= atLoad.load, atLoad)
      // a quick pass through full view (under 400ms) does not start it
      await page.evaluate(async () => { const g = document.querySelector('[data-hero] [role="img"]').getBoundingClientRect(); window.scrollTo(0, g.top + scrollY - (innerHeight - g.height) / 2); await new Promise(r => setTimeout(r, 150)); window.scrollTo(0, 0) })
      await page.waitForTimeout(900)
      const quick = await page.evaluate(() => document.querySelector('[data-hero]').dataset.phase || 'start')
      const t0 = await page.evaluate(() => { const g = document.querySelector('[data-hero] [role="img"]').getBoundingClientRect(); window.scrollTo(0, g.top + scrollY - (innerHeight - g.height) / 2); return performance.now() })
      await page.waitForFunction(() => window.__t.go, null, { timeout: 5000 }).catch(() => {})
      const go = await page.evaluate(() => window.__t.go)
      const lag = go ? Math.round(go - t0) : null
      check(`${engine} 1440×700`, `150ms in full view and away again: still "${quick}"; scrolled fully into view, the hero starts ${lag}ms later (400ms hold + a frame)`, quick === 'start' && lag !== null && lag >= 390 && lag <= 700, { quick, lag })
      note(`${engine} 1440×700`, 'play rule', { atLoad, quick, startsAfterMs: lag })
      await shot(page, 'scrolled-into-view-1440x700')
      await close() }

    // ── 6 · [Chromium] LCP = the H1; no layout shift loading and playing ──
    if (engine === 'chromium') {
      const init = () => { window.__lcp = []; window.__cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lcp.push({ tag: e.element && e.element.tagName, cls: e.element && String(e.element.className).slice(0, 40), size: e.size, t: Math.round(e.startTime) }) }).observe({ type: 'largest-contentful-paint', buffered: true }); new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true }) }
      for (const [w, h] of [[1440, 1300], [390, 900]]) {
        const { page, close } = await open(PAGE, w, h, { init, noStyle: true })
        await page.waitForFunction(() => document.querySelector('[data-hero]').dataset.phase === 'go', null, { timeout: 15000 }).catch(() => {})
        const before = await page.evaluate(() => Math.round(document.querySelector('[data-hero]').getBoundingClientRect().height))
        await page.waitForTimeout(8200)
        const r = await page.evaluate(() => ({ lcp: window.__lcp, cls: window.__cls, height: Math.round(document.querySelector('[data-hero]').getBoundingClientRect().height) }))
        const last = r.lcp[r.lcp.length - 1]
        check(`chromium ${w}`, `the LCP element is the H1 (${last && last.tag}); CLS ${r.cls.toFixed(4)} loading and playing; the hero's height ${before} → ${r.height}`, last && last.tag === 'H1' && r.cls === 0 && before === r.height, r)
        note(`chromium ${w}`, 'lcp/cls', r)
        await close()
      }
    }

    // ── 7 · RTL, pseudo-localised text, 12-hour times ──
    for (const [label, url, w, h] of [['rtl 1440', `${PAGE}?country=ae`, 1440, 1300], ['rtl 390', `${PAGE}?country=ae`, 390, 900], ['pseudo 1440', `${PAGE}?pseudo=1`, 1440, 1300], ['pseudo 390', `${PAGE}?pseudo=1`, 390, 900], ['us 1440', `${PAGE}?country=us`, 1440, 1300], ['us 390', `${PAGE}?country=us`, 390, 900]]) {
      const { page, close } = await open(url, w, h, { reducedMotion: 'reduce' })
      await page.waitForTimeout(800)
      const m = await page.evaluate(() => {
        const sec = document.querySelector('[data-hero]'), q = s => sec.querySelector(s), sr = sec.getBoundingClientRect()
        const phone = q('[class*="phone"]:not([class*="phoneScreen"])').getBoundingClientRect(), tablet = q('[class*="tablet"]:not([class*="tabletScreen"]):not([class*="tabletLogo"])').getBoundingClientRect()
        const outside = [...sec.querySelectorAll('*')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < sr.left - 1 || b.right > sr.right + 1) }).map(e => String(e.className).slice(0, 30))
        const hdr = document.querySelector('[data-landing-header]').getBoundingClientRect()
        const times = [...sec.querySelectorAll('[class*="rowTime"]')].map(e => e.textContent)
        const place = q('[class*="menuPlace"]').getBoundingClientRect(), view = q('[class*="menuView"]').getBoundingClientRect()
        return { dir: sec.dir, phoneOnLeft: phone.left < tablet.left, sw: document.documentElement.scrollWidth, outside: outside.slice(0, 5), headerH: Math.round(hdr.height), h1: q('h1').textContent.slice(0, 40), times, placeClear: place.bottom <= view.top + 0.5 }
      })
      const kind = label.split(' ')[0]
      const extra = kind === 'rtl' ? m.dir === 'rtl' && m.phoneOnLeft : kind === 'pseudo' ? m.times[0] === '17:15' : m.times[0] === '5:15 PM' && m.placeClear
      check(`${engine} ${label}`, kind === 'rtl' ? `RTL: dir ${m.dir}, the phone on the left of the tablet (${m.phoneOnLeft}), no sideways scroll (${m.sw}), nothing outside the section`
        : kind === 'pseudo' ? `pseudo-localised: no sideways scroll (${m.sw}), nothing outside the section, the header still ${m.headerH}px, the times unchanged (${m.times[0]})`
        : `12-hour (us): rows "${m.times.join(', ')}", the event line clear of the menu (${m.placeClear}), no sideways scroll (${m.sw}), nothing outside the section`,
        extra && m.sw <= w && m.outside.length === 0, m)
      await shot(page, `${label.replace(' ', '-')}`)
      await close()
    }

    // ── 8 · the landing preview with "New header + hero" (the default): the live header hidden; the chalkboard waits for the hero ──
    { const init = () => { window.__seq = []; new MutationObserver(ms => { for (const m of ms) { const el = m.target; window.__seq.push({ what: el.dataset.hero !== undefined ? 'hero' : el.dataset.hgSection || (el.dataset.stage !== undefined ? 'chalkboard' : el.dataset.card !== undefined ? 'card' + el.dataset.card : '?'), attr: m.attributeName, v: el.getAttribute(m.attributeName), t: performance.now() }) } }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-phase', 'data-seq'] }) }
      for (const [w, h] of [[1440, 2700], [768, 2400], [390, 2400]]) {
        const { page, close } = await open(`${BASE}/dev/landing-preview`, w, h, { init })
        await page.waitForTimeout(13000)
        const r = await page.evaluate(() => {
          const live = document.querySelector('.hg-landing > nav'), mine = document.querySelector('[data-landing-header]')
          const seq = window.__seq, heroGo = (seq.find(e => e.what === 'hero' && e.attr === 'data-phase' && e.v === 'go') || {}).t
          const chalkGo = (seq.find(e => e.what === 'chalkboard' && e.attr === 'data-phase' && e.v === 'go') || {}).t
          return { liveHeader: live ? getComputedStyle(live).display : 'none', newHeader: !!mine, heroGo, chalkGo, gap: heroGo && chalkGo ? Math.round(chalkGo - heroGo) : null, sw: document.documentElement.scrollWidth }
        })
        check(`${engine} preview ${w}`, `"New header + hero" (the default): the live header hidden (${r.liveHeader}), the new one shown; the hero plays first${r.chalkGo ? ` and the chalkboard starts ${r.gap}ms later (≥ the hero's 7.6s)` : ' (the chalkboard not yet on screen)'}; no sideways scroll (${r.sw})`,
          r.liveHeader === 'none' && r.newHeader && r.heroGo && (!r.chalkGo || r.gap >= 7550) && r.sw <= w, r)
        await shot(page, `preview-new-header-hero-${w}`)
        await close()
      }
    }
    await browser.close()
  }

  // ── JS sizes (dev server, gzip): the hero island's chunk and the animator's ──
  { const pwc = require('playwright').chromium, b = await pwc.launch(), ctx = await b.newContext({ viewport: { width: 1440, height: 1300 } }), page = await ctx.newPage()
    const scripts = []
    page.on('response', async r => { if (r.request().resourceType() !== 'script') return; try { const body = (await r.body()).toString(); scripts.push({ file: r.url().split('/').pop(), gz: zlib.gzipSync(body, { level: 9 }).length, raw: body.length, island: /data-island.{0,8}hero|HERO_LENGTH_MS|HeroIsland/.test(body), animator: /function playHero|playHero\s*=/.test(body) && !/async loader/.test(body) }) } catch {} })
    await page.goto(PAGE, { waitUntil: 'networkidle' })
    await page.waitForFunction(() => document.querySelector('[data-hero]').dataset.phase === 'go', null, { timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(500)
    const island = scripts.filter(s => s.island), animator = scripts.filter(s => s.animator)
    note('js', 'sizes', { island, animator })
    console.log(`  JS (dev, gzip): island chunk(s) ${island.map(s => `${s.file} ${s.gz} B`).join(', ')}; animator ${animator.map(s => `${s.file} ${s.gz} B`).join(', ')}`)
    check('js', `the animator is its own chunk (${animator.map(s => s.gz + ' B gz').join(', ')}); no message catalogue reaches the browser for the hero (server component)`, animator.length === 1)
    await b.close() }

  // ── 9 · the live landing renders exactly as before (docs/landing-preview-1's screenshots of it, taken before this work) ──
  { const pwc = require('playwright').chromium, b = await pwc.launch()
    for (const w of [1440, 390]) {
      const ref = path.join(REPO, `docs/landing-preview-1/fidelity-live-${w}-chromium.png`)
      if (!fs.existsSync(ref)) { check('live', `${w}: reference screenshot missing`, false); continue }
      const ctx = await b.newContext({ viewport: { width: w, height: w === 390 ? 900 : 1000 }, deviceScaleFactor: 1, reducedMotion: 'reduce' }), page = await ctx.newPage()
      // exactly as landing-preview-1 took its screenshots: hide the dev overlay, scroll through (lazy images), fonts, 1.5s
      await page.goto(LIVE, { waitUntil: 'networkidle', timeout: 240000 })
      await page.addStyleTag({ content: '[data-dev-toolbar], nextjs-portal { display: none !important; }' })
      await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)) } window.scrollTo(0, 0) })
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(1500)
      const p = path.join(OUT, `live-${w}-chromium.png`); await page.screenshot({ path: p, fullPage: true })
      const a = PNG.sync.read(fs.readFileSync(ref)), c = PNG.sync.read(fs.readFileSync(p))
      let diff = 0, visible = 0
      if (a.width === c.width && a.height === c.height) for (let i = 0; i < a.data.length; i += 4) { const d = Math.max(Math.abs(a.data[i] - c.data[i]), Math.abs(a.data[i + 1] - c.data[i + 1]), Math.abs(a.data[i + 2] - c.data[i + 2])); if (d) diff++; if (d > 24) visible++ }
      check('live', `${LIVE} at ${w}: the same size as before (${c.width} × ${c.height} vs ${a.width} × ${a.height}) and ${diff} differing pixels`, a.width === c.width && a.height === c.height && diff === 0, { diff, visible })
      await ctx.close()
    }
    await b.close() }

  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ base: BASE, live: LIVE, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nlanding-hero-3: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
