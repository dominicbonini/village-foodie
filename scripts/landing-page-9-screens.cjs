#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-page-9-screens.cjs — landing-page-9 (9 December 2026, docs/landing-page-9-report.md)
// (A) the feature strip's four headings in the card-title typeface at medium weight; (B) the ordering section's new photo (Kyle Nieber's
// "Sammich" queue). On the running dev server's /dev/landing-preview (it never starts one; BASE default http://localhost:3000, LIVE default
// http://hatchgrab.localhost:3000/uk). Writes docs/landing-page-9/ (screenshots + checks.json). FAILS when:
//   1 · the preview's server HTML lacks the new photo (next/image URL of /landing/ordering/ordering-sammich-queue.jpg, width 1600, height
//       1320, loading="lazy", the translated alt) or still names the old file; the file itself is not 1600 × 1320; the old file still serves;
//   A · [1440 / 768 / 390, Chromium + WebKit, also RTL and ?pseudo=1] a strip heading's font-family differs from the REFERENCE card title's
//       (REF=more: "More than just online ordering" card titles — the default and Dominic's 1A; REF=wid: "What it does" card titles), or its weight is
//       outside 500–600, its letter-spacing is not normal, its size is not 20–22px (desktop) / 18px (phones; Dominic's 2B), its line-height is not
//       ~1.3 (1.25–1.35); the short lines changed (17px grey on desktop, hidden on phones);
//   B · the photo is not the new file, not lazy, preloaded or high priority; its box is not 4 : 3.3 with a 16px radius and object-fit cover;
//       its box changes height when the image arrives; at 1440 with a 2× screen its loaded natural width is below 1200;
//   C · the page scrolls sideways; [Chromium] CLS > 0 scrolling past both sections (1440 / 768 / 390);
//   D · the live landing differs from docs/landing-preview-1's screenshots (1440 / 390), pixel for pixel.
// Not pass/fail, listed in checks.json → evidence.headings: every heading and card title in the new sections, with its typeface and weight.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = process.env.OUT || path.join(REPO, 'docs/landing-page-9')   // landing-checks-refresh (10 Dec 2026): OUT overrides, so a re-run need not overwrite the round's evidence
const BASE = process.env.BASE || 'http://localhost:3000'
const LIVE = process.env.LIVE || 'http://hatchgrab.localhost:3000/uk'
const REF = process.env.REF === 'wid' ? 'wid' : 'more'
const PREVIEW = `${BASE}/dev/landing-preview`
const NEW_FILE = '/landing/ordering/ordering-sammich-queue.jpg', OLD_FILE = '/landing/ordering/ordering-food-truck.jpg'
const STRIP = '[data-hg-section="feature-strip"]', ORDER = '[data-hg-section="ordering"]'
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
  const req = http.get(url, { timeout: 240000 }, res => { const c = []; res.on('data', d => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c) })) })
  req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout')))
})
const jpegSize = buf => { // the SOFn frame's height and width
  for (let i = 2; i < buf.length;) { if (buf[i] !== 0xFF) return null; const m = buf[i + 1], len = buf.readUInt16BE(i + 2)
    if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) }
    i += 2 + len }
  return null
}

// ── in the page: the strip's headings and lines, the reference card titles, the photo ──
function measure({ strip, order }) {
  const cs = e => getComputedStyle(e)
  const fam = e => cs(e).fontFamily
  const first = s => document.querySelector(s)
  const st = document.querySelector(strip)
  const heads = [...st.querySelectorAll('h2') /* a11y-1 (17 Dec 2026): the strip's headings are h2 (were h3) */].map(h => { const s = cs(h); return { text: h.textContent.trim(), family: s.fontFamily, weight: +s.fontWeight, size: parseFloat(s.fontSize), ls: s.letterSpacing, lh: parseFloat(s.lineHeight) / parseFloat(s.fontSize) } })
  const lines = [...st.querySelectorAll('p')].map(p => { const s = cs(p); return { display: s.display, size: s.fontSize, color: s.color } })
  const more = first('[data-hg-section="more-built-in"] h3'), wid = first('[data-hg-section="what-it-does"] h3')
  const sec = document.querySelector(order), box = sec.querySelector('[data-photo]'), img = box && box.querySelector('img')
  const br = box.getBoundingClientRect()
  return {
    heads, lines,
    ref: { more: more && { family: fam(more), weight: cs(more).fontWeight }, wid: wid && { family: fam(wid), weight: cs(wid).fontWeight } },
    photo: img && { src: img.getAttribute('src'), loading: img.getAttribute('loading'), fetchpriority: img.getAttribute('fetchpriority'), alt: img.alt, w: img.getAttribute('width'), h: img.getAttribute('height'), fit: cs(img).objectFit },
    box: { w: br.width, h: br.height, radius: cs(box).borderTopLeftRadius },
    preload: [...document.querySelectorAll('link[rel="preload"]')].some(l => (l.getAttribute('href') || l.getAttribute('imagesrcset') || '').includes('ordering-')),
    sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
  }
}

// ── in the page: every heading and card title in the new sections (A2's list) ──
function headingAudit() {
  const out = []
  for (const sec of document.querySelectorAll('[data-hg-section]')) for (const e of sec.querySelectorAll('h1, h2, h3, h4, [class*="itle"], [class*="name"], [class*="Head"]')) {
    if (e.closest('svg') || !e.getClientRects().length) continue
    const s = getComputedStyle(e)
    out.push({ section: sec.dataset.hgSection, tag: e.tagName, cls: String(e.className).replace(/^.*?__/, '').slice(0, 30), text: e.textContent.trim().slice(0, 44), family: s.fontFamily.split(',')[0].replace(/"/g, ''), weight: s.fontWeight, size: s.fontSize })
  }
  const seen = new Set()
  return out.filter(o => { const k = `${o.section}|${o.cls}|${o.family}|${o.weight}`; if (seen.has(k)) return false; seen.add(k); return true })
}

;(async () => {
  console.log(`landing-page-9 · ${PREVIEW} · live ${LIVE} · reference card title: ${REF}`)
  const { PNG } = require('pngjs')
  const pw = require('playwright')

  // ── 1 · the server HTML and the files ──
  {
    const r = await get(PREVIEW), html = r.body.toString()
    const enc = encodeURIComponent(NEW_FILE)
    const tag = (html.match(new RegExp(`<img[^>]*${enc.replace(/[.%]/g, m => '\\' + m)}[^>]*>`)) || [''])[0]
    check('server', `${PREVIEW} → ${r.status}; the ordering <img> is next/image of ${NEW_FILE}`, r.status === 200 && !!tag, tag.slice(0, 200))
    // landing-checks-refresh (10 Dec 2026): the photo's own alt text, queued by landing-page-9 for the next translation round, arrived with
    // landing-i18n-1 as landingNew.ordering.photoAlt ("Customers queuing at a food truck’s serving window") — read from messages/en-GB.json
    const ALT = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8')).landingNew.ordering.photoAlt
    check('server', `the <img> has width="1600" height="1320" loading="lazy", no fetchpriority="high", alt "${ALT}" (landingNew.ordering.photoAlt)`,
      /width="1600"/.test(tag) && /height="1320"/.test(tag) && /loading="lazy"/.test(tag) && !/fetchpriority="high"/i.test(tag) && tag.includes(`alt="${ALT}"`), tag.slice(0, 300))
    check('server', `the old file's name is nowhere in the preview's HTML`, !html.includes('ordering-food-truck'))
    const f = await get(`${BASE}${NEW_FILE}`), size = f.status === 200 && jpegSize(f.body)
    check('files', `${NEW_FILE} → ${f.status}, ${size && `${size.w} × ${size.h}`}, ${Math.round(f.body.length / 1024)} KB (natural width ≥ 1200)`, f.status === 200 && size && size.w === 1600 && size.h === 1320)
    const o = await get(`${BASE}${OLD_FILE}`)
    check('files', `${OLD_FILE} no longer served (${o.status})`, o.status === 404)
  }

  // ── A / B / C · per engine and width ──
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    for (const [label, q, w, h] of [['1440', '', 1440, 1000], ['768', '', 768, 1024], ['390', '', 390, 860], ['rtl 1440', '?country=ae', 1440, 1000], ['rtl 390', '?country=ae', 390, 860], ['pseudo 1440', '?pseudo=1', 1440, 1000], ['pseudo 390', '?pseudo=1', 390, 860]]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
      const page = await ctx.newPage()
      await page.goto(PREVIEW + q, { waitUntil: 'networkidle', timeout: 240000 })
      await page.addStyleTag({ content: '[data-dev-toolbar], nextjs-portal { display: none !important; }' })
      await page.evaluate(() => document.fonts.ready)
      const before = await page.evaluate(measure, { strip: STRIP, order: ORDER })
      // scroll the photo in and wait for it
      await page.locator(`${ORDER} [data-photo] img`).scrollIntoViewIfNeeded()
      await page.waitForFunction(s => { const i = document.querySelector(s); return i && i.complete && i.naturalWidth > 0 }, `${ORDER} [data-photo] img`, { timeout: 60000 })
      const loaded = await page.evaluate(s => { const i = document.querySelector(s); return { nw: i.naturalWidth, nh: i.naturalHeight, current: i.currentSrc } }, `${ORDER} [data-photo] img`)
      const m = await page.evaluate(measure, { strip: STRIP, order: ORDER })
      const scope = `${engine} ${label}`, phone = w < 760
      const ref = m.ref[REF]

      // A · the strip's headings
      const famOk = m.heads.every(x => ref && x.family === ref.family)
      check(scope, `A · strip headings' font-family = the ${REF === 'more' ? '"More than just online ordering"' : '"What it does"'} card titles' (${ref && ref.family.split(',')[0]}): ${[...new Set(m.heads.map(x => x.family.split(',')[0]))].join(' / ')}`, famOk, m.heads.map(x => x.family))
      check(scope, `A · weight ${phone ? 500 : 400} (landing-page-13: regular; landing-page-14: 500 on phones): ${m.heads.map(x => x.weight).join(' / ')}`, m.heads.every(x => x.weight === (phone ? 500 : 400)))
      check(scope, `A · letter-spacing normal: ${[...new Set(m.heads.map(x => x.ls))].join(' / ')}`, m.heads.every(x => x.ls === 'normal' || x.ls === '0px'))
      const [lo, hi] = phone ? [14, 14] : [22, 22]   // landing-page-14: 22px desktop, 14px / 500 on phones (one row of four); landing-page-13: 24px on desktop (was 20–22); Dominic, 9 Dec 2026 (2B): 18px on phones; landing-page-12 (Dominic, 10 Dec 2026): 17px / 500 on phones (landing-checks-refresh)
      check(scope, `A · size ${lo}–${hi}px: ${[...new Set(m.heads.map(x => x.size))].join(' / ')}px; line-height ${[...new Set(m.heads.map(x => x.lh.toFixed(2)))].join(' / ')} (1.2 desktop / 1.25 phones — landing-page-14)`,
        m.heads.every(x => x.size >= lo && x.size <= hi && Math.abs(x.lh - (phone ? 1.25 : 1.2)) < 0.01))
      check(scope, `A · the short lines: ${phone ? 'hidden on phones' : '16px #5D6472 (landing-page-13)'} (${[...new Set(m.lines.map(l => `${l.display} ${l.size} ${l.color}`))].join(' / ')})`,
        m.lines.length === 4 && m.lines.every(l => phone ? l.display === 'none' : l.display !== 'none' && l.size === '16px' && l.color === 'rgb(93, 100, 114)'))

      // B · the photo
      const p = m.photo
      check(scope, `B · the photo is the new file, loading="lazy", not preloaded, no high priority (current ${loaded.current.slice(BASE.length, BASE.length + 70)})`,
        p && decodeURIComponent(p.src).includes(NEW_FILE) && decodeURIComponent(loaded.current).includes(NEW_FILE) && p.loading === 'lazy' && p.fetchpriority !== 'high' && !m.preload, { p, preload: m.preload })
      check(scope, `B · box ${m.box.w.toFixed(1)} × ${m.box.h.toFixed(1)} (4 : 3.3 → ratio ${(m.box.w / m.box.h).toFixed(4)}), radius ${m.box.radius}, object-fit ${p && p.fit}; the same height before the image arrived (${before.box.h.toFixed(1)})`,
        Math.abs(m.box.w / m.box.h - 4 / 3.3) < 0.01 && m.box.radius === '16px' && p && p.fit === 'cover' && Math.abs(before.box.h - m.box.h) < 0.5)
      note('srcs', scope, loaded.current.slice(BASE.length))
      check(scope, `B · loaded: natural ${loaded.nw} × ${loaded.nh} (next/image's ${phone ? 'phone' : 'desktop'} candidate at 1×), alt "${p && p.alt}"`, loaded.nw > 0 && p && p.alt.length > 0)

      // C · no sideways scroll
      check(scope, `C · no sideways scroll (scrollWidth ${m.sw} ≤ ${m.cw})`, m.sw <= m.cw)

      // screenshots: the two sections, clipped to the viewport's width
      // (after every measurement) the sticky header kept out of the section shots: a full-page capture otherwise paints it over them
      await page.addStyleTag({ content: '[data-landing-header] { position: static !important; }' })
      for (const [name, sel] of [['strip', STRIP], ['ordering', ORDER]]) {
        const bb = await page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { y: r.top + scrollY, height: r.height } }, sel)
        await page.screenshot({ path: path.join(OUT, `${engine}-${label.replace(' ', '-')}-${name}.png`), clip: { x: 0, y: Math.round(bb.y), width: w, height: Math.ceil(bb.height) }, fullPage: true })
      }
      if (engine === 'chromium' && label === '1440') note('headings', 'list', await page.evaluate(headingAudit))
      if (engine === 'chromium' && label === '390') note('headings', 'list390', await page.evaluate(headingAudit))
      await ctx.close()
    }

    // B · a 2× screen at 1440: the loaded candidate's width ≥ 1200
    { const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2, reducedMotion: 'reduce' }), page = await ctx.newPage()
      await page.goto(PREVIEW, { waitUntil: 'networkidle', timeout: 240000 })
      await page.locator(`${ORDER} [data-photo] img`).scrollIntoViewIfNeeded()
      await page.waitForFunction(s => { const i = document.querySelector(s); return i && i.complete && i.naturalWidth > 0 }, `${ORDER} [data-photo] img`, { timeout: 60000 })
      const r = await page.evaluate(s => { const i = document.querySelector(s); return { nw: i.naturalWidth, nh: i.naturalHeight, cur: i.currentSrc } }, `${ORDER} [data-photo] img`)
      // naturalWidth of a srcset image is in CSS pixels (the file's width ÷ its density), so decode the fetched candidate itself
      const f = await new Promise((res, rej) => http.get(r.cur, { headers: { Accept: 'image/jpeg' }, timeout: 240000 }, x => { const c = []; x.on('data', d => c.push(d)); x.on('end', () => res(Buffer.concat(c))) }).on('error', rej))
      const dim = jpegSize(f)
      check(`${engine} 1440 @2x`, `B · on a 2× screen the browser loads ${r.cur.slice(BASE.length)}: the file is ${dim && `${dim.w} × ${dim.h}`} (≥ 1200 wide; naturalWidth reports ${r.nw} CSS px)`, dim && dim.w >= 1200, { ...r, dim })
      await ctx.close() }

    // C · [Chromium] CLS 0 scrolling past both sections
    if (engine === 'chromium') {
      const init = () => { window.__cls = 0; window.__shifts = []; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__cls += e.value; window.__shifts.push(+e.value.toFixed(4)) } }).observe({ type: 'layout-shift', buffered: true }) }
      for (const [w, h] of [[1440, 1000], [768, 1024], [390, 860]]) {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'no-preference' }), page = await ctx.newPage()
        await page.addInitScript(init)
        await page.goto(PREVIEW, { waitUntil: 'networkidle', timeout: 240000 })
        await page.evaluate(async s => { const el = document.querySelector(s), target = el.getBoundingClientRect().top + scrollY + el.offsetHeight; for (let y = 0; y < target; y += 300) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)) } window.scrollTo(0, target) }, ORDER)
        await page.waitForTimeout(2500)
        const r = await page.evaluate(() => ({ cls: window.__cls, shifts: window.__shifts }))
        check(`chromium ${w}`, `C · CLS ${r.cls.toFixed(4)} loading and scrolling past the strip and the ordering section`, r.cls === 0, r)
        await ctx.close()
      }
    }
    await browser.close()
  }

  // ── D · the live landing unchanged ──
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
      check('live', `D · ${LIVE} at ${w}: the same size as before (${c.width} × ${c.height}) and ${diff} differing pixels`, a.width === c.width && a.height === c.height && diff === 0, { diff })
      await ctx.close()
    }
    await b.close() }

  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ base: BASE, live: LIVE, ref: REF, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nlanding-page-9: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
