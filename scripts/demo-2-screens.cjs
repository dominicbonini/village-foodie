#!/usr/bin/env node
// scripts/demo-2-screens.cjs — demo-2 (30 October 2026, docs/demo-2-report.md): the new demo in a real browser, FIXTURE
// DATA ONLY, in WebKit and Chromium at 390 and 1512.
// ⛔ demo-kitchen-3 (7 December 2026, docs/demo-kitchen-3-report.md): REWRITTEN for the REAL operator DASHBOARD (step 2 is the dashboard
// now — components/demo/DemoBoard.tsx; demo-kitchen-2 mounted the kitchen screen) and the slim demo strip on phones. The shots: the
// order page with the slim strip (390); the dashboard with the guide, the order Ready with step 3 — and, for the open decision, the same
// with an order that needs confirming (Confirm, then Ready); the slim strip at 320 in EVERY language; Admin › Demos and Admin › Trucks
// (fed the REAL payloads when HG_DK3_DATA points at a read-only export, emails masked) — written to docs/demo-kitchen-3/.
// ⛔ demo-kitchen-4 (7 December 2026, docs/demo-kitchen-4-report.md): Dominic's scaled-back wording and "Questions?" — the shots now: 390 the
// order page (strip "Demo", "Place an order", "Customers pay here"), the dashboard with the one-line guide, the after-Ready sheet, the
// Questions sheet open and sent, the expired page; 1512 the laptop before ordering, with the guide, after Ready (band with "Questions?"),
// the Questions modal; Admin › Trucks (two columns) and Admin › Demos (the "Questions sent" tile and column) — docs/demo-kitchen-4/.
// Ready only (demos auto-accept; Dominic kept it so) — the "confirm" variant is gone. ⚠️ The walkthrough's token lookup happens on the SERVER against the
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
const OUT = path.join(REPO, 'docs/demo-kitchen-4')
const BASE = process.env.HG_DEV_URL || 'http://hatchgrab.localhost:3000'
const SLUG = 'demo-shot'
const KEY = '11111111-2222-4333-8444-555555555555'
const DTOKEN = 'demo-shot-token-0000000000000000'   // the fixture demo's dashboard token (a demo-, never a real truck's)
const VISITOR = 'alex.visitor@example.com'          // demo-kitchen-4: what this browser kept at build time (sessionStorage), for the prefill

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
      if (body.action === 'open') return state.gone ? json({ ok: false, code: 'gone' }, 410) : json({ ok: true, restarted: false, source: 'landing', trialMonths: 3, time: TIME, truckName: 'Demo Kitchen', extractionSource: 'upload' })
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
    // demo-kitchen-4: "Questions?" — recorded, answered as the real route answers (ok and nothing else).
    if (u.pathname === '/api/demo/question') { state.questions = [...(state.questions || []), JSON.parse(req.postData() || '{}')]; return json({ ok: true }) }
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
  funnel: { build_started: 9, build_ok: 9, build_failed: 0, sample_used: 0, menu_viewed: 9, order_placed: 4, cooking_started: 4, ready_pressed: 4, signup_started: 3, signup_done: 1, followup_sent: 0, question_sent: 0 },
  demos: [{ truckId: 'demo-a1', createdAt: '2026-12-06T19:15:00Z', expiresAt: '2026-12-07T19:15:00Z', source: 'landing', email: 'v•••@example.com', marketingOptIn: false, country: 'BE', truckName: null, itemsFound: 19, extraction: 'upload',
    files: [], ordered: false, finishedWalkthrough: false, startedSignup: false, signedUp: false, followupSentAt: null, questions: 0 }],
}
const ADMIN_MAIN = readData('admin-main.json'), ADMIN_DISC = readData('admin-discovery.json')
const ADMIN_CLEANUP = readData('admin-cleanup.json') || { lastRun: { run_at: new Date(Date.now() - 25 * 60_000).toISOString(), ok: true, expired_deleted: 0, orphans_deleted: 0, error: null, gap_mins: 60, ageMins: 25 } }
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
const MAIN = ${JSON.stringify(ADMIN_MAIN || null)}, DISC = ${JSON.stringify(ADMIN_DISC || null)}, CLEANUP = ${JSON.stringify(ADMIN_CLEANUP)}
window.fetch = async (input) => {
  const u = String(typeof input === 'string' ? input : input.url)
  const body = u.includes('section=discovery') ? (DISC || { discoveryTrucks: [] }) : u.includes('section=demo_cleanup') ? CLEANUP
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
createRoot(document.getElementById('root')!).render(<I18nProvider namespaces={NAMESPACES.walkthrough}><DemoWalkthrough slug=${JSON.stringify(SLUG)} kitchenToken={kitchenToken} questionToken="1765000000000.harness" /></I18nProvider>)`)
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
        t(`${engine} 320 the strip is ONE line (≤ 30 px) — "Demo" and its "Start free →", never cut — in all ${LOCALES.length} language bases`, bad.length === 0, bad.slice(0, 6))
        await ctx.close()
      }
      for (const width of [390, 1512]) {
        const phone = width < 1024
        const shot = (name) => path.join(OUT, `${engine}-${name}-${width}.png`)
        const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 945 }, deviceScaleFactor: phone ? 2 : 1 })
        const seed = (page, { orders = true, email = true } = {}) => page.addInitScript(([slug, key, mail, o, e]) => {
          try { if (o) sessionStorage.setItem(`hg_demo_walk_orders_${slug}`, JSON.stringify([key])); if (e) sessionStorage.setItem(`hg_demo_walk_email_${slug}`, mail) } catch {}
        }, [SLUG, KEY, VISITOR, orders, email])
        // ── 2 · the order page: the strip "Demo" + "Start free →", "Place an order", and the payment panel "Customers pay here" (phone) ──
        if (phone) {
          const state = { order: null, tokens: new Set(), actions: [] }
          const page = await ctx.newPage(); const errors = await wire(page, state, pages)
          await page.goto(`${BASE}/trucks/${SLUG}/order`, { waitUntil: 'load' }); await page.waitForSelector('[data-demo-slim]'); await page.waitForTimeout(400)
          const m = await page.evaluate(() => ({ strip: document.querySelector('[data-demo-slim]')?.innerText, text: document.querySelector('[data-demo-slim-text]')?.textContent, h: Math.round(document.querySelector('[data-demo-slim]').getBoundingClientRect().height),
            banner: document.querySelectorAll('[data-demo-banner-message]').length, step: document.querySelector('[data-demo-step]')?.innerText }))
          t(`${engine} ${width} the order page: the strip says only "Demo" with "Start free →" (one line, ~28 px), no banner, the step bar "Place an order"`,
            m.text === 'Demo' && /Start free →/.test(m.strip || '') && m.h <= 30 && m.banner === 0 && m.step === 'Place an order' && !(await sideways(page)) && !errors.length, { ...m, errors })
          await page.screenshot({ path: shot('order-strip') })
          // Add a pizza, then the checkout: the payment panel says only "Customers pay here", and there is no email note.
          await page.locator('button', { hasText: /^\+$|^Add$/ }).first().click().catch(() => {})
          await page.waitForTimeout(300)
          const toCheckout = page.locator('button', { hasText: /Review/i }).first()
          if (await toCheckout.count()) await toCheckout.click().catch(() => {})
          const pay = page.locator('[data-demo-payment]')
          await pay.waitFor({ state: 'attached', timeout: 10000 }).catch(() => {})
          if (await pay.count()) { await pay.scrollIntoViewIfNeeded(); await page.waitForTimeout(300) }
          const pm = await page.evaluate(() => ({ pay: document.querySelector('[data-demo-payment]')?.innerText, note: /nobody is charged|nothing is sent|no emails/i.test(document.body.innerText) }))
          t(`${engine} ${width} …the payment panel says only "Customers pay here"; no "nobody is charged / nothing is sent" anywhere on the page`, pm.pay === 'Customers pay here' && !pm.note, pm)
          await page.screenshot({ path: shot('order-payment') })
          await page.close()
        }
        // ── 3 · the laptop before ordering: no banner, the three step labels, "Customer's phone" / "Your dashboard", "No orders yet" ──
        if (!phone) {
          const state = { order: null, tokens: new Set(), actions: [] }
          const page = await ctx.newPage(); const errors = await wire(page, state, pages)
          await seed(page, { orders: false })
          await page.goto(`${BASE}/try/${SLUG}`, { waitUntil: 'load' })
          const k = page.frameLocator('iframe[src$="/dashboard"]')
          await k.locator('[data-board-empty]').waitFor({ timeout: 25000 })
          await page.frameLocator('iframe[src*="/order"]').locator('[data-demo-slim]').waitFor({ timeout: 20000 }).catch(() => {})
          await page.waitForTimeout(800)
          const m = await page.evaluate(() => ({ bar: document.querySelector('[data-step-bar]')?.innerText.replace(/\s+/g, ' ').trim(), banner: document.querySelectorAll('[data-demo-banner-message]').length,
            labels: [...document.querySelectorAll('p.uppercase')].map(e => e.textContent) }))
          const empty = await k.locator('[data-board-empty]').textContent()
          const second = await k.locator('[data-board-empty] + p').count()
          t(`${engine} ${width} laptop before ordering: no banner; "Place an order · See it on your dashboard · Mark it ready"; "Customer's phone" and "Your dashboard"; the dashboard says only "No orders yet"`,
            m.banner === 0 && /1 Place an order 2 See it on your dashboard 3 Mark it ready/.test(m.bar || '') && m.labels.includes('Customer’s phone') && m.labels.includes('Your dashboard') && empty === 'No orders yet' && second === 0 && !errors.length, { ...m, empty, second, errors })
          await page.screenshot({ path: shot('laptop-before') })
          await page.close()
        }
        // ── 4 · the dashboard with the one-line guide, the REAL Ready, then "That's it" with "Questions?" — and the Questions sheet / modal ──
        {
          const state = { order: 'confirmed', tokens: new Set(), actions: [] }
          const page = await ctx.newPage(); const errors = await wire(page, state, pages)
          await seed(page)
          await page.goto(phone ? `${BASE}/try/${SLUG}?view=kitchen` : `${BASE}/try/${SLUG}`, { waitUntil: 'load' })
          const k = phone ? page : page.frameLocator('iframe[src$="/dashboard"]')
          const bubble = k.locator('[data-speech-bubble]')
          try { await bubble.waitFor({ state: 'visible', timeout: 25000 }) } catch (e) {
            await page.screenshot({ path: path.join(OUT, `debug-${engine}-${width}.png`) }); console.log('DEBUG', JSON.stringify({ errors }).slice(0, 2000)); throw e
          }
          await page.waitForTimeout(700)
          const txt1 = (await bubble.innerText()).trim(), g1 = await besideButton(k, 'Ready')
          t(`${engine} ${width} the REAL dashboard with the visitor's order — the guide is ONE line, "Your order is here. Tap Ready to finish.", beside its own Ready button, not over it`,
            txt1 === 'Your order is here. Tap Ready to finish.' && g1.ok, { txt1, g1 })
          t(`${engine} ${width} …a small "Demo" marker in its header, no demo banner; no Settings tab, no Manage or kitchen-screen link (they carry the token), no event controls`,
            (await k.locator('[data-demo-marker]').count()) === 1 && (await k.locator('[data-demo-banner-message]').count()) === 0 && (await k.locator('a[href*="/manage/"], a[href*="/kds"]').count()) === 0
            && (await k.locator('button', { hasText: /^Settings$/ }).count()) === 0 && (await k.locator('button', { hasText: /Manage event/ }).count()) === 0, null)
          t(`${engine} ${width} …only the visitor's order, the dashboard ran on the demo's token, and no page address carries it`,
            (await k.locator('text=Alex').count()) >= 1 && [...state.tokens].every(x => x === DTOKEN) && state.tokens.size === 1 && !page.url().includes(DTOKEN) && !errors.length, { tokens: [...state.tokens], errors })
          await page.screenshot({ path: shot('board-guide') })
          await k.locator(`#demo-order-${KEY} button`, { hasText: 'Ready' }).first().click()
          await page.waitForSelector(phone ? '[data-walk-sheet]' : '[data-walk-band]', { timeout: 15000 })
          await page.waitForTimeout(700)
          const stays = await k.locator(`#demo-order-${KEY}`).count()
          if (phone) {
            const sh = (await page.locator('[data-walk-sheet]').innerText()).replace(/\s+/g, ' ').trim()
            t(`${engine} ${width} after the REAL Ready the order STAYS on the board; the sheet: "That's it", "Start free for 3 months, keep my menu", then "Try another order" and "Questions?" — nothing else`,
              stays === 1 && sh === 'That’s it Start free for 3 months, keep my menu Try another order Questions?', { stays, sh })
          } else {
            const band = (await page.locator('[data-walk-band]').innerText()).replace(/\s+/g, ' ').trim()
            const ph = (await page.locator('[data-phone-ready]').innerText()).replace(/\s+/g, ' ').trim()
            t(`${engine} ${width} after the REAL Ready the order STAYS on the board; the band: "That's it", "Start free, keep my menu", "Order again", "Questions?"; the customer phone shows only "Order ready"`,
              stays === 1 && band === 'That’s it Start free, keep my menu Order again Questions?' && /^✓ ?Order ready$/.test(ph), { stays, band, ph })
          }
          t(`${engine} ${width} …the REAL Ready was pressed, no sideways scroll, no page error`, state.actions.includes('ready') && !(await sideways(page)) && !errors.length, { errors, actions: state.actions })
          await page.screenshot({ path: shot('after-ready') })
          // "Questions?" — the sheet (phone) or modal (laptop); the email pre-filled from what THIS browser kept at build time.
          await page.locator('[data-questions-link]').first().click()
          const q = page.locator(`[data-question="${phone ? 'sheet' : 'modal'}"]`)
          await q.waitFor({ timeout: 10000 })
          await page.waitForTimeout(400)
          const qt = await q.evaluate(el => ({ title: el.querySelector('h2')?.textContent, ph: el.querySelector('[data-question-message]')?.getAttribute('placeholder'), email: el.querySelector('[data-question-email]')?.value,
            send: el.querySelector('[data-question-send]')?.textContent, line: el.querySelector('[data-question-send]')?.nextElementSibling?.textContent }))
          t(`${engine} ${width} "Questions?" opens a ${phone ? 'sheet' : 'modal'}: "Ask a question", the box "Your question", the email pre-filled from this browser (${VISITOR}), "Send" and "I'll reply by email."`,
            qt.title === 'Ask a question' && qt.ph === 'Your question' && qt.email === VISITOR && qt.send === 'Send' && qt.line === 'I’ll reply by email.', qt)
          await q.locator('[data-question-message]').fill('Can my customers pay by card at the hatch?')
          await page.screenshot({ path: shot('questions-open') })
          await q.locator('[data-question-send]').click()
          await q.locator('[data-question-sent]').waitFor({ timeout: 10000 })
          const sent = (state.questions || [])[0] || {}
          t(`${engine} ${width} …"Send" posts the question to /api/demo/question (slug, email, question, the render timestamp, the trap field empty — no token) and shows "Sent. I'll reply by email."`,
            (await q.locator('[data-question-sent]').textContent()) === 'Sent. I’ll reply by email.' && sent.slug === SLUG && sent.email === VISITOR && sent.message === 'Can my customers pay by card at the hatch?'
            && sent.rendered === '1765000000000.harness' && sent.website === '' && !JSON.stringify(sent).includes(DTOKEN) && !errors.length, { sent, errors })
          await page.screenshot({ path: shot('questions-sent') })
          await page.close()
        }
        // ── 5 · the expired demo (phone): "This demo has ended", "Build a new demo", "Questions?" — opened elsewhere, the email starts empty ──
        if (phone) {
          const state = { order: null, gone: true, tokens: new Set(), actions: [] }
          const page = await ctx.newPage(); const errors = await wire(page, state, pages)
          await page.goto(`${BASE}/try/${SLUG}`, { waitUntil: 'load' })
          await page.waitForSelector('[data-demo-gone]', { timeout: 20000 })
          const g = (await page.locator('[data-demo-gone]').innerText()).replace(/\s+/g, ' ').trim()
          t(`${engine} ${width} the expired page: "This demo has ended", "Build a new demo", "Questions?" — no longer explanation`, g === 'This demo has ended Build a new demo Questions?' && !errors.length, { g, errors })
          await page.screenshot({ path: shot('expired') })
          await page.locator('[data-questions-link]').click()
          const em = await page.locator('[data-question-email]').inputValue()
          t(`${engine} ${width} …"Questions?" there opens the sheet with the email EMPTY when this browser holds none (as from the emailed link on another device); Send without one is refused in the page`,
            em === '' && await (async () => { await page.locator('[data-question-message]').fill('Is there a monthly fee?'); await page.locator('[data-question-send]').click(); await page.waitForTimeout(300); return (state.questions || []).length === 0 && /Please enter your email address\./.test(await page.locator('[data-question="sheet"]').innerText()) })(), { em })
          await page.close()
        }
        // ── 6 · Admin › Demos (the real counts when exported): the "Questions sent" tile and the Questions column ──
        {
          const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message))
          await page.setContent(html(styles, demosJs, 'background:#F9F9F9'), { waitUntil: 'load' }); await page.waitForSelector('html[data-ready]'); await page.waitForSelector('[data-demos-funnel]')
          const a = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-funnel-tile]')].map(e => [e.getAttribute('data-funnel-tile'), e.textContent])))
          const want = Object.fromEntries(Object.entries(ADMIN_DEMOS.funnel).map(([k, v]) => [k, String(v)]))
          const qcol = await page.evaluate(() => [...document.querySelectorAll('[data-demo-questions]')].filter(e => e.getBoundingClientRect().width > 0).map(e => e.textContent))
          const label = await page.evaluate(() => document.querySelector('[data-funnel-tile="question_sent"]')?.previousElementSibling?.textContent)
          t(`${engine} ${width} Admin › Demos: every tile shows the count the route answered, the new "Questions sent" among them (${DATA_DIR ? 'the REAL data' : 'fixture'}: questions ${want.question_sent}), and each demo shows its Questions`,
            JSON.stringify(a) === JSON.stringify(want) && label === 'Questions sent' && qcol.length === ADMIN_DEMOS.demos.length && !errors.length, { a, want, label, qcol, errors })
          await page.screenshot({ path: shot('admin-demos'), fullPage: true })
          await page.close()
        }
        await ctx.close()
      }
      // ── 7 · Admin › Trucks: "Created (UK)" and "Country" as two columns — a 1280 laptop, the 1512 laptop and a 1920 monitor ──
      for (const width of [1280, 1512, 1920]) {
        const ctx = await browser.newContext({ viewport: { width, height: 1000 }, deviceScaleFactor: 1 })
        const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message))
        await page.setContent(html(styles, trucksJs, 'background:#F9F9F9'), { waitUntil: 'load' }); await page.waitForSelector('html[data-ready]')
        await page.waitForSelector('[data-truck-country]', { timeout: 20000 }).catch(() => {})
        const a = await page.evaluate(() => {
          const created = [...document.querySelectorAll('td[data-truck-created]')], country = [...document.querySelectorAll('td[data-truck-country]')]
          const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right <= innerWidth + 1 && r.left >= -1 }
          const tbl = document.querySelector('table.table-fixed'), wrap = tbl?.parentElement
          const th = [...document.querySelectorAll('th')].map(e => e.textContent.trim())
          const lines = el => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight || '16'))
          return { rows: created.length, countries: country.length, th: th.slice(0, 4), allVisible: created.length > 0 && [...created, ...country].every(vis),
            sample: created.slice(0, 3).map(e => e.innerText.replace(/\s+/g, ' ')), sampleCountry: country.slice(0, 3).map(e => e.innerText.replace(/\s+/g, ' ')),
            tableFits: !!tbl && tbl.scrollWidth <= (wrap?.clientWidth ?? 0) + 1, tw: tbl?.scrollWidth, ww: wrap?.clientWidth,
            oneLine: created.every(e => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size === 1 }),
            cleanup: document.querySelector('[data-cleanup-status]')?.textContent || [...document.querySelectorAll('span')].find(s => /🧹/.test(s.textContent))?.textContent }
        })
        const fmt = a.sample.every(s => /^\d{1,2} [A-Z][a-z]{2} \d{4}(,| at) \d{2}:\d{2}$/.test(s)) && a.sampleCountry.every(s => /^[A-Za-zÀ-ÿ .'()-]+ ?[A-Z]{2}$|^—$/.test(s))
        t(`${engine} ${width} Admin › Trucks: "Created (UK)" and "Country" are separate columns with their own headings, on every row, visible, the whole table in its box${DATA_DIR ? ' (the REAL list)' : ''}`,
          a.rows > 0 && a.countries === a.rows && a.th[1] === 'Created (UK)' && a.th[2] === 'Country' && a.allVisible && a.tableFits && fmt && !errors.length, { ...a, errors })
        if (width >= 1512) t(`${engine} ${width} …and each date on ONE line, the same layout on the laptop and the monitor; the clean-up label reads the last run ("cleanup …m ago"), not "never run"`, a.oneLine && /cleanup \d+[mh] ago/.test(a.cleanup || ''), a)
        await page.screenshot({ path: path.join(OUT, `${engine}-admin-trucks-${width}.png`), clip: { x: 0, y: 0, width, height: 1000 } })
        await page.close(); await ctx.close()
      }
    } finally { await browser.close() }
  }
  console.log(`\n${fail ? '🔴' : '✅'} demo-2-screens: ${pass} passed, ${fail} failed — ${OUT}`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
