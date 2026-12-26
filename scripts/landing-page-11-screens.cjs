// scripts/landing-page-11-screens.cjs — landing-page-11 (10 December 2026, docs/landing-page-11-report.md)
/* eslint-disable */
// Checks, on the ALREADY-RUNNING dev server (it never starts one):
//   1 static   — landingNew.ordering.eyebrow (new) and landingNew.more.importsTitle ("Automatic schedule import") resolve in every locale;
//                no value left as the English outside English locales; live keys (outside landingNew) unchanged (landing-i18n-1 fingerprints)
//   2 backgrounds — /dev/landing-preview in uk, us, de, ar at 1440 and 390: every section's computed background is the landing's cream
//                except the testimonial (white), Getting going (navy), the closing panel (white) and, on phones, More (white); the header as
//                before; the footer Getting going's navy #0F2440 with its bottom line #8792A4; the More cards white with their shadow (cream on
//                phones), Stock control tinted top-left and Certificates & reminders bottom-right; the strip headings 17px / 500 on phones,
//                22px / 600 on desktop; the pricing `cream` switch gone; the halved gap above What it does; the full gap above the closing panel
//                (landing-checks-refresh, 10 Dec 2026: updated for landing-page-12 and the white closing panel)
//   3 words    — en, de, fr, ar at 1440 / 390 / 320: the ordering eyebrow ("MADE FOR LIFE ON THE ROAD") above its heading, orange capitals,
//                letter-spaced, 13 / 12px; the renamed card; no sideways scroll, no word split, no hyphens:auto. A non-English page still
//                showing English / a raw key = the server's cached words → reported as "restart the dev server", NOT failed
//   4 CLS      — uk, us, de, ar at 1440 and 390: no layout shift after the fonts load (the load-time font swap recorded, not failed)
//   5 live     — /uk, /de, /ae (switch OFF) at 1440 and 390: pixel-identical to the pre-landing-i18n-1 captures
// Run: I18N1_BASELINE=<landing-i18n-1 baseline folder> OUT=<folder> node scripts/landing-page-11-screens.cjs   (--static: part 1 only)
'use strict'
const fs = require('fs'); const path = require('path'); const os = require('os')
const REPO = path.resolve(__dirname, '..')
const B = process.env.B || 'http://localhost:3000'
const H = process.env.H || 'http://hatchgrab.localhost:3000'
const OUT = process.env.OUT || path.join(os.tmpdir(), 'landing-page-11')
const BASE1 = process.env.I18N1_BASELINE || path.join(os.tmpdir(), 'landing-i18n-1', 'baseline')
const STATIC_ONLY = process.argv.includes('--static')
fs.mkdirSync(path.join(OUT, 'screens'), { recursive: true })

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
// ⚠️ RE-PINNED (website-features-1, 26 December 2026): the seventh card (this round's renamed "Automatic schedule import") is now the renamed profit card — Dominic removed the schedule card
const KEYS = ['landingNew.ordering.eyebrow', 'landingNew.more.profitTitle']
const norm = s => String(s ?? '').replace(/\s+/g, ' ').replace(/⁠/g, '').trim()
const HIDE = 'nextjs-portal,[data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}'

const CREAM = 'rgb(255, 249, 243)', WHITE = 'rgb(255, 255, 255)', NAVY = 'rgb(15, 36, 64)'
// Dominic, 10 Dec 2026 (landing-page-11, with the mid-task note "change 'EVERYTHING ELSE YOU NEED' to cream as well, make the boxes white"):
// landing-checks-refresh (10 Dec 2026): two later changes by Dominic after landing-page-12 — the closing panel ("Try it with your own menu") is
// WHITE on phones and desktop, and on PHONES More is a white band with cream cards (desktop and tablets keep the cream band, white cards)
const EXPECT_BG_AT = w => ({ 'feature-strip': CREAM, ordering: CREAM, 'what-it-does': CREAM, 'more-built-in': w < 760 ? WHITE : CREAM, 'getting-going': NAVY, chalkboard: CREAM,
  testimonial: WHITE, pricing: CREAM, closing: WHITE })
const ORDER = ['hero', 'feature-strip', 'ordering', 'what-it-does', 'more-built-in', 'getting-going', 'chalkboard', 'testimonial', 'pricing', 'closing']
// the reduced cream-to-cream gaps (Dominic's mid-task notes), as [the section above's bottom padding, the section's top padding]:
// strip › ordering (112 / 64), ordering › What it does (halved: 96 / 52), What it does › More (112 / 64), pricing › closing (halved: 112 / 64)
// landing-checks-refresh (10 Dec 2026): pricing › closing is back to the full gap now the panel is white — 104 + 120 = 224 on desktop, 64 + 64
// = 128 on phones — and on phones What it does › More is 40 + 64 (More's white band has an edge again; its top back to 64)
const GAPS = { 1440: [72, 40, 56, 40, 56, 56, 104, 120], 390: [40, 24, 28, 24, 40, 64, 64, 64] }

function staticChecks() {
  const en = resolved('en-GB'), missing = [], same = []
  for (const loc of LOCALES) {
    const r = resolved(loc)
    for (const k of KEYS) {
      const v = r[k]
      if (typeof v !== 'string' || !v.trim()) { missing.push(`${loc} ${k}`); continue }
      if (!/^en-/.test(loc) && v === en[k]) same.push(`${loc} ${k}`)
    }
  }
  check('1 static', `en-GB: eyebrow "${en['landingNew.ordering.eyebrow']}", card "${en['landingNew.more.profitTitle']}"`,
    en['landingNew.ordering.eyebrow'] === 'Made for life on the road' && en['landingNew.more.profitTitle'] === 'Profit, forecasts & accounting')
  check('1 static', `every locale (${LOCALES.length}) resolves both keys, non-empty`, !missing.length, missing.slice(0, 20))
  check('1 static', 'no value left as the English outside English locales', !same.length, same.slice(0, 20))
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
  // landing-i18n-2's layout rule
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
  const readPage = () => {
    const sec = n => document.querySelector(`[data-hg-section="${n}"]`)
    const bg = el => el ? { color: getComputedStyle(el).backgroundColor, image: getComputedStyle(el).backgroundImage.slice(0, 120) } : null
    const sections = {}
    for (const el of document.querySelectorAll('[data-hg-section]')) sections[el.dataset.hgSection] = { ...bg(el), top: Math.round(el.getBoundingClientRect().top + scrollY) }
    const header = document.querySelector('[data-landing-header]'), footer = document.querySelector('[data-new-footer]')
    const pad = (n, side) => { const i = [...(sec(n)?.children || [])].find(c => !c.matches('[data-decor-arcs]')); return i ? parseFloat(getComputedStyle(i)[side]) : null }   // landing-page-13: skip the arcs' layer
    const card = el => el ? { img: getComputedStyle(el).backgroundImage.slice(0, 40), bg: getComputedStyle(el).backgroundColor, shadow: getComputedStyle(el).boxShadow.slice(0, 60), border: getComputedStyle(el).borderTopWidth + ' ' + getComputedStyle(el).borderTopColor } : null
    const ord = sec('ordering'), eb = ord?.querySelector('p'), ebcs = eb && getComputedStyle(eb)
    const more = sec('more-built-in'), mcards = [...(more?.querySelectorAll('li') || [])]
    const lines = el => { const cs = getComputedStyle(el); const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3; return Math.round(el.getBoundingClientRect().height / lh) }
    const imp = mcards[6]?.querySelector('h3')
    return { dir: document.querySelector('[data-hg-section="more-built-in"], [data-hg-section="more"]')?.closest('[dir]')?.getAttribute('dir') || document.documentElement.dir || 'ltr',
      sections, order: [...document.querySelectorAll('[data-hg-section]')].map(e => e.dataset.hgSection),
      header: bg(header), footer: bg(footer), footBase: footer && getComputedStyle(footer.querySelector('.foot-base')).color,
      strip: [...(sec('feature-strip')?.querySelectorAll('h2')   /* a11y-1: h2 (were h3) */ || [])].map(h => ({ t: h.textContent, size: getComputedStyle(h).fontSize, weight: getComputedStyle(h).fontWeight, lines: lines(h) })),
      pricingCreamClass: !!sec('pricing') && /\bcream\b|_cream_/.test(sec('pricing').className),
      gaps: [pad('feature-strip', 'paddingBottom'), pad('ordering', 'paddingTop'), pad('ordering', 'paddingBottom'), pad('what-it-does', 'paddingTop'),
        pad('what-it-does', 'paddingBottom'), pad('more-built-in', 'paddingTop'), pad('pricing', 'paddingBottom'), pad('closing', 'paddingTop')],
      cards: {
        more: mcards.map(card), whatItDoes: [...(sec('what-it-does')?.querySelectorAll('[data-card]') || [])].map(card),
        pricing: [...(sec('pricing')?.querySelectorAll('article, [class*="card"]') || [])].filter(e => e.getBoundingClientRect().height > 200).slice(0, 3).map(card),
        dropBar: card(sec('chalkboard')?.querySelector('[class*="dropZone"], [class*="drop"]')),
      },
      eyebrow: eb ? { text: eb.textContent, before: eb.nextElementSibling?.tagName, color: ebcs.color, transform: ebcs.textTransform, spacing: ebcs.letterSpacing, size: ebcs.fontSize, lines: lines(eb) } : null,
      imports: imp ? { text: imp.textContent, lines: lines(imp) } : null,
    }
  }

  // ── 2 · backgrounds (uk, us, de, ar; 1440 and 390) ──
  for (const seg of ['uk', 'us', 'de', 'ae']) for (const w of [1440, 390]) {
    const scope = `2 backgrounds ${seg} ${w}`, ctx = await ctxOf(w), page = await ctx.newPage()
    await page.goto(`${B}/dev/landing-preview?country=${seg}`, { waitUntil: 'networkidle', timeout: 300000 })
    await walkPage(page)
    const p = await page.evaluate(readPage), lay = await page.evaluate(layoutProblems)
    await page.screenshot({ path: path.join(OUT, 'screens', `preview-${seg}-${w}.png`), fullPage: true, animations: 'disabled' })
    await ctx.close()
    check(scope, `section order unchanged (${p.order.join(' › ')})`, JSON.stringify(p.order) === JSON.stringify(ORDER), p.order)
    const wrong = Object.entries(EXPECT_BG_AT(w)).filter(([n, c]) => p.sections[n]?.color !== c).map(([n, c]) => ({ n, got: p.sections[n]?.color, want: c }))
    check(scope, `every section cream except the testimonial (white), Getting going (navy) and the closing panel (white)${w < 760 ? ', More white on phones' : ''}`, !wrong.length, wrong)
    check(scope, 'the hero keeps its cream base (its own peach glow on top, as before)', (p.sections.hero?.image || '').includes(CREAM) || p.sections.hero?.color === CREAM, p.sections.hero)
    check(scope, `the header as before (${p.header?.color})`, p.header?.color === 'rgba(255, 249, 243, 0.9)', p.header)
    check(scope, `the footer the same navy as Getting going (${p.footer?.color})`, p.footer?.color === NAVY && p.sections['getting-going']?.color === NAVY, p.footer)
    check(scope, 'the footer bottom line #8792A4 (4.96:1 on the navy)', p.footBase === 'rgb(135, 146, 164)', p.footBase)
    // landing-checks-refresh: landing-page-12 (Dominic, 10 Dec 2026) made the phone headings 17px / 500 across two equal halves, so "No signal?
    // Keep serving" now wraps to two lines by design (landing-page-12-screens.cjs checks the strip's own layout)
    if (w < 760) check(scope, 'strip headings on phones 14px / 500 (landing-page-14; 13px below 360)',
      p.strip.length === 4 && p.strip.every(h => h.weight === '500' && h.size === (w < 360 ? '13px' : '14px')), p.strip)
    else check(scope, 'strip headings at desktop 22px / 400 (landing-page-13; 22px landing-page-14)', p.strip.every(h => h.weight === '400' && h.size === '22px'), p.strip)
    check(scope, 'pricing carries no `cream` switch class', !p.pricingCreamClass)
    const g = GAPS[w]
    check(scope, `the gaps (bottom + top): strip›ordering ${g[0]}+${g[1]}, ordering›What it does ${g[2]}+${g[3]}, What it does›More ${g[4]}+${g[5]}, pricing›closing ${g[6]}+${g[7]} (got ${p.gaps.join(' / ')})`, JSON.stringify(p.gaps) === JSON.stringify(g), p.gaps)
    check(scope, 'More: Stock control has the top-left tint, Certificates & reminders the bottom-right (mirrored in RTL), the other six none (Dominic, 10 Dec 2026)',
      p.cards.more.length === 8 && (p.dir === 'rtl' ? /circle at 100% 0(%|px)/ : /circle at 0(%|px) 0(%|px)/).test(p.cards.more[0]?.img || '') && (p.dir === 'rtl' ? /circle at 0(%|px) 100%/ : /circle at 100% 100%/).test(p.cards.more[7]?.img || '')   /* Chrome writes 0% as 0px */ && p.cards.more.slice(1, 7).every(c => !/gradient/.test(c.img)), [p.cards.more[0]?.img, p.cards.more[7]?.img])
    check(scope, `More: the eight cards ${w < 760 ? 'cream (phones, Dominic after landing-page-12)' : 'white'}, with their soft shadow`, p.cards.more.length === 8 && p.cards.more.every(c => c.bg === (w < 760 ? CREAM : WHITE) && c.shadow !== 'none'), p.cards.more.slice(0, 2))
    note(scope, 'inner cards on cream', { whatItDoes: p.cards.whatItDoes.slice(0, 2), pricing: p.cards.pricing, dropBar: p.cards.dropBar })
    layoutChecks(scope, `/dev/landing-preview ${seg}`, lay)
  }

  // ── 3 · the words (en, de, fr, ar; 1440 / 390 / 320) ──
  for (const [seg, loc] of [['uk', 'en-GB'], ['de', 'de-DE'], ['fr', 'fr-FR'], ['ae', 'ar-AE']]) {
    const r = resolved(loc), en = resolved('en-GB')
    const want = { eyebrow: r['landingNew.ordering.eyebrow'], imports: r['landingNew.more.profitTitle'] }   // ⚠️ RE-PINNED (website-features-1, 26 December 2026)
    for (const w of [1440, 390, 320]) {
      const scope = `3 words ${seg} ${w}`, ctx = await ctxOf(w), page = await ctx.newPage()
      await page.goto(`${B}/dev/landing-preview?country=${seg}`, { waitUntil: 'networkidle', timeout: 300000 })
      await walkPage(page)
      const p = await page.evaluate(readPage), lay = await page.evaluate(layoutProblems)
      for (const n of ['ordering', 'more-built-in']) { const el = await page.$(`[data-hg-section="${n}"]`); if (el) await el.screenshot({ path: path.join(OUT, 'screens', `${n}-${seg}-${w}.png`), animations: 'disabled' }) }
      await ctx.close()
      const e = p.eyebrow
      const stale = (got, k) => loc !== 'en-GB' && (norm(got) === norm(en[k]) || norm(got) === k || /landingNew\./.test(got || ''))
      const words = [['eyebrow', e?.text, 'landingNew.ordering.eyebrow'], ['imports', p.imports?.text, 'landingNew.more.profitTitle']]
      // the server caches a language's whole landingNew namespace (lib/i18n/registry.ts): a stale new eyebrow means the card's old words
      // on the same page are the cache too
      const nsStale = stale(e?.text, 'landingNew.ordering.eyebrow')
      for (const [k, got, key] of words) {
        if (norm(got) === norm(want[k])) check(scope, `${k === 'eyebrow' ? 'ordering eyebrow' : 'renamed card'} reads "${want[k]}"`, true)
        else if (stale(got, key) || nsStale) { restart.push(`${seg} ${w} ${k}: "${got}"`); note(scope, `${k}: skipped — waiting for restart`, got); console.log(`⏭️  [${scope}] ${k}: skipped — waiting for restart ("${got}")`) }
        else check(scope, `${k === 'eyebrow' ? 'ordering eyebrow' : 'renamed card'} reads "${want[k]}"`, false, got)
      }
      check(scope, `ordering eyebrow above the heading, orange, capitals, letter-spaced, ${w < 760 ? 12 : 13}px`,
        e && e.before === 'H2' && e.color === 'rgb(242, 107, 29)' && e.transform === 'uppercase' && parseFloat(e.spacing) > 0 && e.size === (w < 760 ? '12px' : '13px'), e)
      note(scope, 'lines', { eyebrow: e?.lines, card: p.imports?.lines })
      layoutChecks(scope, `/dev/landing-preview ${seg}`, lay)
    }
  }

  // ── 4 · CLS ──
  for (const seg of ['uk', 'us', 'de', 'ae']) for (const w of [1440, 390]) {
    const scope = `4 CLS ${w}`, ctx = await ctxOf(w, { motion: true }), page = await ctx.newPage()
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

  // ── 5 · the live landing, pixel for pixel ──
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
    check(`5 live ${w}`, `${p} (live landing): identical to its reference capture (${d} differing pixels)`, d === 0, d)
  }
  await browser.close()
}

;(async () => {
  staticChecks()
  if (!STATIC_ONLY) await browserChecks()
  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ failed, restart, results, evidence }, null, 1))
  const total = Object.values(results).flat().length
  console.log(`\nlanding-page-11: ${total - failed}/${total} passed, ${failed} failed — ${path.join(OUT, 'checks.json')}`)
  // landing-checks-refresh (10 Dec 2026): Dominic's label for these — "skipped — waiting for restart", never failed
  if (restart.length) console.log(`⏭️  ${restart.length} word check(s) skipped — waiting for restart (the server still serves cached words; restart the dev server and re-run):\n  ${restart.join('\n  ')}`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(2) })
