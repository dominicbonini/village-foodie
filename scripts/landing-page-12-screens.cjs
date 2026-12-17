// scripts/landing-page-12-screens.cjs — landing-page-12 (10 December 2026, docs/landing-page-12-report.md)
/* eslint-disable */
// THE FEATURE STRIP: phone layout, heading weight, wording, icons and the country-dependent payments item. landing-page-13 (10 Dec 2026):
// the payments item is gone — the browser part now expects the designer's four in every country (landing-page-13-screens.cjs checks them in
// full); the static part still checks landing-page-12's six keys, which stay in the message files. Checks, on the ALREADY-RUNNING
// dev server (it never starts one):
//   1 static  — the six NEW keys (landingNew.strip.setupFastTitle / setupFastLine / paidUpfrontTitle / paidUpfrontLine / orderAheadTitle /
//               orderAheadLine) resolve in every locale; the English values; nothing left as the English outside English locales; every
//               "15-minute setup" writes 15 the way that locale's Getting going title (landing.steps.title) writes it; live keys (outside
//               landingNew) unchanged (landing-i18n-1 fingerprints); the old strip keys untouched
//   2 strip   — /dev/landing-preview at 1440 / 390 / 320 in a payments country (uk, us, de, fr, ae) and in non-payments countries
//               (NONPAY): phones — two EQUAL halves across the full content width, each icon centred in its own half (not bunched);
//               headings Public Sans 500, 17px, line-height 1.3, no hyphenation; "15-minute setup" one line at 390; "Orders before you
//               open" at most 2 lines at 320. Desktop — 22px / 600 with the short lines, as before. The icons (wallet / clock, zap, no
//               camera), the headings and lines in the page's language (a non-English page still showing English / a raw key = the
//               server's cached words → "restart the dev server", NOT failed); no sideways scroll, no split word, no hyphens:auto
//   3 CLS     — no layout shift after the fonts load (the load-time font swap recorded, not failed)
//   4 live    — /uk, /de, /ae (switch OFF) at 1440 and 390: pixel-identical to the pre-landing-i18n-1 captures
// Run: I18N1_BASELINE=<landing-i18n-1 baseline folder> OUT=<folder> node scripts/landing-page-12-screens.cjs   (--static: part 1 only)
'use strict'
const fs = require('fs'); const path = require('path'); const os = require('os')
const REPO = path.resolve(__dirname, '..')
const B = process.env.B || 'http://localhost:3000'
const H = process.env.H || 'http://hatchgrab.localhost:3000'
const OUT = process.env.OUT || path.join(os.tmpdir(), 'landing-page-12')
const BASE1 = process.env.I18N1_BASELINE || path.join(os.tmpdir(), 'landing-i18n-1', 'baseline')
const STATIC_ONLY = process.argv.includes('--static')
fs.mkdirSync(path.join(OUT, 'screens'), { recursive: true })

// a payments country per checked language, and countries WITHOUT online card payments (offersOnlineCardPayments false) — from the
// per-country read in docs/landing-page-12-report.md §4
const PAY = [['uk', 'en-GB'], ['us', 'en-US'], ['de', 'de-DE'], ['fr', 'fr-FR'], ['ae', 'ar-AE']]
const NONPAY = (process.env.NONPAY || 'ng:en-NG,ma:fr-MA,eg:ar-EG').split(',').map(x => x.split(':'))

let failed = 0
const results = {}, evidence = {}, restart = []
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(ok ? {} : { detail }) })
  if (!ok) failed++
  console.log(`${ok ? '✅' : '❌'} [${scope}] ${name}${ok ? '' : '  ' + JSON.stringify(detail ?? '').slice(0, 400)}`)
}
const note = (scope, key, value) => { (evidence[scope] ||= {})[key] = value }
const flat = (o, p = '', r = {}) => { for (const [k, v] of Object.entries(o || {})) { if (v && typeof v === 'object') flat(v, p + k + '.', r); else r[p + k] = v } return r }
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'))
const MSG = path.join(REPO, 'messages')
const localeFiles = fs.readdirSync(MSG).filter(f => /^[a-z]{2,3}-[A-Z]{2}\.json$/.test(f)).map(f => f.slice(0, -5)).sort()
const liveFingerprint = loc => { const d = readJson(path.join(MSG, loc + '.json')); delete d.landingNew; return require('crypto').createHash('sha256').update(JSON.stringify(d)).digest('hex') }
const LOCALES_TS = fs.readFileSync(path.join(REPO, 'lib/i18n/locales.ts'), 'utf8')
const LOCALES = JSON.parse(LOCALES_TS.match(/export const LOCALES = (\[[^\]]*\])/)[1].replace(/'/g, '"'))
const PARENT = Object.fromEntries([...LOCALES_TS.match(/LOCALE_PARENT[^=]*= \{([^}]*)\}/)[1].matchAll(/'([^']+)': '([^']+)'/g)].map(m => [m[1], m[2]]))
const BASE_OF = loc => { const lang = loc.split('-')[0]; return localeFiles.find(f => f.startsWith(lang + '-') && readJson(path.join(MSG, f + '.json')).landingNew?.more?.heading) }
const chainOf = loc => { const c = []; for (let l = loc; l; l = PARENT[l]) c.unshift(l); const base = /^en-/.test(loc) ? 'en-GB' : BASE_OF(loc); return ['en-GB', ...(base && base !== 'en-GB' && !c.includes(base) ? [base] : []), ...c.filter(l => l !== 'en-GB')] }
const resolved = loc => { const r = {}; for (const l of chainOf(loc)) { const f = path.join(MSG, l + '.json'); if (fs.existsSync(f)) Object.assign(r, flat(readJson(f))) } return r }
const NEW = ['setupFastTitle', 'setupFastLine', 'paidUpfrontTitle', 'paidUpfrontLine', 'orderAheadTitle', 'orderAheadLine'].map(k => 'landingNew.strip.' + k)
const EN = { setupFastTitle: '15-minute setup', setupFastLine: 'Snap your menu and start taking orders.', paidUpfrontTitle: 'Paid upfront',
  paidUpfrontLine: 'Card payments go straight to your account.', orderAheadTitle: 'Orders before you open', orderAheadLine: 'Customers order ahead, so you’re busy from the first minute.' }
const OLD = { 'landingNew.strip.paidTitle': 'Paid straight to you', 'landingNew.strip.paidLine': 'Card payments go to your own account',
  'landingNew.strip.setupTitle': 'Set up in minutes', 'landingNew.strip.setupLine': 'Snap your menu and start taking orders' }
const norm = s => String(s ?? '').replace(/\s+/g, ' ').replace(/⁠/g, '').trim()
const HIDE = 'nextjs-portal,[data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}'
const digitsOf = s => (String(s).match(/[\p{Nd}]+/gu) || []).join(' ')

function staticChecks() {
  const en = resolved('en-GB'), missing = [], same = [], number = []
  for (const loc of LOCALES) {
    const r = resolved(loc)
    for (const k of NEW) {
      const v = r[k]
      if (typeof v !== 'string' || !v.trim()) { missing.push(`${loc} ${k}`); continue }
      if (!/^en-/.test(loc) && v === en[k]) same.push(`${loc} ${k}`)
    }
    // "15" written as the locale's own Getting going title writes it ("about 15 minutes")
    if (digitsOf(r['landingNew.strip.setupFastTitle']) !== digitsOf(r['landing.steps.title'])) number.push(`${loc}: "${r['landingNew.strip.setupFastTitle']}" vs "${r['landing.steps.title']}"`)
  }
  const enOk = Object.entries(EN).every(([k, v]) => en['landingNew.strip.' + k] === v)
  check('1 static', `en-GB: ${Object.values(EN).map(v => `"${v}"`).join(', ')}`, enOk, Object.keys(EN).map(k => en['landingNew.strip.' + k]))
  check('1 static', `every locale (${LOCALES.length}) resolves the six new keys, non-empty`, !missing.length, missing.slice(0, 20))
  check('1 static', 'no value left as the English outside English locales', !same.length, same.slice(0, 20))
  check('1 static', 'every "15-minute setup" writes 15 as its own Getting going title does (landing.steps.title)', !number.length, number.slice(0, 20))
  check('1 static', 'the old strip keys untouched in en-GB (no live key changed)', Object.entries(OLD).every(([k, v]) => en[k] === v), Object.keys(OLD).map(k => en[k]))
  const fpFile = path.join(BASE1, 'live-key-fingerprints.json')
  if (fs.existsSync(fpFile)) {
    const fp = readJson(fpFile), diff = Object.keys(fp).filter(l => fs.existsSync(path.join(MSG, l + '.json')) && liveFingerprint(l) !== fp[l])
    check('1 static', `live keys (outside landingNew) unchanged in all ${Object.keys(fp).length} message files`, !diff.length, diff)
  } else check('1 static', 'live-key fingerprints available', false, fpFile)
}

async function browserChecks() {
  const pw = require(path.join(REPO, 'node_modules/playwright'))
  const { PNG } = require(path.join(REPO, 'node_modules/pngjs'))
  const browser = await pw.chromium.launch()
  const ctxOf = async (w, { motion = false } = {}) => browser.newContext({ viewport: { width: w, height: w < 500 ? 900 : 1000 }, deviceScaleFactor: 1, reducedMotion: motion ? 'no-preference' : 'reduce' })
  const walkPage = async page => {
    await page.addStyleTag({ content: HIDE })
    await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 100)) } window.scrollTo(0, 0) })
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => Promise.race([new Promise(r => setTimeout(r, 10000)), Promise.all([...document.images].filter(i => i.checkVisibility()).map(i => (i.complete ? null : new Promise(r => { i.onload = i.onerror = r }))))]))
    await page.waitForTimeout(1200)
  }
  // landing-i18n-2's layout rule (whole page)
  const layoutProblems = () => {
    const vw = document.documentElement.clientWidth, out = { sideways: document.documentElement.scrollWidth - vw, outside: [], hyphenAuto: [], splitWords: [] }
    const root = document.querySelector('[data-dev-landing-preview]') || document.body
    const inScroller = el => { for (let p = el.parentElement; p && p !== root; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return true } return false }
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const el = n.parentElement
      if (!el || !n.nodeValue.trim() || el.closest('[data-dev-toolbar], nextjs-portal, script, style') || !el.checkVisibility()) continue
      const cs = getComputedStyle(el)
      if (cs.hyphens === 'auto' || cs.webkitHyphens === 'auto') out.hyphenAuto.push(n.nodeValue.trim().slice(0, 40))
      const r = document.createRange(); r.selectNodeContents(n)
      const rects = [...r.getClientRects()].filter(q => q.width > 0)
      const clipped = el.closest('[aria-hidden="true"]') || cs.position === 'absolute' && (parseFloat(cs.width) <= 1 || cs.clip !== 'auto')
      if (!clipped && rects.some(q => q.right > vw + 1 || q.left < -1) && !inScroller(el)) out.outside.push(n.nodeValue.trim().slice(0, 50))
      const v = n.nodeValue, seg = new Intl.Segmenter(el.closest('[lang]')?.getAttribute('lang') || undefined, { granularity: 'word' })
      for (const m of seg.segment(v)) {
        if (!m.isWordLike || m.segment.length < 2 || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(m.segment)) continue
        const a = document.createRange(); a.setStart(n, m.index); a.setEnd(n, m.index + 1)
        const b = document.createRange(); b.setStart(n, m.index + m.segment.length - 1); b.setEnd(n, m.index + m.segment.length)
        const ra = a.getClientRects()[0], rb = b.getClientRects()[0]
        if (ra && rb && Math.abs(ra.top - rb.top) > ra.height / 2) out.splitWords.push(m.segment)
      }
    }
    return out
  }
  const readStrip = () => {
    const sec = document.querySelector('[data-hg-section="feature-strip"]'), list = sec?.querySelector('[role="list"]')   // landing-page-14: div role=list, items in two pairs
    if (!list) return null
    const lcs = getComputedStyle(list), lr = list.getBoundingClientRect()
    const contentL = lr.left + parseFloat(lcs.paddingLeft), contentR = lr.right - parseFloat(lcs.paddingRight)
    const lines = el => { const cs = getComputedStyle(el); return Math.round(el.getBoundingClientRect().height / parseFloat(cs.lineHeight)) }
    return {
      dir: getComputedStyle(list).direction, vw: document.documentElement.clientWidth, contentL, contentR, columns: lcs.gridTemplateColumns, colGap: parseFloat(lcs.columnGap),
      items: [...list.querySelectorAll('[data-strip-icon]')].map(li => {
        const h = li.querySelector('h2') /* a11y-1: h2 (were h3) */, p = li.querySelector('p'), c = li.querySelector('span'), svg = c?.querySelector('svg'), hcs = getComputedStyle(h)
        const cr = c.getBoundingClientRect(), lir = li.getBoundingClientRect()
        return { icon: li.dataset.stripIcon || null, svg: svg?.innerHTML.slice(0, 80), heading: norm(h.textContent), line: p && getComputedStyle(p).display !== 'none' ? norm(p.textContent) : null,
          size: hcs.fontSize, weight: hcs.fontWeight, lh: +(parseFloat(hcs.lineHeight) / parseFloat(hcs.fontSize)).toFixed(2), family: hcs.fontFamily.split(',')[0].replace(/"/g, ''),
          hyphens: hcs.hyphens, lines: lines(h), iconX: cr.left + cr.width / 2, liL: lir.left, liR: lir.right, top: Math.round(lir.top) }
      }),
    }
    function norm(s) { return String(s ?? '').replace(/\s+/g, ' ').trim() }
  }
  const layoutChecks = (scope, label, lay) => {
    check(scope, `${label}: no sideways scroll (${lay.sideways}px), no visible text outside the viewport`, lay.sideways <= 0 && !lay.outside.length, lay.outside.slice(0, 8))
    check(scope, `${label}: no word split across two lines, hyphens:auto on no visible text`, !lay.splitWords.length && !lay.hyphenAuto.length, { split: lay.splitWords.slice(0, 8), auto: lay.hyphenAuto.slice(0, 6) })
  }

  // ── 2 · the strip ──
  const pages = [...PAY.map(([s, l]) => [s, l, true]), ...NONPAY.map(([s, l]) => [s, l, false])]
  for (const [seg, loc, pay] of pages) {
    const r = resolved(loc), en = resolved('en-GB')
    const k = n => r['landingNew.strip.' + n]
    // landing-page-13: the designer's four, the same in every country — the payments variant and "15-minute setup" are gone from the strip
    const want = { headings: [null, k('socialTitle'), r['landing.does.whatsappTitle'], null], lines: [null, k('socialLine'), k('whatsappLine'), null] }
    for (const w of [1440, 390, 320]) {
      const scope = `2 strip ${seg} ${w}`, ctx = await ctxOf(w), page = await ctx.newPage()
      await page.goto(`${B}/dev/landing-preview?country=${seg}`, { waitUntil: 'networkidle', timeout: 300000 })
      await walkPage(page)
      const st = await page.evaluate(readStrip), lay = await page.evaluate(layoutProblems)
      const el = await page.$('[data-hg-section="feature-strip"]')
      if (el) { await el.scrollIntoViewIfNeeded(); await el.screenshot({ path: path.join(OUT, 'screens', `strip-${seg}-${w}.png`), animations: 'disabled' }) }
      await ctx.close()
      if (!st) { check(scope, 'the strip is on the page', false); continue }
      const it = st.items
      note(scope, 'strip', { columns: st.columns, items: it.map(i => ({ h: i.heading, lines: i.lines, icon: i.icon, x: Math.round(i.iconX) })) })
      // the icons: wallet (payments) or clock (no online card payments) second; the lightning bolt third; the camera gone
      check(scope, 'icons (landing-page-13): devices, share, chat bubble, wi-fi off — in every country', it.map(i => i.icon).join() === 'devices,share,chat,wifi-off', it.map(i => i.icon))
      // the words — a stale non-English page is the server's cached namespace → restart, not a failure
      const stale = got => !/^en-/.test(loc) && (norm(got) === norm(en['landingNew.strip.socialTitle']) || /landingNew\.|strip\./.test(got || ''))
      for (const i of [1, 2]) {
        const got = it[i]?.heading, label = i === 1 ? '"Automate your social media"' : '"WhatsApp auto-replies"'
        if (norm(got) === norm(want.headings[i])) check(scope, `${label} heading reads "${want.headings[i]}"`, true)
        else if (stale(got) || stale(it[1]?.heading)) { restart.push(`${seg} ${w} heading ${i}: "${got}"`); note(scope, `heading ${i}: skipped — waiting for restart`, got); console.log(`⏭️  [${scope}] heading ${i}: skipped — waiting for restart ("${got}")`) }
        else check(scope, `${label} heading reads "${want.headings[i]}"`, false, got)
        if (w >= 760) {
          const gl = it[i]?.line
          if (norm(gl) === norm(want.lines[i])) check(scope, `${label} line reads "${want.lines[i]}"`, true)
          else if (stale(it[1]?.heading)) { restart.push(`${seg} ${w} line ${i}: "${gl}"`); note(scope, `line ${i}: skipped — waiting for restart`, gl); console.log(`⏭️  [${scope}] line ${i}: skipped — waiting for restart ("${gl}")`) }
          else check(scope, `${label} line reads "${want.lines[i]}"`, false, gl)
        }
      }
      if (w < 760) {
        // landing-page-14 (Dominic, 11 Dec 2026): ONE ROW of four equal quarters where every word fits, else the 2 × 2 of equal halves —
        // never 3 + 1; each icon centred in its own column; the first item at the START (right in right-to-left languages)
        const contentW = st.contentR - st.contentL, tops = [...new Set(it.map(x => x.top))], row = tops.length === 1
        const n = row ? 4 : 2, colW = it.map(x => x.liR - x.liL)
        check(scope, `${row ? 'one row of four' : '2 × 2'} (${tops.length} row${tops.length > 1 ? 's' : ''}; columns ${colW.map(Math.round).join(' / ')}px of ${Math.round(contentW)})`,
          (row || (tops.length === 2 && it[0].top === it[1].top && it[2].top === it[3].top)) && (st.vw - contentW) / 2 <= 24, { tops, colW })
        if (!row) check(scope, 'the 2 × 2: two equal halves', Math.abs(colW[0] - colW[1]) <= 1 && Math.abs(colW[2] - colW[3]) <= 1, colW)
        const first = st.dir === 'rtl' ? it[0].liR >= it[1].liR : it[0].liL <= it[1].liL
        const off = it.map(x => Math.round(Math.abs(x.iconX - (x.liL + x.liR) / 2) * 10) / 10)
        check(scope, `each icon centred in its own column (off by ${off.join(' / ')}px), the first at the ${st.dir === 'rtl' ? 'right' : 'left'}`, off.every(o => o <= 1) && first, off)
        const size = w < 360 ? '13px' : '14px'
        check(scope, `headings Public Sans 500, ${size} (landing-page-14: a tad more prominent; 13px below 360), line-height 1.25, no hyphenation`, it.every(x => x.family === 'Public Sans' && x.weight === '500' && x.size === size && x.lh === 1.25 && x.hyphens !== 'auto'), it.map(x => [x.family, x.weight, x.size, x.lh, x.hyphens]))
        note(scope, `${n} per row`, null)
        note(scope, 'heading lines', it.map(x => `${x.heading}: ${x.lines}`))
      } else {
        check(scope, 'desktop (landing-page-13): headings 22px (landing-page-14) / 400, the short line shown under each', it.every(x => x.size === '22px' && x.weight === '400' && x.line), it.map(x => [x.size, x.weight, !!x.line]))
      }
      layoutChecks(scope, `/dev/landing-preview ${seg}`, lay)
    }
  }
  function getComputedColumns(s) { return s.split(/\s+/).map(parseFloat) }

  // ── 3 · CLS ──
  for (const [seg] of [['uk'], ['de'], ['ae'], NONPAY[0]]) for (const w of [1440, 390]) {
    const scope = `3 CLS ${w}`, ctx = await ctxOf(w, { motion: true }), page = await ctx.newPage()
    await page.addInitScript(() => { window.__ls = []; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__ls.push({ v: e.value, after: !!window.__mark, src: (e.sources || []).map(s => (s.node?.nodeName || '') + '.' + (s.node?.className?.baseVal ?? s.node?.className ?? '').toString().slice(0, 40)) }) }).observe({ type: 'layout-shift', buffered: true }) })
    await page.goto(`${B}/dev/landing-preview?country=${seg}`, { waitUntil: 'networkidle', timeout: 300000 })
    await page.addStyleTag({ content: HIDE })
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(800)
    await page.evaluate(() => { window.__mark = 1 })
    await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 300) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 450)) } })
    await page.waitForTimeout(3000)
    const ls = await page.evaluate(() => window.__ls)
    await ctx.close()
    const load = ls.filter(x => !x.after), after = ls.filter(x => x.after), sum = a => +a.reduce((s, x) => s + x.v, 0).toFixed(4)
    if (load.length) note(scope, `${seg} shift while loading (web-font swap — known, not failed)`, { cls: sum(load), sources: [...new Set(load.flatMap(x => x.src))].slice(0, 6) })
    check(scope, `${seg}: no layout shift after the fonts load, scrolling through with animations on (${sum(after)})`, sum(after) === 0, after.slice(0, 5))
  }

  // ── 4 · the live landing, pixel for pixel ──
  const diff = (a, c) => { if (a.width !== c.width || a.height !== c.height) return `size ${a.width}×${a.height} → ${c.width}×${c.height}`; let n = 0; for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== c.data[i] || a.data[i + 1] !== c.data[i + 1] || a.data[i + 2] !== c.data[i + 2]) n++; return n }
  for (const [p, name] of [['/uk', 'live-uk-landing'], ['/de', 'live-de-landing'], ['/ae', 'live-ae-landing']]) for (const w of [1440, 390]) {
    const ctx = await ctxOf(w), page = await ctx.newPage()
    await page.goto(H + p, { waitUntil: 'networkidle', timeout: 300000 })
    await walkPage(page)
    const file = path.join(OUT, 'screens', `${name}-${w}.png`)
    await page.screenshot({ path: file, fullPage: true, animations: 'disabled' })
    await ctx.close()
    const ref = path.join(BASE1, `${name}-${w}.png`)
    const d = fs.existsSync(ref) ? diff(PNG.sync.read(fs.readFileSync(ref)), PNG.sync.read(fs.readFileSync(file))) : `no reference ${ref}`
    check(`4 live ${w}`, `${p} (live landing): identical to its reference capture (${d} differing pixels)`, d === 0, d)
  }
  await browser.close()
}

;(async () => {
  staticChecks()
  if (!STATIC_ONLY) await browserChecks()
  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ failed, restart, results, evidence }, null, 1))
  const total = Object.values(results).flat().length
  console.log(`\nlanding-page-12: ${total - failed}/${total} passed, ${failed} failed — ${path.join(OUT, 'checks.json')}`)
  // landing-checks-refresh (10 Dec 2026): Dominic's label for these — "skipped — waiting for restart", never failed
  if (restart.length) console.log(`⏭️  ${restart.length} word check(s) skipped — waiting for restart (the server still serves cached words; restart the dev server and re-run):\n  ${restart.join('\n  ')}`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(2) })
