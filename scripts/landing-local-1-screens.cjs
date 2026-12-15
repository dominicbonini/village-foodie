// scripts/landing-local-1-screens.cjs — landing-local-1 (14 December 2026, docs/landing-local-1-report.md)
/* eslint-disable */
// The new landing's sample data per country (components/public/landing/sample-data.ts: prices from a GB base menu × the country's
// price level × its exchange rate, rounded to local price points; one list of customer names per language; the hero's times through
// the country's clock). Checks, on the ALREADY-RUNNING dev server (it never starts one), /dev/landing-preview?country=<segment>:
//   1 static  — every landing country has a level, a currency and an exchange rate; every sample price > 0 and finite; every list of
//               names has 6 distinct entries, 3 + 3 alternating, initials not full surnames (no two-word Latin names without a ".")
//   2 sweep   — EVERY landing country (217) in Chromium at 390 and 1512 (reduced motion = the animations' end frames):
//               • no "£" in the hero, the chalkboard or What it does unless the country's money is a pound (GBP, GIP, FKP, SHP);
//               • no English sample name (the en list and the six old full names) unless the page's language uses the en list;
//               • the sample truck is "Forno Lupo" in the hero and What it does, and "Bella" appears nowhere (landing-local-1b);
//               • the hero's customer names are the page language's list; the hero's menu prices, order-row prices and the
//                 chalkboard's board / card prices are exactly the sample's (so "2 × Margherita" = 2 × the Margherita price);
//               • nothing in the hero's tablet / phone or the chalkboard's board / menu overflows its box or wraps where one line is
//                 meant (customer names, prices, "Place order · price", the ticket, the board's price column, the order buttons) — after
//                 the islands' fit (components/public/landing/text-fit.ts: the factors and the two-line names go in checks.json);
//               • a country that is switched off is redirected by the preview as by the live site (to /uk): listed as not served
//   3 shots   — GB, US, TR, DE, FR, BR, JP, AE (RTL) and NL (decimal comma, € before) at 390 and 1512, Chromium and WebKit: the hero
//               and the chalkboard as element screenshots in docs/landing-local-1/ (<seg>-<width>-<engine>-<section>.png); the sweep's
//               checks again in WebKit for these nine
// Run: node scripts/landing-local-1-screens.cjs   (B, default http://localhost:3000; ONLY=<seg,seg> limits the sweep; --static: part 1)
// Exit 1 on any failure; docs/landing-local-1/checks.json holds every result (a re-run overwrites).
'use strict'
const fs = require('fs'); const path = require('path'); const os = require('os')
const REPO = path.resolve(__dirname, '..')
const B = process.env.B || 'http://localhost:3000'
const OUT = path.join(REPO, 'docs/landing-local-1')
// the entry outside node_modules (esbuild applies the @/ paths there), the bundle inside the repo (so it finds react / next)
const TMP = path.join(os.tmpdir(), 'landing-local-1'), CACHE = path.join(REPO, 'node_modules/.cache/landing-local-1'); fs.mkdirSync(CACHE, { recursive: true }); fs.mkdirSync(TMP, { recursive: true }); fs.mkdirSync(OUT, { recursive: true })
const STATIC_ONLY = process.argv.includes('--static')
const SHOT_PAGES = ['uk', 'us', 'tr', 'de', 'fr', 'br', 'jp', 'ae', 'nl']
const WIDTHS = [390, 1512]
const POUNDS = new Set(['GBP', 'GIP', 'FKP', 'SHP'])
const OLD_FULL = ['Sarah Mullins', 'James Carter', 'Emma Wilson', 'Tom Davis', 'Lisa Brown', 'Ben Hughes']
const TRUCK = 'Forno Lupo'   // landing-local-1b: Dominic's choice (Q1 B, 14 Dec 2026), was "Bella Pizza"

let failed = 0
const results = {}, evidence = {}, notServed = {}
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(ok ? {} : { detail }) })
  if (!ok) failed++
  if (!ok || process.env.VERBOSE) console.log(`${ok ? '✅' : '❌'} [${scope}] ${name}${ok ? '' : '  ' + JSON.stringify(detail ?? '').slice(0, 600)}`)
}
const norm = s => String(s ?? '').replace(/[‎‏؜⁦-⁩⁠]/g, '').replace(/[\s   ]+/g, ' ').trim()
// any script's digits → 0-9 (Arabic-Indic, Persian, Bengali, Devanagari, Thai, Lao, Khmer, Myanmar …: each block's zero from Intl)
const ZEROS = ['arab', 'arabext', 'beng', 'deva', 'thai', 'laoo', 'khmr', 'mymr', 'tibt', 'ethi', 'guru', 'gujr', 'orya', 'taml', 'telu', 'knda', 'mlym', 'sinh'].map(nu => { try { return new Intl.NumberFormat('en-u-nu-' + nu).format(0).codePointAt(0) } catch { return 0 } }).filter(z => z > 0x7f)
const digits = s => [...String(s)].map(ch => { const cp = ch.codePointAt(0), z = ZEROS.find(z => cp >= z && cp <= z + 9); return z ? String(cp - z) : ch }).join('')

// The real modules, bundled with esbuild and required here.
async function loadModules() {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const entry = path.join(TMP, 'entry.ts'), out = path.join(CACHE, 'modules.cjs')
  fs.writeFileSync(entry, `
export { landingSampleFor, namesFor, SAMPLE_NAMES, BASE_GBP } from '@/components/public/landing/sample-data'
export { SAMPLE_LEVEL, SAMPLE_CURRENCY, SAMPLE_FX_PER_GBP } from '@/components/public/landing/sample-price-levels'
export { COUNTRY_PATH_SEGMENTS } from '@/lib/marketing-country'
export { heroCopyFor } from '@/components/public/landing/hero-copy'
export { chalkboardCopyFor } from '@/components/public/landing/chalkboard-copy'
`)
  await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: out, absWorkingDir: REPO, tsconfig: path.join(REPO, 'tsconfig.json'),
    loader: { '.css': 'empty', '.png': 'empty', '.svg': 'empty', '.jpg': 'empty', '.webp': 'empty', '.json': 'json' }, jsx: 'automatic', logLevel: 'error', external: ['next/*', 'react', 'react-dom'] })
  delete require.cache[out]
  return require(out)
}

function staticChecks(M) {
  const codes = Object.keys(M.COUNTRY_PATH_SEGMENTS)
  const noLevel = codes.filter(c => !(M.SAMPLE_LEVEL[c] > 0)), noCur = codes.filter(c => !M.SAMPLE_CURRENCY[c]), noFx = codes.filter(c => !(M.SAMPLE_FX_PER_GBP[M.SAMPLE_CURRENCY[c]] > 0))
  check('1 static', `all ${codes.length} landing countries have a price level`, !noLevel.length, noLevel)
  check('1 static', 'all have a currency', !noCur.length, noCur)
  check('1 static', 'all have an exchange rate', !noFx.length, noFx)
  const bad = []
  for (const c of codes) {
    const cur = M.SAMPLE_CURRENCY[c], s = M.landingSampleFor(c, 'en-GB', { currency: cur, locale: 'en-GB' })
    for (const [k, v] of Object.entries(s.price)) if (!(v > 0) || !Number.isFinite(v)) bad.push(`${c} ${k} ${v}`)
  }
  check('1 static', 'every sample price in every country > 0 and finite', !bad.length, bad.slice(0, 20))
  const lists = Object.entries(M.SAMPLE_NAMES), badNames = []
  for (const [loc, six] of lists) {
    if (six.length !== 6 || new Set(six).size !== 6) badNames.push(`${loc}: not 6 distinct`)
    for (const n of six) if (/^[A-Za-zÀ-ž]+ [A-Za-zÀ-ž]{2,}$/.test(n)) badNames.push(`${loc}: full name ${n}`)
  }
  check('1 static', `${lists.length} name lists: 6 distinct, initials only`, !badNames.length, badNames)
}

// What a page should show, from the same modules the page uses (money = the country's sample currency in the page's language).
function expectedFor(M, code, lang) {
  const cur = M.SAMPLE_CURRENCY[code], sample = M.landingSampleFor(code, lang, { currency: cur, locale: lang })
  const hero = M.heroCopyFor(lang, sample), board = M.chalkboardCopyFor(lang, sample)
  const rows = [], menu = []
  const walk = o => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') {
    if ('status' in o && 'name' in o && 'price' in o) rows.push(o); if ('image' in o && 'price' in o && 'desc' in o) menu.push(o)
    Object.values(o).forEach(walk) } }
  walk(hero)
  return { cur, names: [...sample.names], rowPrices: [...new Set(rows.map(r => r.price))].map(norm).sort(), menuPrices: [...new Set(menu.map(m => m.price))].map(norm).sort(),
    cardPrices: board.dishes.map(d => norm(d.cardPrice)), boardPrices: board.dishes.map(d => norm(d.boardPrice)), unit: { margherita: sample.price.margherita } }
}

// Runs in the page: text of the three sections, the sample elements, and every overflow / unwanted wrap.
function inPage() {
  const q = (root, sel) => root ? [...root.querySelectorAll(sel)] : []
  const hero = document.querySelector('[data-hg-section="hero"]'), board = document.querySelector('[data-hg-section="chalkboard"]'), does = document.querySelector('[data-hg-section="what-it-does"]')
  const txt = el => el ? el.textContent : ''
  // lines of TEXT only (the ticket's dot, a box, is not a line): rects of each text node, a new line when one starts below the last one's bottom
  const lines = el => { const rects = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) { if (!n.nodeValue.trim()) continue; const r = document.createRange(); r.selectNodeContents(n); rects.push(...[...r.getClientRects()].filter(x => x.width > 0.5)) }
    rects.sort((a, b) => a.top - b.top); let count = 0, bottom = -Infinity; for (const x of rects) if (x.top + x.height / 2 > bottom) { count++; bottom = x.bottom } else bottom = Math.max(bottom, x.bottom); return count }   // a run whose middle is below the line so far starts a new one (an Arabic run sits a pixel off the Latin digits')
  const visible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  const problems = []
  const ONE_LINE = [[hero, '[class*="rowName"]'], [hero, '[class*="rowPrice"]'], [hero, '[class*="itemPrice"]'], [hero, '[class*="dishPrice"]'], [hero, '[class*="addLabel"]'], [hero, '[class*="addedLabel"]'], [hero, '[class*="ticket"]:not([class*="ticketDot"])'],
    [board, '[class*="rowPrice"]'], [board, '[class*="rowAdd"]'], [board, '[class*="boardAt"] [class*="boardList"] li b']]   // the full-size board: its scaled copies (viewfinder, gallery) are a few px tall
  for (const [root, sel] of ONE_LINE) for (const el of q(root, sel)) if (visible(el) && lines(el) > 1) problems.push({ kind: 'wraps', sel, text: el.textContent.trim().slice(0, 60), lines: lines(el) })
  const NO_CLIP = [[hero, '[class*="rowName"],[class*="rowItems"],[class*="rowPrice"],[class*="itemName"],[class*="itemPrice"],[class*="dishName"],[class*="dishPrice"],[class*="addLabel"],[class*="addedLabel"],[class*="ticket"],[class*="menuTitle"]'],
    [board, '[class*="boardList"] li,[class*="boardList"] li span,[class*="boardList"] li b,[class*="rowName"],[class*="rowPrice"],[class*="rowAdd"],[class*="menuTitle"],[class*="__order"]']]
  for (const [root, sel] of NO_CLIP) for (const el of q(root, sel)) if (visible(el) && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') problems.push({ kind: 'overflows', cls: String(el.className).replace(/[a-z-]+-module__\w+__/g, ''), text: el.textContent.trim().slice(0, 60), scroll: el.scrollWidth, client: el.clientWidth })
  // a hero menu name given two lines (data-long, text-fit): not more than two
  for (const el of q(hero, '[data-long] [class*="itemName"]')) if (el.scrollHeight > el.clientHeight + 1) problems.push({ kind: 'two-line name clamped', text: el.textContent.trim() })
  // a board row: name and price on one line, the price inside the row
  for (const li of q(board, '[class*="boardList"] li')) { if (!visible(li)) continue; const b = li.querySelector('b'), lr = li.getBoundingClientRect(), br = b.getBoundingClientRect()
    if (br.left < lr.left - 1 || br.right > lr.right + 1) problems.push({ kind: 'board price outside row', text: li.textContent.trim() }) }
  const vis = el => el.textContent.trim()
  return { lang: document.querySelector('[data-dev-landing-preview]')?.getAttribute('lang'), dir: document.querySelector('[data-dev-landing-preview]')?.getAttribute('dir'),
    text: [txt(hero), txt(board), txt(does)].join('\n'), heroText: txt(hero), doesText: txt(does),
    names: [...new Set(q(hero, '[class*="rowName"]').map(vis))].sort(),
    rowPrices: [...new Set(q(hero, '[class*="rowPrice"]').map(vis))].sort(),
    menuPrices: [...new Set(q(hero, '[class*="itemPrice"]').map(vis))].sort(),
    cardPrices: q(board, '[class*="menuRows"] [class*="rowPrice"]').map(vis),
    boardPrices: q(board, '[class*="boardAt"] [class*="boardList"] li b').map(vis),
    addLabel: vis(hero?.querySelector('[class*="addLabel"]') || { textContent: '' }),
    sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    fit: { heroTitle: hero?.style.getPropertyValue('--title-fit') || '', heroAdd: hero?.style.getPropertyValue('--add-fit') || '', addShort: hero?.hasAttribute('data-add-short') || false, longNames: q(hero, '[data-long] [class*="itemName"]').map(el => el.textContent.trim()), heroMenu: hero?.style.getPropertyValue('--menu-fit') || '', board: board?.style.getPropertyValue('--board-fit') || '', boardMenu: board?.style.getPropertyValue('--menu-fit') || '', boardOrder: board?.style.getPropertyValue('--order-fit') || '' },
    problems }
}

async function sweep(M, pw, engine, segs, shots) {
  const browser = await pw[engine].launch()
  const bySeg = Object.fromEntries(Object.entries(M.COUNTRY_PATH_SEGMENTS).map(([c, s]) => [s, c]))
  const enList = JSON.stringify(M.SAMPLE_NAMES.en), EN_NAMES = [...M.SAMPLE_NAMES.en, ...OLD_FULL]
  const one = async seg => {
    const code = bySeg[seg]
    const ctx = await browser.newContext({ viewport: { width: WIDTHS[0], height: 900 }, deviceScaleFactor: shots ? 2 : 1, reducedMotion: 'reduce' }), page = await ctx.newPage()
    try {
      for (let attempt = 0; ; attempt++) {
        try { await page.goto(`${B}/dev/landing-preview?country=${seg}`, { waitUntil: 'load', timeout: 120000 }); break } catch (e) { if (attempt) throw e }
      }
      // a country that is switched off is sent where the live site sends it (resolveCountryAddress → /uk): recorded, not checked
      if (!page.url().includes('/dev/landing-preview')) { (notServed[seg] = page.url().replace(B, '')); return }
      await page.addStyleTag({ content: 'nextjs-portal,[data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}' })
      await page.evaluate(() => document.fonts.ready)
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: w < 500 ? 900 : 1000 })
        await page.waitForSelector('[data-hg-section="hero"][data-phase="end"], [data-hg-section="hero"] [data-phase="end"]', { timeout: 15000 }).catch(() => {})
        // the board's handwriting (Caveat) arrives when the section comes near: bring it in, let the font load and the fit rerun
        await page.evaluate(async () => { document.querySelector('[data-hg-section="chalkboard"]')?.scrollIntoView({ block: 'center' }); await new Promise(r => setTimeout(r, 300)); await document.fonts.ready; await new Promise(r => setTimeout(r, 150)) })
        await page.waitForTimeout(150)
        const r = await page.evaluate(inPage), tag = `${engine} ${seg} ${w}`
        const exp = expectedFor(M, code, r.lang), usesEn = JSON.stringify(M.namesFor(r.lang)) === enList
        ;(evidence[seg] ||= { code, lang: r.lang, dir: r.dir, currency: exp.cur })[`${engine}-${w}`] = { names: r.names, menuPrices: r.menuPrices, rowPrices: r.rowPrices, cardPrices: r.cardPrices, boardPrices: r.boardPrices, fit: r.fit, problems: r.problems }
        if (!POUNDS.has(exp.cur)) check('2 sweep', `${tag}: no £`, !r.text.includes('£'), (r.text.match(/.{0,20}£.{0,20}/g) || []).slice(0, 4))
        check('2 sweep', `${tag}: the truck is "${TRUCK}" in the hero and What it does, no "Bella"`, r.heroText.includes(TRUCK) && r.doesText.includes(TRUCK) && !/Bella/.test(r.text), { hero: r.heroText.includes(TRUCK), does: r.doesText.includes(TRUCK), bella: /Bella/.test(r.text) })
        if (!usesEn) { const hit = EN_NAMES.filter(n => r.text.includes(n)); check('2 sweep', `${tag}: no English sample name`, !hit.length, hit) }
        check('2 sweep', `${tag}: hero names are the ${r.lang} list`, JSON.stringify(r.names.map(norm)) === JSON.stringify([...exp.names].map(norm).sort()), { got: r.names, want: exp.names })
        check('2 sweep', `${tag}: hero menu prices`, JSON.stringify(r.menuPrices.map(norm).sort()) === JSON.stringify(exp.menuPrices), { got: r.menuPrices, want: exp.menuPrices })
        check('2 sweep', `${tag}: hero order-row prices (totals = qty × unit)`, JSON.stringify(r.rowPrices.map(norm).sort()) === JSON.stringify(exp.rowPrices), { got: r.rowPrices, want: exp.rowPrices })
        // totals, read off the page: the "2 ×" rows' digits = 2 × the Margherita menu price's digits (same formatter, same decimals)
        const n = s => Number(digits(s).replace(/\D/g, '')), marg = n(norm(r.addLabel).split('·').pop())
        const twice = r.rowPrices.map(n).filter(v => v === 2 * marg)
        check('2 sweep', `${tag}: a "2 × Margherita" row is exactly twice the Margherita price`, marg > 0 && twice.length > 0, { addLabel: r.addLabel, rows: r.rowPrices })
        check('2 sweep', `${tag}: chalkboard card prices`, JSON.stringify(r.cardPrices.map(norm)) === JSON.stringify(exp.cardPrices), { got: r.cardPrices, want: exp.cardPrices })
        check('2 sweep', `${tag}: chalkboard board prices`, JSON.stringify(r.boardPrices.map(norm)) === JSON.stringify(exp.boardPrices), { got: r.boardPrices, want: exp.boardPrices })
        check('2 sweep', `${tag}: no overflow or unwanted wrap in the hero or the chalkboard`, !r.problems.length, r.problems.slice(0, 6))
        check('2 sweep', `${tag}: no sideways scroll`, !r.sideways, null)
        if (shots) await page.addStyleTag({ content: 'header, [data-landing-header], [class*="landing-header-module"] { visibility: hidden !important }' })   // the sticky header would sit over the element shots
        if (shots) for (const sec of ['hero', 'chalkboard']) {
          const el = page.locator(`[data-hg-section="${sec}"]`).first()
          await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(200)
          await el.screenshot({ path: path.join(OUT, `${seg}-${w}-${engine}-${sec}.png`) })
        }
      }
    } catch (e) { check('2 sweep', `${engine} ${seg}: page loads`, false, String(e).slice(0, 300)) }
    finally { await ctx.close() }
  }
  const queue = [...segs], workers = Array.from({ length: Number(process.env.CONC || 3) }, async () => { while (queue.length) await one(queue.shift()) })
  await Promise.all(workers)
  await browser.close()
}

;(async () => {
  const M = await loadModules()
  staticChecks(M)
  if (!STATIC_ONLY) {
    const pw = require(path.join(REPO, 'node_modules/playwright'))
    const all = process.env.ONLY ? process.env.ONLY.split(',') : Object.values(M.COUNTRY_PATH_SEGMENTS)
    if (!process.env.ONLY) for (const f of fs.readdirSync(OUT)) if (f.endsWith('.png')) fs.unlinkSync(path.join(OUT, f))   // a full run replaces the set; ONLY= overwrites just its own
    await sweep(M, pw, 'chromium', SHOT_PAGES.filter(s => all.includes(s)), true)
    await sweep(M, pw, 'webkit', SHOT_PAGES.filter(s => all.includes(s)), true)
    await sweep(M, pw, 'chromium', all.filter(s => !SHOT_PAGES.includes(s)), false)
  }
  const n = Object.values(results).flat().length
  let out = { when: new Date().toISOString(), passed: n - failed, failed, notServed, results, evidence }
  // ONLY=: merge into the last full run's checks.json (its other countries kept; these countries' results replaced)
  const prev = path.join(OUT, 'checks.json')
  if (process.env.ONLY && fs.existsSync(prev)) {
    const old = JSON.parse(fs.readFileSync(prev, 'utf8')), segs = new Set(process.env.ONLY.split(','))
    const mine = r => { const m = r.name.match(/^(?:chromium|webkit) ([a-z]+):? /); return m && segs.has(m[1]) }
    for (const k of Object.keys(old.results)) old.results[k] = old.results[k].filter(r => k !== '1 static' && !mine(r))
    for (const [k, v] of Object.entries(results)) (old.results[k] ||= []).push(...v)
    Object.assign(old.evidence, evidence); for (const sg of segs) delete old.notServed?.[sg]; Object.assign(old.notServed ||= {}, notServed)
    const all = Object.values(old.results).flat(); old.failed = all.filter(r => !r.ok).length; old.passed = all.length - old.failed
    out = { ...old, merged: [...(old.merged || []), { when: out.when, only: process.env.ONLY }] }
  }
  fs.writeFileSync(prev, JSON.stringify(out, null, 1))
  console.log(`\nlanding-local-1: ${n - failed} passed, ${failed} failed; not served (switched off, redirected): ${Object.keys(notServed).join(', ') || 'none'}`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
