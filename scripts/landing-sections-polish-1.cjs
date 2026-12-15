#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-sections-polish-1.cjs — landing-sections-polish-1 (8 December 2026, docs/landing-sections-polish-1-report.md)
// The slower time slots, and the capacity boxes / words and "Ordering paused" matching the slots (components/public/landing/WhatItDoes.tsx,
// what-it-does.module.css: the one "slot size"). Run by hand: node scripts/landing-sections-polish-1.cjs  (BASE, default
// http://localhost:3000; it never starts a server). Chromium and WebKit, on /dev/what-it-does and /dev/landing-preview.
//
// Writes docs/landing-sections-polish-1/checks.json and screenshots (a re-run overwrites). FAILS (exit 1) when:
//   1 · the slots don't pop in at 0 / 450 / 900 / 1350ms (0.5s each), 12:45 isn't already struck as it appears, the selection doesn't move
//       at 2.4s, the final state changed, or the card's last keyframe / data-done disagree with CARD_MS[0] = 2850;
//   2 · at 320, 360, 390, 760, 1200, 1440: a capacity box's height, width, border, radius or font differs from a time slot's (the first,
//       12:15 — the box is sized from its text), "Ordering paused"'s height, border, radius or font differs, the capacity words aren't the
//       slot text size, the gap between them isn't the slot gap, or the counters don't land on 4 and 10;
//   3 · anything in the capacity line moves while the digits roll (1440, 390; and Chromium's layout-shift entries stay at 0);
//   4 · [1440] row 1 isn't one at a time: capacity must start ≤ 100ms after times ends.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/landing-sections-polish-1')
const BASE = process.env.BASE || 'http://localhost:3000'
const WID = `${BASE}/dev/what-it-does`, PREVIEW = `${BASE}/dev/landing-preview`
fs.mkdirSync(OUT, { recursive: true })
const TIMES_MS = 2850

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

;(async () => {
  try { for (const u of [WID, PREVIEW]) { const s = await get(u); if (s !== 200) throw new Error(`${u} → ${s}`) } } catch (e) {
    console.error(`🔴 the dev server at ${BASE} is not answering (${e.message}) — start it and run again`); process.exit(2)
  }
  const pw = require('playwright')
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    const open = async (url, w, h, reducedMotion = 'reduce', init) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion })
      const page = await ctx.newPage()
      if (init) await page.addInitScript(init)
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      await page.addStyleTag({ content: 'nextjs-portal{display:none!important} [data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}' })
      return { page, close: () => ctx.close() }
    }

    // ── 2 · the boxes, the words and "Ordering paused" against a slot, at every width (final state) ──
    for (const w of [320, 360, 390, 760, 1200, 1440]) {
      const { page, close } = await open(WID, w, 1000)
      await page.evaluate(() => document.querySelector('[data-card="1"]').scrollIntoView({ block: 'center' })); await page.waitForTimeout(400)
      const m = await page.evaluate(() => {
        const px = v => Math.round(parseFloat(v) * 100) / 100
        const look = el => { const c = getComputedStyle(el), r = el.getBoundingClientRect(); return { h: px(r.height), w: px(r.width), border: `${c.borderTopWidth} ${c.borderTopStyle} ${c.borderTopColor}`, radius: c.borderTopLeftRadius, font: `${px(c.fontSize)} ${c.fontWeight}` } }
        const slot = document.querySelector('[data-slot="0"]'), boxes = [...document.querySelectorAll('[data-part^="roll"]')].map(r => r.parentElement), line = boxes[0].parentElement
        const words = [...line.children].filter(e => !boxes.includes(e)).map(e => px(getComputedStyle(e).fontSize))
        const visibleDigit = bx => { const br = bx.getBoundingClientRect(); return [...bx.querySelectorAll('[data-part^="roll"] > span')].find(s => { const r = s.getBoundingClientRect(); const mid = (r.top + r.bottom) / 2; return mid > br.top && mid < br.bottom })?.textContent }
        return { slot: look(slot), boxes: boxes.map(look), paused: look(document.querySelector('[data-part="paused"]')), words, slotGap: px(getComputedStyle(slot.parentElement).columnGap), lineGap: px(getComputedStyle(line).columnGap), digits: boxes.map(visibleDigit) }
      })
      const tag = `${engine} ${w}`, same = (a, b, keys) => keys.every(k => a[k] === b[k])
      check(tag, `capacity boxes = a time slot: ${m.boxes.map(b => `${b.w} × ${b.h}`).join(', ')} vs ${m.slot.w} × ${m.slot.h}; border ${m.boxes[0].border}, radius ${m.boxes[0].radius}, font ${m.boxes[0].font} (slot ${m.slot.font})`, m.boxes.every(b => same(b, m.slot, ['h', 'w', 'border', 'radius', 'font'])), m)
      check(tag, `"Ordering paused" = a slot's height, border, radius and font (${m.paused.h}px, ${m.paused.radius}, ${m.paused.font})`, same(m.paused, m.slot, ['h', 'border', 'radius', 'font']), { paused: m.paused, slot: m.slot })
      check(tag, `capacity words at the slot text size (${m.words.join(', ')}px = ${m.slot.font.split(' ')[0]}), the slot gap between them (${m.lineGap}px = ${m.slotGap}px); the counters show ${m.digits.join(' and ')}`, m.words.every(f => String(f) === m.slot.font.split(' ')[0]) && m.lineGap === m.slotGap && m.digits.join() === '4,10', m)
      note(tag, 'sizes', m)
      const p = path.join(OUT, `capacity-${w}-${engine}.png`); await page.locator('[data-card="1"]').screenshot({ path: p }); console.log('    ' + path.relative(REPO, p))
      await close()
    }

    // ── 1 + 4 · the slot sequence; row 1 one at a time (1440, on the landing preview) ──
    { const init = () => { window.__go = {}; window.__done = {}; new MutationObserver(ms => { for (const m of ms) { const c = m.target.dataset.card; if (c === undefined) continue; if (m.attributeName === 'data-state' && m.target.dataset.state === 'go') window.__go[c] ??= performance.now(); if (m.attributeName === 'data-done') window.__done[c] ??= performance.now() } }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state', 'data-done'] }) }
      const { page, close } = await open(PREVIEW, 1440, 1000, 'no-preference', init)
      await page.evaluate(() => { const s = document.querySelector('section[data-what-it-does]'); window.scrollTo(0, s.getBoundingClientRect().top + scrollY - innerHeight - 200) })
      await page.waitForFunction(() => document.querySelector('[data-card="0"]').dataset.state === 'armed', null, { timeout: 30000 }).catch(() => {})
      await page.evaluate(() => { const a = document.querySelector('[data-card="0"]').getBoundingClientRect(); window.scrollTo(0, a.top + scrollY - (innerHeight - a.height) / 2) })
      await page.waitForFunction(() => document.querySelector('[data-card="0"]').dataset.state === 'go', null, { timeout: 5000 }).catch(() => {})
      const seq = await page.evaluate(() => {
        const name = a => a.animationName.replace(/^.*__/, '')
        const slots = [...document.querySelectorAll('[data-slot]')]
        const pop = slots.map(s => { const a = s.getAnimations().find(x => name(x) === 'pillIn'); return a ? [Math.round(a.effect.getTiming().delay), Math.round(a.effect.getTiming().duration)] : null })
        const others = slots.map(s => s.getAnimations().filter(x => name(x) !== 'pillIn').map(x => `${name(x)}@${Math.round(x.effect.getTiming().delay)}`))
        const strike = document.querySelector('[data-part="strike"]'), m = /matrix\(([^)]+)\)/.exec(getComputedStyle(strike).transform)
        const struck = getComputedStyle(slots[2]).color === 'rgb(156, 163, 175)' && (m ? +m[1].split(',')[0] : 1) === 1 && strike.getAnimations().length === 0
        const end = Math.round(Math.max(...document.querySelector('[data-card="0"]').getAnimations({ subtree: true }).map(a => a.effect.getComputedTiming().endTime)))
        return { pop, others, struck, end }
      })
      check(`${engine} 1440`, `slots pop in at ${seq.pop.map(p => p && p[0]).join(' / ')}ms, ${seq.pop[0] && seq.pop[0][1]}ms each; 12:45 already struck, no grey or strike step (${seq.struck}); then ${seq.others.flat().join(', ')}; the card's last keyframe ends at ${seq.end}ms (CARD_MS ${TIMES_MS})`,
        JSON.stringify(seq.pop) === JSON.stringify([[0, 500], [450, 500], [900, 500], [1350, 500]]) && seq.struck && seq.others[0].join() === 'deselect@2400' && seq.others[1].join() === 'select@2400' && seq.others[2].length === 0 && seq.others[3].length === 0 && seq.end === TIMES_MS, seq)
      await page.waitForTimeout(TIMES_MS + 700)
      const r = await page.evaluate(() => {
        const p = n => getComputedStyle(document.querySelector(`[data-slot="${n}"]`))
        return { go: window.__go, done: window.__done, final: { shown: [0, 1, 2, 3].map(n => +p(n).opacity), selected: p(1).borderColor === 'rgb(242, 107, 29)' && p(0).borderColor !== 'rgb(242, 107, 29)', full: p(2).color === 'rgb(156, 163, 175)' } }
      })
      const doneAfter = Math.round(r.done[0] - r.go[0]), capAfter = Math.round(r.go[1] - (r.go[0] + TIMES_MS))
      check(`${engine} 1440`, `final state unchanged (all four shown, 12:30 selected, 12:45 full); data-done ${doneAfter}ms after the start (${TIMES_MS})`, r.final.shown.every(o => o === 1) && r.final.selected && r.final.full && Math.abs(doneAfter - TIMES_MS) <= 60, r)
      check(`${engine} 1440`, `row 1 one at a time: capacity starts ${capAfter}ms after times ended (≤ 100)`, capAfter >= -5 && capAfter <= 100, r)
      note(`${engine} 1440`, 'times', { ...seq, doneAfterMs: doneAfter, capacityAfterTimesEndedMs: capAfter })
      await close() }

    // ── 3 · nothing in the capacity line moves while the digits roll ──
    for (const [w, h] of [[1440, 1000], [390, 900]]) {
      const init = () => { window.__cls = { supported: false, value: 0 }; try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls.value += e.value }).observe({ type: 'layout-shift', buffered: true }); window.__cls.supported = true } catch {} }
      const { page, close } = await open(`${WID}?below=1`, w, h, 'no-preference', init)
      const geo = () => page.evaluate(() => [...document.querySelector('[data-part="rollA"]').parentElement.parentElement.children].map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left * 10) / 10, Math.round(r.top * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10] }))
      await page.evaluate(() => { const s = document.querySelector('section[data-what-it-does]'); window.scrollTo(0, s.getBoundingClientRect().top + scrollY - innerHeight - 200) })
      await page.waitForFunction(() => document.querySelector('[data-card="1"]').dataset.state === 'armed', null, { timeout: 30000 }).catch(() => {})
      await page.evaluate(() => { const c = document.querySelector('[data-card="1"]').getBoundingClientRect(); window.scrollTo(0, c.top + scrollY - (innerHeight - c.height) / 2) })
      await page.waitForTimeout(200)
      const before = await geo(), cls0 = await page.evaluate(() => window.__cls.value)
      await page.waitForFunction(() => document.querySelector('[data-card="1"]').dataset.state === 'go', null, { timeout: 8000 }).catch(() => {})
      await page.waitForTimeout(1000)
      const mid = await geo()
      await page.waitForFunction(() => document.querySelector('[data-card="1"]').dataset.done === '1', null, { timeout: 8000 }).catch(() => {})
      const after = await geo(), cls = await page.evaluate(() => window.__cls)
      const still = JSON.stringify(before) === JSON.stringify(mid) && JSON.stringify(mid) === JSON.stringify(after)
      check(`${engine} ${w}`, `the capacity line doesn't move while the digits roll (boxes and words: same place and size before, mid-roll and after)${cls.supported ? `; layout shift during it ${(cls.value - cls0).toFixed(4)}` : ''}`, still && (!cls.supported || cls.value - cls0 === 0), { before, mid, after, cls })
      await close()
    }
    await browser.close()
  }
  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ base: BASE, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nlanding-sections-polish-1: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
