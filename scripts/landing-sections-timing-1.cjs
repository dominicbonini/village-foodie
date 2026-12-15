#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-sections-timing-1.cjs — landing-sections-timing-1 (8 December 2026, docs/landing-sections-timing-1-report.md)
// The landing sections' PLAY RULE, durations and phone chalkboard sizes, on the running dev server's /dev/landing-preview (the whole
// landing, the new sections in it). Run by hand: node scripts/landing-sections-timing-1.cjs   (BASE, default http://localhost:3000; it
// never starts a server). Chromium and WebKit; 390 × 664 (an iPhone 14's visible area) and 1440 × 1000.
//
// Writes fixed file names into docs/landing-sections-timing-1/ (a re-run overwrites) and checks.json. FAILS (exit 1) when:
//   1 · jump straight to the social posts card (the animator already loaded on approach): it does not start within 300ms of meeting the
//       rule (≥ 90% visible), or starts before the 150ms hold; or a card above it started. At 1440 its row-mates come into view with it:
//       the ROW starts within 300ms, and social when devices has ended (one at a time on screen, landing-sections-sequence-1);
//   2 · scrolling back up, a card skipped on the way does not play once it is in full view;
//   3 · a fast flick past a card (in full view for ~60ms, < 150ms) starts it;
//   4 · [1440] the middle row (devices, social, WhatsApp) does not play one at a time in reading order, each ≤ 100ms after the one before
//       ends (landing-sections-sequence-1; it was a 0.6s, then 0.8s stagger);
//   5 · the chalkboard starts while its stage is less than 90% visible (80%, held 700ms), or does not start within 300ms once it is;
//   6 · the social card's last keyframe ends after 3.5s, No signal's after 3.0s (the CSS's own timings, read from the running animations;
//       and every animation in the card has finished by then);
//   7 · [390] the phone chalkboard's computed sizes differ from the approved mockup (chalkboard-mockup-mobile.html), the flip card (280 × 370 since landing-sections-design-2)
//       cannot be fully visible in 390 × 664, or a size changes when Caveat arrives;
//   8 · [Chromium] any layout shift scrolling the whole preview top to bottom and back (WebKit has no Layout Instability API).
// The eyebrow-to-card stack height at 390 is recorded as a measurement (Dominic, 8 Dec: not a pass / fail).

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/landing-sections-timing-1')
const BASE = process.env.BASE || 'http://localhost:3000'
// landing-hero-3 (8 Dec 2026): the preview opens with the new header + hero by default now (landing-hero-1), whose priority play delays
// everything below it — these checks are about the sections, timed from the LIVE hero, so the address pins every section's variant.
const PREVIEW = `${BASE}/dev/landing-preview?s=hero:current,chalkboard:new,does:new,steps:current,testimonial:current,pricing:current,final:current`
const CHALK_BELOW = `${BASE}/dev/chalkboard-section?below=1`
fs.mkdirSync(OUT, { recursive: true })

const CARDS = ['times', 'capacity', 'devices', 'social', 'whatsapp', 'noSignal']
const HOLD_MS = 150
// landing-sections-sequence-1: one at a time on screen — a card ready with others waits for the one before it to end (its CARD_MS)
const CARD_MS = [2850, 2400, 2100, 3400, 1950, 2920]
const results = {}, evidence = {}
let failed = 0
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${scope}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 600)}` : ''}`)
}
const note = (scope, key, value) => { (evidence[scope] ||= {})[key] = value }
const get = url => new Promise((resolve, reject) => {
  const req = http.get(url, { timeout: 180000 }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)) })
  req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout')))
})

// In the page: every state change of the cards and the chalkboard, with its time.
function recorder() {
  window.__log = []
  new MutationObserver(ms => {
    for (const m of ms) {
      const el = m.target
      const what = el.dataset.card !== undefined ? +el.dataset.card : 'chalkboard'
      window.__log.push({ what, attr: m.attributeName, value: el.getAttribute(m.attributeName), t: performance.now() })
    }
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state', 'data-phase', 'data-done'] })
  // The play rule, measured the same way as section-motion.ts inFullView (the visual viewport).
  window.__shown = el => {
    const r = el.getBoundingClientRect(), v = window.visualViewport || { offsetTop: 0, offsetLeft: 0, width: innerWidth, height: innerHeight }
    const h = Math.max(0, Math.min(r.bottom, v.offsetTop + v.height) - Math.max(r.top, v.offsetTop))
    const w = Math.max(0, Math.min(r.right, v.offsetLeft + v.width) - Math.max(r.left, v.offsetLeft))
    const across = w / Math.min(r.width, v.width)
    return r.height > v.height * 0.85 ? { tall: true, fill: +(h / v.height).toFixed(3), across: +across.toFixed(3), meets: across >= 0.899 && h >= v.height * 0.85 - 0.01 }
      : { tall: false, shown: +(across * h / r.height).toFixed(3), meets: across * h / r.height >= 0.899 }
  }
}
const CARD = i => `section[data-what-it-does] [data-card="${i}"]`

;(async () => {
  try { const s = await get(PREVIEW); if (s !== 200) throw new Error(`status ${s}`) } catch (e) {
    console.error(`🔴 the dev server at ${BASE} is not answering /dev/landing-preview (${e.message}) — start it and run again`); process.exit(2)
  }
  const pw = require('playwright')
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    const open = async (url, w, h, opts = {}) => {
      const ctx = await (opts.browser || browser).newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: opts.reducedMotion || 'no-preference' })
      const page = await ctx.newPage()
      await page.addInitScript(recorder)
      if (opts.init) await page.addInitScript(opts.init)
      if (opts.onRequest) page.on('request', opts.onRequest)
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      // landing.css scrolls smoothly (html:has(.hg-landing)); the checks jump, so their clock starts when the page is really there.
      await page.addStyleTag({ content: 'nextjs-portal{display:none!important} [data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}' })
      return { page, close: () => ctx.close() }
    }
    const log = page => page.evaluate(() => window.__log)
    const states = page => page.evaluate(() => [...document.querySelectorAll('section[data-what-it-does] [data-card]')].map(c => c.dataset.state))
    // The section within 800px but every card out of view: the animator arrives and arms the cards (as a visitor scrolling down would).
    const armCards = async page => {
      await page.evaluate(() => { const s = document.querySelector('section[data-what-it-does]'); window.scrollTo(0, s.getBoundingClientRect().top + scrollY - innerHeight - 200) })
      return page.waitForFunction(() => [...document.querySelectorAll('section[data-what-it-does] [data-card]')].every(c => c.dataset.state === 'armed'), null, { timeout: 30000 }).then(() => true, () => false)
    }
    // Centre an element in the viewport; returns the page's clock at the scroll and the rule measured right after it.
    const centreAt = (page, sel) => page.evaluate(sel => {
      const el = document.querySelector(sel), r = el.getBoundingClientRect()
      window.scrollTo(0, r.top + scrollY - (innerHeight - Math.min(r.height, innerHeight)) / 2)
      return { t: performance.now(), rule: window.__shown(el) }
    }, sel)
    const goAt = (entries, what) => (entries.find(e => e.what === what && (e.value === 'go')) || {}).t

    for (const [w, h] of [[390, 664], [1440, 1000]]) {
      const tag = `${engine} ${w}`

      // ── 1 + 2 + 6 (social) · jump straight to the social card; then scroll back up to the cards skipped ──
      { const { page, close } = await open(PREVIEW, w, h)
        const armed = await armCards(page)
        const j = await centreAt(page, CARD(3))
        await page.waitForFunction(s => document.querySelector(s).dataset.state === 'go', CARD(3), { timeout: 5000 }).catch(() => {})
        // the social card's own timings, from its running animations (delay + iterations × duration)
        const timing = await page.evaluate(s => { const c = document.querySelector(s); const a = c.getAnimations({ subtree: true }); return { n: a.length, endMs: Math.round(Math.max(0, ...a.map(x => x.effect.getComputedTiming().endTime))) } }, CARD(3))
        await page.waitForTimeout(300)
        let L = await log(page)
        const go3 = goAt(L, 3), latency = go3 !== undefined ? Math.round(go3 - j.t) : null
        const above = await page.evaluate(() => { const s = document.querySelector('section[data-what-it-does] [data-card="3"]').getBoundingClientRect().top; return [...document.querySelectorAll('section[data-what-it-does] [data-card]')].filter(c => c.getBoundingClientRect().bottom <= s + 1).map(c => +c.dataset.card) })
        const st = await states(page)
        // On a desktop the social card shares its row with devices (before it) and WhatsApp; the jump brings the whole row into view
        // together, so the ROW starts within 300ms and — one at a time on screen (landing-sections-sequence-1; it was a stagger) — social
        // starts when devices has finished (≤ 100ms after). In one column (390) social is alone, so it starts within 300ms itself.
        const before = await page.evaluate(() => { const c = [...document.querySelectorAll('section[data-what-it-does] [data-card]')], t = c[3].getBoundingClientRect().top; return c.filter((x, i) => i < 3 && Math.abs(x.getBoundingClientRect().top - t) < 2).map(x => +x.dataset.card) })
        const rowGo = before.length ? goAt(L, before[0]) : go3, rowLatency = rowGo !== undefined ? Math.round(rowGo - j.t) : null
        const after0 = go3 !== undefined && rowGo !== undefined ? Math.round(go3 - rowGo) : null, wantAfter = before.reduce((n, i) => n + CARD_MS[i], 0)
        const rowNote = before.length ? `its row starts ${rowLatency}ms after the jump (${before.map(i => CARDS[i]).join(', ')} first) and social ${after0}ms after that (devices' ${wantAfter}ms + ≤ 100)` : `it starts ${latency}ms after the jump`
        check(tag, `jump to the social card (rule ${JSON.stringify(j.rule)}): ${rowNote} (≥ ${HOLD_MS}ms hold, ≤ 300ms); the cards above it (${above.map(i => CARDS[i]).join(', ')}) never played`, armed && j.rule.meets && rowLatency !== null && rowLatency >= HOLD_MS - 5 && rowLatency <= 300 && after0 !== null && after0 - wantAfter >= -5 && after0 - wantAfter <= 100 && above.length > 0 && above.every(i => st[i] === 'armed'), { armed, j, latency, rowLatency, before, after0, above, st })
        // 6 · social: ≤ 3.5s, and everything finished by then
        await page.waitForTimeout(Math.max(0, 3500 - (await page.evaluate(() => performance.now())) + (go3 ?? 0)))
        const running = await page.evaluate(s => document.querySelector(s).getAnimations({ subtree: true }).filter(a => a.playState === 'running').length, CARD(3))
        L = await log(page)
        const done3 = (L.find(e => e.what === 3 && e.attr === 'data-done') || {}).t
        check(tag, `the social card finishes within 3.5s: its last keyframe ends at ${timing.endMs}ms (${timing.n} animations), none still running at 3.5s, data-done at ${done3 ? Math.round(done3 - go3) : '—'}ms`, timing.endMs <= 3500 && timing.n > 0 && running === 0 && done3 && Math.abs(done3 - go3 - timing.endMs) <= 60, { timing, running, done: done3 && done3 - go3 })
        // 2 · back up: each card skipped plays once it is in full view
        const back = []
        for (const i of [...above].reverse()) {
          if ((await states(page))[i] !== 'armed') continue   // a row-mate already played with it
          const s = await centreAt(page, CARD(i))
          // one at a time on screen: a card still playing in view (e.g. WhatsApp) and a row-mate before it go first — allow their lengths
          const ok = await page.waitForFunction(sel => document.querySelector(sel).dataset.state === 'go', CARD(i), { timeout: 8000 }).then(() => true, () => false)
          await page.waitForTimeout(600)
          back.push({ card: CARDS[i], rule: s.rule, played: ok })
        }
        const after = await states(page)
        check(tag, `scrolling back up, the skipped cards play in full view (${back.map(b => `${b.card} ${b.played ? 'played' : 'NOT played'}`).join(', ')}; now ${above.map(i => `${CARDS[i]} ${after[i]}`).join(', ')})`, back.length > 0 && back.every(b => b.played) && above.every(i => after[i] === 'go'), { back, after })
        note(tag, 'jump', { latencyMs: latency, rowLatencyMs: rowLatency, socialAfterRowStartMs: after0, rule: j.rule, above: above.map(i => CARDS[i]), social: { ...timing, doneMs: done3 && Math.round(done3 - go3) }, back })
        await close() }

      // ── 3 + 6 (no signal) · a fast flick past No signal (~60ms in full view) does not start it; it plays when it is properly in view ──
      { const { page, close } = await open(PREVIEW, w, h)
        await armCards(page)
        const flick = await page.evaluate(async sel => {
          const el = document.querySelector(sel), r = el.getBoundingClientRect(), sec = document.querySelector('section[data-what-it-does]')
          window.scrollTo(0, r.top + scrollY - (innerHeight - r.height) / 2)
          const t0 = performance.now(), rule = window.__shown(el)
          await new Promise(res => setTimeout(res, 60))
          window.scrollTo(0, sec.getBoundingClientRect().bottom + scrollY + 300)
          return { inViewMs: Math.round(performance.now() - t0), rule, after: window.__shown(el) }
        }, CARD(5))
        await page.waitForTimeout(1000)
        const st = (await states(page))[5]
        check(tag, `a fast flick past No signal (in full view ${flick.inViewMs}ms, rule ${flick.rule.meets ? 'met' : 'not met'} there, then away) does not start it: ${st}`, flick.rule.meets && !flick.after.meets && flick.inViewMs < HOLD_MS && st === 'armed', flick)
        const s = await centreAt(page, CARD(5))
        await page.waitForFunction(sel => document.querySelector(sel).dataset.state === 'go', CARD(5), { timeout: 5000 }).catch(() => {})
        const timing = await page.evaluate(sel => { const a = document.querySelector(sel).getAnimations({ subtree: true }); return { n: a.length, endMs: Math.round(Math.max(0, ...a.map(x => x.effect.getComputedTiming().endTime))), pulses: a.filter(x => x.animationName === 'pulse' || /pulse/.test(x.animationName || '')).map(x => x.effect.getComputedTiming().iterations) } }, CARD(5))
        const L0 = await log(page), go5 = goAt(L0, 5)
        await page.waitForTimeout(Math.max(0, 3000 - (await page.evaluate(() => performance.now())) + (go5 ?? 0)))
        const running = await page.evaluate(sel => document.querySelector(sel).getAnimations({ subtree: true }).filter(a => a.playState === 'running').length, CARD(5))
        const L = await log(page), done5 = (L.find(e => e.what === 5 && e.attr === 'data-done') || {}).t
        check(tag, `then in full view it plays (${Math.round(go5 - s.t)}ms after the scroll) and finishes within 3.0s: last keyframe ${timing.endMs}ms, the dot pulses ${timing.pulses.join('/')}×, none running at 3.0s, data-done at ${done5 ? Math.round(done5 - go5) : '—'}ms`, go5 && go5 - s.t <= 300 && timing.endMs <= 3000 && timing.pulses.length === 1 && timing.pulses[0] === 2 && running === 0 && done5 && Math.abs(done5 - go5 - timing.endMs) <= 60, { s, timing, running, done: done5 && done5 - go5 })
        note(tag, 'flick', { ...flick, state: st, noSignal: { ...timing, doneMs: done5 && Math.round(done5 - go5) } })
        await close() }

      // ── 4 · [1440] the middle row plays one at a time, in reading order, each ≤ 100ms after the one before ends (landing-sections-sequence-1) ──
      if (w === 1440) {
        const { page, close } = await open(PREVIEW, w, h)
        await armCards(page)
        const s = await centreAt(page, CARD(3))
        await page.waitForTimeout(6000)
        const L = await log(page), t = [2, 3, 4].map(i => goAt(L, i))
        const gaps = [Math.round(t[1] - t[0] - CARD_MS[2]), Math.round(t[2] - t[1] - CARD_MS[3])]   // after the one before ENDED
        const st = await states(page)
        check(tag, `the middle row one at a time: devices, then social ${gaps[0]}ms after devices ended, then WhatsApp ${gaps[1]}ms after social ended (≤ 100), devices ${Math.round(t[0] - s.t)}ms after the scroll; row 1 untouched (${st[0]}, ${st[1]})`, t.every(Boolean) && gaps.every(g => g >= -5 && g <= 100) && t[0] - s.t <= 300 && st[0] === 'armed' && st[1] === 'armed', { t, gaps, st })
        note(tag, 'sequence', { afterEndedMs: gaps, firstAfterScrollMs: Math.round(t[0] - s.t) })
        const p = path.join(OUT, `row2-sequence-1440-${engine}.png`); await page.screenshot({ path: p }); console.log('    ' + path.relative(REPO, p))
        await close()
      }

      // ── 5 · the chalkboard: not at 80% of its stage visible (held 700ms); within 300ms of reaching ≥ 90% ──
      { const { page, close } = await open(PREVIEW, w, h)
        const armed = await page.waitForFunction(() => document.querySelector('section[data-hg-section="chalkboard"]')?.dataset.phase === 'armed', null, { timeout: 30000 }).then(() => true, () => false)
        const at = frac => page.evaluate(frac => {
          const st = document.querySelector('section[data-hg-section="chalkboard"] [data-stage]'), r = st.getBoundingClientRect()
          window.scrollTo(0, r.top + scrollY - innerHeight + r.height * frac)
          return { t: performance.now(), rule: window.__shown(st) }
        }, frac)
        const a80 = await at(0.8); await page.waitForTimeout(700)
        const phase80 = await page.evaluate(() => document.querySelector('section[data-hg-section="chalkboard"]').dataset.phase)
        const a95 = await at(0.95)
        await page.waitForFunction(() => document.querySelector('section[data-hg-section="chalkboard"]').dataset.phase === 'go', null, { timeout: 5000 }).catch(() => {})
        const L = await log(page), go = (L.find(e => e.what === 'chalkboard' && e.value === 'go') || {}).t
        const latency = go !== undefined ? Math.round(go - a95.t) : null
        check(tag, `the chalkboard: armed on approach; at ${Math.round(a80.rule.shown * 100)}% of its stage visible (700ms) still "${phase80}"; at ${Math.round(a95.rule.shown * 100)}% it starts ${latency}ms later (≤ 300ms)`, armed && !a80.rule.meets && phase80 === 'armed' && a95.rule.meets && latency !== null && latency >= HOLD_MS - 5 && latency <= 300, { armed, a80, phase80, a95, latency })
        note(tag, 'chalkboard', { at80: a80.rule, phaseAt80: phase80, at95: a95.rule, latencyMs: latency })
        await close() }
    }

    // ── 7 · [390] the phone chalkboard: the mockup's sizes, the fit, no change when Caveat arrives ──
    { const { page, close } = await open(PREVIEW, 390, 664)
      await page.evaluate(() => document.querySelector('section[data-hg-section="chalkboard"] [data-stage]').scrollIntoView({ block: 'center' }))
      await page.waitForFunction(() => document.querySelector('section[data-hg-section="chalkboard"]').dataset.chalk === '1', null, { timeout: 15000 }).catch(() => {})
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(4600)   // the animation over: the menu side
      const m = await page.evaluate(() => {
        const sec = document.querySelector('section[data-hg-section="chalkboard"]'), q = s => sec.querySelector(s), cs = el => getComputedStyle(el), r = el => el.getBoundingClientRect()
        const stage = q('[data-stage]'), frame = q('[class*="frame"]'), board = frame.firstElementChild, title = q('[class*="boardTitle"]'), line = q('[class*="underline"]')
        const list = q('[class*="boardList"]'), li = list.firstElementChild, card = q('[class*="card"]:not([class*="Face"])'), head = q('[class*="cardTitle"]')
        const row = q('[class*="cardList"] li'), order = q('[class*="orderBtn"]'), cam = q('[class*="camera"]:not(svg)'), btn = q('[class*="uploadBtnSlot"] button')
        const sr = r(stage), px = v => Math.round(parseFloat(v) * 100) / 100
        return {
          stage: [sr.width, sr.height], stageMarginTop: px(cs(stage).marginTop), buttonSlotMarginTop: px(cs(q('[class*="upload"]')).marginTop),
          framePadding: px(cs(frame).paddingTop), boardPadding: [px(cs(board).paddingTop), px(cs(board).paddingLeft)],
          menu: { size: px(cs(title).fontSize), weight: +cs(title).fontWeight, caveat: /caveat/i.test(cs(title).fontFamily) }, underline: line.offsetWidth,   // (its layout width: the 1° tilt widens its bounding box)
          dishes: { size: px(cs(li).fontSize), lineHeight: px(cs(li).lineHeight), gap: px(cs(list).rowGap), caveat: /caveat/i.test(cs(li).fontFamily) },
          card: { padding: px(cs(card).paddingTop), gap: px(cs(card).rowGap), headMarginBottom: px(cs(head).marginBottom), rowH: px(r(row).height), rowFont: px(cs(row).fontSize) },
          order: { h: px(r(order).height), size: px(cs(order).fontSize), weight: +cs(order).fontWeight },
          camera: { w: px(r(cam).width), h: px(r(cam).height), left: Math.round(r(cam).left - sr.left), top: Math.round(r(cam).top - sr.top) },
          chooseW: Math.round(r(btn).width), stack: Math.round(sr.bottom - r(q('[class*="eyebrow"]')).top), visible: window.__shown(stage), vh: (window.visualViewport || {}).height || innerHeight,
        }
      })
      const want = { stage: [280, 370], stageMarginTop: 40,   // landing-sections-design-2
        buttonSlotMarginTop: 22, framePadding: 14, boardPadding: [18, 22], menu: { size: 36, weight: 700, caveat: true }, underline: 120,
        dishes: { size: 24, lineHeight: 29, gap: 3, caveat: true }, card: { padding: 18, gap: 6, headMarginBottom: 4, rowH: 36, rowFont: 16 }, order: { h: 46, size: 19, weight: 700 }, camera: { w: 72, h: 55, left: -10, top: -36 } }
      const diff = Object.keys(want).filter(k => JSON.stringify(m[k]) !== JSON.stringify(want[k]))
      check(`${engine} 390`, `the phone chalkboard's computed sizes are the mockup's (stage ${m.stage.join(' × ')}, MENU ${m.menu.size}px/${m.menu.weight}, dishes ${m.dishes.size}/${m.dishes.lineHeight}px gap ${m.dishes.gap}, rows ${m.card.rowH}px, Place order ${m.order.h}px ${m.order.size}px/${m.order.weight}, camera ${m.camera.w} × ${m.camera.h} at ${m.camera.left}/${m.camera.top})${diff.length ? ` — differs: ${diff.join(', ')}` : ''}`, diff.length === 0, { got: m, want })
      check(`${engine} 390`, `the whole ${m.stage.join(' × ')} flip card fits the ${390} × ${m.vh} viewport and is fully visible centred (${JSON.stringify(m.visible)}); measurement: eyebrow to the bottom of the card ${m.stack}px`, m.stage[1] <= m.vh && m.visible.meets && m.visible.shown === 1, m)
      note(`${engine} 390`, 'phone sizes', m)
      const p = path.join(OUT, `phone-chalkboard-390x664-${engine}.png`); await page.screenshot({ path: p }); console.log('    ' + path.relative(REPO, p))
      await close() }
    { const fresh = await pw[engine].launch()
      const { page, close } = await open(CHALK_BELOW, 390, 664, { browser: fresh })
      const geo = () => page.evaluate(() => {
        const sec = document.querySelector('section[data-phase]'), st = sec.querySelector('[data-stage]'), base = st.getBoundingClientRect().top, r = el => el.getBoundingClientRect()
        const rel = el => [Math.round((r(el).top - base) * 100) / 100, Math.round(r(el).height * 100) / 100]
        return { chalk: sec.dataset.chalk, stage: rel(st), frame: rel(sec.querySelector('[class*="frame"]')), title: rel(sec.querySelector('[class*="boardTitle"]')), dishes: [...sec.querySelector('[class*="boardList"]').children].map(rel), card: rel(sec.querySelector('[class*="card"]:not([class*="Face"])')) }
      })
      const before = await geo()
      await page.evaluate(() => { const s = document.querySelector('section[data-phase]'); window.scrollTo(0, s.getBoundingClientRect().top + scrollY - innerHeight - 600) })
      await page.waitForFunction(() => document.querySelector('section[data-phase]').dataset.chalk === '1', null, { timeout: 15000 }).catch(() => {})
      let loaded = false
      for (let k = 0; k < 100 && !loaded; k++) { loaded = await page.evaluate(() => [...document.fonts].some(f => /caveat/i.test(f.family) && f.status === 'loaded')); if (!loaded) await page.waitForTimeout(100) }
      await page.waitForTimeout(300)
      const after = await geo()
      const same = JSON.stringify({ ...before, chalk: 0 }) === JSON.stringify({ ...after, chalk: 0 })
      check(`${engine} 390`, `Caveat arriving moves nothing in the phone chalkboard (body font → Caveat: stage, frame, MENU, all 6 dish lines, the card — positions and heights)`, before.chalk === '0' && after.chalk === '1' && loaded && same, { before, after, loaded })
      await close(); await fresh.close() }

    // ── 8 · CLS scrolling the whole preview (Chromium; WebKit has no Layout Instability API) ──
    for (const [w, h] of [[390, 664], [1440, 1000]]) {
      const { page, close } = await open(PREVIEW, w, h, { init: () => { window.__cls = { supported: false, value: 0, shifts: [] }; try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__cls.value += e.value; window.__cls.shifts.push({ v: +e.value.toFixed(4), at: Math.round(e.startTime) }) } }).observe({ type: 'layout-shift', buffered: true }); window.__cls.supported = true } catch {} } })
      await page.evaluate(async () => { for (let y = 0; y <= document.documentElement.scrollHeight; y += 150) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)) } })
      await page.waitForTimeout(4500)
      await page.evaluate(async () => { for (let y = document.documentElement.scrollHeight; y >= 0; y -= 300) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)) } })
      await page.waitForTimeout(1000)
      const cls = await page.evaluate(() => window.__cls)
      if (cls.supported) check(`${engine} ${w}`, `CLS ${cls.value.toFixed(4)} scrolling the whole preview top to bottom and back (the animations playing)`, cls.value === 0, cls)
      else check(`${engine} ${w}`, `layout-shift entries not supported in ${engine} — CLS not measured here (Chromium measures it)`, engine === 'webkit', cls)
      note(`${engine} ${w}`, 'cls', cls.supported ? cls.value : 'n/a')
      await close()
    }
    await browser.close()
  }
  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ base: BASE, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nlanding-sections-timing-1: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
