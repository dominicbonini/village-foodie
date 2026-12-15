#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-page-3-screens.cjs — landing-page-3 (9 December 2026, docs/landing-page-3-report.md)
// The new testimonial (components/public/landing/TestimonialNew.tsx) on the running dev server's /dev/landing-preview: a white band
// between the cream sections; the Pizzeria Gusto logo at the start (above, on phones), its size the live landing's or up to 15% bigger;
// the orange "MOBILE PIZZERIA OF THE YEAR" pill with "Regional winner", the quote, the owners and the business — the live testimonial's
// own words, exactly. Run by hand: node scripts/landing-page-3-screens.cjs (BASE, default http://localhost:3000; the live landing on
// LIVE, default http://hatchgrab.localhost:3000/uk; it never starts a server).
// Writes docs/landing-page-3/ (screenshots + checks.json; a re-run overwrites). FAILS (exit 1) when:
//   1 · a preview address does not answer 200;
//   2 · at 1440 / 768 / 390: the testimonial is missing, its band is not white or its neighbours not cream; the logo is not 0–15% above the
//       live landing's rendered size; the logo is not centred above the text (Dominic, 9 Dec 2026: everything centred, on every width);
//       the words differ from the live keys; the pill is not white bold capitals on the one orange; the quote is not regular-weight
//       upright navy (Dominic, 9 Dec 2026: "don't use bold"); anything in it is brown or another orange; something scrolls sideways;
//   3 · RTL (?country=ae&testimonial=1 — the testimonial is GB-only, so the dev switch shows it) is not right-to-left with the logo centred
//       above, or ?pseudo=1 overflows the section;
//   4 · [Chromium] any layout shift loading and scrolling the preview;
//   5 · the logo is not lazy, or is fetched before the section comes near;
//   6 · the live landing (LIVE) differs from docs/landing-preview-1's screenshots of it, pixel for pixel.
// Also MEASURED: the pill's white-on-orange contrast.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = process.env.OUT || path.join(REPO, 'docs/landing-page-3')   // landing-checks-refresh (10 Dec 2026): OUT overrides, so a re-run need not overwrite the round's evidence
const BASE = process.env.BASE || 'http://localhost:3000'
const LIVE = process.env.LIVE || 'http://hatchgrab.localhost:3000/uk'
const PREVIEW = `${BASE}/dev/landing-preview`
const SEL = '[data-hg-section="testimonial"]'
const WORDS = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/ns/en-GB/landing.json'), 'utf8')).testimonial
const QUOTED = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8')).landingNew.testimonial.quoted   // landing-checks-refresh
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
  const req = http.get(url, { timeout: 240000 }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)) })
  req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout')))
})

function read(sel) {
  const sec = document.querySelector(sel); if (!sec) return null
  const q = s => sec.querySelector(s), cs = el => getComputedStyle(el), R = el => el.getBoundingClientRect()
  const logo = q('img'), text = q('blockquote').parentElement, pill = q('[class*="pill"]'), scope = q('[class*="scope"]'), quote = q('blockquote')
  const lr = R(logo), tr = R(text)
  const prev = sec.previousElementSibling, next = sec.nextElementSibling
  const bg = el => el ? cs(el).backgroundColor : null
  const tokens = cs(sec)
  const strays = [...sec.querySelectorAll('*')].flatMap(el => [cs(el).color, cs(el).backgroundColor].filter(v => {
    const m = (v.match(/[\d.]+/g) || []).map(Number); if (m.length < 3 || (m.length > 3 && m[3] === 0)) return false
    const [r, g, b] = m; const brown = r > g && g > b && r < 200 && r - b > 40   // brown: a dark warm colour
    const orange = r > 200 && g > 80 && g < 140 && b < 60 && v !== 'rgb(242, 107, 29)'
    return brown || orange }))
  return {
    sw: document.documentElement.scrollWidth, dir: sec.dir, bg: bg(sec), prevBg: bg(prev), nextBg: bg(next), prev: prev && prev.dataset.hgSection, next: next && next.dataset.hgSection,
    logo: { w: +lr.width.toFixed(1), h: +lr.height.toFixed(1), alt: logo.alt, loading: logo.getAttribute('loading') },
    logoStart: getComputedStyle(sec).direction === 'rtl' ? lr.left >= tr.right - 1 : lr.right <= tr.left + 1, centredV: Math.abs((lr.top + lr.bottom) / 2 - (tr.top + tr.bottom) / 2) <= 2,
    above: lr.bottom <= tr.top + 1, centredH: Math.abs((lr.left + lr.right) / 2 - (R(sec).left + R(sec).right) / 2) <= 2,
    words: { award: pill.textContent, scope: scope.textContent, quote: quote.textContent, byline: q('[class*="byline"]').textContent, business: q('[class*="business"]').textContent },
    pill: { bg: cs(pill).backgroundColor, color: cs(pill).color, weight: cs(pill).fontWeight, transform: cs(pill).textTransform, size: cs(pill).fontSize },
    // Dominic, 9 Dec 2026: "Regional winner" below the pill; the pill's text the size of the owners' line
    scopeBelow: R(scope).top >= R(pill).bottom - 1, pillAsByline: cs(pill).fontSize === cs(q('[class*="byline"]')).fontSize,
    businessBelow: R(q('[class*="business"]')).top >= R(q('[class*="byline"]')).bottom - 1,   // Dominic, 9 Dec 2026: "Pizzeria Gusto" under the owners
    scopeStyle: { color: cs(scope).color, weight: cs(scope).fontWeight },
    quoteStyle: { color: cs(quote).color, weight: cs(quote).fontWeight, style: cs(quote).fontStyle, size: cs(quote).fontSize },
    orange: tokens.getPropertyValue('--hg-orange').trim(), navy: tokens.getPropertyValue('--hg-navy').trim(), strays,
  }
}

;(async () => {
  for (const u of [PREVIEW, `${PREVIEW}?pseudo=1`, `${PREVIEW}?country=ae&testimonial=1`]) {
    let s; try { s = await get(u) } catch (e) { s = e.message }
    check('server', `${u.replace(BASE, '')} → ${s}`, s === 200)
  }
  const pw = require('playwright')
  const { PNG } = require('pngjs')

  // the live landing's logo size (the reference: 0–15% above it)
  const liveLogo = {}
  { const b = await pw.chromium.launch()
    for (const w of [1440, 768, 390]) { const p = await b.newPage({ viewport: { width: w, height: 900 } })
      await p.goto(LIVE, { waitUntil: 'networkidle', timeout: 240000 })
      await p.evaluate(() => document.querySelector('.quote-logo').scrollIntoView()); await p.waitForTimeout(600)
      liveLogo[w] = await p.evaluate(() => { const r = document.querySelector('.quote-logo').getBoundingClientRect(); return { w: +r.width.toFixed(1), h: +r.height.toFixed(1) } })
      await p.close() }
    await b.close() }
  note('live', 'logo', liveLogo)

  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    const open = async (url, w, h, opts = {}) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
      const page = await ctx.newPage()
      if (opts.init) await page.addInitScript(opts.init)
      if (opts.onRequest) page.on('request', opts.onRequest)
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      if (!opts.noStyle) await page.addStyleTag({ content: 'nextjs-portal{display:none!important} [data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}' })
      return { page, close: () => ctx.close() }
    }
    const shot = async (page, name) => { const el = await page.$(SEL); if (!el) return; const p = path.join(OUT, `${name}-${engine}.png`); await el.screenshot({ path: p }); console.log('    ' + path.relative(REPO, p)) }
    const toSection = page => page.evaluate(async s => { const el = document.querySelector(s); if (!el) return; const target = el.getBoundingClientRect().top + scrollY - 200; for (let y = 0; y < target; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 40)) } window.scrollTo(0, target) }, SEL)

    for (const [w, h] of [[1440, 1000], [768, 1100], [390, 900]]) {
      const { page, close } = await open(PREVIEW, w, h)
      await toSection(page); await page.waitForTimeout(800)
      const m = await page.evaluate(read, SEL)
      if (!m) { check(`${engine} ${w}`, 'the new testimonial is on the preview', false); await close(); continue }
      const L = liveLogo[w], desk = w >= 760
      const sizeOk = m.logo.w >= L.w - 0.5 && m.logo.w <= L.w * 1.15 + 0.5 && m.logo.h >= L.h - 0.5 && m.logo.h <= L.h * 1.15 + 0.5
      check(`${engine} ${w}`, `a white band (${m.bg}) between cream sections (${m.prev} ${m.prevBg} / ${m.next} ${m.nextBg}); no sideways scroll (${m.sw})`,
        m.bg === 'rgb(255, 255, 255)' && m.prevBg === 'rgb(255, 249, 243)' && m.nextBg === 'rgb(255, 249, 243)' && m.sw <= w, m)
      check(`${engine} ${w}`, `the logo ${m.logo.w} × ${m.logo.h} (live ${L.w} × ${L.h}: +${Math.round((m.logo.w / L.w - 1) * 1000) / 10}%, ≤ 15%), alt "${m.logo.alt}", ${m.logo.loading}; centred above the text (${m.above}, ${m.centredH}) — Dominic, 9 Dec 2026: everything centred, the logo above, on every width`,
        sizeOk && m.logo.alt === 'Pizzeria Gusto' && m.logo.loading === 'lazy' && m.above && m.centredH, { logo: m.logo, live: L, desk })
      if (w === 1440) {
        const wd = m.words
        check(`${engine} words`, 'the live testimonial\'s words, exactly (award, scope, quote, byline, business)',
          // landing-checks-refresh (10 Dec 2026): since landing-page-10 the quote is wrapped in the language's quotation marks by the new key
          // landingNew.testimonial.quoted ("“{quote}”" in English) — the live words inside them are unchanged
          wd.award === WORDS.award && wd.scope === WORDS.awardScope && wd.quote === QUOTED.replace('{quote}', WORDS.quote) && wd.byline === WORDS.byline && wd.business === WORDS.business, { wd, WORDS })
        check(`${engine} style`, `pill: ${m.pill.color} bold (${m.pill.weight}) ${m.pill.transform} ${m.pill.size} (the owners' size: ${m.pillAsByline}) on ${m.pill.bg}, "Regional winner" below it (${m.scopeBelow}); "Regional winner" ${m.scopeStyle.color} ${m.scopeStyle.weight}; the quote ${m.quoteStyle.size} ${m.quoteStyle.weight} ${m.quoteStyle.style} ${m.quoteStyle.color}; no brown or other orange (${m.strays.length})`,
          m.pill.bg === 'rgb(242, 107, 29)' && m.pill.color === 'rgb(255, 255, 255)' && +m.pill.weight >= 700 && m.pill.transform === 'uppercase'
          && m.scopeStyle.color === 'rgb(15, 36, 64)' && +m.scopeStyle.weight >= 700 && m.quoteStyle.color === 'rgb(15, 36, 64)' && m.quoteStyle.weight === '400' && m.quoteStyle.style === 'normal' && m.strays.length === 0 && m.scopeBelow && m.pillAsByline && m.businessBelow, m)
      }
      note(`${engine} ${w}`, 'testimonial', m)
      await shot(page, `testimonial-${w}`)
      await close()
    }

    // RTL (the dev switch shows the GB-only testimonial) and pseudo
    for (const [label, q, w, h] of [['rtl 1440', '?country=ae&testimonial=1', 1440, 1000], ['rtl 390', '?country=ae&testimonial=1', 390, 900], ['pseudo 1440', '?pseudo=1', 1440, 1000], ['pseudo 390', '?pseudo=1', 390, 900]]) {
      const { page, close } = await open(PREVIEW + q, w, h)
      await toSection(page); await page.waitForTimeout(800)
      const m = await page.evaluate(read, SEL)
      const outside = await page.evaluate(s => { const sec = document.querySelector(s); if (!sec) return ['missing']; const sr = sec.getBoundingClientRect(); return [...sec.querySelectorAll('*')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < sr.left - 1 || b.right > sr.right + 1) }).map(e => e.tagName) }, SEL)
      const rtl = label.startsWith('rtl')
      check(`${engine} ${label}`, rtl ? `RTL (dir ${m && m.dir}): the logo centred above the text (${m && m.above}, ${m && m.centredH}); no sideways scroll (${m && m.sw}); nothing outside (${outside.length})` : `pseudo: no sideways scroll (${m && m.sw}); nothing outside the section (${outside.length})`,
        m && m.sw <= w && outside.length === 0 && (!rtl || (m.dir === 'rtl' && m.above && m.centredH)), { m, outside })
      await shot(page, label.replace(' ', '-'))
      await close()
    }

    // the logo is lazy: not fetched at load, fetched on approach
    { const reqs = []
      const { page, close } = await open(PREVIEW, 1440, 1000, { onRequest: r => { if (/gusto-logo/.test(r.url())) reqs.push(r.url()) } })
      await page.waitForTimeout(1200)
      const atLoad = reqs.length
      await toSection(page); await page.waitForTimeout(1500)
      check(`${engine} lazy`, `the logo: requested at load ${atLoad}, near the section ${reqs.length}`, atLoad === 0 && reqs.length >= 1, { atLoad, after: reqs.length })
      await close() }

    if (engine === 'chromium') {
      const init = () => { window.__cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true }) }
      for (const [w, h] of [[1440, 1000], [390, 900]]) {
        const { page, close } = await open(PREVIEW, w, h, { init, noStyle: true })
        await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 250) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 70)) } })
        await page.waitForTimeout(1500)
        const cls = await page.evaluate(() => window.__cls)
        check(`chromium ${w}`, `CLS ${cls.toFixed(4)} loading and scrolling the preview`, cls === 0, cls)
        // the pill's contrast (white on the orange)
        if (w === 1440) {
          const c = await page.evaluate(s => { const p = document.querySelector(s + ' [class*="pill"]'), cs = getComputedStyle(p); const rgb = v => (v.match(/[\d.]+/g) || []).slice(0, 3).map(Number)
            const lum = ([r, g, b]) => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
            const [a, b] = [lum(rgb(cs.color)), lum(rgb(cs.backgroundColor))].sort((x, y) => y - x); return { ratio: +((a + 0.05) / (b + 0.05)).toFixed(2), size: cs.fontSize, weight: cs.fontWeight } }, SEL)
          note('contrast', 'pill', c)
          console.log(`  contrast: the pill, white on the orange, ${c.ratio}:1 at ${c.size} ${c.weight} (needs 4.5)${c.ratio >= 4.5 ? '' : ' ✗'}`)
        }
        await close()
      }
    }
    await browser.close()
  }

  // the live landing unchanged
  { const b = await pw.chromium.launch()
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
  console.log(`\nlanding-page-3: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
