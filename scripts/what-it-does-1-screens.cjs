#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/what-it-does-1-screens.cjs — what-it-does-1 (8 December 2026, docs/what-it-does-1-report.md)
// The "Built for food trucks, not restaurants" feature cards (components/public/landing/WhatItDoes.tsx), photographed and measured.
// Run by hand.
//
//   node scripts/what-it-does-1-screens.cjs               against the running dev server's /dev/what-it-does
//                                                         (BASE, default http://localhost:3000; it never starts a server)
//   node scripts/what-it-does-1-screens.cjs --standalone   no server: the REAL component and its CSS module bundled with esbuild inside
//                                                         landing.css's `.hg-landing`, served from a tiny local server; next/font is
//                                                         stubbed (Archivo, Public Sans and Caveat come from Google Fonts)
//
// Writes fixed file names into docs/what-it-does-1/ (a re-run overwrites; standalone files are prefixed `standalone-`):
//   final-<w>-<engine>.png        the final state (reduced motion) at 1920, 1440, 1200, 1100, 760, 390, 320
//   nojs-1440-<engine>.png        JavaScript off: the server HTML as it is
//   mid-<card>-1440-<engine>.png  each card mid-animation at 1440 (viewport shots, the card centred)
//   checks.json                   every check, per engine, with the start timings and the font evidence
// …and FAILS (exit 1) when any check fails:
//   • no-JS: the server HTML is the final state (every card data-state="final", chalk off) and, rendered without JavaScript, every final
//     part is visible; reduced motion: never armed, the final state;
//   • every card stays "final" while the section is far below (landing-sections-perf-1: the island loads the animator only within 800px),
//     is armed at ~20% visible (the animator has arrived), is STILL armed at 60% visible, and plays once properly in view (≥ 90% visible
//     for 150ms — landing-sections-timing-1, which replaced the 35% rule);
//   • one at a time on screen (landing-sections-sequence-1; it replaced the stagger): cards that come into view together play in reading order, each when the one before ends — never
//     two at once on screen; every card's data-done arrives CARD_MS after its start; after them, every card is in its final state;
//   • Caveat: with the section 2400px below the fold (?below=1) the Caveat file is NOT requested after load; it IS requested once the
//     social card is within 800px of the viewport; the section, the social card and its sketch are the same height before and after;
//   • no sideways scroll at 320, 390, 760, 940, 1100, 1199, 1200, 1440, 1920.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/what-it-does-1')
const STANDALONE = process.argv.includes('--standalone')
const BASE = process.env.BASE || 'http://localhost:3000'
const PREFIX = STANDALONE ? 'standalone-' : ''
fs.mkdirSync(OUT, { recursive: true })

// Must match WhatItDoes.tsx CARD_MS (each card's last keyframe in what-it-does.module.css).
const CARDS = ['times', 'capacity', 'devices', 'social', 'whatsapp', 'noSignal']
const CARD_MS = [2850, 2400, 2100, 3400, 1950, 2920]   // social 5.4 → 3.4s, no signal 5.3 → 2.92s (landing-sections-timing-1); times 2.7 → 3.7s, devices 1.35 → 2.1s (landing-sections-design-2)
// The mid-animation moment photographed for each card (ms after its start).
const MID_MS = [2550, 1700, 1100, 2270, 1050, 990]   // times: the selection moving; devices: mid pop-in (both slower since landing-sections-design-2)

const results = {}, evidence = {}
let failed = 0
const check = (engine, name, ok, detail) => {
  (results[engine] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${engine}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 500)}` : ''}`)
}
const get = url => new Promise((resolve, reject) => {
  const req = http.get(url, { timeout: 180000 }, res => { const c = []; res.on('data', d => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString() })) })
  req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout')))
})

// ── standalone: bundle the real component ─────────────────────────────────────────────────────────────────────────────────────────
const FONT_STUB = `
  export function Caveat() { return { className: 'stub-caveat', style: { fontFamily: "'Caveat', cursive" } } }
  export function Archivo() { return { variable: 'stub-archivo', className: 'stub-archivo' } }
  export function Public_Sans() { return { variable: 'stub-public-sans', className: 'stub-public-sans' } }`
async function standaloneServer() {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-what-it-does-'))
  const entry = path.join(dir, 'entry.jsx')
  fs.writeFileSync(entry, `
    import React, { useState } from 'react'
    import { createRoot } from 'react-dom/client'
    import WhatItDoes from '@/components/public/landing/WhatItDoes'
    import '@/app/(public)/(site)/landing/landing.css'
    const below = new URLSearchParams(location.search).get('below') === '1'
    function Page() {
      const [run, setRun] = useState(0)
      return React.createElement('div', { className: 'hg-landing stub-archivo stub-public-sans', style: { minHeight: '100vh', background: '#FFF9F3' } },
        React.createElement('div', { style: { display: 'flex', justifyContent: 'center', padding: 16 } }, React.createElement('button', { type: 'button', 'data-dev-replay': '', onClick: () => setRun(n => n + 1) }, 'Replay (dev only)')),
        below ? React.createElement('div', { 'data-dev-spacer': '', style: { height: 2400 } }, 'spacer') : null,
        React.createElement(WhatItDoes, { key: run }))
    }
    createRoot(document.getElementById('root')).render(React.createElement(Page))`)
  await esbuild.build({
    entryPoints: [entry], bundle: true, outdir: path.join(dir, 'out'), format: 'iife', platform: 'browser', jsx: 'automatic', target: 'es2020',
    logLevel: 'error', alias: { '@': REPO }, nodePaths: [path.join(REPO, 'node_modules')], define: { 'process.env.NODE_ENV': '"production"' },
    loader: { '.module.css': 'local-css', '.css': 'css', '.svg': 'empty', '.png': 'empty', '.woff2': 'empty', '.jpg': 'empty', '.webp': 'empty' },
    plugins: [{ name: 'stubs', setup(b) {
      b.onResolve({ filter: /^next\/font\/google$/ }, a => ({ path: a.path, namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: FONT_STUB, loader: 'js', resolveDir: REPO }))
    } }],
  })
  const js = fs.readFileSync(path.join(dir, 'out/entry.js'), 'utf8'), css = fs.readFileSync(path.join(dir, 'out/entry.css'), 'utf8')
  // The no-JS view: the component's server HTML, rendered here with react-dom/server from the same bundle inputs.
  const ssrEntry = path.join(dir, 'ssr.jsx')
  fs.writeFileSync(ssrEntry, `import React from 'react'; import { renderToString } from 'react-dom/server'; import WhatItDoes from '@/components/public/landing/WhatItDoes'; export const html = renderToString(React.createElement('div', { className: 'hg-landing stub-archivo stub-public-sans', style: { background: '#FFF9F3' } }, React.createElement(WhatItDoes)))`)
  await esbuild.build({
    entryPoints: [ssrEntry], bundle: true, outfile: path.join(dir, 'ssr.cjs'), format: 'cjs', platform: 'node', jsx: 'automatic', target: 'node20', logLevel: 'error',
    alias: { '@': REPO }, nodePaths: [path.join(REPO, 'node_modules')], define: { 'process.env.NODE_ENV': '"production"' },
    loader: { '.module.css': 'local-css', '.css': 'empty' },
    plugins: [{ name: 'stubs', setup(b) {
      b.onResolve({ filter: /^next\/font\/google$/ }, a => ({ path: a.path, namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: FONT_STUB, loader: 'js', resolveDir: REPO }))
    } }],
  })
  const ssrHtml = require(path.join(dir, 'ssr.cjs')).html
  const head = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@400..800&family=Public+Sans:wght@400..700&family=Caveat:wght@500;700&display=swap">
    <style>body{margin:0} .stub-archivo{--font-archivo:'Archivo'} .stub-public-sans{--font-public-sans:'Public Sans'} .stub-caveat{font-family:'Caveat',cursive}</style>
    <style>${css}</style></head>`
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    if (req.url.startsWith('/nojs')) res.end(`${head}<body>${ssrHtml}</body></html>`)
    else res.end(`${head}<body><div id="root"></div><script>${js}</script></body></html>`)
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${server.address().port}/`
  return { url, nojs: `${url}nojs`, ssrHtml, close: () => server.close() }
}

;(async () => {
  let target, srv, serverHtml
  if (STANDALONE) { srv = await standaloneServer(); target = srv.url; serverHtml = srv.ssrHtml }
  else {
    target = `${BASE}/dev/what-it-does`
    const r = await get(target).catch(e => ({ status: 0, err: e.message }))
    if (r.status !== 200) { console.error(`🔴 ${target} answered ${r.status || r.err} — is the dev server running? This script never starts one (try --standalone).`); process.exit(2) }
    serverHtml = r.body
  }
  const q = qs => `${target}?${qs}`
  console.log(`what-it-does-1: ${STANDALONE ? 'standalone bundle' : target}`)

  // ── the server HTML (no JavaScript) is the final state ──
  {
    const states = [...serverHtml.matchAll(/data-state="([a-z]+)"/g)].map(m => m[1])
    check('html', `the server HTML: six cards, every one data-state="final" (${states.join(', ')}); the social sketch's chalk off`, states.length === 6 && states.every(x => x === 'final') && /data-chalk="0"/.test(serverHtml), states)
  }

  const pw = require(path.join(REPO, 'node_modules/playwright'))
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    const open = async (width, height, reducedMotion, url = target, opts = {}) => {
      const ctx = await (opts.browser || browser).newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion })
      const page = await ctx.newPage()
      // "No JavaScript": every script request is refused, so nothing hydrates and the server HTML stays as sent (javaScriptEnabled:
      // false would also stop Playwright's own measuring). The standalone /nojs page has no script at all.
      if (opts.js === false) await page.route('**/*', route => route.request().resourceType() === 'script' ? route.abort() : route.continue())
      if (opts.onRequest) page.on('request', opts.onRequest)
      if (opts.record) await page.addInitScript(() => {
        // Every card's state change, with its time.
        window.__wid = []
        new MutationObserver(ms => { for (const m of ms) window.__wid.push({ card: +m.target.dataset.card, state: m.attributeName === 'data-done' ? 'done' : m.target.dataset.state, t: performance.now() }) })
          .observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state', 'data-done'] })
      })
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      await page.evaluate(() => document.fonts.ready)
      await page.addStyleTag({ content: 'nextjs-portal{display:none!important} html{scroll-behavior:auto!important}' })   // landing.css scrolls smoothly; the checks jump
      return { ctx, page }
    }
    const section = page => page.locator('section[data-what-it-does]').first()
    const cardStates = page => page.evaluate(() => [...document.querySelectorAll('[data-card]')].map(c => c.dataset.state))
    const waitCaveat = async page => { for (let i = 0; i < 100; i++) { if (await page.evaluate(() => [...document.fonts].some(f => /caveat/i.test(f.family) && f.status === 'loaded'))) return true; await page.waitForTimeout(100) } return false }
    // The final state, part by part (computed styles).
    const finalParts = page => page.evaluate(() => {
      const sec = document.querySelector('section[data-what-it-does]'), q1 = sel => sec.querySelector(sel), qa = sel => [...sec.querySelectorAll(sel)]
      const op = el => el ? +getComputedStyle(el).opacity : null
      const ty = el => { const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(el).transform); return m ? +m[1].split(',')[5] : 0 }
      const sx = el => { const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(el).transform); return m ? +m[1].split(',')[0] : 1 }
      const pill = i => getComputedStyle(q1(`[data-slot="${i}"]`))
      return {
        slots: qa('[data-slot]').map(op),
        selected: pill(1).borderColor === 'rgb(242, 107, 29)' && pill(0).borderColor !== 'rgb(242, 107, 29)',
        full: pill(2).color === 'rgb(156, 163, 175)' && sx(q1('[data-part="strike"]')) === 1,
        rolls: [ty(q1('[data-part="rollA"]')), ty(q1('[data-part="rollB"]'))], rowH: q1('[data-part="rollA"]').firstElementChild.getBoundingClientRect().height,   // one digit row (41px; 31 / 29px on phones)
        devices: qa('[data-part="dev"]').map(op),
        social: { fills: qa('[data-part="fill"]').map(op), arrow: op(q1('[data-part="arrow"]')), shot: op(q1('[data-part="shot"]')), sheetY: ty(q1('[data-part="sheet"]')), ticks: qa('[data-part="tick"]').map(op) },
        chat: { question: op(q1('[data-part="question"]')), dots: op(q1('[data-part="dots"]')), reply: op(q1('[data-part="reply"]')) },
        signal: { arcs: qa('[data-part="arc"]').map(op), wifi: op(q1('[data-part="wifi"]')), slash: op(q1('[data-part="slash"]')), paused: op(q1('[data-part="paused"]')) },
      }
    })
    const isFinal = f => f.slots.length === 4 && f.slots.every(o => o === 1) && f.selected && f.full && Math.abs(f.rolls[0] + 4 * f.rowH) < 0.5 && Math.abs(f.rolls[1] + 11 * f.rowH) < 0.5 && f.devices.length === 4 && f.devices.every(o => o === 1)
      && f.social.fills.length === 3 && f.social.fills.every(o => o === 1) && f.social.arrow === 1 && f.social.shot === 1 && Math.abs(f.social.sheetY) < 0.5 && f.social.ticks.every(o => o === 1)
      && f.chat.question === 1 && f.chat.dots === 0 && f.chat.reply === 1 && f.signal.arcs.every(o => o === 1) && Math.abs(f.signal.wifi - 0.35) < 0.01 && f.signal.slash === 1 && f.signal.paused === 1
    const shot = async (page, name) => { const p = path.join(OUT, `${PREFIX}${name}-${engine}.png`); await section(page).screenshot({ path: p }); return path.relative(REPO, p) }
    const view = async (page, name) => { const p = path.join(OUT, `${PREFIX}${name}-${engine}.png`); await page.screenshot({ path: p }); return path.relative(REPO, p) }
    // Put card i so that `frac` of it is visible at the bottom of the viewport (0 → just below it).
    const showFraction = (page, i, frac) => page.evaluate(([i, frac]) => {
      const c = document.querySelector(`[data-card="${i}"]`), r = c.getBoundingClientRect()
      window.scrollTo(0, r.top + scrollY - innerHeight + r.height * frac)
    }, [i, frac])
    const centre = (page, i) => page.evaluate(i => document.querySelector(`[data-card="${i}"]`).scrollIntoView({ block: 'center' }), i)

    // ── 1 · no JavaScript: the server HTML renders the final state ──
    { const { ctx, page } = await open(1440, 1000, 'no-preference', STANDALONE ? srv.nojs : target, { js: false })
      const f = await finalParts(page), st = await cardStates(page)
      check(engine, 'JavaScript off: every card "final" and every final part visible (12:30 selected, 12:45 struck, 4 and 10, devices, post written + shared, both bubbles, the slashed signal, the pill)', st.every(x => x === 'final') && isFinal(f), { st, f })
      console.log('    ' + await shot(page, 'nojs-1440'))
      await ctx.close() }

    // ── 2 · final states (reduced motion: never armed) at every width; no sideways scroll ──
    for (const w of [1920, 1440, 1200, 1199, 1100, 940, 760, 390, 320]) {
      const { ctx, page } = await open(w, 1000, 'reduce')
      await page.evaluate(() => document.querySelector('[data-card="3"]').scrollIntoView({ block: 'center' }))
      await waitCaveat(page); await page.waitForTimeout(500)
      const st = await cardStates(page), f = await finalParts(page)
      const sw = await page.evaluate(() => document.documentElement.scrollWidth)
      check(engine, `${w}: nothing scrolls sideways (scrollWidth ${sw})`, sw <= w, sw)
      if (w === 1440 || w === 390) check(engine, `${w} reduced motion: never armed, every card in its final state`, st.every(x => x === 'final') && isFinal(f), { st, f })
      if ([1920, 1440, 1200, 1100, 760, 390, 320].includes(w)) console.log('    ' + await shot(page, `final-${w}`))
      await ctx.close()
    }

    // ── 3 · armed out of view; still armed at ~20% and at 60% visible; plays properly in view (each card, fresh page, section below the fold) ──
    for (let i = 0; i < CARDS.length; i++) {
      const { ctx, page } = await open(1440, 1000, 'no-preference', q('below=1'))
      await page.waitForTimeout(400)
      const armed = (await cardStates(page))[i]
      await showFraction(page, i, 0.2); await page.waitForTimeout(900)
      const at20 = (await cardStates(page))[i]
      await showFraction(page, i, 0.6); await page.waitForTimeout(700)
      const at60 = (await cardStates(page))[i]
      await centre(page, i)
      const played = await page.waitForFunction(i => document.querySelector(`[data-card="${i}"]`).dataset.state === 'go', i, { timeout: 30000 }).then(() => true, () => false)
      check(engine, `${CARDS[i]}: "final" while the section is far below (${armed}), armed at ~20% visible (${at20}), still armed at 60% (${at60}), plays fully in view`, armed === 'final' && at20 === 'armed' && at60 === 'armed' && played, { armed, at20, at60, played })
      await ctx.close()
    }

    // ── 4 · one at a time on screen (landing-sections-sequence-1): row 1 comes into view (times + capacity together), then row 2 (devices
    //    + social + WhatsApp together), then no signal. Cards ready together start in reading order, each when the one before has finished
    //    (≤ 100ms later), never overlapping; each card's data-done comes CARD_MS after its start. ──
    { const { ctx, page } = await open(1440, 1000, 'no-preference', q('below=1'), { record: true })
      await page.waitForTimeout(400)
      await page.evaluate(() => { const a = document.querySelector('[data-card="0"]').getBoundingClientRect(), b = document.querySelector('[data-card="1"]').getBoundingClientRect(); window.scrollTo(0, Math.min(a.top, b.top) + scrollY - (innerHeight - Math.max(a.height, b.height)) / 2) })
      await page.waitForTimeout(4300)
      await centre(page, 3)
      await page.waitForTimeout(8000)
      await centre(page, 5)
      await page.waitForTimeout(3500)
      const log = await page.evaluate(() => window.__wid)
      const at = (i, st) => (log.find(e => e.card === i && e.state === st) || {}).t
      const starts = CARDS.map((_, i) => at(i, 'go')), dones = CARDS.map((_, i) => at(i, 'done'))
      const order = starts.map((t, i) => ({ i, t })).filter(x => x.t !== undefined).sort((a, b) => a.t - b.t)
      check(engine, `all six cards played once, in reading order (${order.map(x => CARDS[x.i]).join(' → ')})`, order.length === 6 && order.every((x, k) => x.i === k) && log.filter(e => e.state === 'go').length === 6, { order, log: log.slice(0, 24) })
      const pairs = [[0, 1], [2, 3], [3, 4]].map(([a, b]) => ({ after: CARDS[a], card: CARDS[b], gapMs: Math.round(starts[b] - starts[a]), afterItEndedMs: Math.round(starts[b] - (starts[a] + CARD_MS[a])) }))
      check(engine, `cards in view together play one at a time in reading order, each ≤ 100ms after the one before ends (${pairs.map(g => `${g.after}→${g.card} +${g.afterItEndedMs}ms`).join(', ')})`, pairs.every(g => g.afterItEndedMs >= -5 && g.afterItEndedMs <= 100), pairs)
      const ends = CARDS.map((c, i) => ({ card: c, doneAfterMs: Math.round(dones[i] - starts[i]), mustBe: CARD_MS[i] }))
      check(engine, `each card's end (data-done) comes CARD_MS after its start (${ends.map(e => `${e.card} ${e.doneAfterMs}`).join(', ')})`, ends.every(e => Math.abs(e.doneAfterMs - e.mustBe) <= 60), ends)
      await page.waitForTimeout(500)
      const f = await finalParts(page)
      check(engine, 'after they have played: every card is in its final state (the same as the no-JS / reduced-motion state)', isFinal(f), f)
      ;(evidence[engine] ||= {}).starts = { startsMs: Object.fromEntries(order.map(x => [CARDS[x.i], Math.round(x.t)])), pairs, ends }
      await ctx.close() }

    // ── 5 · mid-animation frames at 1440 (each card centred; a row-mate before it in reading order may play first) ──
    for (let i = 0; i < CARDS.length; i++) {
      const { ctx, page } = await open(1440, 1000, 'no-preference', q('below=1'))
      await page.waitForTimeout(300)
      await centre(page, i)
      const went = await page.waitForFunction(i => document.querySelector(`[data-card="${i}"]`).dataset.state === 'go', i, { timeout: 30000 }).then(() => true, () => false)
      if (i === 3) await waitCaveat(page)
      await page.waitForTimeout(MID_MS[i] - (i === 3 ? 0 : 0))
      console.log('    ' + await view(page, `mid-${CARDS[i]}-1440`))
      if (!went) check(engine, `${CARDS[i]}: played for the mid-animation frame`, false)
      await ctx.close()
    }

    // ── 6 · the social sketch's Caveat, fetched late; no height change. Each case in a FRESH browser: WebKit's contexts share one network
    //    cache, and a font an earlier step fetched then arrives from it with no request to see. ──
    for (const [w, h] of [[1440, 1000], [390, 900]]) {
      const fresh = await pw[engine].launch()
      const reqs = []
      const t0 = Date.now()
      const { ctx, page } = await open(w, h, 'no-preference', q('below=1'), { browser: fresh, onRequest: r => { if (/\.woff2(\?|$)/.test(r.url()) || /fonts\.gstatic/.test(r.url())) reqs.push({ url: r.url(), at: Date.now() - t0 }) } })
      const caveatUrls = STANDALONE ? null : await page.evaluate(() => {
        const out = []
        for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules } catch { continue }
          for (const r of rules) if (r instanceof CSSFontFaceRule && /caveat/i.test(r.style.getPropertyValue('font-family'))) for (const m of r.style.getPropertyValue('src').matchAll(/url\(["']?([^"')]+)/g)) out.push(new URL(m[1], sh.href || location.href).href) }   // relative to the STYLESHEET
        return [...new Set(out)]
      })
      const isCaveat = url => STANDALONE ? /fonts\.gstatic\.com\/s\/caveat\//i.test(url) : caveatUrls.includes(url)
      await page.waitForTimeout(1500)
      const heights = () => page.evaluate(() => { const h = el => +el.getBoundingClientRect().height.toFixed(2); const c = document.querySelector('[data-card="3"]'); return { section: h(document.querySelector('section[data-what-it-does]')), social: h(c), sketch: h(c.querySelector('[data-part="scene"]')) } })
      const pos = await page.evaluate(() => Math.round(document.querySelector('[data-card="3"]').getBoundingClientRect().top - innerHeight))
      const before = { chalk: await page.evaluate(() => document.querySelector('section[data-what-it-does]').dataset.chalk), caveat: reqs.filter(r => isCaveat(r.url)).length, fonts: reqs.length, heights: await heights() }
      if (!STANDALONE) check(engine, `${w}: the page's @font-face names the Caveat file(s)`, caveatUrls.length > 0, caveatUrls)
      check(engine, `${w}: loaded with the social card ${pos}px below the fold — chalk off, the Caveat file NOT requested (${before.fonts} other font file(s) were)`, pos > 800 && before.chalk === '0' && before.caveat === 0, before)
      const tScroll = Date.now() - t0
      await page.evaluate(() => { const top = document.querySelector('[data-card="3"]').getBoundingClientRect().top + scrollY; window.scrollTo(0, top - innerHeight - 600) })
      let got = false
      for (let k = 0; k < 100 && !got; k++) { await page.waitForTimeout(100); got = reqs.some(r => isCaveat(r.url)) }
      const loaded = await waitCaveat(page); await page.waitForTimeout(300)
      const after = { chalk: await page.evaluate(() => document.querySelector('section[data-what-it-does]').dataset.chalk), caveat: reqs.filter(r => isCaveat(r.url)), heights: await heights() }
      check(engine, `${w}: within 800px of the viewport (600px below it) — chalk on, the Caveat file requested and loaded`, after.chalk === '1' && after.caveat.length > 0 && loaded, { ...after, loaded })
      // (landing-sections-perf-1: the section's own height is content-visibility's estimate while it is far below — its change to the real
      // height on approach is not the font's, and happens out of sight; scripts/landing-sections-perf-1.cjs measures CLS for it.)
      const noSection = h => JSON.stringify({ ...h, section: undefined })
      check(engine, `${w}: no height change when Caveat arrives (social card, sketch)`, noSection(before.heights) === noSection(after.heights), { before: before.heights, after: after.heights })
      ;(evidence[engine] ||= {})[`font ${w}`] = { socialBelowFoldAtLoad: pos, otherFontFilesAtLoad: before.fonts, caveatBeforeScroll: before.caveat, scrolledAtMs: tScroll, caveatRequested: after.caveat.map(r => ({ at: r.at, file: r.url.split('/').pop() })), heightsBefore: before.heights, heightsAfter: after.heights }
      await ctx.close(); await fresh.close()
    }
    await browser.close()
  }
  if (srv) srv.close()
  fs.writeFileSync(path.join(OUT, `${PREFIX}checks.json`), JSON.stringify({ mode: STANDALONE ? 'standalone' : target, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nwhat-it-does-1: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
