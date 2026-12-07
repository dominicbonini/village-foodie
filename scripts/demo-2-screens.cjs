#!/usr/bin/env node
// scripts/demo-2-screens.cjs — demo-2 (30 October 2026, docs/demo-2-report.md): the new demo in a real browser, FIXTURE
// DATA ONLY, in WebKit and Chromium at 390 and 1512.
// ⛔ demo-kitchen-3 (7 December 2026, docs/demo-kitchen-3-report.md): REWRITTEN for the REAL operator DASHBOARD (step 2 is the dashboard
// now — components/demo/DemoBoard.tsx; demo-kitchen-2 mounted the kitchen screen) and the slim demo strip on phones. The shots: the
// order page with the slim strip (390); the dashboard with the guide, the order Ready with step 3 — and, for the open decision, the same
// with an order that needs confirming (Confirm, then Ready); the slim strip at 320 in EVERY language; Admin › Demos and Admin › Trucks
// (fed the REAL payloads when HG_DK3_DATA points at a read-only export, emails masked) — written to docs/demo-kitchen-3/. ⚠️ The walkthrough's token lookup happens on the SERVER against the
// database (lib/demo-kitchen-token), which a browser fixture cannot answer, so the walkthrough and the kitchen page are the
// REAL components BUNDLED here (as Admin › Demos always was) and served at the dev server's own address
// (/try/demo-shot, /try/demo-shot/kitchen); the customer order page is the dev server's real page. No test hook was added
// to the product. Every /api call is answered from fixtures; nothing reaches a database or the network.
//   1 · start the ONE dev server:  npm run dev   (http://hatchgrab.localhost:3000)
//   2 · node scripts/demo-2-screens.cjs
//
// The REAL pages are opened on the dev server — the landing page's upload modal, the demo order page and the walkthrough
// (/try/<slug>) — and EVERY /api request is answered here from fixtures: a sample pizza truck "demo-shot" in GB, its
// live event, its slots, and the walkthrough's orders. Any other /api call, and anything that would leave the machine
// (Supabase, Stripe, PostHog), is aborted — nothing reaches a database or the network. Admin › Demos sits behind an
// admin session, so the REAL tab (components/admin/DemosTab.tsx) is bundled for the browser and fed a fixture answer,
// as scripts/comparison-features-1-screens.cjs does for Pricing check.
// Writes docs/demo-2/<engine>-<shot>-<width>.png, and FAILS if a page scrolls sideways, logs an error, or a shot's
// marker is missing.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS script, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const os = require('os'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/demo-kitchen-3')
const BASE = process.env.HG_DEV_URL || 'http://hatchgrab.localhost:3000'
const SLUG = 'demo-shot'
const KEY = '11111111-2222-4333-8444-555555555555'
const DTOKEN = 'demo-shot-token-0000000000000000'   // the fixture demo's dashboard token (a demo-, never a real truck's)

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${JSON.stringify(detail).slice(0, 600)}` : '')) } }

// ── fixtures ──
const london = (d, opts) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...opts }).format(d)
const now = new Date()
const ymd = london(now, { year: 'numeric', month: '2-digit', day: '2-digit' }).split('/').reverse().join('-')
const hm = d => london(d, { hour: '2-digit', minute: '2-digit', hour12: false })
const startD = new Date(now.getTime() - 30 * 60_000), endD = new Date(now.getTime() + 3 * 3600_000)
const START = `${hm(startD)}:00`, END = hm(endD) < hm(startD) ? '23:59:00' : `${hm(endD)}:00`
const TIME = { timeZone: 'Europe/London', locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
const slotTimes = []
for (let m = 15; m <= 150; m += 5) { const d = new Date(now.getTime() + m * 60_000); const s = hm(d); if (s > hm(now)) slotTimes.push(`${s}:00`) }
const EVENT = { id: 'ev-shot', date: ymd.split('-').reverse().join('/'), date_iso: ymd, date_friendly: 'Today', start_time: START, end_time: END,
  venue_name: 'Market Square', village: 'Royston', postcode: 'SG8 7AA', notes: '', status: 'open', collection_interval_mins: 5, opened_at: now.toISOString() }
const ITEMS = [
  ['Margherita', 'Tomato, mozzarella, basil', 9.5, 'Pizza'], ['Pepperoni', 'Tomato, mozzarella, pepperoni', 11, 'Pizza'],
  ['Nduja & Honey', 'Spicy nduja, hot honey, mozzarella', 12, 'Pizza'], ['Garlic Bread', 'With rosemary salt', 4.5, 'Sides'],
  ['San Pellegrino', 'Lemon or blood orange', 2.5, 'Drinks'],
].map(([name, description, price, category]) => ({ name, description, price, category, available: true, stock_remaining: null, allergens: [], dietary: [], spiciness: null, modifierGroups: [] }))
const MENU = {
  truck: { id: 'demo-shot-truck', name: 'Demo Kitchen (shot01)', money: { currency: 'GBP', locale: 'en-GB' }, time: TIME,
    phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, logo: null, mode: 'village', venue_name: null, time_selection_enabled: true,
    paused: false, pauseReason: null, extra_wait_mins: 0, plan: 'demo', preordering_on: true, pay_at_hatch_on: true, allergen_info_url: null, allergen_info_text: null,
    allergen_display_mode: 'both', preorder_open_rule: null, ordering_available: true, card_payments_ready: false, allergensVerified: true },
  menu: { categories: ['Pizza', 'Sides', 'Drinks'].map((n, i) => ({ id: `cat-${i}`, name: n, prep_secs: i === 0 ? 300 : 0, batch_size: i === 0 ? 4 : null, allowNotes: false, modifierGroups: [], subcategories: [] })),
    items: ITEMS, upsell_rules: [], bundles: [] },
}
const SLOTS = { slots: slotTimes.map(c => ({ collection_time: c, available: true, remaining: 4, is_past: false, too_soon: false, is_grace: false })),
  queueByCat: {}, catConfigs: {}, tz: 'Europe/London', queryDate: ymd, capacityInputs: null }
const ORDER = (status) => ({ orderKey: KEY, number: '1', name: 'Alex', slot: slotTimes[3] ?? slotTimes[0] ?? '12:30:00', status,
  items: [{ name: 'Margherita', quantity: 1 }, { name: 'Garlic Bread', quantity: 1 }], deals: [], createdAt: now.toISOString() })

// ── demo-kitchen-3: the REAL dashboard's own API, answered from the same fixture order ──
const DASH_TRUCK = { id: 'demo-shot-truck', name: 'Demo Kitchen (shot01)', slug: SLUG, dashboard_token: DTOKEN, country: 'GB', currency: 'GBP', money: { currency: 'GBP', locale: 'en-GB' }, time: TIME,
  mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true, show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo',
  display_mode: 'grid', keep_screen_on: false, plan: 'demo', trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: 'Europe/London',
  phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' } }
const DASH_EVENT = { id: EVENT.id, truck_id: 'demo-shot-truck', event_date: ymd, venue_name: 'Market Square', venue_address: null, address: null, town: 'Royston', postcode: 'SG8 7AA',
  start_time: START, end_time: END, status: 'open', auto_open: false, auto_close: false, opened_at: now.toISOString(), closed_at: null, confirmed_at: now.toISOString(),
  customer_note: null, notes: null, source: null, van_id: 'van-shot', collection_interval_mins: 5, paused_until: null, extra_wait_mins: 0, order_ready_override: false }
const DASH_ORDER = status => ({ id: '1', order_key: KEY, customer_name: 'Alex', customer_phone: null, customer_email: null, slot: ORDER('x').slot, event_date: ymd, event_id: EVENT.id, van_id: 'van-shot',
  status, currency: 'GBP', country: 'GB', items: [{ name: 'Margherita', quantity: 1, unit_price: 9.5 }, { name: 'Garlic Bread', quantity: 1, unit_price: 4.5 }], deals: [], total: 14, total_minor: 1400,
  notes: null, paid_at: null, collected_at: null, created_at: now.toISOString(), placed_at: now.toISOString(), payment_status: null, amount_paid: null, buzzer_number: null })
const DASH = state => ({ truck: DASH_TRUCK, orders: state.order ? [DASH_ORDER(state.order)] : [], slots: [], payments: {}, heldAuthorisations: [], paymentFailures: [],
  effectiveOrderReady: false, vanOrderReadyDefault: false, vanShowCookingStep: false, catConfigs: {}, activeVanCount: 1, vanBuzzerCount: null, requiresPin: false, userRole: 'owner',
  demo: { extraction_source: 'upload', expires_at: null, discovery_truck_id: null, public_ref: null, first_opened_at: null } })

/** Answers every /api call from fixtures; aborts anything that would leave the machine. Serves the BUNDLED walkthrough pages. */
async function wire(page, state, pages) {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', async route => {
    const req = route.request()
    const u = new URL(req.url())
    const local = u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1'
    if (!local) return route.abort()
    if (u.hostname.startsWith('supabase.')) return route.abort()
    if (u.pathname === `/try/${SLUG}`) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pages.walk })
    if (u.pathname === `/try/${SLUG}/dashboard`) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pages.board })
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/events') return json({ truck_slug: SLUG, truck_name: MENU.truck.name, events: [EVENT], next_event: EVENT, time: { ...TIME, locale: state.locale || TIME.locale } })
    if (u.pathname.startsWith(`/api/menu/`)) return json(state.locale ? { ...MENU, truck: { ...MENU.truck, time: { ...TIME, locale: state.locale } } } : MENU)
    if (u.pathname.startsWith(`/api/slots/`)) return json(SLOTS)
    if (u.pathname === '/api/demo/walkthrough') {
      if (req.method() === 'GET') return json(u.searchParams.get('info') === '1' ? { ok: true, extractionSource: 'upload' } : { ok: true, orders: state.order ? [ORDER(state.order)] : [] })
      const body = JSON.parse(req.postData() || '{}')
      if (body.action === 'open') return json({ ok: true, restarted: false, source: 'landing', trialMonths: 3, time: TIME, truckName: 'Demo Kitchen', extractionSource: 'upload' })
      return json({ ok: true })
    }
    // The real dashboard (its token is the fixture demo's): its board, its events, its buttons.
    if (u.pathname === '/api/dashboard') { state.tokens.add(u.searchParams.get('token')); return json(DASH(state)) }
    if (u.pathname === '/api/events/manage') return json({ events: [DASH_EVENT], order_counts: { [EVENT.id]: state.order ? 1 : 0 } })
    if (u.pathname === '/api/events/affected-orders') return json({ orders: [] })
    if (u.pathname === '/api/event-types') return json({ ok: true, types: [] })
    if (u.pathname === '/api/manage') return json({ ok: true, vans: [{ id: 'van-shot', name: 'Van 1', active: true }] })
    if (u.pathname === '/api/dashboard/action') {
      const body = JSON.parse(req.postData() || '{}')
      state.actions.push(body.action)
      if (body.action === 'confirm') state.order = 'confirmed'
      if (body.action === 'ready') state.order = 'ready'
      return json({ success: true, status: state.order })
    }
    if (u.pathname === '/api/auth/me') return json({ error: 'signed out' }, 401)
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return errors
}
const sideways = page => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)

async function css() {
  const postcss = (await import(path.join(REPO, 'node_modules/postcss/lib/postcss.mjs'))).default
  const tw = (await import(require.resolve('@tailwindcss/postcss', { paths: [REPO] }))).default
  const from = path.join(REPO, 'app/(app)/globals.css')
  const r = await postcss([tw({ base: REPO })]).process(fs.readFileSync(from, 'utf8').replace(/@import "leaflet[^"]*";/, ''), { from })
  return r.css
}
// Admin data: the REAL payloads when HG_DK3_DATA points at a read-only export (admin-main.json, admin-discovery.json, admin-demos.json —
// visitor emails masked), else a fixture.
const DATA_DIR = process.env.HG_DK3_DATA || null
const readData = name => (DATA_DIR && fs.existsSync(path.join(DATA_DIR, name)) ? JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), 'utf8')) : null)
const ADMIN_DEMOS = readData('admin-demos.json') || {
  from: '2026-11-08', to: '2026-12-07', source: 'all', funnelAvailable: true,
  funnel: { build_started: 9, build_ok: 9, build_failed: 0, sample_used: 0, menu_viewed: 9, order_placed: 4, cooking_started: 4, ready_pressed: 4, signup_started: 3, signup_done: 1, followup_sent: 0 },
  demos: [{ truckId: 'demo-a1', createdAt: '2026-12-06T19:15:00Z', expiresAt: '2026-12-07T19:15:00Z', source: 'landing', email: 'v•••@example.com', marketingOptIn: false, country: 'BE', truckName: null, itemsFound: 19, extraction: 'upload',
    files: [], ordered: false, finishedWalkthrough: false, startedSignup: false, signedUp: false, followupSentAt: null }],
}
const ADMIN_MAIN = readData('admin-main.json'), ADMIN_DISC = readData('admin-discovery.json')
const esbuild = () => require(path.join(REPO, 'node_modules/esbuild'))
const NAV_STUB = `export const useParams = () => ({}); export const useSearchParams = () => new URLSearchParams(location.search)
export const usePathname = () => location.pathname; export const useRouter = () => ({ push(u) { location.assign(u) }, replace(u) { location.replace(u) }, refresh() {}, back() {}, prefetch() {} })
export const redirect = () => {}; export const notFound = () => {}`
async function bundleEntry(source) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-demo2s-'))
  const entry = path.join(dir, 'entry.tsx')
  fs.writeFileSync(entry, source)
  fs.writeFileSync(path.join(dir, 'nav.ts'), NAV_STUB)
  const r = await esbuild().build({ entryPoints: [entry], bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', target: 'es2020', logLevel: 'error',
    alias: { '@': REPO, 'next/navigation': path.join(dir, 'nav.ts'), 'server-only': path.join(dir, 'nav.ts') }, nodePaths: [path.join(REPO, 'node_modules')],
    loader: { '.png': 'dataurl', '.svg': 'dataurl' },
    // A dummy LOCAL Supabase address: the dashboard builds its browser client at load (realtime), and it must reach nothing.
    define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_SIGNUP_PUBLIC': '"true"', 'process.env.NEXT_PUBLIC_SUPABASE_URL': '"http://supabase.localhost:54321"',
      'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': '"harness-not-a-key"', 'process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY': '"harness-not-a-key"' },
    banner: { js: 'window.process = window.process || { env: {} };' } })
  fs.rmSync(dir, { recursive: true, force: true })
  return r.outputFiles[0].text
}
const demosBundle = () => bundleEntry(`import { createRoot } from 'react-dom/client'
import DemosTab from '@/components/admin/DemosTab'
const DATA = ${JSON.stringify(ADMIN_DEMOS)}
window.fetch = async () => new Response(JSON.stringify(DATA), { status: 200, headers: { 'Content-Type': 'application/json' } })
createRoot(document.getElementById('root')!).render(<div className="w-full px-3 sm:px-6 lg:px-8 py-6"><DemosTab /></div>)
setTimeout(() => document.documentElement.setAttribute('data-ready', '1'), 600)`)
// The REAL admin page, its Trucks tab, fed the real payload (or a fixture): every /api/admin call answered here, nothing leaves the page.
const trucksBundle = () => bundleEntry(`import { createRoot } from 'react-dom/client'
import AdminPage from '@/app/(app)/admin/page'
const MAIN = ${JSON.stringify(ADMIN_MAIN || null)}, DISC = ${JSON.stringify(ADMIN_DISC || null)}
window.fetch = async (input) => {
  const u = String(typeof input === 'string' ? input : input.url)
  const body = u.includes('section=discovery') ? (DISC || { discoveryTrucks: [] }) : u.includes('section=demo_cleanup') ? { lastRun: null }
    : u.includes('/api/admin/inbox') ? { count: 0 } : u.includes('/api/auth/me') ? { isAdmin: true } : u.startsWith('/api/admin') && !u.includes('?') ? (MAIN || {}) : {}
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}
createRoot(document.getElementById('root')!).render(<AdminPage />)
setTimeout(() => document.documentElement.setAttribute('data-ready', '1'), 2500)`)
// The REAL walkthrough (as app/(app)/try/[slug]/page.tsx renders it: the token only on ?view=kitchen) and the REAL framed dashboard page.
const walkBundle = () => bundleEntry(`import { createRoot } from 'react-dom/client'
import { I18nProvider } from '@/lib/i18n/client'
import { NAMESPACES } from '@/lib/i18n/namespaces'
import { DemoWalkthrough } from '@/components/demo/DemoWalkthrough'
const kitchenToken = new URLSearchParams(location.search).get('view') === 'kitchen' ? ${JSON.stringify(DTOKEN)} : null
createRoot(document.getElementById('root')!).render(<I18nProvider namespaces={NAMESPACES.walkthrough}><DemoWalkthrough slug=${JSON.stringify(SLUG)} kitchenToken={kitchenToken} /></I18nProvider>)`)
const boardBundle = () => bundleEntry(`import { createRoot } from 'react-dom/client'
import { I18nProvider } from '@/lib/i18n/client'
import { NAMESPACES } from '@/lib/i18n/namespaces'
import { DemoBoard } from '@/components/demo/DemoBoard'
createRoot(document.getElementById('root')!).render(<I18nProvider namespaces={NAMESPACES.walkthrough}><div className="w-screen h-dvh overflow-hidden m-0 p-0 bg-slate-50" data-demo-dashboard-page><DemoBoard token=${JSON.stringify(DTOKEN)} slug=${JSON.stringify(SLUG)} mode="frame" /></div></I18nProvider>)`)
const html = (styles, js, bodyStyle = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>HatchGrab demo</title><style>${styles}</style><style>body{margin:0;font-family:-apple-system,system-ui,"Segoe UI",Roboto,sans-serif;${bodyStyle}}</style></head><body><div id="root"></div><script>${js.replace(/<\/script/g, '<\\/script')}</script></body></html>`

/** The guide bubble beside (never over) the button with `label` in the visitor's card. */
async function besideButton(k, label) {
  const bubble = k.locator('[data-speech-bubble]')
  const b = await bubble.boundingBox()
  const btn = await k.locator(`#demo-order-${KEY} button`, { hasText: label }).first().boundingBox()
  if (!b || !btn) return { ok: false, b, btn }
  const cx = btn.x + btn.width / 2
  const beside = (b.y >= btn.y + btn.height - 1 && b.y - (btn.y + btn.height) < 40) || (btn.y >= b.y + b.height - 1 && btn.y - (b.y + b.height) < 40)
  const overlaps = !(b.x + b.width < btn.x || btn.x + btn.width < b.x || b.y + b.height < btn.y || btn.y + btn.height < b.y)
  return { ok: beside && !overlaps && cx >= b.x - 2 && cx <= b.x + b.width + 2, b, btn }
}

;(async () => {
  try { const r = await fetch(BASE, { method: 'HEAD' }); if (!r.ok && r.status >= 500) throw new Error(String(r.status)) }
  catch (e) { console.error(`🔴 no dev server at ${BASE} — start ONE with \`npm run dev\` first (${e.message})`); process.exit(1) }
  fs.mkdirSync(OUT, { recursive: true })
  const [styles, demosJs, trucksJs, walkJs, boardJs] = await Promise.all([css(), demosBundle(), trucksBundle(), walkBundle(), boardBundle()])
  const pages = { walk: html(styles, walkJs), board: html(styles, boardJs) }
  const LOCALES = ['en-GB', ...((/export const LANGUAGE_BASES[^=]*= \[([^\]]*)\]/.exec(fs.readFileSync(path.join(REPO, 'lib/i18n/locales.ts'), 'utf8')) || [])[1] || '').match(/'[^']+'/g).map(x => x.slice(1, -1))]
  const pw = require(path.join(REPO, 'node_modules/playwright'))
  for (const engine of ['webkit', 'chromium']) {
    const browser = await pw[engine].launch()
    try {
      // ── 1 · the slim strip at 320 px in EVERY language: one line, ~28 px, the button never cut ──
      // (HG_SKIP_320=1 skips it — ~120 page loads — for a re-run after a change that does not touch the order page; said in the output.)
      if (process.env.HG_SKIP_320) console.log(`  · ${engine} 320: skipped (HG_SKIP_320)`)
      else {
        const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, deviceScaleFactor: 1 })
        const bad = []
        for (const locale of LOCALES) {
          const state = { order: null, tokens: new Set(), actions: [], locale }
          const page = await ctx.newPage(); await wire(page, state, pages)
          await page.goto(`${BASE}/trucks/${SLUG}/order`, { waitUntil: 'load' })
          await page.waitForSelector('[data-demo-slim]', { timeout: 20000 })
          await page.waitForFunction(l => document.documentElement.lang === l.slice(0, 2) || l === 'en-GB', locale, { timeout: 8000 }).catch(() => {})
          await page.waitForTimeout(250)
          const m = await page.evaluate(() => {
            const s = document.querySelector('[data-demo-slim]'), btn = s?.querySelector('button'), txt = s?.querySelector('[data-demo-slim-text]')
            const sr = s.getBoundingClientRect(), br = btn.getBoundingClientRect()
            return { h: Math.round(sr.height), btnCut: btn.scrollWidth > btn.clientWidth + 1, btnInside: br.left >= sr.left - 0.5 && br.right <= sr.right + 0.5, btnOneLine: br.height <= 24, textOneLine: txt.getBoundingClientRect().height <= 20, label: btn.textContent, text: txt.textContent }
          })
          if (!(m.h <= 30 && !m.btnCut && m.btnInside && m.btnOneLine && m.textOneLine)) bad.push({ locale, ...m })
          await page.close()
        }
        t(`${engine} 320 the slim strip is ONE line (≤ 30 px), its "Start free →" never cut, in all ${LOCALES.length} language bases`, bad.length === 0, bad.slice(0, 6))
        await ctx.close()
      }
      for (const width of [390, 1512]) {
        const phone = width < 1024
        const shot = (name) => path.join(OUT, `${engine}-${name}-${width}.png`)
        const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 945 }, deviceScaleFactor: phone ? 2 : 1 })
        // ── 2 · the order page with the slim strip (phone) ──
        if (phone) {
          const state = { order: null, tokens: new Set(), actions: [] }
          const page = await ctx.newPage(); const errors = await wire(page, state, pages)
          await page.goto(`${BASE}/trucks/${SLUG}/order`, { waitUntil: 'load' }); await page.waitForSelector('[data-demo-slim]'); await page.waitForTimeout(400)
          const m = await page.evaluate(() => ({ strip: document.querySelector('[data-demo-slim]')?.textContent, h: Math.round(document.querySelector('[data-demo-slim]').getBoundingClientRect().height),
            full: getComputedStyle(document.querySelector('[data-demo-strip] .lg\\:block')).display, step: document.querySelector('[data-demo-step]')?.innerText }))
          t(`${engine} ${width} the order page: one slim line "Demo · nothing is charged" + "Start free →" (~28 px), no full banner, and "Step 1 of 3 · Order like a customer"`,
            /Demo · nothing is charged/.test(m.strip || '') && /Start free →/.test(m.strip || '') && m.h <= 30 && m.full === 'none' && /Step 1 of 3 · Order like a customer/.test(m.step || '') && !(await sideways(page)) && !errors.length, { ...m, errors })
          await page.screenshot({ path: shot('order-strip') })
          await page.close()
        }
        // ── 3 · the dashboard: the guide on the dashboard's own button, through to Ready, then step 3 ──
        // Twice: as demos are today (auto-accept: the order arrives confirmed → Ready), and — for the open decision — an order that needs
        // confirming (Confirm, then Ready), which is what the dashboard shows a truck with auto-accept off.
        for (const variant of ['today', 'confirm']) {
          const state = { order: variant === 'confirm' ? 'pending' : 'confirmed', tokens: new Set(), actions: [] }
          const page = await ctx.newPage(); const errors = await wire(page, state, pages)
          await page.addInitScript(([slug, key]) => { try { sessionStorage.setItem(`hg_demo_walk_orders_${slug}`, JSON.stringify([key])) } catch {} }, [SLUG, KEY])
          await page.goto(phone ? `${BASE}/try/${SLUG}?view=kitchen` : `${BASE}/try/${SLUG}`, { waitUntil: 'load' })
          const k = phone ? page : page.frameLocator('iframe[src$="/dashboard"]')
          const bubble = k.locator('[data-speech-bubble]')
          try { await bubble.waitFor({ state: 'visible', timeout: 25000 }) } catch (e) {
            await page.screenshot({ path: path.join(OUT, `debug-${engine}-${width}-${variant}.png`) }); console.log('DEBUG', JSON.stringify({ errors, logs: (state.logs || []).slice(-10) }).slice(0, 2000)); throw e
          }
          await page.waitForTimeout(700)
          const tag = variant === 'today' ? '' : '-confirm'
          const first = variant === 'confirm' ? 'Confirm' : 'Ready'
          const txt1 = await bubble.textContent(), g1 = await besideButton(k, first)
          t(`${engine} ${width} ${variant}: the REAL dashboard with the visitor's order — the guide "Step 2 of 3 · Your order just arrived" beside its own ${first} button, not over it`,
            /Step 2 of 3/.test(txt1) && /Your order just arrived/.test(txt1) && g1.ok, { txt1, g1 })
          if (variant === 'today') {
            t(`${engine} ${width} …a small "Demo" marker in its header, no demo banner; no Settings tab, no Manage or kitchen-screen link (they carry the token), no event controls`,
              (await k.locator('[data-demo-marker]').count()) === 1 && (await k.locator('[data-demo-banner-message]').count()) === 0 && (await k.locator('a[href*="/manage/"], a[href*="/kds"]').count()) === 0
              && (await k.locator('button', { hasText: /^Settings$/ }).count()) === 0 && (await k.locator('button', { hasText: /Manage event/ }).count()) === 0, null)
            t(`${engine} ${width} …only the visitor's order, the dashboard ran on the demo's token, and no page address carries it`,
              (await k.locator('text=Alex').count()) >= 1 && [...state.tokens].every(x => x === DTOKEN) && state.tokens.size === 1 && !page.url().includes(DTOKEN) && !errors.length, { tokens: [...state.tokens], errors })
          }
          await page.screenshot({ path: shot(`board-guide${tag}`) })
          if (variant === 'confirm') {
            await k.locator(`#demo-order-${KEY} button`, { hasText: 'Confirm' }).first().click()
            await k.locator('[data-speech-bubble]', { hasText: /tap .*Ready/ }).waitFor({ timeout: 15000 })
            await page.waitForTimeout(700)
            const g2 = await besideButton(k, 'Ready')
            t(`${engine} ${width} confirm: mid-way — after the REAL Confirm the guide moves to its Ready button`, state.actions.includes('confirm') && g2.ok, { actions: state.actions, g2 })
            await page.screenshot({ path: shot('board-midway-confirm') })
          }
          await k.locator(`#demo-order-${KEY} button`, { hasText: 'Ready' }).first().click()
          await page.waitForSelector(phone ? '[data-walk-sheet]' : '[data-walk-band]', { timeout: 15000 })
          await page.waitForTimeout(700)
          const stays = await k.locator(`#demo-order-${KEY}`).count()
          if (phone) {
            const sh = await page.locator('[data-walk-sheet]').textContent()
            t(`${engine} ${width} ${variant}: after the REAL Ready the order STAYS on the board, and step 3 — "Start free for 3 months, keep my menu" / "Try another order"`,
              stays === 1 && /Step 3 of 3/.test(sh) && /Start free for 3 months, keep my menu/.test(sh) && /Try another order/.test(sh), { stays, sh })
          } else {
            const band = await page.locator('[data-walk-band]').textContent()
            t(`${engine} ${width} ${variant}: after the REAL Ready the order STAYS on the board, and the band — "Start free, keep my menu" / "Order again"`, stays === 1 && /Start free, keep my menu/.test(band) && /Order again/.test(band), { stays, band })
          }
          t(`${engine} ${width} ${variant}: …the REAL Ready was pressed, no sideways scroll, no page error`, state.actions.includes('ready') && !(await sideways(page)) && !errors.length, { errors, actions: state.actions })
          await page.screenshot({ path: shot(`board-ready${tag}`) })
          await page.close()
        }
        // ── 4 · Admin › Demos (the real counts when exported) ──
        {
          const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message))
          await page.setContent(html(styles, demosJs, 'background:#F9F9F9'), { waitUntil: 'load' }); await page.waitForSelector('html[data-ready]'); await page.waitForSelector('[data-demos-funnel]')
          const a = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-funnel-tile]')].map(e => [e.getAttribute('data-funnel-tile'), e.textContent])))
          const want = Object.fromEntries(Object.entries(ADMIN_DEMOS.funnel).map(([k, v]) => [k, String(v)]))
          t(`${engine} ${width} Admin › Demos: every tile shows the count the route answered (${DATA_DIR ? 'the REAL data' : 'fixture'}: built ${want.build_ok}, menus viewed ${want.menu_viewed}, ordered ${want.order_placed})`,
            JSON.stringify(a) === JSON.stringify(want) && !errors.length, { a, want, errors })
          await page.screenshot({ path: shot('admin-demos'), fullPage: true })
          await page.close()
        }
        await ctx.close()
      }
      // ── 5 · Admin › Trucks: Created (UK) / Country on a laptop and on a desktop monitor ──
      for (const width of [1512, 1920]) {
        const ctx = await browser.newContext({ viewport: { width, height: 1000 }, deviceScaleFactor: 1 })
        const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message))
        await page.setContent(html(styles, trucksJs, 'background:#F9F9F9'), { waitUntil: 'load' }); await page.waitForSelector('html[data-ready]')
        await page.waitForSelector('[data-truck-created-country]', { timeout: 20000 }).catch(() => {})
        const a = await page.evaluate(() => {
          const cells = [...document.querySelectorAll('[data-truck-created-country]')]
          const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right <= innerWidth + 1 && r.left >= -1 }
          const demo = cells.find(c => /Belgium/.test(c.textContent)) || cells[0]
          const tbl = document.querySelector('table.table-fixed'), wrap = tbl?.parentElement
          return { rows: cells.length, allVisible: cells.length > 0 && cells.every(vis), demo: demo?.innerText, tableFits: !!tbl && tbl.scrollWidth <= (wrap?.clientWidth ?? 0) + 1 }
        })
        t(`${engine} ${width} Admin › Trucks: Created (UK) and Country on every row, visible without scrolling, the whole table in its box${DATA_DIR ? ' (the REAL list)' : ''}`,
          a.rows > 0 && a.allVisible && a.tableFits && (DATA_DIR ? /6 Dec 2026(,| at) 19:15/.test(a.demo || '') && /Belgium\s*BE/.test(a.demo || '') : true) && !errors.length, { ...a, errors })
        await page.screenshot({ path: path.join(OUT, `${engine}-admin-trucks-${width}.png`), clip: { x: 0, y: 0, width, height: 1000 } })
        await page.close(); await ctx.close()
      }
    } finally { await browser.close() }
  }
  console.log(`\n${fail ? '🔴' : '✅'} demo-2-screens: ${pass} passed, ${fail} failed — ${OUT}`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
