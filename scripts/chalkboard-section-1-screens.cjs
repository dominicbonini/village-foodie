#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/chalkboard-section-1-screens.cjs — chalkboard-section-1 / -2 (7 December 2026, docs/chalkboard-section-1-report.md, -2-report.md)
// The "chalkboard to live menu" section (components/public/landing/ChalkboardToMenu.tsx), photographed and measured. Run by hand.
//
//   node scripts/chalkboard-section-1-screens.cjs              against the running dev server's /dev/chalkboard-section
//                                                              (BASE, default http://localhost:3000; it never starts a server)
//   node scripts/chalkboard-section-1-screens.cjs --standalone  no server: the REAL component and its CSS module bundled with esbuild
//                                                              inside landing.css's `.hg-landing`, served from a tiny local server.
//                                                              next/font is stubbed (the three fonts come from Google Fonts), and the
//                                                              demo pop-up is a stand-in that only records that it was opened.
//
// Writes fixed file names into docs/chalkboard-section-1/ (a re-run overwrites; standalone files are prefixed `standalone-`):
//   final-<w>-<engine>.png    the final state (reduced motion emulated) at 1440×1000, 1200, 1199, 1100, 1000, 940 and 390×900
//   seq-camera-1440-<engine>.png  1.25s after the animation starts (0.8s pause + 0.45s) at 1440 — the camera arriving beside the board (viewport shot)
//   seq-turned-1440-<engine>.png  1.8s — the board turned towards the camera
//   flash-1440-<engine>.png       2.3s — the camera's burst and the board's white flash
//   seq-card-1440-<engine>.png    3.55s — the menu card rising
//   seq-turned-390-<engine>.png   1.8s at 390 — the front face turned towards the camera
//   flip-390-<engine>.png         3.3s at 390 — the card mid-flip
//   (landing-sections-perf-1, 8 Dec 2026: the approved mockups' sequence — camera beside the board, the board turning to it — and the
//   section a server shell whose island loads the animator only within 800px of the viewport: "final" at load, "armed" on approach.)
//   checks.json               every check, per engine, with the font-timing evidence
// …and FAILS (exit 1) when any check fails:
//   • the final state: nothing hidden (rows, card, buttons, camera, arrow); the phone shows the menu side, the chalkboard face hidden
//     (visibility: hidden in the server HTML; also inert once the animation has run);
//     reduced motion stays static; the section stays "final" until it is near, is armed on approach (out of sight), reaches `go`, and ends
//     in the final state; the board turns (rotateY) during the sequence;
//   • chalkboard-section-2 — the chalk font: with the section 2400px below the fold (?below=1) the Caveat file is NOT requested after the
//     page has loaded; it IS requested once the section is within 800px of the viewport (also with reduced motion); the board's and the
//     section's heights are the same before and after Caveat arrives;
//   • every orange button: computed font-size ≥ 19px and weight 700, no zoom or scaling transform on it or any ancestor (390, 940, 1100, 1440);
//   • no sideways scroll at 320, 390, 940, 1000, 1100, 1199, 1200, 1440, 1920; from 940px the board, arrow and card don't overlap, the
//     camera is on screen, every chalk and card line is one line, card dishes ≥ 16px;
//   • Choose Photo, a click on the upload box, and Place order each open the demo pop-up (server mode: the REAL one, `.hg-demo-modal`,
//     portaled to body; standalone: the stand-in).
// Font cost: the Caveat 500 + 700 latin files next/font self-hosts, fetched from Google Fonts (what next/font downloads) and summed.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const https = require('https')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/chalkboard-section-1')
const STANDALONE = process.argv.includes('--standalone')
const BASE = process.env.BASE || 'http://localhost:3000'
const PREFIX = STANDALONE ? 'standalone-' : ''
fs.mkdirSync(OUT, { recursive: true })

const results = {}
const evidence = {}
let failed = 0
const check = (engine, name, ok, detail) => {
  (results[engine] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${engine}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 400)}` : ''}`)
}

function get(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http
    const req = lib.get(url, { headers, timeout: 120000 }, res => {
      const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }))
    })
    req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout')))
  })
}

// ── standalone: bundle the real component ─────────────────────────────────────────────────────────────────────────────────────────
const STUBS = {
  'next/font/google': `
    export function Caveat() { return { className: 'stub-caveat', style: { fontFamily: "'Caveat', cursive" } } }
    export function Archivo() { return { variable: 'stub-archivo', className: 'stub-archivo' } }
    export function Public_Sans() { return { variable: 'stub-public-sans', className: 'stub-public-sans' } }`,
  // The demo entry point: the same exports, recording opens (window.__demoOpens) and showing a marker dialog in a portal.
  '@/components/landing/DemoUpload': `
    import React, { createContext, useContext, useState } from 'react'
    import { createPortal } from 'react-dom'
    const Ctx = createContext(null)
    export function DemoModalProvider({ children }) { const [open, setOpen] = useState(false); return React.createElement(Ctx.Provider, { value: { open, setOpen } }, children) }
    export function DemoCta({ className, children }) { const c = useContext(Ctx); return React.createElement('button', { type: 'button', className, onClick: () => { window.__demoOpens = (window.__demoOpens || 0) + 1; c.setOpen(true) } }, children) }
    export function preloadDemoModal() {}
    export function DemoModal() { const c = useContext(Ctx); return c.open ? createPortal(React.createElement('div', { role: 'dialog', 'aria-modal': 'true', 'data-stub-demo': '1', style: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)' }, onKeyDown: () => {} }, React.createElement('button', { type: 'button', onClick: () => c.setOpen(false) }, 'Close')), document.body) : null }`,
}
async function standaloneServer() {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-chalkboard-'))
  const entry = path.join(dir, 'entry.jsx')
  fs.writeFileSync(entry, `
    import React, { useState } from 'react'
    import { createRoot } from 'react-dom/client'
    import { DemoModalProvider, DemoModal } from '@/components/landing/DemoUpload'
    import ChalkboardToMenu from '@/components/public/landing/ChalkboardToMenu'
    import '@/app/(public)/(site)/landing/landing.css'
    const below = new URLSearchParams(location.search).get('below') === '1'
    function Page() {
      const [run, setRun] = useState(0)
      return React.createElement(DemoModalProvider, null, React.createElement('div', { className: 'hg-landing stub-archivo stub-public-sans', style: { minHeight: '100vh', background: '#FFF9F3' } },
        React.createElement('div', { style: { display: 'flex', justifyContent: 'center', padding: 16 } }, React.createElement('button', { type: 'button', 'data-dev-replay': '', onClick: () => setRun(n => n + 1) }, 'Replay (dev only)')),
        below ? React.createElement('div', { 'data-dev-spacer': '', style: { height: 2400 } }, 'spacer') : null,
        React.createElement(ChalkboardToMenu, { key: run }), React.createElement(DemoModal)))
    }
    createRoot(document.getElementById('root')).render(React.createElement(Page))`)
  await esbuild.build({
    entryPoints: [entry], bundle: true, outdir: path.join(dir, 'out'), format: 'iife', platform: 'browser', jsx: 'automatic', target: 'es2020',
    logLevel: 'error', alias: { '@': REPO }, nodePaths: [path.join(REPO, 'node_modules')], define: { 'process.env.NODE_ENV': '"production"' },
    loader: { '.module.css': 'local-css', '.css': 'css', '.svg': 'empty', '.png': 'empty', '.woff2': 'empty', '.jpg': 'empty', '.webp': 'empty' },
    plugins: [{ name: 'stubs', setup(b) {
      b.onResolve({ filter: /^(next\/font\/google|@\/components\/landing\/DemoUpload)$/ }, a => ({ path: a.path, namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: STUBS[a.path], loader: 'jsx', resolveDir: REPO }))
    } }],
  })
  const js = fs.readFileSync(path.join(dir, 'out/entry.js'), 'utf8'), css = fs.readFileSync(path.join(dir, 'out/entry.css'), 'utf8')
  const html = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@400..800&family=Public+Sans:wght@400..700&family=Caveat:wght@500;700&display=swap">
    <style>body{margin:0} .stub-archivo{--font-archivo:'Archivo'} .stub-public-sans{--font-public-sans:'Public Sans'} .stub-caveat{font-family:'Caveat',cursive}</style>
    <style>${css}</style></head><body><div id="root"></div><script>${js}</script></body></html>`
  const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html) })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() }
}

// ── the font cost: what next/font self-hosts for Caveat 500 + 700, latin ──────────────────────────────────────────────────────────
async function caveatCost() {
  const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  const cssRes = await get('https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&display=swap', { 'user-agent': ua })
  const css = cssRes.body.toString()
  const faces = [...css.matchAll(/\/\*\s*([a-z-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)].map(m => ({ subset: m[1], weight: (/font-weight:\s*(\d+)/.exec(m[2]) || [])[1], url: (/url\((https:[^)]+)\)/.exec(m[2]) || [])[1] }))
  const latin = faces.filter(f => f.subset === 'latin')
  const files = {}
  for (const f of latin) if (!files[f.url]) files[f.url] = (await get(f.url)).body.length
  const bytes = Object.values(files).reduce((a, b) => a + b, 0)
  return { latinFaces: latin.map(f => ({ weight: f.weight, file: f.url.split('/').pop() })), distinctFiles: Object.keys(files).length, bytes, kb: +(bytes / 1024).toFixed(1) }
}

;(async () => {
  let target, srv
  if (STANDALONE) { srv = await standaloneServer(); target = srv.url }
  else {
    target = `${BASE}/dev/chalkboard-section`
    const r = await get(target).catch(e => ({ status: 0, err: e.message }))
    if (r.status !== 200) { console.error(`🔴 ${target} answered ${r.status || r.err} — is the dev server running? This script never starts one (try --standalone).`); process.exit(2) }
  }
  const withQuery = q => STANDALONE ? `${target}?${q}` : `${target}?${q}`
  console.log(`chalkboard-section-1: ${STANDALONE ? 'standalone bundle' : target}`)
  const pw = require(path.join(REPO, 'node_modules/playwright'))
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    const open = async (width, height, reducedMotion, url = target, onRequest) => {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion })
      const page = await ctx.newPage()
      if (onRequest) page.on('request', onRequest)
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      await page.evaluate(() => document.fonts.ready)
      await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' })
      return { ctx, page }
    }
    const section = page => page.locator('section[data-phase]').first()
    const caveatLoaded = page => page.evaluate(() => [...document.fonts].some(f => /caveat/i.test(f.family) && f.status === 'loaded'))
    const waitCaveat = async page => { for (let i = 0; i < 100; i++) { if (await caveatLoaded(page)) return true; await page.waitForTimeout(100) } return false }
    const state = page => page.evaluate(() => {
      const sec = document.querySelector('section[data-phase]')
      const vis = el => { if (!el) return null; const cs = getComputedStyle(el); return { opacity: +cs.opacity, display: cs.display } }
      const faces = [...sec.querySelectorAll('[inert], [aria-hidden="true"]')].map(e => e.getAttribute('class') || '')
      const card = sec.querySelector('[class*="card"]:not([class*="Face"])')
      return {
        phase: sec.dataset.phase, chalk: sec.dataset.chalk, sideways: document.documentElement.scrollWidth > innerWidth,
        rows: [...sec.querySelectorAll('li')].map(li => +getComputedStyle(li).opacity),
        buttons: [...sec.querySelectorAll('button')].map(b => ({ text: b.textContent.trim(), opacity: +getComputedStyle(b.parentElement).opacity, w: b.getBoundingClientRect().width })),
        flipper: (() => { const f = sec.querySelector('[class*="flipper"]'); return f ? getComputedStyle(f).transform : null })(),
        camera: vis(sec.querySelector('[class*="camera"]:not(svg)')), card: vis(card), inert: faces,
        boardVis: getComputedStyle(sec.querySelector('[data-face="board"]')).visibility, menuVis: getComputedStyle(sec.querySelector('[data-face="menu"]')).visibility,
        uploadText: vis(sec.querySelector('[class*="uploadText"]')), arrow: vis(sec.querySelector('svg[class*="arrow"]')),
      }
    })
    // Heights the chalk font must not change. (The board is the frame's child, not [class*="board"]: Next's module class names all contain "chalkboard".)
    const heights = page => page.evaluate(() => {
      const sec = document.querySelector('section[data-phase]'), h = el => el ? +el.getBoundingClientRect().height.toFixed(2) : null
      return { section: h(sec), frame: h(sec.querySelector('[class*="frame"]')), board: h(sec.querySelector('[class*="frame"]')?.firstElementChild), scene: h(sec.querySelector('[class*="scene"]')) }
    })
    // Every orange button: computed size and weight, and the product of every zoom / scale on it and its ancestors.
    const orange = page => page.evaluate(() => [...document.querySelectorAll('section[data-phase] button')].filter(b => getComputedStyle(b).backgroundColor === 'rgb(242, 107, 29)').map(b => {
      let zoom = 1, scale = 1
      for (let el = b; el && el !== document.documentElement; el = el.parentElement) {
        const cs = getComputedStyle(el); const z = parseFloat(cs.zoom); if (z && isFinite(z)) zoom *= z
        const m = /matrix(3d)?\(([^)]+)\)/.exec(cs.transform); if (m) { const v = m[2].split(',').map(Number); scale *= m[1] ? Math.hypot(v[0], v[1], v[2]) : Math.hypot(v[0], v[1]) }
      }
      return { text: b.textContent.trim(), fontSize: parseFloat(getComputedStyle(b).fontSize), weight: +getComputedStyle(b).fontWeight, zoom: +zoom.toFixed(4), scale: +scale.toFixed(4) }
    }))
    const layout = page => page.evaluate(() => {
      const sec = document.querySelector('section[data-phase]'), r = el => el.getBoundingClientRect()
      const q = s => sec.querySelector(s)
      const frame = r(q('[class*="frame"]')), arrow = r(q('svg[class*="arrow"]')), card = r(q('[class*="card"]:not([class*="Face"])')), cam = r(q('[class*="camera"]:not(svg)'))
      const overlap = (a, b) => a.width > 0 && b.width > 0 && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
      const chalkLines = [...q('[class*="boardList"]').children].map(li => ({ h: +r(li).height.toFixed(1), lh: parseFloat(getComputedStyle(li).lineHeight), cut: li.firstElementChild.scrollWidth > li.firstElementChild.clientWidth + 1 }))
      const cardLines = [...q('[class*="cardList"]').children].map(li => ({ fs: parseFloat(getComputedStyle(li).fontSize), nameH: +r(li.firstElementChild).height.toFixed(1), lh: parseFloat(getComputedStyle(li.firstElementChild).lineHeight) || parseFloat(getComputedStyle(li).fontSize) * 1.2 }))
      return { vw: innerWidth, sw: document.documentElement.scrollWidth,
        overlaps: { boardArrow: overlap(frame, arrow), arrowCard: overlap(arrow, card), boardCard: overlap(frame, card), cameraCard: overlap(cam, card), cameraArrow: overlap(cam, arrow) },
        camera: { left: +cam.left.toFixed(1), right: +cam.right.toFixed(1) }, frame: { w: frame.width, h: frame.height }, card: { w: card.width },
        chalkOneLine: chalkLines.every(l => l.h <= l.lh + 1 && !l.cut), cardOneLine: cardLines.every(l => l.nameH <= l.lh * 1.3), cardMinFont: Math.min(...cardLines.map(l => l.fs)),
        boardFont: parseFloat(getComputedStyle(q('[class*="boardList"] li')).fontSize), menuFont: parseFloat(getComputedStyle(q('[class*="boardTitle"]')).fontSize) }
    })
    const shot = async (page, name) => { const p = path.join(OUT, `${PREFIX}${name}-${engine}.png`); await section(page).screenshot({ path: p }); return path.relative(REPO, p) }
    // the timed frames: the viewport, with the scene scrolled to the middle (an element taller than the viewport is captured "beyond the
    // viewport", which draws compositor animations at the wrong moment — the camera came out half faded)
    const view = async (page, name) => { const p = path.join(OUT, `${PREFIX}${name}-${engine}.png`); await page.screenshot({ path: p }); return path.relative(REPO, p) }
    const sceneToMiddle = page => page.evaluate(() => document.querySelector('section[data-phase] [class*="scene"]').scrollIntoView({ block: 'center' }))
    // The preview shows the section at the top, so it plays while the page loads. To watch it from the start: push the page down with
    // body padding (no React-owned node is touched), press the preview's Replay (a remount: armed again, now out of view), then scroll it in.
    const replayOutOfView = async page => {
      await page.evaluate(() => { document.body.style.paddingTop = '2400px'; window.scrollTo(0, 0); document.querySelector('[data-dev-replay]').click() })
      await page.waitForTimeout(400)
      return (await state(page)).phase
    }
    const isCaveatUrl = url => STANDALONE ? /fonts\.gstatic\.com\/s\/caveat\//i.test(url) : null

    // ── A · the chalk font is fetched late (?below=1: the section starts 2400px below the fold) ──
    for (const [w, h, rm] of [[1440, 1000, 'no-preference'], [1100, 1000, 'no-preference'], [390, 900, 'no-preference'], [1440, 1000, 'reduce']]) {
      const reqs = []
      const t0 = Date.now()
      const { ctx, page } = await open(w, h, rm, withQuery('below=1'), req => { if (/\.woff2(\?|$)/.test(req.url()) || /fonts\.gstatic/.test(req.url())) reqs.push({ url: req.url(), at: Date.now() - t0 }) })
      // In server mode the Caveat file's address is read from the page's own @font-face rules (next/font self-hosts it).
      const caveatUrls = STANDALONE ? null : await page.evaluate(() => {
        const out = []
        for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules } catch { continue }
          for (const r of rules) if (r instanceof CSSFontFaceRule && /caveat/i.test(r.style.getPropertyValue('font-family'))) for (const m of r.style.getPropertyValue('src').matchAll(/url\(["']?([^"')]+)/g)) out.push(new URL(m[1], sh.href || location.href).href) }   // relative to the STYLESHEET ("../media/…")
        return [...new Set(out)]
      })
      const isCaveat = url => STANDALONE ? isCaveatUrl(url) : caveatUrls.includes(url)
      await page.waitForTimeout(1500)
      const pos = await page.evaluate(() => { const r = document.querySelector('section[data-phase]').getBoundingClientRect(); return { belowFold: Math.round(r.top - innerHeight) } })
      const before = { chalk: (await state(page)).chalk, caveatRequests: reqs.filter(r => isCaveat(r.url)).length, fontsRequested: reqs.length, heights: await heights(page) }
      const tag = `${w}${rm === 'reduce' ? ' reduced motion' : ''}`
      if (!STANDALONE) check(engine, `${tag}: the page's @font-face names the Caveat file(s)`, caveatUrls.length > 0, caveatUrls)
      check(engine, `${tag}: loaded with the section ${pos.belowFold}px below the fold — chalk off, the Caveat file NOT requested (${before.fontsRequested} other font file(s) were)`, pos.belowFold > 800 && before.chalk === '0' && before.caveatRequests === 0, before)
      // Bring the section to 600px below the viewport: inside the 800px margin, still out of sight.
      const tScroll = Date.now() - t0
      await page.evaluate(() => { const top = document.querySelector('section[data-phase]').getBoundingClientRect().top + scrollY; window.scrollTo(0, top - innerHeight - 600) })
      let got = false
      for (let i = 0; i < 100 && !got; i++) { await page.waitForTimeout(100); got = reqs.some(r => isCaveat(r.url)) }
      const loaded = await waitCaveat(page)
      await page.waitForTimeout(300)
      const after = { chalk: (await state(page)).chalk, caveatRequests: reqs.filter(r => isCaveat(r.url)), heights: await heights(page) }
      check(engine, `${tag}: within 800px of the viewport (600px below it) — chalk on, the Caveat file requested and loaded`, after.chalk === '1' && after.caveatRequests.length > 0 && loaded, { ...after, loaded })
      // (landing-sections-perf-1: the section's own height is content-visibility's estimate while it is far below — its change to the real
      // height on approach is not the font's, and happens out of sight; scripts/landing-sections-perf-1.cjs measures CLS for it.)
      const noSection = h => JSON.stringify({ ...h, section: undefined })
      check(engine, `${tag}: no height change when Caveat arrives (frame, board, scene)`, noSection(before.heights) === noSection(after.heights), { before: before.heights, after: after.heights })
      ;(evidence[engine] ||= {})[`font ${tag}`] = { belowFoldAtLoad: pos.belowFold, otherFontFilesAtLoad: before.fontsRequested, caveatRequestsBeforeScroll: before.caveatRequests, scrolledAtMs: tScroll, caveatRequested: after.caveatRequests.map(r => ({ at: r.at, file: r.url.split('/').pop() })), heightsBefore: before.heights, heightsAfter: after.heights }
      await ctx.close()
    }

    // ── B · final states (reduced motion) at every width: sideways scroll, layout, buttons ──
    for (const [w, h] of [[1920, 1000], [1440, 1000], [1200, 1000], [1199, 1000], [1100, 1000], [1000, 1000], [940, 1000], [390, 900], [320, 900]]) {
      const { ctx, page } = await open(w, h, 'reduce')
      await section(page).scrollIntoViewIfNeeded(); await waitCaveat(page); await page.waitForTimeout(400)
      const s = await state(page), L = await layout(page)
      check(engine, `${w}: nothing scrolls sideways (scrollWidth ${L.sw})`, !s.sideways && L.sw <= w, L.sw)
      if (w >= 940) {
        check(engine, `${w}: board, arrow and card don't overlap; the camera is on screen (${L.camera.left}–${L.camera.right}px) and clear of the card and arrow`, !Object.values(L.overlaps).some(Boolean) && L.camera.left >= 0 && L.camera.right <= w, L)
        check(engine, `${w}: every chalk line and card line on one line; card dishes ≥ 16px (${L.cardMinFont}px); board ${L.frame.w}×${L.frame.h}, dishes ${L.boardFont}px, MENU ${L.menuFont}px`, L.chalkOneLine && L.cardOneLine && L.cardMinFont >= 16, L)
      } else check(engine, `${w}: card dishes ≥ 16px (${L.cardMinFont}px), one line each`, L.cardMinFont >= 16 && L.cardOneLine, L)
      if ([390, 940, 1100, 1440].includes(w)) {
        const o = await orange(page)
        check(engine, `${w}: every orange button ${o.map(b => `"${b.text}" ${b.fontSize}px/${b.weight}`).join(', ')} — ≥ 19px, 700, no zoom or scale`, o.length === 2 && o.every(b => b.fontSize >= 19 && b.weight >= 700 && b.zoom === 1 && Math.abs(b.scale - 1) < 0.001), o)
      }
      if (w === 1440) {
        check(engine, '1440 reduced motion: static (never armed)', s.phase === 'final', s.phase)
        check(engine, '1440 final: all 12 dish rows (six on the board, six on the card — landing-sections-design-2), the card, both buttons, the camera and the arrow visible; the upload text shown', s.rows.length === 12 && s.rows.every(o => o === 1) && s.buttons.every(b => b.opacity === 1) && s.camera?.opacity === 1 && s.arrow?.opacity === 1 && s.uploadText?.display !== 'none', s)
        check(engine, '1440: no face is inert on a desktop (both are read)', s.inert.filter(c => /Face/.test(c)).length === 0, s.inert)
        // the buttons open the demo pop-up — server mode: the REAL one
        for (const [label, how] of [['Choose Photo', () => page.getByRole('button', { name: 'Choose Photo' }).click()], ['a click on the upload box (its text)', () => page.getByText('Drag your chalkboard photo or click to browse').click()], ['Place order', () => page.getByRole('button', { name: 'Place order' }).click()]]) {
          await how()
          const sel = STANDALONE ? '[data-stub-demo]' : '.hg-demo-modal [role="dialog"][aria-modal="true"]'
          const opened = await page.waitForSelector(sel, { timeout: 15000 }).then(() => true, () => false)
          const inBody = await page.evaluate(s2 => { const d = document.querySelector(s2); const top = d && (d.closest('.hg-demo-modal') || d); return !!top && top.parentElement === document.body }, sel)
          check(engine, `1440: ${label} opens the ${STANDALONE ? 'stand-in' : 'REAL "Upload my menu"'} pop-up, portaled to body`, opened && inBody, { opened, inBody })
          if (opened && !STANDALONE && label === 'Choose Photo') console.log('    ' + await view(page, 'popup-1440'))
          if (STANDALONE) await page.evaluate(() => document.querySelector('[data-stub-demo] button')?.click())
          else await page.keyboard.press('Escape')
          const closed = await page.waitForSelector(sel, { state: 'detached', timeout: 5000 }).then(() => true, () => false) || await page.evaluate(s2 => !document.querySelector(s2) || getComputedStyle(document.querySelector(s2)).display === 'none', sel)
          if (!closed) check(engine, `1440: the pop-up closed again after ${label}`, false)
          await page.waitForTimeout(300)
        }
      }
      if (w === 390) {
        check(engine, '390 reduced motion: static', s.phase === 'final', s.phase)
        check(engine, '390 final: turned to the menu side (rotateY 180°), camera hidden, no upload text, no arrow, a full-width Choose Photo', /matrix3d\(-1/.test(s.flipper || '') && s.camera?.opacity === 0 && s.uploadText?.display === 'none' && s.arrow?.display === 'none' && s.buttons[0].w >= 340, s)
        check(engine, '390 final: the chalkboard face is hidden (visibility: hidden — also from screen readers and the tab order); the menu face is shown and not inert', s.boardVis === 'hidden' && s.menuVis === 'visible' && !s.inert.some(c => /cardFace/.test(c)), { boardVis: s.boardVis, menuVis: s.menuVis, inert: s.inert })
      }
      if (w !== 320 && w !== 1920) console.log('    ' + await shot(page, `final-${w}`))
      await ctx.close()
    }

    // Final until near: the preview is pushed down (replayOutOfView), so the remounted section is far below — its island has not loaded the
    // animator. Then the section is brought to 600px below the viewport (inside the 800px approach margin, still out of sight): armed.
    const approach = async page => {
      await page.evaluate(() => { const top = document.querySelector('section[data-phase]').getBoundingClientRect().top + scrollY; window.scrollTo(0, top - innerHeight - 600) })
      return page.waitForFunction(() => document.querySelector('section[data-phase]')?.dataset.phase === 'armed', null, { timeout: 15000 }).then(() => 'armed', async () => (await state(page)).phase)
    }
    const frameTurn = page => page.evaluate(() => {
      const t = getComputedStyle(document.querySelector('section[data-phase] [class*="frame"]')).transform
      const m = /^matrix3d\(([^)]+)\)/.exec(t); return m ? +m[1].split(',')[0] : 1   // cos of the rotateY
    })

    // ── C · the desktop sequence at 1440 (every step 0.8s later since landing-sections-sequence-1: a pause before the camera): camera arriving, board turned, flash, card; then the end state ──
    { const { ctx, page } = await open(1440, 1000, 'no-preference')
      const far = await replayOutOfView(page)
      check(engine, '1440 motion: still "final" while far below (no animator yet)', far === 'final', far)
      const near = await approach(page)
      check(engine, '1440 motion: armed on approach, out of sight (the animator arrived)', near === 'armed', near)
      await sceneToMiddle(page)
      await page.waitForFunction(() => document.querySelector('section[data-phase]')?.dataset.phase === 'go', null, { timeout: 10000 })
      const t0 = Date.now(), at = ms => page.waitForTimeout(Math.max(0, ms - (Date.now() - t0)))
      await at(1250)
      const cam = await page.evaluate(() => { const sec = document.querySelector('section[data-phase]'); const c = sec.querySelector('[class*="camera"]:not(svg)').getBoundingClientRect(), b = sec.querySelector('[class*="frame"]').getBoundingClientRect(); return { op: +getComputedStyle(sec.querySelector('[class*="camera"]:not(svg)')).opacity, camRight: Math.round(c.right), camLeft: Math.round(c.left), boardLeft: Math.round(b.left), camMid: Math.round((c.top + c.bottom) / 2), boardTop: Math.round(b.top), boardBottom: Math.round(b.bottom) } })
      console.log('    ' + await view(page, 'seq-camera-1440'))
      check(engine, '1440 at ~1.25s (0.8s pause + 0.45s): the camera arriving at the board\'s start side, about mid-height', cam.op > 0.5 && cam.camLeft < cam.boardLeft && cam.camMid > cam.boardTop + 100 && cam.camMid < cam.boardBottom - 100, cam)
      await at(1800)
      const cos = await frameTurn(page)
      console.log('    ' + await view(page, 'seq-turned-1440'))
      check(engine, `1440 at ~1.8s: the board is turned towards the camera (rotateY, cos ${cos.toFixed(3)} — 18° is 0.951)`, cos < 0.97 && cos > 0.94, cos)
      await at(2300)
      const mid = await page.evaluate(() => { const sec = document.querySelector('section[data-phase]'); return { burst: +getComputedStyle(sec.querySelector('g[class*="burst"]')).opacity, flash: +getComputedStyle(sec.querySelector('[class*="flash"]')).opacity, card: +getComputedStyle(sec.querySelector('[class*="card"]:not([class*="Face"])')).opacity } })
      console.log('    ' + await view(page, 'flash-1440'))
      check(engine, '1440 at ~2.3s: the burst and the board flash are showing, the card not yet', mid.burst > 0.2 && mid.flash > 0.05 && mid.card < 0.5, mid)
      await at(3550)
      const cardOp = await page.evaluate(() => +getComputedStyle(document.querySelector('section[data-phase] [class*="card"]:not([class*="Face"])')).opacity)
      console.log('    ' + await view(page, 'seq-card-1440'))
      check(engine, '1440 at ~3.55s: the card has risen in, the board back flat', cardOp > 0.5 && (await frameTurn(page)) > 0.999, { cardOp })
      await at(5400)
      const end = await state(page)
      check(engine, '1440 after the animation: the final state (every row, the card, the camera, the arrow visible)', end.rows.every(o => o === 1) && end.camera?.opacity === 1 && end.arrow?.opacity === 1 && end.buttons.every(b => b.opacity === 1), end)
      await ctx.close() }

    // ── D · the phone sequence at 390 (+0.8s, as above): the front face turned at ~1.8s, mid-flip at ~3.3s; then the end state ──
    { const { ctx, page } = await open(390, 900, 'no-preference')
      const far = await replayOutOfView(page)
      check(engine, '390 motion: still "final" while far below', far === 'final', far)
      const near = await approach(page)
      check(engine, '390 motion: armed on approach, on the chalkboard side', near === 'armed', near)
      await sceneToMiddle(page)
      await page.waitForFunction(() => document.querySelector('section[data-phase]')?.dataset.phase === 'go', null, { timeout: 10000 })
      const t0 = Date.now(), at = ms => page.waitForTimeout(Math.max(0, ms - (Date.now() - t0)))
      await at(1800)
      const faceT = await page.evaluate(() => getComputedStyle(document.querySelector('section[data-phase] [data-face="board"]')).transform)
      const fcos = +((/^matrix3d\(([^,]+)/.exec(faceT) || [])[1] ?? 1)
      console.log('    ' + await view(page, 'seq-turned-390'))
      check(engine, `390 at ~1.8s: the front face is turned towards the camera (cos ${fcos.toFixed(3)} — 14° is 0.970)`, fcos < 0.985 && fcos > 0.96, faceT)
      await at(3300)
      const mid = await state(page)
      console.log('    ' + await view(page, 'flip-390'))
      const cos = +((/^matrix3d\(([^,]+)/.exec(mid.flipper || '') || [])[1] ?? NaN)
      check(engine, '390 at ~3.3s: the card is mid-flip (turned well away from both sides: |cos θ| < 0.9)', Math.abs(cos) < 0.9, mid.flipper)
      await at(5800)
      const end = await state(page)
      check(engine, '390 after the animation: on the menu side, camera gone, every row visible, the chalkboard face hidden and inert', /matrix3d\(-1/.test(end.flipper || '') && end.camera?.opacity === 0 && end.rows.slice(6).every(o => o === 1) && end.boardVis === 'hidden' && end.inert.some(c => /boardFace/.test(c)) && !end.inert.some(c => /cardFace/.test(c)), end)
      await ctx.close() }
    await browser.close()
  }
  if (srv) srv.close()
  let font = null
  try { font = await caveatCost(); console.log(`  Caveat 500 + 700, latin: ${font.distinctFiles} file(s), ${font.kb} KB`) } catch (e) { console.log(`  (font cost not measured: ${e.message})`) }
  fs.writeFileSync(path.join(OUT, `${PREFIX}checks.json`), JSON.stringify({ mode: STANDALONE ? 'standalone' : target, results, evidence, font }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nchalkboard-section-1: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
