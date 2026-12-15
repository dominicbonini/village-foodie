#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-page-5-screens.cjs — landing-page-5 (9 December 2026, docs/landing-page-5-report.md)
// Four fixes on the new landing, on the running dev server's /dev/landing-preview (it never starts a server; BASE default
// http://localhost:3000, HG — a HatchGrab address of the same server — default http://hatchgrab.localhost:3000, LIVE default
// http://hatchgrab.localhost:3000/uk): "Send us a message" → HatchGrab's contact form; the hero's trust line a white card on laptops too;
// the chalkboard section's drop bar; the new, simpler "Upload your menu" pop-up (components/public/landing/UploadPopup.tsx).
// Writes docs/landing-page-5/ (screenshots + checks.json). 🔴 No real demo is built: every POST /api/demo is intercepted (page.route) and
// answered by the harness; a request that reaches the server fails the run. FAILS when:
//   1 · the live pop-up's files, the frame or the live landing's code changed against HEAD (git); a page does not answer 200;
//   2 · links: "Send us a message" is not /contact?topic=General%20Enquiry (the HatchGrab footer's Contact); any link in the new header,
//       sections or footer leads (on a HatchGrab address) to a page whose title says Village Foodie, or to a villagefoodie address;
//   3 · at 1440 / 768 / 390: something scrolls sideways; the trust card is not a white rounded card, centred, sized to its content ("🎁
//       First 3 months…" bold on top, two orange ticks below, side by side and centred, on laptops); [1440] the drop bar is not one white bar
//       with a solid 1.5px border, ~76px tall, ≤ 560px wide, camera + "Drag your menu photo here" (bold navy) + the orange pill with the
//       phone button's words at the end; its button or a click elsewhere on it does not open the new pop-up (Dominic, 9 Dec 2026: the
//       button opens the pop-up, not the file picker), a photo dropped on it does not open the pop-up on that photo;
//   4 · the pop-up: a new-landing button opens the live pop-up, or does not open the new one; its words / parts differ from the brief (the
//       removed parts present); "Build my demo →" is enabled without a menu (file or text) and a valid email, or disabled with them; its
//       request differs from the live pop-up's (POST /api/demo, multipart, the same field names and values) or its error message differs;
//   5 · RTL (?country=ae) and ?pseudo=1: the card / bar / pop-up overflow, or RTL does not mirror; 6 · [Chromium] CLS > 0;
//   7 · the live landing (/uk) differs from docs/landing-preview-1's screenshots, pixel for pixel, or its pop-up lost a part.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http'); const { execFileSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')
const OUT = process.env.OUT || path.join(REPO, 'docs/landing-page-5')   // landing-checks-refresh (10 Dec 2026): OUT overrides, so a re-run need not overwrite the round's evidence
const BASE = process.env.BASE || 'http://localhost:3000'
const HG = process.env.HG || 'http://hatchgrab.localhost:3000'
const LIVE = process.env.LIVE || 'http://hatchgrab.localhost:3000/uk'
const PREVIEW = `${BASE}/dev/landing-preview`
const CONTACT = '/contact?topic=General%20Enquiry'
const PHOTO = path.join(REPO, 'public/gusto-logo.png')   // any small image (the upload is intercepted, never sent on)
const ORANGE = 'rgb(242, 107, 29)', NAVY = 'rgb(15, 36, 64)'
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
  const req = http.get(url, { timeout: 240000 }, res => { const c = []; res.on('data', d => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString() })) })
  req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout')))
})
const titleOf = html => ((html.match(/<title>([^<]*)/) || [])[1] || '')

/** A multipart body's parts: name → value (or { filename, type } for a file). */
function parts(buf, contentType) {
  const boundary = (contentType.match(/boundary=(.+)$/) || [])[1]; if (!boundary || !buf) return null
  const out = {}
  for (const chunk of buf.toString('latin1').split(`--${boundary}`).slice(1, -1)) {
    const [head, ...rest] = chunk.split('\r\n\r\n'); const body = rest.join('\r\n\r\n').replace(/\r\n$/, '')
    const name = (head.match(/name="([^"]*)"/) || [])[1], filename = (head.match(/filename="([^"]*)"/) || [])[1]
    out[name] = filename !== undefined ? { filename, type: (head.match(/Content-Type: (.+)/i) || [])[1]?.trim(), bytes: body.length } : body
  }
  return out
}

// ── in the page ──
function trustLayout() {
  const u = document.querySelector('[data-hero] ul[class*="trust"]'); if (!u) return null
  const R = e => e.getBoundingClientRect(), cs = getComputedStyle(u), r = R(u), cardCentre = (r.left + r.right) / 2
  const lis = [...u.children], free = lis.find(l => /trustFree/.test(l.className)), ticks = lis.filter(l => l !== free)
  const range = document.createRange()
  // the rows the items fall on (grouped by vertical centre), each row's centre against the card's
  const rows = []; for (const b of lis.map(R)) { const c = (b.top + b.bottom) / 2; let row = rows.find(x => Math.abs(x.c - c) < 8); if (!row) rows.push(row = { c, l: b.left, r: b.right, n: 0 }); row.l = Math.min(row.l, b.left); row.r = Math.max(row.r, b.right); row.n++ }
  const freeLines = (() => { if (!free) return []; range.selectNodeContents(free); const M = {}; for (const x of range.getClientRects()) { const k = Math.round(x.top); (M[k] ||= { l: 1e9, r: -1e9 }); M[k].l = Math.min(M[k].l, x.left); M[k].r = Math.max(M[k].r, x.right) } return Object.values(M).map(x => +(((x.l + x.r) / 2) - cardCentre).toFixed(1)) })()
  const content = lis.reduce((a, l) => a + R(l).width, 0) + parseFloat(cs.columnGap) * (lis.length - 1) + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 2
  return { w: r.width, content, left: r.left, right: innerWidth - r.right, bg: cs.backgroundColor, radius: cs.borderTopLeftRadius, border: `${cs.borderTopWidth} ${cs.borderTopStyle}`,
    freeText: free?.textContent, freeWeight: free ? getComputedStyle(free.querySelector('b') || free).fontWeight : null, tickTexts: ticks.map(t => t.textContent),
    tickColours: ticks.map(t => { const x = t.querySelector('[class*="tick"]'); return x && getComputedStyle(x).color }), tickTextColour: ticks[0] && getComputedStyle(ticks[0]).color,
    rows: rows.map(x => ({ n: x.n, off: +(((x.l + x.r) / 2) - cardCentre).toFixed(1) })), freeLines, sw: document.documentElement.scrollWidth }
}
function barLayout() {
  const bar = document.querySelector('[data-drop-bar]'); if (!bar) return null
  const R = e => e.getBoundingClientRect(), cs = getComputedStyle(bar), r = R(bar)
  const btn = bar.querySelector('button'), lead = bar.querySelector('b'), icon = bar.querySelector('svg'), bs = btn && getComputedStyle(btn)
  const phoneBtn = document.querySelector('[data-hg-section="chalkboard"] [class*="phoneBtnSlot"] [data-landing-cta]')
  return { shown: cs.display !== 'none', w: r.width, h: r.height, bg: cs.backgroundColor, border: `${cs.borderTopWidth} ${cs.borderTopStyle}`, radius: cs.borderTopLeftRadius,
    lead: lead?.textContent, leadWeight: lead && getComputedStyle(lead).fontWeight, leadColour: lead && getComputedStyle(lead).color, icon: !!icon, iconLeft: icon ? R(icon).left - r.left : null,
    btnText: btn?.textContent, btnBg: bs?.backgroundColor, btnRadius: bs && parseFloat(bs.borderTopLeftRadius) >= R(btn).height / 2 - 1, btnEndGap: btn ? (getComputedStyle(bar).direction === 'rtl' ? R(btn).left - r.left : r.right - R(btn).right) : null,
    phoneBtnText: phoneBtn?.textContent?.trim(), phoneBtnShown: phoneBtn ? getComputedStyle(phoneBtn.parentElement).display !== 'none' : null, sw: document.documentElement.scrollWidth }
}
function popupState() {
  const root = document.querySelector('[data-upload-popup]'); if (!root) return null
  const card = root.querySelector('[role=dialog]'), R = e => e.getBoundingClientRect(), cr = R(card)
  const vis = e => !!e && getComputedStyle(e).display !== 'none' && R(e).width > 0
  const area = card.querySelector('[data-upload-area]'), hint = area ? [...area.querySelectorAll(':scope > p')].pop() : null
  const radios = [...card.querySelectorAll('[role=radio]')]
  const build = card.querySelector('[data-upload-build]'), note = build?.nextElementSibling
  const outside = [...card.querySelectorAll('*')].filter(e => { const b = R(e); return b.width > 0 && (b.left < cr.left - 1 || b.right > cr.right + 1) }).map(e => e.tagName + '.' + e.className).slice(0, 5)
  const close = card.querySelector('button[aria-label]')
  return { dir: getComputedStyle(root).direction, title: card.querySelector('#upload-popup-title')?.textContent, lead: card.querySelector('#upload-popup-title ~ p')?.textContent,
    modes: radios.map(r => `${r.textContent}:${r.getAttribute('aria-checked')}`), area: vis(area), camera: !!area?.querySelector('svg'), choose: area?.querySelector('button')?.textContent,
    chooseBg: area && getComputedStyle(area.querySelector('button')).backgroundColor, areaBorder: area && `${getComputedStyle(area).borderTopWidth} ${getComputedStyle(area).borderTopStyle}`,
    hint: hint ? hint.innerText.trim() : null, fileName: area?.querySelector('p:not(:last-of-type)')?.textContent ?? null,
    paste: vis(card.querySelector('textarea')) ? card.querySelector('textarea').placeholder : null,
    emailLabel: card.querySelector('label[for="upload-popup-email"]')?.textContent, emailRequired: !!card.querySelector('#upload-popup-email[required]'),
    build: build?.textContent, buildDisabled: build?.disabled, buildBg: build && getComputedStyle(build).backgroundColor, note: note?.innerText, privacy: note?.querySelector('a')?.getAttribute('href'),
    checkbox: card.querySelectorAll('input[type=checkbox]').length, sample: card.querySelector('[data-upload-sample]')?.innerText.trim() ?? null, text: card.innerText, outside, cardW: cr.width, cardFits: cr.left >= 0 && cr.right <= innerWidth && cr.top >= 0 && cr.bottom <= innerHeight + 1,
    closeSide: close ? ((R(close).left + R(close).right) / 2 < (cr.left + cr.right) / 2 ? 'left' : 'right') : null, liveModal: !!document.querySelector('.hg-demo-modal'), sw: document.documentElement.scrollWidth }
}

const V31_RETIRED = new Set(require('./_dk2-named.cjs').V31_RETIRED)
;(async () => {
  // ── 1 · code, pages ──
  // landing-checks-refresh (10 Dec 2026): two files later rounds changed on purpose are left out — components/landing/MarketingFrame.tsx
  // (site-look-1, the dev-only "new look" cookie) and app/(public)/(site)/features/page.tsx (site-look-2, the Features page's rows) — and the
  // message files are compared key by key: every key HEAD has must be unchanged (the later rounds only ADDED landingNew keys).
  let gitSame = false; try { execFileSync('git', ['diff', '--quiet', 'HEAD', '--', 'components/landing', 'components/menu', 'app/(public)', 'lib/useDragDrop.ts', 'lib/demo-session.ts', 'app/api/demo',
    ':(exclude)components/landing/MarketingFrame.tsx', ':(exclude)app/(public)/(site)/features/page.tsx',
    // ⚠️ RE-PINNED (demo-v3-1, 14 December 2026, docs/demo-v3-1-report.md): Dominic approved changing the upload pop-ups — the email field
    // and the tips box moved to the END of the demo ("Email me the link"). The live pop-up, the build route, the walkthrough route and the
    // demo-session library changed on purpose; scripts/demo-2.cjs §1 and §19 prove what they do now.
    ':(exclude)components/landing/DemoModalBody.tsx', ':(exclude)app/api/demo/route.ts', ':(exclude)app/api/demo/walkthrough/route.ts', ':(exclude)lib/demo-session.ts'], { cwd: REPO }); gitSame = true } catch { gitSame = false }
  check('files', 'components/landing (DemoUpload.tsx), components/menu, app/(public), app/api/demo are unchanged against HEAD (git diff; the frame and /features left out — site-look-1 / -2; the live pop-up and the demo routes left out — demo-v3-1)', gitSame)
  {
    const flatten = (o, p = '', r = {}) => { for (const [k, v] of Object.entries(o || {})) { if (v && typeof v === 'object') flatten(v, p + k + '.', r); else r[p + k] = v } return r }
    // the AUTHORED files (messages/*.json); messages/ns/ is generated from them by scripts/split-messages.cjs
    const files = execFileSync('git', ['ls-tree', '--name-only', 'HEAD', 'messages/'], { cwd: REPO, encoding: 'utf8' }).split('\n').filter(f => f.endsWith('.json'))
    const changed = []
    for (const f of files) {
      const was = flatten(JSON.parse(execFileSync('git', ['show', `HEAD:${f}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 })))
      const now = fs.existsSync(path.join(REPO, f)) ? flatten(JSON.parse(fs.readFileSync(path.join(REPO, f), 'utf8'))) : {}
      // demo-v3-1: the keys it retired (the pop-ups' email note and tips box, the old demo words) may be gone — scripts/_dk2-named.cjs V31_RETIRED.
      for (const [k, v] of Object.entries(was)) if (now[k] !== v && !(now[k] === undefined && V31_RETIRED.has(k))) changed.push(`${f} ${k}`)
    }
    check('files', `the messages: every key in HEAD's ${files.length} authored message files unchanged (new keys allowed; demo-v3-1's retired keys may be gone)`, files.length > 0 && !changed.length, changed.slice(0, 10))
  }
  const srcNew = ['HeroOrderDemo.tsx', 'LandingHeader.tsx', 'LandingPricing.tsx', 'ClosingPanel.tsx', 'ChalkboardToMenu.tsx'].map(f => fs.readFileSync(path.join(REPO, 'components/public/landing', f), 'utf8'))
  check('files', 'the new sections use <LandingCta> (the new pop-up), not <DemoCta>', srcNew.every(t => !/<DemoCta\s+\w+=/.test(t)) && srcNew.filter(t => /<LandingCta/.test(t)).length === 5)
  const pages = [PREVIEW, `${PREVIEW}?country=ae`, `${PREVIEW}?pseudo=1`, `${BASE}/dev/hero-section`, `${HG}/dev/landing-preview`, LIVE]
  const html = {}
  for (const u of pages) {
    let r; try { r = await get(u) } catch (e) { r = { status: e.message } }
    html[u] = r.body || ''
    check('server', `${u} → ${r.status}`, r.status === 200)
  }

  // ── 2 · links (the HatchGrab address of the same preview) ──
  const pw = require('playwright')
  const { PNG } = require('pngjs')
  {
    const b = await pw.chromium.launch(), page = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
    await page.goto(`${HG}/dev/landing-preview`, { waitUntil: 'networkidle', timeout: 240000 })
    const links = await page.evaluate(() => [...document.querySelectorAll('[data-landing-header] a, [data-hg-section] a, footer[data-new-footer] a')].map(a => ({
      where: a.closest('[data-hg-section]')?.dataset.hgSection || (a.closest('[data-landing-header]') ? 'header' : 'footer'), text: a.textContent.trim(), href: a.getAttribute('href') })))
    const question = links.find(l => l.where === 'closing' && /message/i.test(l.text))
    check('links', `"Got a question? Send us a message" → ${question?.href} (the HatchGrab footer's Contact: ${CONTACT})`, question?.href === CONTACT && links.some(l => l.where === 'footer' && l.href === CONTACT), question)
    const countryPicker = /^\/[a-z]{2}$/
    const own = [...new Map(links.filter(l => !countryPicker.test(l.href)).map(l => [l.href, l])).values()]
    const vf = []
    for (const l of own) {
      if (/villagefoodie|village-foodie/i.test(l.href)) { vf.push({ ...l, why: 'address' }); continue }
      if (!l.href.startsWith('/')) continue
      const r = await page.request.get(HG + l.href, { timeout: 240000 }).catch(() => null)
      const t = r ? titleOf(await r.text()) : ''
      l.page = `${r?.status()} ${t}`
      if (!r || r.status() !== 200 || /village\s*foodie/i.test(t)) vf.push(l)
    }
    const countries = links.filter(l => countryPicker.test(l.href)).length
    note('links', 'own', own); note('links', 'countryPicker', countries)
    check('links', `every link in the new header, sections and footer leads to a HatchGrab page (${own.length} addresses checked, plus ${countries} country-picker links): ${vf.length} Village Foodie / broken`, vf.length === 0, vf)
    const contactPage = await page.request.get(HG + CONTACT, { timeout: 240000 }); const ct = titleOf(await contactPage.text())
    check('links', `${CONTACT} on a HatchGrab address: "${ct}"`, contactPage.status() === 200 && /HatchGrab/.test(ct) && !/village/i.test(ct))
    await b.close()
  }

  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    const open = async (url, w, h, opts = {}) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: opts.dpr || 1, reducedMotion: 'reduce' })
      const page = await ctx.newPage()
      // 🔴 no real demo: every /api/demo POST is answered here (a refusal the live pop-up words as "Something went wrong")
      page.__demo = []
      await page.route('**/api/demo**', async route => {
        const req = route.request()
        page.__demo.push({ url: req.url(), method: req.method(), type: req.headers()['content-type'] || '', parts: parts(req.postDataBuffer(), req.headers()['content-type'] || '') })
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false }) })
      })
      if (opts.init) await page.addInitScript(opts.init)
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      if (!opts.noStyle) await page.addStyleTag({ content: 'nextjs-portal{display:none!important} [data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}' })
      return { page, close: () => ctx.close() }
    }
    const openPopup = async (page, sel = '[data-landing-header] [data-landing-cta]') => {
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.locator(sel).locator('visible=true').first().click()
      await page.waitForSelector('[data-upload-popup] [role=dialog]', { timeout: 30000 }); await page.waitForTimeout(250)
    }
    const closePopup = async page => { await page.keyboard.press('Escape'); await page.waitForSelector('[data-upload-popup]', { state: 'detached', timeout: 5000 }).catch(() => {}) }

    for (const [w, h] of [[1440, 1000], [768, 1024], [390, 860]]) {
      const S = `${engine} ${w}`
      const { page, close } = await open(PREVIEW, w, h, { dpr: 2 })
      // the trust card
      const t = await page.evaluate(trustLayout)
      note(S, 'trust', t)
      const cardOk = t && t.bg === 'rgb(255, 255, 255)' && t.radius === '16px' && /^1px solid/.test(t.border) && Math.abs(t.left - t.right) <= 1 && t.freeWeight === '700'
        && /^🎁\s*First 3 months completely free, everything unlocked$/.test(t.freeText.trim()) && t.tickColours.every(c => c === ORANGE) && t.tickTexts.join(' | ').replace(/\s+/g, ' ') === '✓ No card needed | ✓ Cancel anytime, no contract'
      check(S, `the trust card: white (${t?.bg}), ${t?.radius} rounded, ${t?.border}, centred on the page (${t && (t.left - t.right).toFixed(1)}px off), "🎁 First 3 months…" bold (${t?.freeWeight}), the ticks orange`, cardOk, t)
      // Dominic, 9 Dec 2026: laptops — everything on ONE row, the card sized to it; phones — the free-months line (two lines fine) over the ticks, all centred.
      // 768 (a tablet) is too narrow for the one row: it wraps, each row centred.
      const rowsCentred = t.rows.every(x => Math.abs(x.off) <= 1.5) && t.freeLines.every(o => Math.abs(o) <= 1)
      const layout = w >= 1024 ? (t.rows.length === 1 && t.rows[0].n === 3 && Math.abs(t.w - t.content) <= 2)
        : w >= 760 ? (t.rows.length === 2 && t.rows[0].n === 1 && t.rows[1].n === 2 && t.freeLines.length === 1 && rowsCentred)
        : (t.rows.length === 2 && t.rows[0].n === 1 && t.rows[1].n === 2 && t.freeLines.length <= 2 && rowsCentred)
      check(S, w >= 1024 ? `laptop: all three on one row (${t.rows.map(x => x.n).join(' + ')} item(s)), the card sized to it (${t.w.toFixed(1)} vs ${t.content.toFixed(1)})`
        : w >= 760 ? `tablet (760–1023): too narrow for one row — "🎁 First 3 months…" on its own line, the two ticks together below (${t.rows.map(x => x.n).join(' / ')} items per row), each row centred (${t.rows.map(x => x.off).join(' / ')}px off)`
        : `phone: "🎁 First 3 months…" on ${t.freeLines.length} centred line(s) (${t.freeLines.join(' / ')}px off), the two ticks on one row below it, centred (${t.rows[1]?.off}px off)`, layout, t)
      if (w < 760) {   // Dominic, 9 Dec 2026: the phone hero's "Upload a photo of your menu…" note centred, its clock leading the first line
        const n = await page.evaluate(() => { const el = document.querySelector('[data-hero] p[class*="note"]'), r = document.createRange(); r.selectNodeContents(el); const L = {}
          for (const x of r.getClientRects()) { if (x.width < 1) continue; const k = Math.round(x.top / 4); (L[k] ||= { l: 1e9, r: -1e9 }); L[k].l = Math.min(L[k].l, x.left); L[k].r = Math.max(L[k].r, x.right) }
          return { align: getComputedStyle(el).textAlign, icon: el.querySelector('[class*="noteIcon"]').getBoundingClientRect().width > 0, lines: Object.values(L).map(x => +(((x.l + x.r) / 2) - innerWidth / 2).toFixed(1)) } })
        check(S, `the note under the button centred (${n.lines.join(' / ')}px off the page centre), the clock shown (${n.icon})`, n.align === 'center' && n.icon && n.lines.every(o => Math.abs(o) <= 1), n)
      }
      check(S, `no sideways scroll (${t?.sw})`, t && t.sw <= w)
      await page.evaluate(() => { const u = document.querySelector('[data-hero] ul[class*="trust"]'); u.scrollIntoView({ block: 'center' }) }); await page.waitForTimeout(200)
      await page.screenshot({ path: path.join(OUT, `trust-${w}-${engine}.png`), clip: await page.evaluate(() => { const r = document.querySelector('[data-hero] ul[class*="trust"]').getBoundingClientRect(); return { x: Math.max(0, r.left - 40), y: Math.max(0, r.top - 40), width: Math.min(innerWidth - Math.max(0, r.left - 40), r.width + 80), height: r.height + 80 } }) })

      // the drop bar (laptops) / the phone button
      const bar = await page.evaluate(barLayout)
      note(S, 'bar', bar)
      if (w >= 940) {
        const ok = bar.shown && Math.abs(bar.h - 76) <= 1 && bar.w <= 560 && bar.bg === 'rgb(255, 255, 255)' && (bar.border === '1.5px solid' || (engine === 'chromium' && bar.border === '1px solid'))   /* Chromium snaps a 1.5px border when measured; WebKit reads 1.5px */ && bar.icon && bar.lead === 'Drag your menu photo here' && bar.leadWeight === '700' && bar.leadColour === NAVY
          && bar.btnText === bar.phoneBtnText && bar.btnBg === ORANGE && bar.btnRadius && bar.btnEndGap <= 16
        check(S, `the drop bar: ${bar.w.toFixed(0)} × ${bar.h.toFixed(1)}px, ${bar.bg}, ${bar.border}; the camera, "${bar.lead}" (${bar.leadWeight}, navy), the orange pill "${bar.btnText}" (the phone button's words: "${bar.phoneBtnText}") ${bar.btnEndGap.toFixed(0)}px from the end`, ok, bar)
        const barEl = await page.$('[data-drop-bar]'); await barEl.scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, 120)); await page.waitForTimeout(300)
        await barEl.screenshot({ path: path.join(OUT, `bar-${w}-${engine}.png`) })
        // the button opens the new pop-up (Dominic, 9 Dec 2026 — the brief had it open the file picker), and so does a click elsewhere on the bar
        for (const [what, sel] of [['its "Choose Photo" button', '[data-drop-bar] button'], ['a click elsewhere on the bar', '[data-drop-bar] b']]) {
          const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 2500 }).catch(() => null), page.click(sel)])
          await page.waitForSelector('[data-upload-popup] [role=dialog]', { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(250)
          const st = await page.evaluate(popupState)
          check(S, `${what} opens the new "Upload your menu" pop-up ("${st?.title}", Photo mode: ${st?.modes?.[0]}), no file picker (${!chooser}), not the live pop-up`, st && st.title === 'Upload your menu' && /:true$/.test(st.modes[0]) && !st.liveModal && !chooser)
          await closePopup(page)
        }
        // a file dropped on the bar opens the new pop-up on it; a file of another type opens it empty
        for (const [name, type, want] of [['menu.png', 'image/png', true], ['notes.txt', 'text/plain', false]]) {
          await page.evaluate(([n, ty]) => {
            const bar = document.querySelector('[data-drop-bar]'), dt = new DataTransfer(); dt.items.add(new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], n, { type: ty }))
            for (const ev of ['dragenter', 'dragover', 'drop']) bar.dispatchEvent(new DragEvent(ev, { bubbles: true, cancelable: true, dataTransfer: dt }))
          }, [name, type])
          await page.waitForSelector('[data-upload-popup] [role=dialog]', { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(250)
          const st = await page.evaluate(popupState)
          check(S, `a ${type} dropped on the bar opens the new pop-up ${want ? `on it ("${st?.fileName?.trim()}")` : `empty (the live accept rule: an image or a .pdf; file shown: ${st?.fileName ?? 'none'})`}`, st && !st.liveModal && (want ? /menu\.png/.test(st.fileName || '') : st.fileName === null), st && st.fileName)
          await closePopup(page)
        }
      } else {
        check(S, `phones / tablets (< 940px): the bar hidden (${!bar.shown}), the "${bar.phoneBtnText}" button shown (${bar.phoneBtnShown})`, !bar.shown && bar.phoneBtnShown && bar.phoneBtnText === 'Choose Photo')
      }

      // every new-landing button opens the NEW pop-up (never the live one)
      const ctas = await page.$$eval('[data-landing-cta]', els => els.map((e, i) => ({ i, text: e.textContent.trim(), where: e.closest('[data-hg-section]')?.dataset.hgSection || (e.closest('[data-landing-header]') ? 'header' : '?'), visible: e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden' })))
      const opened = []
      for (const c of ctas.filter(x => x.visible)) {
        const el = (await page.$$('[data-landing-cta]'))[c.i]
        await el.scrollIntoViewIfNeeded(); await el.click()
        await page.waitForSelector('[data-upload-popup] [role=dialog]', { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(150)
        const st = await page.evaluate(() => ({ np: !!document.querySelector('[data-upload-popup] [role=dialog]'), live: !!document.querySelector('.hg-demo-modal') }))
        opened.push({ ...c, ...st })
        await closePopup(page)
      }
      check(S, `every visible "Try free" / "Upload my menu" opens the new pop-up and never the live one (${opened.map(o => `${o.where}:"${o.text}"`).join(', ')})`, opened.length >= 4 && opened.every(o => o.np && !o.live) && ['header', 'hero', 'pricing', 'closing', 'chalkboard'].every(wh => opened.some(o => o.where === wh)), opened)

      // the pop-up: words and parts
      await openPopup(page)
      const p = await page.evaluate(popupState)
      note(S, 'popup', { ...p, text: undefined })
      const hintWant = w < 760 ? 'Image or PDF' : 'or drag it here · Image or PDF'
      const partsOk = p.title === 'Upload your menu' && p.lead === 'See it as an ordering page in under 60 seconds.' && p.modes.join(',') === 'Photo or PDF:true,Paste text:false' && p.area && p.camera
        && p.choose === 'Choose Photo' && p.chooseBg === ORANGE && (p.areaBorder === '1.5px solid' || (engine === 'chromium' && p.areaBorder === '1px solid')) && p.hint === hintWant && p.emailLabel === undefined && !p.emailRequired && p.build === 'Build my demo →' && p.buildBg === ORANGE
        // ⚠️ RE-PINNED (demo-v3-1): no email field; the line under the button is just the Privacy policy link.
        && p.note === 'Privacy policy' && p.privacy === '/privacy' && p.checkbox === 0
      const gone = ['A photo of your menu board', 'Send me occasional tips', 'Nothing is published']   // the sample line is KEPT (Dominic, 9 Dec 2026)
      check(S, `the pop-up: "${p.title}", "${p.lead}", the switch (${p.modes.join(' | ')}), the area (camera, "${p.choose}", "${p.hint}"), no email field (demo-v3-1), "${p.build}", "${p.note}" → ${p.privacy}`, partsOk, p)
      check(S, `removed: the intro, the tick box, "Nothing is published…" (${gone.filter(g => p.text.includes(g)).length} found); kept (Dominic): "${p.sample}"`, gone.every(g => !p.text.includes(g)) && p.checkbox === 0 && p.sample === 'Haven’t got a menu photo to hand? See sample menu')
      check(S, `the card fits the screen (${p.cardW.toFixed(0)}px wide); nothing outside it (${p.outside.length}); no sideways scroll (${p.sw})`, p.cardFits && p.outside.length === 0 && p.sw <= w, p.outside)
      await page.screenshot({ path: path.join(OUT, `popup-photo-${w}-${engine}.png`) })

      // the button's rule: a menu (the chosen mode's) — no email any more (demo-v3-1, 14 Dec 2026)
      const states = []
      const dis = async label => { const d = await page.$eval('[data-upload-build]', b => b.disabled); states.push(`${label}:${d ? 'off' : 'on'}`); return d }
      let rule = await dis('empty') === true
      await page.setInputFiles('[data-upload-area] input[type=file]', PHOTO); rule = rule && await dis('photo') === false
      await page.click('[data-mode=paste]'); await page.waitForTimeout(100)
      rule = rule && await dis('paste mode, no text') === true
      await page.fill('[data-upload-popup] textarea', '   '); rule = rule && await dis('spaces') === true
      await page.fill('[data-upload-popup] textarea', 'Margherita 8.50\nPepperoni 9.50'); rule = rule && await dis('text') === false
      check(S, `"Build my demo →" with a menu, no email asked: ${states.join(', ')}`, rule && !(await page.$('#upload-popup-email')), states)
      const pp = await page.evaluate(popupState)
      check(S, `Paste mode: one text box, "${pp.paste}"`, pp.paste === 'Paste your menu here — dishes and prices' && !pp.area)
      await page.screenshot({ path: path.join(OUT, `popup-paste-${w}-${engine}.png`) })

      // the request (intercepted): Paste mode, then Photo mode
      if (w === 1440) {
        page.__demo.length = 0
        await page.click('[data-upload-build]'); await page.waitForTimeout(1500)
        const errText = await page.evaluate(() => document.querySelector('[data-upload-popup] [role=alert]')?.textContent)
        await page.click('[data-mode=photo]').catch(() => {})
        await page.waitForTimeout(100)
        await page.click('[data-upload-build]').catch(() => {}); await page.waitForTimeout(1500)
        // the sample (kept): no email needed any more (demo-v3-1) — the live sample request straight away
        await page.click('[data-upload-sample] button'); await page.waitForTimeout(1500)
        note(S, 'requests', page.__demo)
        evidence.newRequests ||= {}; evidence.newRequests[engine] = page.__demo
        check(S, `the requests: ${page.__demo.map(r => `${r.method} ${new URL(r.url).pathname} [${r.parts ? Object.keys(r.parts).join(', ') : 'body not readable'}]`).join('; ')}; the refusal reads "${errText}"`,
          page.__demo.length === 3 && page.__demo.every(r => r.method === 'POST' && new URL(r.url).pathname === '/api/demo' && /multipart\/form-data/.test(r.type)) && errText === 'Something went wrong. Please try again.', page.__demo)
      }
      await closePopup(page)
      await close()
    }

    // the live pop-up's request, the same way (the live landing's hero button), to compare field for field
    {
      const { page, close } = await open(LIVE, 1440, 1000)
      for (const mode of ['text', 'file']) {
        await page.evaluate(() => window.scrollTo(0, 0)); await page.click('#hero-cta'); await page.waitForSelector('.hg-demo-modal [role=dialog]', { timeout: 30000 }); await page.waitForTimeout(250)
        if (mode === 'text') await page.fill('.hg-demo-modal textarea', 'Margherita 8.50\nPepperoni 9.50'); else await page.setInputFiles('.hg-demo-modal input[type=file]', PHOTO)
        await page.click('.hg-demo-modal button:has-text("Build my demo")'); await page.waitForTimeout(1500)
        await page.keyboard.press('Escape'); await page.waitForTimeout(300)
      }
      // and its sample ("See sample menu"; no email any more — demo-v3-1)
      await page.evaluate(() => window.scrollTo(0, 0)); await page.click('#hero-cta'); await page.waitForSelector('.hg-demo-modal [role=dialog]', { timeout: 30000 }); await page.waitForTimeout(250)
      await page.click('.hg-demo-modal button:has-text("See sample menu")'); await page.waitForTimeout(1500)
      await page.keyboard.press('Escape'); await page.waitForTimeout(300)
      evidence.liveRequests ||= {}; evidence.liveRequests[engine] = page.__demo
      const mine = evidence.newRequests?.[engine] || []
      const shape = r => r && r.parts ? Object.fromEntries(Object.entries(r.parts).map(([k, v]) => [k, typeof v === 'string' ? v : `file:${v.filename}:${v.type}:${v.bytes}`])) : null
      const same = page.__demo.length === 3 && mine.length === 3 && [0, 1, 2].every(i => JSON.stringify(shape(page.__demo[i])) === JSON.stringify(shape(mine[i])) && page.__demo[i].method === mine[i].method && new URL(page.__demo[i].url).pathname === new URL(mine[i].url).pathname)
      check(`${engine} payload`, `the same request as the live pop-up, field for field — text: ${JSON.stringify(shape(mine[0]))}; photo: ${JSON.stringify(shape(mine[1]))}; sample: ${JSON.stringify(shape(mine[2]))}`, same, { live: page.__demo.map(shape), mine: mine.map(shape) })
      await close()
    }

    // RTL and pseudo
    for (const [label, q, w, h] of [['rtl 1440', '?country=ae', 1440, 1000], ['rtl 390', '?country=ae', 390, 860], ['pseudo 1440', '?pseudo=1', 1440, 1000], ['pseudo 390', '?pseudo=1', 390, 860]]) {
      const S = `${engine} ${label}`
      const { page, close } = await open(PREVIEW + q, w, h)
      const t = await page.evaluate(trustLayout), bar = await page.evaluate(barLayout)
      const trustInside = await page.evaluate(() => { const u = document.querySelector('[data-hero] ul[class*="trust"]'), r = u.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && [...u.querySelectorAll('*')].every(e => { const b = e.getBoundingClientRect(); return b.width === 0 || (b.left >= r.left - 1 && b.right <= r.right + 1) }) })
      const barInside = w < 940 || await page.evaluate(() => { const b = document.querySelector('[data-drop-bar]'), r = b.getBoundingClientRect(); return [...b.querySelectorAll('*')].every(e => { const x = e.getBoundingClientRect(); return x.width === 0 || (x.left >= r.left - 1 && x.right <= r.right + 1) }) })
      const rtlBar = !label.startsWith('rtl') || w < 940 || bar.btnEndGap <= 16
      await openPopup(page)
      const p = await page.evaluate(popupState)
      const rtl = label.startsWith('rtl')
      check(S, `${rtl ? `right to left (${p.dir}; the × on the ${p.closeSide}${w >= 940 ? `, the pill at the bar's left end (${bar.btnEndGap?.toFixed(0)}px)` : ''}); ` : ''}the trust card inside (${trustInside}, centred ${(t.left - t.right).toFixed(1)}px)${w >= 940 ? `, the bar's contents inside (${barInside})` : ''}; the pop-up fits (${p.cardFits}), nothing outside it (${p.outside.length}); no sideways scroll (${Math.max(t.sw, p.sw)})`,
        trustInside && barInside && rtlBar && Math.abs(t.left - t.right) <= 1 && p.cardFits && p.outside.length === 0 && t.sw <= w && p.sw <= w && (!rtl || (p.dir === 'rtl' && p.closeSide === 'left')), { p: { ...p, text: undefined }, t, bar })
      if (rtl) {   // the live keys the pop-up reuses come out in the page's language (Arabic), as in the live pop-up
        const ar = await page.evaluate(() => ({ title: document.querySelector('#upload-popup-title')?.textContent, privacy: document.querySelector('[data-upload-build]')?.nextElementSibling?.textContent, build: document.querySelector('[data-upload-build]')?.textContent }))
        check(S, `the reused live keys in Arabic: "${ar.title}", "${ar.privacy}" (the privacy link — demo-v3-1: no email label), "${ar.build}"`, Object.values(ar).every(v => v && /[\u0600-\u06FF]/.test(v)), ar)
      }
      await page.screenshot({ path: path.join(OUT, `${label.replace(' ', '-')}-popup-${engine}.png`) })
      await page.click('[data-mode=paste]'); await page.waitForTimeout(100)
      const pp = await page.evaluate(popupState)
      check(S, `Paste mode fits too (nothing outside: ${pp.outside.length})`, pp.cardFits && pp.outside.length === 0)
      await closePopup(page)
      await page.screenshot({ path: path.join(OUT, `${label.replace(' ', '-')}-hero-${engine}.png`) })
      await close()
    }

    if (engine === 'chromium') {
      const init = () => { window.__cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true }) }
      for (const [w, h] of [[1440, 1000], [390, 860]]) {
        const { page, close } = await open(PREVIEW, w, h, { init, noStyle: true })
        await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 250) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)) } })
        await page.waitForTimeout(1500)
        const cls = await page.evaluate(() => window.__cls)
        check(`chromium ${w}`, `CLS ${cls.toFixed(4)} loading and scrolling the preview`, cls === 0, cls)
        await close()
      }
      // the /dev hero page mounts the new pop-up too
      const { page, close } = await open(`${BASE}/dev/hero-section`, 1440, 1000)
      await openPopup(page)
      const st = await page.evaluate(popupState)
      check('chromium hero-section', `/dev/hero-section: "Try free" opens the new pop-up ("${st?.title}"), not the live one`, st && st.title === 'Upload your menu' && !st.liveModal)
      await close()
    }

    // the live landing's pop-up keeps every part — except the email field and the "occasional tips" tick box, which demo-v3-1
    // (14 Dec 2026, Part D) removed from both pop-ups: it must now have neither
    {
      const { page, close } = await open(LIVE, 1440, 1000)
      await page.click('#hero-cta'); await page.waitForSelector('.hg-demo-modal [role=dialog]', { timeout: 30000 }); await page.waitForTimeout(300)
      const live = await page.evaluate(() => { const d = document.querySelector('.hg-demo-modal [role=dialog]'); return { text: d.innerText, checkbox: d.querySelectorAll('input[type=checkbox]').length, email: d.querySelectorAll('input[type=email]').length, newPopup: !!document.querySelector('[data-upload-popup]') } })
      const keep = ['✨ Upload your menu', 'A photo of your menu board', 'Haven’t got a menu photo', 'See sample menu', 'Nothing is published — only you can see it.']
      check(`${engine} live pop-up`, `the live landing's pop-up is the live one, every part kept (${keep.filter(k => live.text.includes(k)).length}/${keep.length}); no tick box (${live.checkbox}), no email field (${live.email}), no "occasional tips" (demo-v3-1); the new pop-up absent`, keep.every(k => live.text.includes(k)) && live.checkbox === 0 && live.email === 0 && !live.text.includes('occasional tips') && !live.newPopup)
      await (await page.$('.hg-demo-modal [role=dialog]')).screenshot({ path: path.join(OUT, `live-popup-${engine}.png`) })
      await close()
    }
    await browser.close()
  }

  // the live landing unchanged, pixel for pixel
  { const b = await pw.chromium.launch()
    for (const w of [1440, 390]) {
      const ref = path.join(REPO, `docs/landing-preview-1/fidelity-live-${w}-chromium.png`)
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

  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ base: BASE, hg: HG, live: LIVE, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nlanding-page-5: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
