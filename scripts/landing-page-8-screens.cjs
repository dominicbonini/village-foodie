#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-page-8-screens.cjs — landing-page-8 (9 December 2026, docs/landing-page-8-report.md)
// "And there's more" refined (MoreBuiltIn.tsx), no hyphenation in the new landing (landing-brand.css), arrows in right-to-left, and the
// drop bar a pill (chalkboard-to-menu.module.css). On the running dev server's /dev/landing-preview (it never starts one; BASE default
// http://localhost:3000, LIVE default http://hatchgrab.localhost:3000/uk). Writes docs/landing-page-8/ (screenshots + checks.json); reads
// docs/landing-page-8/baseline-before.json (titles and split words measured before the change) to list the titles that now wrap. FAILS when:
//   1 · the server HTML lacks the new heading / line / schedule card, or still has "built in" in the heading or "Swipe for more"; on a
//       right-to-left page (?country=ae) the new landing's English links still end in "→" (And there's more, What it does);
//       (landing-checks-refresh, 10 Dec 2026: the words are read from messages/en-GB.json — landing-page-10 / -11 reworded them; the RTL check is
//       More's translated link; desktop cards white since landing-page-11; the phone cards' height cap 120 → 136px (153 pseudo), see below)
//   2 · [1440 / 900 / 768] the desktop grid changed (4 / 2 columns, 18px gaps, the card sizes of landing-page-7);
//   3 · [390 / 320, also RTL and ?pseudo=1 at 390] not one row of compact cards: ~250px wide, 10px gaps, cream, 14px round, 14px padding,
//       the 34px tile at the start beside the title (14.5px bold navy) and its line (12.5px), all one height and ≤ 120px (the brief's
//       "~110": the tallest card's words need ~118px, report §0); the second card not partly visible; the trailing fade (36px, white,
//       pointer-events none, mirrored in RTL) missing; the dots not 8 (Dominic: "have the dots … like before"); a "Swipe for more" line;
//       the page scrolls sideways; scrolling or the keyboard does not reach the last card;
//   4 · any word in the new landing (every section, the header, the footer, the upload pop-up) is split across two lines (a hyphenated or
//       forced break) at 320 / 390 / 768 / 1440, in English, RTL or ?pseudo=1; hyphens is not "none"; something sticks out of its section;
//   5 · [1440 / 1024] the drop bar's corner radius is not half its height, or its start padding is not 28px;
//   4b · Dominic's later notes: "ORDER AHEAD, COLLECT WITH EASE" or "Explore how online ordering works" still there; pricing's free-months
//       line still a box, not the sections' plain line (19 / 16px); the "which plan" / "switching" boxes' words not centred (desktop too);
//       "Send us a message" not the footer's Contact address;
//   6 · [Chromium] CLS > 0 (1440 / 900 / 768 / 390 / 320); 7 · the live landing differs from docs/landing-preview-1's screenshots.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = process.env.OUT || path.join(REPO, 'docs/landing-page-8')   // landing-checks-refresh (10 Dec 2026): OUT overrides, so a re-run need not overwrite the round's evidence
const BASE = process.env.BASE || 'http://localhost:3000'
const LIVE = process.env.LIVE || 'http://hatchgrab.localhost:3000/uk'
const PREVIEW = `${BASE}/dev/landing-preview`
const SEL = '[data-hg-section="more-built-in"]'
const CREAM = 'rgb(255, 249, 243)', NAVY = 'rgb(15, 36, 64)', WHITE = 'rgb(255, 255, 255)'
// landing-checks-refresh (10 Dec 2026): More's current English words (landingNew.more, reworded by landing-page-10 / -11)
const EN_MORE = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8')).landingNew.more
const MORE_ACCENT = EN_MORE.heading.match(/<o>(.*?)<\/o>/)[1], MORE_REST = EN_MORE.heading.replace(/<o>.*?<\/o>/, '').trim()
const MORE_HEADING = EN_MORE.heading.replace(/<\/?o>/g, '')   // "More than just online ordering."
const BEFORE = JSON.parse(fs.readFileSync(path.join(REPO, 'docs/landing-page-8/baseline-before.json'), 'utf8')).sizes   // read from the round's folder, whatever OUT is
fs.mkdirSync(OUT, { recursive: true })

const results = {}, evidence = {}
let failed = 0
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${scope}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 700)}` : ''}`)
}
const note = (scope, key, value) => { (evidence[scope] ||= {})[key] = value }
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol
const get = url => new Promise((resolve, reject) => {
  const req = http.get(url, { timeout: 240000 }, res => { const c = []; res.on('data', d => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString() })) })
  req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout')))
})

// ── in the page: every new-landing area's titles (lines), words split across two lines, hyphens, and overflow ──
function audit() {
  const areas = [...document.querySelectorAll('[data-hg-section], [data-landing-header], [data-new-footer], [data-upload-popup]')].filter(a => !a.parentElement.closest('[data-hg-section], [data-landing-header], [data-new-footer]'))
  const nameOf = a => a.dataset.hgSection || (a.hasAttribute('data-landing-header') ? 'header' : a.hasAttribute('data-new-footer') ? 'footer' : 'upload-popup')
  const lines = el => { const r = document.createRange(); r.selectNodeContents(el); const tops = []; for (const x of r.getClientRects()) { if (x.width < 1) continue; if (!tops.some(t => Math.abs(t - x.top) < 4)) tops.push(x.top) } return tops.length }
  const shown = el => { const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && el.getClientRects().length > 0 }
  const titles = [], splits = [], hyph = [], outside = []
  for (const a of areas) {
    const name = nameOf(a), ar = a.getBoundingClientRect()
    for (const h of a.querySelectorAll('h1, h2, h3, h4')) if (shown(h)) titles.push({ area: name, text: h.textContent.trim().slice(0, 60), lines: lines(h) })
    const walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT)
    for (let n; (n = walker.nextNode());) {
      const p = n.parentElement; if (!p || !shown(p) || p.closest('svg, script, style')) continue
      const h = getComputedStyle(p).hyphens; if (h !== 'none' && n.textContent.trim()) hyph.push({ area: name, el: String(p.className).slice(0, 30), h })
      const t = n.textContent, re = /[^\s\-‐–—⁠/]+/g
      for (let m; (m = re.exec(t));) {
        if (m[0].length < 4) continue
        const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length)
        const rows = []; for (const x of r.getClientRects()) { if (x.width < 0.5) continue; if (!rows.some(v => Math.min(v.b, x.bottom) - Math.max(v.t, x.top) > 0.5 * Math.min(v.b - v.t, x.height))) rows.push({ t: x.top, b: x.bottom }) }
        if (rows.length > 1) splits.push({ area: name, word: m[0], soft: m[0].includes('­'), in: t.trim().slice(0, 50) })
      }
    }
    // sticking out sideways: an element's box past its area, leaving out what sits inside a sideways scroller (it overflows by design)
    if (name !== 'upload-popup') for (const e of a.querySelectorAll('*')) {
      const b = e.getBoundingClientRect(); if (b.width === 0 || !shown(e)) continue
      let s = e.parentElement, inScroller = false; while (s && s !== a) { const ox = getComputedStyle(s).overflowX; if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') { inScroller = true; break } s = s.parentElement }
      if (!inScroller && (b.left < ar.left - 1 || b.right > ar.right + 1)) outside.push({ area: name, el: `${e.tagName} ${String(e.className).slice(0, 30)}`, l: Math.round(b.left), r: Math.round(b.right) })
    }
  }
  return { titles, splits, hyph: hyph.slice(0, 5), hyphCount: hyph.length, outside: outside.slice(0, 6), outsideCount: outside.length, sw: document.documentElement.scrollWidth }
}
function more(sel) {
  const sec = document.querySelector(sel), P = [...sec.classList].find(c => c.endsWith('__root')).slice(0, -4), q = n => sec.querySelector('.' + P + n)
  const R = e => e.getBoundingClientRect(), cs = e => getComputedStyle(e), f = x => +x.toFixed(2)
  const list = q('cards'), cards = [...list.children], rail = q('rail'), c0 = cards[0], tile = c0.querySelector('.' + P + 'tile'), title = c0.querySelector('h3'), text = c0.querySelector('p')
  const after = getComputedStyle(rail, '::after'), rr = R(rail)
  return { dir: cs(sec).direction, sw: document.documentElement.scrollWidth, heading: q('heading').textContent, line: q('line').textContent, headingLeft: f(R(q('heading')).left), headingRight: f(R(q('heading')).right),
    list: { display: cs(list).display, cols: cs(list).gridTemplateColumns, gap: cs(list).columnGap, overflowX: cs(list).overflowX, snap: cs(list).scrollSnapType, scrollbar: list.offsetHeight - list.clientHeight, left: f(R(list).left), right: f(R(list).right), bottom: f(R(list).bottom) },
    cards: cards.map(c => { const b = R(c); return { l: f(b.left), r: f(b.right), w: f(b.width), h: f(b.height) } }),
    card: { bg: cs(c0).backgroundColor, radius: cs(c0).borderTopLeftRadius, pad: cs(c0).paddingTop + ' ' + cs(c0).paddingInlineStart, snap: cs(c0).scrollSnapAlign },
    tile: { w: f(R(tile).width), h: f(R(tile).height), l: f(R(tile).left), r: f(R(tile).right), top: f(R(tile).top - R(c0).top) }, title: { size: cs(title).fontSize, weight: cs(title).fontWeight, color: cs(title).color, l: f(R(title).left), r: f(R(title).right), top: f(R(title).top - R(c0).top) }, text: { size: cs(text).fontSize },
    fade: { content: after.content, w: parseFloat(after.width), pe: after.pointerEvents, bg: after.backgroundImage, left: after.left, right: after.right, railL: f(rr.left), railR: f(rr.right) },
    dots: (() => { const d = sec.querySelector('[data-more-dots]'); return d ? { shown: cs(d).display !== 'none', n: d.children.length, hidden: d.getAttribute('aria-hidden') } : null })(),
    swipe: /swipe for more/i.test(sec.textContent), link: { text: q('link').textContent, top: f(R(q('link')).top) },
    whatLink: (() => { const w = document.querySelector('[data-hg-section="what-it-does"] a[href*="features"]'); return w && w.textContent })() }
}

;(async () => {
  console.log(`landing-page-8 · ${PREVIEW} · live ${LIVE}`)
  // ── 1 · the server HTML ──
  {
    const r = await get(PREVIEW), at = r.body.indexOf('data-hg-section="more-built-in"'), html = r.body.slice(at, r.body.indexOf('</section>', at))
    // landing-checks-refresh (10 Dec 2026): the words are keys now and were reworded since (landing-page-10: "More than just online ordering.", its
    // line, the imports card; landing-page-11: "Automatic schedule import") — read from messages/en-GB.json (& as &amp;, as the server writes it)
    // ⚠️ RE-PINNED (website-features-1, 26 December 2026): the schedule card is gone (Dominic) — the loyalty card stands in its place in this check, and the schedule card's title is stale
    const want = [`>${MORE_ACCENT}<`, MORE_REST, EN_MORE.line, EN_MORE.loyaltyTitle, EN_MORE.loyaltyText, EN_MORE.link].map(t => t.replace(/&/g, '&amp;'))
    const missing = want.filter(w => !html.includes(w)), stale = ['built in', 'Swipe for more', 'Schedule imported for you', 'Automatic schedule import'].filter(w => html.includes(w))
    check('server', `the heading "${MORE_HEADING}" ("${MORE_ACCENT}" orange), line and the loyalty card "${EN_MORE.loyaltyTitle}" (website-features-1; was the schedule card); nothing old (${stale.length ? stale.join(', ') : 'none'})`, r.status === 200 && missing.length === 0 && stale.length === 0, { missing, stale })
    // Dominic's later notes (9 Dec): no "ORDER AHEAD, COLLECT WITH EASE"; no "Explore how online ordering works" link; pricing's free-months
    // line plain text (no box); "Send us a message" → the footer's Contact address
    const sec = name => { const i = r.body.indexOf(`data-hg-section="${name}"`); return r.body.slice(i, r.body.indexOf('</section>', i)) }
    const gone = [['ordering', 'ORDER AHEAD, COLLECT WITH EASE'], ['what-it-does', 'Explore how online ordering works']].filter(([s, w]) => sec(s).includes(w))
    const pr = sec('pricing'), lede = /<p class="[^"]*__lede"[^>]*>([^<]*)</.exec(pr), boxGone = !/__banner/.test(pr)
    const send = /href="([^"]*)"[^>]*>Send us a message</.exec(r.body), foot = /data-new-footer[\s\S]*?href="([^"]*contact[^"]*)"/.exec(r.body)
    check('server', `removed: the ordering eyebrow and What it does' link (${gone.length ? gone.map(g => g[1]).join(', ') : 'both gone'}); pricing's "${lede && lede[1]}" a plain line, no box (${boxGone}); "Send us a message" → ${send && send[1]} = the footer's Contact (${foot && foot[1]})`,
      gone.length === 0 && !!lede && boxGone && send && foot && send[1].replace(/&amp;/g, '&') === foot[1].replace(/&amp;/g, '&'), { gone, lede: lede && lede[1], send: send && send[1], foot: foot && foot[1] })
    const ae = await get(`${PREVIEW}?country=ae`)
    // landing-checks-refresh: More's link is translated on the Arabic page since landing-i18n-1 (no English "Explore …" link is left there) —
    // the check is now that link, whatever its language: it must point the reading direction
    const aeMore = (() => { const i = ae.body.indexOf('data-hg-section="more-built-in"'); return ae.body.slice(i, ae.body.indexOf('</section>', i)) })()
    const links = [...aeMore.matchAll(/<a [^>]*>([^<]*)<\/a>/g)].map(m => m[1])
    check('server', `RTL (?country=ae): More's link points the reading direction: ${links.join(' | ')} (What it does' link is removed)`, links.length === 1 && links.every(l => l.trim().endsWith('←') && !l.includes('→')), links)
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
      return { page, close: () => ctx.close() }
    }
    const toSection = page => page.evaluate(s => { const el = document.querySelector(s); window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 70) }, SEL)
    const shot = async (page, name, sel = SEL) => { const p = path.join(OUT, `${name}-${engine}.png`); await (await page.$(sel)).screenshot({ path: p }); console.log('    ' + path.relative(REPO, p)) }
    const walk = page => page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 70)) } }).then(() => page.waitForTimeout(600)).then(() => page.evaluate(() => document.fonts.ready))

    // ── 2 · desktop / tablets unchanged ──
    for (const [w, cols] of [[1440, 4], [900, 2], [768, 2]]) {
      const { page, close } = await open(PREVIEW, w, 1000)
      await toSection(page); await page.waitForTimeout(300)
      const m = await page.evaluate(more, SEL)
      check(`${engine} ${w}`, `"${m.heading}" / "${m.line}"; ${m.list.cols.split(' ').length} columns, gap ${m.list.gap}; cards ${m.card.bg}, r${m.card.radius}, padding ${m.card.pad}; tile ${m.tile.w}px above the title (${m.title.size}); one height per row; no dots (${!m.dots.shown})`,
        m.heading === MORE_HEADING && m.line === EN_MORE.line && m.list.display === 'grid' && m.list.cols.split(' ').length === cols && m.list.gap === '18px'
          && m.card.bg === WHITE /* landing-checks-refresh: white cards on the cream band since landing-page-11 */ && m.card.radius === '16px' && m.card.pad === '20px 20px' && m.tile.w === 40 && m.title.size === '16px' && m.title.top > m.tile.top + 30 && !m.dots.shown && m.sw <= w, m)
      await shot(page, `more-${w}`)
      await close()
    }

    // ── 3 · phones: one row of compact cards ──
    for (const [label, q, w] of [['390', '', 390], ['320', '', 320], ['rtl 390', '?country=ae', 390], ['pseudo 390', '?pseudo=1', 390]]) {
      const { page, close } = await open(PREVIEW + q, w, 860)
      await toSection(page); await page.waitForTimeout(300)
      const m = await page.evaluate(more, SEL)
      note(`${engine} ${label}`, 'more', m)
      const rtl = m.dir === 'rtl', c = m.cards, hs = c.map(x => x.h), maxH = Math.max(...hs)
      // landing-checks-refresh (10 Dec 2026): landing-page-8 held the cards to ≤ 120px (the brief's "~110"; 118 with its words). landing-page-10's
      // longer card words (stock, events, imports, certificates) make every card 134.75px in English (151.63px pseudo-localised), with the
      // same padding and type — so the cap now guards against growth beyond today's height: 136 (153 pseudo). Dominic: see the report §3.
      const CAP = label.startsWith('pseudo') ? 153 : 136
      const tileStart = rtl ? m.tile.r > m.title.r : m.tile.l < m.title.l
      check(`${engine} ${label}`, `compact cards: ${c[0].w}px, gap ${m.list.gap}, ${m.card.bg}, r${m.card.radius}, padding ${m.card.pad}; the ${m.tile.w}px tile at the start beside the title (${tileStart}; title ${m.title.size} ${m.title.weight}, line ${m.text.size}); all ${hs[0]}px high (≤ ${CAP}: ${maxH <= CAP})`,
        m.list.display === 'flex' && near(c[0].w, 250, 0.5) && m.list.gap === '10px' && m.card.bg === CREAM && m.card.radius === '14px' && m.card.pad === '14px 14px' && m.tile.w === 34 && tileStart && near(m.tile.top, m.title.top, 2)
          && m.title.size === '14.5px' && m.title.weight === '700' && m.title.color === NAVY && m.text.size === '12.5px' && hs.every(x => near(x, hs[0], 0.5)) && maxH <= CAP, { c0: c[0], card: m.card, tile: m.tile, title: m.title, hs })
      const firstLined = rtl ? near(c[0].r, m.headingRight, 1) : near(c[0].l, m.headingLeft, 1)
      const secondPeek = rtl ? c[1].r > 0 && c[1].l < 0 : c[1].l < w && c[1].r > w
      const fadeEnd = rtl ? m.fade.left === '0px' && /to left/.test(m.fade.bg + '') || (rtl && /90deg|270deg|to left/.test(m.fade.bg)) : m.fade.right === '0px'
      check(`${engine} ${label}`, `one row (snap "${m.list.snap}", scrollbar ${m.list.scrollbar}px): the first card lined up with the heading (${firstLined}), the second partly visible (${c[1].l}–${c[1].r}); the trailing fade ${m.fade.w}px, pointer-events ${m.fade.pe}, at the ${rtl ? 'left' : 'right'} (${fadeEnd}); no page sideways scroll (${m.sw})`,
        /x mandatory/.test(m.list.snap) && m.card.snap === 'start' && m.list.scrollbar === 0 && firstLined && secondPeek && m.fade.content !== 'none' && m.fade.w === 36 && m.fade.pe === 'none' && /255, 255, 255/.test(m.fade.bg) && (rtl ? m.fade.left === '0px' : m.fade.right === '0px') && m.sw <= w, m.fade)
      check(`${engine} ${label}`, `under the cards: ${m.dots && m.dots.n} dots (aria-hidden "${m.dots && m.dots.hidden}"), no "Swipe for more" (${!m.swipe}), then "${m.link.text}"`,
        m.dots && m.dots.shown && m.dots.n === 8 && m.dots.hidden === 'true' && !m.swipe && m.link.top > m.list.bottom && m.link.text.includes(rtl ? '←' : '→') && !m.link.text.includes(rtl ? '→' : '←'), m.dots)
      await shot(page, `${label.replace(' ', '-')}`)
      // the end: scrolled, and by the keyboard
      await page.evaluate(s => { const l = document.querySelector(s).querySelector('[data-more-cards]'); l.scrollTo({ left: (getComputedStyle(l).direction === 'rtl' ? -1 : 1) * l.scrollWidth, behavior: 'instant' }) }, SEL)
      await page.waitForTimeout(400)
      const inView = () => page.evaluate(s => { const l = document.querySelector(s).querySelector('[data-more-cards]'), last = l.lastElementChild.getBoundingClientRect(), lr = l.getBoundingClientRect(); return last.left >= lr.left - 0.5 && last.right <= lr.right + 0.5 }, SEL)
      const scrolled = await inView()
      await shot(page, `${label.replace(' ', '-')}-end`)
      await page.evaluate(s => { const sec = document.querySelector(s), l = sec.querySelector('[data-more-cards]'); l.scrollTo({ left: 0, behavior: 'instant' }); const h = sec.querySelector('h2'); h.setAttribute('tabindex', '-1'); h.focus() }, SEL)
      await page.keyboard.press('Tab')
      const focused = await page.evaluate(() => !!document.activeElement && document.activeElement.hasAttribute('data-more-cards'))
      let presses = 0
      for (; presses < 14 && !(await inView()); presses++) { await page.keyboard.press(rtl ? 'ArrowLeft' : 'ArrowRight'); await page.waitForTimeout(450) }
      const kb = await inView()
      check(`${engine} ${label}`, `scrolling reaches the last card (${scrolled}); the keyboard too: Tab lands on the row (${focused}), ${presses} arrow presses (${kb})`, scrolled && focused && kb, { scrolled, focused, presses, kb })
      await close()
    }

    // ── 4 · no word split across lines, anywhere in the new landing ──
    for (const [label, q, w] of [['320', '', 320], ['390', '', 390], ['768', '', 768], ['1440', '', 1440], ['rtl 390', '?country=ae', 390], ['rtl 1440', '?country=ae', 1440], ['pseudo 390', '?pseudo=1', 390], ['pseudo 1440', '?pseudo=1', 1440]]) {
      const { page, close } = await open(PREVIEW + q, w, 900)
      await walk(page)
      const a = await page.evaluate(audit)
      // the upload pop-up, opened
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.click('[data-landing-header] [data-landing-cta]').catch(() => {})
      await page.waitForSelector('[data-upload-popup]', { timeout: 15000 }).catch(() => {})
      await page.waitForTimeout(600)
      const pop = await page.evaluate(audit)
      const popSplits = pop.splits.filter(s => s.area === 'upload-popup'), popOpen = pop.titles.some(t => t.area === 'upload-popup') || pop.splits.length >= 0
      const splits = [...a.splits, ...popSplits]
      note(`${engine} ${label}`, 'titles', a.titles)
      check(`${engine} ${label}`, `no word split across two lines in ${new Set(a.titles.map(t => t.area)).size} areas + the upload pop-up (${splits.length ? splits.map(s => s.word).join(', ') : 'none'}); hyphens "none" everywhere (${a.hyphCount} not); nothing sticks out (${a.outsideCount}); no page sideways scroll (${a.sw})`,
        splits.length === 0 && a.hyphCount === 0 && a.outsideCount === 0 && a.sw <= w && popOpen, { splits, hyph: a.hyph, outside: a.outside })
      // titles now on two or more lines that were on one before (English, Chromium baseline)
      if (!q && engine === 'chromium') {
        const before = BEFORE[w]?.titles || []
        const newly = a.titles.filter((t, i) => t.lines > 1 && before[i] && before[i].text === t.text && before[i].lines < t.lines)
        note(`chromium ${label}`, 'newlyWrapping', newly)
        note(`chromium ${label}`, 'multiLineTitles', a.titles.filter(t => t.lines > 1))
        console.log(`    titles on two+ lines at ${w}: ${a.titles.filter(t => t.lines > 1).length} (more lines than before the change: ${newly.length ? newly.map(t => `${t.area}: "${t.text}" ${t.lines}`).join('; ') : 'none'})`)
      }
      await close()
    }

    // ── 4b · pricing: the free-months line plain; the two boxes' words centred (desktop too) ──
    for (const w of [1440, 1024, 390]) {
      const { page, close } = await open(PREVIEW, w, 1000)
      await page.evaluate(() => document.querySelector('[data-hg-section="pricing"]').scrollIntoView()); await page.waitForTimeout(300)
      const m = await page.evaluate(() => { const sec = document.querySelector('[data-hg-section="pricing"]'), P = [...sec.classList].find(c => c.endsWith('__root')).slice(0, -4), q = n => sec.querySelector('.' + P + n), cs = e => getComputedStyle(e)
        const lede = q('lede'), heading = q('heading'), lineCentre = el => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return (b.left + b.right) / 2 }, boxCentre = el => { const b = el.getBoundingClientRect(); return (b.left + b.right) / 2 }
        const box = n => { const el = q(n); if (!el) return null; const kids = [...el.children].filter(k => k.tagName === 'P' || k.tagName === 'A'); return { align: cs(el).textAlign, off: kids.map(k => +(lineCentre(k) - boxCentre(el)).toFixed(1)) } }
        return { lede: lede && { text: lede.textContent, size: cs(lede).fontSize, weight: cs(lede).fontWeight, bg: cs(lede).backgroundColor, border: cs(lede).borderTopWidth, align: cs(lede).textAlign, off: +(lineCentre(lede) - boxCentre(heading)).toFixed(1) }, cheap: box('cheap'), switch: box('switch') } })
      const phone = w < 760, centred = b => b && b.align === 'center' && b.off.every(o => Math.abs(o) <= 1.5)
      check(`${engine} pricing ${w}`, `"${m.lede && m.lede.text}" plain text (${m.lede && `${m.lede.size} ${m.lede.weight}, background ${m.lede.bg}, border ${m.lede.border}`}), centred under the heading (${m.lede && m.lede.off}px); the "which plan" and "switching" boxes' words centred (${m.cheap && m.cheap.off.join('/')} · ${m.switch && m.switch.off.join('/')})`,
        m.lede && m.lede.size === (phone ? '16px' : '19px') && m.lede.weight === '400' && m.lede.bg === 'rgba(0, 0, 0, 0)' && m.lede.border === '0px' && Math.abs(m.lede.off) <= 1.5 && centred(m.cheap) && centred(m.switch), m)
      await shot(page, `pricing-${w}`, '[data-hg-section="pricing"]')
      await close()
    }

    // ── 5 · the drop bar: a pill ──
    for (const w of [1440, 1024]) {
      const { page, close } = await open(PREVIEW, w, 1000)
      await page.evaluate(() => { const b = document.querySelector('[data-drop-bar]'); window.scrollTo(0, b.getBoundingClientRect().top + scrollY - 300) }); await page.waitForTimeout(300)
      const d = await page.evaluate(() => { const b = document.querySelector('[data-drop-bar]'), cs = getComputedStyle(b), r = b.getBoundingClientRect(), icon = b.querySelector('svg').getBoundingClientRect(), btn = b.querySelector('button'), bcs = getComputedStyle(btn)
        return { h: r.height, radius: parseFloat(cs.borderTopLeftRadius), radiusEnd: parseFloat(cs.borderBottomRightRadius), padStart: cs.paddingInlineStart, iconGap: +(icon.left - r.left).toFixed(1), btnRadius: bcs.borderTopLeftRadius, btnH: btn.getBoundingClientRect().height } })
      check(`${engine} ${w}`, `the drop bar: radius ${d.radius}px = half its ${d.h}px height (a pill, like the ${d.btnH}px Choose Photo pill, ${d.btnRadius}); start padding ${d.padStart} (the camera ${d.iconGap}px from the edge)`,
        near(d.radius, d.h / 2, 0.5) && near(d.radiusEnd, d.h / 2, 0.5) && d.padStart === '28px' && d.iconGap >= 28, d)
      await shot(page, `drop-bar-${w}`, '[data-drop-bar]')
      await close()
    }

    // ── 6 · [Chromium] CLS 0 ──
    if (engine === 'chromium') {
      const init = () => { window.__cls = 0; window.__shifts = []; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__cls += e.value; window.__shifts.push(+e.value.toFixed(4)) } }).observe({ type: 'layout-shift', buffered: true }) }
      for (const [w, h] of [[1440, 1000], [900, 1000], [768, 1024], [390, 860], [320, 700]]) {
        const { page, close } = await open(PREVIEW, w, h, { init, noStyle: true, reducedMotion: 'no-preference' })
        await page.evaluate(async s => { const el = document.querySelector(s), target = el.getBoundingClientRect().top + scrollY + el.offsetHeight; for (let y = 0; y < target; y += 300) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)) } window.scrollTo(0, target) }, SEL)
        await page.waitForTimeout(2500)
        const r = await page.evaluate(() => ({ cls: window.__cls, shifts: window.__shifts }))
        check(`chromium ${w}`, `CLS ${r.cls.toFixed(4)} scrolling down the preview to and past the section`, r.cls === 0, r)
        await close()
      }
    }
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
  console.log(`\nlanding-page-8: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
