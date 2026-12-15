#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-sections-design-2.cjs — landing-sections-design-2 (8 December 2026, docs/landing-sections-design-2-report.md)
// Dominic's design changes to the two standalone landing sections, from the updated mockups (chalkboard-mockup-desktop / -mobile.html,
// what-it-does-mockup.html). Run by hand: node scripts/landing-sections-design-2.cjs   (BASE, default http://localhost:3000; it never
// starts a server). Chromium and WebKit, on /dev/chalkboard-section and /dev/what-it-does.
//
// Writes fixed file names into docs/landing-sections-design-2/ (a re-run overwrites) and checks.json. FAILS (exit 1) when:
//   1 · chalkboard computed sizes differ from the mockups — 1440: board = card = 320 × 380 (frame 13, board 20/22, MENU 38px Caveat 700,
//       underline 130, dishes 25/30px 4px apart; card 22px padding, radius 20, title 16px, rows 36px / 16px 7px apart, Place order 46px
//       19px bold at the card's bottom; arrow 90 × 44, gaps 48, camera 104 × 80 at −100 / 150 from the board; shadows 0 18px 36px);
//       390: the flip stage 280 × 370, 40px above it; six dishes on both faces; "Monster", "Crunchy", "ONLINE" or "Chips" in either section;
//       940–1199: sideways scroll, card dishes below 16px, the button not 19px bold, or the camera off screen;
//       Place order not 0.22s after the last row (desktop and phone), or the rows not from 2.65s / 2.95s 0.12s apart;
//   2 · the time slots wrap, overflow their card, or go below 13px (320, 360, 390, 760, 1200, 1440); or they don't start hidden and pop in
//       in order (0, 0.45, 0.9, 1.35s, 0.5s each — the 18:14 mockup), 12:45 already greyed and struck, the selection at 2.4s; or the final state changed (12:30 selected, 12:45
//       struck, all four shown); [< 760] Ordering paused and the capacity boxes not 34px tall like the slots; a card title hyphenated;
//   3 · an icon is not above its title at ≥ 760px (No signal: beside) or not beside it (44px tile) below 760px; the WhatsApp paragraph not
//       above the bubbles;
//   4 · [1440] the first row (times, capacity) does not play one at a time, left to right (capacity ≤ 100ms after times ends —
//       landing-sections-sequence-1; it was a 0.8s stagger);
//   5 · a share button ("Facebook", "Instagram") is clipped or cut in the final state at 320, 390, 760, 1200, 1440, 1920 (screenshots), or
//       has a logo in it (Dominic, 8 Dec: no logos for now — text labels only);
//   6 · a board line or the board moves when Caveat arrives at 1440 and 1100 (390 is checked by landing-sections-timing-1).

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/landing-sections-design-2')
const BASE = process.env.BASE || 'http://localhost:3000'
const CHALK = `${BASE}/dev/chalkboard-section`, WID = `${BASE}/dev/what-it-does`
fs.mkdirSync(OUT, { recursive: true })

const DISHES = ['Classic Burger', 'Loaded Fries', 'Taco Trio', 'Corn Dog', 'Churro Bites', 'Onion Rings']
const results = {}, evidence = {}
let failed = 0
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${scope}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 700)}` : ''}`)
}
const note = (scope, key, value) => { (evidence[scope] ||= {})[key] = value }
const get = url => new Promise((resolve, reject) => {
  const req = http.get(url, { timeout: 180000 }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)) })
  req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout')))
})
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

;(async () => {
  try { for (const u of [CHALK, WID]) { const s = await get(u); if (s !== 200) throw new Error(`${u} → ${s}`) } } catch (e) {
    console.error(`🔴 the dev server at ${BASE} is not answering (${e.message}) — start it and run again`); process.exit(2)
  }
  const pw = require('playwright')
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    const open = async (url, w, h, reducedMotion = 'reduce', b = browser) => {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion })
      const page = await ctx.newPage()
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      // landing.css scrolls smoothly; the checks jump.
      await page.addStyleTag({ content: 'nextjs-portal{display:none!important} html{scroll-behavior:auto!important}' })
      return { page, close: () => ctx.close() }
    }
    const caveatReady = async page => { for (let i = 0; i < 100; i++) { if (await page.evaluate(() => [...document.fonts].some(f => /caveat/i.test(f.family) && f.status === 'loaded'))) return true; await page.waitForTimeout(100) } return false }

    // ── 1 · the chalkboard ──
    const chalkMeasure = page => page.evaluate(() => {
      const sec = document.querySelector('section[data-phase]'), q = s => sec.querySelector(s), cs = el => getComputedStyle(el), r = el => el.getBoundingClientRect()
      const px = v => Math.round(parseFloat(v) * 100) / 100
      const frame = q('[class*="frame"]'), board = frame.firstElementChild, title = q('[class*="boardTitle"]'), line = q('[class*="underline"]'), list = q('[class*="boardList"]')
      const card = q('[class*="card"]:not([class*="Face"])'), head = q('[class*="cardTitle"]'), rows = [...q('[class*="cardList"]').children], order = q('[class*="orderBtn"]')
      const arrow = q('svg[class*="arrow"]'), cam = q('[class*="camera"]:not(svg)'), fr = r(frame), cr = r(card), ar = r(arrow)
      return {
        board: [fr.width, fr.height], card: [cr.width, cr.height], framePadding: px(cs(frame).paddingTop), boardPadding: [px(cs(board).paddingTop), px(cs(board).paddingLeft)],
        menu: { size: px(cs(title).fontSize), weight: +cs(title).fontWeight, caveat: /caveat/i.test(cs(title).fontFamily) }, underline: line.offsetWidth,
        dishes: { size: px(cs(list.firstElementChild).fontSize), lineHeight: px(cs(list.firstElementChild).lineHeight), gap: px(cs(list).rowGap) },
        cardBox: { padding: px(cs(card).paddingTop), radius: px(cs(card).borderTopLeftRadius), title: px(cs(head).fontSize), rowH: px(r(rows[0]).height), rowFont: px(cs(rows[0]).fontSize), gap: px(cs(q('[class*="cardList"]')).rowGap) },
        order: { h: px(r(order).height), size: px(cs(order).fontSize), weight: +cs(order).fontWeight, bottomGap: Math.round(cr.bottom - r(order).bottom) },
        arrow: ar.width ? [ar.width, ar.height] : null, gaps: ar.width ? [Math.round(ar.left - fr.right), Math.round(cr.left - ar.right)] : null,
        camera: { w: px(r(cam).width), h: px(r(cam).height), left: Math.round(r(cam).left - fr.left), top: Math.round(r(cam).top - fr.top), onScreen: r(cam).left >= 0 && r(cam).right <= innerWidth },
        shadows: [cs(frame).boxShadow.match(/0px 18px 36px/) !== null, cs(card).boxShadow.match(/0px 18px 36px/) !== null],
        boardDishes: [...list.children].map(li => li.firstElementChild.textContent.trim()), cardDishes: rows.map(li => li.firstElementChild.textContent.trim()), cardTitle: head.textContent.trim(),
        banned: (sec.textContent.match(/Monster|Crunchy|ONLINE|Chips/g) || []), sw: document.documentElement.scrollWidth, minCardFont: Math.min(...rows.map(li => parseFloat(cs(li).fontSize))),
      }
    })
    for (const [w, h] of [[1440, 1000], [1100, 1000], [940, 1000], [390, 900], [320, 900]]) {
      const { page, close } = await open(CHALK, w, h)
      await caveatReady(page); await page.waitForTimeout(300)
      const m = await chalkMeasure(page), tag = `${engine} ${w}`
      const six = same(m.boardDishes, DISHES) && same(m.cardDishes, DISHES)
      check(tag, `six dishes on both faces (${m.boardDishes.join(', ')}), card titled "${m.cardTitle}", no Monster / Crunchy / ONLINE / Chips (${m.banned.length}), no sideways scroll (${m.sw})`, six && m.cardTitle === 'YOUR MENU' && m.banned.length === 0 && m.sw <= w, m)
      if (w === 1440) {
        const want = { board: [320, 380], card: [320, 380], framePadding: 13, boardPadding: [20, 22], menu: { size: 38, weight: 700, caveat: true }, underline: 130, dishes: { size: 25, lineHeight: 30, gap: 4 },
          cardBox: { padding: 22, radius: 20, title: 16, rowH: 36, rowFont: 16, gap: 7 }, order: { h: 46, size: 19, weight: 700, bottomGap: 22 }, arrow: [90, 44], gaps: [48, 48], camera: { w: 104, h: 80, left: -100, top: 150, onScreen: true }, shadows: [true, true] }
        const diff = Object.keys(want).filter(k => !same(m[k], want[k]))
        check(tag, `desktop sizes are the mockup's: board ${m.board.join(' × ')} = card ${m.card.join(' × ')}, MENU ${m.menu.size}px, dishes ${m.dishes.size}/${m.dishes.lineHeight}, rows ${m.cardBox.rowH}px, Place order ${m.order.h}px ${m.order.size}px/${m.order.weight} ${m.order.bottomGap}px from the bottom, arrow ${m.arrow}, gaps ${m.gaps}, camera ${m.camera.w} × ${m.camera.h} at ${m.camera.left}/${m.camera.top}${diff.length ? ` — differs: ${diff.join(', ')}` : ''}`, diff.length === 0, { got: m, want })
      } else if (w >= 940) {
        check(tag, `compact row: board ${m.board.join(' × ')} = card ${m.card.join(' × ')}, card dishes ${m.minCardFont}px (≥ 16), Place order ${m.order.size}px/${m.order.weight}, camera on screen (${m.camera.left}/${m.camera.top} from the board)`, same(m.board, m.card) && m.minCardFont >= 16 && m.order.size >= 19 && m.order.weight >= 700 && m.camera.onScreen && m.sw <= w, m)
      } else {
        const st = await page.evaluate(() => { const s = document.querySelector('section[data-phase] [data-stage]'); return { w: s.getBoundingClientRect().width, h: s.getBoundingClientRect().height, mt: parseFloat(getComputedStyle(s).marginTop) } })
        check(tag, `phone flip stage ${st.w} × ${st.h}, ${st.mt}px above it (mockup: 280 × 370, 40px); rows ${m.cardBox.rowH}px, Place order ${m.order.h}px ${m.order.size}px/${m.order.weight}`, st.w === 280 && st.h === 370 && st.mt === 40 && m.cardBox.rowH === 36 && m.order.h === 46 && m.order.size === 19 && m.order.weight === 700, { st, m })
      }
      note(tag, 'chalkboard', m)
      await close()
    }
    // the rows' and Place order's start times, from the running animations
    for (const [w, h, rows0] of [[1440, 1000, 3.45], [390, 900, 3.75]]) {   // + the 0.8s pause (landing-sections-sequence-1)
      const { page, close } = await open(`${CHALK}?below=1`, w, h, 'no-preference')
      await page.evaluate(() => { const s = document.querySelector('section[data-phase]'); window.scrollTo(0, s.getBoundingClientRect().top + scrollY - innerHeight - 300) })
      await page.waitForFunction(() => document.querySelector('section[data-phase]').dataset.phase === 'armed', null, { timeout: 15000 }).catch(() => {})
      await page.evaluate(() => document.querySelector('section[data-phase] [data-stage]').scrollIntoView({ block: 'center' }))
      await page.waitForFunction(() => document.querySelector('section[data-phase]').dataset.phase === 'go', null, { timeout: 5000 }).catch(() => {})
      const d = await page.evaluate(() => {
        const sec = document.querySelector('section[data-phase]'), delay = el => { const a = el.getAnimations().find(x => /rowIn/.test(x.animationName)); return a ? Math.round(a.effect.getTiming().delay) : null }
        return { rows: [...sec.querySelectorAll('[class*="cardList"] li')].map(delay), order: delay(sec.querySelector('[class*="orderSlot"]')) }
      })
      const want = Array.from({ length: 6 }, (_, i) => Math.round((rows0 + i * 0.12) * 1000))
      check(`${engine} ${w}`, `rows start ${d.rows.join(', ')}ms (from ${rows0}s, 0.12s apart); Place order ${d.order}ms — ${d.order - d.rows[5]}ms after the last row (220)`, same(d.rows, want) && d.order - d.rows[5] === 220, { d, want })
      await close()
    }
    // Caveat arriving moves nothing on the desktop boards
    for (const w of [1440, 1100]) {
      const fresh = await pw[engine].launch()
      const { page, close } = await open(`${CHALK}?below=1`, w, 1000, 'reduce', fresh)
      const geo = () => page.evaluate(() => { const sec = document.querySelector('section[data-phase]'), fr = sec.querySelector('[class*="frame"]'), base = fr.getBoundingClientRect().top, r = el => el.getBoundingClientRect(); const rel = el => [Math.round((r(el).top - base) * 100) / 100, Math.round(r(el).height * 100) / 100]; return { chalk: sec.dataset.chalk, frame: rel(fr), title: rel(sec.querySelector('[class*="boardTitle"]')), lines: [...sec.querySelector('[class*="boardList"]').children].map(rel), card: rel(sec.querySelector('[class*="card"]:not([class*="Face"])')) } })
      const before = await geo()
      await page.evaluate(() => { const s = document.querySelector('section[data-phase]'); window.scrollTo(0, s.getBoundingClientRect().top + scrollY - innerHeight - 600) })
      await page.waitForFunction(() => document.querySelector('section[data-phase]').dataset.chalk === '1', null, { timeout: 15000 }).catch(() => {})
      const loaded = await caveatReady(page); await page.waitForTimeout(300)
      const after = await geo()
      check(`${engine} ${w}`, 'Caveat arriving moves nothing on the board (frame, MENU, all six lines, the card — positions and heights)', before.chalk === '0' && after.chalk === '1' && loaded && same({ ...before, chalk: 0 }, { ...after, chalk: 0 }), { before, after, loaded })
      await close(); await fresh.close()
    }

    // ── 2 + 3 + 5 · What it does: the slots, the icons, the WhatsApp order, the share buttons (final state) ──
    for (const w of [320, 360, 390, 759, 760, 1200, 1440, 1920]) {
      const { page, close } = await open(WID, w, 1000)
      await page.evaluate(() => document.querySelector('[data-card="3"]').scrollIntoView({ block: 'center' })); await caveatReady(page); await page.waitForTimeout(300)
      const m = await page.evaluate(() => {
        const sec = document.querySelector('section[data-what-it-does]'), r = e => e.getBoundingClientRect(), cs = e => getComputedStyle(e)
        const slots = [...sec.querySelectorAll('[data-slot]')], sr = slots.map(r), c0 = sec.querySelector('[data-card="0"]'), inner = r(c0).right - parseFloat(cs(c0).paddingRight)
        const icon = i => { const c = sec.querySelector(`[data-card="${i}"]`), ib = c.querySelector('[class*="iconBox"],[class*="sigBox"]'), b = r(ib), h = r(c.querySelector('h3')); return { pos: b.bottom <= h.top + 1 ? 'above' : (b.right <= h.left + 1 || b.left >= h.right - 1) ? 'beside' : 'other', tile: Math.round(b.width) }   /* beside = on the title's start (or end) side */ }
        const wa = sec.querySelector('[data-card="4"]'), waText = r(wa.querySelector('p:not([data-part])')), waQ = r(wa.querySelector('[data-part="question"]'))
        const screen = sec.querySelector('[data-part="sheet"]').parentElement, scr = r(screen), scene = r(sec.querySelector('[data-part="scene"]'))
        const nets = [...sec.querySelectorAll('[data-part="sheet"] [class*="net"]')].filter(e => !/tick/i.test(e.className)).map(e => { const b = r(e); return { text: e.firstChild.textContent.trim(), inside: b.top >= scr.top - 0.5 && b.bottom <= scr.bottom + 0.5 && b.left >= scr.left - 0.5 && b.right <= scr.right + 0.5 && b.bottom <= scene.bottom + 0.5 && b.right <= scene.right + 0.5, cut: e.scrollWidth > e.clientWidth + 1, h: Math.round(b.height * 10) / 10, logos: e.querySelectorAll('img, svg:not([data-tick]), [class*="logo"]').length - e.querySelectorAll('[data-part="tick"] svg').length } })
        return { slots: { oneRow: sr.every(x => Math.abs(x.top - sr[0].top) < 1), fits: sr[3].right <= inner + 0.5 && sr[0].left >= r(c0).left, font: parseFloat(cs(slots[0]).fontSize), h: Math.round(sr[0].height), width: Math.round(sr[3].right - sr[0].left), room: Math.round(inner - sr[0].left), wrap: cs(slots[0].parentElement).flexWrap, shown: slots.map(s => +cs(s).opacity) },
          icons: [0, 1, 2, 3, 4, 5].map(icon), whatsappTextFirst: waText.bottom <= waQ.top + 0.5, nets,
          heights: { slot: Math.round(sr[0].height * 10) / 10, paused: Math.round(r(sec.querySelector('[data-part="paused"]')).height * 10) / 10, box: Math.round(r(sec.querySelector('[data-part="rollA"]').parentElement).height * 10) / 10 },
          // a word of a card title broken over two lines shows as two boxes
          splitWords: [...sec.querySelectorAll('h3')].flatMap(h => { const t = h.firstChild && h.firstChild.nodeType === 3 ? h.firstChild : null; if (!t) return []; const out = []; const re = /\S+/g; let m; while ((m = re.exec(t.data))) { const rg = document.createRange(); rg.setStart(t, m.index); rg.setEnd(t, m.index + m[0].length); const rows = new Set([...rg.getClientRects()].map(x => Math.round(x.top))); if (rows.size > 1) out.push(m[0]) } return out }) }
      })
      const tag = `${engine} ${w}`
      check(tag, `time slots on one row (${m.slots.width} of ${m.slots.room}px), ${m.slots.font.toFixed(1)}px text (≥ 13), ${m.slots.h}px tall, no wrap, all four shown`, m.slots.oneRow && m.slots.fits && m.slots.font >= 12.99 && m.slots.wrap === 'nowrap' && m.slots.shown.every(o => o === 1), m.slots)
      const wide = w >= 760
      const iconsOk = wide ? m.icons.slice(0, 5).every(x => x.pos === 'above') && m.icons[5].pos === 'beside' : m.icons.every(x => x.pos === 'beside' && x.tile === 44)
      check(tag, `icons ${wide ? 'above the title (No signal beside)' : 'beside the title in 44px tiles'}: ${m.icons.map(x => `${x.pos}/${x.tile}`).join(', ')}; WhatsApp paragraph above the bubbles: ${m.whatsappTextFirst}`, iconsOk && m.whatsappTextFirst, m.icons)
      check(tag, `card titles keep every word whole (no hyphenation)${m.splitWords.length ? `: split — ${m.splitWords.join(', ')}` : ''}`, m.splitWords.length === 0, m.splitWords)
      if (!wide) check(tag, `Ordering paused (${m.heights.paused}px) and the capacity boxes (${m.heights.box}px) as tall as a time slot (${m.heights.slot}px)`, Math.abs(m.heights.paused - m.heights.slot) < 0.6 && Math.abs(m.heights.box - m.heights.slot) < 0.6, m.heights)
      if (w !== 359 && w !== 759) {
        check(tag, `share buttons fully visible in the final state, text only: ${m.nets.map(n => `"${n.text}" ${n.inside && !n.cut ? 'shown' : 'CLIPPED'} ${n.h}px, ${n.logos} logo(s)`).join('; ')}`, m.nets.length === 2 && m.nets.map(n => n.text).join() === 'Facebook,Instagram' && m.nets.every(n => n.inside && !n.cut && n.logos === 0), m.nets)
        const p = path.join(OUT, `share-${w}-${engine}.png`); await page.locator('[data-card="3"]').screenshot({ path: p }); console.log('    ' + path.relative(REPO, p))
      }
      note(tag, 'what it does', m)
      await close()
    }
    // the slots start hidden and pop in, in order; the final state after; row 1 staggered 0.8s, left to right (1440)
    { const { page, close } = await open(`${WID}?below=1`, 1440, 1000, 'no-preference')
      await page.evaluate(() => { window.__go = {}; new MutationObserver(ms => { for (const m of ms) if (m.target.dataset.state === 'go') window.__go[m.target.dataset.card] ??= performance.now() }).observe(document.querySelector('section[data-what-it-does]'), { subtree: true, attributes: true, attributeFilter: ['data-state'] }) })
      await page.evaluate(() => { const s = document.querySelector('section[data-what-it-does]'); window.scrollTo(0, s.getBoundingClientRect().top + scrollY - innerHeight - 200) })
      await page.waitForFunction(() => document.querySelector('[data-card="0"]').dataset.state === 'armed', null, { timeout: 30000 }).catch(() => {})
      const armed = await page.evaluate(() => [...document.querySelectorAll('[data-slot]')].map(s => +getComputedStyle(s).opacity))
      await page.evaluate(() => { const a = document.querySelector('[data-card="0"]').getBoundingClientRect(); window.scrollTo(0, a.top + scrollY - (innerHeight - a.height) / 2) })
      await page.waitForFunction(() => document.querySelector('[data-card="0"]').dataset.state === 'go', null, { timeout: 5000 }).catch(() => {})
      const delays = await page.evaluate(() => [...document.querySelectorAll('[data-slot]')].map(s => { const a = s.getAnimations().find(x => x.animationName === 'pillIn' || /pillIn/.test(x.animationName)); return a ? Math.round(a.effect.getTiming().delay) : null }))
      await page.waitForTimeout(80)
      // 12:45 while it pops in: already the full colours and the strike drawn
      const struckAtPopIn = await page.evaluate(() => { const p = document.querySelector('[data-slot="2"]'), m = /matrix\(([^)]+)\)/.exec(getComputedStyle(document.querySelector('[data-part="strike"]')).transform); return getComputedStyle(p).color === 'rgb(156, 163, 175)' && (m ? +m[1].split(',')[0] : 1) === 1 })
      const early = await page.evaluate(() => [...document.querySelectorAll('[data-slot]')].map(s => +(+getComputedStyle(s).opacity).toFixed(2)))
      const steps = await page.evaluate(() => { const t = n => { const s = document.querySelector(`[data-slot="${n}"]`); return s.getAnimations().map(a => `${a.animationName.replace(/^.*__/, '')}@${Math.round(a.effect.getTiming().delay)}`) }; return [t(0), t(1), t(2), [...document.querySelector('[data-part="strike"]').getAnimations()].map(a => `${a.animationName.replace(/^.*__/, '')}@${Math.round(a.effect.getTiming().delay)}`)] })
      check('chromium' === engine ? 'chromium 1440' : 'webkit 1440', `the slots start hidden (${armed.join(', ')}), pop in in order (delays ${delays.join(', ')}ms, 0.5s each — the 18:14 mockup; at ~80ms ${early.join(', ')}); 12:45 pops in already greyed and struck (${struckAtPopIn}) with no grey or strike step; 12:15 → 12:30 at 2.4s (${steps.map(x => x.join('+')).join(' · ')})`,
        armed.every(o => o === 0) && same(delays, [0, 450, 900, 1350]) && early[0] > 0 && early[3] === 0 && steps[0].includes('deselect@2400') && steps[1].includes('select@2400') && !steps[2].some(x => /full|strike/.test(x)) && steps[3].length === 0 && struckAtPopIn, { armed, delays, early, steps, struckAtPopIn })
      await page.waitForTimeout(3300)
      const fin = await page.evaluate(() => { const p = n => getComputedStyle(document.querySelector(`[data-slot="${n}"]`)); const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(document.querySelector('[data-part="strike"]')).transform); return { shown: [0, 1, 2, 3].map(n => +p(n).opacity), selected: p(1).borderColor === 'rgb(242, 107, 29)' && p(0).borderColor !== 'rgb(242, 107, 29)', full: p(2).color === 'rgb(156, 163, 175)', strike: m ? +m[1].split(',')[0] : 1 } })
      const go = await page.evaluate(() => window.__go)
      const gap = Math.round(go[1] - go[0])
      const tag = `${engine} 1440`
      check(tag, 'the final state is unchanged: all four slots shown, 12:30 selected, 12:45 greyed and struck', fin.shown.every(o => o === 1) && fin.selected && fin.full && fin.strike === 1, fin)
      check(tag, `row 1 one at a time, left to right: capacity starts ${gap - 2850}ms after times ended (≤ 100; times lasts 2.85s)`, gap - 2850 >= -5 && gap - 2850 <= 100, go)
      note(tag, 'slots sequence', { armed, delays, early, steps, final: fin, row1GapMs: gap })
      await close() }
    await browser.close()
  }
  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ base: BASE, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nlanding-sections-design-2: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
