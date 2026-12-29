#!/usr/bin/env node
// scripts/reports-sales-1-screens.cjs — reports-sales-1 (27 December 2026, docs/reports-sales-1-report.md). THE REAL MANAGE PAGE on the dev
// server: Settings › Reviews, Order settings without the reviews card, Reports › Sales (date range, event, connected with drafts on, not
// connected, Pay as you go, no sales), Forecasts, Settings › Loyalty and Settings › Accounting shown by default, and the ? menu's Dev preview.
//
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · node scripts/reports-sales-1-screens.cjs        SIZES=390,1024,768 (default) · OUT=<folder> (default docs/reports-sales-1)
//
// ONE headless Chromium; EVERY /api call is answered here from fixtures (the reports-layout-1-live pattern): a made-up GB copy of the test
// truck, "Test Kitchen (reports-sales-1)". Nothing reaches a database or any other service — anything not on localhost is aborted.
// 🔴 The answers that depend on the dev preview are worked out by the REAL dev-server code, bundled here with NODE_ENV 'development'
// (lib/loyalty/gate.ts loyaltySwitchOn, lib/accounting/preview.ts), from the browser's own Cookie header — so the ? menu's switches, which
// write the cookies, are seen exactly as the dev server sees them. The global loyalty switch is OFF in the fixture (as live).
// Sizes: 390×844 (iPhone), 1024×768 and 768×1024 (iPad). Manage screens at 390 and 1024; Reports › Sales also at 768 (no overflow).
// Writes <OUT>/rs1-<step>-<size>.png and <OUT>/screens-results.json.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const kit = require('./_render-kit.cjs')({ cacheTag: 'reports-sales-1-screens' })
const BASE = process.env.BASE || 'http://localhost:3000'
const OUT = process.env.OUT || path.join(REPO, 'docs/reports-sales-1')
const SIZES = (process.env.SIZES || '390,1024,768').split(',').map(Number)
fs.mkdirSync(OUT, { recursive: true })

let pass = 0, fail = 0
const results = []
const t = (name, ok, detail) => { results.push({ name, ok: !!ok }); if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)

const TZ = 'Europe/London'
const TIME = { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
const TOKEN = 'rs1-test-kitchen-fixture'
const TRUCK_ID = 'rs1-truck'
const GB_SETTINGS = require('./_europe-settings-fixtures.cjs').LIVE().find(r => r.countryCode === 'GB')
const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
const TODAY = ymd(new Date())
const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const dayLabel = day => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`))
const gbp = minor => `£${(minor / 100).toFixed(2)}`

function truck(plan) {
  return { id: TRUCK_ID, name: 'Test Kitchen (reports-sales-1)', slug: 'rs1-test-kitchen', dashboard_token: TOKEN, country: 'GB', currency: 'GBP',
    money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
    show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
    plan, trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
    phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs', events: [], plan_status: 'active' }
}

// ── the sales: three markets last week, twelve orders, six dishes (three with a cost) ──────────────────────────────────────────────
const EVENTS = [
  { id: 'ev-1', venue_name: 'Market Square', town: 'Ely', van_id: null, event_date: addDays(TODAY, -2), status: 'confirmed' },
  { id: 'ev-2', venue_name: 'Brewery Yard', town: 'Cambridge', van_id: null, event_date: addDays(TODAY, -3), status: 'confirmed' },
  { id: 'ev-3', venue_name: 'Night Market', town: 'Ely', van_id: null, event_date: addDays(TODAY, -5), status: 'confirmed' },
]
const MENU = { Margherita: [9, 'Pizzas', 'i-marg'], Pepperoni: [11, 'Pizzas', 'i-pep'], 'Nduja & Honey': [12.5, 'Pizzas', 'i-nduja'], 'Garlic Bread': [4.5, 'Sides', 'i-gb'], 'San Pellegrino': [2.5, 'Drinks', 'i-sp'], Tiramisu: [5, 'Desserts', 'i-tira'] }
const BASKETS = [
  [['Margherita', 2], ['Garlic Bread', 1]], [['Pepperoni', 1], ['San Pellegrino', 2]], [['Nduja & Honey', 1], ['Tiramisu', 1]], [['Margherita', 1]],
  [['Pepperoni', 2], ['Garlic Bread', 2]], [['Margherita', 1], ['San Pellegrino', 1]], [['Nduja & Honey', 2]], [['Tiramisu', 2], ['San Pellegrino', 1]],
  [['Margherita', 3]], [['Pepperoni', 1], ['Garlic Bread', 1], ['Tiramisu', 1]], [['Margherita', 1], ['Nduja & Honey', 1]], [['Garlic Bread', 1], ['San Pellegrino', 1]],
]
const ORDERS = BASKETS.map((b, i) => {
  const ev = EVENTS[i % 3]; const items = b.map(([name, q]) => ({ name, quantity: q, unit_price: MENU[name][0], modifiers: [] }))
  const total = items.reduce((s, x) => s + x.unit_price * x.quantity, 0)
  return { order_key: `k${i + 1}`, id: String(41 + i), customer_name: i % 2 ? 'Walk-up' : ['Ann', 'Ben', 'Cleo', 'Dev', 'Eve', 'Fin'][i % 6], customer_email: i % 2 ? null : `c${i}@example.com`,
    status: 'collected', slot: '12:30', total, discount_amt: 0, created_at: `${ev.event_date}T1${2 + (i % 6)}:${10 + i}:00.000Z`, items, deals: [], event_date: ev.event_date, event_id: ev.id, currency: 'GBP' }
})
const PAYMENTS = ORDERS.filter(o => o.customer_email).map(o => ({ order_key: o.order_key, kind: 'charge', channel: 'online', amount_minor: Math.round(o.total * 100), state: 'succeeded' }))
const COSTS = [{ item_id: 'i-marg', cost_minor: 280, currency: 'GBP', effective_from: '2026-01-01' }, { item_id: 'i-pep', cost_minor: 340, currency: 'GBP', effective_from: '2026-01-01' }, { item_id: 'i-gb', cost_minor: 90, currency: 'GBP', effective_from: '2026-01-01' }]

let L = null   // the bundled dev-server code
function reportFor(eventId, from, to, empty) {
  const os = empty ? [] : ORDERS.filter(o => (eventId ? o.event_id === eventId : o.event_date >= from && o.event_date <= to))
  if (!os.length) return null
  const qty = {}, rev = {}
  for (const o of os) for (const it of o.items) { qty[it.name] = (qty[it.name] || 0) + it.quantity; rev[it.name] = (rev[it.name] || 0) + it.quantity * it.unit_price }
  const topItems = Object.keys(qty).map(name => ({ name, qty: qty[name], revenue: rev[name] })).sort((a, b) => b.revenue - a.revenue)
  const rows = L.accountRows({ orders: os, payments: PAYMENTS, costs: COSTS, itemIdByName: Object.fromEntries(Object.entries(MENU).map(([n, v]) => [n, v[2]])), tax: { inclusive: true, rateMilli: 20000 }, timeZone: TZ, currency: 'GBP' })
  const eventsMap = Object.fromEntries(EVENTS.map(e => [e.id, e]))
  return { totalOrders: os.length, orders: os, eventsMap, eventsByDate: {}, itemCategories: Object.fromEntries(Object.entries(MENU).map(([n, v]) => [n, v[1]])), categoryOrder: ['Pizzas', 'Sides', 'Drinks', 'Desserts'],
    topItems, accounts: { rows, currency: 'GBP', taxLabel: 'VAT', taxInclusive: true } }
}
/** get_accounting_history's answer for the range, with the connection the REAL dev-server code gives for this browser's cookies. */
function historyFor(from, to, cookie, plan, empty) {
  const state = L.accountingPreviewState({ headers: { get: k => (k === 'cookie' ? cookie : null) } })
  const conn = state === 'connected' ? L.PREVIEW_HISTORY_CONN : null
  const days = []
  for (let d = to; d >= from; d = addDays(d, -1)) {
    const os = empty ? [] : ORDERS.filter(o => o.event_date === d)
    const ev = EVENTS.find(e => e.event_date === d)
    const totalMinor = os.reduce((s, o) => s + Math.round(o.total * 100), 0)
    const status = !os.length ? (ev ? 'nothing' : 'not_trading') : !conn ? null : d === addDays(TODAY, -2) ? 'sending' : d === addDays(TODAY, -3) ? 'waiting' : 'draft'
    days.push({ day: d, label: dayLabel(d), markets: ev && os.length ? [ev.venue_name] : [], totalMinor: os.length ? totalMinor : null, total: os.length ? gbp(totalMinor) : null,
      adjustment: null, adjustmentText: null, status, waitingEvent: status === 'waiting' ? ev.venue_name : null,
      references: status === 'draft' ? [`HG-${d.replace(/-/g, '')}-SALES`] : [], closed: status === 'draft', summary: null })
  }
  return { ok: true, available: !!state, planAllows: plan !== 'payg',
    connection: conn ? { provider: 'xero', program: 'Xero', orgName: conn.org_name, status: 'active', drafts: true } : null, from, to, currency: 'GBP', days, waiting: null }
}
const LOYALTY = plan => ({ available: true, planAllows: plan !== 'payg', settings: { enabled: true, stampsRequired: 8, rewardType: 'free_item', rewardMenuItemId: 'i-marg', rewardAmountMinor: null, rewardLabel: 'Free Margherita', rewardExpiry: '12m', stampStyle: 'pizza' },
  items: [{ id: 'i-marg', name: 'Margherita', price: 9, visible: true }, { id: 'i-pep', name: 'Pepperoni', price: 11, visible: true }], look: { truckName: 'Test Kitchen (reports-sales-1)', colour: '#0F766E', stamp: { kind: 'emoji', emoji: '🍕', src: '/loyalty-emoji/1f355.svg' } }, logoStamp: null, emoji: { emoji: '🍕', src: '/loyalty-emoji/1f355.svg' } })   // ⚠️ RE-PINNED (stamps-colour-1)
const FILE_CSV = '*ContactName,EmailAddress,InvoiceNumber\r\n"HatchGrab daily sales",,HG-20261201-SALES\r\n'

async function wire(page, state) {
  const errors = []; const calls = []
  page.on('pageerror', e => errors.push(e.message))
  // the app's error boundary swallows render errors (no pageerror): keep console.error's arguments so a failure can say what broke
  await page.addInitScript(() => { window.__errs = []; const ce = console.error; console.error = function (...a) { try { const m = a.map(x => (x && x.stack) ? x.stack : String(x)).join(' '); if (!/account-deletion|Failed to load resource/.test(m)) window.__errs.push(m.slice(0, 1200)) } catch { /* */ } return ce.apply(this, a) } })
  await page.addInitScript(() => {
    const t0 = Date.now(); const ab = AbortController.prototype.abort
    AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) }
    try { localStorage.setItem('hg_trial_reminder_shown', new Date().toDateString()) } catch { /* private */ }
  })
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    const cookie = (await req.allHeaders()).cookie || ''
    const R = { headers: { get: k => (k === 'cookie' ? cookie : null) } }
    if (u.pathname === '/api/manage' && req.method() === 'GET') return json({ truck: truck(state.plan), countrySettings: GB_SETTINGS,
      appsAvailable: { ios: false, android: false }, plans: require('./_plans-catalog-fixture.cjs').seedCatalog(), whatsappConnection: null, whatsappUsage: null, userRole: 'owner', currentUserId: null,
      ownerEmail: 'test@example.com', ownerAuthUserId: null, categories: [], items: [], subcategories: [], modifierGroups: [], modifierOptions: [],
      categoryModGroups: [], itemModGroups: [], bundles: [], upsellRules: [], pendingEmailChange: null })
    if (u.pathname === '/api/manage') {
      const b = JSON.parse(req.postData() || '{}'); calls.push(b)
      if (b.action === 'get_loyalty_settings') { L.resetLoyaltySwitchCache(); return json((await L.loyaltySwitchOn(state.db, R)) ? LOYALTY(state.plan) : { available: false }) }
      if (b.action === 'get_accounting_settings') {
        const s = L.accountingPreviewState(R)
        return json(s ? L.previewAccountingPage(s, state.plan !== 'payg', 'VAT', L.providersNeedingKeys(R)) : { available: false })
      }
      if (b.action === 'get_accounting_history') return json(historyFor(b.from, b.to, cookie, state.plan, state.empty))
      if (b.action === 'accounting_disconnect' && L.accountingPreviewOn(R)) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'set-cookie': 'hg-accounting-preview=disconnected; Path=/; Max-Age=31536000; SameSite=Lax' }, body: '{"ok":true}' })
      if (b.action === 'accounting_send_now') return json({ ok: true, result: { sent: [], drafted: [] } })
      if (b.action === 'get_accounting_file') {
        if (b.format === 'offer') return json({ quickbooks: true, sage: true, hasSales: !state.empty && ORDERS.some(o => o.event_date >= b.from && o.event_date <= b.to) })
        return json({ ok: true, filename: `hatchgrab-${b.format}-${b.from}-to-${b.to}.csv`, csv: FILE_CSV, days: 3, note: b.format === 'accountant' ? null : b.format })
      }
      if (b.action === 'get_report') return json({ ok: true, report: reportFor(b.eventId, b.dateFrom, b.dateTo, state.empty) })
      if (b.action === 'get_recent_events') return json({ ok: true, events: EVENTS })
      if (b.action === 'get_vans') return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
      if (b.action === 'get_accounts_settings') return json({ ok: true, taxYearStart: { month: 4, day: 6 } })
      if (b.action === 'get_market_outlook') return json({ ok: true, withheld: [], forecastOff: false, markets: [] })
      if (b.action === 'get_forecast_review') return json({ ok: true, markets: [] })
      if (b.action === 'delivery_status') return json({ cardReady: true, open: 0, next: null, lookupReady: true })
      if (b.action === 'get_review_settings') return json({ settings: { enabled: true, url: 'https://g.page/r/test-kitchen/review', place: { name: 'Test Kitchen', address: 'Market Square, Ely' }, timing: '2h' }, findAvailable: false })
      return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }], events: [] })
    }
    if (u.pathname === '/api/auth/me') return json({ first_name: 'Test' })
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return { errors, calls }
}

/** Anything inside `sel` sticking out of it or the screen, and sideways scroll. */
function geometry(sel) {
  const box = document.querySelector(sel)
  if (!box) return null
  const cr = box.getBoundingClientRect(); const out = []
  for (const el of box.querySelectorAll('*')) {
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue
    if (el.closest('select, [data-subtab-bar], [role=dialog]')) continue
    if (r.left < cr.left - 0.5 || r.right > cr.right + 0.5) out.push(`${el.tagName.toLowerCase()} "${(el.textContent || '').trim().slice(0, 40)}" ${Math.round(r.left)}–${Math.round(r.right)} vs ${Math.round(cr.left)}–${Math.round(cr.right)}`)
  }
  if (cr.right > innerWidth + 0.5 || cr.left < -0.5) out.push(`box ${Math.round(cr.left)}–${Math.round(cr.right)} vs viewport ${innerWidth}`)
  return { out, sideways: document.documentElement.scrollWidth > innerWidth + 1, text: box.innerText.replace(/\s+/g, ' ') }
}

async function run() {
  L = await kit.bundle('rs1-screens', [
    "export { loyaltySwitchOn, resetLoyaltySwitchCache } from '@/lib/loyalty/gate'",
    "export { accountingPreviewState, accountingPreviewOn, providersNeedingKeys, previewAccountingPage, PREVIEW_HISTORY_CONN } from '@/lib/accounting/preview'",
    "export { accountRows } from '@/lib/accounts/ledger'",
  ].join('\n'))
  for (const k of ['XERO_CLIENT_ID', 'XERO_CLIENT_SECRET', 'QUICKBOOKS_CLIENT_ID', 'QUICKBOOKS_CLIENT_SECRET', 'ACCOUNTING_TOKEN_KEY']) delete process.env[k]
  const dbOff = { from: () => ({ select: () => ({ limit: () => ({ maybeSingle: async () => ({ data: { loyalty_enabled: false }, error: null }) }) }) }) }
  const browser = await pw.chromium.launch()
  const iphone = pw.devices['iPhone 13']
  const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
  try {
    for (const width of SIZES) {
      const height = width === 390 ? 844 : width === 1024 ? 768 : 1024
      const W = width === 768 ? '768x1024' : width === 1024 ? '1024x768' : '390'
      // ⚠️ RE-PINNED (stamps-colour-1): no cookie is now the real NOT-connected state — the connected screens ask for hg-accounting-preview=connected ("Pretend Xero is connected")
      const open = async ({ plan = 'pro', empty = false, cookies = [['hg-accounting-preview', 'connected']], q = '?tab=reports' } = {}) => {
        const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
          userAgent: (width === 390 ? iphone.userAgent : IPAD) + ' HatchGrabNativeApp', locale: 'en-GB', timezoneId: TZ, acceptDownloads: true })
        if (cookies.length) await ctx.addCookies(cookies.map(([name, value]) => ({ name, value, url: BASE })))
        const page = await ctx.newPage()
        const state = { plan, empty, db: dbOff }
        const w = await wire(page, state)
        await page.goto(`${BASE}/manage/${TOKEN}${q}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
        return { ctx, page, ...w }
      }
      const unbox = page => page.addStyleTag({ content: 'html,body{height:auto!important;min-height:0!important;overflow:visible!important} main{overflow:visible!important;height:auto!important;max-height:none!important;flex:none!important} .h-screen,.h-dvh{height:auto!important;min-height:100vh}' })
      const hide = page => page.evaluate(() => { document.querySelectorAll('nextjs-portal').forEach(e => { e.style.display = 'none' }) }).catch(() => {})
      const shot = async (page, step, { full = true, sel } = {}) => {
        await hide(page)
        const file = path.join(OUT, `rs1-${step}-${W}.png`)
        if (sel) await page.locator(sel).first().screenshot({ path: file })
        else {
          // the unboxing style comes off straight after the shot: left on, Settings' last-section min-height (which follows the scroller's
          // height) would grow the scroller without end
          const tag = full ? await unbox(page) : null; await page.waitForTimeout(250); await page.screenshot({ path: file, fullPage: full })
          if (tag) { await tag.evaluate(e => e.remove()); await page.waitForTimeout(250) }
        }
        console.log(`  · rs1-${step}-${W}.png`)
      }
      const fits = async (page, step, sel = 'main') => {
        const g = await page.evaluate(geometry, sel)
        t(`${W} ${step}: nothing sticks out, no sideways scroll`, g && !g.out.length && !g.sideways, g && { out: g.out.slice(0, 4), sideways: g.sideways })
        return g ? g.text : ''
      }
      const manageSize = width !== 768

      head(`REPORTS › SALES ${W}`)
      {
        const { ctx, page, errors, calls } = await open()
        await page.waitForSelector('[data-reports-totals]', { timeout: 180000 }); await page.waitForSelector('[data-reports-sent="connected"]', { timeout: 30000 }); await page.waitForTimeout(800)
        const pills = await page.evaluate(() => [...document.querySelectorAll('[data-reports-section]')].map(b => [b.textContent.trim(), b.getAttribute('aria-selected')]))
        t(`${W} two pills: "Sales" (selected) / "Forecasts"`, pills.map(p => p[0]).join('|') === 'Sales|Forecasts' && pills[0][1] === 'true', pills)
        const text = await fits(page, 'sales by date range, connected (drafts on)')
        t(`${W} "Everything below follows these dates" under the filter`, (await page.locator('[data-reports-follows]').innerText()) === 'Everything below follows these dates')
        const totals = await page.evaluate(() => [...document.querySelectorAll('[data-reports-total]')].map(e => e.innerText.replace(/\s+/g, ' ')))
        t(`${W} totals: Sales · Orders · Profit · Average order`, totals.length === 4 && /^Sales £/.test(totals[0]) && /^Orders \d+$/.test(totals[1]) && /^Profit £/.test(totals[2]) && /^Average order £/.test(totals[3]), totals)
        const order = await page.evaluate(() => ['[data-reports-totals]', '[data-reports-what-sold]', '[data-reports-money]', '[data-reports-accountant]', '[data-reports-sent]', '[data-reports-orders-head]'].map(s => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().top + scrollY) : -1 }))
        t(`${W} sections in order: Totals, What sold, Money, For your accountant, Sent to Xero, Orders`, order.every((y, i) => y >= 0 && (i === 0 || y > order[i - 1])), order)
        t(`${W} What sold: the top 5, then "All items ›"`, (await page.locator('[data-reports-items="top"] tbody tr').count()) === 5 && (await page.locator('[data-reports-all-items]').innerText()) === 'All items ›')
        const acct = (await page.locator('[data-reports-accountant]').innerText()).replace(/\s+/g, ' ')
        t(`${W} For your accountant: Xero, QuickBooks, Sage, Orders (spreadsheet), Events (spreadsheet), Daily summary, the help line`, /^For your accountant ⬇ Xero ⬇ QuickBooks ⬇ Sage ⬇ Orders \(spreadsheet\) ⬇ Events \(spreadsheet\) ⬇ Daily summary Xero, QuickBooks and Sage files import straight into that program\. The spreadsheets open in Excel or Numbers\. FreeAgent: give your accountant the daily summary\./.test(acct), acct.slice(0, 400))
        const sent = (await page.locator('[data-reports-sent]').innerText()).replace(/\s+/g, ' ')
        t(`${W} Sent to Xero · Pizza Kitchen Ltd · drafts on, Send now, Settings ›, the days with their statuses`, /^Sent to Xero · Pizza Kitchen Ltd · drafts on Send now Settings ›/.test(sent) && /Sent as draft/.test(sent) && /Sending soon/.test(sent) && /Waiting — close Brewery Yard to finish this day/.test(sent) && /Not trading/.test(sent), sent.slice(0, 300))
        const money = (await page.locator('[data-reports-money]').innerText()).replace(/\s+/g, ' ')
        t(`${W} Money: gross, refunds, VAT, net, by channel, by payment, cost, profit`, /^Money/.test(money) && /Gross sales/.test(money) && /Refunds/.test(money) && /VAT/.test(money) && /Net sales/.test(money) && /Cost of dishes sold/.test(money) && /Gross sales by payment/i.test(money) && /Profit/.test(money), money.slice(0, 300))
        if (manageSize || width === 768) await shot(page, '1-sales-range-connected')
        // byte-for-byte: each import button sends accounting-1's request and saves the file exactly as the server sent it
        const range = calls.filter(c => c.action === 'get_report').at(-1)
        for (const f of ['xero', 'quickbooks', 'sage', 'accountant']) {
          const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.locator(`[data-accounting-download="${f}"]`).click()])
          const bytes = fs.readFileSync(await dl.path(), 'utf8')
          const c = calls.filter(x => x.action === 'get_accounting_file' && x.format === f).at(-1)
          t(`${W} ⬇ ${f}: get_accounting_file { format: "${f}", from, to } with the report's dates; the file saved byte-for-byte as sent`, c && c.from === range.dateFrom && c.to === range.dateTo && Object.keys(c).filter(k => k !== 'token').sort().join() === 'action,format,from,to' && bytes === FILE_CSV && dl.suggestedFilename() === `hatchgrab-${f}-${range.dateFrom}-to-${range.dateTo}.csv`, { c, range })
          await page.waitForTimeout(300)
        }
        for (const k of ['orders', 'events']) {
          const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.locator(`[data-accounts-download="${k}"]`).click()])
          t(`${W} ⬇ ${k === 'orders' ? 'Orders' : 'Events'} (spreadsheet): today's accountant CSV (accounts-${k}-<dates>.csv)`, dl.suggestedFilename() === `accounts-${k}-${range.dateFrom}-to-${range.dateTo}.csv`, dl.suggestedFilename())
        }
        await page.locator('[data-reports-all-items]').click(); await page.waitForTimeout(300)
        t(`${W} "All items ›" opens the full table (6 dishes)`, (await page.locator('[data-reports-items="all"] tbody tr').count()) === 6)
        // Settings › → Settings › Accounting; See what's been sent › → back to Sales at Sent
        await page.locator('[data-reports-sent] [data-accounting-tab-settings]').click()
        await page.waitForSelector('[data-accounting-connected]', { timeout: 30000 }).catch(async e => { console.log(page.url(), errors, await page.evaluate(() => window.__errs)); throw e }); await page.waitForTimeout(1500)
        await page.locator('[data-accounting-see-sent]').click()
        await page.waitForSelector('[data-reports-sent="connected"]', { timeout: 30000 }); await page.waitForTimeout(1200)
        const pos = await page.evaluate(() => { const r = document.querySelector('[data-reports-sent]').getBoundingClientRect(); return { top: Math.round(r.top), h: innerHeight, sel: document.querySelector('[data-reports-section="sales"]').getAttribute('aria-selected') } })
        t(`${W} "See what's been sent ›" → Reports › Sales, scrolled to "Sent to Xero"`, pos.sel === 'true' && pos.top >= 0 && pos.top < pos.h * 0.6, pos)
        t(`${W} no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page, errors, calls } = await open({ q: '?section=accounting' })
        await page.waitForSelector('[data-reports-sent="connected"]', { timeout: 180000 }); await page.waitForTimeout(1200)
        const top = await page.evaluate(() => Math.round(document.querySelector('[data-reports-sent]').getBoundingClientRect().top))
        t(`${W} an old ?section=accounting link opens Reports › Sales at "Sent to Xero"`, (await page.locator('[data-reports-section="sales"]').getAttribute('aria-selected')) === 'true' && top >= 0 && top < height * 0.6, top)
        // the Event filter: the accounting files and the sent list follow that event's trading day
        const evBtn = page.locator('button:visible', { hasText: /^📍 Event$/ }).first()
        await evBtn.click(); await page.waitForTimeout(300)
        await page.locator('select:visible').filter({ hasText: 'Select an event' }).first().selectOption('ev-2')
        await page.waitForTimeout(1500)
        const day = EVENTS[1].event_date
        const h = calls.filter(c => c.action === 'get_accounting_history').at(-1), o = calls.filter(c => c.action === 'get_accounting_file' && c.format === 'offer').at(-1)
        t(`${W} Event filter (Brewery Yard): the sent list and the files use its trading day (${day})`, h && h.from === day && h.to === day && o && o.from === day && o.to === day, { h, o })
        const totals = await page.evaluate(() => [...document.querySelectorAll('[data-reports-total]')].map(e => e.innerText.replace(/\s+/g, ' ')))
        t(`${W} Event filter: the totals are that event's (4 orders)`, totals[1] === 'Orders 4', totals)
        await fits(page, 'sales by event')
        if (manageSize) await shot(page, '2-sales-event')
        t(`${W} no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      for (const [step, opts, expect] of [
        ['3-sales-not-connected', { cookies: [] }, 'not-connected'],   // ⚠️ RE-PINNED (stamps-colour-1): the default, no cookie
        ['4-sales-payg', { plan: 'payg' }, null],
        ['5-sales-no-sales', { empty: true }, 'connected'],
      ]) {
        const { ctx, page, errors } = await open(opts)
        await page.waitForSelector('[data-reports-section="sales"]', { timeout: 180000 }); await page.waitForTimeout(2500)
        const sent = await page.locator('[data-reports-sent]').getAttribute('data-reports-sent').catch(() => null)
        if (expect === 'not-connected') t(`${W} not connected (Pro): one line "Connect Xero or QuickBooks to send your sales automatically. Settings ›"`, sent === 'not-connected' && (await page.locator('[data-reports-sent]').innerText()).replace(/\s+/g, ' ') === 'Connect Xero or QuickBooks to send your sales automatically. Settings ›')
        if (step === '4-sales-payg') t(`${W} Pay as you go: no Sent section at all; the downloads still there`, (await page.locator('[data-reports-sent]').count()) === 0 && (await page.locator('[data-accounting-download="xero"]').count()) === 1)
        if (step === '5-sales-no-sales') t(`${W} no sales: "No sales in these dates." in For your accountant (no buttons)`, (await page.locator('[data-accounting-no-sales]').innerText()) === 'No sales in these dates.' && (await page.locator('[data-accounting-download]').count()) === 0)
        await fits(page, step.slice(2))
        if (manageSize || width === 768) await shot(page, step)
        t(`${W} ${step.slice(2)}: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page, errors } = await open({ q: '?tab=reports&section=forecasts' })
        await page.waitForSelector('[data-forecasts]', { timeout: 180000 }); await page.waitForTimeout(800)
        await fits(page, 'forecasts')
        if (manageSize) await shot(page, '6-forecasts')
        t(`${W} forecasts: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      if (!manageSize) continue

      head(`SETTINGS ${W}`)
      {
        const { ctx, page, errors } = await open({ q: '?tab=settings' })
        await page.waitForSelector('[data-settings-reviews]', { timeout: 180000 }); await page.waitForSelector('[data-accounting-connected]', { timeout: 30000 }); await page.waitForTimeout(1500)
        const tabs = await page.evaluate(() => [...document.querySelectorAll('[data-settings-tab]')].filter(b => b.getClientRects().length).map(b => b.textContent.trim()))
        const li = tabs.indexOf('Loyalty'), ri = tabs.indexOf('Reviews'), ai = tabs.indexOf('Accounting')
        t(`${W} the Settings bar: … Loyalty, Reviews, Accounting … (Loyalty and Accounting shown by default on localhost)`, li >= 0 && ri === li + 1 && ai === ri + 1, tabs)
        t(`${W} Order settings no longer holds the Google reviews card; Reviews does`, (await page.locator('#order-settings [data-reviews-card], #order-settings :text("Ask for Google reviews")').count()) === 0 && (await page.locator('#reviews :text("Ask for Google reviews")').count()) >= 1)
        t(`${W} Settings › Loyalty is shown (the dev default, no cookie)`, (await page.locator('[data-settings-loyalty]').isVisible()))
        t(`${W} Settings › Accounting is shown with the fixture connection: "Connected to Xero · Pizza Kitchen Ltd"`, /Pizza Kitchen Ltd/.test(await page.locator('[data-accounting-connected]').innerText()))
        await fits(page, 'settings')
        await shot(page, '7-settings-reviews', { sel: '#reviews' })
        await shot(page, '8-order-settings', { sel: '#order-settings' })
        await shot(page, '9-settings-loyalty', { sel: '#loyalty' })
        await shot(page, '10-settings-accounting', { sel: '#accounting' })
        // the preview's Disconnect → not connected, the Connect buttons disabled "Needs the … app keys"
        page.once('dialog', d => d.accept())
        const disc = page.locator('#accounting button', { hasText: /^Disconnect/ }).first()
        if (await disc.count()) {
          await disc.click(); await page.waitForTimeout(400)
          const confirm = page.locator('button', { hasText: /^Disconnect$/ }).last(); if (await confirm.isVisible().catch(() => false)) await confirm.click()
          await page.waitForSelector('[data-needs-keys]', { timeout: 15000 }).catch(() => {})
          await page.waitForTimeout(800)
        }
        const keys = await page.evaluate(() => [...document.querySelectorAll('[data-accounting-connect-button]')].map(b => [b.textContent.trim(), b.disabled]))
        t(`${W} not connected in the preview: "Needs the Xero app keys" / "Needs the Intuit app keys", both disabled`, keys.length === 2 && keys[0][0] === 'Needs the Xero app keys' && keys[1][0] === 'Needs the Intuit app keys' && keys.every(k => k[1] === true), keys)
        await shot(page, '11-settings-accounting-needs-keys', { sel: '#accounting' })
        t(`${W} settings: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }

      head(`THE ? MENU'S DEV PREVIEW ${W}`)
      {
        const { ctx, page, errors } = await open({ q: '?tab=settings' })
        await page.waitForSelector('[data-settings-loyalty]', { timeout: 180000 }); await page.waitForTimeout(1500)
        const openMenu = async () => { await page.locator('button[aria-label="User menu"]:visible').first().click(); await page.waitForSelector('[data-dev-preview]', { timeout: 10000 }); await page.waitForTimeout(300) }
        await openMenu()
        const st = async () => page.evaluate(() => [document.querySelector('[data-dev-preview-loyalty]')?.getAttribute('data-dev-preview-loyalty'), document.querySelector('[data-dev-preview-accounting]')?.getAttribute('data-dev-preview-accounting'), document.querySelector('[data-dev-preview]')?.innerText.replace(/\s+/g, ' ')])
        let s = await st()
        t(`${W} the ? menu: "DEV PREVIEW" with "Loyalty" and "Accounting connection", both on by default`, s[0] === 'on' && s[1] === 'on' && /DEV PREVIEW Loyalty Accounting connection/i.test(s[2]), s)
        await shot(page, '12-menu-dev-preview-on', { full: false })
        await Promise.all([page.waitForEvent('load', { timeout: 60000 }), page.locator('[data-dev-preview-loyalty] button[role=switch]').click()])
        await page.waitForSelector('[data-settings-reviews]', { timeout: 180000 }); await page.waitForTimeout(2000)
        t(`${W} Loyalty off → the cookie hg-loyalty-local=off, Settings › Loyalty gone`, (await ctx.cookies()).some(c => c.name === 'hg-loyalty-local' && c.value === 'off') && !(await page.locator('[data-settings-loyalty]').isVisible()))
        await openMenu()
        await Promise.all([page.waitForEvent('load', { timeout: 60000 }), page.locator('[data-dev-preview-accounting] button[role=switch]').click()])
        await page.waitForSelector('[data-settings-reviews]', { timeout: 180000 }); await page.waitForTimeout(2000)
        const ck = Object.fromEntries((await ctx.cookies()).map(c => [c.name, c.value]))
        t(`${W} Accounting connection off → hg-accounting-preview=off and hg-accounting-connection=off, Settings › Accounting gone`, ck['hg-accounting-preview'] === 'off' && ck['hg-accounting-connection'] === 'off' && !(await page.locator('#accounting').isVisible()))
        const tabs = await page.evaluate(() => [...document.querySelectorAll('[data-settings-tab]')].filter(b => b.getClientRects().length).map(b => b.textContent.trim()))
        t(`${W} …and the Settings bar has neither (Reviews stays)`, !tabs.includes('Loyalty') && !tabs.includes('Accounting') && tabs.includes('Reviews'), tabs)
        await openMenu()
        s = await st()
        t(`${W} the ? menu now shows both switches off`, s[0] === 'off' && s[1] === 'off', s)
        await shot(page, '13-menu-dev-preview-off', { full: false })
        await page.keyboard.press('Escape'); await page.mouse.click(5, height - 5); await page.waitForTimeout(300)
        await shot(page, '14-settings-preview-off')
        // and back on
        await openMenu()
        await Promise.all([page.waitForEvent('load', { timeout: 60000 }), page.locator('[data-dev-preview-loyalty] button[role=switch]').click()])
        await page.waitForSelector('[data-settings-reviews]', { timeout: 180000 }); await page.waitForTimeout(1500)
        await openMenu()
        await Promise.all([page.waitForEvent('load', { timeout: 60000 }), page.locator('[data-dev-preview-accounting] button[role=switch]').click()])
        // ⚠️ RE-PINNED (stamps-colour-1): Accounting comes back NOT connected (the real state); "Pretend Xero is connected" brings the connection back
        await page.waitForSelector('[data-settings-loyalty]', { timeout: 180000 }); await page.waitForSelector('[data-accounting-connect-button]', { timeout: 30000 })
        t(`${W} both back on → Settings › Loyalty and Settings › Accounting (not connected: the Connect buttons) return`, (await page.locator('[data-settings-loyalty]').isVisible()) && (await page.locator('[data-accounting-connect-button]').count()) === 2 && (await page.locator('[data-accounting-connected]').count()) === 0)
        await openMenu()
        await Promise.all([page.waitForEvent('load', { timeout: 60000 }), page.locator('[data-dev-preview-xero] button[role=switch]').click()])
        await page.waitForSelector('[data-accounting-connected]', { timeout: 180000 })
        t(`${W} "Pretend Xero is connected" on → hg-accounting-preview=connected, Settings › Accounting connected`, (await ctx.cookies()).some(c => c.name === 'hg-accounting-preview' && c.value === 'connected') && (await page.locator('[data-accounting-connected]').isVisible()))
        t(`${W} dev preview: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
    }
  } finally { await browser.close() }
  fs.writeFileSync(path.join(OUT, 'screens-results.json'), JSON.stringify({ pass, fail, results }, null, 1))
  console.log(`\n${fail ? '✗' : '✓'} reports-sales-1-screens: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch(e => { console.error(e); process.exit(1) })
