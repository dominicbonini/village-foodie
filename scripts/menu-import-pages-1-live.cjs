#!/usr/bin/env node
// scripts/menu-import-pages-1-live.cjs — menu-import-pages-1 (14 December 2026, docs/menu-import-pages-1-report.md): the BROWSER and
// LIVE half (the swept half is scripts/menu-import-pages-1.cjs). BY HAND, NOT SWEPT — it needs local browsers, the running dev
// server (localhost:3000, never started or restarted here) and the Gemini key the dev server holds. Writes docs/menu-import-pages-1/.
//   node --env-file=.env.local scripts/menu-import-pages-1-live.cjs [--cached] [--no-demo] [--only=A|B|C]
//
// THE TEST TRUCK IS APP TESTER (`app-tester`) — read only (its menu, its dashboard token, kept in memory, never printed). Never
// Pizzeria Gusto, never Pizza Pasta Mondo On Tour or any real truck. The test menu is Dominic's two A4 photos in ~/Downloads
// ("A4 Front Pizza Menu.jpg", "A4 Back Pizza Menu.jpg"); the PDFs are made from them here.
//
// ⚠️ MANAGE IS MOUNTED, NOT OPENED (as scripts/allergen-kitchen-1-live.cjs): Manage refuses without a signed-in owner. The REAL MenuTab
// is bundled and mounted with App Tester's menu as stored; its process-menu call is FORWARDED to the dev server's real route (the real
// client shrink, the real multipart body, the real extraction against App Tester's real menu) and its answer is cached
// (docs/menu-import-pages-1/extractions/*.json) so --cached replays it; commit-menu is answered here and its BODY recorded — nothing
// is written to App Tester.
//   A · Manage › Import menu: the page cards (1, 2, 3 pages, a 4th refused, a 2-page PDF); real extractions (1 page, 2 pages, the
//       2-page PDF, 3 pages with a repeated page); the review against App Tester's menu (left out, new price, Update price →
//       priceUpdates); "page 1, then page 2 later" and "page 1 again with a changed price" (the truck's menu = page 1's
//       extraction, see §A6); a failed upload is SHOWN (Vercel's plain-text 413, no connection).
//   B · the two landing pop-ups on the dev server (live /uk and /dev/landing-preview): the cards at 390 and 1512, the 4th page; one
//       real 2-page demo build (a demo truck — swept by the demo cleanup), its two pages in the bucket, and Admin's view of them.
//   C · 320 px: the page cards and the page line in every language (en-GB + the 59 bases), WebKit and Chromium.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/menu-import-pages-1')
const CACHE = path.join(OUT, 'extractions')
fs.mkdirSync(CACHE, { recursive: true })
const ARGS = process.argv.slice(2)
const CACHED = ARGS.includes('--cached')
const ONLY = (ARGS.find(a => a.startsWith('--only=')) || '').slice(7)
const DEV = process.env.DEV || 'http://localhost:3000'
const LIVE = process.env.LIVE || 'http://hatchgrab.localhost:3000/uk'
const PREVIEW = `${DEV}/dev/landing-preview`
const DL = path.join(os.homedir(), 'Downloads')
const FRONT = path.join(DL, 'A4 Front Pizza Menu.jpg'), BACK = path.join(DL, 'A4 Back Pizza Menu.jpg')

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const MSG = l => JSON.parse(fs.readFileSync(path.join(REPO, `messages/${l}.json`), 'utf8'))
const EN = MSG('en-GB')
const W = k => k.split('.').reduce((a, b) => a?.[b], EN)
const BASES = JSON.parse(fs.readFileSync(path.join(REPO, 'lib/i18n/locales.ts'), 'utf8').match(/LANGUAGE_BASES: readonly AppLocale\[\] = (\[[^\]]*\])/)[1].replace(/'/g, '"'))

async function css() {
  const postcss = require(require.resolve('postcss', { paths: [REPO] }))
  const tw = require(require.resolve('@tailwindcss/postcss', { paths: [REPO] }))
  const src = fs.readFileSync(path.join(REPO, 'app/(app)/globals.css'), 'utf8').replace(/@import "leaflet[^"]*";\n?/, '')
  return (await postcss([tw({ base: REPO })]).process(src, { from: path.join(REPO, 'app/(app)/globals.css') })).css
}
const STUBS = {
  'next/navigation': "export const useRouter = () => ({ push(){}, replace(){}, refresh(){}, back(){}, prefetch(){} }); export const usePathname = () => '/manage'; export const useSearchParams = () => new URLSearchParams(''); export const useParams = () => ({ token: 'harness' }); export const notFound = () => {}; export const redirect = () => {}",
  'next/link': "import React from 'react'; export default function Link(p) { const { href, children, prefetch, replace, scroll, ...rest } = p; return React.createElement('a', { href: typeof href === 'string' ? href : '#', ...rest }, children) }",
  'next/image': "import React from 'react'; export default function Image(p) { const { src, alt, fill, priority, quality, placeholder, blurDataURL, unoptimized, loader, ...rest } = p; return React.createElement('img', { src: typeof src === 'string' ? src : '', alt, ...rest }) }",
}
async function bundle(entrySrc) {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-mip1-'))
  const entry = path.join(dir, 'entry.tsx'); fs.writeFileSync(entry, entrySrc)
  const MANAGE = path.join(REPO, 'app/(app)/manage/[token]/page.tsx')
  const out = await esbuild.build({
    entryPoints: [entry], bundle: true, outdir: dir, format: 'iife', platform: 'browser', write: true,
    jsx: 'automatic', target: 'es2020', logLevel: 'error', alias: { '@': REPO }, nodePaths: [path.join(REPO, 'node_modules')],
    banner: { js: 'window.process = window.process || { env: {} };' }, loader: { '.svg': 'text', '.png': 'empty' },
    define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_SUPABASE_URL': '"http://127.0.0.1:9"', 'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': '"harness"' },
    plugins: [{ name: 'stubs', setup(b) {
      b.onResolve({ filter: /^next\/(navigation|link|image)$/ }, a => ({ path: a.path, namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: STUBS[a.path], loader: 'js', resolveDir: REPO }))
      b.onLoad({ filter: /app\/\(app\)\/manage\/\[token\]\/page\.tsx$/ }, a => (a.path === MANAGE
        ? { contents: fs.readFileSync(MANAGE, 'utf8') + '\nexport { MenuTab }\n', loader: 'tsx', resolveDir: path.dirname(MANAGE) } : undefined))
    } }],
  })
  void out
  return { js: fs.readFileSync(path.join(dir, 'entry.js'), 'utf8'), css: fs.existsSync(path.join(dir, 'entry.css')) ? fs.readFileSync(path.join(dir, 'entry.css'), 'utf8') : '' }
}

/** App Tester as stored — read only. The token stays in memory. */
async function appTester() {
  const { createClient } = require(require.resolve('@supabase/supabase-js', { paths: [REPO] }))
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
  const { data: truck } = await sb.from('trucks').select('id, slug, name, dashboard_token, country, currency').eq('slug', 'app-tester').single()
  if (!truck || truck.slug !== 'app-tester') throw new Error('App Tester not found')
  const { data: cats } = await sb.from('menu_categories').select('id, name, slug, sort_order, prep_secs, batch_size, is_active').eq('truck_id', truck.id).eq('is_active', true).order('sort_order')
  const { data: items } = await sb.from('menu_items_db').select('id, name, description, price, category_id, allergens, dietary_info, allergens_verified, sort_order, is_available, spiciness').eq('truck_id', truck.id).eq('is_active', true).order('sort_order')
  return { sb, truck, cats: cats || [], items: items || [] }
}

const ENTRY = (FIX) => `import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { MenuTab } from '@/app/(app)/manage/[token]/page'
import { CountrySettingsProvider } from '@/components/CountrySettingsProvider'
import { TruckTimeContext } from '@/components/TruckTimeContext'
import { I18nContext } from '@/lib/i18n/use-t'
import { ensureLanguage } from '@/lib/i18n/registry'
import { LEGACY_UK_TIME_SETTINGS } from '@/lib/time-utils'
import { MenuPageCards, useMenuPages } from '@/components/menu/MenuPageCards'
import DemoMenuFiles from '@/components/admin/DemoMenuFiles'
const FIX = ${JSON.stringify(FIX)}
const q = new URLSearchParams(location.search)
const view = q.get('view'), lang = q.get('lang') || 'en-GB'
window.__calls = []; window.__toasts = []
const cats = FIX.cats.map(c => ({ ...c, allow_notes: false, default_stock: null }))
const items = FIX.items.map(i => ({ ...i, subcategory_id: null, stock_count: null, default_stock: null, image_path: null, auto_accept: true }))
const truck = { id: FIX.truck.id, name: FIX.truck.name, slug: FIX.truck.slug, plan: 'pro', country: 'GB', currency: 'GBP', feature_overrides: {},
  allergen_display_mode: 'per_dish', allergen_info_text: null, allergen_info_url: null, allergen_kitchen_extra: [], preorders_enabled: true, time: LEGACY_UK_TIME_SETTINGS }
const api = async (action, body) => { window.__calls.push({ action, body }); if (action === 'get_vans') return { vans: [] }; if (action === 'get_upsell_rules') return { rules: [] }; return { ok: true, success: true, item: body } }
const showToast = (m, kind) => window.__toasts.push({ m, kind: kind || 'ok' })
const noop = () => {}
const settings = { countryCode: 'GB', currency: 'GBP', locale: lang, pricesIncludeTax: true, taxLabel: 'VAT', dateOrder: 'dmy', timeFormat: '24h', weekStart: 'monday', allergenSet: 'uk14', allergenCardOnlyAllowed: true }
function Menu() {
  return <MenuTab truck={truck} categories={cats} items={items} subcategories={[]} token={FIX.token} modifierGroups={[]} modifierOptions={[]} itemModGroups={[]}
    setItemModGroups={noop} api={api} reload={noop} showToast={showToast} allergenWizardOpen={false} onCloseAllergenWizard={noop} onOpenAllergenWizard={noop} canEditAllergens
    onWalkthroughChoice={noop} onVerifySuccess={noop} canSeeCosts />
}
// Three boxes in one page: two pages at the live pop-up's width, then ONE page (the "1 page" line) at the live
// pop-up's width and at the new landing pop-up's width (both measured on the dev server at 320 px and passed in).
let readyCount = 0
function Cards({ n, accent, w, box }) {
  const [files, setFiles] = useState([])
  const api = useMenuPages(files, setFiles)
  useEffect(() => { (async () => {
    const f = async (u, name) => new File([await (await fetch(u)).blob()], name, { type: 'image/jpeg' })
    const all = [await f('/img/front-small.jpg', 'front.jpg'), await f('/img/back-small.jpg', 'back.jpg')]
    await api.addFiles(all.slice(0, n))
    if (++readyCount === 3) window.__ready = true
  })() }, [])
  return <div style={{ width: w + 'px', background: '#fff', padding: 0, marginBottom: 12 }} data-cards-box={box} dir={['ar-AE', 'he-IL', 'ur-PK'].includes(lang) ? 'rtl' : 'ltr'}><MenuPageCards api={api} accent={accent} /></div>
}
function CardsPage() {
  const wl = Number(q.get('w') || 240), wn = Number(q.get('wn') || wl)
  return <div>
    <Cards n={2} accent="landing" w={wl} box="two" />
    <Cards n={1} accent="landing" w={wl} box="one-live" />
    <Cards n={1} accent="new" w={wn} box="one-new" />
  </div>
}
;(async () => {
  if (lang !== 'en-GB') await ensureLanguage(lang)
  document.documentElement.lang = lang.slice(0, 2)
  createRoot(document.getElementById('root')).render(
    <I18nContext.Provider value={{ locale: lang, setLocale() {} }}>
      <CountrySettingsProvider settings={settings}>
        <TruckTimeContext.Provider value={LEGACY_UK_TIME_SETTINGS}>
          {view === 'cards' ? <CardsPage /> : view === 'admin' ? <div className="p-4 text-sm"><table><tbody><tr><td className="px-3 py-2 align-top"><span className="font-bold text-slate-900">{q.get('name')}</span><DemoMenuFiles truckId={q.get('demo')} /></td></tr></tbody></table></div>
            : <div className="min-h-screen bg-slate-50 px-4 py-6 max-w-3xl mx-auto"><Menu /></div>}
        </TruckTimeContext.Provider>
      </CountrySettingsProvider>
    </I18nContext.Provider>)
})()
`

function serve(styles, js, imgDir) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${styles}</style></head><body class="bg-slate-50"><div id="root"></div><script src="/bundle.js"></script></body></html>`
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/bundle.js')) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(js) }
    if (req.url.startsWith('/img/')) { res.writeHead(200, { 'content-type': 'image/jpeg' }); return res.end(fs.readFileSync(path.join(imgDir, path.basename(req.url)))) }
    if (req.url.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{}') }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(html)
  })
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)))
}

/** The two photos and the PDFs made from them (A4 landscape, one photo per page, by Chromium). */
async function testFiles(pw) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-mip1-menus-'))
  const { execFileSync } = require('child_process')
  for (const [src, name] of [[FRONT, 'front-small.jpg'], [BACK, 'back-small.jpg']]) execFileSync('sips', ['-Z', '1400', src, '--out', path.join(dir, name)], { stdio: 'ignore' })
  const b = await pw.chromium.launch(); const p = await b.newPage()
  const img = f => `data:image/jpeg;base64,${fs.readFileSync(path.join(dir, f)).toString('base64')}`
  for (const [name, list] of [['two-page.pdf', ['front-small.jpg', 'back-small.jpg']], ['four-page.pdf', ['front-small.jpg', 'back-small.jpg', 'front-small.jpg', 'back-small.jpg']]]) {
    await p.setContent(`<style>@page{size:A4 landscape;margin:0}body{margin:0}img{width:100%;height:100vh;object-fit:contain;display:block;page-break-after:always}</style>${list.map(f => `<img src="${img(f)}">`).join('')}`)
    await p.pdf({ path: path.join(dir, name), landscape: true, format: 'A4', printBackground: true })
  }
  await b.close()
  return dir
}

;(async () => {
  if (!fs.existsSync(FRONT) || !fs.existsSync(BACK)) { console.error('The two A4 photos are not in ~/Downloads'); process.exit(1) }
  const pw = require(path.join(REPO, 'node_modules/playwright'))
  const AT = await appTester()
  const FIX = { truck: { id: AT.truck.id, name: AT.truck.name, slug: AT.truck.slug }, token: AT.truck.dashboard_token, cats: AT.cats, items: AT.items }
  const imgDir = await testFiles(pw)
  const PDF2 = path.join(imgDir, 'two-page.pdf'), PDF4 = path.join(imgDir, 'four-page.pdf')
  const [styles, built] = await Promise.all([css(), bundle(ENTRY(FIX))])
  const server = await serve(styles + built.css, built.js, imgDir)
  const base = `http://127.0.0.1:${server.address().port}`
  const engines = { chromium: await pw.chromium.launch(), webkit: await pw.webkit.launch() }
  const shot = (page, name, full = false) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: full })
  // An element's picture by clipping the page (an element screenshot waits for "stable", which a pop-up's scroll area never is in WebKit).
  const clipShot = async (loc, file) => {
    const page = loc.page(); const b = await loc.boundingBox()
    if (!b) return page.screenshot({ path: file })
    const vp = page.viewportSize()
    return page.screenshot({ path: file, clip: { x: Math.max(0, b.x), y: Math.max(0, b.y), width: Math.min(b.width, vp.width - Math.max(0, b.x)), height: Math.min(b.height, vp.height - Math.max(0, b.y)) } })
  }
  // A page load retried once: on a machine short of memory a first load can stall past any sane timeout.
  const go = async (page, url, opts) => {
    try { return await page.goto(url, opts) } catch (e) {
      if (!/Timeout/.test(String(e))) throw e
      console.log(`     (load retried: ${url})`)
      return page.goto(url, opts)
    }
  }
  const summary = {}

  // ── the process-menu route: forward (live) or replay (cache); commit-menu recorded ───────────────────────────────────────────
  const cachePath = k => path.join(CACHE, `${k}.json`)
  async function openManage(engine, w, { caseKey = null, rewrite = null, fail = null } = {}) {
    const ctx = await engines[engine].newContext({ viewport: { width: w, height: w > 1000 ? 982 : 844 }, deviceScaleFactor: 2 })
    const page = await ctx.newPage()
    const errors = []; page.on('pageerror', e => errors.push(String(e).slice(0, 200))); page.on('dialog', d => d.dismiss())
    const rec = { process: [], commit: [] }
    await page.route('**/api/manage/process-menu', async r => {
      const body = r.request().postDataBuffer()
      const ct = r.request().headers()['content-type'] || ''
      const files = (body?.toString('latin1').match(/name="file"; filename="[^"]*"/g) || []).map(s => s.slice(23, -1))
      rec.process.push({ bytes: body?.length ?? 0, files })
      if (fail === '413') return r.fulfill({ status: 413, contentType: 'text/plain', body: 'Request Entity Too Large\n\nFUNCTION_PAYLOAD_TOO_LARGE' })
      if (fail === 'network') return r.abort('failed')
      let json
      if (caseKey && (CACHED || ARGS.includes(`--reuse=${caseKey}`)) && fs.existsSync(cachePath(caseKey))) json = JSON.parse(fs.readFileSync(cachePath(caseKey), 'utf8'))
      else if (caseKey && summary[`fetched:${caseKey}`]) json = summary[`fetched:${caseKey}`]
      else {
        const t0 = Date.now()
        const res = await fetch(`${DEV}/api/manage/process-menu`, { method: 'POST', headers: { 'content-type': ct }, body, signal: AbortSignal.timeout(280000) })
        const text = await res.text()
        try { json = JSON.parse(text) } catch { json = { error: text.slice(0, 200), status: res.status } }
        json.__ms = Date.now() - t0; json.__status = res.status
        if (caseKey) { fs.writeFileSync(cachePath(caseKey), JSON.stringify(json, null, 1)); summary[`fetched:${caseKey}`] = json }
      }
      const out = rewrite ? rewrite(json) : json
      return r.fulfill({ status: out.__status && out.__status >= 400 ? out.__status : 200, json: out })
    })
    await page.route('**/api/manage/commit-menu', r => { rec.commit.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ json: { ok: true, inserted: 1, skipped: 0 } }) })
    await go(page, `${base}/?view=menu`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await page.waitForSelector('#root > *', { timeout: 120000 }); await page.waitForTimeout(500)
    return { page, ctx, errors, rec }
  }
  const openUpload = async page => { await page.getByRole('button', { name: W('manageMenu.importMenu') }).first().click(); await page.waitForSelector('text=' + W('manageMenuImport.upload.title')); await page.waitForTimeout(300) }
  // ⚠️ The files are handed in FROM MEMORY (a DataTransfer of in-page Files), not with setInputFiles: Chromium's DevTools never exposes a
  // file-backed upload body to request interception, so a PDF (sent as chosen — only photos are re-encoded) would be forwarded EMPTY.
  // What the app does with the File is the same either way.
  const pick = async (page, files, which = 'first') => {
    const sel = which === 'add' ? '[data-menu-add-page] input[type=file]' : 'input[type=file]'
    const payload = files.map(f => ({ name: path.basename(f), type: /\.pdf$/i.test(f) ? 'application/pdf' : 'image/jpeg', b64: fs.readFileSync(f).toString('base64') }))
    const before = await page.evaluate(() => [...document.querySelectorAll('[data-menu-page]')].length + '|' + (document.querySelector('[data-menu-pages-notice]')?.textContent ?? ''))
    await page.evaluate(({ sel, payload }) => {
      const input = document.querySelector(sel)
      const dt = new DataTransfer()
      for (const p of payload) { const bin = atob(p.b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); dt.items.add(new File([u], p.name, { type: p.type })) }
      input.files = dt.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }, { sel, payload })
    // done when the card count changes, or a notice appears that was not there before (a refusal); a cleared old notice is not "done"
    await page.waitForFunction(({ before }) => {
      const [n0, msg0] = [before.slice(0, before.indexOf('|')), before.slice(before.indexOf('|') + 1)]
      const n = String(document.querySelectorAll('[data-menu-page]').length), msg = document.querySelector('[data-menu-pages-notice]')?.textContent ?? ''
      return n !== n0 || (msg !== '' && msg !== msg0)
    }, { before }, { timeout: 20000 }).catch(() => {})
    await page.waitForTimeout(400)
  }
  const cardState = page => page.evaluate(() => ({
    cards: [...document.querySelectorAll('[data-menu-page]')].map(c => c.textContent.replace('×', '').trim()),
    add: !!document.querySelector('[data-menu-add-page]'),
    line: document.querySelector('[data-menu-pages-line]')?.textContent ?? null,
    notice: document.querySelector('[data-menu-pages-notice]')?.textContent ?? null,
    process: [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Process menu')?.disabled ?? null,
  }))
  const processAndWait = async page => {
    await page.getByRole('button', { name: W('manageMenuImport.upload.process'), exact: true }).click()
    await page.waitForSelector(`text=${W('manageMenuImport.review.title')}`, { timeout: 300000 }).catch(() => {})
    await page.waitForTimeout(600)
  }
  const reviewState = page => page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-import-existing]')].map(r => ({ name: r.querySelector('input')?.value, label: r.querySelector('[data-import-existing-label]')?.textContent, update: !!r.querySelector('[data-import-update-price]') }))
    const headers = [...document.querySelectorAll('h4')].map(h => ({ name: h.textContent, chip: h.parentElement.querySelector('.text-teal-600') ? 'existing' : h.parentElement.querySelector('[data-import-new-category]') ? 'new' : '' }))
    const total = document.querySelectorAll('input[placeholder="Item name"]').length
    const similar = [...document.querySelectorAll('[data-import-similar-label]')].map(l => { const row = l.closest('.flex.items-center.gap-3'); const box = row?.querySelector('button'); return { name: row?.querySelector('input')?.value, label: l.textContent, ticked: !!box?.classList.contains('bg-orange-500') } })
    return { summary: document.querySelector('[data-import-existing-summary]')?.textContent ?? null, rows, total, headers, similar, ready: [...document.querySelectorAll('p')].find(p => /ready to add/.test(p.textContent))?.textContent }
  })

  // ═══ A · MANAGE ══════════════════════════════════════════════════════════════════════════════════════════════════════════
  if (!ONLY || ONLY === 'A') {
    head('A1 · the page cards in Manage (1, 2, 3 pages, a 4th refused, a 2-page PDF)')
    for (const engine of ['chromium', 'webkit']) for (const w of [390, 1512]) {
      const tag = `${engine}-${w}`
      const { page, ctx, errors, rec } = await openManage(engine, w)
      await openUpload(page)
      let s = await cardState(page)
      t(`${tag} step 1: today's drop zone, no cards, "Process menu" disabled`, s.cards.length === 0 && !s.add && s.process === true, s)
      await shot(page, `A1-1-open-${tag}`)
      await pick(page, [FRONT])
      s = await cardState(page)
      t(`${tag} step 2: "Page 1" + "+ Add page" + "${W('demoUpload.fields.onePage')}"; Process enabled`, JSON.stringify(s.cards) === '["Page 1"]' && s.add && s.line === W('demoUpload.fields.onePage') && s.process === false, s)
      await shot(page, `A1-2-one-page-${tag}`)
      await pick(page, [BACK], 'add')
      s = await cardState(page)
      t(`${tag} step 3: "Page 1", "Page 2", "+ Add page", "2 pages"`, JSON.stringify(s.cards) === '["Page 1","Page 2"]' && s.add && s.line === '2 pages', s)
      await shot(page, `A1-3-two-pages-${tag}`)
      await pick(page, [PDF2], 'add')
      s = await cardState(page)
      t(`${tag} a 2-page PDF onto 2 pages → refused: "${W('demoUpload.fields.maxPages')}", still 2 pages`, s.cards.length === 2 && s.notice === W('demoUpload.fields.maxPages'), s)
      await shot(page, `A1-4-fourth-refused-${tag}`)
      await pick(page, [FRONT], 'add')
      s = await cardState(page)
      t(`${tag} a third photo → "Page 3", "+ Add page" gone, "3 pages"`, s.cards.length === 3 && !s.add && s.line === '3 pages', s)
      await shot(page, `A1-5-three-pages-${tag}`)
      // × removes page 2
      await page.locator('[data-menu-page="2"] button').click(); await page.waitForTimeout(300)
      s = await cardState(page)
      t(`${tag} × on Page 2 → 2 pages, "+ Add page" back`, s.cards.length === 2 && s.add && s.line === '2 pages', s)
      // a 2-page PDF alone
      await page.locator('[data-menu-page="1"] button').click(); await page.locator('[data-menu-page="1"] button').click(); await page.waitForTimeout(300)
      await pick(page, [PDF2])
      s = await cardState(page)
      t(`${tag} a 2-page PDF alone → "Page 1", "Page 2" (PDF), "2 pages"`, JSON.stringify(s.cards) === '["PDFPage 1","PDFPage 2"]' && s.line === '2 pages', s)
      await shot(page, `A1-6-pdf-two-pages-${tag}`)
      t(`${tag} no page error`, !errors.length, errors)
      void rec
      await ctx.close()
    }

    head('A2 · real extractions (Chromium 390 calls the dev server; the rest replay)')
    const cases = [
      { key: 'one-page-front', files: [[FRONT]], label: '1 page (the front)' },
      { key: 'two-pages', files: [[FRONT], [BACK]], label: '2 pages (front + back)' },
      { key: 'two-page-pdf', files: [[PDF2]], label: 'the 2-page PDF' },
      { key: 'three-pages-repeat', files: [[PDF2], [FRONT]], label: '3 pages: the 2-page PDF + the front again (a repeated page)' },
      { key: 'one-page-back', files: [[BACK]], label: '1 page (the back)' },
    ]
    for (const c of cases) {
      const { page, ctx, errors, rec } = await openManage('chromium', 390, { caseKey: c.key })
      await openUpload(page)
      await pick(page, c.files[0])
      for (const more of c.files.slice(1)) await pick(page, more, 'add')
      await processAndWait(page)
      const json = summary[`fetched:${c.key}`] ?? JSON.parse(fs.readFileSync(cachePath(c.key), 'utf8'))
      const r = await reviewState(page)
      const sent = rec.process[0]
      t(`${c.label}: sent ${sent?.files.length} file(s), ${(sent?.bytes / 1e6).toFixed(2)} MB (under 4.2 MB); the review opened (${json.items?.length} items, ${json.categories?.length} categories, ${json.__ms ? Math.round(json.__ms / 1000) + ' s' : 'cached'})`,
        sent && sent.bytes < 4_200_000 && !!r.ready && json.items?.length > 0, { sent, json: json.error, ready: r.ready })
      summary[c.key] = { sentBytes: sent?.bytes, files: sent?.files, ms: json.__ms, items: json.items?.length, categories: json.categories, repeats: json.repeats_merged,
        leftOut: r.rows.length, rows: r.rows, headers: r.headers, summary: r.summary, similar: r.similar }
      await shot(page, `A2-${c.key}-review-chromium-390`)
      if (c.key === 'two-pages') {
        // Q2 (15 Dec): the photo's "Napoli" / "Ham & Mushroom" are not App Tester's "Napolitano" / "Ham & Shroom" — kept ticked as new, labelled.
        const want = [['Napoli', 'Similar to Napolitano on your menu'], ['Ham & Mushroom', 'Similar to Ham & Shroom on your menu']]
        t(`2 pages: ${want.map(([n, l]) => `"${n}" stays ticked as new, labelled "${l}"`).join('; ')}; no left-out row is labelled`,
          want.every(([n, l]) => r.similar.some(x => x.name === n && x.label === l && x.ticked)) && !r.similar.some(x => r.rows.some(y => y.name === x.name)), r.similar)
        const row = page.locator('[data-import-similar-label]').first()
        await row.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await shot(page, 'A2-two-pages-similar-chromium-390')
        console.log('     similar labels (2 pages):', JSON.stringify(r.similar.map(x => `${x.name} → ${x.label.replace(/^Similar to | on your menu$/g, '')}`)))
      }
      t(`${c.label}: no page error`, !errors.length, errors)
      await ctx.close()
    }
    const S = summary
    const names = k => (JSON.parse(fs.readFileSync(cachePath(k), 'utf8')).items || []).map(i => `${i.category}/${i.name}`)
    const dupes = list => list.filter((x, i) => list.findIndex(y => y.toLowerCase() === x.toLowerCase()) !== i)
    t('3 pages with the front twice: no dish twice under one category', dupes(names('three-pages-repeat')).length === 0, dupes(names('three-pages-repeat')))
    t('two pages read together: categories from both pages, none twice (case/space)', new Set((S['two-pages'].categories || []).map(c => c.toLowerCase().trim())).size === (S['two-pages'].categories || []).length, S['two-pages'].categories)
    console.log('     two pages:', JSON.stringify(S['two-pages'].categories), '·', S['two-pages'].items, 'items; the PDF:', S['two-page-pdf'].items, 'items; 3 pages:', S['three-pages-repeat'].items, 'items, repeats merged', S['three-pages-repeat'].repeats)
    t('against App Tester\'s menu: some dishes left out ("Already on your menu"), and the summary line says how many', S['one-page-front'].leftOut + S['one-page-back'].leftOut > 0 && /Already on your menu\s*·\s*\d+ items? left out\s*·\s*Hide/.test(S['one-page-back'].summary || S['one-page-front'].summary || ''), [S['one-page-front'].summary, S['one-page-back'].summary])
    console.log('     left out (front):', JSON.stringify(S['one-page-front'].rows.map(r => `${r.name}: ${r.label}`)))
    console.log('     left out (back):', JSON.stringify(S['one-page-back'].rows.map(r => `${r.name}: ${r.label}`)))
    console.log('     categories (back):', JSON.stringify(S['one-page-back'].headers))

    head('A3 · the review in both engines and widths (replayed): Show/Hide, new price, Update price → priceUpdates')
    for (const engine of ['chromium', 'webkit']) for (const w of [390, 1512]) {
      const tag = `${engine}-${w}`
      const { page, ctx, errors, rec } = await openManage(engine, w, { caseKey: 'one-page-back' })
      await openUpload(page); await pick(page, [BACK]); await processAndWait(page)
      let r = await reviewState(page)
      const priced = r.rows.find(x => x.update)
      t(`${tag} left-out rows labelled "Already on your menu"; a changed price reads "· new price £…" with "Update price"`, r.rows.length > 0 && r.rows.every(x => x.label?.startsWith('Already on your menu')) && (!priced || /· new price £\d/.test(priced.label)), r.rows)
      await page.locator('[data-import-existing-summary]').scrollIntoViewIfNeeded(); await shot(page, `A3-review-left-out-${tag}`)
      if (priced) {
        const row = page.locator('[data-import-existing]', { has: page.locator('[data-import-update-price]') }).first()
        await row.scrollIntoViewIfNeeded(); await shot(page, `A3-review-new-price-${tag}`)
        await row.locator('[data-import-update-price]').check()
      }
      await page.locator('[data-import-existing-summary] button').click(); await page.waitForTimeout(300)
      const hidden = await page.locator('[data-import-existing]').count()
      t(`${tag} "Hide" hides the left-out rows (0 shown), "Show" brings them back`, hidden === 0 && (await page.locator('[data-import-existing-summary] button').textContent()) === 'Show')
      await page.locator('[data-import-existing-summary]').scrollIntoViewIfNeeded(); await shot(page, `A3-review-hidden-${tag}`)
      await page.locator('[data-import-existing-summary] button').click(); await page.waitForTimeout(300)
      // walk to the commit
      for (let i = 0; i < 14 && !rec.commit.length; i++) {
        let clicked = false
        for (const label of [W('manageMenuImport.kitchen.saveAdd'), W('manageMenuImport.allergens.skip'), W('manageMenuImport.continue'), W('manageMenuImport.next')]) {
          const btn = page.locator('button:visible', { hasText: label }).last()
          if (await btn.count()) { await btn.click({ timeout: 5000 }).catch(() => {}); clicked = true; break }
        }
        if (!clicked) break
        await page.waitForTimeout(900)
      }
      const body = rec.commit[0]
      if (engine === 'chromium' && w === 390) summary.commitBody = body && { items: body.items?.length, skipped: body.items?.filter(i => i._skip).length, priceUpdates: body.priceUpdates, categories: body.categories }
      t(`${tag} the commit: left-out dishes go as _skip (never a copy); the ticked "Update price" goes as priceUpdates (id + new price)`, !!body && (body.items || []).filter(i => i._existing).every(i => i._skip) && (!priced || (body.priceUpdates?.length === 1 && typeof body.priceUpdates[0].id === 'string')), body && { priceUpdates: body.priceUpdates, existing: body.items?.filter(i => i._existing).map(i => [i.name, i._skip]) })
      t(`${tag} no page error`, !errors.length, errors)
      await ctx.close()
    }

    head('A6 · page 1 now, page 2 later — and page 1 again with a changed price')
    {
      // The truck's menu after page 1 = page 1's extraction committed as it came (ids made up here); categories the same.
      const front = JSON.parse(fs.readFileSync(cachePath('one-page-front'), 'utf8'))
      const back = JSON.parse(fs.readFileSync(cachePath('one-page-back'), 'utf8'))
      const kit = require('./_render-kit.cjs')({ cacheTag: 'menu-import-pages-1-live' })
      const M = await kit.bundle('mip1live', "export { canonicaliseCategories, mergeRepeatedDishes, findExistingDish } from '@/lib/menu-match'")
      const page1Menu = front.items.map((it, i) => ({ id: `p1-${i}`, name: it.name, category: it.category, price: it.price }))
      const page1Cats = [...new Set(front.items.map(i => i.category))]
      const asIfAfterPage1 = ext => { const c = M.canonicaliseCategories({ categories: ext.categories, items: ext.items }, page1Cats); return { ...ext, ...c, existing_categories: page1Cats, existing_items: page1Menu } }
      const changed = JSON.parse(JSON.stringify(page1Menu)); const tira = changed.find(i => /tiramisu/i.test(i.name)) || changed[0]; tira.price = 5.5
      const runs = [['page2-later', back, asIfAfterPage1(back)], ['page1-again-changed-price', front, { ...asIfAfterPage1(front), existing_items: changed }]]
      for (const [key, , rewritten] of runs) for (const engine of ['chromium', 'webkit']) for (const w of [390, 1512]) {
        const tag = `${engine}-${w}`
        const { page, ctx, errors } = await openManage(engine, w, { caseKey: key === 'page2-later' ? 'one-page-back' : 'one-page-front', rewrite: () => rewritten })
        await openUpload(page); await pick(page, [key === 'page2-later' ? BACK : FRONT]); await processAndWait(page)
        const r = await reviewState(page)
        if (engine === 'chromium' && w === 390) summary[key] = r
        if (key === 'page2-later') {
          const shared = back.items.filter(b => M.findExistingDish(b, page1Menu)).map(b => b.name)
          t(`${tag} page 2 after page 1: left out exactly the dishes page 1 already added (${shared.length}: ${shared.join(', ') || 'none'}); categories page 1 made are "existing", the rest "new"`,
            r.rows.length === shared.length && r.headers.every(h => (page1Cats.includes(h.name) ? h.chip === 'existing' : h.chip === 'new')), { rows: r.rows, headers: r.headers, shared })
        } else {
          t(`${tag} page 1 again: every row left out (${r.rows.length} of ${r.total} — the split variants of a dish on the menu too); only ${tira.name} (now £5.50 on the truck) reads "new price £${Number(front.items.find(i => i.name === tira.name)?.price).toFixed(2)}" with "Update price"`,
            r.rows.length === r.total && r.total >= front.items.length && r.rows.filter(x => x.update).length === 1 && r.rows.find(x => x.update)?.name === tira.name, { n: r.rows.length, of: r.total, upd: r.rows.filter(x => x.update), notLeft: r.rows.length })
        }
        await page.locator('[data-import-existing-summary], h4').first().scrollIntoViewIfNeeded().catch(() => {})
        await shot(page, `A6-${key}-${tag}`)
        if (key !== 'page2-later') { const row = page.locator('[data-import-existing]', { has: page.locator('[data-import-update-price]') }).first(); if (await row.count()) { await row.scrollIntoViewIfNeeded(); await shot(page, `A6-${key}-price-row-${tag}`) } }
        t(`${tag} no page error`, !errors.length, errors)
        await ctx.close()
      }
    }

    head('A7 · a failed upload is shown, not swallowed (the second-import bug)')
    for (const engine of ['chromium', 'webkit']) for (const w of [390, 1512]) for (const failKind of ['413', 'network']) {
      const tag = `${engine}-${w}`
      const { page, ctx, errors } = await openManage(engine, w, { fail: failKind })
      await openUpload(page); await pick(page, [BACK])
      await page.getByRole('button', { name: W('manageMenuImport.upload.process'), exact: true }).click(); await page.waitForTimeout(1500)
      const msg = await page.locator('[data-import-error]').textContent().catch(() => null)
      const want = failKind === '413' ? W('errorsOnboarding.file_too_big').replace('{mb}', '4') : W('demoUpload.error.serverUnreachable')
      t(`${tag} ${failKind === '413' ? "Vercel's plain-text 413" : 'no connection'} → back on the upload step WITH "${want.slice(0, 50)}…", the page kept`, msg === want && (await cardState(page)).cards.length === 1, { msg })
      if (failKind === '413') await shot(page, `A7-error-413-${tag}`)
      t(`${tag} no page error`, !errors.length, errors)
      await ctx.close()
    }
  }

  // ═══ B · THE LANDING POP-UPS ═════════════════════════════════════════════════════════════════════════════════════════════
  if (!ONLY || ONLY === 'B') {
    head('B1 · both landing pop-ups: the cards at 390 and 1512, both engines')
    for (const engine of ['chromium', 'webkit']) for (const w of [390, 1512]) {
      const tag = `${engine}-${w}`
      const ctx = await engines[engine].newContext({ viewport: { width: w, height: w > 1000 ? 982 : 844 }, deviceScaleFactor: 2 })
      // live pop-up
      {
        const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e).slice(0, 200)))
        await go(page, LIVE, { waitUntil: 'load', timeout: 240000 })
        await page.click('#hero-cta', { timeout: 120000 }); await page.waitForSelector('.hg-demo-modal [role=dialog]', { timeout: 30000 }); await page.waitForTimeout(400)
        await page.locator('.hg-demo-modal input[type=file]').first().setInputFiles([FRONT]); await page.waitForTimeout(1800)
        let s = await cardState(page)
        t(`${tag} live pop-up: one photo → "Page 1", "+ Add page", the one-page line`, JSON.stringify(s.cards) === '["Page 1"]' && s.add && s.line === W('demoUpload.fields.onePage'), s)
        await clipShot(page.locator('.hg-demo-modal [role=dialog]'), path.join(OUT, `B1-live-one-page-${tag}.png`))
        await page.locator('[data-menu-add-page] input').setInputFiles([BACK]); await page.waitForTimeout(1800)
        await page.locator('[data-menu-add-page] input').setInputFiles([PDF2]); await page.waitForTimeout(1200)
        s = await cardState(page)
        t(`${tag} live pop-up: 2 pages, then a 2-page PDF refused with "Up to 3 pages"`, s.cards.length === 2 && s.notice === 'Up to 3 pages', s)
        await clipShot(page.locator('.hg-demo-modal [role=dialog]'), path.join(OUT, `B1-live-two-pages-${tag}.png`))
        await page.screenshot({ path: path.join(OUT, `B1-live-viewport-${tag}.png`) })
        t(`${tag} live pop-up: no page error`, !errors.length, errors)
        await page.close()
      }
      // the new landing's pop-up
      {
        const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e).slice(0, 200)))
        await go(page, PREVIEW, { waitUntil: 'load', timeout: 240000 })
        await page.addStyleTag({ content: '[data-dev-toolbar]{display:none!important}' }) // the dev-only preview panel would sit over the pop-up in the pictures
        await page.locator('[data-landing-header] [data-landing-cta]').locator('visible=true').first().click({ timeout: 120000 })
        await page.waitForSelector('[data-upload-popup] [role=dialog]', { timeout: 30000 }); await page.waitForTimeout(400)
        await page.locator('[data-upload-popup] input[type=file]').first().setInputFiles([FRONT]); await page.waitForTimeout(1800)
        let s = await cardState(page)
        t(`${tag} new pop-up: one photo → "Page 1", "+ Add page", the one-page line; Build enabled`, JSON.stringify(s.cards) === '["Page 1"]' && s.add && s.line === W('demoUpload.fields.onePage') && await page.locator('[data-upload-build]').isEnabled(), s)
        await clipShot(page.locator('[data-upload-popup] [role=dialog]'), path.join(OUT, `B1-new-one-page-${tag}.png`))
        await page.locator('[data-menu-add-page] input').setInputFiles([BACK, FRONT]); await page.waitForTimeout(2500)
        s = await cardState(page)
        t(`${tag} new pop-up: two more at once → 3 pages, "+ Add page" gone, "3 pages"`, s.cards.length === 3 && !s.add && s.line === '3 pages', s)
        await clipShot(page.locator('[data-upload-popup] [role=dialog]'), path.join(OUT, `B1-new-three-pages-${tag}.png`))
        t(`${tag} new pop-up: no page error`, !errors.length, errors)
        await page.close()
      }
      await ctx.close()
    }

    if (!ARGS.includes('--no-demo')) {
      head('B2 · one real 2-page demo build from the live pop-up; both pages in the bucket; Admin\'s view')
      const ctx = await engines.chromium.newContext({ viewport: { width: 1512, height: 982 } })
      const page = await ctx.newPage()
      let demoReq = null
      // Chromium's DevTools does not expose a multipart body built from Files, so the request is only COUNTED here; the pages are counted in the bucket.
      let demoPosts = 0
      page.on('request', r => { if (r.url().endsWith('/api/demo') && r.method() === 'POST') { demoPosts++; demoReq = { posts: demoPosts } } })
      await go(page, LIVE, { waitUntil: 'load', timeout: 240000 })
      await page.click('#hero-cta', { timeout: 120000 }); await page.waitForSelector('.hg-demo-modal [role=dialog]', { timeout: 30000 })
      await page.locator('.hg-demo-modal input[type=file]').first().setInputFiles([FRONT]); await page.waitForTimeout(1800)
      await page.locator('[data-menu-add-page] input').setInputFiles([BACK]); await page.waitForTimeout(1800)
      const t0 = Date.now()
      await page.locator('.hg-demo-modal button:has-text("Build my demo")').click()
      await page.waitForURL(/\/try\//, { timeout: 300000 }).catch(() => {})
      const slug = (page.url().match(/\/try\/([^/?#]+)/) || [])[1]
      summary.demo = { ms: Date.now() - t0, request: demoReq, slug }
      t(`the build was ONE request to /api/demo and reached the walkthrough (${Math.round((Date.now() - t0) / 1000)} s)`, demoReq?.posts === 1 && !!slug, summary.demo)
      if (slug) {
        await page.waitForTimeout(2500); await page.screenshot({ path: path.join(OUT, 'B2-demo-walkthrough-chromium-1512.png') })
        const { data: tr } = await AT.sb.from('trucks').select('id').eq('slug', slug).single()
        const id = tr?.id
        const { data: files } = await AT.sb.storage.from('demo-menus').list(id, { limit: 100, sortBy: { column: 'name', order: 'asc' } })
        const { data: sess } = await AT.sb.from('demo_sessions').select('extraction, extraction_source').eq('truck_id', id).single()
        const { data: ev } = await AT.sb.from('demo_events').select('event').eq('demo_id', id)
        summary.demo.truckId = id; summary.demo.files = (files || []).map(f => f.name); summary.demo.extraction = { items: sess?.extraction?.items?.length, categories: sess?.extraction?.categories, source: sess?.extraction_source, existing_items: sess?.extraction?.existing_items }
        summary.demo.events = (ev || []).map(e => e.event)
        t(`both pages are in demo-menus/${id}/ (page-1-…, page-2-…)`, (files || []).length === 2 && /page-1-/.test(files[0].name) && /page-2-/.test(files[1].name), summary.demo.files)
        t(`the stored extraction is the merged menu (${sess?.extraction?.items?.length} items over ${sess?.extraction?.categories?.length} categories, from both pages), no existing_items carried`, sess?.extraction?.items?.length > 20 && sess?.extraction?.existing_items === undefined, summary.demo.extraction)
        t('one build counted once: one build_ok, no second build_started for this demo', (ev || []).filter(e => e.event === 'build_ok').length === 1, summary.demo.events)
        // Admin › Trucks' "Menu files" (mounted; the listing is the real one, the signed link stubbed)
        const apage = await ctx.newPage()
        await apage.route('**/api/admin/demos?files_of=*', r => r.fulfill({ json: { files: (files || []).map(f => ({ path: `${id}/${f.name}`, name: f.name.replace(/^\d+-/, '').replace(/^page-(\d+)-/, 'Page $1 · '), size: f.metadata?.size ?? null })) } }))
        await go(apage, `${base}/?view=admin&demo=${encodeURIComponent(id)}&name=${encodeURIComponent('Demo Kitchen')}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
        await apage.waitForSelector('[data-demo-menu-files]'); await apage.locator('[data-demo-menu-files] button').first().click(); await apage.waitForTimeout(600)
        const listed = await apage.locator('[data-demo-menu-files] button.text-orange-700').allTextContents()
        t(`Admin › Trucks lists both pages, each with view and download: ${JSON.stringify(listed)}`, listed.length === 2 && /^Page 1 · /.test(listed[0]) && /^Page 2 · /.test(listed[1]))
        await clipShot(apage.locator('[data-demo-menu-files]'), path.join(OUT, 'B2-admin-trucks-menu-files-chromium.png'))
        await apage.close()
      }
      await ctx.close()
    }
  }

  // ═══ C · 320 px IN EVERY LANGUAGE ═════════════════════════════════════════════════════════════════════════════════════════
  if (!ONLY || ONLY === 'C') {
    head('C · 320 px: the cards and the page line in every language (the live pop-up\'s form width), WebKit and Chromium')
    // the live pop-up's form width at 320 (measured on the dev server)
    const lineRows = () => { const l = document.querySelector('[data-menu-pages-line]'); if (!l) return null; const lh = parseFloat(getComputedStyle(l).lineHeight) || 17; return Math.round(l.getBoundingClientRect().height / lh) }
    let width = 240, widthNew = 240
    {
      const ctx = await engines.chromium.newContext({ viewport: { width: 320, height: 700 } }); const page = await ctx.newPage()
      await go(page, LIVE, { waitUntil: 'load', timeout: 240000 }); await page.click('#hero-cta', { timeout: 120000 }); await page.waitForSelector('.hg-demo-modal [role=dialog]')
      await page.locator('.hg-demo-modal input[type=file]').first().setInputFiles([FRONT]); await page.waitForTimeout(1500)
      width = Math.floor(await page.locator('[data-menu-pages]').evaluate(e => e.getBoundingClientRect().width))
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
      const rows = await page.evaluate(lineRows)
      summary.c320live = { width, overflow, onePageRows: rows }
      t(`the live pop-up at 320: the cards area is ${width} px wide, no sideways scroll; the one-page line on ${rows} row(s) in English`, width > 200 && !overflow, summary.c320live)
      await clipShot(page.locator('.hg-demo-modal [role=dialog]'), path.join(OUT, 'C-live-popup-320-chromium.png'))
      await page.close()
      const p2 = await ctx.newPage()
      await go(p2, PREVIEW, { waitUntil: 'load', timeout: 240000 })
      await p2.addStyleTag({ content: '[data-dev-toolbar]{display:none!important}' })
      await p2.locator('[data-landing-header] [data-landing-cta]').locator('visible=true').first().click({ timeout: 120000 })
      await p2.waitForSelector('[data-upload-popup] [role=dialog]', { timeout: 30000 }); await p2.waitForTimeout(400)
      await p2.locator('[data-upload-popup] input[type=file]').first().setInputFiles([FRONT]); await p2.waitForTimeout(1800)
      widthNew = Math.floor(await p2.locator('[data-menu-pages]').evaluate(e => e.getBoundingClientRect().width))
      const overflowNew = await p2.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
      const rowsNew = await p2.evaluate(lineRows)
      summary.c320new = { width: widthNew, overflow: overflowNew, onePageRows: rowsNew }
      t(`the new landing pop-up at 320: the cards area is ${widthNew} px wide, no sideways scroll; the one-page line on ${rowsNew} row(s) in English`, widthNew > 200 && !overflowNew, summary.c320new)
      await clipShot(p2.locator('[data-upload-popup] [role=dialog]'), path.join(OUT, 'C-new-popup-320-chromium.png'))
      await ctx.close()
    }
    for (const engine of ['chromium', 'webkit']) {
      const ctx = await engines[engine].newContext({ viewport: { width: 320, height: 700 }, deviceScaleFactor: 2 })
      const bad = [], lines = {}
      for (const lang of ['en-GB', ...BASES]) {
        const page = await ctx.newPage()
        await go(page, `${base}/?view=cards&lang=${lang}&w=${width}&wn=${widthNew}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
        await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 }).catch(() => {})
        await page.waitForTimeout(150)
        const m = await page.evaluate(() => Object.fromEntries(['two', 'one-live', 'one-new'].map(id => {
          const box = document.querySelector(`[data-cards-box="${id}"]`), line = box.querySelector('[data-menu-pages-line]'), add = box.querySelector('[data-menu-add-page]')
          const lh = line ? parseFloat(getComputedStyle(line).lineHeight) || 17 : 17
          return [id, { cards: box.querySelectorAll('[data-menu-page]').length, over: box.scrollWidth > box.clientWidth + 1, rows: line ? Math.round(line.getBoundingClientRect().height / lh) : 0, lineOver: line ? line.scrollWidth > line.clientWidth + 1 : false, addOver: add ? add.scrollWidth > add.clientWidth + 1 || add.scrollHeight > add.clientHeight + 1 : false, oneRow: new Set([...box.querySelectorAll('[data-menu-page],[data-menu-add-page]')].map(e => Math.round(e.getBoundingClientRect().top))).size === 1, line: line?.textContent }]
        })))
        lines[lang] = m
        const ok = m.two.cards === 2 && m['one-live'].cards === 1 && m['one-new'].cards === 1 && ['two', 'one-live', 'one-new'].every(k => !m[k].over && !m[k].addOver && !m[k].lineOver && m[k].oneRow && m[k].rows <= 1)
        if (!ok) bad.push({ lang, ...m })
        if (['en-GB', 'de-DE', 'ka-GE', 'ta-LK', 'ar-AE', 'ja-JP'].includes(lang)) await clipShot(page.locator('#root > div'), path.join(OUT, `C-cards-320-${lang}-${engine}.png`))
        await page.close()
      }
      const rowsOf = k => Object.entries(lines).filter(([, m]) => m[k].rows > 1).map(([l, m]) => `${l}:${m[k].rows}`)
      summary[`c320-${engine}`] = { width, widthNew, twoPagesWraps: rowsOf('two'), onePageLiveWraps: rowsOf('one-live'), onePageNewWraps: rowsOf('one-new') }
      t(`${engine}: all 60 languages — the right cards on ONE row, "+ Add page" inside its card, the page line on ONE row, nothing wider than the pop-up (live ${width} px, new ${widthNew} px)`, bad.length === 0, bad.slice(0, 4))
      for (const [k, label] of [['two', '"{n} pages"'], ['one-live', '"1 page" (live pop-up)'], ['one-new', '"1 page" (new pop-up)']]) {
        const w = rowsOf(k)
        console.log(`     ${engine}: ${label} on one row in ${60 - w.length} of 60; wrapped: ${w.join(' ') || 'none'}`)
      }
      await ctx.close()
    }
  }

  fs.writeFileSync(path.join(OUT, `summary${ONLY ? '-' + ONLY : ''}.json`), JSON.stringify(Object.fromEntries(Object.entries(summary).filter(([k]) => !k.startsWith('fetched:'))), null, 1))
  for (const b of Object.values(engines)) await b.close()
  server.close()
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
