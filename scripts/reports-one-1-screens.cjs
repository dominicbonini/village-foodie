#!/usr/bin/env node
// scripts/reports-one-1-screens.cjs — reports-one-1 (29 December 2026, docs/reports-one-1-report.md). THE REAL MANAGE PAGE on the dev
// server, Reports › Sales as one report: the report with sales, the Download menu, the Accounting panel (connected — Accountant settings
// closed and open — and not connected), the amber and red banners, no sales, another plan, "See all … orders ›", old Settings › Accounting
// links, and the Sales summary page.
//
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · node scripts/reports-one-1-screens.cjs     SIZES=1280,375 (default) · OUT=<folder> (default docs/reports-one-1)
//
// The user-agent carries the native app's marker (HatchGrabNativeApp), as reports-sales-1-screens and event-once-1-screens do, which is how
// proxy.ts lets a made-up token through without a sign-in; no client component reads it.
// ONE headless Chromium; EVERY /api call is answered here from fixtures: a made-up GB copy of the test truck, "Test Kitchen (reports-one-1)".
// Nothing reaches a database or any other service — anything not on localhost is aborted. The answers that depend on the dev preview
// ("Pretend Xero is connected", "Pretend a day didn't send", "Pretend Xero is disconnected") are worked out by the REAL dev-server code
// (lib/accounting/preview.ts, lib/accounting/history.ts previewStatuses), bundled here with NODE_ENV 'development', from the browser's own
// cookies. The money is the REAL lib/accounts/ledger.ts accountRows (with How customers paid).
// RE-PINNED (reports-one-2, 29 December 2026, docs/reports-one-2-report.md): seven chips (Today · Yesterday first), Today the default, "Your
// accountant uses" in the Download menu (no longer in the panel). NEW SECTIONS: "REPORTS-ONE-2" — Today with sales and before any sale,
// Yesterday with none, Choose dates the one chip selected, typed dates matching a preset, the 04:00 trading-day cut-off (the browser's
// clock at 01:30), and the Download menu's "Your accountant uses" (ro2-*.png); and "WHAT THE RETIRED SCREENS CHECKED" — the surviving
// screens that reports-sales-1-screens, reports-layout-1-screens / -live, accounting-1-screens and costs-accounts-1-screens photographed
// (scripts/archive/; they bundled removed code): Reports › Forecasts by its URL, Settings (Loyalty, Reviews, no Accounting; Order
// settings without the reviews card), the ? menu's Dev preview, and Menu's item editor "Cost to make" (read back, saved by set_item_cost).
// Writes <OUT>/ro1-<step>-<laptop|phone>.png, <OUT>/ro2-<step>-<laptop|phone>.png, <OUT>/screens-results.json.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const kit = require('./_render-kit.cjs')({ cacheTag: 'reports-one-1-screens' })
const BASE = process.env.BASE || 'http://localhost:3000'
const OUT = process.env.OUT || path.join(REPO, 'docs/reports-one-1')
const SIZES = (process.env.SIZES || '1280,375').split(',').map(Number)
fs.mkdirSync(OUT, { recursive: true })

let pass = 0, fail = 0
const results = []
const t = (name, ok, detail) => { results.push({ name, ok: !!ok }); if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)

const TZ = 'Europe/London'
const TIME = { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
const TOKEN = 'ro1-test-kitchen-fixture'
const TRUCK_ID = 'ro1-truck'
const GB_SETTINGS = require('./_europe-settings-fixtures.cjs').LIVE().find(r => r.countryCode === 'GB')
const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
const TODAY = ymd(new Date())
const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const dow = day => ((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7)   // 0 = Monday
const THIS_MON = addDays(TODAY, -dow(TODAY))
const LAST_MON = addDays(THIS_MON, -7), LAST_SUN = addDays(THIS_MON, -1)
const dayLabel = day => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`))

function truck(plan) {
  return { id: TRUCK_ID, name: 'Test Kitchen (reports-one-1)', slug: 'ro1-test-kitchen', dashboard_token: TOKEN, country: 'GB', currency: 'GBP',
    money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
    show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
    plan, trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
    phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs', events: [], plan_status: 'active' }
}

// ── the sales: last week four trading days (Tue, Thu, Sat two markets, Sun), the week before a little less, yesterday and today this week ──
const EV = (id, venue, town, day) => ({ id, venue_name: venue, town, van_id: null, event_date: day, status: 'confirmed' })
const EVENTS = [
  EV('ev-a', 'Market Square', 'Ely', addDays(LAST_MON, 1)), EV('ev-b', 'Brewery Yard', 'Cambridge', addDays(LAST_MON, 3)),
  EV('ev-c', 'Night Market', 'Ely', addDays(LAST_MON, 5)), EV('ev-d', 'Soham Fair', 'Soham', addDays(LAST_MON, 5)), EV('ev-e', 'Market Square', 'Ely', LAST_SUN),
  EV('ev-p1', 'Market Square', 'Ely', addDays(LAST_MON, -6)), EV('ev-p2', 'Night Market', 'Ely', addDays(LAST_MON, -2)),
  EV('ev-t1', 'Brewery Yard', 'Cambridge', addDays(TODAY, -1)), EV('ev-t2', 'Market Square', 'Ely', TODAY),
].filter(e => e.event_date <= TODAY)
const MENU = { Margherita: [9, 'i-marg'], Pepperoni: [11, 'i-pep'], 'Nduja & Honey': [12.5, 'i-nduja'], 'Garlic Bread': [4.5, 'i-gb'], 'San Pellegrino': [2.5, 'i-sp'], Tiramisu: [5.5, 'i-tira'], 'Burrata Salad': [8, 'i-bur'], Arancini: [6, 'i-ar'] }
const BASKETS = [
  [['Margherita', 2], ['Garlic Bread', 1]], [['Pepperoni', 1], ['San Pellegrino', 2]], [['Nduja & Honey', 1], ['Tiramisu', 1]], [['Margherita', 1]],
  [['Pepperoni', 2], ['Garlic Bread', 2]], [['Margherita', 1], ['San Pellegrino', 1]], [['Nduja & Honey', 2]], [['Tiramisu', 2], ['San Pellegrino', 1]],
  [['Margherita', 3]], [['Pepperoni', 1], ['Garlic Bread', 1], ['Tiramisu', 1]], [['Margherita', 1], ['Burrata Salad', 1]], [['Arancini', 2], ['San Pellegrino', 1]],
]
const PER_EVENT = { 'ev-a': 5, 'ev-b': 4, 'ev-c': 6, 'ev-d': 3, 'ev-e': 5, 'ev-p1': 4, 'ev-p2': 5, 'ev-t1': 4, 'ev-t2': 2 }
const ORDERS = []
let n = 0
for (const ev of EVENTS) for (let i = 0; i < (PER_EVENT[ev.id] || 0); i++) {
  const b = BASKETS[n % BASKETS.length]; const items = b.map(([name, q]) => ({ name, quantity: q, unit_price: MENU[name][0], modifiers: [] }))
  const total = items.reduce((s, x) => s + x.unit_price * x.quantity, 0) + (n % 7 === 0 ? 1.5 : 0)
  ORDERS.push({ order_key: `k${n + 1}`, id: String(101 + n), customer_name: ['Ann', 'Walk-up', 'Ben', 'Walk-up', 'Cleo', 'Dev'][n % 6], customer_email: n % 2 ? null : `c${n}@example.com`,
    status: n === 9 ? 'cancelled' : 'collected', slot: '12:30', total, tip_minor: n % 7 === 0 ? 150 : 0, discount_amt: 0, created_at: `${ev.event_date}T1${2 + (n % 6)}:${10 + (n % 40)}:00.000Z`, items, deals: [], event_date: ev.event_date, event_id: ev.id, currency: 'GBP' })
  n++
}
// how they paid: online by card (every other), the card reader, cash (bold on the card), and a few not recorded
const PAYMENTS = ORDERS.filter(o => o.status !== 'cancelled').flatMap((o, i) => {
  const m = Math.round(o.total * 100)
  if (o.customer_email) return [{ order_key: o.order_key, kind: 'charge', channel: 'online', method: null, amount_minor: m, state: 'succeeded' }]
  if (i % 4 === 1) return [{ order_key: o.order_key, kind: 'charge', channel: 'in_person_stripe', method: null, amount_minor: m, state: 'succeeded' }]
  if (i % 4 === 3) return [{ order_key: o.order_key, kind: 'charge', channel: 'walkup', method: 'cash', amount_minor: m, state: 'succeeded' }]
  return []
}).concat([{ order_key: 'k3', kind: 'refund', channel: 'online', method: null, amount_minor: 550, state: 'succeeded' }])
const COSTS = [{ item_id: 'i-marg', cost_minor: 280, currency: 'GBP', effective_from: '2026-01-01' }, { item_id: 'i-pep', cost_minor: 340, currency: 'GBP', effective_from: '2026-01-01' }, { item_id: 'i-gb', cost_minor: 90, currency: 'GBP', effective_from: '2026-01-01' },
  { item_id: 'i-nduja', cost_minor: 420, currency: 'GBP', effective_from: '2026-01-01' }, { item_id: 'i-sp', cost_minor: 80, currency: 'GBP', effective_from: '2026-01-01' }, { item_id: 'i-tira', cost_minor: 150, currency: 'GBP', effective_from: '2026-01-01' },
  { item_id: 'i-bur', cost_minor: 260, currency: 'GBP', effective_from: '2026-01-01' }, { item_id: 'i-ar', cost_minor: 120, currency: 'GBP', effective_from: '2026-01-01' }]

let L = null   // the bundled dev-server code
const eventsMap = Object.fromEntries(EVENTS.map(e => [e.id, e]))
function reportFor(from, to, state) {
  const os = state.empty ? [] : ORDERS.filter(o => o.event_date >= from && o.event_date <= to)
  if (!os.length) return null
  const rows = L.accountRows({ orders: os, payments: PAYMENTS, costs: state.noCosts ? [] : COSTS, itemIdByName: Object.fromEntries(Object.entries(MENU).map(([k, v]) => [k, v[1]])), tax: { inclusive: true, rateMilli: 20000 }, timeZone: TZ, currency: 'GBP' })
  return { totalOrders: os.length, orders: os, eventsMap, eventsByDate: {}, itemCategories: {}, categoryOrder: [], topItems: [], accounts: { rows, currency: 'GBP', taxLabel: 'VAT', taxInclusive: true } }
}
function compareFor(from, to, state) {
  if (state.empty || !from || !to) return null
  const os = ORDERS.filter(o => o.event_date >= from && o.event_date <= to && o.status !== 'cancelled')
  const byMarket = {}
  for (const o of os) { const v = eventsMap[o.event_id].venue_name; byMarket[v] = byMarket[v] || { orders: 0, salesMinor: 0 }; byMarket[v].orders++; byMarket[v].salesMinor += Math.round(o.total * 100) }
  return { orders: os.length, salesMinor: os.reduce((s, o) => s + Math.round(o.total * 100), 0), byMarket }
}
/** get_accounting_history as the dev server answers it in the preview: finished days with sales, then the REAL previewStatuses. */
function historyFor(from, to, R, state) {
  const s = L.accountingPreviewState(R), trouble = L.accountingPreviewTrouble(R)
  const conn = s === 'connected' ? L.previewHistoryConn(trouble) : null
  let days = []
  for (let d = to; d >= from; d = addDays(d, -1)) {
    const os = state.empty ? [] : ORDERS.filter(o => o.event_date === d && o.status !== 'cancelled')
    const ev = EVENTS.filter(e => e.event_date === d)
    const totalMinor = os.reduce((x, o) => x + Math.round(o.total * 100), 0)
    const finished = d < TODAY
    days.push({ day: d, label: dayLabel(d), markets: os.length ? ev.map(e => e.venue_name) : [], totalMinor: finished && os.length ? totalMinor : null, adjustment: null,
      status: !os.length ? (ev.length ? 'nothing' : 'not_trading') : !conn ? null : finished ? 'sending' : null, waitingEvent: null, references: [], closed: false, summary: finished && os.length ? { lines: 1 } : null })
  }
  if (conn) days = L.previewStatuses(days, conn.status, trouble).map(r => r.status === 'draft' ? { ...r, references: [`HG-${r.day.replace(/-/g, '')}-SALES`] } : r)
  return { ok: true, available: !!s, planAllows: state.plan !== 'payg',
    connection: conn ? { provider: 'xero', program: 'Xero', orgName: conn.org_name, status: conn.status, drafts: true } : null, from, to, currency: 'GBP', days, waiting: null }
}
const FILE_CSV = '*ContactName,EmailAddress,InvoiceNumber\r\n"HatchGrab daily sales",,HG-20261201-SALES\r\n'
// reports-one-2: the surviving screens' fixtures (from reports-sales-1-screens and costs-accounts-1-screens, now in scripts/archive/)
const LOYALTY = plan => ({ available: true, planAllows: plan !== 'payg', settings: { enabled: true, stampsRequired: 8, rewardType: 'free_item', rewardMenuItemId: 'i-marg', rewardAmountMinor: null, rewardLabel: 'Free Margherita', rewardExpiry: '12m', stampStyle: 'emoji' },
  items: [{ id: 'i-marg', name: 'Margherita', price: 9, visible: true }, { id: 'i-pep', name: 'Pepperoni', price: 11, visible: true }], look: { truckName: 'Test Kitchen (reports-one-1)', colour: '#0F766E', stamp: { kind: 'emoji', emoji: '🍕', src: '/loyalty-emoji/1f355.svg' } }, logoStamp: null, emoji: { emoji: '🍕', src: '/loyalty-emoji/1f355.svg' } })
const MENU_CATS = [{ id: 'c1', name: 'Pizzas', sort_order: 1, is_active: true }]
const MENU_ITEMS = [{ id: 'i1', name: 'Margherita', description: 'Tomato, mozzarella, basil', price: 12, category_id: 'c1', is_available: true, is_active: true, sort_order: 1, allergens: ['Gluten', 'Milk'], dietary_info: ['Vegetarian'], allergens_verified: true, default_stock: null }]

async function wire(page, state) {
  const errors = []; const calls = []
  page.on('pageerror', e => errors.push(e.message))
  await page.addInitScript(([truckId, dates]) => {
    const t0 = Date.now(); const ab = AbortController.prototype.abort
    AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) }
    try { localStorage.setItem('hg_trial_reminder_shown', new Date().toDateString()); if (dates) localStorage.setItem(`hg-reports-dates:${truckId}`, JSON.stringify(dates)); else localStorage.removeItem(`hg-reports-dates:${truckId}`) } catch { /* private */ }
    window.print = () => {}   // the Sales summary's print dialog
  }, [TRUCK_ID, state.dates || null])
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    const cookie = (await req.allHeaders()).cookie || ''
    const R = { headers: { get: k => (k === 'cookie' ? cookie : null) } }
    if (u.pathname === '/api/manage' && req.method() === 'GET') return json({ truck: truck(state.plan), countrySettings: GB_SETTINGS,
      appsAvailable: { ios: false, android: false }, plans: require('./_plans-catalog-fixture.cjs').seedCatalog(), whatsappConnection: null, whatsappUsage: null, userRole: 'owner', currentUserId: null,
      ownerEmail: 'test@example.com', ownerAuthUserId: null, categories: state.menu ? MENU_CATS : [], items: state.menu ? MENU_ITEMS : [], subcategories: [], modifierGroups: [], modifierOptions: [],
      categoryModGroups: [], itemModGroups: [], bundles: [], upsellRules: [], pendingEmailChange: null })
    if (u.pathname === '/api/manage') {
      const b = JSON.parse(req.postData() || '{}'); calls.push(b)
      const planAllows = state.plan !== 'payg'
      if (b.action === 'get_accounting_settings') {
        const s = L.accountingPreviewState(R)
        return json(s ? { ...L.previewAccountingPage(s, planAllows, 'VAT', L.providersNeedingKeys(R), L.accountingPreviewTrouble(R)), accountantUses: state.uses } : { available: false })
      }
      if (b.action === 'get_accounting_history') return json(historyFor(b.from, b.to, R, state))
      if (b.action === 'set_accountant_software') { state.uses = b.software; return json({ ok: true, accountantUses: b.software }) }
      if (b.action === 'accounting_send_now') return json({ ok: true, result: { sent: [], drafted: [] } })
      if (b.action === 'update_accounting_settings' || b.action === 'accounting_create_accounts') return json({ ok: true })
      if (b.action === 'get_accounting_file') {
        if (b.format === 'offer') return json({ quickbooks: true, sage: true, hasSales: !state.empty && ORDERS.some(o => o.event_date >= b.from && o.event_date <= b.to), accountantUses: state.uses })
        return json({ ok: true, filename: `hatchgrab-${b.format}-${b.from}-to-${b.to}.csv`, csv: FILE_CSV, days: 4, note: null })
      }
      if (b.action === 'get_daily_totals') return json({ ok: true, rows: [], meta: {} })
      if (b.action === 'get_report') {
        const report = reportFor(b.dateFrom, b.dateTo, state), compare = compareFor(b.compareFrom, b.compareTo, state)
        if (!report) return json({ ok: true, report: null, lastSaleDate: state.empty ? (state.neverSold ? null : LAST_SUN) : null, ...(compare ? { compare } : {}) })
        return json({ ok: true, report: { ...report, ...(compare ? { compare } : {}) } })
      }
      if (b.action === 'get_vans') return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
      if (b.action === 'get_market_outlook') return json({ ok: true, withheld: [], forecastOff: false, markets: [] })
      if (b.action === 'get_forecast_review') return json({ ok: true, markets: [] })
      if (b.action === 'get_loyalty_settings') return json(/hg-loyalty-local=off/.test(cookie) ? { available: false } : LOYALTY(state.plan))
      if (b.action === 'get_item_cost') return json({ ok: true, cost: 3.2, currency: 'GBP' })
      if (b.action === 'set_item_cost') return json({ ok: true, written: true })
      if (b.action === 'delivery_status') return json({ cardReady: true, open: 0, next: null, lookupReady: true })
      if (b.action === 'get_review_settings') return json({ settings: { enabled: false, url: null, place: null, timing: '2h' }, findAvailable: false })
      return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }], events: [] })
    }
    if (u.pathname === '/api/auth/me') return json({ first_name: 'Test' })
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return { errors, calls }
}

/** Anything inside `sel` sticking out of it or the screen, and sideways scroll (the chips' own sideways scroller excepted). */
function geometry(sel) {
  const box = document.querySelector(sel)
  if (!box) return null
  const cr = box.getBoundingClientRect(); const out = []
  for (const el of box.querySelectorAll('*')) {
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue
    if (el.closest('select, [data-subtab-bar], [role=dialog], [data-reports-chips], [data-accounting-panel]')) continue
    if (r.left < cr.left - 0.5 || r.right > cr.right + 0.5) out.push(`${el.tagName.toLowerCase()} "${(el.textContent || '').trim().slice(0, 40)}" ${Math.round(r.left)}–${Math.round(r.right)} vs ${Math.round(cr.left)}–${Math.round(cr.right)}`)
  }
  return { out, sideways: document.documentElement.scrollWidth > innerWidth + 1, text: box.innerText.replace(/\s+/g, ' ') }
}

async function run() {
  L = await kit.bundle('ro1-screens', [
    "export { accountingPreviewState, accountingPreviewTrouble, providersNeedingKeys, previewAccountingPage, previewHistoryConn } from '@/lib/accounting/preview'",
    "export { previewStatuses } from '@/lib/accounting/history'",
    "export { accountRows } from '@/lib/accounts/ledger'",
  ].join('\n'))
  for (const k of ['XERO_CLIENT_ID', 'XERO_CLIENT_SECRET', 'QUICKBOOKS_CLIENT_ID', 'QUICKBOOKS_CLIENT_SECRET', 'ACCOUNTING_TOKEN_KEY']) delete process.env[k]
  const browser = await pw.chromium.launch()
  const iphone = pw.devices['iPhone 13']
  const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  try {
    for (const width of SIZES) {
      const phone = width < 768
      const height = phone ? 812 : 800
      const W = phone ? 'phone' : 'laptop'
      const CONNECTED = [['hg-accounting-preview', 'connected']]
      const open = async ({ plan = 'pro', empty = false, neverSold = false, cookies = CONNECTED, dates = { key: 'lastWeek' }, q = '?tab=reports', uses = null, waitFor = '[data-reports-one]', menu = false, clock = null } = {}) => {
        const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone,
          userAgent: (phone ? iphone.userAgent : MAC) + ' HatchGrabNativeApp', locale: 'en-GB', timezoneId: TZ, acceptDownloads: true })
        if (cookies.length) await ctx.addCookies(cookies.map(([name, value]) => ({ name, value, url: BASE })))
        const page = await ctx.newPage()
        const state = { plan, empty, neverSold, dates, uses, menu }
        if (clock) await page.clock.setFixedTime(clock)   // reports-one-2: the 04:00 trading-day check
        const w = await wire(page, state)
        await page.goto(`${BASE}/manage/${TOKEN}${q}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
        try { await page.waitForSelector(waitFor, { timeout: process.env.QUICK ? 20000 : 180000 }) } catch (e) {
          const dbg = path.join(OUT, `ro1-debug-${W}.png`); await page.screenshot({ path: dbg, fullPage: true }).catch(() => {})
          console.log(`  ✗ ${waitFor} never showed (${dbg}) · at ${page.url()} · errors: ${JSON.stringify(w.errors || []).slice(0, 1500)} · calls: ${JSON.stringify(w.calls || []).slice(0, 800)}`)
          throw e
        }
        await page.waitForTimeout(1500)
        return { ctx, page, state, ...w }
      }
      const unbox = page => page.addStyleTag({ content: 'html,body{height:auto!important;min-height:0!important;overflow:visible!important} main{overflow:visible!important;height:auto!important;max-height:none!important;flex:none!important} .h-screen,.h-dvh{height:auto!important}' })
      const hide = page => page.evaluate(() => { document.querySelectorAll('nextjs-portal').forEach(e => { e.style.display = 'none' }) }).catch(() => {})
      const shot = async (page, step, { full = true } = {}) => {
        await hide(page)
        const file = path.join(OUT, `ro1-${step}-${W}.png`)
        const tag = full ? await unbox(page) : null; await page.waitForTimeout(300); await page.screenshot({ path: file, fullPage: full })
        if (tag) { await tag.evaluate(e => e.remove()); await page.waitForTimeout(200) }
        console.log(`  · ro1-${step}-${W}.png`)
      }
      const fits = async (page, step) => {
        const g = await page.evaluate(geometry, '[data-reports-one]')
        t(`${W} ${step}: nothing sticks out, no sideways scroll`, g && !g.out.length && !g.sideways, g && { out: g.out.slice(0, 4), sideways: g.sideways })
        return g ? g.text : ''
      }
      const txt = async (page, sel) => ((await page.locator(sel).first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim()
      const vis = sel => `${sel} >> visible=true`

      head(`THE REPORT WITH SALES — ${W}`)
      {
        const { ctx, page, errors, calls } = await open()
        await page.waitForSelector('[data-reports-totals]', { timeout: 60000 }); await page.waitForSelector(vis('[data-badge="draft"]'), { timeout: 30000 }); await page.waitForTimeout(600)
        const text = await fits(page, 'the report (last week, connected)')
        const chips = await page.evaluate(() => [...document.querySelectorAll('[data-chip]')].map(b => [b.textContent.trim(), b.getAttribute('aria-pressed')]))
        t(`${W} chips: Today · Yesterday · This week · Last week · This month · Last month · Choose dates; Last week remembered and the ONE chosen`, chips.map(c => c[0]).join('|') === 'Today|Yesterday|This week|Last week|This month|Last month|Choose dates' && chips[3][1] === 'true' && chips.filter(c => c[1] === 'true').length === 1, chips)
        t(`${W} the dates in words: "${dayLabel(LAST_MON)} – ${dayLabel(LAST_SUN)} …"`, (await txt(page, '[data-reports-dates]')).startsWith(new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${LAST_MON}T12:00:00Z`))), await txt(page, '[data-reports-dates]'))
        t(`${W} "All markets ▾" and one Download`, (await page.locator(vis('[data-reports-market]')).count()) === 1 && (await page.locator(vis('[data-reports-market] option')).first().innerText().catch(() => '')) !== null && /All markets/.test(await page.locator(vis('[data-reports-market]')).innerText()) && (await page.locator(vis('[data-download-button]')).count()) === 1)
        t(`${W} no "View report", "FILTER BY", "Everything below follows these dates"`, !/View report|FILTER BY|Filter by|Everything below follows/.test(text))
        const tiles = await page.evaluate(() => [...document.querySelectorAll('[data-reports-total]')].map(e => e.innerText.replace(/\s+/g, ' ')))
        t(`${W} four tiles: Sales · Profit on items · Orders · Average order`, tiles.length === 4 && /^Sales £/.test(tiles[0]) && /^Profit on items £/.test(tiles[1]) && /^Orders \d+/.test(tiles[2]) && /^Average order £/.test(tiles[3]), tiles)
        t(`${W} Sales and Orders show the change on the week before`, (await page.locator('[data-reports-change]').count()) === 2 && /^[▲▼] \d+% on the week before$/.test(await txt(page, '[data-reports-change]')), await txt(page, '[data-reports-change]'))
        t(`${W} Profit: "% of sales" and "Sales minus item costs. Not fuel, pitches or wages."`, /^\d+% of sales$/.test(await txt(page, '[data-profit-pct]')) && (await txt(page, '[data-profit-help]')) === 'Sales minus item costs. Not fuel, pitches or wages.')
        t(`${W} "Also: £… tips · £… refunded"`, /^Also: £[\d.,]+ tips · £[\d.,]+ refunded$/.test(await txt(page, '[data-reports-also]')), await txt(page, '[data-reports-also]'))
        const byday = await txt(page, '[data-reports-byday]')
        t(`${W} By day: four trading days, "4 trading days · 3 days closed"`, phone ? /3 days closed · tap a day for details/.test(byday) && (await page.locator('[data-byday-item]').count()) === 4 : /4 trading days · 3 days closed/.test(byday) && (await page.locator('[data-byday-row]').count()) === 4, byday.slice(0, 300))
        t(`${W} the status: "Draft in Xero" (the pretend org saves drafts)`, (await page.locator('[data-badge="draft"]').count()) >= 1 && /Draft in Xero/.test(byday))
        t(`${W} the card corner: "✓ Xero each morning · Accounting ›"`, phone ? (await txt(page, '[data-reports-accounting-link]')) === '✓ Accounting ›' : /^✓ Xero each morning · Accounting ›$/.test(await txt(page, '[data-byday-corner="connected"]')), phone ? await txt(page, '[data-reports-accounting-link]') : await txt(page, '[data-byday-corner]'))
        const paid = await page.evaluate(() => [...document.querySelectorAll('[data-paid]')].map(e => e.getAttribute('data-paid')))
        t(`${W} How customers paid: Card online · Card at the truck · Cash · Not recorded`, paid.join() === 'online,card,cash,unmarked' && /How customers paid/.test(await txt(page, '[data-reports-paid]')) && /Card online/.test(await txt(page, '[data-reports-paid]')), paid)
        t(`${W} Cash in bold`, await page.locator('[data-paid="cash"]').evaluate(e => [...e.querySelectorAll('*'), e].some(x => Number(getComputedStyle(x).fontWeight) >= 600)))
        const sold = await page.locator('[data-sold] >> visible=true').count()
        t(`${W} What sold: the top ${phone ? 4 : 6}, then "All 8 items ›"`, sold === (phone ? 4 : 6) && (await txt(page, vis('[data-reports-all-items]'))) === 'All 8 items ›', { sold, all: await txt(page, vis('[data-reports-all-items]')) })
        t(`${W} "See all … orders ›"`, /^See all \d+ orders ›$/.test(await txt(page, '[data-reports-see-orders]')), await txt(page, '[data-reports-see-orders]'))
        if (phone) {
          const order = await page.evaluate(() => ['[data-reports-totals]', '[data-reports-paid]', '[data-reports-byday]', '[data-reports-what-sold]', '[data-reports-see-orders]'].map(s => Math.round(document.querySelector(s).getBoundingClientRect().top)))
          t(`${W} phone order: tiles → How customers paid → By day → What sold → See all orders`, order.every((y, i) => i === 0 || y > order[i - 1]), order)
        } else {
          const r = await page.evaluate(() => { const a = document.querySelector('[data-reports-what-sold]').getBoundingClientRect(), b = document.querySelector('[data-reports-paid]').getBoundingClientRect(); return { a: Math.round(a.top), b: Math.round(b.top), al: a.left, bl: b.left } })
          t(`${W} What sold and How customers paid side by side`, Math.abs(r.a - r.b) < 4 && r.bl > r.al, r)
        }
        const rep = calls.filter(c => c.action === 'get_report').at(-1)
        t(`${W} get_report asks for the week before too (compareFrom … compareTo)`, rep && rep.dateFrom === LAST_MON && rep.dateTo === LAST_SUN && rep.compareFrom === addDays(LAST_MON, -7) && rep.compareTo === addDays(LAST_SUN, -7), rep)
        await shot(page, '1-report')
        // a day's details
        await page.locator(phone ? '[data-byday-item]' : '[data-byday-row]').nth(2).click(); await page.waitForSelector('[data-byday-details]'); await page.waitForTimeout(300)
        const det = await txt(page, '[data-byday-details]')
        t(`${W} tapping a day: each market, how customers paid, the sent reference, its orders`, /Markets/i.test(det) && /Night Market/.test(det) && /Soham Fair/.test(det) && /HG-\d{8}-SALES/.test(det) && /Orders/i.test(det), det.slice(0, 300))
        await shot(page, '1b-day-details', { full: false })
        await page.locator('[data-byday-details-close]').click(); await page.waitForTimeout(300)
        // the Download menu
        await page.locator(vis('[data-download-button]')).click(); await page.waitForSelector(vis('[data-download-menu]')); await page.waitForTimeout(300)
        const items = await page.evaluate(() => [...document.querySelectorAll('[data-download-menu]')].filter(m => m.offsetParent).flatMap(m => [...m.querySelectorAll('[data-download-item]')].map(i => i.getAttribute('data-download-item'))))
        const menuText = await txt(page, vis('[data-download-menu]'))
        t(`${W} Download: FOR YOU (Sales summary, All orders) · FOR YOUR ACCOUNTANT (Xero, QuickBooks, Sage, Accountant report, Daily VAT totals)`, items.join() === 'summary,orders,xero,quickbooks,sage,accountant,daily', items)
        t(`${W} …the words, and the footer "All files use the dates and market above."`, /For you/i.test(menuText) && /For your accountant/i.test(menuText) && /Sales summary \(PDF\)/.test(menuText) && /All orders \(CSV\)/.test(menuText) && /Xero import file/.test(menuText) && /Accountant report \(CSV\)/.test(menuText) && /Daily VAT totals \(CSV\)/.test(menuText) && /All files use the dates and market above\./.test(menuText), menuText)
        t(`${W} Daily VAT totals: last week covers the whole month ("· … whole month" / "whole months")`, /whole month/.test(menuText), menuText)
        await shot(page, '2-download-menu', { full: !phone })
        // Xero file: accounting-1's request with the report's dates, saved as sent
        const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.locator(vis('[data-download-item="xero"]')).click()])
        const c = calls.filter(x => x.action === 'get_accounting_file' && x.format === 'xero').at(-1)
        t(`${W} Xero import file: get_accounting_file { format, from, to } with the report's dates; saved byte-for-byte`, c && c.from === LAST_MON && c.to === LAST_SUN && fs.readFileSync(await dl.path(), 'utf8') === FILE_CSV, c)
        await page.waitForTimeout(500)
        // the Sales summary
        await page.locator(vis('[data-download-button]')).click(); await page.waitForSelector(vis('[data-download-menu]')); await page.locator(vis('[data-download-item="summary"]')).click()
        await page.waitForSelector('iframe[data-sales-summary]', { state: 'attached', timeout: 10000 })
        const html = await page.locator('iframe[data-sales-summary]').last().evaluate(f => f.srcdoc)
        t(`${W} Sales summary: one printable page (the figures, By day, What sold, How customers paid)`, /Sales summary/.test(html) && /By day/.test(html) && /What sold/.test(html) && /How customers paid/.test(html) && /@page/.test(html))
        if (!phone) { const p2 = await ctx.newPage(); await p2.setViewportSize({ width: 820, height: 1160 }); await p2.setContent(html); await p2.screenshot({ path: path.join(OUT, `ro1-2b-sales-summary-${W}.png`), fullPage: true }); console.log(`  · ro1-2b-sales-summary-${W}.png`); await p2.close() }
        // See all orders → the existing orders list → back
        await page.locator('[data-reports-see-orders]').click(); await page.waitForSelector('[data-reports-back]', { timeout: 15000 }); await page.waitForTimeout(400)
        t(`${W} "See all orders ›" opens the existing orders list (with Export CSV); "‹ Back to the report"`, (await txt(page, '[data-reports-back]')) === '‹ Back to the report' && /Export CSV/i.test(await page.locator('main').innerText()))
        await shot(page, '3-orders-list', { full: false })
        await page.locator('[data-reports-back]').click(); await page.waitForSelector('[data-reports-totals]')
        t(`${W} no page errors`, !errors.length, errors.slice(0, 3))
        await ctx.close()
      }

      head(`THE ACCOUNTING PANEL — ${W}`)
      {
        const { ctx, page, calls } = await open()
        await page.waitForSelector(vis('[data-badge="draft"]'), { timeout: 60000 })
        await page.locator(phone ? '[data-reports-accounting-link]' : '[data-open-panel]').first().click(); await page.waitForSelector('[data-accounting-panel]'); await page.waitForTimeout(600)
        const box = await txt(page, '[data-panel-connection]')
        t(`${W} connected: "✓ Connected to Xero · Pizza Kitchen Ltd", "Each morning…", "Last sent: today 05:04 (…) · Next: tomorrow 05:00"`, /Connected to Xero/.test(box) && /Pizza Kitchen Ltd/.test(box) && /Each morning, yesterday's sales go to Xero\. Nothing to do at the truck\./.test(box) && /Last sent: (today|yesterday) 05:04 \(.+\) · Next: (tomorrow|today) 05:00/.test(box), box)
        t(`${W} Send now · What's been sent · Disconnect`, /Send now/.test(box) && /What's been sent/.test(box) && /Disconnect/.test(box))
        const panelText = await txt(page, '[data-accounting-panel]')
        t(`${W} "Save as drafts in Xero" — "Approve each day in Xero before it's final."`, /Save as drafts in Xero/.test(panelText) && /Approve each day in Xero before it's final\./.test(panelText))
        t(`${W} "Your accountant uses" is no longer in the panel (reports-one-2: the Download menu)`, (await page.locator('[data-panel-uses-choice]').count()) === 0 && !/Your accountant uses|Puts their file first/.test(panelText))
        t(`${W} Accountant settings collapsed — "Set up for you. Only change these if your accountant asks."`, (await page.locator('[data-panel-settings]').getAttribute('data-panel-settings')) === 'closed' && /Accountant settings/.test(panelText) && /Set up for you\. Only change these if your accountant asks\./.test(panelText))
        await shot(page, '4-panel-connected', { full: false })
        await page.locator('[data-panel-settings-toggle]').click(); await page.waitForTimeout(400)
        const set = await txt(page, '[data-panel-settings]')
        t(`${W} Accountant settings open: where sales and payments go (7 rows), VAT rates + help, the Stripe note`, /Where sales and payments go/i.test(set) && ['Food and drink sales', 'Delivery charges', 'Tips', 'Card online', 'Card at the truck', 'Cash', 'Not recorded'].every(w => set.includes(w))
          && /VAT rates/i.test(set) && /Match each rate you charge to the same rate in Xero\./.test(set) && /Match Stripe payouts to "Stripe clearing", not Sales, so sales aren't counted twice\./.test(set), set.slice(0, 500))
        t(`${W} no "Create these for me" button`, !/Create these for me/.test(set))
        await page.locator('[data-accounting-panel-body]').evaluate(e => { e.scrollTop = e.scrollHeight }).catch(() => {})
        await shot(page, '5-panel-settings-open', { full: false })
        // reports-one-2: choose Sage in the Download menu's "Your accountant uses" → saved, and Sage first straight away, "· your software"
        await page.locator('[data-accounting-panel-close]').first().click(); await page.waitForTimeout(400)
        await page.locator(vis('[data-download-button]')).click(); await page.waitForSelector(vis('[data-download-menu]'))
        await page.locator(vis('[data-download-uses-select]')).selectOption('sage'); await page.waitForTimeout(500)
        const saved = calls.filter(x => x.action === 'set_accountant_software').at(-1)
        t(`${W} choosing Sage in the Download menu saves it (set_accountant_software { software: "sage" }); the menu stays open`, saved && saved.software === 'sage' && (await page.locator(vis('[data-download-menu]')).count()) === 1, saved)
        const items = await page.evaluate(() => [...document.querySelectorAll('[data-download-menu]')].filter(m => m.offsetParent).flatMap(m => [...m.querySelectorAll('[data-download-item]')].map(i => i.getAttribute('data-download-item') + (/your software/.test(i.innerText) ? '*' : ''))))
        t(`${W} Download: Sage first among the accountant's files, "· your software"`, items.join() === 'summary,orders,sage*,xero,quickbooks,accountant,daily', items)
        await ctx.close()
      }
      {
        // not connected (no cookie: the real not-connected state on a dev server without keys)
        const { ctx, page } = await open({ cookies: [] })
        await page.waitForSelector('[data-reports-totals]', { timeout: 60000 }); await page.waitForTimeout(800)
        t(`${W} not connected (Pro): "Send sales to Xero or QuickBooks automatically · Connect ›", no status column`, phone ? (await txt(page, '[data-reports-accounting-link]')) === 'Accounting ›' : (await txt(page, '[data-byday-corner="connect"]')) === 'Send sales to Xero or QuickBooks automatically · Connect ›', phone ? await txt(page, '[data-reports-accounting-link]') : await txt(page, '[data-byday-corner]'))
        t(`${W} …no status column, no banner`, (await page.locator('[data-status-column="0"]').count()) === 1 && (await page.locator('[data-reports-banner]').count()) === 0)
        if (!phone) await shot(page, '6-report-not-connected', { full: false })
        await page.locator(phone ? '[data-reports-accounting-link]' : '[data-open-panel]').first().click(); await page.waitForSelector('[data-accounting-panel]'); await page.waitForTimeout(500)
        t(`${W} panel, not connected: the Connect buttons (on this dev server without keys: "Needs the … app keys")`, (await page.locator('[data-accounting-connect-button]').count()) >= 2 && (await page.locator('[data-panel-connection="not-connected"]').count()) === 1)
        await shot(page, '7-panel-not-connected', { full: false })
        await ctx.close()
      }

      head(`THE BANNERS — ${W}`)
      {
        const { ctx, page } = await open({ cookies: [...CONNECTED, ['hg-accounting-preview-trouble', 'failed']] })
        await page.waitForSelector('[data-reports-banner="failed"]', { timeout: 60000 }); await page.waitForTimeout(500)
        const b = await txt(page, '[data-reports-banner]')
        t(`${W} amber: "${dayLabel(LAST_SUN)} didn't send to Xero." + Try again + See why`, b.startsWith(`${dayLabel(LAST_SUN)} didn't send to Xero.`) && /Try again/.test(b) && /See why/.test(b), b)
        t(`${W} …that day "! Needs attention"; the others still "Draft in Xero"`, (await page.locator(vis('[data-badge="attention"]')).count()) === 1 && (await page.locator(vis('[data-badge="draft"]')).count()) >= 1, { attention: await page.locator(vis('[data-badge="attention"]')).count(), draft: await page.locator(vis('[data-badge="draft"]')).count() })
        await shot(page, '8-banner-amber', { full: false })
        await page.locator('[data-banner-why]').click(); await page.waitForSelector('[data-accounting-panel]'); await page.waitForTimeout(300)
        t(`${W} "See why" opens the panel`, (await page.locator('[data-accounting-panel]').count()) === 1)
        await ctx.close()
      }
      {
        const { ctx, page } = await open({ cookies: [...CONNECTED, ['hg-accounting-preview-trouble', 'revoked']] })
        await page.waitForSelector('[data-reports-banner="revoked"]', { timeout: 60000 }); await page.waitForTimeout(500)
        const b = await txt(page, '[data-reports-banner]')
        t(`${W} red: "Xero is disconnected. Sales aren't being sent." + Reconnect`, /^Xero is disconnected\. Sales aren't being sent\./.test(b) && /Reconnect/.test(b), b)
        t(`${W} …only one banner; "Sends tomorrow" never shown for a disconnected day`, (await page.locator('[data-reports-banner]').count()) === 1 && (await page.locator('[data-badge="tomorrow"]').count()) === 0)
        await shot(page, '9-banner-red', { full: false })
        await ctx.close()
      }

      head(`NO SALES AND ANOTHER PLAN — ${W}`)
      {
        const { ctx, page, calls } = await open({ empty: true, dates: { key: 'thisWeek' } })   // reports-one-2: the default is Today now; a range here
        await page.waitForSelector('[data-reports-no-sales]', { timeout: 60000 }); await page.waitForTimeout(500)
        const ns = await txt(page, '[data-reports-no-sales]')
        t(`${W} "No sales from … to …" + "Your last sales were on ${dayLabel(LAST_SUN)}." + "Show the week of …"`, /^No sales from \d+( \w+)? to \d+ \w+/.test(ns) && ns.includes(`Your last sales were on ${dayLabel(LAST_SUN)}.`) && /Show the week of \d+ \w+/.test(ns), ns)
        t(`${W} "no sales" only once; Download greyed out; no tiles`, ((await page.locator('[data-reports-one]').innerText()).match(/No sales/g) || []).length === 1 && (await page.locator(vis('[data-download-button]')).isDisabled()) && (await page.locator('[data-reports-totals]').count()) === 0)
        await shot(page, '10-no-sales', { full: false })
        await page.locator('[data-no-sales-show]').click(); await page.waitForTimeout(800)
        const r = calls.filter(x => x.action === 'get_report').at(-1)
        t(`${W} "Show the week of …" shows that week`, r && r.dateFrom === LAST_MON && r.dateTo === LAST_SUN, r)
        await ctx.close()
      }
      {
        const { ctx, page } = await open({ empty: true, neverSold: true, dates: null })
        await page.waitForSelector('[data-reports-no-sales]', { timeout: 60000 }); await page.waitForTimeout(300)
        t(`${W} never any sales: no "last sales" line, no button`, (await page.locator('[data-no-sales-last]').count()) === 0 && (await page.locator('[data-no-sales-show]').count()) === 0)
        await ctx.close()
      }
      {
        const { ctx, page } = await open({ plan: 'payg' })
        await page.waitForSelector('[data-reports-totals]', { timeout: 60000 }); await page.waitForTimeout(800)
        t(`${W} another plan (Pay as you go): no corner, no status column, no banner`, (await page.locator('[data-byday-corner]').count()) === 0 && (await page.locator('[data-status-column="0"]').count()) === 1 && (await page.locator('[data-reports-banner]').count()) === 0 && (await page.locator('[data-reports-accounting-link]').count()) === 0)
        await page.locator(vis('[data-download-button]')).click(); await page.waitForSelector(vis('[data-download-menu]')); await page.waitForTimeout(300)
        const up = await txt(page, vis('[data-download-upsell]'))
        t(`${W} …Download keeps every file and one quiet row "Send to Xero or QuickBooks automatically · Pro"`, up === 'Send to Xero or QuickBooks automatically · Pro' && (await page.locator(vis('[data-download-item="xero"]')).count()) === 1, up)
        await shot(page, '11-other-plan-download', { full: !phone })
        await ctx.close()
      }
      {
        // Production without the Xero / Intuit keys answers get_accounting_settings { available: false } — the dev switch "off" gives that same answer
        const { ctx, page } = await open({ cookies: [['hg-accounting-preview', 'off']] })
        await page.waitForSelector('[data-reports-totals]', { timeout: 60000 }); await page.waitForTimeout(800)
        t(`${W} no Xero/QuickBooks keys (as production): no corner, no status column, no banner, no Accounting link`, (await page.locator('[data-byday-corner]').count()) === 0 && (await page.locator('[data-status-column="0"]').count()) === 1 && (await page.locator('[data-reports-banner]').count()) === 0 && (await page.locator('[data-reports-accounting-link]').count()) === 0)
        await page.locator(vis('[data-download-button]')).click(); await page.waitForSelector(vis('[data-download-menu]')); await page.waitForTimeout(300)
        t(`${W} …Download still has every file (the import files need no keys) and no "· Pro" row`, (await page.locator(vis('[data-download-item="xero"]')).count()) === 1 && (await page.locator(vis('[data-download-upsell]')).count()) === 0)
        await ctx.close()
      }

      head(`REPORTS-ONE-2 — TODAY, YESTERDAY, CHOOSE DATES, YOUR ACCOUNTANT USES — ${W}`)
      const shot2 = async (page, step, o) => { const f = path.join(OUT, `ro2-${step}-${W}.png`); await hide(page); await page.waitForTimeout(200); await page.screenshot({ path: f, fullPage: !!(o && o.full) }); console.log(`  · ro2-${step}-${W}.png`) }
      const pressed = page => page.evaluate(() => [...document.querySelectorAll('[data-chip]')].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.getAttribute('data-chip')))
      {
        // a truck's first visit (nothing remembered) → Today, with today's sales
        const { ctx, page, calls } = await open({ dates: null })
        await page.waitForSelector('[data-reports-totals]', { timeout: 60000 }); await page.waitForTimeout(600)
        t(`${W} first visit: Today is the ONE chip selected`, (await pressed(page)).join() === 'today', await pressed(page))
        const r = calls.filter(x => x.action === 'get_report').at(-1)
        t(`${W} Today asks for today's trading day only (${TODAY})`, r && r.dateFrom === TODAY && r.dateTo === TODAY, r)
        t(`${W} Today: no "▲ x% on the … before" line`, (await page.locator('[data-reports-change]').count()) === 0)
        t(`${W} the chips stay in one row (scrolling sideways on a phone)`, await page.evaluate(() => { const c = document.querySelector('[data-reports-chips]'); const tops = [...c.querySelectorAll('[data-chip]')].map(b => Math.round(b.getBoundingClientRect().top)); return new Set(tops).size === 1 && getComputedStyle(c).overflowX === 'auto' }))
        if (phone) t(`${W} …and on a phone the row scrolls (wider than the screen)`, await page.evaluate(() => { const c = document.querySelector('[data-reports-chips]'); return c.scrollWidth > c.clientWidth }))
        await shot2(page, '1-today-with-sales', { full: !phone })
        // Yesterday: one chip, no comparison
        await page.locator('[data-chip="yesterday"]').click(); await page.waitForTimeout(900)
        const ry = calls.filter(x => x.action === 'get_report').at(-1)
        t(`${W} Yesterday: one chip, the day before (${addDays(TODAY, -1)}), no comparison line`, (await pressed(page)).join() === 'yesterday' && ry.dateFrom === addDays(TODAY, -1) && ry.dateTo === addDays(TODAY, -1) && (await page.locator('[data-reports-change]').count()) === 0, { p: await pressed(page), ry })
        // Choose dates: only Choose dates selected (it used to leave This week lit too)
        await page.locator('[data-chip="thisWeek"]').click(); await page.waitForTimeout(700)
        await page.locator('[data-chip="custom"]').click(); await page.waitForSelector('[data-reports-custom]'); await page.waitForTimeout(500)
        t(`${W} Choose dates: it is the ONE chip selected (This week no longer stays lit)`, (await pressed(page)).join() === 'custom', await pressed(page))
        await shot2(page, '2-choose-dates', { full: false })
        // typed dates: Choose dates — or the preset they match exactly
        await page.locator('[data-custom-from]').fill(addDays(LAST_MON, 1)); await page.waitForTimeout(700)
        t(`${W} typed dates that match no preset → Choose dates only`, (await pressed(page)).join() === 'custom', await pressed(page))
        await page.locator('[data-custom-from]').fill(LAST_MON); await page.locator('[data-custom-to]').fill(LAST_SUN); await page.waitForTimeout(700)
        t(`${W} typed dates that are exactly last week → Last week selected instead`, (await pressed(page)).join() === 'lastWeek', await pressed(page))
        // Download › For your accountant: "Your accountant uses:" first
        await page.locator('[data-chip="lastWeek"]').click(); await page.waitForTimeout(800)
        await page.locator(vis('[data-download-button]')).click(); await page.waitForSelector(vis('[data-download-menu]')); await page.waitForTimeout(300)
        const usesRow = await txt(page, vis('[data-download-uses]'))
        const opts = await page.evaluate(() => { const m = [...document.querySelectorAll('[data-download-menu]')].find(x => x.offsetParent); return [...m.querySelectorAll('[data-download-uses-select] option')].map(o => o.textContent.trim()) })
        t(`${W} Download › For your accountant: first "Your accountant uses:" with Choose… · Xero · QuickBooks · Sage · FreeAgent · Other / not sure`, /^Your accountant uses:/.test(usesRow) && opts.join('|') === 'Choose…|Xero|QuickBooks|Sage|FreeAgent|Other / not sure', { usesRow, opts })
        t(`${W} …above the files (it is the section's first row)`, await page.evaluate(() => { const m = [...document.querySelectorAll('[data-download-menu]')].find(x => x.offsetParent); const u = m.querySelector('[data-download-uses]'), x = m.querySelector('[data-download-item="xero"]'); return !!u && !!x && u.getBoundingClientRect().top < x.getBoundingClientRect().top }))
        await page.locator(vis('[data-download-uses-select]')).selectOption('xero'); await page.waitForTimeout(500)
        t(`${W} choosing Xero saves it and puts Xero first, "· your software" — the menu stays open`, (calls.filter(x => x.action === 'set_accountant_software').at(-1) || {}).software === 'xero' && /Xero import file · your software/.test(await txt(page, vis('[data-download-item="xero"]'))) && (await page.locator(vis('[data-download-menu]')).count()) === 1)
        await page.waitForTimeout(3500)   // let the "Saved" toast go before the picture
        await shot2(page, '3-download-accountant-uses', { full: !phone })
        await ctx.close()
      }
      {
        // FreeAgent → its file is the Accountant report (first), and no connect prompt — with or without the keys
        const { ctx, page, calls } = await open({ cookies: [['hg-accounting-preview', 'off']], uses: 'xero' })
        await page.waitForSelector('[data-reports-totals]', { timeout: 60000 }); await page.waitForTimeout(600)
        await page.locator(vis('[data-download-button]')).click(); await page.waitForSelector(vis('[data-download-menu]'))
        t(`${W} without the Xero/Intuit keys (as production) the choice is there too`, (await page.locator(vis('[data-download-uses-select]')).count()) === 1)
        await page.locator(vis('[data-download-uses-select]')).selectOption('freeagent'); await page.waitForTimeout(500)
        const items = await page.evaluate(() => [...document.querySelectorAll('[data-download-menu]')].filter(m => m.offsetParent).flatMap(m => [...m.querySelectorAll('[data-download-item]')].map(i => i.getAttribute('data-download-item'))))
        t(`${W} FreeAgent → saved; the Accountant report first`, (calls.filter(x => x.action === 'set_accountant_software').at(-1) || {}).software === 'freeagent' && items.join() === 'summary,orders,accountant,xero,quickbooks,sage,daily', items)
        await ctx.close()
      }
      {
        const { ctx, page } = await open({ uses: 'sage' })
        await page.waitForSelector('[data-reports-totals]', { timeout: 60000 }); await page.waitForTimeout(600)
        t(`${W} Sage chosen (keys or preview on): no "Connect ›" prompt in By day`, (await page.locator('[data-byday-corner="connect"]').count()) === 0)
        await ctx.close()
      }
      {
        // Today before any sale
        const { ctx, page } = await open({ empty: true, dates: { key: 'today' } })
        await page.waitForSelector('[data-reports-no-sales]', { timeout: 60000 }); await page.waitForTimeout(400)
        const ns = await txt(page, '[data-reports-no-sales]')
        t(`${W} Today before any sale: "No sales yet today", then "Your last sales were on …" and its button`, (await txt(page, '[data-no-sales-title]')) === 'No sales yet today' && ns.includes(`Your last sales were on ${dayLabel(LAST_SUN)}.`) && (await page.locator('[data-no-sales-show]').count()) === 1, ns)
        await shot2(page, '4-today-no-sales-yet', { full: false })
        await page.locator('[data-chip="yesterday"]').click(); await page.waitForTimeout(800)
        t(`${W} Yesterday with none: "No sales yesterday"`, (await txt(page, '[data-no-sales-title]')) === 'No sales yesterday', await txt(page, '[data-no-sales-title]'))
        await ctx.close()
      }
      {
        // the 04:00 cut-off: at 01:30 on the truck's clock, "Today" is still last night's trading day
        const clock = new Date(`${TODAY}T01:30:00Z`)   // London is UTC in winter (29 December)
        const { ctx, page, calls } = await open({ dates: null, clock })
        await page.waitForTimeout(1200)
        const r = calls.filter(x => x.action === 'get_report').at(-1)
        t(`${W} at 01:30 "Today" is ${addDays(TODAY, -1)} (the market that ran past midnight is one day — the accounting send's 04:00 cut-off)`, r && r.dateFrom === addDays(TODAY, -1) && r.dateTo === addDays(TODAY, -1), r)
        await ctx.close()
      }

      head(`WHAT THE RETIRED SCREENS CHECKED — ${W}`)
      {
        // reports-sales-1-screens / reports-layout-1-screens / reports-layout-1-live: Reports › Forecasts by its URL
        const { ctx, page, errors } = await open({ q: '?tab=reports&section=forecasts', waitFor: '[data-forecasts]' })
        const g = await page.evaluate(() => ({ sideways: document.documentElement.scrollWidth > innerWidth + 1, url: location.search }))
        t(`${W} ?tab=reports&section=forecasts opens Reports › Forecasts; no sideways scroll; no page error`, (await page.locator('[data-forecasts]').count()) >= 1 && !g.sideways && !errors.length, { g, errors: errors.slice(0, 2) })
        await shot2(page, 'r1-forecasts', { full: false })
        await ctx.close()
      }
      {
        // reports-sales-1-screens: Settings — Loyalty then Reviews; no Accounting any more (reports-one-1); Order settings without the reviews card
        const { ctx, page, errors } = await open({ q: '?tab=settings', dates: null, waitFor: '[data-settings-reviews]' })
        await page.waitForTimeout(1200)
        const tabs = await page.evaluate(() => [...document.querySelectorAll('[data-settings-tab]')].filter(b => b.getClientRects().length).map(b => b.textContent.trim()))
        const li = tabs.indexOf('Loyalty'), ri = tabs.indexOf('Reviews')
        t(`${W} the Settings bar: … Loyalty, Reviews … and no Accounting`, li >= 0 && ri === li + 1 && !tabs.includes('Accounting'), tabs)
        t(`${W} Order settings no longer holds the Google reviews card; Reviews does`, (await page.locator('#order-settings [data-reviews-card], #order-settings :text("Ask for Google reviews")').count()) === 0 && (await page.locator('#reviews :text("Ask for Google reviews")').count()) >= 1)
        t(`${W} Settings › Loyalty is shown on localhost by default (no cookie)`, await page.locator('[data-settings-loyalty]').isVisible())
        await shot2(page, 'r2-settings', { full: false })
        // reports-sales-1-screens: the ? menu's Dev preview
        await page.locator('button[aria-label="User menu"]:visible').first().click(); await page.waitForSelector('[data-dev-preview]', { timeout: 10000 }); await page.waitForTimeout(300)
        const dp = await page.evaluate(() => [document.querySelector('[data-dev-preview-loyalty]')?.getAttribute('data-dev-preview-loyalty'), document.querySelector('[data-dev-preview]')?.innerText.replace(/\s+/g, ' ')])
        t(`${W} the ? menu: "DEV PREVIEW" with "Loyalty" (on) and "Accounting connection"`, dp[0] === 'on' && /DEV PREVIEW/i.test(dp[1]) && /Loyalty/.test(dp[1]) && /Accounting connection/.test(dp[1]), dp)
        await Promise.all([page.waitForEvent('load', { timeout: 60000 }), page.locator('[data-dev-preview-loyalty] button[role=switch]').click()])
        await page.waitForSelector('[data-settings-reviews]', { timeout: 180000 }); await page.waitForTimeout(1500)
        t(`${W} Loyalty off → the cookie hg-loyalty-local=off, Settings › Loyalty gone`, (await ctx.cookies()).some(c => c.name === 'hg-loyalty-local' && c.value === 'off') && !(await page.locator('[data-settings-loyalty]').isVisible()))
        t(`${W} settings: no page error`, !errors.length, errors.slice(0, 2))
        await ctx.close()
      }
      {
        // costs-accounts-1-screens: Menu's item editor "Cost to make" — read back, saved by set_item_cost (never upsert_item)
        const { ctx, page, calls, errors } = await open({ q: '?tab=menu', dates: null, menu: true, waitFor: 'text=Pizzas' })
        await page.locator('text=Pizzas').first().click()
        await page.waitForSelector('text=Margherita', { timeout: 10000 })
        await page.locator('button:has-text("✏️"):visible').first().click()
        await page.waitForSelector('[data-cost-to-make] input', { timeout: 15000 })
        await page.waitForFunction(() => document.querySelector('[data-cost-to-make] input')?.value === '3.2', null, { timeout: 8000 }).catch(() => {})
        await page.locator('[data-cost-to-make]').scrollIntoViewIfNeeded()
        const seen = await page.evaluate(() => ({ text: document.querySelector('[data-cost-to-make]')?.innerText ?? '', value: document.querySelector('[data-cost-to-make] input')?.value, wide: document.documentElement.scrollWidth > innerWidth + 1 }))
        t(`${W} item editor: "Cost to make", its help, the dish's cost read back (3.2), no sideways scroll`, /Cost to make/.test(seen.text) && /Optional\. What one portion costs you in ingredients and packaging\. Used only in your reports; customers never see it\./.test(seen.text) && seen.value === '3.2' && !seen.wide, seen)
        await shot2(page, 'r3-item-editor-cost', { full: false })
        await page.fill('[data-cost-to-make] input', '3.45'); await page.locator('[data-cost-to-make] input').blur(); await page.waitForTimeout(400)
        t(`${W} item editor: blur saves through set_item_cost (never upsert_item)`, calls.some(c => c.action === 'set_item_cost' && c.itemId === 'i1' && String(c.cost) === '3.45') && !calls.some(c => c.action === 'upsert_item' && 'cost' in c), calls.filter(c => /item/.test(c.action)).slice(-3))
        t(`${W} menu: no page error`, !errors.length, errors.slice(0, 2))
        await ctx.close()
      }

      head(`OLD LINKS — ${W}`)
      for (const q of ['?tab=settings&section=accounting', '?tab=reports&panel=accounting']) {
        const { ctx, page } = await open({ q })
        await page.waitForSelector('[data-accounting-panel]', { timeout: 60000 }).catch(() => {})
        t(`${W} ${q} → Reports › Sales with the Accounting panel open`, (await page.locator('[data-accounting-panel]').count()) === 1 && (await page.locator('[data-reports-one]').count()) === 1)
        await ctx.close()
      }
      {
        const { ctx, page } = await open({ q: '?tab=settings', dates: null, waitFor: 'section[id]' })
        await page.waitForTimeout(1500)
        const secs = await page.evaluate(() => [...document.querySelectorAll('section[id]')].map(s => s.id))
        t(`${W} Settings: no Accounting section any more`, !secs.includes('accounting'), secs)
        await ctx.close()
      }
    }
  } finally { await browser.close() }
  fs.writeFileSync(path.join(OUT, 'screens-results.json'), JSON.stringify({ pass, fail, results }, null, 2) + '\n')
  console.log(`\n${fail ? '✗' : '✓'} reports-one-1-screens: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch(e => { console.error(e); process.exit(1) })
