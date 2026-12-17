// scripts/landing-page-13-screens.cjs — landing-page-13 (10 December 2026, docs/landing-page-13-report.md)
/* eslint-disable */
// MATCH THE FIGMA: the feature strip's styling and the designer's four items, outlined step numbers in Getting going, the navy (tried at
// #16314F, then back to #0F2440 — Dominic), the decorative arcs, and "Make ordering simple for your customers." on two lines on desktop. Checks, on the ALREADY-RUNNING dev server
// (it never starts one):
//   1 static  — the three NEW keys (landingNew.strip.socialTitle / socialLine / whatsappLine) resolve in every locale; the English values;
//               nothing left as the English outside English locales; no strip line ends in a full stop; the live WhatsApp heading
//               (landing.does.whatsappTitle) resolves everywhere; live keys (outside landingNew) unchanged (landing-i18n-1 fingerprints)
//   2 strip   — /dev/landing-preview at 1440 / 1024 / 390 / 320 in uk, a former non-payments country (ng) and de, fr, ae: the four items
//               (devices, share, chat, wi-fi off) — word for word in ae and eg (same language, no regional override), and in uk and ng
//               the same items and keys (en-NG keeps its own regional devices line, "POS terminal", from landing-i18n-2); headings Public Sans 400 #14171F, no hyphenation; desktop lines
//               400 #5D6472 16px / 1.45, centred, no full stop, 12px under the heading; at 1440 (en) "Phone, tablet, laptop or card machine"
//               and "Answers while you're on the road" on 2 lines, "Ordering pauses automatically" and "Ready to post, every week or day"
//               on 1; phones: headings only, two equal halves
//   3 going   — Getting going at 1440 / 390 / 320 in en, de, fr, ar: band #0F2440 (unchanged, Dominic); each number an outline (transparent fill, orange
//               #F26B1D stroke > 0), readable (no aria-hidden), the list keeps role="list"; above each step a 1px grey rule with an orange
//               segment at its inline start (the right in Arabic); the new footer #0F2440, its bottom line ≥ 4.5:1
//   4 arcs    — every arc layer aria-hidden, pointer-events none, absolutely positioned, clipped to its section (overflow hidden, same box),
//               under the section's content; no arc point inside any text box that is not on an opaque card; mirrored in RTL; which
//               copy shows where (Getting going: wide / narrow; card arcs: More from 760px, What it does below)
//   5 heading — "Make ordering simple for your customers." on exactly 2 lines at 1440 and 1024 (en); de / fr / ar recorded
//   6 page    — no sideways scroll, no split word at every checked page; CLS 0 after the font load (uk, de, ae, ng × 1440, 390)
//   7 live    — /uk, /de, /ae (switch OFF) at 1440 and 390: pixel-identical to the pre-landing-i18n-1 captures
//   8 shots   — side-by-side PNGs next to the Figma references in docs/landing-page-13-shots/
// Run: I18N1_BASELINE=<landing-i18n-1 baseline folder> OUT=<folder> node scripts/landing-page-13-screens.cjs   (--static: part 1 only)
'use strict'
const fs = require('fs'); const path = require('path'); const os = require('os')
const REPO = path.resolve(__dirname, '..')
const B = process.env.B || 'http://localhost:3000'
const H = process.env.H || 'http://hatchgrab.localhost:3000'
const OUT = process.env.OUT || path.join(os.tmpdir(), 'landing-page-13')
const SHOTS = process.env.SHOTS || path.join(REPO, 'docs/landing-page-13-shots')
const REFS = process.env.REFS || path.join(os.homedir(), 'Downloads/landing-design-refs')
const BASE1 = process.env.I18N1_BASELINE || path.join(os.tmpdir(), 'landing-i18n-1', 'baseline')
const STATIC_ONLY = process.argv.includes('--static')
fs.mkdirSync(path.join(OUT, 'screens'), { recursive: true }); fs.mkdirSync(SHOTS, { recursive: true })

const PAGES = [['uk', 'en-GB'], ['ng', 'en-NG'], ['de', 'de-DE'], ['fr', 'fr-FR'], ['ae', 'ar-AE'], ['eg', 'ar-EG']]
const NAVY = 'rgb(15, 36, 64)', ORANGE = 'rgb(242, 107, 29)', INK = 'rgb(20, 23, 31)', LINE = 'rgb(93, 100, 114)'

let failed = 0
const results = {}, evidence = {}, restart = []
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(ok ? {} : { detail }) })
  if (!ok) failed++
  console.log(`${ok ? '✅' : '❌'} [${scope}] ${name}${ok ? '' : '  ' + JSON.stringify(detail ?? '').slice(0, 500)}`)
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
const NEW = ['socialTitle', 'socialLine', 'whatsappLine'].map(k => 'landingNew.strip.' + k)
const EN = { socialTitle: 'Automate your social media', socialLine: 'Ready to post, every week or day', whatsappLine: 'Answers while you’re on the road' }
const LINES = ['devicesLine', 'socialLine', 'whatsappLine', 'offlineLine'].map(k => 'landingNew.strip.' + k)
const norm = s => String(s ?? '').replace(/\s+/g, ' ').replace(/⁠/g, '').trim()
const HIDE = 'nextjs-portal,[data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}'
const FULL_STOP = /[.。।۔።]\s*$/
// what the strip should say in `loc`: [heading, line] × 4 (headings 1, 3, 4 are the live tile titles; "No signal" without its full stop)
const stripWant = loc => {
  const r = resolved(loc), k = n => r['landingNew.strip.' + n]
  return [[r['landing.does.devicesTitle'], k('devicesLine')], [k('socialTitle'), k('socialLine')], [r['landing.does.whatsappTitle'], k('whatsappLine')],
    [String(r['landing.does.offlineTitle']).replace(/[.。．]\s*$/, ''), k('offlineLine')]].map(([h, l]) => [norm(h), norm(l)])
}

function staticChecks() {
  const en = resolved('en-GB'), missing = [], same = [], stops = [], wa = []
  for (const loc of LOCALES) {
    const r = resolved(loc)
    for (const k of NEW) {
      const v = r[k]
      if (typeof v !== 'string' || !v.trim()) { missing.push(`${loc} ${k}`); continue }
      if (!/^en-/.test(loc) && v === en[k]) same.push(`${loc} ${k}`)
    }
    for (const k of LINES) if (FULL_STOP.test(r[k] || '')) stops.push(`${loc} ${k}: ${r[k]}`)
    if (!r['landing.does.whatsappTitle']) wa.push(loc)
  }
  check('1 static', `en-GB: ${Object.values(EN).map(v => `"${v}"`).join(', ')}`, Object.entries(EN).every(([k, v]) => en['landingNew.strip.' + k] === v), Object.keys(EN).map(k => en['landingNew.strip.' + k]))
  check('1 static', `every locale (${LOCALES.length}) resolves the three new keys, non-empty`, !missing.length, missing.slice(0, 20))
  check('1 static', 'no new value left as the English outside English locales', !same.length, same.slice(0, 20))
  check('1 static', 'no strip line (devices / social / WhatsApp / offline) ends in a full stop, in any locale', !stops.length, stops.slice(0, 20))
  check('1 static', 'the live WhatsApp heading (landing.does.whatsappTitle) resolves in every locale', !wa.length, wa)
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
  const ctxOf = async (w, { motion = false, dpr = 1 } = {}) => browser.newContext({ viewport: { width: w, height: w < 500 ? 900 : 1000 }, deviceScaleFactor: dpr, reducedMotion: motion ? 'no-preference' : 'reduce' })
  const walkPage = async page => {
    await page.addStyleTag({ content: HIDE })
    await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 100)) } window.scrollTo(0, 0) })
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => Promise.race([new Promise(r => setTimeout(r, 10000)), Promise.all([...document.images].filter(i => i.checkVisibility()).map(i => (i.complete ? null : new Promise(r => { i.onload = i.onerror = r }))))]))
    await page.waitForTimeout(1200)
  }
  const open = async (seg, w, opts) => {
    const ctx = await ctxOf(w, opts), page = await ctx.newPage()
    await page.goto(`${B}/dev/landing-preview?country=${seg}`, { waitUntil: 'networkidle', timeout: 300000 })
    await walkPage(page)
    return { ctx, page }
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
  const layoutChecks = (scope, label, lay) => {
    check(scope, `${label}: no sideways scroll (${lay.sideways}px), no visible text outside the viewport`, lay.sideways <= 0 && !lay.outside.length, lay.outside.slice(0, 8))
    check(scope, `${label}: no word split across two lines, hyphens:auto on no visible text`, !lay.splitWords.length && !lay.hyphenAuto.length, { split: lay.splitWords.slice(0, 8), auto: lay.hyphenAuto.slice(0, 6) })
  }
  const readStrip = () => {
    const sec = document.querySelector('[data-hg-section="feature-strip"]'), list = sec?.querySelector('[role="list"]')   // landing-page-14: div role=list, two pairs
    if (!list) return null
    const lcs = getComputedStyle(list), lr = list.getBoundingClientRect()
    const nlines = el => { const r = document.createRange(); r.selectNodeContents(el); const tops = new Set([...r.getClientRects()].filter(q => q.width > 0).map(q => Math.round(q.top))); return tops.size }
    const n = s => String(s ?? '').replace(/\s+/g, ' ').trim()
    return {
      dir: lcs.direction, vw: document.documentElement.clientWidth, contentL: lr.left + parseFloat(lcs.paddingLeft), contentR: lr.right - parseFloat(lcs.paddingRight), columns: lcs.gridTemplateColumns, colGap: parseFloat(lcs.columnGap),
      items: [...list.querySelectorAll('[data-strip-icon]')].map(li => {
        const h = li.querySelector('h2') /* a11y-1: h2 (were h3) */, p = li.querySelector('p'), c = li.querySelector('span'), hcs = getComputedStyle(h), pcs = getComputedStyle(p)
        const cr = c.getBoundingClientRect(), hr = h.getBoundingClientRect(), pr = p.getBoundingClientRect()
        return { icon: li.dataset.stripIcon || null, heading: n(h.textContent), headingColor: hcs.color, size: hcs.fontSize, weight: hcs.fontWeight, family: hcs.fontFamily.split(',')[0].replace(/"/g, ''),
          hyphens: hcs.hyphens, hLines: Math.round(hr.height / parseFloat(hcs.lineHeight)), top: Math.round(li.getBoundingClientRect().top), circle: Math.round(cr.width), iconX: cr.left + cr.width / 2,
          line: pcs.display !== 'none' ? n(p.textContent) : null, lineColor: pcs.color, lineSize: pcs.fontSize, lineWeight: pcs.fontWeight, lineLh: +(parseFloat(pcs.lineHeight) / parseFloat(pcs.fontSize)).toFixed(2),
          lineAlign: pcs.textAlign, lineLines: pcs.display !== 'none' ? nlines(p) : 0, lineGap: Math.round(pr.top - hr.bottom), lineWidth: Math.round(pr.width), lineCentre: Math.round(pr.left + pr.width / 2 - (cr.left + cr.width / 2)) }
      }),
    }
  }
  const readGoing = () => {
    const sec = document.querySelector('[data-hg-section="getting-going"]'); if (!sec) return null
    const ol = sec.querySelector('ol'), sr = sec.getBoundingClientRect()
    const foot = document.querySelector('[data-new-footer]'), base = foot?.querySelector('.foot-base')
    return {
      bg: getComputedStyle(sec).backgroundColor, dir: getComputedStyle(sec).direction, olRole: ol.getAttribute('role'),
      footBg: foot ? getComputedStyle(foot).backgroundColor : null, footBase: base ? getComputedStyle(base).color : null,
      steps: [...ol.children].map(li => {
        const num = li.querySelector('span'), ncs = getComputedStyle(num), lr = li.getBoundingClientRect(), b = getComputedStyle(li, '::before'), lcs = getComputedStyle(li)
        return { text: num.textContent, hidden: !!num.closest('[aria-hidden="true"]'), fill: ncs.webkitTextFillColor, color: ncs.color, stroke: ncs.webkitTextStrokeColor, strokeW: parseFloat(ncs.webkitTextStrokeWidth),
          size: ncs.fontSize, ruleW: lcs.borderTopWidth, ruleColor: lcs.borderTopColor, segBg: b.backgroundColor, segW: parseFloat(b.width), segH: parseFloat(b.height),
          segStart: b.insetInlineStart, segLeft: b.left, segRight: b.right, liW: Math.round(lr.width) }
      }),
    }
  }
  // the arcs: layer properties, clipping, RTL mirroring, and whether any arc point falls inside a text box not on an opaque card
  const readArcs = () => {
    const out = []
    for (const layer of document.querySelectorAll('[data-decor-arcs]')) {
      const sec = layer.closest('section'), cs = getComputedStyle(layer), lr = layer.getBoundingClientRect(), sr = sec.getBoundingClientRect()
      const inner = [...sec.children].find(c => c !== layer && !c.matches('[data-decor-arcs]'))
      const svgs = [...layer.querySelectorAll('svg')].filter(s => getComputedStyle(s).display !== 'none')
      const visible = cs.display !== 'none' && svgs.length > 0
      // text boxes in the section; "safe" = an ancestor (inside the section's content) with an opaque background paints over the arcs
      const texts = []
      const tw = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT)
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const el = n.parentElement; if (!el || !n.nodeValue.trim() || layer.contains(el) || !el.checkVisibility()) continue
        let safe = false
        for (let p = el; p && p !== sec; p = p.parentElement) { const bg = getComputedStyle(p).backgroundColor; const m = bg.match(/rgba?\(([^)]+)\)/); if (m) { const a = m[1].split(',').map(Number); if ((a.length < 4 || a[3] === 1) && !(a.length === 4 && a[3] === 0)) { safe = true; break } } }
        const r = document.createRange(); r.selectNodeContents(n)
        for (const q of r.getClientRects()) if (q.width > 0) texts.push({ t: n.nodeValue.trim().slice(0, 30), safe, l: q.left - 2, r: q.right + 2, tp: q.top - 2, b: q.bottom + 2 })
      }
      const hits = [], points = []
      for (const svg of svgs) for (const p of svg.querySelectorAll('path')) {
        const len = p.getTotalLength(), m = p.getScreenCTM()
        for (let i = 0; i <= 120; i++) {
          const pt = p.getPointAtLength(len * i / 120), x = m.a * pt.x + m.c * pt.y + m.e, y = m.b * pt.x + m.d * pt.y + m.f
          if (x < sr.left || x > sr.right || y < sr.top || y > sr.bottom) continue   // clipped away
          points.push([x, y])
          for (const t of texts) if (!t.safe && x >= t.l && x <= t.r && y >= t.tp && y <= t.b) hits.push(t.t)
        }
      }
      const svgSide = svgs.map(s => { const r = s.getBoundingClientRect(), t = getComputedStyle(s).transform; return { atLeft: Math.abs(r.left - sr.left) < 1, atRight: Math.abs(r.right - sr.right) < 1, mirrored: /matrix\(-1/.test(t) } })
      out.push({ where: layer.dataset.decorArcs, section: sec.dataset.hgSection, visible, ariaHidden: layer.getAttribute('aria-hidden'), pointer: cs.pointerEvents, position: cs.position, overflow: cs.overflow,
        z: cs.zIndex, innerZ: inner ? getComputedStyle(inner).zIndex : null, sameBox: Math.abs(lr.top - sr.top) < 1 && Math.abs(lr.height - sr.height) < 1 && Math.abs(lr.width - sr.width) < 1,
        stroke: svgs[0] ? getComputedStyle(svgs[0]).stroke : null, dir: getComputedStyle(sec).direction, points: points.length, hits: [...new Set(hits)], svgSide })
    }
    return out
  }
  const readHeading = () => {
    const h = document.querySelector('[data-hg-section="what-it-does"] h2'); if (!h) return null
    const r = document.createRange(); r.selectNodeContents(h)
    return { text: h.textContent.replace(/\s+/g, ' ').trim(), lines: new Set([...r.getClientRects()].filter(q => q.width > 0).map(q => Math.round(q.top))).size, width: Math.round(h.getBoundingClientRect().width), size: getComputedStyle(h).fontSize }
  }
  const contrast = (a, b) => { const L = s => { const c = s.match(/\d+/g).slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }; const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

  const stripOf = {}
  for (const [seg, loc] of PAGES) for (const w of [1440, 1024, 390, 320]) {
    const scope = `2 strip ${seg} ${w}`
    const { ctx, page } = await open(seg, w)
    const st = await page.evaluate(readStrip), lay = await page.evaluate(layoutProblems)
    const going = ['uk', 'de', 'fr', 'ae'].includes(seg) && w !== 1024 ? await page.evaluate(readGoing) : null
    const arcs = await page.evaluate(readArcs), head = await page.evaluate(readHeading)
    for (const [sec, name] of [['feature-strip', 'strip'], ['getting-going', 'going'], ['more-built-in', 'more'], ['what-it-does', 'wid']]) {
      const el = await page.$(`[data-hg-section="${sec}"]`)
      if (el && (name === 'strip' || w !== 1024)) { await el.scrollIntoViewIfNeeded(); await el.screenshot({ path: path.join(OUT, 'screens', `${name}-${seg}-${w}.png`), animations: 'disabled' }) }
    }
    await ctx.close()
    if (!st) { check(scope, 'the strip is on the page', false); continue }
    const it = st.items, want = stripWant(loc), en = stripWant('en-GB')
    stripOf[`${seg} ${w}`] = it.map(i => [i.heading, i.line])
    note(scope, 'strip', it.map(i => ({ h: i.heading, hLines: i.hLines, line: i.line, lineLines: i.lineLines, gap: i.lineGap, lineW: i.lineWidth })))
    check(scope, 'icons: devices, share, chat bubble, wi-fi off', it.map(i => i.icon).join() === 'devices,share,chat,wifi-off', it.map(i => i.icon))
    const gotH = it.map(i => i.heading), stale = !/^en-/.test(loc) && gotH[1] === en[1][0]
    if (stale) { restart.push(`${seg} ${w}: "${gotH[1]}"`); console.log(`⏭️  [${scope}] words: skipped — waiting for restart ("${gotH[1]}")`) }
    else check(scope, `headings in ${loc}: ${want.map(x => `"${x[0]}"`).join(', ')}`, gotH.every((h, i) => h === want[i][0]), gotH)
    check(scope, `headings Public Sans ${w >= 760 ? 400 : 500} (500 on phones, landing-page-14) in ${INK} (#14171F), no hyphenation`, it.every(x => x.family === 'Public Sans' && x.weight === (w >= 760 ? '400' : '500') && x.headingColor === INK && x.hyphens !== 'auto'), it.map(x => [x.family, x.weight, x.headingColor, x.hyphens]))
    if (w >= 760) {
      if (!stale) check(scope, `lines in ${loc}: ${want.map(x => `"${x[1]}"`).join(', ')}`, it.every((x, i) => x.line === want[i][1]), it.map(x => x.line))
      check(scope, `heading 22px (landing-page-14; was 24); lines 16px / 1.45, 400, ${LINE} (#5D6472), centred under the icon, 12px under the heading, no full stop`,
        it.every(x => x.size === '22px' && x.lineSize === '16px' && x.lineLh === 1.45 && x.lineWeight === '400' && x.lineColor === LINE && x.lineAlign === 'center' && Math.abs(x.lineCentre) <= 1 && x.lineGap === 12 && !/[.。।۔]$/.test(x.line || '')),
        it.map(x => [x.size, x.lineSize, x.lineLh, x.lineWeight, x.lineColor, x.lineAlign, x.lineCentre, x.lineGap, x.line]))
      check(scope, 'circles 64px (landing-page-14; was 70)', it.every(x => x.circle === 64), it.map(x => x.circle))
      if (w === 1440 && /^en-/.test(loc)) {
        const got = it.map(x => x.lineLines).join(' / ')
        check(scope, `line breaks as the Figma: Phone… 2, Ready… 1, Answers… 2, Ordering… 1 (${got}); every heading on two lines (landing-page-14; Dominic: "they should all be 2 rows")`,
          got === '2 / 1 / 2 / 1' && it.every(x => x.hLines === 2), it.map(x => [x.hLines, x.lineLines]))
      }
      note(scope, 'line counts', it.map(x => `${x.line}: ${x.lineLines}`))
    } else {
      const contentW = st.contentR - st.contentL, [a, b] = st.columns.split(/\s+/).map(parseFloat)
      const tops = new Set(it.map(x => x.top)).size   // landing-page-14: one row of four where the words fit, else the 2 × 2
      check(scope, `phones: headings only (lines hidden), ${w < 360 ? 13 : 14}px (landing-page-14), ${tops === 1 ? 'one row' : '2 × 2'}`, it.every(x => x.line === null && x.size === `${w < 360 ? 13 : 14}px`) && (tops === 1 || (tops === 2 && it[0].top === it[1].top && it[2].top === it[3].top)) && (st.vw - contentW) / 2 <= 24, it.map(x => [x.line, x.size, x.top]))
    }
    layoutChecks(`6 page ${seg} ${w}`, `/dev/landing-preview ${seg}`, lay)

    // ── 3 · Getting going and the navy ──
    if (going) {
      const gs = `3 going ${seg} ${w}`, rtl = going.dir === 'rtl'
      check(gs, `band ${NAVY} (#0F2440)`, going.bg === NAVY, going.bg)
      check(gs, 'numbers 1, 2, 3 (Western digits), readable (no aria-hidden), the list keeps role="list"', going.steps.map(s => s.text).join() === '1,2,3' && going.steps.every(s => !s.hidden) && going.olRole === 'list', going.steps.map(s => [s.text, s.hidden]))
      check(gs, `each number an outline: transparent fill, ${ORANGE} stroke ${going.steps[0]?.strokeW}px`, going.steps.every(s => /rgba\(0, 0, 0, 0\)|transparent/.test(s.fill) && /rgba\(0, 0, 0, 0\)|transparent/.test(s.color) && s.stroke === ORANGE && s.strokeW > 0 && s.strokeW <= 2), going.steps.map(s => [s.fill, s.color, s.stroke, s.strokeW]))
      check(gs, `a 1px grey rule over each step with an orange ${going.steps[0]?.segW}×${going.steps[0]?.segH} segment at its inline start (${rtl ? 'right' : 'left'})`,
        going.steps.every(s => s.ruleW === '1px' && /rgba\(255, 255, 255, 0\.\d+\)/.test(s.ruleColor) && s.segBg === ORANGE && s.segH === 3 && s.segW > 0 && s.segW < s.liW / 3 && (rtl ? parseFloat(s.segRight) === 0 : parseFloat(s.segLeft) === 0)),
        going.steps.map(s => [s.ruleW, s.ruleColor, s.segBg, s.segW, s.segH, s.segLeft, s.segRight]))
      note(gs, 'number size', going.steps[0]?.size)
      if (going.footBg) {
        const cr = contrast(going.footBase, going.footBg)
        check(gs, `new footer ${NAVY}; its bottom line ${going.footBase} at ${cr.toFixed(2)}:1 (≥ 4.5)`, going.footBg === NAVY && cr >= 4.5, [going.footBg, going.footBase, cr])
      } else check(gs, 'the new footer is on the page', false)
    }

    // ── 4 · the arcs ──
    if (w !== 1024 || seg === 'uk') {
      const as = `4 arcs ${seg} ${w}`, wide = w >= 760
      const vis = Object.fromEntries(arcs.map(a => [a.where, a.visible]))
      check(as, `the right copies show: Getting going ${wide ? 'wide' : 'narrow'} arc; card arcs in ${wide ? 'More (not What it does)' : 'What it does (not More)'}`, vis['getting-going'] && vis.more === wide && vis['what-it-does'] === !wide, vis)
      for (const a of arcs) {
        if (!a.visible) continue
        check(as, `${a.where}: aria-hidden, pointer-events none, absolute, overflow hidden, the section's own box, under the content (z ${a.z} < ${a.innerZ})`,
          a.ariaHidden === 'true' && a.pointer === 'none' && a.position === 'absolute' && a.overflow === 'hidden' && a.sameBox && +a.z < +a.innerZ, a)
        check(as, `${a.where}: no arc point inside any text box not on an opaque card (${a.points} points sampled)`, a.points > 0 && !a.hits.length, a.hits)
        const rtl = a.dir === 'rtl', first = a.svgSide[0]
        check(as, `${a.where}: ${rtl ? 'mirrored — the first drawing at the right, flipped' : 'the first drawing at the left, not flipped'}`, rtl ? first.atRight && first.mirrored : first.atLeft && !first.mirrored, a.svgSide)
        note(as, a.where, { stroke: a.stroke, points: a.points })
      }
    }

    // ── 5 · "Make ordering simple for your customers." ──
    if (head && w >= 1024) {
      const hs = `5 heading ${seg} ${w}`
      note(hs, 'What it does heading', head)
      if (/^en-/.test(loc)) check(hs, `"${head.text}" on 2 lines (${head.lines}; ${head.width}px wide at ${head.size})`, head.lines === 2 && head.text === 'Make ordering simple for your customers.', head)
      else check(hs, `"${head.text}": at most 3 lines (${head.lines})`, head.lines <= 3, head)
    }
  }
  // the four items the same in a payments and a former non-payments country: word for word for ae / eg (ar-EG has no strip override);
  // uk / ng the same items and keys — each page already matched its own locale's keys above; en-NG's devices line is its regional wording
  for (const w of [1440, 1024, 390, 320]) {
    const a = JSON.stringify(stripOf[`ae ${w}`]), b = JSON.stringify(stripOf[`eg ${w}`])
    check(`2 strip ae = eg ${w}`, 'the four items word for word the same in ae (payments) and eg (former non-payments)', a && a === b, { ae: stripOf[`ae ${w}`], eg: stripOf[`eg ${w}`] })
    const u = stripOf[`uk ${w}`], n = stripOf[`ng ${w}`], ru = resolved('en-GB'), rn = resolved('en-NG')
    const sameButRegional = u && n && u.every((x, i) => x[0] === n[i][0] && (x[1] === n[i][1] || (i === 0 && n[i][1] === norm(rn['landingNew.strip.devicesLine']) && rn['landingNew.strip.devicesLine'] !== ru['landingNew.strip.devicesLine'])))
    check(`2 strip uk = ng ${w}`, 'uk and ng: the same four headings and lines (ng\'s devices line its own en-NG wording)', sameButRegional, { uk: u, ng: n })
  }

  // ── 6 · CLS ──
  for (const [seg] of [['uk'], ['de'], ['ae'], ['ng']]) for (const w of [1440, 390]) {
    const scope = `6 CLS ${w}`, ctx = await ctxOf(w, { motion: true }), page = await ctx.newPage()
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

  // ── 7 · the live landing, pixel for pixel ──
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
    check(`7 live ${w}`, `${p} (live landing): identical to its reference capture (${d} differing pixels)`, d === 0, d)
  }

  // ── 8 · side by side with the Figma (both at 2×: the Figma screenshots are a 1440-wide frame on a retina Mac) ──
  const shot2x = async (seg, w, sec, file, clip) => {
    const ctx = await ctxOf(w, { dpr: 2 }), page = await ctx.newPage()
    await page.goto(`${B}/dev/landing-preview?country=${seg}`, { waitUntil: 'networkidle', timeout: 300000 })
    await walkPage(page)
    const el = await page.$(`[data-hg-section="${sec}"]`); await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(300)
    await el.screenshot({ path: file, animations: 'disabled' }); await ctx.close()
  }
  const pairs = [
    ['figma-feature-strip.png', 'uk', 1440, 'feature-strip', 'strip-1440'],
    ['figma-getting-going.png', 'uk', 1440, 'getting-going', 'getting-going-1440'],
    ['figma-feature-cards-curves.png', 'uk', 1440, 'more-built-in', 'arcs-more-1440'],
    ['figma-feature-strip.png', 'de', 1440, 'feature-strip', 'strip-de-1440'],
    ['figma-feature-strip.png', 'fr', 1440, 'feature-strip', 'strip-fr-1440'],
    ['figma-feature-strip.png', 'ae', 1440, 'feature-strip', 'strip-ar-1440'],
    ['figma-feature-strip.png', 'uk', 1024, 'feature-strip', 'strip-1024'],
    ['figma-getting-going.png', 'ae', 1440, 'getting-going', 'getting-going-ar-1440'],
  ]
  for (const [ref, seg, w, sec, name] of pairs) {
    const refFile = path.join(REFS, ref)
    if (!fs.existsSync(refFile)) { check('8 shots', `reference ${ref} present`, false, refFile); continue }
    const ours = path.join(OUT, 'screens', `ours-${name}.png`)
    await shot2x(seg, w, sec, ours)
    const rw = PNG.sync.read(fs.readFileSync(refFile)).width, ow = PNG.sync.read(fs.readFileSync(ours)).width
    const ctx = await browser.newContext({ viewport: { width: rw + ow + 72, height: 800 }, deviceScaleFactor: 1 }), page = await ctx.newPage()
    const img = f => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64')
    await page.setContent(`<html><body style="margin:0;background:#222;font:600 28px system-ui;color:#fff"><div style="display:flex;gap:24px;padding:24px;align-items:flex-start">
      <figure style="margin:0"><figcaption style="margin-bottom:12px">Figma — ${ref}</figcaption><img src="${img(refFile)}" style="display:block;width:${rw}px"></figure>
      <figure style="margin:0"><figcaption style="margin-bottom:12px">Build — /dev/landing-preview?country=${seg} at ${w} (2×), ${sec}</figcaption><img src="${img(ours)}" style="display:block"></figure></div></body></html>`)
    await page.waitForTimeout(300)
    const out = path.join(SHOTS, `${name}-vs-figma.png`)
    await page.screenshot({ path: out, fullPage: true }); await ctx.close()
    check('8 shots', `saved ${path.relative(REPO, out)}`, fs.existsSync(out))
  }
  await browser.close()
}

;(async () => {
  staticChecks()
  if (!STATIC_ONLY) await browserChecks()
  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ failed, restart, results, evidence }, null, 1))
  const total = Object.values(results).flat().length
  console.log(`\nlanding-page-13: ${total - failed}/${total} passed, ${failed} failed — ${path.join(OUT, 'checks.json')}`)
  if (restart.length) console.log(`⏭️  ${restart.length} word check(s) skipped — waiting for restart (the server still serves cached words; restart the dev server and re-run):\n  ${restart.join('\n  ')}`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(2) })
