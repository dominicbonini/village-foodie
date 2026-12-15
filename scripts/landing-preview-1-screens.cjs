#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-preview-1-screens.cjs — landing-preview-1 (8 December 2026, docs/landing-preview-1-report.md)
// /dev/landing-preview — the whole landing with the redesign's sections swapped in — checked against the live landing. Run by hand,
// against the running dev server (BASE, default http://hatchgrab.localhost:3000 — the public pages answer on the HatchGrab host only).
// It never starts a server.
//
// Writes fixed file names into docs/landing-preview-1/ and checks.json. FAILS (exit 1) if:
//   1 · the preview does not answer 200 for uk, us, fr, de, pl, kg (Russian), gr, jp and ae (right to left) — and 404 for ru (no such
//       country address, as on the live site);
//   2 · FIDELITY: "all current" (?s=… every section current, the chalkboard hidden) differs from the live /uk, section by section, at 1440
//       and 390 in Chromium and WebKit (the dev toolbar hidden) — pixels compared region by region, with a tolerance for antialiasing;
//   3 · with the defaults: a layout shift while scrolling top to bottom (Chromium); an animator or Caveat file requested while its
//       section is still more than 800px below the viewport;
//   4 · the toolbar: switching, hiding, reordering, "All current" / "All new" do not update both the page and the address; a bookmarked
//       address does not restore the same state; Reset does not return to the defaults;
//   5 · Save-Data / 2G: Caveat or an animator requested; reduced motion: Caveat not requested near the chalkboard.
// It also records, for the report, the first screen's requests (until load + 3s, no scrolling) on the live /uk, the preview "all
// current" and the preview with the defaults — by type, with JS gzipped sizes — and full-page screenshots of the defaults.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http'); const zlib = require('zlib')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/landing-preview-1')
const BASE = process.env.BASE || 'http://hatchgrab.localhost:3000'
fs.mkdirSync(OUT, { recursive: true })
const { PNG } = require(path.join(REPO, 'node_modules/pngjs'))
const pw = require(path.join(REPO, 'node_modules/playwright'))

const results = {}, evidence = {}
let failed = 0
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${scope}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 600)}` : ''}`)
}
const get = url => new Promise(resolve => {
  const req = http.get(url, { timeout: 240000 }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)) })
  req.on('error', () => resolve(0)); req.on('timeout', () => { req.destroy(); resolve(0) })
})
const ALL_CURRENT = 'hero:current,chalkboard:hidden,does:current,steps:current,testimonial:current,pricing:current,final:current,strip:hidden,ordering:hidden,footer:current'
const HIDE_DEV = '[data-dev-toolbar], nextjs-portal { display: none !important; }'
const ANIMATOR = /function animateChalkboard|function animateWhatItDoes/

;(async () => {
  // ── 1 · addresses ──
  for (const c of ['uk', 'us', 'fr', 'de', 'pl', 'kg', 'gr', 'jp', 'ae']) check('server', `/dev/landing-preview?country=${c} → 200`, (await get(`${BASE}/dev/landing-preview?country=${c}`)) === 200)
  check('server', '/dev/landing-preview?country=ru → 404 (no such country address; Russian is /kg\'s language — the live /ru is 404 too)', (await get(`${BASE}/dev/landing-preview?country=ru`)) === 404 && (await get(`${BASE}/ru`)) === 404)

  for (const engine of ['chromium', 'webkit']) {
    const open = async (url, { width = 1440, height = 1000, reducedMotion = 'no-preference', init, onResponse, until = 'networkidle' } = {}) => {
      const browser = await pw[engine].launch()
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion })
      const page = await ctx.newPage()
      if (init) await page.addInitScript(init)
      if (onResponse) page.on('response', onResponse)
      await page.goto(url, { waitUntil: until, timeout: 240000 })
      return { page, close: () => browser.close() }
    }
    const settle = async page => {
      await page.addStyleTag({ content: HIDE_DEV })
      await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)) } window.scrollTo(0, 0) })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(1500)
    }
    // The page's top-level blocks inside the frame, in order: nav, each section, footer — with their boxes in page coordinates.
    const blocks = page => page.evaluate(() => {
      const root = document.querySelector('.hg-landing')
      return [...root.children].filter(e => { const r = e.getBoundingClientRect(); return r.height > 0 && getComputedStyle(e).display !== 'none' }).map(e => {
        const r = e.getBoundingClientRect()
        return { name: e.dataset.hgSection || e.id || (e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : '')), top: Math.round(r.top + scrollY), height: Math.round(r.height) }
      })
    })

    // ── 2 · fidelity: "all current" vs the live /uk, section by section ──
    for (const [width, height] of [[1440, 1000], [390, 900]]) {
      const shots = {}
      for (const [label, url] of [['live', `${BASE}/uk`], ['preview', `${BASE}/dev/landing-preview?s=${ALL_CURRENT}`]]) {
        const { page, close } = await open(url, { width, height, reducedMotion: 'reduce' })
        await settle(page)
        const file = path.join(OUT, `fidelity-${label}-${width}-${engine}.png`)
        await page.screenshot({ path: file, fullPage: true })
        shots[label] = { png: PNG.sync.read(fs.readFileSync(file)), blocks: await blocks(page), lang: await page.evaluate(() => document.documentElement.lang) }
        await close()
      }
      const L = shots.live, P = shots.preview
      const rows = []
      const sameShape = L.blocks.length === P.blocks.length && L.blocks.every((b, i) => b.name === P.blocks[i].name && b.height === P.blocks[i].height)
      for (let i = 0; i < Math.min(L.blocks.length, P.blocks.length); i++) {
        const a = L.blocks[i], b = P.blocks[i]
        let exact = 0, visible = 0
        const h = Math.min(a.height, b.height), w = Math.min(L.png.width, P.png.width)
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const ia = ((a.top + y) * L.png.width + x) * 4, ib = ((b.top + y) * P.png.width + x) * 4
          if (ia + 3 >= L.png.data.length || ib + 3 >= P.png.data.length) continue
          const d = Math.max(Math.abs(L.png.data[ia] - P.png.data[ib]), Math.abs(L.png.data[ia + 1] - P.png.data[ib + 1]), Math.abs(L.png.data[ia + 2] - P.png.data[ib + 2]))
          if (d > 0) exact++
          if (d > 24) visible++
        }
        rows.push({ section: a.name, liveTop: a.top, previewTop: b.top, height: a.height === b.height ? a.height : `${a.height} vs ${b.height}`, pixelsDifferent: exact, pixelsVisiblyDifferent: visible })
      }
      ;(evidence[engine] ||= {})[`fidelity ${width}`] = { lang: { live: L.lang, preview: P.lang }, pageHeight: { live: L.png.height, preview: P.png.height }, rows }
      for (const r of rows) console.log(`      ${engine} ${width} ${String(r.section).padEnd(22)} ${String(r.height).padEnd(10)} ${r.pixelsDifferent} px different, ${r.pixelsVisiblyDifferent} visibly`)
      check(engine, `fidelity at ${width}: "all current" = the live /uk — same sections, same heights, same page height (${P.png.height} / ${L.png.height}), no visibly different pixel`, sameShape && L.png.height === P.png.height && rows.every(r => r.pixelsVisiblyDifferent === 0), rows)
    }

    // ── first screen: requests until load + 3s, no scrolling ──
    for (const [label, url] of [['live /uk', `${BASE}/uk`], ['preview, all current', `${BASE}/dev/landing-preview?s=${ALL_CURRENT}`], ['preview, defaults', `${BASE}/dev/landing-preview`]]) {
      const reqs = []
      const { page, close } = await open(url, { until: 'load', onResponse: async r => {
        const t = r.request().resourceType(); let size = 0, gz = 0, animator = false
        try { const body = await r.body(); size = body.length; if (t === 'script') { gz = zlib.gzipSync(body, { level: 9 }).length; animator = ANIMATOR.test(body.toString()) } } catch {}
        reqs.push({ type: t, url: r.url().replace(/^https?:\/\/[^/]+/, '').split('?')[0], size, gz, animator })
      } })
      await page.waitForTimeout(3000)
      const near = await page.evaluate(() => [...document.querySelectorAll('section[data-hg-section]')].map(s => ({ id: s.dataset.hgSection, belowFold: Math.round(s.getBoundingClientRect().top - innerHeight) })))
      const by = {}
      for (const r of reqs) { const k = r.type; (by[k] ||= { n: 0, kb: 0 }); by[k].n++; by[k].kb += (r.type === 'script' ? r.gz : r.size) / 1024 }
      for (const k of Object.keys(by)) by[k].kb = +by[k].kb.toFixed(1)
      ;(evidence[engine] ||= {})[`first screen ${label}`] = { byType: by, animators: reqs.filter(r => r.animator).map(r => r.url.split('/').pop()), fonts: reqs.filter(r => r.type === 'font').map(r => r.url.split('/').pop()), css: reqs.filter(r => r.type === 'stylesheet').map(r => r.url.split('/').pop()), newSectionsNear: near, all: reqs.map(r => `${r.type} ${r.url.split('/').pop()}`) }
      console.log(`      ${engine} first screen — ${label}: ${Object.entries(by).map(([k, v]) => `${k} ${v.n} (${v.kb} KB${k === 'script' ? ' gz' : ''})`).join(', ')}; animators ${reqs.filter(r => r.animator).length}; new sections below the fold: ${JSON.stringify(near)}`)
      await close()
    }

    // ── 3 · the defaults: screenshots, CLS, and the animators / Caveat only on approach ──
    for (const [width, height] of [[1440, 1000], [390, 900]]) {
      const events = []
      const { page, close } = await open(`${BASE}/dev/landing-preview`, { width, height,
        init: () => { window.__cls = { supported: false, value: 0 }; try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls.value += e.value }).observe({ type: 'layout-shift', buffered: true }); window.__cls.supported = true } catch {} },
        onResponse: async r => {
          const t = r.request().resourceType()
          if (t !== 'script' && t !== 'font') return
          let animator = false; try { if (t === 'script') animator = ANIMATOR.test((await r.body()).toString()) } catch {}
          const caveat = t === 'font' && /caveat/i.test(await r.request().frame().evaluate(u => { for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules } catch { continue } for (const x of rules) if (x instanceof CSSFontFaceRule && x.style.getPropertyValue('src').includes(u.split('/').pop())) return x.style.getPropertyValue('font-family') } return '' }, r.url()).catch(() => ''))
          if (!animator && !caveat) return
          const pos = await r.request().frame().evaluate(() => Object.fromEntries([...document.querySelectorAll('section[data-hg-section]')].map(s => [s.dataset.hgSection, Math.round(s.getBoundingClientRect().top - innerHeight)]))).catch(() => ({}))
          events.push({ what: animator ? 'animator' : 'caveat', file: r.url().split('/').pop(), belowFold: pos })
        } })
      await page.waitForTimeout(2000)
      await page.evaluate(async () => { for (let y = 0; y <= document.documentElement.scrollHeight; y += 120) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 90)) } })
      await page.waitForTimeout(6000)
      const cls = await page.evaluate(() => window.__cls)
      if (cls.supported) check(engine, `defaults at ${width}: CLS ${cls.value.toFixed(4)} scrolling top to bottom`, cls.value === 0, cls)
      // every animator / Caveat request came while one of the new sections was within 800px of the viewport (or in it)
      const early = events.filter(e => !Object.values(e.belowFold).some(d => d <= 800))
      check(engine, `defaults at ${width}: every animator / Caveat request came with a new section within 800px (${events.map(e => `${e.what} ${JSON.stringify(e.belowFold)}`).join('; ')})`, events.length > 0 && early.length === 0, events)
      ;(evidence[engine] ||= {})[`approach ${width}`] = { events, cls: cls.supported ? cls.value : 'n/a' }
      await page.evaluate(() => window.scrollTo(0, 0)); await page.addStyleTag({ content: HIDE_DEV }); await page.waitForTimeout(500)
      await page.screenshot({ path: path.join(OUT, `defaults-${width}-${engine}.png`), fullPage: true })
      await close()
    }

    // ── 4 · the toolbar (Chromium and WebKit) ──
    {
      const { page, close } = await open(`${BASE}/dev/landing-preview`)
      const sections = () => page.evaluate(() => [...document.querySelector('.hg-landing').children].map(e => e.dataset.hgSection || e.id || e.className.split(' ')[0]).filter(Boolean))
      const shot = await page.locator('[data-dev-toolbar]').screenshot({ path: path.join(OUT, `toolbar-${engine}.png`) }).then(() => true, () => false)
      const before = await sections()
      await page.click('[data-dev-section="does"] [data-dev-variant="hidden"]'); await page.waitForURL(/does:hidden/, { timeout: 20000 }); await page.waitForTimeout(800)
      const hid = { url: page.url(), sections: await sections() }
      // landing-page-2 (Dominic, 9 Dec 2026: the new page order puts the chalkboard after "How it works" / Getting going): twice UP — the
      // first move takes it past Getting going (the page changes); the second only swaps it with the now-hidden "What it does" (the
      // address changes, the visible order cannot).
      await page.click('[data-dev-section="chalkboard"] [data-dev-move="up"]'); await page.waitForURL(/chalkboard:new,steps:new/, { timeout: 20000 }); await page.waitForTimeout(800)
      await page.click('[data-dev-section="chalkboard"] [data-dev-move="up"]'); await page.waitForURL(/chalkboard:new,does:hidden/, { timeout: 20000 }); await page.waitForTimeout(800)
      const moved = { url: page.url(), sections: await sections() }
      await page.click('[data-dev-section="does"] [data-dev-variant="current"]'); await page.waitForURL(/does:current/, { timeout: 20000 }); await page.waitForTimeout(800)
      const cur = { url: page.url(), sections: await sections(), currentDoes: await page.evaluate(() => !!document.querySelector('.hg-landing .does')) }
      const bookmark = page.url()
      const b2 = await open(bookmark)
      const restored = { sections: await b2.page.evaluate(() => [...document.querySelector('.hg-landing').children].map(e => e.dataset.hgSection || e.id || e.className.split(' ')[0]).filter(Boolean)), pressed: await b2.page.evaluate(() => [...document.querySelectorAll('[data-dev-section]')].map(li => `${li.dataset.devSection}:${li.querySelector('[aria-pressed="true"]')?.dataset.devVariant}`)) }
      await b2.close()
      await page.click('[data-dev-all="current"]'); await page.waitForTimeout(1500)
      const allCur = { url: page.url(), sections: await sections() }
      await page.click('[data-dev-all="new"]'); await page.waitForTimeout(1500)
      const allNew = { url: page.url(), sections: await sections() }
      await page.click('[data-dev-reset]'); await page.waitForURL(u => !String(u).includes('?'), { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(1500)
      const reset = { url: page.url(), sections: await sections() }
      check(engine, 'toolbar: hiding "What it does" removes it from the page and writes does:hidden in the address', !hid.sections.includes('what-it-does') && before.includes('what-it-does') && /does:hidden/.test(hid.url), hid)
      check(engine, 'toolbar: moving the chalkboard up (twice) puts it before Getting going in the page and past the hidden "What it does" in the address', moved.sections.indexOf('chalkboard') < moved.sections.indexOf('getting-going') && /chalkboard:new,does:hidden/.test(moved.url), { before, moved })
      check(engine, 'toolbar: switching "What it does" to current shows the live tiles and writes does:current', cur.currentDoes && /does:current/.test(cur.url), cur)
      check(engine, 'toolbar: the bookmarked address restores the same page and the same toolbar state', JSON.stringify(restored.sections) === JSON.stringify(cur.sections) && restored.pressed.some(p => p === 'does:current'), { bookmark, restored, cur: cur.sections })
      check(engine, '"All current": every section current, the chalkboard (new only) hidden', !allCur.sections.includes('chalkboard') && !allCur.sections.includes('what-it-does') && /chalkboard:hidden/.test(allCur.url), allCur)
      check(engine, '"All new": the new sections shown, the rest current', allNew.sections.includes('chalkboard') && allNew.sections.includes('what-it-does'), allNew)
      check(engine, 'Reset: back to /dev/landing-preview with the defaults', !reset.url.includes('?') && JSON.stringify(reset.sections) === JSON.stringify(before), { reset, before })
      check(engine, 'the toolbar is on the preview (screenshot taken)', shot)
      await close()
    }

    // ── 5 · Save-Data / 2G: no Caveat, no animator; reduced motion: Caveat near the chalkboard, no animator ──
    for (const [label, opts, wantCaveat] of [
      ['Save-Data', { init: () => Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '4g' }, configurable: true }) }, false],
      ['2G', { init: () => Object.defineProperty(navigator, 'connection', { value: { saveData: false, effectiveType: '2g' }, configurable: true }) }, false],
      ['reduced motion', { reducedMotion: 'reduce' }, true]]) {
      const got = { caveat: 0, animator: 0 }, fonts = []
      const { page, close } = await open(`${BASE}/dev/landing-preview`, { ...opts, onResponse: async r => {
        const t = r.request().resourceType()
        if (t === 'script') { try { if (ANIMATOR.test((await r.body()).toString())) got.animator++ } catch {} }
        if (t === 'font') fonts.push(r.url())
      } })
      // Caveat's files: the page's own @font-face rules for it (addresses relative to their stylesheet)
      const caveatUrls = await page.evaluate(() => { const out = []; for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules } catch { continue } for (const x of rules) if (x instanceof CSSFontFaceRule && /caveat/i.test(x.style.getPropertyValue('font-family'))) for (const m of x.style.getPropertyValue('src').matchAll(/url\(["']?([^"')]+)/g)) out.push(new URL(m[1], sh.href || location.href).href) } return out })
      await page.evaluate(async () => { for (let y = 0; y <= document.documentElement.scrollHeight; y += 300) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)) } })
      await page.waitForTimeout(3000)
      got.caveat = fonts.filter(u => caveatUrls.includes(u)).length
      const chalk = await page.evaluate(() => [...document.querySelectorAll('section[data-hg-section]')].map(s => `${s.dataset.hgSection}:${s.dataset.chalk}`))
      check(engine, `${label}: Caveat ${wantCaveat ? 'requested' : 'NOT requested'} (${got.caveat}), no animator (${got.animator}); data-chalk ${chalk.join(', ')}`, (wantCaveat ? got.caveat > 0 : got.caveat === 0) && got.animator === 0, { got, chalk })
      await close()
    }
  }
  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ base: BASE, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nlanding-preview-1: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
