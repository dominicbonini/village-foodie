#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-page-7-screens.cjs — landing-page-7 (9 December 2026, docs/landing-page-7-report.md)
// "And there's more built in" (components/public/landing/MoreBuiltIn.tsx) on the running dev server's /dev/landing-preview (it never
// starts a server; BASE default http://localhost:3000, LIVE default http://hatchgrab.localhost:3000/uk). Writes docs/landing-page-7/
// (screenshots + checks.json). FAILS when:
//   1 · the server HTML lacks the section or one of its words, or still has the removed "Coming soon" line; the link is not the header's Features address; the section is not directly
//       after What it does and before Getting going; its band is not cream at 1440 / white at 390 (landing-page-11; Dominic after landing-page-12)
//       between the cream What it does and the navy Getting going (landing-checks-refresh: was "white, no two neighbours alike");
//   2 · [1440] not a 4 × 2 grid with 18px gaps and equal-height rows; [900 / 768] not 2 columns; the cards are not white (landing-page-11; were cream), 16px
//       round, 20px padding, borderless with a shadow; the tile not 40px / 11px; the title not 16px bold navy, the line not 14px; "more" not
//       orange; the link not top-right (≥ 760px);
//   3 · [390] the band not white with cream cards (Dominic after landing-page-12); not one sideways scroller (cards ~250px, 10px gaps — landing-page-8's compact cards; snapping, no scrollbar) with the first card lined up with the heading and
//       the second cut off at the right; the page scrolls sideways; scrolling (and the keyboard) does not reach the last card; the dots
//       are not 8, aria-hidden, the last lit at the end; the link not under the cards;
//   4 · RTL (?country=ae) and ?pseudo=1 at 1440 and 390: overflow; RTL not mirrored (the link on the left, the row starting at the right
//       and scrolling leftwards to the last card);
//   5 · [Chromium] CLS > 0 scrolling down to and past the section (1440 / 900 / 768 / 390);
//   6 · the live landing (LIVE) has the section, or differs from docs/landing-preview-1's screenshots of it, pixel for pixel.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = process.env.OUT || path.join(REPO, 'docs/landing-page-7')   // landing-checks-refresh (10 Dec 2026): OUT overrides, so a re-run need not overwrite the round's evidence
const BASE = process.env.BASE || 'http://localhost:3000'
const LIVE = process.env.LIVE || 'http://hatchgrab.localhost:3000/uk'
const PREVIEW = `${BASE}/dev/landing-preview`
const SEL = '[data-hg-section="more-built-in"]'
const CREAM = 'rgb(255, 249, 243)', WHITE = 'rgb(255, 255, 255)', NAVY = 'rgb(15, 36, 64)', ORANGE = 'rgb(242, 107, 29)'
// landing-page-8 (9 Dec 2026): the heading "And there's more.", its line and the schedule card reworded (Dominic) — only these expectations changed
// landing-checks-refresh (10 Dec 2026): the section's words are now keys (landingNew.more, landing-i18n-1) and were reworded since
// (landing-page-10: "More than just online ordering.", its eyebrow, the stock / events / imports / certificates cards; landing-page-11: "Automatic
// schedule import"). So the expected words are READ from messages/en-GB.json (the staff card's title is the live comparison key), as the
// server writes them in HTML (& → &amp;) — a later rewording needs no edit here.
const EN_MORE = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8')).landingNew.more
const STAFF_TITLE = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8')).comparison.features.staff.label
const asHtml = t => t.replace(/&/g, "&amp;")
const ACCENT = EN_MORE.heading.match(/<o>(.*?)<\/o>/)[1]   // "More than"
const WORDS = [EN_MORE.eyebrow, `>${ACCENT}<`, EN_MORE.heading.replace(/<o>.*?<\/o>/, '').trim(), EN_MORE.line,
  // ⚠️ RE-PINNED (website-features-1, 26 December 2026): Dominic's eight cards — loyalty and Google reviews replace Staff logins and Automatic schedule import, and the profit card is
  // "Profit, forecasts & accounting" (its text depends on Sage and the Xero/QuickBooks connection: GB with the connection off, as here, is profitText)
  ...['stock', 'deals', 'events', 'printing', 'loyalty', 'reviews', 'profit', 'certificates'].flatMap(k => [EN_MORE[k + 'Title'], EN_MORE[k + 'Text']]),
  EN_MORE.link].map(asHtml)
// Dominic, 9 Dec 2026: no "Coming soon" line — none of these may be in the section
const GONE = ['Coming soon', 'Card payments on your phone', 'Loyalty stamp cards', 'Order ready']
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

// ── in the page ──
function measure(sel) {
  const sec = document.querySelector(sel), P = [...sec.classList].find(c => c.endsWith('__root')).slice(0, -4), q = n => sec.querySelector('.' + P + n)
  const R = e => e.getBoundingClientRect(), cs = e => getComputedStyle(e), f = x => +x.toFixed(2)
  const list = q('cards'), cards = [...list.children], heading = q('heading'), link = q('link'), dots = q('dots')
  const cr = cards.map(R), lr = R(list), hr = R(heading), kr = R(link), sr = R(sec)
  const rows = []; for (const b of cr) { let r = rows.find(x => near2(x.top, b.top)); if (!r) rows.push(r = { top: b.top, n: 0, hs: [] }); r.n++; r.hs.push(f(b.height)) }
  function near2(a, b) { return Math.abs(a - b) < 2 }
  const c0 = cs(cards[0]), tile = cards[0].querySelector('.' + P + 'tile'), title = cards[0].querySelector('h3'), text = cards[0].querySelector('.' + P + 'cardText')
  const accent = q('accent')
  // anything outside the section sideways, leaving out the scroller's own cards (they overflow it by design, inside its scroll box)
  const outside = [...sec.querySelectorAll('*')].filter(e => !list.contains(e) || e === list).filter(e => { const b = R(e); return b.width > 0 && (b.left < sr.left - 1 || b.right > sr.right + 1) }).map(e => String(e.className).slice(0, 40))
  return {
    dir: cs(sec).direction, bg: cs(sec).backgroundColor, sw: document.documentElement.scrollWidth, iw: innerWidth,
    heading: { size: cs(heading).fontSize, left: f(hr.left), right: f(hr.right), top: f(hr.top), align: cs(heading).textAlign }, accent: accent && { text: accent.textContent, color: cs(accent).color },
    line: cs(q('line')).fontSize,
    list: { display: cs(list).display, cols: cs(list).gridTemplateColumns, gap: cs(list).columnGap, rowGap: cs(list).rowGap, left: f(lr.left), right: f(lr.right), top: f(lr.top), bottom: f(lr.bottom),
      overflowX: cs(list).overflowX, snap: cs(list).scrollSnapType, scrollbar: list.offsetHeight - list.clientHeight, tabIndex: list.tabIndex, scrollW: list.scrollWidth, clientW: list.clientWidth },
    cards: cr.map(b => ({ l: f(b.left), r: f(b.right), w: f(b.width), h: f(b.height), top: f(b.top) })), rows: rows.map(r => ({ n: r.n, hs: r.hs })),
    texts: cards.map(c => c.querySelector('h3').textContent),
    card: { bg: c0.backgroundColor, radius: c0.borderTopLeftRadius, pad: c0.paddingTop + ' ' + c0.paddingInlineStart, border: c0.borderTopWidth + ' ' + c0.borderTopStyle, shadow: c0.boxShadow !== 'none', snap: c0.scrollSnapAlign },
    tile: { w: f(R(tile).width), h: f(R(tile).height), radius: cs(tile).borderTopLeftRadius, color: cs(tile).color, icon: !!tile.querySelector('svg[aria-hidden="true"]') },
    title: { size: cs(title).fontSize, weight: cs(title).fontWeight, color: cs(title).color }, text: { size: cs(text).fontSize },
    link: { href: link.getAttribute('href'), left: f(kr.left), right: f(kr.right), top: f(kr.top), bottom: f(kr.bottom) },
    headerFeatures: (() => { const h = document.querySelector('[data-landing-header]'); const a = h && [...h.querySelectorAll('a')].find(x => /features/i.test(x.getAttribute('href') || '')); return a ? a.getAttribute('href') : null })(),
    dots: { shown: cs(dots).display !== 'none', n: dots.children.length, hidden: dots.getAttribute('aria-hidden'), on: [...dots.children].findIndex(d => d.className.includes('dotOn')) },
    outside: outside.slice(0, 5),
  }
}

;(async () => {
  console.log(`landing-page-7 · ${PREVIEW} · live ${LIVE}`)
  // ── 1 · the server HTML ──
  {
    const r = await get(PREVIEW)
    const at = r.body.indexOf('data-hg-section="more-built-in"'), end = r.body.indexOf('</section>', at), html = r.body.slice(at, end)
    const missing = WORDS.filter(w => !html.includes(w))
    const left = GONE.filter(w => html.includes(w))
    check('server', `GET /dev/landing-preview ${r.status}; the section is in the HTML with every word (${WORDS.length - missing.length}/${WORDS.length}) and no "Coming soon" line (${left.length ? left.join(', ') : 'none of its words'})`, r.status === 200 && at > 0 && missing.length === 0 && left.length === 0, { missing, left })
    const order = [...r.body.matchAll(/data-hg-section="([^"]+)"/g)].map(m => m[1])
    const i = order.indexOf('more-built-in')
    check('server', `the section sits between "${order[i - 1]}" and "${order[i + 1]}" (order: ${order.join(' › ')})`, order[i - 1] === 'what-it-does' && order[i + 1] === 'getting-going', order)
    const live = await get(LIVE)
    check('server', `the live landing (${LIVE}) ${live.status} does not have the section`, live.status === 200 && !live.body.includes('more-built-in') && !live.body.includes(asHtml(EN_MORE.line)))
  }

  const pw = require('playwright')
  const { PNG } = require('pngjs')
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    const open = async (url, w, h, opts = {}) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: opts.reducedMotion || 'no-preference' })
      const page = await ctx.newPage()
      if (opts.init) await page.addInitScript(opts.init)
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      if (!opts.noStyle) await page.addStyleTag({ content: 'nextjs-portal{display:none!important} [data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}' })
      return { page, close: () => ctx.close() }
    }
    const toSection = page => page.evaluate(s => { const el = document.querySelector(s); window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 70) }, SEL)
    const shot = async (page, name) => { const p = path.join(OUT, `${name}-${engine}.png`); await (await page.$(SEL)).screenshot({ path: p }); console.log('    ' + path.relative(REPO, p)) }

    // ── 1b · the bands ──
    // landing-checks-refresh (10 Dec 2026): landing-page-11 made the landing all cream (the testimonial white, Getting going navy) — More is a
    // CREAM band on desktop and tablets, so "white, no two neighbours alike" no longer holds; on PHONES More is white again (Dominic, after
    // landing-page-12), with cream cards. Checked: More's band at 1440 (cream) and 390 (white), between What it does (cream) and Getting going (navy).
    for (const [w, want] of [[1440, CREAM], [390, WHITE]]) {
      const { page, close } = await open(PREVIEW, w, 1000)
      const bands = await page.evaluate(() => [...document.querySelectorAll('[data-hg-section]')].map(x => [x.dataset.hgSection, getComputedStyle(x).backgroundColor]))
      const i = bands.findIndex(b => b[0] === 'more-built-in')
      check(`${engine} bands ${w}`, `${w < 760 ? 'white' : 'cream'} (${bands[i][1]}) between ${bands[i - 1][0]} (${bands[i - 1][1]}) and ${bands[i + 1][0]} (${bands[i + 1][1]})`,
        bands[i][1] === want && bands[i - 1][0] === 'what-it-does' && bands[i - 1][1] === CREAM && bands[i + 1][0] === 'getting-going' && bands[i + 1][1] === NAVY, bands)
      note(`${engine} bands ${w}`, 'GB', bands)
      await close()
    }

    // ── 2 · desktop / tablets ──
    for (const [w, h, cols] of [[1440, 1000, 4], [900, 1000, 2], [768, 1024, 2]]) {
      const { page, close } = await open(PREVIEW, w, h)
      await toSection(page); await page.waitForTimeout(400)
      const m = await page.evaluate(measure, SEL)
      note(`${engine} ${w}`, 'layout', m)
      const nCols = m.list.cols.split(' ').length, rowsOk = m.rows.length === 8 / cols && m.rows.every(r => r.n === cols && r.hs.every(x => near(x, r.hs[0], 0.5)))
      check(`${engine} ${w}`, `${cols} columns (${m.list.cols}), gaps ${m.list.gap} / ${m.list.rowGap}, ${m.rows.length} rows of ${m.rows.map(r => r.n).join('/')} cards, each row one height (${m.rows.map(r => r.hs[0]).join(' / ')}px)`,
        m.list.display === 'grid' && nCols === cols && m.list.gap === '18px' && m.list.rowGap === '18px' && rowsOk, m.rows)
      check(`${engine} ${w}`, `cards: ${m.card.bg}, radius ${m.card.radius}, padding ${m.card.pad}, border ${m.card.border}, shadow ${m.card.shadow}; tile ${m.tile.w}×${m.tile.h} r${m.tile.radius} orange icon; title ${m.title.size} ${m.title.weight} navy; line ${m.text.size}`,
        m.card.bg === WHITE /* landing-checks-refresh: white cards on the cream band since landing-page-11 (were cream on white) */ && m.card.radius === '16px' && m.card.pad === '20px 20px' && /^0px/.test(m.card.border) && m.card.shadow && m.tile.w === 40 && m.tile.h === 40 && m.tile.radius === '11px' && m.tile.color === ORANGE && m.tile.icon
          && m.title.size === '16px' && m.title.weight === '700' && m.title.color === NAVY && m.text.size === '14px', { card: m.card, tile: m.tile, title: m.title, text: m.text })
      check(`${engine} ${w}`, `heading ${m.heading.size} ("${m.accent && m.accent.text}" ${m.accent && m.accent.color}), line ${m.line}; the eight titles in order (${m.texts.join(' · ')})`,
        m.heading.size === '46px' && m.line === '19px' && m.accent && m.accent.text === ACCENT /* landing-checks-refresh: "More than" (landing-page-10) */ && m.accent.color === ORANGE && m.texts.length === 8 && m.texts[4] === EN_MORE.loyaltyTitle /* ⚠️ RE-PINNED (website-features-1, 26 December 2026): was STAFF_TITLE */, m.texts)
      check(`${engine} ${w}`, `"Explore all features →" top-right (its right ${m.link.right} = the cards' ${m.list.right}; above the cards: ${m.link.bottom} ≤ ${m.list.top}) → ${m.link.href} (the header's Features: ${m.headerFeatures})`,
        near(m.link.right, m.list.right, 1) && m.link.bottom <= m.list.top && m.link.href === m.headerFeatures && !!m.link.href, m.link)
      check(`${engine} ${w}`, `dots hidden (${!m.dots.shown}); no sideways scroll (${m.sw}), nothing outside (${m.outside.length})`,
        !m.dots.shown && m.sw <= w && m.outside.length === 0, m)
      await shot(page, `section-${w}`)
      await close()
    }

    // ── 3 · phones: the sideways row ──
    for (const [label, q, w, h] of [['390', '', 390, 860], ['rtl 390', '?country=ae', 390, 860], ['pseudo 390', '?pseudo=1', 390, 860]]) {
      const { page, close } = await open(PREVIEW + q, w, h)
      await toSection(page); await page.waitForTimeout(400)
      const m = await page.evaluate(measure, SEL)
      note(`${engine} ${label}`, 'layout', m)
      const rtl = m.dir === 'rtl', c = m.cards
      const firstLined = rtl ? near(c[0].r, m.heading.right, 1) : near(c[0].l, m.heading.left, 1)
      const secondCut = rtl ? c[1].l < 0 && c[1].r > 0 : c[1].r > w && c[1].l < w
      const ok = m.list.display === 'flex' && m.list.overflowX === 'auto' && /x mandatory/.test(m.list.snap) && m.card.snap === 'start' && m.list.scrollbar === 0 && m.list.gap === '10px'   // landing-page-8: 10px gaps, ~250px cards
        && c.every(x => near(x.w, 250, 0.5)) && firstLined && secondCut && m.sw <= w && m.outside.length === 0 && (label.startsWith('pseudo') || m.heading.size === '32px')
      check(`${engine} ${label}`, `one sideways row: cards ${c[0].w}px, gap ${m.list.gap}, snap "${m.list.snap}", scrollbar ${m.list.scrollbar}px; the first card lined up with the heading (${firstLined}); the second cut off at the ${rtl ? 'left' : 'right'} (${c[1].l}–${c[1].r}); no page sideways scroll (${m.sw})`, ok, { list: m.list, cards: c.slice(0, 2), heading: m.heading, outside: m.outside })
      // landing-checks-refresh (10 Dec 2026): on phones a white band with CREAM cards (Dominic, after landing-page-12)
      check(`${engine} ${label}`, `phones: the band white (${m.bg}), the cards cream (${m.card.bg}) with their shadow (${m.card.shadow})`, m.bg === WHITE && m.card.bg === CREAM && m.card.shadow, { bg: m.bg, card: m.card })
      check(`${engine} ${label}`, `${m.dots.n} dots, aria-hidden "${m.dots.hidden}", the first lit (${m.dots.on}); the link under the cards (${m.link.top} > ${m.list.bottom}) → ${m.link.href}`,
        m.dots.shown && m.dots.n === 8 && m.dots.hidden === 'true' && m.dots.on === 0 && m.link.top > m.list.bottom && m.link.href === m.headerFeatures, m.dots)
      // scroll to the end: the last card wholly in view, the last dot lit
      await page.evaluate(s => { const l = document.querySelector(s).querySelector('[data-more-cards]'); l.scrollTo({ left: (getComputedStyle(l).direction === 'rtl' ? -1 : 1) * l.scrollWidth, behavior: 'instant' }) }, SEL)
      await page.waitForTimeout(500)
      const e = await page.evaluate(s => { const l = document.querySelector(s).querySelector('[data-more-cards]'), last = l.lastElementChild.getBoundingClientRect(), lr = l.getBoundingClientRect(), dots = document.querySelector(s).querySelector('[data-more-dots]')
        return { x: l.scrollLeft, last: [last.left, last.right], box: [lr.left, lr.right], on: [...dots.children].findIndex(d => /dotOn/.test(d.className)) } }, SEL)
      check(`${engine} ${label}`, `scrolled to the end (scrollLeft ${Math.round(e.x)}): the last card wholly in view (${Math.round(e.last[0])}–${Math.round(e.last[1])}), the last dot lit (${e.on})`,
        e.last[0] >= e.box[0] - 0.5 && e.last[1] <= e.box[1] + 0.5 && e.on === 7 && (rtl ? e.x < 0 : e.x > 0), e)
      await shot(page, `${label.replace(' ', '-')}-end`)
      // the keyboard: Tab to the row (focusable region named by the heading), then the arrow key until the last card is in view
      await page.evaluate(s => { const l = document.querySelector(s).querySelector('[data-more-cards]'); l.scrollTo({ left: 0, behavior: 'instant' }); document.querySelector(s).querySelector('h2').setAttribute('tabindex', '-1'); document.querySelector(s).querySelector('h2').focus() }, SEL)
      await page.keyboard.press('Tab')
      const focused = await page.evaluate(() => document.activeElement && document.activeElement.hasAttribute('data-more-cards') && document.activeElement.getAttribute('aria-labelledby'))
      // one press per card, each given time to finish its (snapping) scroll
      let presses = 0
      for (; presses < 14; presses++) {
        const done = await page.evaluate(s => { const l = document.querySelector(s).querySelector('[data-more-cards]'), last = l.lastElementChild.getBoundingClientRect(), lr = l.getBoundingClientRect(); return last.left >= lr.left - 0.5 && last.right <= lr.right + 0.5 }, SEL)
        if (done) break
        await page.keyboard.press(rtl ? 'ArrowLeft' : 'ArrowRight'); await page.waitForTimeout(450)
      }
      note(`${engine} ${label}`, 'keyPresses', presses)
      const kb = await page.evaluate(s => { const l = document.querySelector(s).querySelector('[data-more-cards]'), last = l.lastElementChild.getBoundingClientRect(), lr = l.getBoundingClientRect(); return { inView: last.left >= lr.left - 0.5 && last.right <= lr.right + 0.5, x: l.scrollLeft } }, SEL)
      check(`${engine} ${label}`, `the keyboard: Tab after the heading lands on the row (labelled by ${focused}); the arrow key scrolls it to the last card (${kb.inView}, scrollLeft ${Math.round(kb.x)}, ${presses} presses)`, !!focused && kb.inView, { focused, kb })
      await close()
    }

    // ── 4 · RTL and pseudo at 1440 ──
    for (const [label, q] of [['rtl 1440', '?country=ae'], ['pseudo 1440', '?pseudo=1']]) {
      const { page, close } = await open(PREVIEW + q, 1440, 1000)
      await toSection(page); await page.waitForTimeout(400)
      const m = await page.evaluate(measure, SEL)
      note(`${engine} ${label}`, 'layout', m)
      const rtl = label.startsWith('rtl')
      const mirrored = !rtl || (m.dir === 'rtl' && near(m.link.left, m.list.left, 1) && near(m.heading.right, m.list.right, 1) && m.cards[0].r > m.cards[1].r)
      check(`${engine} ${label}`, `${rtl ? `RTL: the link on the left, the heading on the right, the first card at the right (${mirrored}); ` : 'pseudo-localised: '}4 columns, rows one height (${m.rows.map(r => r.hs.join('/')).join(' · ')}); no sideways scroll (${m.sw}), nothing outside (${m.outside.length})`,
        mirrored && m.list.cols.split(' ').length === 4 && m.rows.every(r => r.hs.every(x => near(x, r.hs[0], 0.5))) && m.sw <= 1440 && m.outside.length === 0, m)
      await shot(page, label.replace(' ', '-'))
      await close()
    }

    // ── 5 · [Chromium] CLS 0 ──
    if (engine === 'chromium') {
      const init = () => { window.__cls = 0; window.__shifts = []; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__cls += e.value; window.__shifts.push(+e.value.toFixed(4)) } }).observe({ type: 'layout-shift', buffered: true }) }
      for (const [w, h] of [[1440, 1000], [900, 1000], [768, 1024], [390, 860]]) {
        const { page, close } = await open(PREVIEW, w, h, { init, noStyle: true })
        await page.evaluate(async s => { const el = document.querySelector(s), target = el.getBoundingClientRect().top + scrollY + el.offsetHeight; for (let y = 0; y < target; y += 300) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)) } window.scrollTo(0, target) }, SEL)
        await page.waitForTimeout(2500)
        const r = await page.evaluate(() => ({ cls: window.__cls, shifts: window.__shifts }))
        check(`chromium ${w}`, `CLS ${r.cls.toFixed(4)} scrolling down the preview to and past the section`, r.cls === 0, r)
        await close()
      }
    }
    await browser.close()
  }

  // ── 6 · the live landing unchanged ──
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
  console.log(`\nlanding-page-7: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
