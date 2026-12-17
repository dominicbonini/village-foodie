#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-page-2-screens.cjs — landing-page-2 (9 December 2026, docs/landing-page-2-report.md)
// The new landing's second round, on the running dev server's /dev/landing-preview: the feature strip's four new items; the compact
// "What it does" cards; "Getting going" (the navy band); the new pricing (the live plan data, the design's cards); the closing panel; one
// orange and one navy across every new section; the type scale; the page order. Run by hand: node scripts/landing-page-2-screens.cjs
// (BASE, default http://localhost:3000; the live landing on LIVE, default http://hatchgrab.localhost:3000/uk; it never starts a server).
// Writes docs/landing-page-2/ (screenshots + checks.json; a re-run overwrites). FAILS (exit 1) when:
//   1 · a preview address does not answer 200 (default, ?pseudo=1, ?country=us / fr / ae);
//   2 · the sections are not in Dominic's order (hero, feature strip, ordering, What it does, Getting going, the 60-second section, the
//       testimonial, pricing, the closing panel);
//   3 · at 1440 / 768 / 390: something scrolls sideways; the strip lacks its four new headings (or its lines are not 17px on desktop /
//       hidden on phones); a feature card's padding is not 28px (20px on phones); Getting going is not a navy band with three steps in
//       columns (stacked, number beside the text, on phones); pricing lacks its badge ("Most trucks"), the navy raised card, the single
//       "See every feature →" outside the cards, or the two cards below; the closing panel lacks its heading, button, trust items or
//       contact link, or its phone background differs from the desktop one;
//   4 · any orange or navy in a new section is not the one token (the hero's "New" pill excepted), or a section title / item title /
//       eyebrow is off the type scale;
//   5 · pricing's amounts are not in the country's currency (uk £, us $, fr €); a "Try free" does not open the demo pop-up;
//   6 · RTL (?country=ae) or ?pseudo=1 scrolls sideways or puts a new section's content outside it;
//   7 · [Chromium] any layout shift loading and scrolling the whole preview, or the LCP element is not the hero's H1;
//   8 · the live landing (LIVE) differs from docs/landing-preview-1's screenshots of it, pixel for pixel.
// Also MEASURED (not pass / fail): the contrast of each orange text in the new sections against its background.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = process.env.OUT || path.join(REPO, 'docs/landing-page-2')   // landing-checks-refresh (10 Dec 2026): OUT overrides, so a re-run need not overwrite the round's evidence
const BASE = process.env.BASE || 'http://localhost:3000'
const LIVE = process.env.LIVE || 'http://hatchgrab.localhost:3000/uk'
const PREVIEW = `${BASE}/dev/landing-preview`
// landing-checks-refresh (10 Dec 2026): "And there's more" / More (landing-page-7) sits between What it does and Getting going
const ORDER = ['hero', 'feature-strip', 'ordering', 'what-it-does', 'more-built-in', 'getting-going', 'chalkboard', 'testimonial', 'pricing', 'closing']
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

// the page's sections, in order (the testimonial is the live .quote-sec)
function sectionOrder() {
  return [...document.querySelectorAll('[data-hg-section], section.quote-sec')].filter(s => !s.parentElement.closest('[data-hg-section]'))
    .map(s => s.classList.contains('quote-sec') ? 'testimonial' : s.dataset.hgSection)
}

// everything this round checks in the layout, read in the page
function layout() {
  const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)], cs = el => getComputedStyle(el), R = el => el.getBoundingClientRect()
  const strip = q('[data-hg-section="feature-strip"]'), wid = q('[data-hg-section="what-it-does"]'), gg = q('[data-hg-section="getting-going"]')
  const pr = q('[data-hg-section="pricing"]'), cl = q('[data-hg-section="closing"]')
  const stripItems = qa('[data-strip-icon]', strip)   // landing-page-14: div items in two pairs
  const ggSteps = qa('ol > li', gg)
  const cards = qa('[data-plan]', pr)
  const heroCard = cards.find(c => c.querySelector('[class*="badge"]'))
  const more = qa('a', pr).find(a => /every feature/i.test(a.textContent) || a.parentElement.className.includes('more'))
  const widCard = qa('[class*="card"]', wid).find(c => /__card(\s|$)/.test(c.className))
  return {
    sw: document.documentElement.scrollWidth,
    strip: { headings: stripItems.map(li => q('h2', li).textContent), line: cs(q('p', stripItems[0])).display === 'none' ? 'hidden' : cs(q('p', stripItems[0])).fontSize },
    widPad: widCard ? cs(widCard).paddingTop : null,
    gg: { bg: cs(gg).backgroundColor, steps: ggSteps.length, sameTop: new Set(ggSteps.map(li => Math.round(R(li).top))).size === 1,
      numberBeside: ggSteps.length ? R(q('[class*="number"]', ggSteps[0])).right <= R(q('h3', ggSteps[0])).left + 1 : false },
    pr: { cards: cards.length, badge: heroCard ? q('[class*="badge"]', heroCard).textContent : null, heroBg: heroCard ? cs(heroCard).backgroundColor : null,
      raised: heroCard && cards.length > 2 ? R(heroCard).top < R(cards[0]).top - 4 : null, moreOutside: !!more && !more.closest('[data-plan]'), moreHref: more ? more.getAttribute('href') : null,
      pairSide: (() => { const p = q('[class*="pair"]', pr); const kids = p ? [...p.children] : []; return kids.length === 2 && Math.abs(R(kids[0]).top - R(kids[1]).top) < 2 })(),
      amounts: cards.map(c => q('[class*="amount"]', c).textContent), tryFree: qa('[data-plan] button', pr).length },
    cl: { heading: q('h2', cl).textContent, accent: q('h2 [class*="accent"]', cl)?.textContent, button: q('button', cl)?.textContent, trust: qa('li', cl).length,
      link: q('p a', cl)?.getAttribute('href'), bg: cs(cl).backgroundImage },
  }
}

// every orange / navy in the new sections that is not the one token (the hero's "New" pill excepted), and the type scale
function colourAndType() {
  const roots = [...document.querySelectorAll('.hg-brand')]
  const tok = getComputedStyle(roots[0])
  const ORANGE = tok.getPropertyValue('--hg-orange').trim(), NAVY = tok.getPropertyValue('--hg-navy').trim()
  const toRgb = hex => { const n = parseInt(hex.slice(1), 16); return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})` }
  const allowed = new Set([toRgb(ORANGE), toRgb(NAVY)])
  // a colour in rgb()/rgba(), or color(srgb r g b / a) (what a color-mix() computes to), as [r, g, b] in 0–255 and the alpha
  const parse = s => { const cm = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/.exec(s); if (cm) return [+cm[1] * 255, +cm[2] * 255, +cm[3] * 255, cm[4] === undefined ? 1 : +cm[4]]
    const m = (s.match(/[\d.]+/g) || []).map(Number); return m.length >= 3 ? [m[0], m[1], m[2], m.length > 3 ? m[3] : 1] : null }
  const hsl = s => { const p0 = parse(s); if (!p0) return null; const m = p0; if (m.length < 3 || (m.length > 3 && m[3] === 0)) return null; const [r, g, b] = m.slice(0, 3).map(v => v / 255)
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; if (!d) return { h: 0, s: 0, l }
    const sat = d / (1 - Math.abs(2 * l - 1)); let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; return { h, s: sat, l } }
  const isOrange = c => { const x = hsl(c); return x && x.h >= 12 && x.h <= 36 && x.s > 0.6 && x.l > 0.3 && x.l < 0.62 }
  // navy: a saturated dark blue (#0F2440 s 0.62, #16314F s 0.56); the near-black gray text #111827 (s 0.39) is ink, not navy
  const isNavy = c => { const x = hsl(c); return x && x.h >= 200 && x.h <= 230 && x.s > 0.45 && x.l < 0.22 }
  const strays = []
  for (const root of roots) for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el.closest('[class*="stNew"]')) continue   // the hero's "New" pill: the one kept dark orange
    const c = getComputedStyle(el)
    for (const [prop, v] of [['color', c.color], ['background', c.backgroundColor], ['border', c.borderTopWidth !== '0px' ? c.borderTopColor : ''], ['fill', el instanceof SVGElement ? c.fill : ''], ['stroke', el instanceof SVGElement ? c.stroke : '']]) {
      if (!v || !(isOrange(v) || isNavy(v))) continue
      const p1 = parse(v), rgb = p1 ? `rgb(${p1.slice(0, 3).map(Math.round).join(', ')})` : v   // a translucent token is the token
      if (!allowed.has(rgb)) strays.push({ section: root.dataset.hgSection || root.tagName, el: el.tagName + '.' + String(el.className.baseVal ?? el.className).split('__').pop().slice(0, 20), prop, v })
    }
  }
  const sizes = sel => [...document.querySelectorAll(sel)].map(el => getComputedStyle(el).fontSize)
  return { ORANGE, NAVY, strays: strays.slice(0, 20), strayCount: strays.length,
    h2: [...new Set(sizes('.hg-brand h2:not([data-strip-icon] > h2)'))], h3: [...new Set(sizes('.hg-brand h3'))],   // a11y-1 (17 Dec 2026): the strip's item headings are h2 — item titles, not section titles
    // landing-checks-refresh: item titles per section — More's card titles have their own size (landing-page-7: 16px; landing-page-8: 14.5px
    // on phones) and the feature strip's phone headings are 17px (landing-page-12); every other item title is on the 22 / 18 scale
    h3By: Object.fromEntries([...document.querySelectorAll('.hg-brand')].map(sec => [sec.dataset.hgSection || sec.tagName, [...new Set([...sec.querySelectorAll('h3, [data-strip-icon] > h2')].map(h => getComputedStyle(h).fontSize))]]).filter(([, v]) => v.length)),
    eyebrows: [...new Set([...document.querySelectorAll('.hg-brand [class*="eyebrow"]')].map(e => `${getComputedStyle(e).fontSize} ${getComputedStyle(e).color}`))] }
}

// the contrast of each orange text against its own background
function contrast() {
  const rgb = s => (s.match(/[\d.]+/g) || []).slice(0, 4).map(Number)
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return +((x + 0.05) / (y + 0.05)).toFixed(2) }
  const bgOf = el => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c.length < 4 || c[3] > 0.5)) return c } return [255, 255, 255] }
  const out = new Map()
  for (const el of document.querySelectorAll('.hg-brand *')) {
    if (!el.childNodes.length || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue
    const c = getComputedStyle(el), col = rgb(c.color)
    if (!(col[0] > 200 && col[1] > 80 && col[1] < 130 && col[2] < 60)) continue   // orange text only
    const size = parseFloat(c.fontSize), bold = +c.fontWeight >= 700, large = size >= 24 || (bold && size >= 18.66), bg = bgOf(el)
    const key = `${el.closest('[data-hg-section]')?.dataset.hgSection}: "${el.textContent.trim().slice(0, 30)}"`
    out.set(key, { size: `${size}px ${c.fontWeight}`, bg: `rgb(${bg.slice(0, 3).join(', ')})`, ratio: ratio(col, bg), needs: large ? 3 : 4.5 })
  }
  return [...out.entries()].map(([k, v]) => ({ text: k, ...v, passes: v.ratio >= v.needs }))
}

;(async () => {
  // ── 1 · statuses ──
  for (const u of [PREVIEW, `${PREVIEW}?pseudo=1`, `${PREVIEW}?country=us`, `${PREVIEW}?country=fr`, `${PREVIEW}?country=ae`]) {
    let s; try { s = await get(u) } catch (e) { s = e.message }
    check('server', `${u.replace(BASE, '')} → ${s}`, s === 200)
  }
  const pw = require('playwright')
  const { PNG } = require('pngjs')
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    const open = async (url, w, h, opts = {}) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: opts.reducedMotion || 'reduce' })
      const page = await ctx.newPage()
      if (opts.init) await page.addInitScript(opts.init)
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      if (!opts.noStyle) await page.addStyleTag({ content: 'nextjs-portal{display:none!important} [data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}' })
      // render every content-visibility section (scroll through), then back to the top
      if (!opts.noScroll) await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 50)) } window.scrollTo(0, 0) })
      return { page, close: () => ctx.close() }
    }
    const shot = async (page, sel, name) => { const el = await page.$(sel); if (!el) return; const p = path.join(OUT, `${name}-${engine}.png`); await el.screenshot({ path: p }); console.log('    ' + path.relative(REPO, p)) }

    // ── 2–4 · order, layout, colours, type at 1440 / 768 / 390 ──
    for (const [w, h] of [[1440, 1000], [768, 1100], [390, 900]]) {
      const { page, close } = await open(PREVIEW, w, h)
      const order = await page.evaluate(sectionOrder)
      if (w === 1440) check(`${engine} order`, `the sections: ${order.join(' → ')}`, order.join(',') === ORDER.join(','), order)
      if (w === 1440) {
        // Dominic, 9 Dec 2026: the sections alternate cream / white (Getting going navy); the closing panel white (landing-page-3)
        // landing-checks-refresh (10 Dec 2026): since landing-page-11 every section is the landing's cream except the testimonial (white) and
        // Getting going (navy) — More (landing-page-7) cream too at 1440 — and the closing panel is white again (Dominic, after landing-page-12)
        const bgs = await page.evaluate(() => { const name = (c, img) => c === 'rgb(255, 249, 243)' || (c === 'rgba(0, 0, 0, 0)' && /rgb\(255, 249, 243\)\)?\s*\d*%?\)$/.test(img)) ? 'cream' : c === 'rgb(255, 255, 255)' || c === 'rgba(0, 0, 0, 0)' ? 'white' : c
          return [...document.querySelectorAll('[data-hg-section], section.quote-sec')].filter(s => !s.parentElement.closest('[data-hg-section]'))
            .map(s => `${s.classList.contains('quote-sec') ? 'testimonial' : s.dataset.hgSection}:${name(getComputedStyle(s).backgroundColor, getComputedStyle(s).backgroundImage)}`) })   // the hero's cream is its glow's outer colour
        const want = 'hero:cream,feature-strip:cream,ordering:cream,what-it-does:cream,more-built-in:cream,getting-going:rgb(15, 36, 64),chalkboard:cream,testimonial:white,pricing:cream,closing:white'
        check(`${engine} colours`, `backgrounds (GB, with the testimonial; landing-page-11 + the white closing panel): ${bgs.join(' · ')}`, bgs.join(',') === want, bgs)
      }
      const m = await page.evaluate(layout)
      const desk = w >= 760
      check(`${engine} ${w}`, `no sideways scroll (${m.sw})`, m.sw <= w, m.sw)
      check(`${engine} ${w}`, `feature strip: ${m.strip.headings.join(' · ')}; lines ${m.strip.line}`,
        // landing-checks-refresh: landing-page-12's wording — "Paid upfront" (GB takes card payments) and "15-minute setup"
        m.strip.headings.join('|') === 'Works on any device|Automate your social media|WhatsApp auto-replies|No signal? Keep serving' && m.strip.line === (desk ? '16px' : 'hidden')   /* landing-page-13: the designer's four, lines 16px */, m.strip)
      check(`${engine} ${w}`, `"What it does" cards: padding ${m.widPad} (${desk ? 28 : 20}px)`, m.widPad === (desk ? '28px' : '20px'), m.widPad)
      check(`${engine} ${w}`, `Getting going: navy band (${m.gg.bg}), ${m.gg.steps} steps ${desk ? `in columns (${m.gg.sameTop})` : `stacked, the number beside the text (${m.gg.numberBeside})`}`,
        m.gg.steps === 3 && (desk ? m.gg.sameTop : m.gg.numberBeside && !m.gg.sameTop), m.gg)
      check(`${engine} ${w}`, `pricing: ${m.pr.cards} cards (${m.pr.amounts.join(' / ')}), badge "${m.pr.badge}", the highlighted card ${m.pr.heroBg}${w >= 1000 ? `, raised (${m.pr.raised})` : ''}; "See every feature →" once, outside the cards (→ ${m.pr.moreHref}); ${m.pr.tryFree} "Try free"; the two cards below ${w >= 1000 ? `side by side (${m.pr.pairSide})` : 'stacked'}`,
        m.pr.cards >= 1 && m.pr.badge === 'Most trucks' && m.pr.moreOutside && /features/.test(m.pr.moreHref || '') && m.pr.tryFree === m.pr.cards && (w < 1000 || (m.pr.raised && m.pr.pairSide)), m.pr)
      check(`${engine} ${w}`, `closing panel: "${m.cl.heading}" (orange "${m.cl.accent}"), button "${m.cl.button}", ${m.cl.trust} trust items, the question → ${m.cl.link}`,
        m.cl.heading === 'Try it with your own menu' && m.cl.accent === 'own menu' && m.cl.button === 'Upload my menu →' && m.cl.trust === 3 && m.cl.link === '/contact?topic=General%20Enquiry', m.cl)   // landing-page-5: HatchGrab's contact form, as the footer's Contact
      note(`${engine} ${w}`, 'layout', m)
      if (w === 1440 || w === 390) {
        const c = await page.evaluate(colourAndType)
        const own = { 'more-built-in': desk ? '16px' : '14.5px', 'feature-strip': desk ? '22px' : '14px' }   /* landing-page-13: strip headings 24px on desktop; landing-page-14: 22px, 14px on phones */   // landing-checks-refresh (see h3By)
        const scaleOk = (desk ? c.h2.every(s => s === '46px') : c.h2.every(s => s === '32px'))
          && Object.entries(c.h3By).every(([sec, sizes]) => sizes.every(s => s === (own[sec] ?? (desk ? '22px' : '18px'))))
        check(`${engine} ${w}`, `one orange (${c.ORANGE}) and one navy (${c.NAVY}) in every new section: ${c.strayCount} other orange / navy values (the hero's "New" pill excepted)`, c.strayCount === 0, c.strays)
        check(`${engine} ${w}`, `type scale: section titles ${c.h2.join(', ')}, item titles ${Object.entries(c.h3By).map(([k, v]) => `${k} ${v.join('/')}`).join(', ')}; eyebrows ${c.eyebrows.join(' | ')}`, scaleOk && c.eyebrows.every(e => e.startsWith(desk ? '13px' : '12px')), c)
        note(`${engine} ${w}`, 'colour/type', c)
        if (engine === 'chromium' && w === 1440) { const pairs = await page.evaluate(contrast); note('contrast', 'pairs', pairs); console.log('  contrast (orange text): ' + pairs.map(p => `${p.text} ${p.ratio}:1 (${p.size}, needs ${p.needs})${p.passes ? '' : ' ✗'}`).join('; ')) }
        const clBg = m.cl.bg
        if (w === 390) { const d = await open(PREVIEW, 1440, 1000); const dbg = (await d.page.evaluate(layout)).cl.bg; await d.close()
          check(`${engine} 390`, 'closing panel: the phone uses the desktop background', clBg === dbg, { phone: clBg, desktop: dbg }) }
      }
      for (const id of ['feature-strip', 'what-it-does', 'getting-going', 'pricing', 'closing']) await shot(page, `[data-hg-section="${id}"]`, `${id}-${w}`)
      await close()
    }

    // ── 5 · currency per country; "Try free" opens the demo pop-up ──
    for (const [seg, sym] of [['uk', '£'], ['us', '$'], ['fr', '€']]) {
      const { page, close } = await open(`${PREVIEW}?country=${seg}`, 1440, 1000)
      if (seg === 'us') {   // landing-checks-refresh: pricing is always cream since landing-page-11 (its white / cream switch removed) — the
        // testimonial now shows in every country (landing-i18n-1), so the US page has it too; only the two colours are checked here
        const bg = await page.evaluate(() => [getComputedStyle(document.querySelector('[data-hg-section="chalkboard"]')).backgroundColor, getComputedStyle(document.querySelector('[data-hg-section="pricing"]')).backgroundColor])
        check(`${engine} colours`, `us: the 60-second section ${bg[0]}, then pricing ${bg[1]} (both cream)`, bg[0] === 'rgb(255, 249, 243)' && bg[1] === 'rgb(255, 249, 243)', bg)
      }
      const amounts = await page.evaluate(() => [...document.querySelectorAll('[data-hg-section="pricing"] [data-plan] [class*="amount"]')].map(e => e.textContent))
      check(`${engine} currency`, `${seg}: pricing amounts ${amounts.join(' / ')} in ${sym}`, amounts.length > 0 && amounts.every(a => a.includes(sym)), amounts)
      if (seg === 'uk') {
        await page.evaluate(() => document.querySelector('[data-hg-section="pricing"] [data-plan] button').scrollIntoView({ block: 'center' }))
        await page.click('[data-hg-section="pricing"] [data-plan] button')
        // landing-page-5: the new landing's buttons open the NEW pop-up (UploadPopup.tsx), the header's too — never the live one
        const opened = await page.waitForFunction(() => { const m = document.querySelector('[data-upload-popup] [role=dialog]'); return !!m && m.getBoundingClientRect().height > 0 && !document.querySelector('.hg-demo-modal') }, null, { timeout: 30000 }).then(() => true, () => false)
        check(`${engine} pop-up`, `pricing's "Try free" opens the new landing's pop-up (the header's): ${opened}`, opened)
      }
      await close()
    }

    // ── 6 · RTL and pseudo ──
    for (const [label, q, w, h] of [['rtl 1440', '?country=ae', 1440, 1000], ['rtl 390', '?country=ae', 390, 900], ['pseudo 1440', '?pseudo=1', 1440, 1000], ['pseudo 390', '?pseudo=1', 390, 900]]) {
      const { page, close } = await open(PREVIEW + q, w, h)
      // landing-checks-refresh: More's phone row scrolls sideways by design (landing-page-7) — what sits inside a horizontal scroller is left out
      // landing-page-13: the decorative arcs' drawings run past the section's edge INSIDE their layer, which clips them (overflow hidden, the
      // section's own box — landing-page-13-screens.cjs checks that) — left out too
      const r = await page.evaluate(() => { const scrolls = e => { for (let a = e.parentElement; a; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if ((o === 'auto' || o === 'scroll') && a.scrollWidth > a.clientWidth) return true } return false }
        return { sw: document.documentElement.scrollWidth, outside: [...document.querySelectorAll('.hg-brand')].flatMap(sec => { const sr = sec.getBoundingClientRect(); return [...sec.querySelectorAll('*')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < sr.left - 1 || b.right > sr.right + 1) && !scrolls(e) && !e.closest('[data-decor-arcs]') }).map(e => `${sec.dataset.hgSection || sec.tagName}: ${e.tagName}`) }) } })
      check(`${engine} ${label}`, `no sideways scroll (${r.sw}); nothing outside the new sections (${r.outside.length})`, r.sw <= w && r.outside.length === 0, r.outside.slice(0, 6))
      if (label.endsWith('1440')) for (const id of ['getting-going', 'pricing', 'closing']) await shot(page, `[data-hg-section="${id}"]`, `${label.replace(' ', '-')}-${id}`)
      await close()
    }

    // ── 7 · [Chromium] CLS 0, the hero's H1 the LCP element ──
    if (engine === 'chromium') {
      const init = () => { window.__cls = 0; window.__lcp = []; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true }); new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lcp.push(e.element && e.element.tagName) }).observe({ type: 'largest-contentful-paint', buffered: true }) }
      for (const [w, h] of [[1440, 1000], [390, 900]]) {
        const { page, close } = await open(PREVIEW, w, h, { init, noStyle: true, noScroll: true, reducedMotion: 'no-preference' })
        await page.waitForTimeout(1500)
        const lcp = await page.evaluate(() => window.__lcp[window.__lcp.length - 1])
        await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 250) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 70)) } })
        await page.waitForTimeout(1500)
        const cls = await page.evaluate(() => window.__cls)
        check(`chromium ${w}`, `the LCP element is the hero's H1 (${lcp}); CLS ${cls.toFixed(4)} loading and scrolling the whole preview`, lcp === 'H1' && cls === 0, { lcp, cls })
        await close()
      }
    }
    await browser.close()
  }

  // ── 8 · the live landing unchanged ──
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
  console.log(`\nlanding-page-2: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
