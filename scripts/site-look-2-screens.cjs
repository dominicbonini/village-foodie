#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/site-look-2-screens.cjs — site-look-2 (9 December 2026, docs/site-look-2-report.md)
// The marketing pages' "new look" switch (site-look-1) now also brings the landing's ONE orange (#F26B1D) and ONE navy (#0F2440) into the
// page bodies (components/public/landing/site-look.css), and /features' phone rows a 16px "+" (− when open), "Coming soon" pills with
// space between them, the trial note without its 🎁 and closer to the words above. On the running dev server (it never starts one;
// H default http://hatchgrab.localhost:3000). Reads docs/site-look-1/baseline/ (full-page captures, switch OFF, taken before site-look-1).
// Writes docs/site-look-2/ (screenshots + checks.json). FAILS when:
//   1 · [Chromium + WebKit, 1440 / 390, switch ON] any rendered colour on a marketing page — text, background, borders, outline, text
//       decoration, box shadow, gradient, SVG fill / stroke, ::before / ::after — is the old amber #EF8B2C (any alpha), or one of the other
//       colours this round replaces (#16314F, #D9741A, #B45309, #1A2233, #FDF1E4, #FEF1E7, #F6D2B4, #F97316, #EA580C, #FFEDD5, #9A3412,
//       #FFF7ED); /compare is scanned again after its buttons are clicked (the browser re-writes their inline styles); a hovered
//       .btn-primary is not the new hover shade #D55E1A;
//   2 · [Chromium 1440 / 390] switch OFF: any marketing page differs by one pixel from its site-look-1 baseline;
//   3 · [Chromium + WebKit 390, also RTL /ae and ?pseudo=1] /features' compact rows: the mark before a feature name is not a 16px grey
//       (#6B7280) "+" in a 24 × 24 box at the row's start (the right in RTL), not visible, or does not become "−" (its upright bar scaled
//       to 0) when the row opens and "+" again when it closes; the row is not a button with aria-expanded, or Enter / Space do not open
//       and close it; the open / close takes no 150ms transition (none under reduced motion); the English pills do not read "Coming
//       soon", touch (less than 4px apart), spill their words or are not fully rounded; the trial note has an emoji or sits more than
//       20px below the words above it (phones); the hint "Tap a feature to see what it does." is missing;
//   4 · [Chromium 1440 / 390] the truck ordering page, the operator sign-in (where the dashboard sends a signed-out visitor), the kitchen
//       screen and the dashboard differ from their baselines with the switch ON; the live landing /uk differs (switch ON);
//   5 · any page scrolls sideways (switch ON); [Chromium] CLS > 0 loading and scrolling with the switch ON.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/site-look-2'), BASE_DIR = path.join(REPO, 'docs/site-look-1/baseline')
const H = process.env.H || 'http://hatchgrab.localhost:3000'
fs.mkdirSync(OUT, { recursive: true })

const PAGES = [['features', '/uk/features'], ['faq', '/uk/faq'], ['compare', '/uk/compare'], ['about', '/about'], ['contact', '/contact'],
  ['terms', '/terms'], ['privacy', '/privacy'], ['country-terms', '/country-terms'], ['de-terms', '/de/terms'],
  ['comparison', '/uk/comparison/food-truck-ordering-system'], ['ae-features', '/ae/features'], ['de-features', '/de/features']]
const EXCLUDED = [['ex-order', '/trucks/test-kitchen/order', 'truck ordering page'], ['ex-login', '/login', 'operator sign-in (where /dashboard sends a signed-out visitor)'],
  ['ex-kds', '/kds/abc123', 'kitchen screen (signed out → /login)'], ['ex-dashboard', '/dashboard', 'operator dashboard (signed out → /login)']]
// + Decision 2B (Dominic, 9 Dec 2026): the live blue-grey text colours (--ink, --ink-soft, --ink-faint, --hero-grey) are replaced too
const OLD = ['#EF8B2C', '#16314F', '#D9741A', '#B45309', '#1A2233', '#FDF1E4', '#FEF1E7', '#F6D2B4', '#F97316', '#EA580C', '#FFEDD5', '#9A3412', '#FFF7ED', '#2C4766', '#5F7A99', '#9AAFC4', '#3E5472']

const results = {}, evidence = {}
let failed = 0
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${scope}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 700)}` : ''}`)
}
const note = (scope, key, value) => { (evidence[scope] ||= {})[key] = value }

// ── in the page: every rendered colour; the old ones found, and the remaining orange / navy kinds (for the report) ──
function scanColours(OLD) {
  const parse = c => { const m = c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/); return m && { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } }
  const hex = ({ r, g, b }) => '#' + [r, g, b].map(x => Math.round(x).toString(16).padStart(2, '0')).join('').toUpperCase()
  const hsl = ({ r, g, b }) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0; if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60 } return { h, s, l } }
  const kind = x => { const { h, s, l } = hsl(x); if (h >= 10 && h <= 48 && s > .45 && l > .3 && l < .97) return 'orange'; if (h >= 195 && h <= 240 && s > .25 && l < .32) return 'navy'; return null }
  const old = [], other = {}
  const area = e => e.closest('[data-landing-header]') ? 'header' : e.closest('[data-new-footer]') ? 'footer' : 'body'
  const name = e => `${e.tagName.toLowerCase()}.${String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).trim().split(/\s+/).slice(0, 2).join('.')}`
  const look = (e, s, where) => {
    const b = (side) => s[`border${side}Width`] !== '0px' && s[`border${side}Style`] !== 'none' ? s[`border${side}Color`] : ''
    const props = { color: s.color, background: s.backgroundColor, 'border-top': b('Top'), 'border-right': b('Right'), 'border-bottom': b('Bottom'), 'border-left': b('Left'),
      outline: s.outlineStyle !== 'none' && s.outlineWidth !== '0px' ? s.outlineColor : '', decoration: s.textDecorationLine !== 'none' ? s.textDecorationColor : '',
      fill: e instanceof SVGElement ? s.fill : '', stroke: e instanceof SVGElement && s.stroke !== 'none' ? s.stroke : '' }
    for (const [i, c] of (s.boxShadow.match(/rgba?\([^)]*\)/g) || []).entries()) props[`shadow${i}`] = c
    for (const [i, c] of (s.backgroundImage.match(/rgba?\([^)]*\)/g) || []).entries()) props[`gradient${i}`] = c
    for (const [k, v] of Object.entries(props)) {
      if (!v) continue
      const x = parse(v); if (!x || x.a === 0) continue
      if (k === 'color' && where === '' && !(e instanceof SVGElement) && ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue
      const hx = hex(x)
      if (OLD.includes(hx)) old.push({ area: area(e), el: name(e) + where, prop: k, colour: hx, alpha: x.a })
      else { const t = kind(x); if (t) { const key = `${area(e)} ${t} ${hx} ${k} ${name(e)}${where}`; other[key] = (other[key] || 0) + 1 } }
    }
  }
  for (const e of document.querySelectorAll('body *')) {
    if (!e.getClientRects().length || e.closest('[data-dev-toolbar], nextjs-portal')) continue
    const s = getComputedStyle(e); if (s.visibility === 'hidden') continue
    look(e, s, '')
    for (const p of ['::before', '::after']) { const ps = getComputedStyle(e, p); if (ps.content && ps.content !== 'none' && ps.content !== 'normal') look(e, ps, p) }
  }
  return { old: old.slice(0, 12), oldCount: old.length, other, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }
}

;(async () => {
  console.log(`site-look-2 · ${H}`)
  const pw = require('playwright')
  const { PNG } = require('pngjs')
  const HIDE = 'nextjs-portal,[data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}'
  const ctxOf = async (browser, w, { on = false, pseudo = false, reducedMotion = 'reduce', h } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h ?? (w < 500 ? 900 : 1000) }, deviceScaleFactor: 1, reducedMotion })
    const cookies = []
    if (on) cookies.push({ name: 'hg-look', value: 'new', url: H })
    if (pseudo) cookies.push({ name: 'hg-look-pseudo', value: '1', url: H })
    if (cookies.length) await ctx.addCookies(cookies)
    return ctx
  }
  // site-look-1's baseline capture, exactly (walk the page, fonts, 1.2 s, full page, animations off)
  const capture = async (page, url, file) => {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
    await page.addStyleTag({ content: HIDE })
    await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 100)) } window.scrollTo(0, 0) })
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(1200)
    await page.screenshot({ path: file, fullPage: true, animations: 'disabled' })
    return PNG.sync.read(fs.readFileSync(file))
  }
  const diffAll = (a, c) => { if (a.width !== c.width || a.height !== c.height) return -1; let d = 0; for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== c.data[i] || a.data[i + 1] !== c.data[i + 1] || a.data[i + 2] !== c.data[i + 2]) d++; return d }
  const vs = (name, w, img) => { const ref = path.join(BASE_DIR, `${name}-${w}.png`); return fs.existsSync(ref) ? diffAll(PNG.sync.read(fs.readFileSync(ref)), img) : -2 }

  // ── 1 · colours with the switch ON (and 5 · sideways scroll), Chromium + WebKit ──
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    for (const [name, p] of PAGES) for (const w of [1440, 390]) {
      const scope = `${engine} ${w}`
      const ctx = await ctxOf(browser, w, { on: true }), page = await ctx.newPage()
      await page.goto(H + p, { waitUntil: 'networkidle', timeout: 240000 })
      await page.addStyleTag({ content: HIDE })
      const on = await page.evaluate(() => !!document.querySelector('.hg-look-new'))
      const r = await page.evaluate(scanColours, OLD)
      check(scope, `${p} ON (${on ? 'switch on' : 'SWITCH NOT ON'}): no rendered colour is #EF8B2C or another replaced colour (${r.oldCount} found)`, on && r.oldCount === 0, r.old)
      check(scope, `${p} ON: no sideways scroll (${r.sw} ≤ ${r.cw})`, r.sw <= r.cw)
      note('remaining', `${engine} ${w} ${p}`, r.other)
      if (name === 'compare') {   // click every choice so React re-writes the inline styles in the browser's own form, then scan again
        const n = await page.evaluate(async () => { const bs = [...document.querySelectorAll('main button, .min-h-screen button')].filter(b => /rounded-(xl|md)/.test(b.className) && !/underline/.test(b.className) && b.offsetParent)
          for (const b of bs.slice(0, 8)) { b.click(); await new Promise(r => setTimeout(r, 120)) } return bs.length })
        await page.waitForTimeout(500)
        const r2 = await page.evaluate(scanColours, OLD)
        check(scope, `${p} ON after clicking ${n} of its buttons (inline styles re-written by the browser): no replaced colour (${r2.oldCount})`, r2.oldCount === 0, r2.old)
        note('remaining', `${engine} ${w} ${p} (after clicks)`, r2.other)
      }
      // Decision 2B: the text-grey tokens are the landing's (a paragraph's colour then follows from its token; the scan above fails on any old one)
      const tok = await page.evaluate(() => { const c = document.querySelector('.hg-landing.hg-look-new'); if (!c) return null; const s = getComputedStyle(c); return ['--ink', '--ink-soft', '--ink-faint', '--hero-grey'].map(k => s.getPropertyValue(k).trim().toUpperCase()) })
      check(scope, `${p} ON: text greys --ink / --ink-soft / --ink-faint / --hero-grey = ${tok && tok.join(' / ')}`, tok && tok.join() === '#4B5563,#6B7280,#9CA3AF,#4B5563', tok)
      if ((name === 'contact' || name === 'comparison') && w === 1440) {
        const btn = page.locator('.btn-primary').first()
        if (await btn.count()) { await btn.scrollIntoViewIfNeeded(); await btn.hover(); await page.waitForTimeout(400)
          const bg = await btn.evaluate(b => getComputedStyle(b).backgroundColor)
          check(scope, `${p} ON: the orange button hovered is the new hover shade #D55E1A (${bg})`, bg === 'rgb(213, 94, 26)') }
      }
      await ctx.close()
    }
    await browser.close()
  }

  // ── 3 · /features' compact rows (Chromium + WebKit 390; RTL; pseudo) ──
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    for (const [label, p, opts] of [['390', '/uk/features', {}], ['rtl 390', '/ae/features', {}], ['pseudo 390', '/uk/features', { pseudo: true }], ['320', '/uk/features', { w: 320 }], ['de 390', '/de/features', {}], ['de 320', '/de/features', { w: 320 }]]) {
      const w = opts.w || 390, scope = `${engine} features ${label}`, rtl = p.startsWith('/ae')
      const ctx = await ctxOf(browser, w, { on: true, pseudo: !!opts.pseudo, reducedMotion: 'no-preference' }), page = await ctx.newPage()
      await page.goto(H + p, { waitUntil: 'networkidle', timeout: 240000 })
      await page.addStyleTag({ content: HIDE })
      const m = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('[data-features-compact] button[data-compact-row]')]
        const marks = rows.map(r => { const box = r.querySelector('[class*="chev"]'), svg = box && box.querySelector('svg'), rr = r.getBoundingClientRect(), b = box.getBoundingClientRect(), sv = svg && svg.getBoundingClientRect(), name = r.querySelector('[class*="_name"]').getBoundingClientRect()
          return { box: [b.width, b.height], svg: sv && [sv.width, sv.height], colour: svg && getComputedStyle(svg).color, paths: svg ? svg.querySelectorAll('path').length : 0, startGap: Math.round(document.dir === 'rtl' || r.closest('[dir="rtl"]') ? rr.right - b.right : b.left - rr.left), nameAfter: document.dir === 'rtl' || r.closest('[dir="rtl"]') ? name.right <= b.left + 0.5 : name.left >= b.right - 0.5, inView: b.left >= 0 && b.right <= innerWidth, opacity: getComputedStyle(svg || box).opacity, button: r.tagName === 'BUTTON' && r.hasAttribute('aria-expanded') } })
        const plain = [...document.querySelectorAll('[data-features-compact] [data-compact-row]:not(button)')].map(r => r.querySelector('[class*="chev"] svg'))
        const pills = []
        for (const r of document.querySelectorAll('[data-features-compact] [data-compact-row]')) { const ps = [...r.querySelectorAll('[class*="soon"]')]; if (ps.length < 2) continue
          const bs = ps.map(x => x.getBoundingClientRect()); pills.push({ text: ps[0].textContent, gaps: bs.slice(1).map((b, i) => Math.round((document.dir === 'rtl' || r.closest('[dir="rtl"]') ? bs[i].left - b.right : b.left - bs[i].right) * 10) / 10), spill: ps.some(x => x.scrollWidth > x.clientWidth + 1), round: ps.every(x => parseFloat(getComputedStyle(x).borderTopLeftRadius) >= x.getBoundingClientRect().height / 2 - 0.5) }); break }
        const note = document.querySelector('[data-features-trial-note]'), prev = note && note.closest('[data-features-table]').previousElementSibling
        const hint = document.querySelector('[data-features-compact] [class*="hint"]')
        const names = [...document.querySelectorAll('[data-features-compact] [class*="_name"]')].map(n => ({ text: n.textContent, lines: Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight)) }))
        const longPill = document.querySelector('[data-features-compact] [class*="soonLong"]')
        const lp = longPill && { border: getComputedStyle(longPill).borderTopColor, spill: longPill.scrollWidth > longPill.clientWidth + 1, text: longPill.textContent }
        const deskName = [...document.querySelectorAll('.pt-features .pt-name')].map(n => n.textContent).find(t => /Messenger/.test(t))
        return { n: rows.length, marks, plainMarks: plain.filter(Boolean).length, pills, names, lp, deskName, note: note && { text: note.textContent, gap: Math.round(note.getBoundingClientRect().top - prev.getBoundingClientRect().bottom) }, hint: hint && hint.textContent, sw: document.documentElement.scrollWidth }
      })
      const bad = m.marks.filter(x => !(x.box[0] === 24 && x.box[1] === 24 && x.svg && x.svg[0] === 16 && x.svg[1] === 16 && x.colour === 'rgb(107, 114, 128)' && x.paths === 2 && x.startGap <= 1 && x.nameAfter && x.inView && x.opacity === '1' && x.button))
      check(scope, `${m.n} feature rows: each a button with aria-expanded, a 16px grey (#6B7280) "+" (2 strokes) in a 24 × 24 box at the row's ${rtl ? 'right (start, RTL)' : 'left (start)'}, before the name, visible; money rows carry no mark (${m.plainMarks})`, m.n > 20 && bad.length === 0 && m.plainMarks === 0, bad.slice(0, 3))
      // open / close with the pointer: the upright bar scales to 0 (−) and back (+)
      const row = page.locator('[data-features-compact] button[data-compact-row]').nth(3)
      await row.scrollIntoViewIfNeeded()
      const state = () => row.evaluate(r => { const bar = r.querySelector('svg path:last-child'), cs = getComputedStyle(bar), panel = document.getElementById(r.getAttribute('aria-controls')); const t = cs.transform; const sy = t === 'none' ? 1 : +t.match(/matrix\(([^)]*)\)/)[1].split(',')[3]
        return { expanded: r.getAttribute('aria-expanded'), scaleY: Math.round(sy * 100) / 100, dur: cs.transitionDuration, panel: panel && !panel.hidden } })
      const s0 = await state()
      await row.click(); await page.waitForTimeout(400); const s1 = await state()
      if (engine === 'chromium' && label === '390') await page.screenshot({ path: path.join(OUT, `features-390-open-${engine}.png`), clip: { x: 0, y: 0, width: w, height: 900 } })
      await row.click(); await page.waitForTimeout(400); const s2 = await state()
      check(scope, `tap: "+" (bar ${s0.scaleY}) → open "−" (bar ${s1.scaleY}, aria-expanded ${s1.expanded}, description shown ${s1.panel}) → closed "+" (bar ${s2.scaleY}); transition ${s0.dur}`,
        s0.expanded === 'false' && s0.scaleY === 1 && s1.expanded === 'true' && s1.scaleY === 0 && s1.panel && s2.expanded === 'false' && s2.scaleY === 1 && !s2.panel && s0.dur === '0.15s', { s0, s1, s2 })
      // keyboard: Enter opens, Space closes (WebKit, like Safari, does not Tab to buttons: focused directly)
      await row.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(300); const k1 = await state()
      await page.keyboard.press('Space'); await page.waitForTimeout(300); const k2 = await state()
      check(scope, `keyboard: Enter opens (${k1.expanded}, bar ${k1.scaleY}), Space closes (${k2.expanded}, bar ${k2.scaleY})`, k1.expanded === 'true' && k1.scaleY === 0 && k2.expanded === 'false' && k2.scaleY === 1)
      const pill = m.pills[0]
      if (label === '390' || label === 'de 390' || label === 'rtl 390') check(scope, `"coming soon" pills: "${pill && pill.text}", ${pill && pill.gaps.join(' / ')}px apart (≥ 4), words inside (${pill && !pill.spill}), fully rounded (${pill && pill.round})`,
        pill && (label !== '390' || pill.text === 'Coming soon') && pill.gaps.every(g => g >= 4) && !pill.spill && pill.round, pill)
      else note('pills', scope, pill)
      if (!opts.pseudo) check(scope, `the trial note: no emoji ("${m.note && m.note.text}"), ${m.note && m.note.gap}px below the words above it (≤ 20)`, m.note && !/\p{Extended_Pictographic}/u.test(m.note.text) && m.note.gap <= 20, m.note)
      else check(scope, `the trial note (pseudo): no emoji ("${m.note && m.note.text.slice(0, 40)}")`, m.note && !/\p{Extended_Pictographic}/u.test(m.note.text))
      if (label === '390') check(scope, `the hint: "${m.hint}"`, m.hint === 'Tap a feature to see what it does.')
      if (label === '390') { const msg = m.names.find(x => /Messenger/.test(x.text)), over = m.names.filter(x => x.lines > 2)
        check(scope, `Decision 1B: the phone row reads "${msg && msg.text}" (the desktop table keeps "${m.deskName}"); every English name in two lines at 390 (over two: ${over.map(x => x.text).join(', ') || 'none'})`,
          msg && msg.text === 'Messenger & Instagram replies' && m.deskName === 'Messenger & Instagram auto-replies' && over.length === 0, over) }
      if (label === 'de 320') check(scope, `Decision 3B: below 360px the long word "${m.lp && m.lp.text}" drops its outline (${m.lp && m.lp.border}) and stays inside its column (${m.lp && !m.lp.spill})`,
        m.lp && m.lp.border === 'rgba(0, 0, 0, 0)' && !m.lp.spill, m.lp)
      check(scope, `no sideways scroll (${m.sw} ≤ ${w})`, m.sw <= w)
      await ctx.close()
      if (label === '390') {   // reduced motion: no transition
        const c2 = await ctxOf(browser, w, { on: true, reducedMotion: 'reduce' }), p2 = await c2.newPage()
        await p2.goto(H + p, { waitUntil: 'networkidle', timeout: 240000 })
        const dur = await p2.evaluate(() => getComputedStyle(document.querySelector('[data-features-compact] button[data-compact-row] svg path:last-child')).transitionDuration)
        check(scope, `reduced motion: no transition (${dur})`, dur === '0s')
        await c2.close()
      }
    }
    await browser.close()
  }

  // the trial note at 1440 keeps its place (the phones-only change)
  { const browser = await pw.chromium.launch(), ctx = await ctxOf(browser, 1440, { on: true }), page = await ctx.newPage()
    await page.goto(H + '/uk/features', { waitUntil: 'networkidle', timeout: 240000 })
    const g = await page.evaluate(() => { const n = document.querySelector('[data-features-trial-note]'), prev = n.closest('[data-features-table]').previousElementSibling; return { gap: Math.round(n.getBoundingClientRect().top - prev.getBoundingClientRect().bottom), text: n.textContent } })
    check('chromium features 1440', `the trial note: ${g.gap}px below the lede as before (42), no emoji ("${g.text}")`, g.gap === 42 && !/\p{Extended_Pictographic}/u.test(g.text), g)
    await ctx.close(); await browser.close() }

  // ── 2 · switch OFF = the baseline; 4 · excluded areas and the live landing with the switch ON = their baselines ──
  { const browser = await pw.chromium.launch()
    for (const [name, p] of PAGES.filter(([n]) => n !== 'de-features')) for (const w of [1440, 390]) {
      const ctx = await ctxOf(browser, w), page = await ctx.newPage()
      const img = await capture(page, H + p, path.join(OUT, `off-${name}-${w}.png`)); await ctx.close()
      const d = vs(name, w, img)
      check(`chromium ${w}`, `${p} switch OFF: identical to its site-look-1 baseline (${img.width} × ${img.height}; ${d} differing pixels)`, d === 0, d)
    }
    for (const [name, p, label] of [...EXCLUDED, ['landing', '/uk', 'the live landing']]) for (const w of [1440, 390]) {
      const ctx = await ctxOf(browser, w, { on: true }), page = await ctx.newPage()
      const img = await capture(page, H + p, path.join(OUT, `on-${name}-${w}.png`)); await ctx.close()
      const d = vs(name, w, img)
      check(`chromium ${w}`, `${label} ${p} with the switch ON: identical to its baseline (${d} differing pixels)`, d === 0, d)
    }
    // switch-ON full-page captures of the marketing pages, for the report
    for (const [name, p] of PAGES) for (const w of [1440, 390]) {
      const ctx = await ctxOf(browser, w, { on: true }), page = await ctx.newPage()
      await capture(page, H + p, path.join(OUT, `on-${name}-${w}.png`)); await ctx.close()
    }

    // ── 5 · CLS 0 with the switch ON ──
    const init = () => { window.__cls = 0; window.__shifts = []; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__cls += e.value; window.__shifts.push(+e.value.toFixed(4)) } }).observe({ type: 'layout-shift', buffered: true }) }
    for (const [p, w] of [['/uk/features', 390], ['/uk/features', 1440], ['/uk/compare', 390], ['/uk/comparison/food-truck-ordering-system', 390], ['/uk/faq', 390], ['/contact', 1440], ['/terms', 390]]) {
      const ctx = await ctxOf(browser, w, { on: true, reducedMotion: 'no-preference' }), page = await ctx.newPage()
      await page.addInitScript(init)
      await page.goto(H + p, { waitUntil: 'networkidle', timeout: 240000 })
      await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 300) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)) } })
      await page.waitForTimeout(1500)
      const r = await page.evaluate(() => ({ cls: window.__cls, shifts: window.__shifts }))
      check(`chromium ${w}`, `${p} ON: CLS ${r.cls.toFixed(4)} loading and scrolling to the end`, r.cls === 0, r)
      await ctx.close()
    }
    await browser.close() }

  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ host: H, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nsite-look-2: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
