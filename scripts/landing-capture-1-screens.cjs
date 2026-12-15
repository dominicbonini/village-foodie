#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-capture-1-screens.cjs — landing-capture-1 (9 December 2026, docs/landing-capture-1-report.md)
// (A) The "See your menu live" section's PHONE-CAMERA version (phone-capture-mockup-desktop / -mobile.html): the real chalkboard (eight
// dishes) with a tilted phone just over its end-side frame; the phone photographs it (camera view, focus, shutter, flash on the phone AND
// the board, "Reading your menu…" and a scan line) and shows the "Your menu" page; the one-line drop zone. (B) The hero's 17:45 slot
// shown full (the v5 mockups). On the running dev server. Run by hand: node scripts/landing-capture-1-screens.cjs  (BASE, default
// http://localhost:3000; the live landing on LIVE, default http://hatchgrab.localhost:3000/uk; it never starts a server).
// Writes docs/landing-capture-1/ (screenshots + checks.json; a re-run overwrites). FAILS (exit 1) when:
//   1 · a page does not answer 200; the server HTML is not the END state (data-phase="final"; the eight dishes on the board with £12 …,
//       the phone's "Your menu" with £12.00 … and "Add", "Place order", "PHOTO", "Reading your menu…", the drop line); any of the old
//       parts remain (the camera drawing, the arrow, the menu card, the flip); the stylesheet has a 3D transform;
//   2 · at 1440 / 768 / 390: something scrolls sideways; the layout is wrong (desktop: the text column at the start, the visual at the
//       end — since Dominic's 9 Dec change, the visual at the start and the text at the end; phones: stacked, the Choose Photo button, no drop zone); the visual is not 600 × 560 / 350 × 365 scaled uniformly; a price on
//       the real board is covered by the phone; the phone is not tilted −3°; the drop zone is not one line, 76px (landing-page-5's bar; landing-page-6 updated this script's drop-zone
//       expectations: 60 → 76px, 14 → 16px radius, its text "Drag your menu photo here" without "or click to browse"), a solid 1.5px #F2C4A5
//       border, 14px radius, white;
//   3 · the frames at 0.5 / 2.35 / 3.2 / 6s (the section's own animations seeked there) don't show the story (the phone rising → the
//       flash on the phone and the board → "Reading your menu…", the scan line, the viewfinder dimmed → the menu page, every row and
//       Place order);
//   4 · reduced motion does not show the END state (the menu on the phone), or the animator is fetched;
//   5 · at 1440 × 700 the visual plays while only partly in view, on a quick pass (< 400ms in full view), or not ~400ms after it is
//       fully in view;
//   6 · [Chromium] any layout shift loading, scrolling to and playing the section (Caveat's arrival included);
//   7 · a Caveat file or the animator is requested before the section comes within 800px;
//   8 · RTL is not mirrored (the phone on the board's left, the text at the start) or ?pseudo=1 overflows the section;
//   9 · [/dev/landing-preview] the new section is missing, scrolls sideways, or does not play when scrolled fully into view;
//  10 · the hero's 17:45 slot is not full (#F9FAFB, #9CA3AF text, #F3F4F6 border, struck through) in both drawings;
//  11 · the live landing (LIVE) differs from docs/landing-preview-1's screenshots of it (taken before this work), pixel for pixel.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/landing-capture-1')
const BASE = process.env.BASE || 'http://localhost:3000'
const LIVE = process.env.LIVE || 'http://hatchgrab.localhost:3000/uk'
const PAGE = `${BASE}/dev/chalkboard-section`
const PREVIEW = `${BASE}/dev/landing-preview`
const SEL = '[data-hg-section="chalkboard"]'
fs.mkdirSync(OUT, { recursive: true })

const DISHES = [['Classic Burger', 12], ['Loaded Fries', 8], ['Taco Trio', 10], ['Corn Dog', 6], ['Halloumi Wrap', 9], ['Onion Rings', 5], ['Churro Bites', 6], ['Milkshake', 5]]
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
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol
// the drop zone's border as written (a browser at device-pixel ratio 1 snaps 1.5px down to 1px in getComputedStyle — Chromium does)
const DROP_BORDER_AUTHORED = /\.root \.drop \{[^}]*border: 1\.5px solid #F2C4A5/.test(fs.readFileSync(path.join(REPO, 'components/public/landing/chalkboard-to-menu.module.css'), 'utf8'))

// the section's state, read in the page
function capState(sel) {
  const sec = document.querySelector(sel), cs = el => getComputedStyle(el)
  // exact module classes: every class here contains "chalkboard-to-menu", so [class*=…] would match everything
  const P = [...sec.classList].find(c => c.endsWith('__root')).slice(0, -4), q = n => sec.querySelector('.' + P + n)
  const op = el => +(+cs(el).opacity).toFixed(2)
  const ty = el => { const m = /matrix\(([^)]+)\)/.exec(cs(el).transform); return m ? +m[1].split(',').map(Number)[5].toFixed(1) : 0 }
  const rows = [...sec.querySelectorAll(`.${P}menuRows > .${P}row`)]
  const menu = q('menu')
  return {
    phase: sec.dataset.phase,
    phone: op(q('phone')), phoneY: ty(q('phone')),
    screenFlash: op(q('screenFlash')), boardFlash: op(q('boardFlash')),
    focus: op(q('focus')), thumb: op(q('thumb')),
    reading: op(q('reading')), scan: op(q('scan')), scanY: ty(q('scan')),
    dim: cs(q('viewfinder')).filter,
    menuY: ty(menu), menuH: menu.offsetHeight,
    rows: rows.map(op), order: op(q('order')),
  }
}

;(async () => {
  // ── 1 · statuses, the server HTML, the stylesheet ──
  for (const u of [PAGE, `${PAGE}?dir=rtl`, `${PAGE}?pseudo=1`, `${PAGE}?below=1`, PREVIEW, `${BASE}/dev/hero-section`]) {
    let r; try { r = await get(u) } catch (e) { r = { status: String(e.message) } }
    check('server', `${u.replace(BASE, '')} → ${r.status}`, r.status === 200)
    if (u === PAGE && r.status === 200) {
      const html = r.body.replace(/<!-- -->/g, '')
      const has = ['data-phase="final"', 'Your menu', 'Reading your menu…', '>PHOTO<', '>Add<', 'Place order', 'Drag your menu photo here', 'Choose Photo',   // landing-page-6: "click to browse" was removed by landing-page-5 (the bar's Choose Photo pill)
        ...DISHES.map(([n]) => n), ...DISHES.map(([, p]) => `£${p}<`), ...DISHES.map(([, p]) => `£${p}.00<`)]
      const gone = ['cameraSvg', 'Camera flashing', 'arrow', 'flipper', 'cardFace', 'boardFace', 'YOUR MENU', 'chalkboard photo']
      const missing = has.filter(x => !html.includes(x)), stale = gone.filter(x => html.includes(x))
      check('server', 'the server HTML is the END state with the new parts (eight dishes £12 … on the board, £12.00 … on the phone, Add, Place order, PHOTO, Reading your menu…, the drop line, Choose Photo); none of the old ones', !missing.length && !stale.length, { missing, stale })
    }
  }
  const css = fs.readFileSync(path.join(REPO, 'components/public/landing/chalkboard-to-menu.module.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const threeD = (css.match(/rotate[XYZ3]|perspective|preserve-3d|translate3d|translateZ|backface-visibility|matrix3d/g) || [])
  check('server', `the stylesheet has no 3D transform (${threeD.length ? threeD.join(', ') : 'none'})`, threeD.length === 0, threeD)

  const pw = require('playwright')
  const { PNG } = require('pngjs')
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    const open = async (url, w, h, opts = {}) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: opts.reducedMotion || 'no-preference' })
      const page = await ctx.newPage()
      if (opts.init) await page.addInitScript(opts.init)
      if (opts.blockAnimator) await page.route('**/*chalkboard-animator*', r => r.abort())
      if (opts.onResponse) page.on('response', opts.onResponse)
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      if (!opts.noStyle) await page.addStyleTag({ content: 'nextjs-portal{display:none!important} div:has(> [data-dev-replay]){display:none!important} [data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}' })
      return { page, close: () => ctx.close() }
    }
    const shot = async (page, name, sel = SEL) => { const p = path.join(OUT, `${name}-${engine}.png`); await (await page.$(sel)).screenshot({ path: p }); console.log('    ' + path.relative(REPO, p)) }
    const centre = page => page.evaluate(s => { const v = document.querySelector(s).querySelector('[data-stage]').getBoundingClientRect(); window.scrollTo(0, v.top + scrollY - (innerHeight - v.height) / 2) }, SEL)

    // ── 2 · layout at 1440 / 768 / 390 (the END state, the animator kept out) ──
    for (const [w, h] of [[1440, 1000], [768, 1100], [390, 900]]) {
      const { page, close } = await open(PAGE, w, h, { blockAnimator: true })
      await centre(page); await page.waitForTimeout(1200); await page.evaluate(() => document.fonts.ready)
      const m = await page.evaluate(s => {
        const sec = document.querySelector(s), P = [...sec.classList].find(c => c.endsWith('__root')).slice(0, -4), q = n => sec.querySelector('.' + P + n)
        const r = el => el.getBoundingClientRect(), shown = el => !!el && getComputedStyle(el).display !== 'none'
        const text = r(q('text')), visual = r(sec.querySelector('[data-stage]')), phoneAt = q('phoneAt'), phone = r(phoneAt)
        const board = q('boardAt'), prices = [...board.querySelectorAll('li b')].map(b => r(b))
        const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(phoneAt).transform), a = m ? m[1].split(',').map(Number) : [1, 0]
        const drop = q('drop'), dcs = getComputedStyle(drop)
        return { sw: document.documentElement.scrollWidth, visualLeftOfText: visual.right <= text.left + 1, stacked: text.bottom <= visual.top + 1,
          visual: [Math.round(visual.width), Math.round(visual.height)], ratio: +(visual.width / visual.height).toFixed(3),
          dishes: board.querySelectorAll('li').length, pricesClear: prices.every(p => p.right <= phone.left + 0.5), tilt: +(Math.atan2(a[1], a[0]) * 180 / Math.PI).toFixed(2),
          drop: shown(drop) ? { h: Math.round(r(drop).height), border: `${dcs.borderTopWidth} ${dcs.borderTopStyle} ${dcs.borderTopColor}`, radius: dcs.borderTopLeftRadius, bg: dcs.backgroundColor, lines: Math.round(r(q('dropLead')).height / parseFloat(getComputedStyle(q('dropLead')).lineHeight)) } : null,
          phoneBtn: shown(q('phoneBtnSlot')) ? q('phoneBtnSlot').textContent : null }
      }, SEL)
      const desktop = w >= 940
      const ok = m.sw <= w && m.dishes === 8 && m.pricesClear && near(m.tilt, -3, 0.05) && (desktop
        ? m.visualLeftOfText && near(m.ratio, 600 / 560, 0.01) && m.drop && m.drop.h === 76 && /^(1|1\.5)px solid rgb\(242, 196, 165\)$/.test(m.drop.border) && DROP_BORDER_AUTHORED && m.drop.radius === '38px'   /* landing-page-8: a pill, radius = half the 76px height */ && m.drop.bg === 'rgb(255, 255, 255)' && m.drop.lines === 1 && !m.phoneBtn
        : m.stacked && near(m.ratio, 350 / 365, 0.01) && !m.drop && /Choose Photo/.test(m.phoneBtn || ''))
      check(`${engine} ${w}`, `${desktop ? 'desktop: the visual at the start (left), the text at the end (Dominic, 9 Dec); the drop bar one line, 76px, 1.5px solid #F2C4A5, a 38px pill (landing-page-8), white (landing-page-5)' : 'phones: stacked, Choose Photo, no drop zone'}; the visual ${m.visual.join(' × ')} (ratio ${m.ratio}); 8 dishes, every price clear of the phone (${m.pricesClear}); the phone tilted ${m.tilt}°; no sideways scroll (${m.sw})`, ok, m)
      note(`${engine} ${w}`, 'layout', m)
      await shot(page, `end-${w}`)
      await close()
    }

    // ── 3 · frames at 0.5 / 2.35 / 3.2 / 6s ──
    for (const [w, h] of [[1440, 1000], [390, 900]]) {
      const { page, close } = await open(PAGE, w, h)
      await centre(page)
      const went = await page.waitForFunction(s => document.querySelector(s).dataset.phase === 'go', SEL, { timeout: 15000 }).then(() => true, () => false)
      check(`${engine} ${w}`, 'the section plays once the visual is fully in view (data-phase "go")', went)
      const f = {}
      for (const t of [0.5, 2.35, 3.2, 6]) {
        await page.evaluate(([s, ms]) => { for (const a of document.querySelector(s).getAnimations({ subtree: true })) { a.pause(); a.currentTime = ms } }, [SEL, t * 1000])
        f[t] = await page.evaluate(capState, SEL)
        await shot(page, `frame-${String(t).replace('.', '_')}s-${w}`, `${SEL} [data-stage]`)
      }
      const story = f[0.5].phone > 0.05 && f[0.5].phone < 1 && f[0.5].phoneY > 0 && f[0.5].menuY >= f[0.5].menuH - 1 && f[0.5].rows.every(o => o === 0)
        && f[2.35].screenFlash > 0.5 && f[2.35].boardFlash > 0.5 && f[2.35].focus === 1 && f[2.35].thumb === 0
        && f[3.2].reading === 1 && f[3.2].scan === 1 && f[3.2].scanY > 0 && /brightness\(0\.6\)/.test(f[3.2].dim) && f[3.2].thumb === 1 && f[3.2].screenFlash === 0 && f[3.2].menuY >= f[3.2].menuH - 1
        && f[6].menuY === 0 && f[6].rows.length === 8 && f[6].rows.every(o => o === 1) && f[6].order === 1 && f[6].phone === 1 && f[6].phoneY === 0 && f[6].scan === 0
      check(`${engine} ${w}`, `frames: 0.5s the phone rising (opacity ${f[0.5].phone}, ${f[0.5].phoneY}px low); 2.35s the flash on the phone (${f[2.35].screenFlash}) and the board (${f[2.35].boardFlash}), focus locked; 3.2s "Reading your menu…", the scan line (${f[3.2].scanY}px down), the viewfinder dimmed (${f[3.2].dim}), the photo in the gallery; 6s the menu page up, ${f[6].rows.length} rows and Place order shown`, story, f)
      note(`${engine} ${w}`, 'frames', f)
      await close()
    }

    // ── 4 · reduced motion: the END state, no animator ──
    for (const [w, h] of [[1440, 1000], [390, 900]]) {
      const reqs = []
      const { page, close } = await open(PAGE, w, h, { reducedMotion: 'reduce', onResponse: r => { if (/chalkboard-animator/.test(r.url())) reqs.push(r.url()) } })
      await centre(page); await page.waitForTimeout(2000)
      const st = await page.evaluate(capState, SEL)
      check(`${engine} ${w}`, `reduced motion: the END state (phase "${st.phase}", the menu page up, every row and Place order shown, the phone at rest) and no animator fetched (${reqs.length})`,
        st.phase === 'final' && st.menuY === 0 && st.rows.every(o => o === 1) && st.order === 1 && st.phone === 1 && reqs.length === 0, st)
      await shot(page, `reduced-motion-${w}`)
      await close()
    }

    // ── 5 · 1440 × 700: it waits until the whole visual is in view ──
    { const init = () => { window.__t = {}; new MutationObserver(() => { const s = document.querySelector('[data-hg-section="chalkboard"]'); if (s && s.dataset.phase === 'go' && !window.__t.go) window.__t.go = performance.now() }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-phase'] }) }
      const { page, close } = await open(`${PAGE}?below=1`, 1440, 700, { init })
      // half the visual in view, held 1.5s
      await page.evaluate(s => { const v = document.querySelector(s).querySelector('[data-stage]').getBoundingClientRect(); window.scrollTo(0, v.top + scrollY - innerHeight + v.height / 2) }, SEL)
      await page.waitForTimeout(1500)
      const part = await page.evaluate(s => { const sec = document.querySelector(s), v = sec.querySelector('[data-stage]').getBoundingClientRect(); return { phase: sec.dataset.phase, shown: +((Math.min(v.bottom, innerHeight) - Math.max(v.top, 0)) / v.height).toFixed(2) } }, SEL)
      // a quick pass through full view
      await page.evaluate(async s => { const v = document.querySelector(s).querySelector('[data-stage]').getBoundingClientRect(); const y0 = scrollY; window.scrollTo(0, v.top + scrollY - (innerHeight - v.height) / 2); await new Promise(r => setTimeout(r, 150)); window.scrollTo(0, y0) }, SEL)
      await page.waitForTimeout(900)
      const quick = await page.evaluate(s => document.querySelector(s).dataset.phase, SEL)
      const t0 = await page.evaluate(s => { const v = document.querySelector(s).querySelector('[data-stage]').getBoundingClientRect(); window.scrollTo(0, v.top + scrollY - (innerHeight - v.height) / 2); return performance.now() }, SEL)
      await page.waitForFunction(() => window.__t.go, null, { timeout: 5000 }).catch(() => {})
      const go = await page.evaluate(() => window.__t.go), lag = go ? Math.round(go - t0) : null
      check(`${engine} 1440×700`, `${Math.round(part.shown * 100)}% of the visual in view for 1.5s: "${part.phase}"; a 150ms pass through full view: "${quick}"; fully in view: plays ${lag}ms later (the 400ms hold)`, part.phase === 'armed' && part.shown < 0.99 && quick === 'armed' && lag !== null && lag >= 390 && lag <= 700, { part, quick, lag })
      await close() }

    // ── 7 · Caveat and the animator only on approach ──
    { let phase = 'load'; const got = []
      const { page, close } = await open(`${PAGE}?below=1`, 1440, 900, { onResponse: r => { const t = r.request().resourceType(); got.push({ phase, type: t, url: r.url() }) } })
      await page.waitForTimeout(2500)
      const faces = await page.evaluate(() => { const out = []; for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules } catch { continue } for (const r of rules) if (r instanceof CSSFontFaceRule && /caveat/i.test(r.style.getPropertyValue('font-family'))) { const src = (/url\(["']?([^"')]+)/.exec(r.style.getPropertyValue('src')) || [])[1]; if (src) out.push(new URL(src, sh.href || location.href).href) } } return out })
      const isCaveat = u => faces.includes(u), isAnimator = u => /chalkboard-animator/.test(u)
      const atLoad = { caveat: got.filter(g => g.phase === 'load' && g.type === 'font' && isCaveat(g.url)).length, animator: got.filter(g => g.phase === 'load' && isAnimator(g.url)).length }
      phase = 'approach'
      await page.evaluate(s => { const el = document.querySelector(s); window.scrollTo(0, el.getBoundingClientRect().top + scrollY - innerHeight - 600) }, SEL)
      await page.waitForTimeout(3000)
      const near800 = { caveat: got.filter(g => g.phase === 'approach' && g.type === 'font' && isCaveat(g.url)).length, animator: got.filter(g => g.phase === 'approach' && isAnimator(g.url)).length }
      check(`${engine} network`, `?below=1: at load no Caveat file (${atLoad.caveat}) and no animator (${atLoad.animator}); within 800px both arrive (Caveat ${near800.caveat}, animator ${near800.animator})`, atLoad.caveat === 0 && atLoad.animator === 0 && near800.caveat >= 1 && near800.animator >= 1, { atLoad, near800, faces: faces.length })
      await close() }

    // ── 6 · [Chromium] CLS 0 ──
    if (engine === 'chromium') {
      const init = () => { window.__cls = 0; window.__shifts = []; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__cls += e.value; window.__shifts.push(+e.value.toFixed(4)) } }).observe({ type: 'layout-shift', buffered: true }) }
      for (const [w, h] of [[1440, 1000], [390, 900]]) {
        const { page, close } = await open(`${PAGE}?below=1`, w, h, { init, noStyle: true })
        await page.evaluate(async s => { const v = document.querySelector(s).querySelector('[data-stage]').getBoundingClientRect(), target = v.top + scrollY - (innerHeight - v.height) / 2; for (let y = 0; y < target; y += 300) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)) } window.scrollTo(0, target) }, SEL)
        await page.waitForTimeout(7500)
        const r = await page.evaluate(s => ({ cls: window.__cls, shifts: window.__shifts, phase: document.querySelector(s).dataset.phase, chalk: document.querySelector(s).dataset.chalk }), SEL)
        check(`chromium ${w}`, `CLS ${r.cls.toFixed(4)} scrolling to the section and playing it (phase "${r.phase}", Caveat on: ${r.chalk})`, r.cls === 0 && r.phase === 'go' && r.chalk === '1', r)
        await close()
      }
    }

    // ── 8 · RTL and pseudo ──
    for (const [label, q, w, h] of [['rtl 1440', '?dir=rtl', 1440, 1000], ['rtl 390', '?dir=rtl', 390, 900], ['pseudo 1440', '?pseudo=1', 1440, 1000], ['pseudo 390', '?pseudo=1', 390, 900]]) {
      const { page, close } = await open(PAGE + q, w, h, { reducedMotion: 'reduce' })
      await centre(page); await page.waitForTimeout(1000)
      const m = await page.evaluate(s => {
        const sec = document.querySelector(s), sr = sec.getBoundingClientRect(), P = [...sec.classList].find(c => c.endsWith('__root')).slice(0, -4), q = n => sec.querySelector('.' + P + n), r = el => el.getBoundingClientRect()
        const board = r(sec.querySelector(`.${P}boardAt .${P}frame`)), phone = r(q('phoneAt')), text = r(q('text')), visual = r(sec.querySelector('[data-stage]'))
        const outside = [...sec.querySelectorAll('*')].filter(e => { const b = r(e); return b.width > 0 && (b.left < sr.left - 1 || b.right > sr.right + 1) }).map(e => String(e.className).slice(0, 30))
        return { dir: sec.dir, phoneLeftOfBoard: (phone.left + phone.right) / 2 < (board.left + board.right) / 2, textLeftOfVisual: text.right <= visual.left + 1, sw: document.documentElement.scrollWidth, outside: outside.slice(0, 5) }
      }, SEL)
      const rtl = label.startsWith('rtl')
      check(`${engine} ${label}`, rtl ? `RTL: the phone on the board's left (${m.phoneLeftOfBoard})${w >= 940 ? `, the visual at the start (right) and the text on its left (${m.textLeftOfVisual})` : ''}; no sideways scroll (${m.sw}); nothing outside the section` : `pseudo-localised: no sideways scroll (${m.sw}), nothing outside the section`,
        m.sw <= w && m.outside.length === 0 && (!rtl || (m.dir === 'rtl' && m.phoneLeftOfBoard && (w < 940 || m.textLeftOfVisual))), m)
      await shot(page, label.replace(' ', '-'))
      await close()
    }

    // ── 9 · the landing preview ──
    for (const [w, h] of [[1440, 1000], [768, 1100], [390, 900]]) {
      const { page, close } = await open(PREVIEW, w, h)
      await page.waitForTimeout(1500)
      const has = await page.evaluate(s => { const sec = document.querySelector(s); if (!sec) return false; const P = [...sec.classList].find(c => c.endsWith('__root')).slice(0, -4); return !!sec.querySelector('.' + P + 'phoneAt') && sec.querySelectorAll(`.${P}boardAt li`).length === 8 }, SEL)
      await centre(page)
      const went = await page.waitForFunction(s => document.querySelector(s).dataset.phase === 'go', SEL, { timeout: 20000 }).then(() => true, () => false)
      const sw = await page.evaluate(() => document.documentElement.scrollWidth)
      check(`${engine} preview ${w}`, `/dev/landing-preview: the phone-camera section is there (8 dishes, the phone) and plays when fully in view (${went}); no sideways scroll (${sw})`, has && went && sw <= w, { has, went, sw })
      await page.waitForTimeout(6000)
      await shot(page, `preview-${w}`)
      await close()
    }

    // ── 10 · the hero's 17:45 slot is full ──
    for (const [w, h] of [[1440, 1300], [390, 900]]) {
      const { page, close } = await open(`${BASE}/dev/hero-section`, w, h, { reducedMotion: 'reduce' })
      await page.waitForTimeout(800)
      const st = await page.evaluate(() => { const el = document.querySelector('[data-hero] [class*="slot3"]'), cs = getComputedStyle(el), t = getComputedStyle(el.querySelector('[class*="slotText"]')); return { text: el.textContent, bg: cs.backgroundColor, color: cs.color, border: cs.borderTopColor, strike: t.textDecorationLine } })
      check(`${engine} ${w}`, `hero: the 17:45 slot is full (${st.text.slice(0, 5)}: background ${st.bg}, text ${st.color}, border ${st.border}, ${st.strike})`,
        st.bg === 'rgb(249, 250, 251)' && st.color === 'rgb(156, 163, 175)' && st.border === 'rgb(243, 244, 246)' && st.strike === 'line-through', st)
      await shot(page, `hero-full-slot-${w}`, '[data-hero] [class*="stage"]')
      await close()
    }
    await browser.close()
  }

  // ── 11 · the live landing unchanged ──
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
  console.log(`\nlanding-capture-1: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
