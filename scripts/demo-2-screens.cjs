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
// ⛔ demo-v3-1 (14 December 2026, docs/demo-v3-1-report.md): REWRITTEN for Dominic's approved mockups — no step bar, no guide bubble,
// no payment wording; the phone banner "Demo · Customer view" / "Demo · Your screen" (44 px); "Your screen" is ONLY the order cards; the
// second order ("Sam") ~4 s after theirs, with an orange outline; after Ready the sheet (phone) / band (laptop) "Your ordering system is
// ready" with Start free, "No card needed", "Email me the link" and Questions?; the laptop's top bar and Orders / + Add order only; the
// upload pop-ups with no email. Side by side from 1024 px (B1: measured and kept — the shots at 1024 are the evidence). Writes docs/demo-v3-1/<engine>-<shot>-<width>.png.
//   1 · start the ONE dev server:  npm run dev   (http://hatchgrab.localhost:3000)
//   2 · node scripts/demo-2-screens.cjs          (HG_SKIP_320=1 skips the 320 px language sweep; HG_SKIP_POPUPS=1 the two pop-ups)
// Every /api call is answered from fixtures; nothing reaches a database or the network. The walkthrough and the framed dashboard are the
// REAL components BUNDLED here (their token lookup is server-side); the order page and the landing pages are the dev server's real pages.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS script, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const os = require('os'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
// demo-v3-2: the languages whose banner shows only the marker (lib/demo-banner.ts, read as text) and the words each banner should read
const MARKER_ONLY = new Set([...(fs.readFileSync(path.join(REPO, 'lib/demo-banner.ts'), 'utf8').match(/new Set\(\[([^\]]*)\]/) || [, ''])[1].matchAll(/'([a-z]+)'/g)].map(m => m[1]))
const bannerWords = (msgs, locale, view) => MARKER_ONLY.has(locale.split('-')[0]) ? msgs.demo.marker : `${msgs.demo.marker} · ${view}`
const OUT = process.env.OUT || path.join(REPO, 'docs/demo-v3-1')
const BASE = process.env.HG_DEV_URL || 'http://hatchgrab.localhost:3000'
const LIVE = `${BASE}/uk`, PREVIEW = `${BASE}/dev/landing-preview`
const SLUG = 'demo-shot'
const KEY = '11111111-2222-4333-8444-555555555555'
const SAM = '66666666-7777-4888-9999-000000000000'
const DTOKEN = 'demo-shot-token-0000000000000000'   // the fixture demo's dashboard token (a demo-, never a real truck's)
const GIVEN = 'alex.visitor@example.com'            // what the visitor types into "Email me the link"

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${JSON.stringify(detail).slice(0, 700)}` : '')) } }
const evidence = {}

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
const WHO = { [KEY]: { name: 'Alex', slot: slotTimes[3] ?? slotTimes[0] ?? '12:30:00', items: [['Margherita', 9.5], ['Garlic Bread', 4.5]], number: '1' },
  [SAM]: { name: 'Sam', slot: slotTimes[4] ?? slotTimes[1] ?? '12:35:00', items: [['Margherita', 9.5]], number: '2' } }
const ORDER = (k, status) => ({ orderKey: k, number: WHO[k].number, name: WHO[k].name, slot: WHO[k].slot, status, items: WHO[k].items.map(([name]) => ({ name, quantity: 1 })), deals: [], createdAt: now.toISOString() })

const DASH_TRUCK = { id: 'demo-shot-truck', name: 'Demo Kitchen (shot01)', slug: SLUG, dashboard_token: DTOKEN, country: 'GB', currency: 'GBP', money: { currency: 'GBP', locale: 'en-GB' }, time: TIME,
  mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true, show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo',
  display_mode: 'grid', keep_screen_on: false, plan: 'demo', trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: 'Europe/London',
  phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' } }
const DASH_EVENT = { id: EVENT.id, truck_id: 'demo-shot-truck', event_date: ymd, venue_name: 'Market Square', venue_address: null, address: null, town: 'Royston', postcode: 'SG8 7AA',
  start_time: START, end_time: END, status: 'open', auto_open: false, auto_close: false, opened_at: now.toISOString(), closed_at: null, confirmed_at: now.toISOString(),
  customer_note: null, notes: null, source: null, van_id: 'van-shot', collection_interval_mins: 5, paused_until: null, extra_wait_mins: 0, order_ready_override: false }
const DASH_ORDER = (k, status) => ({ id: WHO[k].number, order_key: k, customer_name: WHO[k].name, customer_phone: null, customer_email: null, slot: WHO[k].slot, event_date: ymd, event_id: EVENT.id, van_id: 'van-shot',
  status, currency: 'GBP', country: 'GB', items: WHO[k].items.map(([name, unit_price]) => ({ name, quantity: 1, unit_price })), deals: [], total: WHO[k].items.reduce((a, [, p]) => a + p, 0), total_minor: Math.round(WHO[k].items.reduce((a, [, p]) => a + p, 0) * 100),
  notes: null, paid_at: null, collected_at: null, created_at: now.toISOString(), placed_at: now.toISOString(), payment_status: null, amount_paid: null, buzzer_number: null })
const present = state => Object.entries(state.orders).filter(([, s]) => s)
const DASH = state => ({ truck: DASH_TRUCK, orders: present(state).map(([k, s]) => DASH_ORDER(k, s)), slots: [], payments: {}, heldAuthorisations: [], paymentFailures: [],
  effectiveOrderReady: false, vanOrderReadyDefault: false, vanShowCookingStep: false, catConfigs: {}, activeVanCount: 1, vanBuzzerCount: null, requiresPin: false, userRole: 'owner',
  demo: { extraction_source: 'upload', expires_at: null, discovery_truck_id: null, public_ref: null, first_opened_at: null } })
const newState = (over = {}) => ({ orders: { [KEY]: null, [SAM]: null }, tokens: new Set(), actions: [], posts: [], emails: [], questions: [], companionGate: null, ...over })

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
      if (req.method() === 'GET') {
        if (u.searchParams.get('info') === '1') return json({ ok: true, extractionSource: 'upload' })
        const want = (u.searchParams.get('orders') || '').split(',').filter(Boolean)
        return json({ ok: true, orders: want.filter(k => state.orders[k]).map(k => ORDER(k, state.orders[k])) })
      }
      const body = JSON.parse(req.postData() || '{}')
      state.posts.push(body)
      if (body.action === 'open') return state.gone ? json({ ok: false, code: 'gone' }, 410) : json({ ok: true, restarted: false, source: 'landing', trialMonths: 3, time: TIME, truckName: 'Demo Kitchen', extractionSource: 'upload' })
      if (body.action === 'companion') {
        if (state.companionGate) await state.companionGate
        state.companionAt = Date.now()
        if (body.afterOrderKey !== KEY) return json({ ok: true, orderKey: null, skipped: 'after_is_companion' })
        state.orders[SAM] = 'confirmed'
        return json({ ok: true, orderKey: SAM })
      }
      if (body.action === 'email') { state.emails.push(body.email); return json({ ok: true, sent: true }) }
      return json({ ok: true })
    }
    if (u.pathname === '/api/dashboard') { state.tokens.add(u.searchParams.get('token')); return json(DASH(state)) }
    if (u.pathname === '/api/events/manage') return json({ events: [DASH_EVENT], order_counts: { [EVENT.id]: present(state).length } })
    if (u.pathname === '/api/events/affected-orders') return json({ orders: [] })
    if (u.pathname === '/api/event-types') return json({ ok: true, types: [] })
    if (u.pathname === '/api/manage') return json({ ok: true, vans: [{ id: 'van-shot', name: 'Van 1', active: true }] })
    if (u.pathname === '/api/dashboard/action') {
      const body = JSON.parse(req.postData() || '{}')
      const k = body.order_key ?? body.orderKey
      state.actions.push([body.action, k])
      if (k in state.orders && body.action === 'ready') state.orders[k] = 'ready'
      return json({ success: true, status: state.orders[k] })
    }
    if (u.pathname === '/api/auth/me') return json({ error: 'signed out' }, 401)
    if (u.pathname === '/api/demo/question') { state.questions.push(JSON.parse(req.postData() || '{}')); return json({ ok: true }) }
    if (u.pathname === '/api/demo') { state.builds = (state.builds || 0) + 1; return json({ ok: false }) }
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return errors
}
const sideways = page => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
const flat = s => (s || '').replace(/\s+/g, ' ').trim()
const inOrder = (text, parts) => { let at = 0; for (const p of parts) { const i = text.indexOf(p, at); if (i < 0) return false; at = i + p.length } return true }

async function css() {
  const postcss = (await import(path.join(REPO, 'node_modules/postcss/lib/postcss.mjs'))).default
  const tw = (await import(require.resolve('@tailwindcss/postcss', { paths: [REPO] }))).default
  const from = path.join(REPO, 'app/(app)/globals.css')
  const r = await postcss([tw({ base: REPO })]).process(fs.readFileSync(from, 'utf8').replace(/@import "leaflet[^"]*";/, ''), { from })
  return r.css
}
const ADMIN_DEMOS = {
  from: '2026-11-15', to: '2026-12-14', source: 'all', funnelAvailable: true,
  funnel: { build_started: 9, build_ok: 9, build_failed: 0, sample_used: 2, menu_viewed: 9, order_placed: 6, cooking_started: 0, ready_pressed: 5, signup_started: 3, signup_done: 1, followup_sent: 1, question_sent: 1, email_given: 4 },
  demos: [
    { truckId: 'demo-a1', createdAt: '2026-12-14T10:15:00Z', expiresAt: '2026-12-21T10:15:00Z', source: 'landing', email: 'k•••@example.com', emailGivenAt: '2026-12-14T10:21:00Z', device: 'phone', marketingOptIn: false, country: 'GB', truckName: null, itemsFound: 19, extraction: 'upload',
      files: [], ordered: true, finishedWalkthrough: true, startedSignup: false, signedUp: false, followupSentAt: null, questions: 0 },
    { truckId: 'demo-b2', createdAt: '2026-12-14T09:02:00Z', expiresAt: '2026-12-21T09:02:00Z', source: 'landing', email: null, emailGivenAt: null, device: 'laptop', marketingOptIn: false, country: 'IE', truckName: null, itemsFound: 12, extraction: 'upload',
      files: [], ordered: true, finishedWalkthrough: false, startedSignup: false, signedUp: false, followupSentAt: null, questions: 1 }],
}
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
const seed = (page, keys, companion) => page.addInitScript(([slug, ks, comp]) => {
  try { sessionStorage.setItem(`hg_demo_walk_orders_${slug}`, JSON.stringify(ks)); if (comp) sessionStorage.setItem(`hg_demo_walk_companion_${slug}`, JSON.stringify(comp)) } catch {}
}, [SLUG, keys, companion || null])
// The card's ACTION buttons (its item lines are buttons too — tap to strike — and are left out).
const cardButtons = (frame, k) => frame.locator(`#demo-order-${k} button`).evaluateAll(bs => bs.filter(b => b.getBoundingClientRect().width > 0).map(b => b.textContent.trim()).filter(x => !/^\d+×/.test(x)))
let gateRelease = null
const gate = state => { state.companionGate = new Promise(r => { gateRelease = r }) }

;(async () => {
  try { const r = await fetch(BASE, { method: 'HEAD' }); if (!r.ok && r.status >= 500) throw new Error(String(r.status)) }
  catch (e) { console.error(`🔴 no dev server at ${BASE} — start ONE with \`npm run dev\` first (${e.message})`); process.exit(1) }
  fs.mkdirSync(OUT, { recursive: true })
  const [styles, demosJs, walkJs, boardJs] = await Promise.all([css(), demosBundle(), walkBundle(), boardBundle()])
  const pages = { walk: html(styles, walkJs), board: html(styles, boardJs) }
  const LOCALES = ['en-GB', ...((/export const LANGUAGE_BASES[^=]*= \[([^\]]*)\]/.exec(fs.readFileSync(path.join(REPO, 'lib/i18n/locales.ts'), 'utf8')) || [])[1] || '').match(/'[^']+'/g).map(x => x.slice(1, -1))]
  const pw = require(path.join(REPO, 'node_modules/playwright'))
  for (const engine of (process.env.HG_ENGINES || 'webkit,chromium').split(',')) {
    const browser = await pw[engine].launch()
    const shot = (name, width) => path.join(OUT, `${engine}-${name}-${width}.png`)
    try {
      // ── 1 · the banner at 320 px in EVERY language: 44 px, one line, nothing cut — "Demo · Customer view" and (measured in the same
      //       place, same type) "Demo · Your screen"; the button never cut ──
      if (process.env.HG_SKIP_320) console.log(`  · ${engine} 320: skipped (HG_SKIP_320)`)
      else {
        const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, deviceScaleFactor: 1 })
        const bad = [], rows = [], pics = []
        for (const locale of LOCALES) {
          const msgs = JSON.parse(fs.readFileSync(path.join(REPO, 'messages', `${locale}.json`), 'utf8'))
          // demo-v3-2: just the marker ("Demo") in lib/demo-banner.ts's 18 languages; the button is the language's own "Start free →"
          const customer = bannerWords(msgs, locale, msgs.demoWalk.customerView), yourScreen = bannerWords(msgs, locale, msgs.demoWalk.yourScreen)
          const state = newState({ locale })
          const page = await ctx.newPage(); await wire(page, state, pages)
          await page.goto(`${BASE}/trucks/${SLUG}/order`, { waitUntil: 'load' })
          // One reload if the dev server was mid-compile (a slow first paint is not a banner fault; a second miss still fails the run).
          await page.waitForSelector('[data-demo-slim]', { timeout: 20000 })
            .catch(async () => { await page.reload({ waitUntil: 'load' }); await page.waitForSelector('[data-demo-slim]', { timeout: 30000 }) })
          await page.waitForFunction(l => document.documentElement.lang === l.slice(0, 2) || l === 'en-GB', locale, { timeout: 8000 }).catch(() => {})
          await page.waitForTimeout(250)
          const m = await page.evaluate(ys => {
            const s = document.querySelector('[data-demo-slim]'), btn = s?.querySelector('button'), txt = s?.querySelector('[data-demo-slim-text]')
            const sr = s.getBoundingClientRect(), br = btn.getBoundingClientRect()
            const fits = () => ({ cut: txt.scrollWidth > txt.clientWidth + 1, over: txt.scrollWidth - txt.clientWidth, oneLine: txt.getBoundingClientRect().height <= 22 })
            const a = { h: Math.round(sr.height), btnCut: btn.scrollWidth > btn.clientWidth + 1, btnInside: br.left >= sr.left - 0.5 && br.right <= sr.right + 0.5, btnOneLine: br.height <= 36, btnH: Math.round(br.height), label: btn.textContent, text: txt.textContent, ...fits() }
            const keep = txt.textContent; txt.textContent = ys; const b = fits(); txt.textContent = keep
            return { ...a, room: Math.round(txt.clientWidth), btnW: Math.round(br.width), screenText: ys, screenCut: b.cut, screenOver: b.over, screenOneLine: b.oneLine }
          }, yourScreen)
          m.wantText = customer; m.wantLabel = msgs.demoWalk.bannerStart
          m.wordsOk = m.text.trim() === customer && m.label.trim() === msgs.demoWalk.bannerStart.trim()
          rows.push({ locale, ...m })
          // the pictures: the banner as it is ("Customer view"), then with the "Your screen" text in the same place
          const slim = page.locator('[data-demo-slim]')
          const picCustomer = (await slim.screenshot()).toString('base64')
          await page.evaluate(ys => { document.querySelector('[data-demo-slim-text]').textContent = ys }, yourScreen)
          pics.push({ locale, customer: picCustomer, screen: (await slim.screenshot()).toString('base64') })
          if (!(m.h >= 42 && m.h <= 46 && !m.btnCut && m.btnInside && m.btnOneLine && m.oneLine && !m.cut && !m.screenCut && m.screenOneLine && m.wordsOk)) bad.push({ locale, ...m })
          await page.close()
        }
        evidence[`${engine}-320`] = rows
        // one contact sheet per engine: every language base, the customer banner and the your-screen banner side by side, at 320 px
        {
          const sheet = await ctx.newPage()
          await sheet.setViewportSize({ width: 820, height: 600 })
          await sheet.setContent(`<!doctype html><meta charset=utf-8><body style="margin:0;padding:12px;font:12px system-ui;background:#fff">
            <div style="display:grid;grid-template-columns:70px 320px 320px;gap:6px 12px;align-items:center">
            <b></b><b>Customer view · 320 px</b><b>Your screen · 320 px</b>
            ${pics.map(p => `<span>${p.locale}</span><img src="data:image/png;base64,${p.customer}" width=320><img src="data:image/png;base64,${p.screen}" width=320>`).join('')}
            </div></body>`)
          await sheet.screenshot({ path: path.join(OUT, `${engine}-banner-320-all-languages.png`), fullPage: true })
          await sheet.close()
        }
        // ⚠️ RE-PINNED (demo-v3-2, 14 December 2026): the button is every language's normal "Start free →" (demoWalk.bannerStart); the
        // 18 languages of lib/demo-banner.ts read only "Demo" — each banner's words checked exactly
        t(`${engine} 320 the banner is 44 px and ONE line — "Demo · Customer view" / "Demo · Your screen" (just "Demo" in lib/demo-banner.ts's ${MARKER_ONLY.size} languages) whole, the language's own "Start free →" never cut — in all ${LOCALES.length} language bases`, bad.length === 0, bad.slice(0, 8))
        await ctx.close()
      }

      if (process.env.HG_ONLY_320) continue
      // ── 2 · phone 390 ──
      {
        const width = 390
        const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2 })
        // (a) the two upload pop-ups: no email field, no tick box; the line under the button is just "Privacy policy"
        if (process.env.HG_SKIP_POPUPS) console.log(`  · ${engine} pop-ups: skipped (HG_SKIP_POPUPS)`)
        else {
          {
            const page = await ctx.newPage(); const state = newState(); const errors = await wire(page, state, pages)
            await page.goto(LIVE, { waitUntil: 'load', timeout: 240000 })
            await page.click('#hero-cta'); await page.waitForSelector('.hg-demo-modal [role=dialog]', { timeout: 30000 }); await page.waitForTimeout(400)
            const m = await page.evaluate(() => { const d = document.querySelector('.hg-demo-modal [role=dialog]'); return { email: d.querySelectorAll('input[type=email]').length, box: d.querySelectorAll('input[type=checkbox]').length, privacy: d.querySelector('[data-demo-privacy]')?.innerText.trim(), text: d.innerText } })
            await page.fill('.hg-demo-modal textarea', 'Margherita 8.50').catch(() => {})
            const can = await page.locator('.hg-demo-modal button:has-text("Build my demo")').isEnabled().catch(() => null)
            t(`${engine} ${width} the live upload pop-up: no email field, no "occasional tips" box, the line is just "Privacy policy"; "Build my demo" needs only a menu`,
              m.email === 0 && m.box === 0 && m.privacy === 'Privacy policy' && !/occasional tips|email you a link/i.test(m.text) && can === true && !errors.length, { ...m, text: undefined, can, errors })
            await page.screenshot({ path: shot('popup-live', width) })
            await page.close()
          }
          {
            const page = await ctx.newPage(); const state = newState(); const errors = await wire(page, state, pages)
            await page.goto(PREVIEW, { waitUntil: 'load', timeout: 240000 })
            await page.locator('[data-landing-header] [data-landing-cta]').locator('visible=true').first().click()
            await page.waitForSelector('[data-upload-popup] [role=dialog]', { timeout: 30000 }); await page.waitForTimeout(400)
            const m = await page.evaluate(() => { const d = document.querySelector('[data-upload-popup] [role=dialog]'); const b = d.querySelector('[data-upload-build]'); return { email: d.querySelectorAll('input[type=email]').length, box: d.querySelectorAll('input[type=checkbox]').length, note: b?.nextElementSibling?.innerText.trim(), text: d.innerText } })
            t(`${engine} ${width} the new landing's upload pop-up: no email field, no tick box; the line under "Build my demo →" is just "Privacy policy"`,
              m.email === 0 && m.box === 0 && m.note === 'Privacy policy' && !/occasional tips|email you/i.test(m.text) && !errors.length, { ...m, text: undefined, errors })
            await page.screenshot({ path: shot('popup-new', width) })
            await page.close()
          }
        }
        // (b) the customer menu and checkout: the banner, no step bar, no "Order from", no payment wording, "Alex", no email field
        {
          const page = await ctx.newPage(); const state = newState(); const errors = await wire(page, state, pages)
          await page.goto(`${BASE}/trucks/${SLUG}/order`, { waitUntil: 'load' }); await page.waitForSelector('[data-demo-slim]'); await page.waitForTimeout(500)
          const m = await page.evaluate(() => ({ text: document.querySelector('[data-demo-slim-text]')?.textContent, btn: document.querySelector('[data-demo-slim] button')?.textContent, h: Math.round(document.querySelector('[data-demo-slim]').getBoundingClientRect().height),
            step: document.querySelectorAll('[data-demo-step]').length, orderFrom: [...document.querySelectorAll('h1')].some(h => /Order from/.test(h.textContent)), banner: document.querySelectorAll('[data-demo-banner-message]').length,
            centred: (() => { const s = document.querySelector('[data-demo-slim]').getBoundingClientRect(), a = document.querySelector('[data-demo-slim-text]').getBoundingClientRect(), b = document.querySelector('[data-demo-slim] button').getBoundingClientRect(); return Math.abs((a.left - s.left) - (s.right - b.right)) <= 3 })() }))
          t(`${engine} ${width} the customer menu: the banner "Demo · Customer view" + "Start free →", 44 px, centred; no step bar, no "Order from …" heading, no old banner`,
            m.text === 'Demo · Customer view' && /Start free →/.test(m.btn || '') && m.h === 44 && m.centred && m.step === 0 && !m.orderFrom && m.banner === 0 && !(await sideways(page)) && !errors.length, { ...m, errors })
          await page.screenshot({ path: shot('order-menu', width) })
          await page.locator('button', { hasText: /^\+$|^Add$/ }).first().click().catch(() => {})
          await page.waitForTimeout(300)
          const toCheckout = page.locator('button', { hasText: /Review/i }).first()
          if (await toCheckout.count()) await toCheckout.click().catch(() => {})
          await page.waitForSelector('input[placeholder="Alex"]', { timeout: 10000 }).catch(() => {})
          await page.waitForTimeout(400)
          const c = await page.evaluate(() => ({ alex: !!document.querySelector('input[placeholder="Alex"]'), email: document.querySelectorAll('input[type=email]').length, panel: document.querySelectorAll('[data-demo-payment]').length,
            pay: (document.body.innerText.match(/Customers pay here|Pay at the truck|pay at the truck|Pay by card|pay by card|Pay now|pay when you collect/g) || []) }))
          t(`${engine} ${width} the checkout: the name a grey "Alex" placeholder, no email field, no payment panel and no payment line or choice anywhere`,
            c.alex && c.email === 0 && c.panel === 0 && c.pay.length === 0 && !errors.length, { ...c, errors })
          await page.screenshot({ path: shot('order-checkout', width), fullPage: true })
          await page.close()
        }
        // (c) "Your screen": only the order cards; Ready only; the second order ~4 s later with an outline; after Ready the sheet; email sent
        {
          const state = newState({ orders: { [KEY]: 'confirmed', [SAM]: null } }); gate(state)
          const page = await ctx.newPage(); const errors = await wire(page, state, pages)
          await seed(page, [KEY])
          await page.goto(`${BASE}/try/${SLUG}?view=kitchen`, { waitUntil: 'load' })
          await page.locator(`#demo-order-${KEY}`).waitFor({ timeout: 25000 })
          const shownAt = Date.now()
          await page.waitForTimeout(700)
          const v = await page.evaluate(() => ({ banner: document.querySelector('[data-demo-screen-banner] [data-demo-slim-text]')?.textContent, h: Math.round(document.querySelector('[data-demo-screen-banner]')?.getBoundingClientRect().height || 0),
            body: document.querySelector('[data-kitchen]')?.innerText || '', bubble: document.querySelectorAll('[data-speech-bubble]').length, header: document.querySelectorAll('[data-demo-marker]').length }))
          const btns = await cardButtons(page, KEY)
          t(`${engine} ${width} "Your screen": the banner "Demo · Your screen" + Start free, and ONLY the order card — no tabs, event bar, counters, QR, Prep, settings, guide bubble; the card's only button is Ready`,
            v.banner === 'Demo · Your screen' && v.h === 44 && v.bubble === 0 && v.header === 0 && !/\+ Add order|Menu & Stock|Settings|Prep|QR|Order link|New orders|Confirmed/i.test(v.body) && btns.length === 1 && /Ready$/.test(btns[0]) && !errors.length, { v: { ...v, body: v.body.slice(0, 300) }, btns, errors })
          await page.screenshot({ path: shot('screen-before', width) })
          gateRelease()
          await page.locator(`#demo-order-${SAM}`).waitFor({ timeout: 15000 })
          await page.waitForTimeout(500)
          const delay = (state.companionAt - shownAt) / 1000
          const f = await page.evaluate(([k, s]) => { const a = document.getElementById(`demo-order-${k}`), b = document.getElementById(`demo-order-${s}`); return { flash: b.classList.contains('demo-walk-flash'), below: b.getBoundingClientRect().top > a.getBoundingClientRect().top - 1 || b.getBoundingClientRect().left > a.getBoundingClientRect().left, shadow: getComputedStyle(b).boxShadow } }, [KEY, SAM])
          const comp = state.posts.find(p => p.action === 'companion')
          t(`${engine} ${width} …the second order ("Sam") slides in under theirs ${delay.toFixed(1)} s after theirs appeared (≈ 4 s), with the orange outline; asked once, for THEIR order`,
            delay >= 3.5 && delay <= 6 && f.flash && f.below && /rgb\(249, 115, 22/.test(f.shadow) && comp?.afterOrderKey === KEY && state.posts.filter(p => p.action === 'companion').length === 1, { delay, f, comp })
          await page.screenshot({ path: shot('screen-second', width) })
          await page.waitForTimeout(3600)
          const faded = await page.evaluate(s => { const b = document.getElementById(`demo-order-${s}`); return { flash: b.classList.contains('demo-walk-flash'), shadow: getComputedStyle(b).boxShadow } }, SAM)
          t(`${engine} ${width} …the outline is gone about 3 s later`, !faded.flash || /rgba\(249, 115, 22, 0\)|none/.test(faded.shadow), faded)
          await page.locator(`#demo-order-${KEY} button`, { hasText: 'Ready' }).first().click()
          try { await page.waitForSelector('[data-walk-sheet]', { timeout: 15000 }) } catch (e) {
            await page.screenshot({ path: path.join(OUT, `debug-${engine}-sheet.png`) })
            console.log('DEBUG', JSON.stringify({ actions: state.actions, posts: state.posts, orders: state.orders, errors, card: await page.locator(`#demo-order-${KEY}`).innerText().catch(() => null) }).slice(0, 3000)); throw e
          }
          await page.waitForTimeout(800)
          const sh = flat(await page.locator('[data-walk-sheet]').innerText())
          const after = await cardButtons(page, KEY)
          t(`${engine} ${width} after the REAL Ready: their card is the green Ready state with NO Cash / Card & collected; the sheet: "Your ordering system is ready" · "Start free – 3 months free" · "No card needed" · "Email me the link" + Send · "Try another order" · "Questions?"`,
            after.length === 0 && inOrder(sh, ['Your ordering system is ready', 'Start free – 3 months free', 'No card needed', 'Email me the link', 'Send', 'Try another order', 'Questions?'])
            && state.actions.some(([a, k]) => a === 'ready' && k === KEY) && !(await sideways(page)) && !errors.length, { after, sh, errors })
          await page.screenshot({ path: shot('after-ready', width) })
          await page.locator('[data-walk-sheet] input[type=email]').fill('not-an-email')
          await page.locator('[data-walk-sheet] button[type=submit]').click(); await page.waitForTimeout(300)
          const inv = { sent: state.emails.length, valid: await page.locator('[data-walk-sheet] input[type=email]').evaluate(e => e.checkValidity()), text: flat(await page.locator('[data-walk-sheet]').innerText()) }
          await page.locator('[data-walk-sheet] input[type=email]').fill(GIVEN)
          await page.locator('[data-walk-sheet] button[type=submit]').click()
          await page.waitForSelector('[data-walk-sheet] [data-email-sent]', { timeout: 10000 }); await page.waitForTimeout(300)
          const kept = await page.evaluate(s => sessionStorage.getItem(`hg_demo_walk_email_${s}`), SLUG)
          t(`${engine} ${width} "Email me the link": a bad address is refused in the page (nothing sent), a good one is sent once (action 'email'), kept in this browser, and shows "✓ Sent"`,
            inv.sent === 0 && (!inv.valid || /valid email/i.test(inv.text)) && state.emails.length === 1 && state.emails[0] === GIVEN && kept === GIVEN && flat(await page.locator('[data-email-sent]').innerText()) === '✓ Sent', { inv, emails: state.emails, kept })
          await page.screenshot({ path: shot('email-sent', width) })
          await page.locator('[data-walk-sheet] [data-questions-link]').click()
          await page.locator('[data-question="sheet"]').waitFor({ timeout: 10000 })
          const qe = await page.locator('[data-question-email]').inputValue()
          t(`${engine} ${width} …"Questions?" then opens with that email filled in`, qe === GIVEN, qe)
          await page.close()
        }
        // (d) "Try another order" clears Sam's order; the next run makes a fresh one
        {
          const state = newState({ orders: { [KEY]: 'ready', [SAM]: 'confirmed' } })
          const page = await ctx.newPage(); await wire(page, state, pages)
          await seed(page, [KEY, SAM], { after: KEY, key: SAM })
          await page.goto(`${BASE}/try/${SLUG}?view=kitchen`, { waitUntil: 'load' })
          await page.waitForSelector('[data-walk-sheet]', { timeout: 25000 })
          const before = await page.evaluate(s => ({ keys: sessionStorage.getItem(`hg_demo_walk_orders_${s}`), comp: sessionStorage.getItem(`hg_demo_walk_companion_${s}`) }), SLUG)
          await page.evaluate(() => { const a = document.querySelector('[data-try-another]'); a.addEventListener('click', e => e.preventDefault(), { capture: false }); a.click() })
          await page.waitForTimeout(300)
          const afterIt = await page.evaluate(s => ({ keys: sessionStorage.getItem(`hg_demo_walk_orders_${s}`), comp: sessionStorage.getItem(`hg_demo_walk_companion_${s}`) }), SLUG)
          t(`${engine} ${width} after a reload Sam's order is still not taken for theirs (the sheet stays theirs); "Try another order" takes Sam's order off this tab's board and keeps no companion for the next order`,
            JSON.parse(before.keys).includes(SAM) && !JSON.parse(afterIt.keys).includes(SAM) && JSON.parse(afterIt.keys).includes(KEY) && !(afterIt.comp && JSON.parse(afterIt.comp).key), { before, afterIt })
          await page.close()
        }
        // (e) the expired demo: "This demo has ended", "Build a new demo", "Questions?"
        {
          const state = newState({ gone: true })
          const page = await ctx.newPage(); const errors = await wire(page, state, pages)
          await page.goto(`${BASE}/try/${SLUG}`, { waitUntil: 'load' })
          await page.waitForSelector('[data-demo-gone]', { timeout: 20000 })
          const g = flat(await page.locator('[data-demo-gone]').innerText())
          t(`${engine} ${width} the expired page unchanged: "This demo has ended", "Build a new demo", "Questions?"`, g === 'This demo has ended Build a new demo Questions?' && !errors.length, { g, errors })
          await page.close()
        }
        // (f) Admin › Demos: the "Emails given" tile, Device and Email given per demo
        {
          const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message))
          await page.setContent(html(styles, demosJs, 'background:#F9F9F9'), { waitUntil: 'load' }); await page.waitForSelector('html[data-ready]'); await page.waitForSelector('[data-demos-funnel]')
          const a = await page.evaluate(() => ({ tile: document.querySelector('[data-funnel-tile="email_given"]')?.textContent, label: document.querySelector('[data-funnel-tile="email_given"]')?.previousElementSibling?.textContent,
            given: [...document.querySelectorAll('[data-demo-email-given]')].filter(e => e.getBoundingClientRect().width > 0).map(e => e.textContent) }))
          t(`${engine} ${width} Admin › Demos (phone): the "Emails given" tile (4) and each demo's email-given time`, a.tile === '4' && a.label === 'Emails given' && a.given.length === 1 && !errors.length, { a, errors })
          await page.screenshot({ path: shot('admin-demos', width), fullPage: true })
          await page.close()
        }
        await ctx.close()
      }

      // ── 3 · 1023: one pixel under the breakpoint gets the phone flow (B1) ──
      {
        const ctx = await browser.newContext({ viewport: { width: 1023, height: 768 }, deviceScaleFactor: 1 })
        const state = newState({ orders: { [KEY]: 'confirmed', [SAM]: null } })
        const page = await ctx.newPage(); const errors = await wire(page, state, pages)
        await seed(page, [KEY])
        await page.goto(`${BASE}/try/${SLUG}?view=kitchen`, { waitUntil: 'load' })
        await page.locator(`#demo-order-${KEY}`).waitFor({ timeout: 25000 })
        const mode = await page.evaluate(() => document.querySelector('[data-walkthrough]')?.getAttribute('data-walkthrough'))
        const open = state.posts.find(p => p.action === 'open')
        t(`${engine} 1023 (one pixel under the breakpoint) gets the phone flow ("${mode}"), recorded as device "${open?.device}"`, mode === 'phone' && open?.device === 'phone' && !(await sideways(page)) && !errors.length, { mode, open, errors })
        await page.close(); await ctx.close()
      }

      // ── 4 · laptop / tablet side by side: 1024 (iPad landscape, 1024 × 768), 1512, 1920 ──
      for (const width of [1024, 1512, 1920]) {
        const ctx = await browser.newContext({ viewport: { width, height: width === 1024 ? 768 : width >= 1920 ? 1080 : 945 }, deviceScaleFactor: 1 })
        // (a) before ordering
        {
          const state = newState()
          const page = await ctx.newPage(); const errors = await wire(page, state, pages)
          await seed(page, [])
          await page.goto(`${BASE}/try/${SLUG}`, { waitUntil: 'load' })
          const k = page.frameLocator('iframe[src$="/dashboard"]'), ph = page.frameLocator('iframe[src*="/order"]')
          await k.locator('[data-board-empty]').waitFor({ timeout: 25000 })
          await ph.locator('h2, h1, [data-menu-item], button').first().waitFor({ timeout: 25000 }).catch(() => {})
          await page.waitForTimeout(1200)
          const m = await page.evaluate(() => ({ top: (document.querySelector('[data-demo-topbar]')?.innerText || '').replace(/\s+/g, ' ').trim(), pill: document.querySelector('[data-demo-pill]')?.textContent,
            logo: !!document.querySelector('[data-demo-topbar] svg, [data-demo-topbar] img'), stepBar: document.querySelectorAll('[data-step-bar]').length, labels: [...document.querySelectorAll('p.uppercase')].map(e => e.textContent),
            phoneW: Math.round(document.querySelector('[data-phone-frame]').getBoundingClientRect().width), dashW: Math.round(document.querySelector('[data-kitchen] iframe').getBoundingClientRect().width) }))
          const tabs = await k.locator('button').evaluateAll(bs => bs.filter(b => b.getBoundingClientRect().width > 0).map(b => b.textContent.trim()))
          const empty = await k.locator('[data-board-empty]').textContent()
          const frameBanner = await ph.locator('[data-demo-slim]').count()
          const kBody = await k.locator('body').innerText()
          t(`${engine} ${width} laptop before ordering: the top bar (logo, "Demo" pill, "Start free – 3 months free →"), no step bar; "Customer's phone" / "Your dashboard"; no banner in the phone frame; the dashboard: only Orders and + Add order, no Menu & Stock / Settings / QR / Order link, "Waiting for your first order"`,
            m.logo && m.pill === 'Demo' && /Start free – 3 months free →/.test(m.top) && m.stepBar === 0 && m.labels.includes('Customer’s phone') && m.labels.includes('Your dashboard') && frameBanner === 0
            && tabs.some(x => /^Orders/.test(x)) && tabs.includes('+ Add order') && !tabs.some(x => /Menu & Stock|^Settings$/.test(x)) && !/Order link|QR code/.test(kBody) && empty === 'Waiting for your first order' && !errors.length,
            { ...m, tabs, empty, frameBanner, errors })
          evidence[`${engine}-${width}-widths`] = { phone: m.phoneW, dashboard: m.dashW }
          await page.screenshot({ path: shot('laptop-before', width) })
          await page.close()
        }
        // (b) after ordering, the second order; (c) after Ready, the band; (d) the + Add order tab
        {
          const state = newState({ orders: { [KEY]: 'confirmed', [SAM]: null } })
          const page = await ctx.newPage(); const errors = await wire(page, state, pages)
          await seed(page, [KEY])
          await page.goto(`${BASE}/try/${SLUG}`, { waitUntil: 'load' })
          const k = page.frameLocator('iframe[src$="/dashboard"]')
          await k.locator(`#demo-order-${KEY}`).waitFor({ timeout: 25000 })
          await k.locator(`#demo-order-${SAM}`).waitFor({ timeout: 20000 })
          await page.waitForTimeout(600)
          const b1 = await cardButtons(k, KEY)
          const open = state.posts.find(p => p.action === 'open')
          const flash = await k.locator(`#demo-order-${SAM}`).evaluate(e => e.classList.contains('demo-walk-flash'))
          t(`${engine} ${width} …after ordering: their order with its REAL Edit / Cancel / Ready, then Sam's order outlined; no guide bubble; device "laptop"`,
            b1.some(x => /Edit/.test(x)) && b1.some(x => /Cancel/.test(x)) && b1.some(x => /Ready$/.test(x)) && flash && (await k.locator('[data-speech-bubble]').count()) === 0 && open?.device === 'laptop' && !errors.length, { b1, flash, open, errors })
          await page.screenshot({ path: shot('laptop-second', width) })
          evidence[`${engine}-${width}-cards`] = await k.locator('[id^="demo-order-"]').evaluateAll(cs => cs.map(c => Math.round(c.getBoundingClientRect().width)))
          if (width === 1024) {   // B1: the phone frame and the cards at iPad landscape (the narrowest side by side)
            const w = evidence[`${engine}-1024-widths`], cards = evidence[`${engine}-1024-cards`]
            console.log(`  · ${engine} B1 at 1024: phone frame ${w.phone} px, dashboard ${w.dashboard} px, order cards ${cards.join(' / ')} px`)
            t(`${engine} 1024 B1: the phone frame is not narrower than 280 px (${w.phone}) and the order cards are not cramped (${cards.join(' / ')} px, two to a row) — side by side stays from 1024`, w.phone >= 280 && cards.every(c => c >= 220), { w, cards })
          }
          await k.locator(`#demo-order-${KEY} button`, { hasText: 'Ready' }).first().click()
          await page.waitForSelector('[data-walk-band]', { timeout: 15000 }); await page.waitForTimeout(800)
          const band = flat(await page.locator('[data-walk-band]').innerText())
          const phr = flat(await page.locator('[data-phone-ready]').innerText())
          const after = await cardButtons(k, KEY)
          t(`${engine} ${width} …after the REAL Ready: the phone frame shows only "Order ready"; the band "Your ordering system is ready" · Start free – 3 months free ("No card needed" under it) · "Order again" · "Email me the link" · "Questions?"; no Cash / Card & collected`,
            /^✓ ?Order ready$/.test(phr) && inOrder(band, ['Your ordering system is ready', 'Start free – 3 months free', 'No card needed', 'Order again', 'Email me the link', 'Questions?']) && !after.some(x => /Cash|Card|collected/i.test(x)) && !(await sideways(page)) && !errors.length, { phr, band, after, errors })
          await page.screenshot({ path: shot('laptop-after-ready', width) })
          await page.locator('[data-email-link]').click()
          await page.locator('[data-email-box="band"] input[type=email]').fill(GIVEN)
          await page.locator('[data-email-box="band"] button[type=submit]').click()
          await page.waitForSelector('[data-walk-band] [data-email-sent]', { timeout: 10000 }); await page.waitForTimeout(300)
          t(`${engine} ${width} …"Email me the link" opens the box in the band; sent once, "✓ Sent"`, state.emails.length === 1 && state.emails[0] === GIVEN, state.emails)
          await page.screenshot({ path: shot('laptop-email-sent', width) })
          await k.locator('button', { hasText: '+ Add order' }).first().click()
          await page.waitForTimeout(1200)
          const addBody = await k.locator('body').innerText()
          t(`${engine} ${width} the + Add order tab opens (the real Add order panel), still no Menu & Stock / Settings`, /Margherita/.test(addBody) && !/Menu & Stock/.test(addBody) && !errors.length, { addBody: addBody.slice(0, 200), errors })
          await page.screenshot({ path: shot('laptop-add-order', width) })
          await page.close()
        }
        // Admin › Demos (laptop): the tile and the two columns
        if (width === 1512) {
          const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message))
          await page.setContent(html(styles, demosJs, 'background:#F9F9F9'), { waitUntil: 'load' }); await page.waitForSelector('html[data-ready]'); await page.waitForSelector('[data-demos-funnel]')
          const a = await page.evaluate(() => ({ tile: document.querySelector('[data-funnel-tile="email_given"]')?.textContent, th: [...document.querySelectorAll('th')].map(e => e.textContent.trim()),
            device: [...document.querySelectorAll('[data-demo-device]')].filter(e => e.getBoundingClientRect().width > 0).map(e => e.textContent), given: [...document.querySelectorAll('td[data-demo-email-given]')].map(e => e.textContent) }))
          t(`${engine} ${width} Admin › Demos: the "Emails given" tile (4); the Device column (Phone, Laptop) and the Email given column`,
            a.tile === '4' && a.th.includes('Device') && a.th.includes('Email given') && JSON.stringify(a.device) === '["Phone","Laptop"]' && a.given.length === 2 && a.given[1] === '—' && !errors.length, { a, errors })
          await page.screenshot({ path: shot('admin-demos', width), fullPage: true })
          await page.close()
        }
        await ctx.close()
      }

    } finally { await browser.close() }
  }
  // A partial run (HG_ENGINES, HG_ONLY_320, HG_SKIP_320) keeps the evidence already on file for what it did not measure.
  let kept = {}
  try { kept = JSON.parse(fs.readFileSync(path.join(OUT, 'evidence.json'), 'utf8')) } catch {}
  fs.writeFileSync(path.join(OUT, 'evidence.json'), JSON.stringify({ ...kept, ...evidence }, null, 1))
  console.log(`\n${fail ? '🔴' : '✅'} demo-2-screens: ${pass} passed, ${fail} failed — ${OUT}`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
