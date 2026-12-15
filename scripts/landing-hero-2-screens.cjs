#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-hero-2-screens.cjs — landing-hero-2 (8 December 2026, docs/landing-hero-2-report.md)
// The hero updated to the v2 mockup (hero-mockup-v2-desktop / -mobile.html): the tablet's summary boxes, "Taking orders", order totals in
// five even columns, 40px rows, the list clear of the phone; and the new play rule — the whole device group fully in view (≥ 99%) for
// 400ms (or, taller than the viewport, filling ≥ 85% of it), after the window's load and an idle moment. On the running dev server's
// /dev/hero-section (and /dev/landing-preview). Run by hand: node scripts/landing-hero-2-screens.cjs  (BASE, default
// http://localhost:3000; the live landing on LIVE, default http://hatchgrab.localhost:3000/uk; it never starts a server).
// Writes docs/landing-hero-2/ (screenshots + checks.json; a re-run overwrites). FAILS (exit 1) when:
//   1 · a page does not answer 200, or the server HTML is not the START frame (no data-phase; the boxes, totals and badge real markup);
//   2 · at 1440 / 768 / 390 something scrolls sideways, the drawing is not 952 × 480 scaled uniformly, the header is wrong for the width,
//       or a status pill is covered by the phone or cut by the card;
//   3 · the frames at 0 / 4.6 / 8s (the hero's own animations seeked there) don't show the story (the menu → 12:30 selected, "Added ✓",
//       the ticket flying → the new row, Upcoming 6, Orders today 15, "Add to basket" again);
//   4 · reduced motion or Save-Data does not show the END frame; the animator is fetched for them;
//   5 · the animator is fetched before the window's load event; at 1440 × 700, with the devices partly below the fold, the hero starts on
//       load; or, scrolled fully into view, it does not start ~400ms later; scrolled away it starts;
//   6 · [Chromium] the LCP element is not the H1, or any layout shift happens loading and playing the hero;
//   7 · RTL (?country=ae) is not mirrored, or ?pseudo=1 overflows the section;
//   8 · [/dev/landing-preview?s=hero:new] the live header shows, or the chalkboard starts while the hero has not played and is on screen;
//   9 · the live landing (LIVE) differs from docs/landing-preview-1's screenshots of it (taken before this work), pixel for pixel.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http'); const zlib = require('zlib')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/landing-hero-2')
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
  return {
    phase: sec.dataset.phase || 'start',
    menuY: +tx(q('[class*="menuList"]'))[5].toFixed(1),
    dishIn: Math.abs(dishBox.left - screenBox.left) < 2,
    dishSliding: Math.abs(dishBox.left - screenBox.left) > 2 && Math.abs(dishBox.left - screenBox.left) < dishBox.width * 0.4,
    slotSel: [sel(1), sel(2)],
    added: op(q('[class*="addedLabel"]')),
    ticket: op(q('[class*="ticket"]')),
    newRow: op(q('[class*="newRow"]')),
    count6: op(q('[class*="tabs"] [class*="countTo"]')),
    orders15: op(q('[class*="summary"] [class*="countTo"]')),
    rowsShifted: +tx(q('[class*="shift"]'))[5].toFixed(1),
  }
}

;(async () => {
  // ── 1 · statuses and the server HTML ──
  for (const u of [PAGE, `${PAGE}?country=ae`, `${PAGE}?pseudo=1`, `${BASE}/dev/landing-preview?s=hero:new`, `${BASE}/dev/landing-preview`]) {
    let r; try { r = await get(u) } catch (e) { r = { status: String(e.message) } }
    check('server', `${u.replace(BASE, '')} → ${r.status}`, r.status === 200)
    if (u === PAGE && r.status === 200) {
      const html = r.body
      const ok = /data-hero=""/.test(html) && !/data-hero=""[^>]*data-phase/.test(html) && html.includes('Today’s menu') && html.includes('Sarah Mullins') && html.includes('Add to basket')
        && html.includes('Orders today') && html.includes('Next collection') && html.includes('4 pizzas / 10 min') && html.includes('Taking orders') && html.includes('£17.00') && html.includes('£10.50')
        && /role="img" aria-label="A customer orders a Margherita/.test(html) && /<h1[^>]*>The ordering system built for <span/.test(html)
      check('server', 'the server HTML is the START frame: no data-phase; the menu, the orders (with totals), the summary boxes, "Taking orders", the dish screen and the H1 are real markup; the drawing is one role="img"', ok)
      check('server', 'thumbnails load eagerly; the hidden dish photo eagerly at low priority', (html.match(/thumb-[a-z-]+\.jpg[^>]*loading="eager"|loading="eager"[^>]*thumb-/g) || []).length >= 6 && /fetchPriority="low"[^>]*detail-margherita|detail-margherita[^>]*fetchPriority="low"|fetchpriority="low"[^>]*detail-margherita|detail-margherita[^>]*fetchpriority="low"/i.test(html))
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

    // ── 2 · widths: the start frame (the animator kept out), sideways scroll, the drawing's scale, the header ──
    for (const [w, h] of [[1440, 1300], [768, 1100], [390, 900]]) {
      const { page, close } = await open(PAGE, w, h, { blockAnimator: true })
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300)
      const m = await page.evaluate(() => {
        const g = document.querySelector('[data-hero] [role="img"]').getBoundingClientRect(), hd = document.querySelector('[data-landing-header]')
        const vis = sel => { const el = hd.querySelector(sel); return el ? getComputedStyle(el).display !== 'none' : null }
        const inner = document.querySelector('[data-hero] [aria-hidden="true"]'), focusable = inner.querySelectorAll('a, button, input, [tabindex]').length
        const phone = document.querySelector('[data-hero] [class*="phone"]:not([class*="phoneScreen"])').getBoundingClientRect(), card = document.querySelector('[data-hero] [class*="card"]:not([class*="cardFoot"])').getBoundingClientRect()
        // every status pill — the five rows' and the arriving order's — inside the card and clear of the phone
        const pills = [...document.querySelectorAll('[data-hero] [class*="rowStatus"] > [class*="status"]')].map(p => p.getBoundingClientRect())
        const pillsClear = pills.length === 6 && pills.every(p => p.right <= phone.left + 0.5 && p.right <= card.right + 0.5 && p.left >= card.left)
        const boxes = document.querySelectorAll('[data-hero] [class*="summary"] [class*="box"]:not([class*="boxLabel"]):not([class*="boxValue"])').length
        return { sw: document.documentElement.scrollWidth, group: [Math.round(g.width), Math.round(g.height)], ratio: +(g.width / g.height).toFixed(3),
          nav: vis('nav'), login: vis('a[href="/login"]'), menu: vis('details'), focusable, pillsClear, boxes, cardRight: Math.round(card.right), phoneLeft: Math.round(phone.left), links: [...hd.querySelectorAll('nav a')].map(a => `${a.textContent}→${a.getAttribute('href')}`) }
      })
      const desktop = w >= 760
      check(`${engine} ${w}`, `no sideways scroll (${m.sw}); the drawing ${m.group.join(' × ')} (ratio ${m.ratio}); header ${desktop ? 'nav + Log in' : 'menu button'}; three summary boxes (${m.boxes}); every status pill fully visible, clear of the phone (card ends ${m.cardRight}, phone starts ${m.phoneLeft}): ${m.pillsClear}`,
        m.sw <= w && Math.abs(m.ratio - 1.983) < 0.01 && (w >= 1000 ? m.group[0] === 952 : m.group[0] < 952) && (desktop ? m.nav && m.login && !m.menu : !m.nav && !m.login && m.menu) && m.focusable === 0 && m.pillsClear && m.boxes === 3, m)
      note(`${engine} ${w}`, 'layout', m)
      await shot(page, `start-${w}`)
      if (w === 390) {
        await page.click('[data-landing-header] summary')
        const open = await page.evaluate(() => [...document.querySelectorAll('[data-landing-header] details a')].filter(a => a.getBoundingClientRect().height > 0).map(a => a.textContent))
        check(`${engine} ${w}`, `the phone menu opens with the header's links (${open.join(', ')})`, open.length === 4, open)
        await shot(page, 'menu-open-390')
      }
      await close()
    }

    // ── 3 · the frames at 0 / 4.6 / 8s — the hero's own animations seeked there ──
    for (const [w, h] of [[1440, 1300], [390, 900]]) {
      const { page, close } = await open(PAGE, w, h)
      const went = await page.waitForFunction(() => document.querySelector('[data-hero]').dataset.phase === 'go', null, { timeout: 15000 }).then(() => true, () => false)
      check(`${engine} ${w}`, 'the hero plays by itself after load (data-phase "go")', went)
      const frames = {}
      for (const t of [0, 4.6, 8]) {
        await page.evaluate(ms => { for (const a of document.querySelector('[data-hero]').getAnimations({ subtree: true })) { a.pause(); a.currentTime = ms } }, t * 1000)
        frames[t] = await page.evaluate(heroState)
        await shot(page, `frame-${String(t).replace('.', '_')}s-${w}`)
      }
      const f = frames
      const story = f[0].menuY === 0 && !f[0].dishIn && f[0].slotSel[0] === 1 && f[0].newRow === 0 && f[0].orders15 === 0
        && f[4.6].dishIn && f[4.6].slotSel[1] === 1 && f[4.6].added === 1 && f[4.6].ticket > 0.5 && f[4.6].newRow === 0 && f[4.6].rowsShifted === 0
        && f[8].slotSel[1] === 1 && f[8].added === 0 && f[8].newRow === 1 && f[8].count6 === 1 && f[8].orders15 === 1 && f[8].rowsShifted > 0 && f[8].ticket === 0
      check(`${engine} ${w}`, `frames: 0s the menu; 4.6s the dish screen, 12:30 selected, "Added ✓", the ticket flying (${f[4.6].ticket}), rows not yet moved; 8s the new row, rows moved one row (${f[8].rowsShifted}px), Upcoming 6, Orders today 15, "Add to basket" again`, story, f)
      note(`${engine} ${w}`, 'frames', f)
      await close()
    }

    // ── 4 · reduced motion and Save-Data: the END frame, no animator ──
    for (const [label, opts] of [['reduced motion', { reducedMotion: 'reduce' }], ['Save-Data', { init: () => { Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '4g' }, configurable: true }) } }]]) {
      const reqs = []
      const { page, close } = await open(PAGE, 1440, 1300, { ...opts, onResponse: r => { if (/hero-animator/.test(r.url())) reqs.push(r.url()) } })
      await page.waitForTimeout(2500)
      const st = await page.evaluate(heroState)
      const end = st.phase === 'end' && st.dishIn && st.slotSel[1] === 1 && st.newRow === 1 && st.count6 === 1 && st.orders15 === 1 && st.rowsShifted > 0
      check(`${engine} 1440`, `${label}: the END frame (dish screen, 12:30 selected, the new row, Upcoming 6, Orders today 15) and no animator fetched (${reqs.length})`, end && reqs.length === 0, st)
      if (label === 'reduced motion') { await shot(page, 'end-reduced-motion-1440'); for (const w of [390]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(300); await shot(page, `end-reduced-motion-${w}`) } }
      await close()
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

    // ── 7 · RTL and pseudo-localised text ──
    for (const [label, url, w, h] of [['rtl 1440', `${PAGE}?country=ae`, 1440, 1300], ['rtl 390', `${PAGE}?country=ae`, 390, 900], ['pseudo 1440', `${PAGE}?pseudo=1`, 1440, 1300], ['pseudo 390', `${PAGE}?pseudo=1`, 390, 900]]) {
      const { page, close } = await open(url, w, h, { reducedMotion: 'reduce' })
      await page.waitForTimeout(800)
      const m = await page.evaluate(() => {
        const sec = document.querySelector('[data-hero]'), q = s => sec.querySelector(s), sr = sec.getBoundingClientRect()
        const phone = q('[class*="phone"]:not([class*="phoneScreen"])').getBoundingClientRect(), tablet = q('[class*="tablet"]:not([class*="tabletScreen"]):not([class*="tabletLogo"])').getBoundingClientRect()
        const outside = [...sec.querySelectorAll('*')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < sr.left - 1 || b.right > sr.right + 1) }).map(e => String(e.className).slice(0, 30))
        const hdr = document.querySelector('[data-landing-header]').getBoundingClientRect()
        return { dir: sec.dir, phoneOnLeft: phone.left < tablet.left, sw: document.documentElement.scrollWidth, outside: outside.slice(0, 5), headerH: Math.round(hdr.height), h1: q('h1').textContent.slice(0, 40) }
      })
      const rtl = label.startsWith('rtl')
      check(`${engine} ${label}`, rtl ? `RTL: dir ${m.dir}, the phone on the left of the tablet (${m.phoneOnLeft}), no sideways scroll (${m.sw}), nothing outside the section` : `pseudo-localised: no sideways scroll (${m.sw}), nothing outside the section, the header still ${m.headerH}px`,
        (rtl ? m.dir === 'rtl' && m.phoneOnLeft : true) && m.sw <= w && m.outside.length === 0, m)
      await shot(page, `${label.replace(' ', '-')}`)
      await close()
    }

    // ── 8 · the landing preview with "New header + hero": the live header hidden; the chalkboard waits for the hero ──
    { const init = () => { window.__seq = []; new MutationObserver(ms => { for (const m of ms) { const el = m.target; window.__seq.push({ what: el.dataset.hero !== undefined ? 'hero' : el.dataset.hgSection || (el.dataset.stage !== undefined ? 'chalkboard' : el.dataset.card !== undefined ? 'card' + el.dataset.card : '?'), attr: m.attributeName, v: el.getAttribute(m.attributeName), t: performance.now() }) } }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-phase', 'data-seq'] }) }
      const { page, close } = await open(`${BASE}/dev/landing-preview`, 1440, 2700, { init })
      await page.waitForTimeout(13000)
      const r = await page.evaluate(() => {
        const live = document.querySelector('.hg-landing > nav'), mine = document.querySelector('[data-landing-header]')
        const seq = window.__seq, heroGo = (seq.find(e => e.what === 'hero' && e.attr === 'data-phase' && e.v === 'go') || {}).t
        const chalkGo = (seq.find(e => e.what === 'chalkboard' && e.attr === 'data-phase' && e.v === 'go') || {}).t
        return { liveHeader: live ? getComputedStyle(live).display : 'none', newHeader: !!mine, heroGo, chalkGo, gap: heroGo && chalkGo ? Math.round(chalkGo - heroGo) : null }
      })
      check(`${engine} preview`, `"New header + hero" (the default): the live header hidden (${r.liveHeader}), the new one shown; the hero plays first and the chalkboard (on screen too) starts ${r.gap}ms later (≥ the hero's 7.6s)`, r.liveHeader === 'none' && r.newHeader && r.heroGo && r.chalkGo && r.gap >= 7550, r)
      await shot(page, 'preview-new-header-hero')
      await close() }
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
    check('js', `the animator is its own chunk (${animator.map(s => s.gz + ' B gz').join(', ')})`, animator.length === 1)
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
      check('live', `${LIVE} at ${w}: the same size as before (${c.width} × ${c.height} vs ${a.width} × ${a.height}) and ${visible} visibly different pixels (${diff} differing at all)`, a.width === c.width && a.height === c.height && visible === 0, { diff, visible })
      await ctx.close()
    }
    await b.close() }

  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ base: BASE, live: LIVE, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nlanding-hero-2: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
