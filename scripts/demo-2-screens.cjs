#!/usr/bin/env node
// scripts/demo-2-screens.cjs — demo-2 (30 October 2026, docs/demo-2-report.md): the new demo in a real browser, FIXTURE
// DATA ONLY, in WebKit and Chromium at 390 and 1512.
// ⛔ demo-kitchen-2 (7 December 2026, docs/demo-kitchen-2-report.md): REWRITTEN for the REAL kitchen screen. Step 2 is now the
// KDS itself (components/demo/DemoKitchen.tsx), so the shots are: the kitchen with the guide, while cooking, step 3, and
// Admin › Demos — written to docs/demo-kitchen-2/. ⚠️ The walkthrough's token lookup happens on the SERVER against the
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
const OUT = path.join(REPO, 'docs/demo-kitchen-2')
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

// ── demo-kitchen-2: the REAL kitchen screen's own API, answered from the same fixture order ──
const KDS_EVENT = { id: EVENT.id, truck_id: 'demo-shot-truck', event_date: ymd, venue_name: 'Market Square', venue_address: null, address: null, town: 'Royston', postcode: 'SG8 7AA',
  start_time: START, end_time: END, status: 'open', auto_open: false, auto_close: false, opened_at: now.toISOString(), closed_at: null, confirmed_at: now.toISOString(),
  customer_note: null, notes: null, source: null, van_id: 'van-shot', collection_interval_mins: 5, paused_until: null, extra_wait_mins: 0 }
const KDS_TRUCK = { id: 'demo-shot-truck', name: 'Demo Kitchen (shot01)', slug: SLUG, dashboard_token: DTOKEN, country: 'GB', currency: 'GBP', money: { currency: 'GBP', locale: 'en-GB' }, time: TIME,
  mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true, show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: true, crew_mode: 'full',
  display_mode: 'grid', keep_screen_on: false, plan: 'demo', trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: 'Europe/London' }
const KDS_ORDER = status => ({ id: '1', order_key: KEY, customer_name: 'Alex', customer_phone: null, customer_email: null, slot: ORDER('x').slot, event_date: ymd, event_id: EVENT.id, van_id: 'van-shot',
  status, currency: 'GBP', country: 'GB', items: [{ name: 'Margherita', quantity: 1, unit_price: 9.5 }, { name: 'Garlic Bread', quantity: 1, unit_price: 4.5 }], deals: [], total: 14, total_minor: 1400,
  notes: null, paid_at: null, collected_at: null, created_at: now.toISOString(), placed_at: now.toISOString(), payment_status: null, amount_paid: null, buzzer_number: null })
const DASH = state => ({ truck: KDS_TRUCK, orders: state.order ? [KDS_ORDER(state.order)] : [], payments: {}, heldAuthorisations: [], paymentFailures: [], vanShowCookingStep: true,
  catConfigs: {}, categoryOrder: ['Pizza', 'Sides', 'Drinks'], itemCategoryMap: { Margherita: 'Pizza', 'Garlic Bread': 'Sides' }, activeVanCount: 1, vanBuzzerCount: 0, requiresPin: false,
  demo: { extraction_source: 'upload', expires_at: null, discovery_truck_id: null, public_ref: null, first_opened_at: null } })

/** Answers every /api call from fixtures; aborts anything that would leave the machine. Serves the BUNDLED walkthrough pages. */
async function wire(page, state, pages) {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') (state.logs ||= []).push(m.text().slice(0, 200)) })
  await page.route('**/*', async route => {
    const req = route.request()
    const u = new URL(req.url())
    const local = u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1'
    if (!local) return route.abort()
    if (u.pathname === `/try/${SLUG}`) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pages.walk })
    if (u.pathname === `/try/${SLUG}/kitchen`) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pages.kitchen })
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/events') return json({ truck_slug: SLUG, truck_name: MENU.truck.name, events: [EVENT], next_event: EVENT, time: TIME })
    if (u.pathname.startsWith(`/api/menu/`)) return json(MENU)
    if (u.pathname.startsWith(`/api/slots/`)) return json(SLOTS)
    if (u.pathname === '/api/demo/walkthrough') {
      if (req.method() === 'GET') return json(u.searchParams.get('info') === '1' ? { ok: true, extractionSource: 'upload' } : { ok: true, orders: state.order ? [ORDER(state.order)] : [] })
      const body = JSON.parse(req.postData() || '{}')
      if (body.action === 'open') return json({ ok: true, restarted: false, source: 'landing', trialMonths: 3, time: TIME, truckName: 'Demo Kitchen', extractionSource: 'upload' })
      return json({ ok: true })
    }
    // The real kitchen screen (its token is the fixture demo's): its board, its events, its two buttons.
    if (u.pathname === '/api/dashboard') { state.tokens.add(u.searchParams.get('token')); return json(DASH(state)) }
    if (u.pathname === '/api/events/manage') return json({ events: [KDS_EVENT], order_counts: { [EVENT.id]: state.order ? 1 : 0 } })
    if (u.pathname === '/api/events/affected-orders') return json({ orders: [] })
    if (u.pathname === '/api/dashboard/action') {
      const body = JSON.parse(req.postData() || '{}')
      state.actions.push(body.action)
      if (body.action === 'cooking') state.order = 'cooking'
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
const ADMIN_DATA = {
  from: '2026-11-08', to: '2026-12-07', source: 'all', funnelAvailable: true,
  funnel: { build_started: 41, build_ok: 37, build_failed: 4, sample_used: 6, menu_viewed: 35, order_placed: 22, cooking_started: 19, ready_pressed: 17, signup_started: 6, signup_done: 3, followup_sent: 12 },
  demos: [
    { truckId: 'demo-a1', createdAt: '2026-12-06T19:15:00Z', expiresAt: '2026-12-07T19:15:00Z', source: 'landing', email: 'visitor@example.com', marketingOptIn: false, country: 'BE', truckName: null, itemsFound: 19, extraction: 'upload',
      files: [{ path: 'demo-a1/1765048500000-menu.jpg', name: 'menu.jpg', size: 2400000 }], ordered: false, finishedWalkthrough: false, startedSignup: false, signedUp: false, followupSentAt: '2026-12-07T09:00:00Z' },
    { truckId: 'demo-a2', createdAt: '2026-12-05T10:40:00Z', expiresAt: '2026-12-19T10:40:00Z', source: 'landing', email: 'sam@example.com', marketingOptIn: true, country: 'NL', truckName: 'Frietkot Sam', itemsFound: 23, extraction: 'upload',
      files: [], ordered: true, finishedWalkthrough: true, startedSignup: true, signedUp: false, followupSentAt: '2026-12-05T11:00:00Z' },
    { truckId: 'demo-a3', createdAt: '2026-12-03T15:05:00Z', expiresAt: '2027-01-02T15:05:00Z', source: 'outreach', email: null, marketingOptIn: false, country: 'GB', truckName: 'Between Buns', itemsFound: 31, extraction: 'upload',
      files: [{ path: 'demo-a3/1764774300000-menu.pdf', name: 'menu.pdf', size: 820000 }], ordered: false, finishedWalkthrough: false, startedSignup: false, signedUp: false, followupSentAt: null },
  ],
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
    // A dummy LOCAL Supabase address: the kitchen screen builds its browser client at load (realtime), and it must reach nothing.
    define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_SIGNUP_PUBLIC': '"true"', 'process.env.NEXT_PUBLIC_SUPABASE_URL': '"http://supabase.localhost:54321"',
      'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': '"harness-not-a-key"', 'process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY': '"harness-not-a-key"' }, banner: { js: 'window.process = window.process || { env: {} };' } })
  fs.rmSync(dir, { recursive: true, force: true })
  return r.outputFiles[0].text
}
const adminBundle = () => bundleEntry(`import { createRoot } from 'react-dom/client'
import DemosTab from '@/components/admin/DemosTab'
const DATA = ${JSON.stringify(ADMIN_DATA)}
window.fetch = async () => new Response(JSON.stringify(DATA), { status: 200, headers: { 'Content-Type': 'application/json' } })
createRoot(document.getElementById('root')!).render(<div className="w-full px-3 sm:px-6 lg:px-8 py-6"><DemosTab /></div>)
setTimeout(() => document.documentElement.setAttribute('data-ready', '1'), 400)`)
// The REAL walkthrough (as app/(app)/try/[slug]/page.tsx renders it: the token only on ?view=kitchen) and the REAL framed kitchen page.
const walkBundle = () => bundleEntry(`import { createRoot } from 'react-dom/client'
import { I18nProvider } from '@/lib/i18n/client'
import { NAMESPACES } from '@/lib/i18n/namespaces'
import { DemoWalkthrough } from '@/components/demo/DemoWalkthrough'
const kitchenToken = new URLSearchParams(location.search).get('view') === 'kitchen' ? ${JSON.stringify(DTOKEN)} : null
createRoot(document.getElementById('root')!).render(<I18nProvider namespaces={NAMESPACES.walkthrough}><DemoWalkthrough slug=${JSON.stringify(SLUG)} kitchenToken={kitchenToken} /></I18nProvider>)`)
const kitchenBundle = () => bundleEntry(`import { createRoot } from 'react-dom/client'
import { I18nProvider } from '@/lib/i18n/client'
import { NAMESPACES } from '@/lib/i18n/namespaces'
import { DemoKitchen } from '@/components/demo/DemoKitchen'
createRoot(document.getElementById('root')!).render(<I18nProvider namespaces={NAMESPACES.walkthrough}><div className="w-screen h-dvh overflow-hidden m-0 p-0 bg-slate-50" data-demo-kitchen-page><DemoKitchen token=${JSON.stringify(DTOKEN)} slug=${JSON.stringify(SLUG)} mode="frame" /></div></I18nProvider>)`)
const html = (styles, js, bodyStyle = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>HatchGrab demo</title><style>${styles}</style><style>body{margin:0;font-family:-apple-system,system-ui,"Segoe UI",Roboto,sans-serif;${bodyStyle}}</style></head><body><div id="root"></div><script>${js.replace(/<\/script/g, '<\\/script')}</script></body></html>`

;(async () => {
  try { const r = await fetch(BASE, { method: 'HEAD' }); if (!r.ok && r.status >= 500) throw new Error(String(r.status)) }
  catch (e) { console.error(`🔴 no dev server at ${BASE} — start ONE with \`npm run dev\` first (${e.message})`); process.exit(1) }
  fs.mkdirSync(OUT, { recursive: true })
  const [styles, adminJs, walkJs, kitchenJs] = await Promise.all([css(), adminBundle(), walkBundle(), kitchenBundle()])
  const adminHtml = html(styles, adminJs, 'background:#F9F9F9')
  const pages = { walk: html(styles, walkJs), kitchen: html(styles, kitchenJs) }
  const pw = require(path.join(REPO, 'node_modules/playwright'))
  for (const engine of ['webkit', 'chromium']) {
    const browser = await pw[engine].launch()
    try {
      for (const width of [390, 1512]) {
        const phone = width < 1024
        const shot = (name) => path.join(OUT, `${engine}-${name}-${width}.png`)
        const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 945 }, deviceScaleFactor: phone ? 2 : 1 })
        // ── 1 · the order has arrived: the REAL kitchen screen with the guide → Start cooking → Ready → step 3 ──
        {
          const state = { order: 'confirmed', tokens: new Set(), actions: [] }
          const page = await ctx.newPage(); const errors = await wire(page, state, pages)
          await page.addInitScript(([slug, key]) => { try { sessionStorage.setItem(`hg_demo_walk_orders_${slug}`, JSON.stringify([key])) } catch {} }, [SLUG, KEY])
          await page.goto(phone ? `${BASE}/try/${SLUG}?view=kitchen` : `${BASE}/try/${SLUG}`, { waitUntil: 'load' })
          const k = phone ? page : page.frameLocator('iframe[src$="/kitchen"]')
          const bubble = k.locator('[data-speech-bubble]')
          try { await bubble.waitFor({ state: 'visible', timeout: 20000 }) } catch (e) {
            await page.screenshot({ path: path.join(OUT, `debug-${engine}-${width}.png`) })
            console.log('DEBUG', JSON.stringify({ errors, logs: state.logs?.slice(-15), html: (await page.content()).slice(0, 1500) }).slice(0, 4000)); throw e
          }
          await page.waitForFunction(() => true)
          await (phone ? page : page).waitForTimeout(600)
          const startBtn = k.locator('button', { hasText: /^Start cooking$/ })
          const geo = async (label) => {
            const b = await bubble.boundingBox(), btn = await k.locator('button', { hasText: new RegExp(`^${label}$`) }).first().boundingBox()
            if (!b || !btn) return { ok: false, b, btn }
            const cx = btn.x + btn.width / 2
            const beside = (b.y >= btn.y + btn.height - 1 && b.y - (btn.y + btn.height) < 40) || (btn.y >= b.y + b.height - 1 && btn.y - (b.y + b.height) < 40)
            const overlaps = !(b.x + b.width < btn.x || btn.x + btn.width < b.x || b.y + b.height < btn.y || btn.y + btn.height < b.y)
            return { ok: beside && !overlaps && cx >= b.x - 2 && cx <= b.x + b.width + 2, b, btn }
          }
          const txt1 = await bubble.textContent()
          const g1 = await geo('Start cooking')
          t(`${engine} ${width} the REAL kitchen screen with the visitor's order: the guide "Step 2 of 3 · This is your kitchen screen" right beside Start cooking, not covering it`,
            /Step 2 of 3/.test(txt1) && /This is your kitchen screen/.test(txt1) && g1.ok && (await startBtn.count()) === 1, { txt1, g1 })
          t(`${engine} ${width} …the screen hides what would end the demo or leave it (no Dashboard link, no Manage event, no step switches, no settings)`,
            (await k.locator('a[href*="/dashboard/"]').count()) === 0 && (await k.locator('button', { hasText: /Manage event|Screen settings|Sound settings/ }).count()) === 0
            && (await k.locator('button', { hasText: /Payment & handover|Ready step/ }).count()) === 0, null)
          t(`${engine} ${width} …only the visitor's order is on it, the kitchen screen ran on the demo's token, and no page address carries it`,
            (await k.locator('text=Alex').count()) >= 1 && [...state.tokens].every(x => x === DTOKEN) && state.tokens.size === 1 && !page.url().includes(DTOKEN) && !errors.length, { tokens: [...state.tokens], errors })
          await page.screenshot({ path: shot('kitchen') })
          await startBtn.click()
          await k.locator('[data-speech-bubble]', { hasText: /tap Ready/ }).waitFor({ timeout: 15000 })
          await page.waitForTimeout(600)
          const g2 = await geo('Ready')
          t(`${engine} ${width} after the REAL Start cooking: the order is cooking and the guide points at Ready`, state.actions.includes('cooking') && g2.ok, { actions: state.actions, g2 })
          await page.screenshot({ path: shot('cooking') })
          await k.locator('button', { hasText: /^Ready$/ }).first().click()
          await page.waitForSelector(phone ? '[data-walk-sheet]' : '[data-walk-band]', { timeout: 15000 })
          await page.waitForTimeout(400)
          if (phone) {
            const sh = await page.locator('[data-walk-sheet]').textContent()
            t(`${engine} ${width} step 3, the bottom sheet: Step 3 of 3 · done, Alex told, "Start free for 3 months, keep my menu", Try another order`,
              /Step 3 of 3/.test(sh) && /Alex has just been told/.test(sh) && /Start free for 3 months, keep my menu/.test(sh) && /Try another order/.test(sh), sh)
          } else {
            const band = await page.locator('[data-walk-band]').textContent()
            t(`${engine} ${width} step 3, the band: "Start free, keep my menu" / "Order again", and the phone reads "Your order is ready"`, /Start free, keep my menu/.test(band) && /Order again/.test(band) && !!(await page.$('[data-phone-ready]')), band)
            const inView = await page.evaluate(() => { const r = document.querySelector('[data-walk-band]').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 })
            t(`${engine} ${width} …the band is on screen without scrolling`, inView)
          }
          t(`${engine} ${width} …the REAL Ready was pressed, no sideways scroll, no page error`, state.actions.includes('ready') && !(await sideways(page)) && !errors.length, { errors, actions: state.actions })
          await page.screenshot({ path: shot('final') })
          await page.close()
        }
        // ── 2 · Admin › Demos — the country by name and the created date AND time (UK) first ──
        {
          const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message))
          await page.setContent(adminHtml, { waitUntil: 'load' }); await page.waitForSelector('html[data-ready]'); await page.waitForSelector('[data-demos-funnel]')
          const a = await page.evaluate(w => {
            const rows = [...document.querySelectorAll(w < 768 ? '[data-demo-card]' : '[data-demo-row]')]
            const first = rows[0]
            const vis = el => { const r = el?.getBoundingClientRect(); return !!r && r.right <= innerWidth + 1 && r.left >= -1 && r.width > 0 }
            return { rows: rows.length, created: first?.querySelector('[data-demo-created]')?.textContent, country: first?.querySelector('[data-demo-country]')?.textContent,
              visible: vis(first?.querySelector('[data-demo-created]')) && vis(first?.querySelector('[data-demo-country]')), sideways: document.documentElement.scrollWidth > innerWidth + 1 }
          }, width)
          t(`${engine} ${width} Admin › Demos: each row shows the country by name and the date AND time on UK time, both on screen without scrolling`,
            a.rows === 3 && /^6 Dec 2026(,| at) 19:15/.test(a.created || '') && /Belgium/.test(a.country || '') && a.visible && !a.sideways && !errors.length, { ...a, errors })
          await page.screenshot({ path: shot('admin-demos'), fullPage: true })
          await page.close()
        }
        await ctx.close()
      }
    } finally { await browser.close() }
  }
  console.log(`\n${fail ? '🔴' : '✅'} demo-2-screens: ${pass} passed, ${fail} failed — ${OUT}`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
