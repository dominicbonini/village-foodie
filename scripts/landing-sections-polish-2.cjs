#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-sections-polish-2.cjs — landing-sections-polish-2 (8 December 2026, docs/landing-sections-polish-2-report.md)
// The collection-times START STATE: 12:15 pops in selected, 12:30 plain, 12:45 greyed and struck, 13:00 plain; at 2.4s the highlight moves
// (12:15 plain, 12:30 selected with its bounce) — and 12:30 never shows the selected style before 2.4s. Run by hand:
// node scripts/landing-sections-polish-2.cjs  (BASE, default http://localhost:3000; it never starts a server). Chromium and WebKit, 390 and
// 1440, on /dev/what-it-does?below=1.
//
// Writes docs/landing-sections-polish-2/ (frames + checks.json; a re-run overwrites). FAILS (exit 1) when:
//   1 · a frame at 0.2, 1.0, 2.0, 2.6 or 3.0s (the card's own animations seeked to that moment) is not as it should be (below);
//   2 · in a live play-through, sampled every animation frame: 12:30 shows the selected border before 2.4s, 12:15 loses it before 2.4s,
//       or either changes colour more than once (a flash);
//   3 · the final state differs (12:30 selected, 12:15 plain, 12:45 struck, all four shown);
//   4 · scrolled away and back after it has played, the card plays again.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/landing-sections-polish-2')
const BASE = process.env.BASE || 'http://localhost:3000'
const URL_ = `${BASE}/dev/what-it-does?below=1`
fs.mkdirSync(OUT, { recursive: true })
const ORANGE = 'rgb(242, 107, 29)', LINE = 'rgb(229, 231, 235)', GREY_TEXT = 'rgb(156, 163, 175)'

const results = {}, evidence = {}
let failed = 0
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${scope}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 700)}` : ''}`)
}
const get = url => new Promise((resolve, reject) => {
  const req = http.get(url, { timeout: 180000 }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)) })
  req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout')))
})

// What each frame must show: opacity of each slot (0 hidden, 1 shown, 'in' appearing), and whether 12:15 / 12:30 carry the selected border.
const FRAMES = [
  { t: 200, shown: ['in', 0, 0, 0], sel0: true, sel1: false, note: '12:15 popping in, already selected; the rest hidden' },
  { t: 1000, shown: [1, 1, 'in', 0], sel0: true, sel1: false, note: '12:15 selected, 12:30 plain, 12:45 popping in greyed and struck, 13:00 hidden' },
  { t: 2000, shown: [1, 1, 1, 1], sel0: true, sel1: false, note: 'all four in: 12:15 selected, 12:30 plain, 12:45 struck, 13:00 plain' },
  { t: 2600, shown: [1, 1, 1, 1], moving: true, note: 'the highlight moving: 12:15 fading to plain, 12:30 turning orange and bouncing' },
  { t: 3000, shown: [1, 1, 1, 1], sel0: false, sel1: true, note: 'final: 12:30 selected, 12:15 plain, 12:45 struck' },
]

;(async () => {
  try { const s = await get(URL_); if (s !== 200) throw new Error(`status ${s}`) } catch (e) {
    console.error(`🔴 the dev server at ${BASE} is not answering /dev/what-it-does (${e.message}) — start it and run again`); process.exit(2)
  }
  const pw = require('playwright')
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    for (const [w, h] of [[390, 844], [1440, 1000]]) {
      const tag = `${engine} ${w}`
      const open = async () => {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'no-preference' })
        const page = await ctx.newPage()
        await page.goto(URL_, { waitUntil: 'networkidle', timeout: 240000 })
        await page.addStyleTag({ content: 'nextjs-portal{display:none!important} html{scroll-behavior:auto!important}' })
        await page.evaluate(() => { const s = document.querySelector('section[data-what-it-does]'); window.scrollTo(0, s.getBoundingClientRect().top + scrollY - innerHeight - 200) })
        await page.waitForFunction(() => document.querySelector('[data-card="0"]').dataset.state === 'armed', null, { timeout: 30000 }).catch(() => {})
        return { page, close: () => ctx.close() }
      }
      const slotsNow = page => page.evaluate(() => {
        const slots = [...document.querySelectorAll('[data-slot]')], strike = document.querySelector('[data-part="strike"]')
        const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(strike).transform), t1 = /matrix\(([^)]+)\)/.exec(getComputedStyle(slots[1]).transform)
        return { op: slots.map(s => +(+getComputedStyle(s).opacity).toFixed(3)), border: slots.map(s => getComputedStyle(s).borderTopColor), color: slots.map(s => getComputedStyle(s).color), strike: m ? +m[1].split(',')[0] : 1, scale1: t1 ? +(+t1[1].split(',')[0]).toFixed(3) : 1 }
      })

      // ── 1 · frames: play it, then seek the card's own animations to each moment ──
      { const { page, close } = await open()
        await page.evaluate(() => document.querySelector('[data-card="0"]').scrollIntoView({ block: 'center' }))
        await page.waitForFunction(() => document.querySelector('[data-card="0"]').dataset.state === 'go', null, { timeout: 8000 }).catch(() => {})
        for (const f of FRAMES) {
          await page.evaluate(t => { for (const a of document.querySelector('[data-card="0"]').getAnimations({ subtree: true })) { a.pause(); a.currentTime = t } }, f.t)
          const s = await slotsNow(page)
          const shownOk = f.shown.every((x, i) => (x === 'in' ? s.op[i] > 0 && s.op[i] < 1 : s.op[i] === x))
          const sel = i => s.border[i] === ORANGE
          const fullOk = s.color[2] === GREY_TEXT && s.strike === 1   // 12:45 greyed and struck whenever it is there
          let ok = shownOk && fullOk && s.border[3] === LINE
          if (f.moving) ok = ok && s.border[0] !== ORANGE && s.border[0] !== LINE && s.border[1] !== ORANGE && s.border[1] !== LINE && s.scale1 > 1
          else ok = ok && sel(0) === f.sel0 && sel(1) === f.sel1 && s.border[f.sel0 ? 1 : 0] === LINE
          check(tag, `frame ${f.t / 1000}s — ${f.note}: opacity ${s.op.join(' / ')}; borders ${s.border.map(b => (b === ORANGE ? 'orange' : b === LINE ? 'plain' : 'between')).join(' / ')}${f.moving ? `; 12:30 scale ${s.scale1}` : ''}; 12:45 struck ${fullOk}`, ok, s)
          const p = path.join(OUT, `frame-${String(f.t).padStart(4, '0')}-${w}-${engine}.png`); await page.locator('[data-card="0"]').screenshot({ path: p }); console.log('    ' + path.relative(REPO, p))
        }
        await close() }

      // ── 2 + 3 + 4 · a live play-through, sampled every frame; the final state; no replay on re-entry ──
      { const { page, close } = await open()
        await page.evaluate(() => {
          window.__samples = []
          const card = document.querySelector('[data-card="0"]'), slots = [...document.querySelectorAll('[data-slot]')]
          let t0 = null
          const tick = () => {
            if (card.dataset.state === 'go') { t0 ??= performance.now(); window.__samples.push({ t: Math.round(performance.now() - t0), b0: getComputedStyle(slots[0]).borderTopColor, b1: getComputedStyle(slots[1]).borderTopColor }) }
            if (t0 === null || performance.now() - t0 < 3300) requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
          card.scrollIntoView({ block: 'center' })
        })
        await page.waitForTimeout(4200)
        const S = await page.evaluate(() => window.__samples)
        const early = S.filter(x => x.t < 2390), late = S.filter(x => x.t > 2900)
        const sel1Early = early.filter(x => x.b1 === ORANGE).map(x => x.t), unsel0Early = early.filter(x => x.b0 !== ORANGE).map(x => x.t)
        // a flash = 12:30's border leaving "plain" more than once, or 12:15's leaving "orange" more than once
        const runs = (arr, k, from) => arr.reduce((n, x, i) => n + (i > 0 && arr[i - 1][k] === from && x[k] !== from ? 1 : 0), 0)
        const flips = { b1: runs(S, 'b1', LINE), b0: runs(S, 'b0', ORANGE) }
        check(tag, `live play-through (${S.length} frames to ${S.length ? S[S.length - 1].t : 0}ms): 12:30 never selected before 2.4s (${sel1Early.length} frames), 12:15 selected throughout until then (${unsel0Early.length} frames not); each changes once (12:30 ${flips.b1}, 12:15 ${flips.b0}); after 2.9s 12:30 selected, 12:15 plain`,
          S.length > 100 && sel1Early.length === 0 && unsel0Early.length === 0 && flips.b1 === 1 && flips.b0 === 1 && late.length > 0 && late.every(x => x.b1 === ORANGE && x.b0 === LINE), { sel1Early, unsel0Early, flips, first: S.slice(0, 3), around: S.filter(x => x.t > 2350 && x.t < 2900).slice(0, 12) })
        const fin = await slotsNow(page)
        check(tag, `final state unchanged: all four shown (${fin.op.join(' / ')}), 12:30 selected, 12:15 plain, 12:45 greyed and struck`, fin.op.every(o => o === 1) && fin.border[1] === ORANGE && fin.border[0] === LINE && fin.color[2] === GREY_TEXT && fin.strike === 1, fin)
        // away and back: nothing plays again
        await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(600)
        await page.evaluate(() => document.querySelector('[data-card="0"]').scrollIntoView({ block: 'center' })); await page.waitForTimeout(800)
        const again = await page.evaluate(() => { const c = document.querySelector('[data-card="0"]'); return { state: c.dataset.state, seq: c.dataset.seq, running: c.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length } })
        const fin2 = await slotsNow(page)
        check(tag, `scrolled away and back: it does not play again (state ${again.state}, ${again.seq}, ${again.running} running) and still shows the final state`, again.seq === 'done' && again.running === 0 && fin2.op.every(o => o === 1) && fin2.border[1] === ORANGE, { again, fin2 })
        ;(evidence[tag] ||= {}).live = { frames: S.length, flips, around: S.filter(x => x.t > 2350 && x.t < 2900).map(x => [x.t, x.b0 === ORANGE ? 'o' : x.b0 === LINE ? 'p' : 'm', x.b1 === ORANGE ? 'o' : x.b1 === LINE ? 'p' : 'm']) }
        await close() }
    }
    await browser.close()
  }
  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ base: BASE, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nlanding-sections-polish-2: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
