#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-sections-sequence-1.cjs — landing-sections-sequence-1 (8 December 2026, docs/landing-sections-sequence-1-report.md)
// ONE ANIMATION AT A TIME ON SCREEN (components/public/landing/section-motion.ts playInTurn) and the chalkboard's 0.8s pause, on the running
// dev server's /dev/landing-preview and /dev/chalkboard-section. Run by hand: node scripts/landing-sections-sequence-1.cjs  (BASE, default
// http://localhost:3000; it never starts a server). Chromium and WebKit.
//
// Writes docs/landing-sections-sequence-1/checks.json (a re-run overwrites). FAILS (exit 1) when:
//   1 · [1440] row 1: capacity does not start ≤ 100ms after times ends; row 2: social not ≤ 100ms after devices ends, WhatsApp not ≤ 100ms
//       after social ends; or, at any moment a unit started, another unit was playing with ≥ 10% of it on screen;
//   2 · [390] two cards on screen: the lower does not wait for the upper to end; scrolling the playing upper card off screen (< 10%) does
//       not start the lower at once (≤ 150ms); a ready card scrolled away before it started plays while away, or does not play when it
//       comes back into view;
//   3 · the chalkboard (1440, 1100, 390): the camera does not start 0.8s after the stage's turn, or any later step is not 0.8s later than
//       before (desktop: turn 1.15, burst 2.0, flash 2.05, arrow 2.9, card 3.2, rows 3.45 + 0.12 each, Place order 4.27; phone: camera out
//       2.55, turn 1.15, flip 2.9, rows 3.75 + 0.12 each, Place order 4.57); or the camera is visible during the pause.
// The collection-times sequence is checked by scripts/landing-sections-design-2.cjs; CLS by scripts/landing-sections-timing-1.cjs.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/landing-sections-sequence-1')
const BASE = process.env.BASE || 'http://localhost:3000'
const PREVIEW = `${BASE}/dev/landing-preview`, CHALK = `${BASE}/dev/chalkboard-section?below=1`
fs.mkdirSync(OUT, { recursive: true })

const CARDS = ['times', 'capacity', 'devices', 'social', 'whatsapp', 'noSignal']
const CARD_MS = [2850, 2400, 2100, 3400, 1950, 2920]   // what-it-does-animator.ts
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

// In the page: every unit's data-seq / data-state / data-phase change with its time; and, whenever a unit starts playing, every OTHER unit
// still playing with ≥ 10% of it on screen (that must never happen).
function recorder() {
  window.__seq = []; window.__clash = []
  const shown = el => { const r = el.getBoundingClientRect(), v = window.visualViewport || { offsetTop: 0, offsetLeft: 0, width: innerWidth, height: innerHeight }
    const h = Math.max(0, Math.min(r.bottom, v.offsetTop + v.height) - Math.max(r.top, v.offsetTop)), w = Math.max(0, Math.min(r.right, v.offsetLeft + v.width) - Math.max(r.left, v.offsetLeft))
    return r.width && r.height ? (h * w) / (r.width * r.height) : 0 }
  window.__shown = shown
  const name = el => el.dataset.card !== undefined ? +el.dataset.card : 'chalkboard'
  new MutationObserver(ms => {
    for (const m of ms) {
      const el = m.target, value = el.getAttribute(m.attributeName)
      window.__seq.push({ what: name(el), attr: m.attributeName, value, t: performance.now() })
      if (m.attributeName === 'data-seq' && value === 'playing') {
        const others = [...document.querySelectorAll('[data-seq="playing"]')].filter(o => o !== el).map(o => ({ what: name(o), shown: +shown(o).toFixed(3) })).filter(o => o.shown >= 0.1)
        if (others.length) window.__clash.push({ started: name(el), t: performance.now(), others })
      }
    }
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-seq', 'data-state', 'data-phase'] })
}

;(async () => {
  try { for (const u of [PREVIEW, CHALK]) { const s = await get(u); if (s !== 200) throw new Error(`${u} → ${s}`) } } catch (e) {
    console.error(`🔴 the dev server at ${BASE} is not answering (${e.message}) — start it and run again`); process.exit(2)
  }
  const pw = require('playwright')
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    const open = async (url, w, h) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'no-preference' })
      const page = await ctx.newPage()
      await page.addInitScript(recorder)
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      // landing.css scrolls smoothly; the checks jump. The preview's dev toolbar is hidden.
      await page.addStyleTag({ content: 'nextjs-portal{display:none!important} [data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}' })
      return { page, close: () => ctx.close() }
    }
    const seqLog = page => page.evaluate(() => window.__seq)
    const playAt = (L, what) => (L.find(e => e.what === what && e.attr === 'data-seq' && e.value === 'playing') || {}).t
    const armCards = async page => {
      await page.evaluate(() => { const s = document.querySelector('section[data-what-it-does]'); window.scrollTo(0, s.getBoundingClientRect().top + scrollY - innerHeight - 200) })
      return page.waitForFunction(() => [...document.querySelectorAll('section[data-what-it-does] [data-card]')].every(c => c.dataset.state === 'armed'), null, { timeout: 30000 }).then(() => true, () => false)
    }
    const centre = (page, sel) => page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); window.scrollTo(0, r.top + scrollY - (innerHeight - r.height) / 2); return performance.now() }, sel)
    const CARD = i => `section[data-what-it-does] [data-card="${i}"]`

    // ── 1 · desktop rows, one at a time ──
    { const { page, close } = await open(PREVIEW, 1440, 1000)
      await armCards(page)
      await page.evaluate(() => { const a = document.querySelector('[data-card="0"]').getBoundingClientRect(); window.scrollTo(0, a.top + scrollY - (innerHeight - a.height) / 2) })
      await page.waitForTimeout(4400)
      await centre(page, CARD(3))
      await page.waitForTimeout(8000)
      const L = await seqLog(page), clash = await page.evaluate(() => window.__clash)
      const t = CARDS.map((_, i) => playAt(L, i))
      const after = (a, b) => (t[a] !== undefined && t[b] !== undefined ? Math.round(t[b] - (t[a] + CARD_MS[a])) : null)
      const row1 = after(0, 1), row2 = [after(2, 3), after(3, 4)]
      const ok = x => x !== null && x >= -5 && x <= 100
      check(`${engine} 1440`, `row 1: times, then capacity ${row1}ms after times ended (≤ 100)`, ok(row1) && t[0] < t[1], { t, row1 })
      check(`${engine} 1440`, `row 2: devices, then social ${row2[0]}ms after devices ended, then WhatsApp ${row2[1]}ms after social ended (≤ 100)`, row2.every(ok) && t[2] < t[3] && t[3] < t[4], { t, row2 })
      check(`${engine} 1440`, `never two playing at once while both on screen (${clash.length} clash${clash.length === 1 ? '' : 'es'} at ${L.filter(e => e.attr === 'data-seq' && e.value === 'playing').length} starts)`, clash.length === 0, clash)
      note(`${engine} 1440`, 'rows', { startsMs: Object.fromEntries(CARDS.map((c, i) => [c, t[i] && Math.round(t[i])])), row1AfterEndMs: row1, row2AfterEndMs: row2, clash })
      await close() }

    // ── 2 · phone: two cards on screen ──
    const W = 390, H = 844
    const pairOf = page => page.evaluate(() => {
      const c = [...document.querySelectorAll('section[data-what-it-does] [data-card]')].map(e => e.getBoundingClientRect())
      for (let i = 0; i < c.length - 1; i++) if (c[i + 1].bottom - c[i].top <= innerHeight - 24) return i
      return -1
    })
    const bothInView = (page, i) => page.evaluate(i => { const a = document.querySelector(`[data-card="${i}"]`).getBoundingClientRect(), b = document.querySelector(`[data-card="${i + 1}"]`).getBoundingClientRect(); window.scrollTo(0, a.top + scrollY - (innerHeight - (b.bottom - a.top)) / 2); return performance.now() }, i)
    { const { page, close } = await open(PREVIEW, W, H)
      await armCards(page)
      const i = await pairOf(page)
      if (i < 0) check(`${engine} ${W}`, 'a pair of cards fits the viewport together', false)
      else {
        await bothInView(page, i)
        await page.waitForTimeout(CARD_MS[i] + 900)
        const L = await seqLog(page), clash = await page.evaluate(() => window.__clash)
        const tu = playAt(L, i), tl = playAt(L, i + 1), wait = tu !== undefined && tl !== undefined ? Math.round(tl - (tu + CARD_MS[i])) : null
        check(`${engine} ${W}`, `two cards on screen (${CARDS[i]} above ${CARDS[i + 1]}): the lower starts ${wait}ms after the upper ended (≤ 100); no clash (${clash.length})`, wait !== null && wait >= -5 && wait <= 100 && clash.length === 0, { tu, tl, wait, clash })
        note(`${engine} ${W}`, 'pair', { upper: CARDS[i], lower: CARDS[i + 1], lowerAfterUpperEndedMs: wait })
      }
      await close() }
    { const { page, close } = await open(PREVIEW, W, H)
      await armCards(page)
      const i = await pairOf(page)
      await bothInView(page, i)
      await page.waitForFunction(i => document.querySelector(`[data-card="${i}"]`).dataset.seq === 'playing', i, { timeout: 5000 }).catch(() => {})
      await page.waitForTimeout(300)
      const waiting = await page.evaluate(i => document.querySelector(`[data-card="${i + 1}"]`).dataset.seq, i)
      // the playing upper card off screen (5% of it left), the lower one in full view
      const away = await page.evaluate(i => { const a = document.querySelector(`[data-card="${i}"]`), r = a.getBoundingClientRect(); window.scrollTo(0, r.bottom + scrollY - r.height * 0.05); return { t: performance.now(), upper: +window.__shown(a).toFixed(3), lower: +window.__shown(document.querySelector(`[data-card="${i + 1}"]`)).toFixed(3) } }, i)
      await page.waitForFunction(i => document.querySelector(`[data-card="${i + 1}"]`).dataset.seq === 'playing', i, { timeout: 3000 }).catch(() => {})
      const L = await seqLog(page), tl = playAt(L, i + 1), lag = tl !== undefined ? Math.round(tl - away.t) : null
      check(`${engine} ${W}`, `the lower card waits ("${waiting}") while the upper plays; scrolling the upper off screen (${away.upper * 100}% left, lower ${away.lower * 100}%) starts the lower ${lag}ms later (≤ 150)`, waiting === 'waiting' && away.upper < 0.1 && lag !== null && lag >= 0 && lag <= 150, { waiting, away, lag })
      note(`${engine} ${W}`, 'upper off screen', { lowerStartsAfterMs: lag, away })
      await close() }
    { const { page, close } = await open(PREVIEW, W, H)
      await armCards(page)
      const i = await pairOf(page)
      await bothInView(page, i)
      await page.waitForFunction(i => document.querySelector(`[data-card="${i + 1}"]`).dataset.seq === 'waiting', i, { timeout: 5000 }).catch(() => {})
      // both away (past the section's end), longer than the upper's whole length
      await page.evaluate(() => { const s = document.querySelector('section[data-what-it-does]'); window.scrollTo(0, s.getBoundingClientRect().bottom + scrollY + 400) })
      await page.waitForTimeout(CARD_MS[i] + 600)
      const whileAway = await page.evaluate(i => { const c = document.querySelector(`[data-card="${i + 1}"]`); return { state: c.dataset.state, seq: c.dataset.seq ?? null } }, i)
      const t0 = await centre(page, `[data-card="${i + 1}"]`)
      await page.waitForFunction(i => document.querySelector(`[data-card="${i + 1}"]`).dataset.state === 'go', i, { timeout: 3000 }).catch(() => {})
      const L = await seqLog(page), tl = playAt(L, i + 1), lag = tl !== undefined ? Math.round(tl - t0) : null
      check(`${engine} ${W}`, `a ready card scrolled away before its turn drops out (while away: ${whileAway.state}, seq ${whileAway.seq}) and plays when it comes back into view (${lag}ms later, ≤ 300)`, whileAway.state === 'armed' && whileAway.seq === null && lag !== null && lag <= 300, { whileAway, lag })
      note(`${engine} ${W}`, 'back into view', { whileAway, startsAfterMs: lag })
      await close() }

    // ── 3 · the chalkboard's 0.8s pause: every step 0.8s later ──
    for (const [w, h] of [[1440, 1000], [1100, 1000], [390, 900]]) {
      const { page, close } = await open(CHALK, w, h)
      await page.evaluate(() => { const s = document.querySelector('section[data-phase]'); window.scrollTo(0, s.getBoundingClientRect().top + scrollY - innerHeight - 300) })
      await page.waitForFunction(() => document.querySelector('section[data-phase]').dataset.phase === 'armed', null, { timeout: 15000 }).catch(() => {})
      const t0 = await page.evaluate(() => { document.querySelector('section[data-phase] [data-stage]').scrollIntoView({ block: 'center' }); return performance.now() })
      await page.waitForFunction(() => document.querySelector('section[data-phase]').dataset.phase === 'go', null, { timeout: 5000 }).catch(() => {})
      const delays = await page.evaluate(() => {
        const sec = document.querySelector('section[data-phase]'), q = s => sec.querySelector(s)
        const d = (el, re) => { const a = el && el.getAnimations().find(x => re.test(x.animationName)); return a ? Math.round(a.effect.getTiming().delay) : null }
        return { camIn: d(q('[class*="camera"]:not(svg)'), /camIn/), camOut: d(q('[class*="camera"]:not(svg)'), /camOut/), turn: d(q('[class*="frame"]'), /turnDesktop/) ?? d(q('[data-face="board"]'), /turnPhone/),
          burst: d(q('g[class*="burst"]'), /burst/), flash: d(q('[class*="flash"]'), /boardFlash/), arrow: d(q('svg[class*="arrow"]'), /arrowIn/), card: d(q('[class*="card"]:not([class*="Face"])'), /cardIn/),
          flip: d(q('[class*="flipper"]'), /flip/), rows: [...sec.querySelectorAll('[class*="cardList"] li')].map(li => d(li, /rowIn/)), order: d(q('[class*="orderSlot"]'), /rowIn/) }
      })
      const L = await seqLog(page), go = (L.find(e => e.what === 'chalkboard' && e.attr === 'data-phase' && e.value === 'go') || {}).t
      await page.waitForTimeout(Math.max(0, 400 - (await page.evaluate(() => performance.now())) + (go ?? 0)))
      const camAt400 = await page.evaluate(() => +getComputedStyle(document.querySelector('section[data-phase] [class*="camera"]:not(svg)')).opacity)
      const phone = w < 940
      const want = phone
        ? { camIn: 800, camOut: 2550, turn: 1150, burst: 2000, flash: 2050, arrow: null, card: null, flip: 2900, rows: [3750, 3870, 3990, 4110, 4230, 4350], order: 4570 }
        : { camIn: 800, camOut: null, turn: 1150, burst: 2000, flash: 2050, arrow: 2900, card: 3200, flip: null, rows: [3450, 3570, 3690, 3810, 3930, 4050], order: 4270 }
      const diff = Object.keys(want).filter(k => JSON.stringify(delays[k]) !== JSON.stringify(want[k]))
      check(`${engine} ${w}`, `the chalkboard starts ${go !== undefined ? Math.round(go - t0) : '—'}ms after the scroll; the camera starts 0.8s after that (${delays.camIn}ms), invisible during the pause (opacity ${camAt400} at 0.4s); every later step +0.8s (${phone ? `camera out ${delays.camOut}, turn ${delays.turn}, flip ${delays.flip}` : `turn ${delays.turn}, arrow ${delays.arrow}, card ${delays.card}`}, rows from ${delays.rows[0]}, Place order ${delays.order})${diff.length ? ` — differs: ${diff.join(', ')}` : ''}`, go !== undefined && diff.length === 0 && camAt400 === 0, { delays, want, camAt400 })
      note(`${engine} ${w}`, 'chalkboard delays', delays)
      await close()
    }
    await browser.close()
  }
  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ base: BASE, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nlanding-sections-sequence-1: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
