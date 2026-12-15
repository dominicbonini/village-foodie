#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-ordering-1-screens.cjs — landing-ordering-1 (9 December 2026, docs/landing-ordering-1-report.md)
// The two sections directly below the hero in the designer's final design: (A) the four-icon feature strip and (B) "Make ordering simple
// for your customers" with its photo. Neither animates. On the running dev server's /dev/landing-preview and /dev/hero-section. Run by
// hand: node scripts/landing-ordering-1-screens.cjs  (BASE, default http://localhost:3000; the live landing on LIVE, default
// http://hatchgrab.localhost:3000/uk; it never starts a server).
// Writes docs/landing-ordering-1/ (screenshots + checks.json; a re-run overwrites). FAILS (exit 1) when:
//   1 · a page does not answer 200, or the server HTML lacks the strip's four headings and lines or the ordering section's words;
//   2 · [preview] the sections are not directly after the hero (hero → strip → ordering → chalkboard);
//   3 · at 1440 / 768 / 390: something scrolls sideways; the strip is not one row of four with its lines (≥ 760) or a 2 × 2 grid with
//       icon and heading only on a white band with a top and bottom border (< 760); the ordering section is not text-then-photo side by
//       side (≥ 760) or stacked with the photo full width (< 760); the photo box is not 4 : 3.3 with a 16px radius;
//   4 · RTL (?country=ae) is not mirrored (the photo at the start, the strip's first item on the right), or ?pseudo=1 overflows a section;
//   5 · [Chromium] any layout shift loading the page and scrolling through both sections; the LCP element is not the hero's H1;
//   6 · the photo is not chosen, or not lazy / sized / described, or is preloaded or high priority (when the browser fetches a lazy image
//       is its own choice — recorded, not judged);
//   7 · the live landing (LIVE) differs from docs/landing-preview-1's screenshots of it (taken before this work), pixel for pixel.
// Also MEASURED (not pass / fail): the contrast of each orange-on-cream pair — the ordering section's eyebrow and orange heading words, and
// "What it does"'s eyebrow, orange heading words and link (since Dominic's swap, 9 Dec 2026).

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/landing-ordering-1')
const BASE = process.env.BASE || 'http://localhost:3000'
const LIVE = process.env.LIVE || 'http://hatchgrab.localhost:3000/uk'
const HERO = `${BASE}/dev/hero-section`, PREVIEW = `${BASE}/dev/landing-preview`
const STRIP = '[data-hg-section="feature-strip"]', ORD = '[data-hg-section="ordering"]'
fs.mkdirSync(OUT, { recursive: true })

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

// both sections' layout, read in the page
function layout([strip, ord]) {
  const S = document.querySelector(strip), O = document.querySelector(ord), r = el => el.getBoundingClientRect(), cs = el => getComputedStyle(el)
  const items = [...S.querySelectorAll('li')], tops = [...new Set(items.map(li => Math.round(r(li).top)))]
  const lines = items.map(li => li.querySelector('p')).map(p => cs(p).display !== 'none')
  const text = O.querySelector('h2').parentElement, box = O.querySelector('[data-photo]'), inner = box.parentElement, ic = cs(inner)
  const innerContent = r(inner).width - parseFloat(ic.paddingLeft) - parseFloat(ic.paddingRight)
  return {
    sw: document.documentElement.scrollWidth,
    strip: { items: items.length, rows: tops.length, perRow: items.filter(li => Math.round(r(li).top) === tops[0]).length, lines: lines.filter(Boolean).length,
      bg: cs(S).backgroundColor, borderTop: `${cs(S).borderTopWidth} ${cs(S).borderTopStyle}`, borderBottom: `${cs(S).borderBottomWidth} ${cs(S).borderBottomStyle}`,
      circle: Math.round(r(S.querySelector('li > span')).width), firstRight: r(items[0]).left > r(items[1]).left },
    ord: { textLeftOfPhoto: r(text).right <= r(box).left + 1, textRightOfPhoto: r(text).left >= r(box).right - 1, photoBelow: r(box).top >= r(text).bottom - 1,
      photoFull: near(r(box).width, innerContent, 1.5), ratio: +(r(box).width / r(box).height).toFixed(3), radius: cs(box).borderTopLeftRadius, photo: box.dataset.photo },
  }
  function near(a, b, t) { return Math.abs(a - b) <= t }
}

// the contrast of each orange text against the section's background (WCAG relative luminance)
function contrast(sel) {
  const O = document.querySelector(sel)
  const rgb = s => (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number)
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return +((x + 0.05) / (y + 0.05)).toFixed(2) }
  const bg = rgb(getComputedStyle(O).backgroundColor)
  const pair = (name, el) => { const cs = getComputedStyle(el), size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700, large = size >= 24 || (bold && size >= 18.66)
    const c = ratio(rgb(cs.color), bg); return { name, color: cs.color, size: `${size}px`, weight: cs.fontWeight, large, ratio: c, needs: large ? 3 : 4.5, passes: c >= (large ? 3 : 4.5) } }
  const name = O.dataset.hgSection, out = [pair(`${name}: eyebrow`, O.querySelector('h2').previousElementSibling), pair(`${name}: heading orange words`, O.querySelector('h2 span[class*="accent"]'))]
  const link = O.querySelector('h2 ~ a'); if (link) out.push(pair(`${name}: link`, link))
  return out
}

;(async () => {
  // ── 1 · statuses and the server HTML ──
  for (const u of [HERO, `${HERO}?country=ae`, `${HERO}?pseudo=1`, PREVIEW]) {
    let r; try { r = await get(u) } catch (e) { r = { status: String(e.message) } }
    check('server', `${u.replace(BASE, '')} → ${r.status}`, r.status === 200)
    if (r.status === 200 && (u === HERO || u === PREVIEW)) {
      const html = r.body.replace(/<!-- -->/g, '')
      // landing-page-2 (9 Dec 2026) replaced the strip's social and WhatsApp items with payments and set-up
      const has = ['data-hg-section="feature-strip"', 'Works on any device', 'Phone, tablet, laptop or card machine', 'Paid straight to you', 'Card payments go to your own account',
        'Set up in minutes', 'Snap your menu and start taking orders', 'No signal? Keep serving', 'Ordering pauses automatically',
        'data-hg-section="ordering"', 'ORDER AHEAD, COLLECT WITH EASE', 'food trucks,', 'Most ordering systems assume a fixed address']
      const missing = has.filter(x => !html.includes(x))
      check('server', `${u.replace(BASE, '')}: the strip's four headings and lines and the ordering section's words ("Built for food trucks, not restaurants.", "Most ordering systems…") are in the HTML; no "BUILT FOR FOOD TRUCKS, NOT RESTAURANTS" line`, !missing.length && !html.includes('BUILT FOR'), { missing })
      if (u === PREVIEW) {
        const wid = html.slice(html.indexOf('data-hg-section="what-it-does"'))
        const ok = /<span>Make <\/span><span[^>]*>ordering<\/span><span> simple for your <\/span><span[^>]*>customers<\/span>/.test(wid) && wid.includes('Give customers the freedom') && /href="[^"]*features[^"]*"[^>]*>Explore how online ordering works →/.test(wid)
        check('server', '/dev/landing-preview: "What it does" now reads "Make ordering simple for your customers." (orange words), "Give customers the freedom…" and the link to the country\'s /features page', ok)
      }
    }
  }
  const pw = require('playwright')
  const { PNG } = require('pngjs')
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    const open = async (url, w, h, opts = {}) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: opts.reducedMotion || 'reduce' })
      const page = await ctx.newPage()
      if (opts.init) await page.addInitScript(opts.init)
      if (opts.onRequest) page.on('request', opts.onRequest)
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      if (!opts.noStyle) await page.addStyleTag({ content: 'nextjs-portal{display:none!important} div:has(> [data-dev-replay]){display:none!important} [data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}' })
      return { page, close: () => ctx.close() }
    }
    const shot = async (page, name) => {
      const box = await page.evaluate(([a, b]) => { const s = document.querySelector(a).getBoundingClientRect(), o = document.querySelector(b).getBoundingClientRect(); return { y: s.top + scrollY, h: o.bottom - s.top } }, [STRIP, ORD])
      const p = path.join(OUT, `${name}-${engine}.png`); await page.screenshot({ path: p, fullPage: true, clip: { x: 0, y: box.y, width: page.viewportSize().width, height: box.h } }); console.log('    ' + path.relative(REPO, p))
    }

    // ── 2 · [preview] order ──
    { const { page, close } = await open(PREVIEW, 1440, 1000)
      const order = await page.evaluate(() => [...document.querySelectorAll('[data-hg-section]')].map(s => s.dataset.hgSection))
      const i = order.indexOf('hero')
      // landing-page-2 (Dominic, 9 Dec 2026): What it does now follows the ordering section
      check(`${engine} preview`, `the sections directly after the hero: ${order.slice(i, i + 4).join(' → ')}`, order.slice(i, i + 4).join(',') === 'hero,feature-strip,ordering,what-it-does', order)
      await close() }

    // ── 3 · layout at 1440 / 768 / 390, both pages ──
    for (const [label, url] of [['hero-section', HERO], ['preview', PREVIEW]]) {
      for (const [w, h] of [[1440, 1000], [768, 1100], [390, 900]]) {
        const { page, close } = await open(url, w, h)
        await page.evaluate(s => document.querySelector(s).scrollIntoView(), STRIP); await page.waitForTimeout(500)
        const m = await page.evaluate(layout, [STRIP, ORD])
        const desktop = w >= 760
        const stripOk = desktop ? m.strip.items === 4 && m.strip.rows === 1 && m.strip.lines === 4 && near(m.strip.circle, 64)
          // Dominic, 9 Dec 2026 (landing-page-3): on phones the strip sits on the hero's cream, no band borders
          : m.strip.items === 4 && m.strip.rows === 2 && m.strip.perRow === 2 && m.strip.lines === 0 && m.strip.bg === 'rgb(255, 249, 243)' && m.strip.borderTop.startsWith('0px') && near(m.strip.circle, 54)
        const ordOk = (desktop ? m.ord.textLeftOfPhoto : m.ord.photoBelow && m.ord.photoFull) && near(m.ord.ratio, 4 / 3.3, 0.01) && m.ord.radius === '16px'
        check(`${engine} ${label} ${w}`, `strip: ${desktop ? `one row of four with their lines (${m.strip.rows} row, ${m.strip.lines} lines), 64px circles` : `2 × 2 (${m.strip.rows} rows of ${m.strip.perRow}), headings only (${m.strip.lines} lines), on the hero's cream (${m.strip.bg}), no borders, 54px circles`}`, stripOk, m.strip)
        check(`${engine} ${label} ${w}`, `ordering: ${desktop ? 'text at the start, the photo at the end' : 'text, then the photo full width'}; the photo box ${m.ord.ratio} (4 : 3.3 = 1.212), radius ${m.ord.radius}; no sideways scroll (${m.sw})`, ordOk && m.sw <= w, m.ord)
        note(`${engine} ${label} ${w}`, 'layout', m)
        if (label === 'hero-section') await shot(page, `sections-${w}`)
        await close()
      }
    }

    // ── 4 · RTL and pseudo ──
    for (const [label, q, w, h] of [['rtl 1440', '?country=ae', 1440, 1000], ['rtl 390', '?country=ae', 390, 900], ['pseudo 1440', '?pseudo=1', 1440, 1000], ['pseudo 390', '?pseudo=1', 390, 900]]) {
      const { page, close } = await open(HERO + q, w, h)
      await page.evaluate(s => document.querySelector(s).scrollIntoView(), STRIP); await page.waitForTimeout(500)
      const m = await page.evaluate(layout, [STRIP, ORD])
      const outside = await page.evaluate(sels => sels.flatMap(sel => { const sec = document.querySelector(sel), sr = sec.getBoundingClientRect(); return [...sec.querySelectorAll('*')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < sr.left - 1 || b.right > sr.right + 1) }).map(e => e.tagName) }), [STRIP, ORD])
      const rtl = label.startsWith('rtl'), desktop = w >= 760
      const ok = m.sw <= w && outside.length === 0 && (!rtl || (m.strip.firstRight && (!desktop || m.ord.textRightOfPhoto)))
      check(`${engine} ${label}`, rtl ? `RTL: the strip's first item on the right (${m.strip.firstRight})${desktop ? `, the photo at the start (left: ${m.ord.textRightOfPhoto})` : ''}; no sideways scroll (${m.sw}); nothing outside the sections` : `pseudo-localised: no sideways scroll (${m.sw}), nothing outside the sections (${outside.length})`, ok, { m, outside: outside.slice(0, 5) })
      await shot(page, label.replace(' ', '-'))
      await close()
    }

    // ── 5 · [Chromium] CLS 0 and the hero's H1 as LCP; contrast ──
    if (engine === 'chromium') {
      const init = () => { window.__cls = 0; window.__lcp = []; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true }); new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lcp.push(e.element && e.element.tagName) }).observe({ type: 'largest-contentful-paint', buffered: true }) }
      for (const [label, url] of [['hero-section', HERO], ['preview', PREVIEW]]) {
        for (const [w, h] of [[1440, 1000], [390, 900]]) {
          const { page, close } = await open(url, w, h, { init, noStyle: true, reducedMotion: 'no-preference' })
          await page.waitForTimeout(1500)
          const lcp = await page.evaluate(() => window.__lcp[window.__lcp.length - 1])
          await page.evaluate(async s => { const target = document.querySelector(s).getBoundingClientRect().bottom + scrollY; for (let y = 0; y < target; y += 250) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 80)) } }, ORD)
          await page.waitForTimeout(1500)
          const cls = await page.evaluate(() => window.__cls)
          check(`chromium ${label} ${w}`, `the LCP element is the hero's H1 (${lcp}); CLS ${cls.toFixed(4)} loading and scrolling through both sections`, lcp === 'H1' && cls === 0, { lcp, cls })
          await close()
        }
      }
      const { page, close } = await open(PREVIEW, 1440, 1000)
      await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 50)) } })
      const pairs = [...await page.evaluate(contrast, ORD), ...await page.evaluate(contrast, '[data-hg-section="what-it-does"]')]
      note('contrast', 'pairs', pairs)
      console.log('  contrast (measured, orange on the cream): ' + pairs.map(p => `${p.name} ${p.ratio}:1 (${p.size} ${p.weight}, needs ${p.needs})${p.passes ? '' : ' ✗'}`).join('; '))
      await close()
    }

    // ── 6 · the photo: chosen, lazy, not fetched until near ──
    { const reqs = []
      const { page, close } = await open(HERO, 1440, 1000, { onRequest: r => { if (/landing%2Fordering|landing\/ordering/.test(r.url())) reqs.push(r.url()) } })
      await page.waitForTimeout(1200)
      const atLoad = reqs.length
      const img = await page.evaluate(s => { const i = document.querySelector(s).querySelector('img'); return i ? { loading: i.getAttribute('loading'), priority: i.getAttribute('fetchpriority'), alt: i.alt, w: i.getAttribute('width'), h: i.getAttribute('height'),
        preloaded: [...document.querySelectorAll('link[rel="preload"]')].some(l => /landing%2Fordering|landing\/ordering/.test(l.getAttribute('href') || l.getAttribute('imagesrcset') || '')) } : null }, ORD)
      await page.evaluate(s => document.querySelector(s).scrollIntoView(), ORD); await page.waitForTimeout(1500)
      // loading="lazy" leaves WHEN to the browser: one within its lazy-load distance of the screen (Chromium ~1250–2500px) is fetched at
      // load — as here, the section sitting just below the hero. So the check is the markup (lazy, not preloaded, not high priority, sized,
      // described); when it was requested is recorded, not judged.
      check(`${engine} photo`, img ? `the photo is lazy (${img.loading}), not preloaded (${!img.preloaded}), priority "${img.priority || 'auto'}", ${img.w} × ${img.h}, alt "${img.alt}" (requested at load: ${atLoad} — within the browser's lazy distance; after scrolling to it: ${reqs.length})` : 'the photo is NOT CHOSEN yet (its space is reserved, empty) — see the report',
        img && img.loading === 'lazy' && !img.preloaded && img.priority !== 'high' && img.w === '1600' && img.h === '1320' && img.alt && reqs.length >= 1, { img, atLoad, after: reqs.length })
      await close() }
    await browser.close()
  }

  // ── 7 · the live landing unchanged ──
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
  console.log(`\nlanding-ordering-1: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
