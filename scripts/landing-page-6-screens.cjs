#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-page-6-screens.cjs — landing-page-6 part C (9 December 2026, docs/landing-page-6-report.md)
// "See your menu live" (the chalkboard-and-phone section): the whole board-and-phone visual at about 85% of its old size, on desktop and
// phones (chalkboard-to-menu.module.css, --cap-visual-scale: 0.85). On the running dev server (it never starts one; BASE default
// http://localhost:3000, LIVE default http://hatchgrab.localhost:3000/uk), on /dev/landing-preview. Writes docs/landing-page-6/
// (screenshots + checks.json). The sizes before the change are docs/landing-page-6/baseline-before.json (measured the same way before
// the CSS changed; this script only reads it). FAILS when:
//   1 · at 1440 / 768 / 390 (Chromium + WebKit): the visual is not 83–87% of its old width; the board, the phone or their overlap did not
//       shrink by the same factor, or the phone's tilt changed; the visual is not centred in its column; the text column moved or changed
//       width; the section did not get shorter by the visual's lost height (less 6px below 940px, where Choose Photo now sits under the
//       animation — landing-checks-refresh); something scrolls sideways or sticks out of the section;
//   2 · the animation does not play end to end once the visual is fully in view (data-phase "go", then the menu page up, 8 rows and
//       Place order shown at 6s), or it starts while only half of the visual is in view, or later than the 400ms hold;
//   3 · [Chromium] CLS > 0 scrolling down to the section and playing it (1440 / 768 / 390);
//   4 · RTL (?country=ae) and ?pseudo=1 at 1440 and 390: the visual not at 85%, overflow, or (RTL) not mirrored;
//   5 · the live landing (LIVE) differs from docs/landing-preview-1's screenshots of it, pixel for pixel.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const OUT = process.env.OUT || path.join(REPO, 'docs/landing-page-6')   // landing-checks-refresh (10 Dec 2026): OUT overrides, so a re-run need not overwrite the round's evidence
const BASE = process.env.BASE || 'http://localhost:3000'
const LIVE = process.env.LIVE || 'http://hatchgrab.localhost:3000/uk'
const PREVIEW = `${BASE}/dev/landing-preview`
const SEL = '[data-hg-section="chalkboard"]'
const BEFORE = JSON.parse(fs.readFileSync(path.join(REPO, 'docs/landing-page-6/baseline-before.json'), 'utf8')).sizes   // read from the round's folder, whatever OUT is
const SIZES = [[1440, 1000], [768, 1100], [390, 900]]
fs.mkdirSync(OUT, { recursive: true })

const results = {}, evidence = {}
let failed = 0
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${scope}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 700)}` : ''}`)
}
const note = (scope, key, value) => { (evidence[scope] ||= {})[key] = value }
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol
const pct = (a, b) => +(100 * a / b).toFixed(2)

// ── in the page: the section's geometry ──
function geometry(sel) {
  const sec = document.querySelector(sel), P = [...sec.classList].find(c => c.endsWith('__root')).slice(0, -4), q = n => sec.querySelector('.' + P + n)
  const R = e => e.getBoundingClientRect(), stage = sec.querySelector('[data-stage]'), v = R(stage), sr = R(sec), text = R(q('text'))
  const boardEl = q('boardAt'), phoneEl = q('phoneAt'), board = R(boardEl), phone = R(phoneEl)
  const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(phoneEl).transform), a = m ? m[1].split(',').map(Number) : [1, 0]
  // the visual's column: a grid cell on desktop, the flex column's content box on phones
  const box = stage.parentElement, bcs = getComputedStyle(box), br = R(box)
  const inL = br.left + parseFloat(bcs.paddingLeft) + parseFloat(bcs.borderLeftWidth), inR = br.right - parseFloat(bcs.paddingRight) - parseFloat(bcs.borderRightWidth)
  let col
  if (bcs.display === 'grid') {
    // the tracks are centred in the grid (justify-content: center): the spare width splits either side of them
    const cols = bcs.gridTemplateColumns.split(' ').map(parseFloat), gap = parseFloat(bcs.columnGap) || 0, rtl = bcs.direction === 'rtl'
    const spare = (inR - inL - cols.reduce((s, c) => s + c, 0) - gap * (cols.length - 1)) / 2
    col = rtl ? { l: inR - spare - cols[0], r: inR - spare } : { l: inL + spare, r: inL + spare + cols[0] }
  } else col = { l: inL, r: inR }
  const outside = [...sec.querySelectorAll('*')].filter(e => { const b = R(e); return b.width > 0 && (b.left < sr.left - 1 || b.right > sr.right + 1) }).map(e => String(e.className).slice(0, 40))
  const f = x => +x.toFixed(2)
  return { section: f(sr.height), visual: { w: f(v.width), h: f(v.height), l: f(v.left), r: f(v.right) }, text: { w: f(text.width), left: f(text.left) },
    board: { w: f(board.width), h: f(board.height), l: f(board.left), r: f(board.right) }, phone: { w: f(phone.width), h: f(phone.height), l: f(phone.left), r: f(phone.right) },
    tilt: +(Math.atan2(a[1], a[0]) * 180 / Math.PI).toFixed(2), centreOff: f((v.left + v.right) / 2 - (col.l + col.r) / 2), display: bcs.display,
    dir: getComputedStyle(sec).direction, sw: document.documentElement.scrollWidth, outside: outside.slice(0, 5) }
}
function endState(sel) {
  const sec = document.querySelector(sel), P = [...sec.classList].find(c => c.endsWith('__root')).slice(0, -4), q = n => sec.querySelector('.' + P + n), cs = el => getComputedStyle(el)
  const op = el => +(+cs(el).opacity).toFixed(2), ty = el => { const m = /matrix\(([^)]+)\)/.exec(cs(el).transform); return m ? +m[1].split(',').map(Number)[5].toFixed(1) : 0 }
  const rows = [...sec.querySelectorAll(`.${P}menuRows > .${P}row`)]
  return { phase: sec.dataset.phase, phone: op(q('phone')), phoneY: ty(q('phone')), menuY: ty(q('menu')), rows: rows.map(op), order: op(q('order')),
    end: Math.max(0, ...sec.getAnimations({ subtree: true }).map(an => an.effect.getComputedTiming().endTime)) }
}

;(async () => {
  console.log(`landing-page-6 · ${PREVIEW} · live ${LIVE}`)
  const pw = require('playwright')
  const { PNG } = require('pngjs')
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    const open = async (url, w, h, opts = {}) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: opts.reducedMotion || 'no-preference' })
      const page = await ctx.newPage()
      if (opts.init) await page.addInitScript(opts.init)
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      if (!opts.noStyle) await page.addStyleTag({ content: 'nextjs-portal{display:none!important} [data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}' })
      return { page, close: () => ctx.close() }
    }
    const centre = page => page.evaluate(s => { const v = document.querySelector(s).querySelector('[data-stage]').getBoundingClientRect(); window.scrollTo(0, v.top + scrollY - (innerHeight - v.height) / 2) }, SEL)
    const shot = async (page, name, sel = SEL) => { const p = path.join(OUT, `${name}-${engine}.png`); await (await page.$(sel)).screenshot({ path: p }); console.log('    ' + path.relative(REPO, p)) }

    // ── 1 · sizes (the END state, reduced motion — as the baseline was measured) ──
    for (const [w, h] of SIZES) {
      const b = BEFORE[`${engine} ${w}`]
      const { page, close } = await open(PREVIEW, w, h, { reducedMotion: 'reduce' })
      await centre(page); await page.waitForTimeout(1000); await page.evaluate(() => document.fonts.ready)
      const g = await page.evaluate(geometry, SEL)
      note(`${engine} ${w}`, 'after', g)
      const vw = pct(g.visual.w, b.visual.w), vh = pct(g.visual.h, b.visual.h)
      const s = { board: pct(g.board.w, b.board.w), boardH: pct(g.board.h, b.board.h), phone: pct(g.phone.w, b.phone.w), phoneH: pct(g.phone.h, b.phone.h) }
      check(`${engine} ${w}`, `the visual ${g.visual.w} × ${g.visual.h} = ${vw}% × ${vh}% of before (${b.visual.w} × ${b.visual.h})`, vw >= 83 && vw <= 87 && near(vh, vw, 0.3), { vw, vh })
      check(`${engine} ${w}`, `the board ${s.board}% / ${s.boardH}% and the phone ${s.phone}% / ${s.phoneH}% of before — the same factor as the visual; the phone's tilt ${g.tilt}° (−3°)`,
        Object.values(s).every(x => near(x, vw, 0.3)) && near(g.tilt, -3, 0.05), s)
      // the overlap: how far the phone reaches over the board, against the visual's width (the same share as before ⇒ it shrank with it)
      const ov = g.dir === 'rtl' ? g.phone.r - g.board.l : g.board.r - g.phone.l
      check(`${engine} ${w}`, `the board and phone overlap ${+ov.toFixed(2)}px = ${pct(ov, g.visual.w)}% of the visual's width (unchanged share ⇒ scaled with it)`, ov > 0, { ov })
      note(`${engine} ${w}`, 'overlapShare', pct(ov, g.visual.w))
      check(`${engine} ${w}`, `the visual centred in its column (${g.display}; off by ${g.centreOff}px)`, Math.abs(g.centreOff) <= 1, g.centreOff)
      check(`${engine} ${w}`, `the text column unchanged: ${g.text.w}px wide at ${g.text.left} (before ${b.text.w} at ${b.text.left})`, near(g.text.w, b.text.w, 0.5) && near(g.text.left, b.text.left, 0.5), { now: g.text, before: b.text })
      const lost = b.visual.h - g.visual.h, shorter = b.section - g.section
      // landing-checks-refresh (10 Dec 2026): below 940px "Choose Photo" moved from the text column to under the animation (Dominic, after
      // landing-page-12: 28px below it), which makes the stacked section 6px taller than its landing-page-6 layout at 768 and 390 alike — so
      // there the section is expected to be the visual's lost height minus those 6px shorter (desktop unchanged: the button is hidden there)
      const moved = w < 940 ? 6 : 0
      check(`${engine} ${w}`, `the section ${b.section} → ${g.section}px: ${+shorter.toFixed(2)}px shorter, the visual's lost height ${+lost.toFixed(2)}px${moved ? ` less the ${moved}px the moved Choose Photo button adds` : ''}`, near(shorter, lost - moved, 1.5), { shorter, lost, moved })
      check(`${engine} ${w}`, `nothing overflows: no sideways scroll (${g.sw}), nothing outside the section (${g.outside.length})`, g.sw <= w && g.outside.length === 0, g.outside)
      await shot(page, `end-${w}`)
      await close()
    }

    // ── 2 · the animation, end to end, under the same play rule ──
    for (const [w, h] of SIZES) {
      const init = () => { window.__t = {}; new MutationObserver(() => { const s = document.querySelector('[data-hg-section="chalkboard"]'); if (s && s.dataset.phase === 'go' && !window.__t.go) window.__t.go = performance.now() }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-phase'] }) }
      const vh = w === 1440 ? 700 : h
      const { page, close } = await open(PREVIEW, w, vh, { init })
      // half the visual in view, held 1.5s: it must wait
      await page.evaluate(s => { const v = document.querySelector(s).querySelector('[data-stage]').getBoundingClientRect(); window.scrollTo(0, v.top + scrollY - innerHeight + v.height / 2) }, SEL)
      await page.waitForTimeout(1500)
      const part = await page.evaluate(s => { const sec = document.querySelector(s), v = sec.querySelector('[data-stage]').getBoundingClientRect(); return { phase: sec.dataset.phase, shown: +((Math.min(v.bottom, innerHeight) - Math.max(v.top, 0)) / v.height).toFixed(2) } }, SEL)
      const t0 = await page.evaluate(s => { const v = document.querySelector(s).querySelector('[data-stage]').getBoundingClientRect(); window.scrollTo(0, v.top + scrollY - (innerHeight - v.height) / 2); return performance.now() }, SEL)
      await page.waitForFunction(() => window.__t.go, null, { timeout: 8000 }).catch(() => {})
      const go = await page.evaluate(() => window.__t.go), lag = go ? Math.round(go - t0) : null
      check(`${engine} ${w}×${vh}`, `${Math.round(part.shown * 100)}% of the visual in view for 1.5s: "${part.phase}"; fully in view: plays ${lag}ms later (the 400ms hold)`, part.phase === 'armed' && part.shown < 0.99 && lag !== null && lag >= 390 && lag <= 800, { part, lag })
      // let it run, then read the end
      await page.waitForTimeout(7000)
      const e = await page.evaluate(endState, SEL)
      check(`${engine} ${w}×${vh}`, `played end to end (timeline ${Math.round(e.end)}ms): the menu page up (${e.menuY}), ${e.rows.length} rows shown, Place order (${e.order}), the phone at rest (${e.phone}, ${e.phoneY}px)`,
        e.phase === 'go' && e.menuY === 0 && e.rows.length === 8 && e.rows.every(o => o === 1) && e.order === 1 && e.phone === 1 && e.phoneY === 0, e)
      note(`${engine} ${w}`, 'timelineMs', Math.round(e.end))
      await shot(page, `played-${w}`)
      await close()
    }

    // ── 3 · [Chromium] CLS 0 ──
    if (engine === 'chromium') {
      const init = () => { window.__cls = 0; window.__shifts = []; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__cls += e.value; window.__shifts.push(+e.value.toFixed(4)) } }).observe({ type: 'layout-shift', buffered: true }) }
      for (const [w, h] of SIZES) {
        const { page, close } = await open(PREVIEW, w, h, { init, noStyle: true })
        await page.evaluate(async s => { const v = document.querySelector(s).querySelector('[data-stage]').getBoundingClientRect(), target = v.top + scrollY - (innerHeight - v.height) / 2; for (let y = 0; y < target; y += 300) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)) } window.scrollTo(0, target) }, SEL)
        await page.waitForTimeout(7500)
        const r = await page.evaluate(s => ({ cls: window.__cls, shifts: window.__shifts, phase: document.querySelector(s).dataset.phase }), SEL)
        check(`chromium ${w}`, `CLS ${r.cls.toFixed(4)} scrolling down the preview to the section and playing it (phase "${r.phase}")`, r.cls === 0 && r.phase === 'go', r)
        await close()
      }
    }

    // ── 4 · RTL and pseudo ──
    for (const [label, q, w, h] of [['rtl 1440', '?country=ae', 1440, 1000], ['rtl 390', '?country=ae', 390, 900], ['pseudo 1440', '?pseudo=1', 1440, 1000], ['pseudo 390', '?pseudo=1', 390, 900]]) {
      const b = BEFORE[`${engine} ${w}`]
      const { page, close } = await open(PREVIEW + q, w, h, { reducedMotion: 'reduce' })
      await centre(page); await page.waitForTimeout(1000)
      const g = await page.evaluate(geometry, SEL)
      const rtl = label.startsWith('rtl'), vw = pct(g.visual.w, b.visual.w)
      const mirrored = !rtl || (g.dir === 'rtl' && (g.phone.l + g.phone.r) / 2 < (g.board.l + g.board.r) / 2 && (w < 940 || g.visual.l > g.text.left))
      check(`${engine} ${label}`, `${rtl ? `RTL (${g.dir}): mirrored (${mirrored}); ` : 'pseudo-localised: '}the visual ${vw}% of before, centred (${g.centreOff}px); no sideways scroll (${g.sw}), nothing outside the section (${g.outside.length})`,
        vw >= 83 && vw <= 87 && Math.abs(g.centreOff) <= 1 && g.sw <= w && g.outside.length === 0 && mirrored, g)
      await shot(page, label.replace(' ', '-'))
      await close()
    }
    await browser.close()
  }

  // ── 5 · the live landing unchanged ──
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
  console.log(`\nlanding-page-6: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
