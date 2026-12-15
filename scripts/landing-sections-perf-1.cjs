#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-sections-perf-1.cjs — landing-sections-perf-1 (8 December 2026, docs/landing-sections-perf-1-report.md)
// The two standalone landing sections (ChalkboardToMenu, WhatItDoes) — loading, languages, RTL, text expansion. Run by hand.
//
//   node scripts/landing-sections-perf-1.cjs               against the running dev server's /dev/chalkboard-section and /dev/what-it-does
//                                                          (BASE, default http://localhost:3000; it never starts a server)
//   node scripts/landing-sections-perf-1.cjs --standalone   no server: both real sections bundled with esbuild (animators inlined — so the
//                                                          network and font-file checks are server-mode only)
//
// Writes fixed file names into docs/landing-sections-perf-1/ (standalone files prefixed `standalone-`), and checks.json. FAILS (exit 1) if:
//   1 · a language base in lib/i18n/locales.ts LOCALES is in neither handwriting list (components/public/landing/handwriting.ts), or both;
//   2 · [server] with the section 2400px below the fold, an animator chunk or a Caveat file is requested at load; or the animator is not
//       requested once the section is within 800px (the chalkboard's Caveat too; the sketch's when the social card is);
//   3 · [server] Caveat's subset files: en → latin only; pl → latin + latin-ext; ru → cyrillic (+ latin for "£"); el, ja, ur → none;
//   4 · Save-Data, 2G (navigator.connection, simulated) or reduced motion: armed, or an animator requested, or the final state not shown;
//   5 · a layout shift while scrolling through both sections (Chromium: PerformanceObserver 'layout-shift'; WebKit has no such API);
//   6 · RTL (?lang=ur&dir=rtl): something directional not mirrored (camera side, arrow direction, card and board order, the sketch);
//   7 · pseudo-localised text (?pseudo=1) at 320, 390, 760, 940, 1200, 1440: sideways scroll, text overflowing its box, or overlap.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const zlib = require('zlib')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/landing-sections-perf-1')
const STANDALONE = process.argv.includes('--standalone')
const BASE = process.env.BASE || 'http://localhost:3000'
const PREFIX = STANDALONE ? 'standalone-' : ''
fs.mkdirSync(OUT, { recursive: true })

const results = {}, evidence = {}
let failed = 0
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${scope}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 500)}` : ''}`)
}
const get = url => new Promise((resolve, reject) => {
  const req = http.get(url, { timeout: 180000 }, res => { const c = []; res.on('data', d => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString() })) })
  req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout')))
})

// ── standalone: both sections, with the dev pages' query handling ─────────────────────────────────────────────────────────────────
const STUBS = {
  'next/font/google': `export function Caveat() { return { className: 'stub-caveat', style: { fontFamily: "'Caveat', cursive" } } }`,
  '@/components/landing/DemoUpload': `
    import React, { createContext, useContext, useState } from 'react'
    const Ctx = createContext(null)
    export function DemoModalProvider({ children }) { const [open, setOpen] = useState(false); return React.createElement(Ctx.Provider, { value: { open, setOpen } }, children) }
    export function DemoCta({ className, children }) { const c = useContext(Ctx); return React.createElement('button', { type: 'button', className, onClick: () => c.setOpen(true) }, children) }
    export function preloadDemoModal() {}`,
}
async function standaloneServer() {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-lsp1-'))
  const entry = path.join(dir, 'entry.jsx')
  fs.writeFileSync(entry, `
    import React from 'react'
    import { createRoot } from 'react-dom/client'
    import { DemoModalProvider } from '@/components/landing/DemoUpload'
    import { ChalkboardToMenu } from '@/components/public/landing/ChalkboardToMenu'
    import { WhatItDoes } from '@/components/public/landing/WhatItDoes'
    import { CHALKBOARD_COPY } from '@/components/public/landing/chalkboard-copy'
    import { WHAT_IT_DOES_COPY } from '@/components/public/landing/what-it-does-copy'
    import { pseudoCopy } from '@/components/public/landing/pseudo-locale'
    import { sampleChalkboard, sampleWhatItDoes } from '@/components/public/landing/dev-glyph-samples'
    import '@/app/(public)/(site)/landing/landing.css'
    const q = new URLSearchParams(location.search), locale = q.get('lang') || 'en-GB', dir = q.get('dir') === 'rtl' ? 'rtl' : 'ltr', pseudo = q.get('pseudo') === '1'
    const chalk = q.get('section') !== 'what-it-does'
    let copy = chalk ? sampleChalkboard(CHALKBOARD_COPY, locale) : sampleWhatItDoes(WHAT_IT_DOES_COPY, locale)
    if (pseudo) copy = pseudoCopy(copy)
    const section = chalk ? React.createElement(ChalkboardToMenu, { locale, dir, copy }) : React.createElement(WhatItDoes, { locale, dir, copy })
    createRoot(document.getElementById('root')).render(React.createElement(DemoModalProvider, null, React.createElement('div', { className: 'hg-landing stub-archivo stub-public-sans', style: { minHeight: '100vh', background: '#FFF9F3' } },
      q.get('below') === '1' ? React.createElement('div', { style: { height: 2400 } }, 'spacer') : null, section)))`)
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
    <style>body{margin:0} .stub-archivo{--font-archivo:'Archivo'} .stub-public-sans{--font-public-sans:'Public Sans'}</style>
    <style>${css}</style></head><body><div id="root"></div><script>${js}</script></body></html>`
  const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html) })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() }
}

;(async () => {
  // ── 1 · the handwriting lists cover every language base in LOCALES, once ──
  {
    const loc = fs.readFileSync(path.join(REPO, 'lib/i18n/locales.ts'), 'utf8')
    const bases = [...new Set((/export const LOCALES = \[([^\]]*)\]/.exec(loc)[1].match(/'[^']+'/g) || []).map(x => x.slice(1, -1).split('-')[0]))]
    const hw = fs.readFileSync(path.join(REPO, 'components/public/landing/handwriting.ts'), 'utf8')
    const list = name => (new RegExp(`export const ${name}[^=]*=\\s*\\[([^\\]]*)\\]`).exec(hw)[1].match(/'[^']+'/g) || []).map(x => x.slice(1, -1))
    const yes = list('CAVEAT_BASES'), no = list('NO_CAVEAT_BASES')
    const missing = bases.filter(b => !yes.includes(b) && !no.includes(b)), both = yes.filter(b => no.includes(b)), stray = [...yes, ...no].filter(b => !bases.includes(b))
    check('registry', `every one of the ${bases.length} language bases in LOCALES is classified once (Caveat: ${yes.length}; not: ${no.length})`, !missing.length && !both.length, { missing, both })
    check('registry', 'no handwriting entry names a base LOCALES does not have', !stray.length, stray)
  }

  let srv, pages
  if (STANDALONE) { srv = await standaloneServer(); pages = { chalkboard: q => `${srv.url}?section=chalkboard&${q}`, 'what-it-does': q => `${srv.url}?section=what-it-does&${q}` } }
  else {
    pages = { chalkboard: q => `${BASE}/dev/chalkboard-section?${q}`, 'what-it-does': q => `${BASE}/dev/what-it-does?${q}` }
    for (const [name, url] of Object.entries(pages)) {
      for (const q of ['', 'lang=pl', 'lang=ru', 'lang=el', 'lang=ja', 'lang=ur&dir=rtl', 'pseudo=1']) {
        const r = await get(url(q)).catch(e => ({ status: 0, err: e.message }))
        check('server', `${name}${q ? '?' + q : ''} answers 200`, r.status === 200, r.status || r.err)
      }
    }
  }
  console.log(`landing-sections-perf-1: ${STANDALONE ? 'standalone bundle' : BASE}`)
  const pw = require(path.join(REPO, 'node_modules/playwright'))
  const SEL = 'section[data-hg-section]'

  for (const engine of ['chromium', 'webkit']) {
    // Each case in a fresh browser: WebKit's contexts share one network cache (a file fetched earlier arrives with no request to see).
    const open = async (url, { width = 1440, height = 1000, reducedMotion = 'no-preference', init, onResponse } = {}) => {
      const browser = await pw[engine].launch()
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion })
      const page = await ctx.newPage()
      if (init) await page.addInitScript(init)
      if (onResponse) page.on('response', onResponse)
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      await page.evaluate(() => document.fonts.ready)
      await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' })
      return { page, close: () => browser.close() }
    }
    const caveatFaces = page => page.evaluate(() => {
      // The page's Caveat @font-face rules: each file's address (relative to its stylesheet) and the subset its unicode-range names.
      const out = []
      for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules } catch { continue }
        for (const r of rules) if (r instanceof CSSFontFaceRule && /caveat/i.test(r.style.getPropertyValue('font-family'))) {
          const src = (/url\(["']?([^"')]+)/.exec(r.style.getPropertyValue('src')) || [])[1], range = r.style.getPropertyValue('unicode-range')
          if (!src) continue
          const subset = /U\+0?400-0?45F/i.test(range) ? 'cyrillic' : /U\+0?460-0?52F/i.test(range) ? 'cyrillic-ext' : /U\+0?100-0?2BA|U\+0?100-0?24F/i.test(range) ? 'latin-ext' : /U\+0+-0*FF\b/i.test(range) ? 'latin' : 'other'
          out.push({ url: new URL(src, sh.href || location.href).href, subset })
        } }
      return out
    })

    // ── 2 · [server] the animator and Caveat arrive only on approach; the JS at load ──
    if (!STANDALONE) for (const name of ['chalkboard', 'what-it-does']) {
      let phase = 'load'; const scripts = [], fonts = []
      const { page, close } = await open(pages[name]('below=1'), { onResponse: async r => {
        const t = r.request().resourceType(), ph = phase
        if (t === 'script') { try { const body = (await r.body()).toString(); scripts.push({ phase: ph, file: r.url().split('/').pop(), gz: zlib.gzipSync(body, { level: 9 }).length, animator: /function animateChalkboard|function animateWhatItDoes/.test(body), stub: /async loader/.test(body) && /animator/.test(r.url()) }) } catch {} }
        if (t === 'font') fonts.push({ phase: ph, url: r.url() })
      } })
      await page.waitForTimeout(2500)
      const faces = await caveatFaces(page), isCaveat = u => faces.some(f => f.url === u)
      const atLoad = { animator: scripts.filter(s => s.phase === 'load' && s.animator).map(s => s.file), loaderStubs: scripts.filter(s => s.phase === 'load' && s.stub).map(s => `${s.file} ${s.gz} B gz`), caveat: fonts.filter(f => f.phase === 'load' && isCaveat(f.url)).length, jsGzKB: +(scripts.filter(s => s.phase === 'load').reduce((a, s) => a + s.gz, 0) / 1024).toFixed(1), scripts: scripts.filter(s => s.phase === 'load').length }
      check(engine, `${name} (?below=1): at load no animator chunk and no Caveat file (${atLoad.scripts} scripts, ${atLoad.jsGzKB} KB gzipped — dev build)`, atLoad.animator.length === 0 && atLoad.caveat === 0, atLoad)
      phase = 'approach'
      const target = name === 'what-it-does' ? '[data-card="3"]' : SEL
      await page.evaluate(t => { const s = document.querySelector(t); window.scrollTo(0, s.getBoundingClientRect().top + scrollY - innerHeight - 600) }, target)
      await page.waitForTimeout(3000)
      const anim = scripts.filter(s => s.phase === 'approach' && s.animator), cav = fonts.filter(f => f.phase === 'approach' && isCaveat(f.url))
      check(engine, `${name}: within 800px — the animator chunk requested (${anim.map(a => `${a.file} ${(a.gz / 1024).toFixed(2)} KB gz`).join(', ')}) and Caveat (${cav.length} file)`, anim.length === 1 && cav.length >= 1, { anim, cav })
      ;(evidence[engine] ||= {})[`network ${name}`] = { atLoad, animatorOnApproach: anim.map(a => ({ file: a.file, gzKB: +(a.gz / 1024).toFixed(2) })), caveatOnApproach: cav.map(c => c.url.split('/').pop()) }
      await close()
    }

    // ── 3 · [server] Caveat's subset files per language ──
    if (!STANDALONE) for (const [lang, want] of [['en-GB', ['latin']], ['pl', ['latin', 'latin-ext']], ['ru', ['cyrillic', 'latin']], ['el', []], ['ja', []], ['ur', []]]) {
      for (const name of ['chalkboard', 'what-it-does']) {
        const fonts = []
        const q = `lang=${lang}${lang === 'ur' ? '&dir=rtl' : ''}`
        const { page, close } = await open(pages[name](q), { onResponse: r => { if (r.request().resourceType() === 'font') fonts.push(r.url()) } })
        await page.evaluate(() => document.querySelector('[data-card="3"]')?.scrollIntoView({ block: 'center' }))
        await page.waitForTimeout(2500); await page.evaluate(() => document.fonts.ready)
        const faces = await caveatFaces(page)
        const got = [...new Set(fonts.map(u => (faces.find(f => f.url === u) || {}).subset).filter(Boolean))].sort()
        const hand = await page.evaluate(s => document.querySelector(s).dataset.hand, SEL)
        check(engine, `${name} ?${q}: Caveat subset files fetched = [${got.join(', ') || 'none'}] (expected [${[...want].sort().join(', ') || 'none'}]); data-hand="${hand}"`, JSON.stringify(got) === JSON.stringify([...want].sort()) && hand === (want.length ? 'caveat' : 'none'), { got, hand })
        ;(evidence[engine] ||= {})[`subsets ${name} ${lang}`] = got
        await close()
      }
    }

    // ── 4 · Save-Data, 2G, reduced motion: never armed, no animator, the final state ──
    for (const [label, opts] of [['Save-Data', { init: () => Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '4g' }, configurable: true }) }],
      ['2G', { init: () => Object.defineProperty(navigator, 'connection', { value: { saveData: false, effectiveType: '2g' }, configurable: true }) }], ['reduced motion', { reducedMotion: 'reduce' }]]) {
      for (const name of ['chalkboard', 'what-it-does']) {
        const scripts = []
        const { page, close } = await open(pages[name]('below=1'), { ...opts, onResponse: async r => { if (r.request().resourceType() !== 'script') return; try { if (/function animateChalkboard|function animateWhatItDoes/.test((await r.body()).toString())) scripts.push(r.url()) } catch {} } })
        await page.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'start' }), SEL)
        await page.waitForTimeout(2500)
        const st = await page.evaluate(s => { const sec = document.querySelector(s); return { phase: sec.dataset.phase || null, cards: [...sec.querySelectorAll('[data-card]')].map(c => c.dataset.state) } }, SEL)
        const vis = await page.evaluate(s => [...document.querySelectorAll(`${s} li, ${s} [data-part="reply"], ${s} [data-part="paused"]`)].every(e => +getComputedStyle(e).opacity === 1), SEL)
        const neverArmed = name === 'chalkboard' ? st.phase === 'final' : st.cards.every(c => c === 'final')
        check(engine, `${name} with ${label}: never armed, ${STANDALONE ? '(animator inlined in standalone)' : 'no animator chunk requested'}, the final state shown`, neverArmed && (STANDALONE || scripts.length === 0) && vis, { st, scripts, vis })
        await close()
      }
    }

    // ── 5 · CLS while scrolling through both sections (Chromium; WebKit has no Layout Instability API) ──
    for (const width of [1440, 390]) for (const name of ['chalkboard', 'what-it-does']) {
      const { page, close } = await open(pages[name]('below=1'), { width, height: width === 390 ? 900 : 1000,
        init: () => { window.__cls = { supported: false, value: 0, shifts: [] }; try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__cls.value += e.value; window.__cls.shifts.push(+e.value.toFixed(4)) } }).observe({ type: 'layout-shift', buffered: true }); window.__cls.supported = true } catch {} } })
      await page.evaluate(async () => { for (let y = 0; y <= document.documentElement.scrollHeight; y += 150) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)) } })
      await page.waitForTimeout(6500)
      await page.evaluate(async () => { for (let y = document.documentElement.scrollHeight; y >= 0; y -= 300) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)) } })
      const cls = await page.evaluate(() => window.__cls)
      if (cls.supported) check(engine, `${name} at ${width}: CLS ${cls.value.toFixed(4)} while scrolling through it (content-visibility on, the animation playing)`, cls.value === 0, cls)
      else check(engine, `${name} at ${width}: layout-shift entries not supported in ${engine} — not measured here (Chromium measures)`, engine === 'webkit', cls)
      ;(evidence[engine] ||= {})[`cls ${name} ${width}`] = cls.supported ? cls.value : 'n/a'
      await close()
    }

    // ── 6 · RTL: mirrored geometry, and screenshots (final and mid-animation) at 1440 and 390 ──
    for (const width of [1440, 390]) for (const name of ['chalkboard', 'what-it-does']) {
      const q = 'lang=ur&dir=rtl'
      { const { page, close } = await open(pages[name](q), { width, height: width === 390 ? 900 : 1000, reducedMotion: 'reduce' })
        await page.waitForTimeout(800)
        const g = await page.evaluate(([s, n]) => {
          const sec = document.querySelector(s), r = el => el && el.getBoundingClientRect(), q1 = x => sec.querySelector(x)
          if (n === 'chalkboard') {
            const cam = r(q1('[class*="camera"]:not(svg)')), board = r(q1('[class*="frame"]')), card = r(q1('[class*="card"]:not([class*="Face"])')), arrow = q1('svg[class*="arrow"]')
            return { dir: sec.dir, camOnRight: cam.left > board.left, cardLeftOfBoard: card.right <= board.left + 1, arrowScale: getComputedStyle(arrow).scale, arrowShown: getComputedStyle(arrow).display !== 'none', camInView: cam.left >= 0 && cam.right <= innerWidth }
          }
          const post = r(q1('[class*="postSpot"]')), hand = r(q1('[class*="handset"]')), t = r(q1('[data-card="0"]')), c = r(q1('[data-card="1"]'))
          return { dir: sec.dir, phoneLeftOfPost: hand.right <= post.left + 1, arrowScale: getComputedStyle(q1('[data-part="arrow"]')).scale, timesRightOfCapacity: t.left >= c.right - 1, oneColumn: Math.abs(t.left - c.left) < 1 }
        }, [SEL, name])
        const desktop = width >= 940
        const ok = name === 'chalkboard'
          ? g.dir === 'rtl' && (desktop ? g.camOnRight && g.cardLeftOfBoard && g.arrowScale === '-1 1' && g.camInView : true)
          : g.dir === 'rtl' && g.phoneLeftOfPost && g.arrowScale === '-1 1' && (desktop ? g.timesRightOfCapacity : g.oneColumn)
        check(engine, `${name} RTL at ${width}: mirrored (${Object.entries(g).map(([k, v]) => `${k} ${v}`).join(', ')})`, ok, g)
        const p = path.join(OUT, `${PREFIX}rtl-final-${name}-${width}-${engine}.png`); await page.locator(SEL).screenshot({ path: p }); console.log('    ' + path.relative(REPO, p))
        await close() }
      { const { page, close } = await open(pages[name](`${q}&below=1`), { width, height: width === 390 ? 900 : 1000 })
        const target = name === 'what-it-does' ? '[data-card="3"]' : '[class*="scene"]'
        await page.evaluate(t => document.querySelector(t).scrollIntoView({ block: 'center' }), target)
        if (name === 'chalkboard') await page.waitForFunction(s => document.querySelector(s).dataset.phase === 'go', SEL, { timeout: 15000 }).catch(() => {})
        else await page.waitForFunction(() => document.querySelector('[data-card="3"]').dataset.state === 'go', null, { timeout: 30000 }).catch(() => {})
        await page.waitForTimeout(name === 'chalkboard' ? 1800 : 1100)   // the board turned (0.8s pause + 1.0s, landing-sections-sequence-1) / the rows writing in
        const p = path.join(OUT, `${PREFIX}rtl-mid-${name}-${width}-${engine}.png`); await page.screenshot({ path: p }); console.log('    ' + path.relative(REPO, p))
        await close() }
    }

    // ── 7 · pseudo-localised text: no sideways scroll, nothing overflowing, nothing overlapping ──
    for (const width of [320, 390, 760, 940, 1200, 1440]) for (const name of ['chalkboard', 'what-it-does']) {
      const { page, close } = await open(pages[name]('pseudo=1'), { width, height: 1000, reducedMotion: 'reduce' })
      await page.evaluate(() => document.querySelector('[data-card="3"]')?.scrollIntoView())
      await page.waitForTimeout(1200); await page.evaluate(() => document.fonts.ready)
      const m = await page.evaluate(s => {
        const sec = document.querySelector(s), sr = sec.getBoundingClientRect()
        const els = [...sec.querySelectorAll('*')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 1 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[aria-hidden="true"]') && getComputedStyle(e).clipPath !== 'inset(50%)' })
        // a box whose own text runs past it, where nothing clips it on purpose (the drawings' lines end in an ellipsis by design)
        const overflow = els.filter(e => { const cs = getComputedStyle(e); return cs.overflowX === 'visible' && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) }).map(e => (e.textContent || '').trim().slice(0, 30))
        const outside = els.filter(e => { const b = e.getBoundingClientRect(); return b.left < sr.left - 1 || b.right > sr.right + 1 }).map(e => (e.getAttribute('class') || e.tagName).slice(0, 40))
        const cut = [...sec.querySelectorAll('*')].filter(e => { const cs = getComputedStyle(e); return !e.closest('[aria-hidden="true"]') && cs.clipPath !== 'inset(50%)' && !e.querySelector('[data-part^="roll"]') /* a capacity counter: a window onto its digit strip, by design */ && ((cs.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1) || (cs.overflow === 'hidden' && e.scrollHeight > e.clientHeight + 1 && e.textContent.trim())) }).map(e => e.textContent.trim().slice(0, 30))
        const boxes = n => [...sec.querySelectorAll(n)].map(e => e.getBoundingClientRect())
        const cards = boxes('[data-card]'), overlapCards = cards.some((a, i) => cards.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1))
        const fr = sec.querySelector('[class*="frame"]'), cd = sec.querySelector('[class*="card"]:not([class*="Face"])'), ar = sec.querySelector('svg[class*="arrow"]')
        const ov = (a, b) => a && b && a.width && b.width && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
        const rowOverlap = fr && innerWidth >= 940 ? (ov(fr.getBoundingClientRect(), cd.getBoundingClientRect()) || ov(ar.getBoundingClientRect(), cd.getBoundingClientRect()) || ov(fr.getBoundingClientRect(), ar.getBoundingClientRect())) : false
        return { sw: document.documentElement.scrollWidth, overflow, outside, cut, overlap: overlapCards || rowOverlap }
      }, SEL)
      check(engine, `${name} pseudo-localised at ${width}: no sideways scroll (${m.sw}), no text overflowing its box, nothing outside the section, nothing overlapping${m.cut.length ? `; readable text cut short: ${m.cut.length}` : ''}`, m.sw <= width && !m.overflow.length && !m.outside.length && !m.overlap && !m.cut.length, m)
      const p = path.join(OUT, `${PREFIX}pseudo-${name}-${width}-${engine}.png`); await page.locator(SEL).screenshot({ path: p })
      if (engine === 'chromium' || width === 390) console.log('    ' + path.relative(REPO, p))
      await close()
    }
  }
  if (srv) srv.close()
  fs.writeFileSync(path.join(OUT, `${PREFIX}checks.json`), JSON.stringify({ mode: STANDALONE ? 'standalone' : BASE, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nlanding-sections-perf-1: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
