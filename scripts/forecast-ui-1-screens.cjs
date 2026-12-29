#!/usr/bin/env node
// scripts/forecast-ui-1-screens.cjs — forecast-ui-1 (24 December 2026, docs/forecast-ui-1-report.md). THE "NEXT MARKET" PANEL, ON SCREEN.
// ⚠️ reports-layout-1 (26 Dec 2026): the panel left the dashboard; every scenario now checks it is NOT there (its content: reports-one-1-screens).
//
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · node scripts/forecast-ui-1-screens.cjs        WIDTHS=390,1280 (default)  ONLY_SCEN=forecast,details,newpitch,staff,planoff,live
//
// The REAL dashboard (/dashboard/<token>?tab=orders) on the dev server, ONE headless Chromium, with EVERY /api call answered here from
// fixtures (the pattern of scripts/event-once-1-screens.cjs): a made-up GB copy of the test truck and ONE market. Nothing reaches a
// database, Supabase, Stripe or PostHog — anything not on localhost is aborted. No real truck is opened (never Pizzeria Gusto or any
// trading truck). The get_market_outlook answer is shaped exactly like lib/forecast/outlook.ts's OutlookMarket (model 2).
// Scenarios:
//   forecast — owner, Pro, the market tomorrow, a forecast from 6 markets at the same place ("Good history"), a dish that ran out last time,
//              notes from last time, weather → the full panel;
//   details  — the same, "Show details" pressed;
//   newpitch — owner, fewer than 3 comparable markets and none at this place → "First market here", "No forecast yet", "Ordered so far";
//   staff    — a staff login (the server withholds the forecast: forecast null) → the prep, weather and notes only;
//   planoff  — a plan without forecasting (payg; forecast null) → the same as staff, no upsell;
//   live     — the market is open (service) → the panel is NOT rendered and get_market_outlook is never asked.
// Checks at each width: the panel's words; nothing sticks out of the panel; nothing covers its key parts (elementFromPoint); no sideways
// scroll; no page error. Writes docs/forecast-ui-1/screens-<scenario>-<width>.png (the viewport) and …-panel.png (the whole panel) and screens-results.json.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const BASE = process.env.BASE || 'http://localhost:3000'
const OUT = path.join(REPO, 'docs/forecast-ui-1')
const WIDTHS = (process.env.WIDTHS || '390,1280').split(',').map(Number)
fs.mkdirSync(OUT, { recursive: true })

let pass = 0, fail = 0
const fails = []
const t = (name, ok, detail) => { if (ok) pass++; else { fail++; fails.push(name); console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(detail).slice(0, 500)}` : ''}`) } }

// ── fixtures ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const TZ = 'Europe/London'
const fmt = (d, o) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o }).format(d)
const now = new Date()
const ymdOf = d => fmt(d, { year: 'numeric', month: '2-digit', day: '2-digit' }).split('/').reverse().join('-')
const hmOf = d => fmt(d, { hour: '2-digit', minute: '2-digit', hour12: false })
const plus = mins => new Date(now.getTime() + mins * 60_000)
const TODAY = ymdOf(now)
const TOMORROW = ymdOf(plus(1440))
const daysAgo = n => ymdOf(plus(-n * 1440))
const TIME = { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
const TRUCK_ID = 'fu1-truck'
const VENUE = 'Market Square'

const SCEN = {
  forecast: { status: 'confirmed', date: TOMORROW, s: '17:00', e: '21:00', role: 'owner', plan: 'pro', outlook: 'full' },
  details: { status: 'confirmed', date: TOMORROW, s: '17:00', e: '21:00', role: 'owner', plan: 'pro', outlook: 'full', details: true },
  newpitch: { status: 'confirmed', date: TOMORROW, s: '17:00', e: '21:00', role: 'owner', plan: 'pro', outlook: 'new', venue: 'Fair Field' },
  staff: { status: 'confirmed', date: TOMORROW, s: '17:00', e: '21:00', role: 'staff', plan: 'pro', outlook: 'prep' },
  planoff: { status: 'confirmed', date: TOMORROW, s: '17:00', e: '21:00', role: 'owner', plan: 'payg', outlook: 'prep' },
  live: (() => { const s = hmOf(plus(-30)), e = ymdOf(plus(180)) === TODAY ? hmOf(plus(180)) : '23:55'; return { status: 'open', date: TODAY, s: ymdOf(plus(-30)) === TODAY ? s : '00:05', e, role: 'owner', plan: 'pro', outlook: 'full', opened_at: plus(-30).toISOString() } })(),
}
const SCENARIOS = (process.env.ONLY_SCEN || Object.keys(SCEN).join(',')).split(',')

function eventRow(sc) {
  return {
    id: 'ev-1', truck_id: TRUCK_ID, event_date: sc.date, venue_name: sc.venue || VENUE, venue_address: null, address: null,
    town: 'Royston', postcode: 'SG8 7AA', start_time: `${sc.s}:00`, end_time: `${sc.e}:00`, status: sc.status, auto_open: false, auto_close: false,
    opened_at: sc.opened_at || null, closed_at: null, confirmed_at: plus(-1440).toISOString(), customer_note: null, notes: null, source: null,
    van_id: 'van-1', collection_interval_mins: 5, paused_until: null, extra_wait_mins: 0, order_ready_override: null,
    is_private: false, private_name: null, event_type_id: null, overlap_dismissed_at: null,
  }
}
function dashTruck(token, sc) {
  return { id: TRUCK_ID, name: 'Test Kitchen (forecast-ui-1)', slug: 'fu1-test-kitchen', dashboard_token: token, country: 'GB', currency: 'GBP',
    money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
    show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
    plan: sc.plan, trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
    phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs' }
}
const MENU_ITEMS = [['Margherita', 9.5, 'Pizza'], ['Pepperoni', 11, 'Pizza'], ['Nduja & Honey', 12.5, 'Pizza'], ['Garlic Bread', 4.5, 'Sides'], ['San Pellegrino', 2.5, 'Drinks']]
  .map(([name, price, category], i) => ({ id: `item-${i}`, name, description: '', price, category, available: true, stock_remaining: null, allergens: [], dietary: [], spiciness: null, modifierGroups: [] }))
const MENU = { truck: { id: TRUCK_ID, name: 'Test Kitchen (forecast-ui-1)', money: { currency: 'GBP', locale: 'en-GB' }, time: TIME },
  menu: { categories: ['Pizza', 'Sides', 'Drinks'].map((n, i) => ({ id: `cat-${i}`, name: n, prep_secs: 0, batch_size: null, allowNotes: false, modifierGroups: [], subcategories: [] })), items: MENU_ITEMS, upsell_rules: [], bundles: [] } }

const prepDish = (dish, total) => ({ dish, total, ahead: total, atMarket: 0, combos: [{ options: [], count: total }], options: {} })
const PREP = (() => {
  const dishes = [prepDish('Margherita', 9), prepDish('Pepperoni', 6), prepDish('Nduja & Honey', 4), prepDish('Garlic Bread', 5)]
  const part = { orders: 14, units: 24, slots: [{ slot: null, units: 24, dishes }], dishes, options: {} }
  return { ...part, counts: { counted: 14, pending: 0, asap: 14, ahead: 14, atMarket: 0 }, pending: { orders: 0, units: 0, slots: [], dishes: [], options: {} }, notes: null }
})()
const WEATHER = { credit: 'Weather data from MET Norway (CC BY 4.0)', readings: [{ kind: 'evening_before', status: 'ok', tempMinC: 9.2, tempMaxC: 13.6, precipMm: 1.4, symbol: 'lightrain_day', fetchedAt: plus(-60).toISOString() }] }
const note = (id, body) => ({ id, body, createdAt: plus(-7 * 1440).toISOString() })
const compared = [7, 14, 21, 28, 35, 42].map((d, i) => ({ id: `past-${i}`, date: daysAgo(d), venue: VENUE, kind: 'regular', orders: [84, 77, 92, 71, 88, 80][i], weight: Math.round(0.92 ** i * 100) / 100 }))
function forecast2(kind) {
  if (kind === 'new') return { model: 'v2', status: 'not_enough_history', kind: 'one_off', level: null, historyLabel: null, hoursBefore: 26, orders: { aheadNow: 14, expected: null, low: null, high: null, spread: null },
    units: null, usuallyAheadShare: null, compared: [], leftOut: [], soldOut: [], notRaised: { temporary: 0, notOffered: 0, paused: 0 }, atThisPlace: 0, dishes: [] }
  return { model: 'v2', status: 'ok', kind: 'regular', level: 'kind_place', historyLabel: 'good', hoursBefore: 26,
    orders: { aheadNow: 14, expected: 82, low: 70, high: 95, spread: 12 }, units: { aheadNow: 24, expected: 148, low: 126, high: 170, spread: 22 }, usuallyAheadShare: 0.18,
    compared, leftOut: [{ id: 'past-x', date: daysAgo(49), venue: VENUE, reason: 'closed_early' }],
    soldOut: [{ id: 'past-0', date: daysAgo(7), dish: 'Nduja & Honey', how: 'sold_out', lostUnits: 6 }], notRaised: { temporary: 1, notOffered: 0, paused: 0 }, atThisPlace: 6,
    dishes: [
      { key: 'item-0', dish: 'Margherita', aheadNow: 9, expected: 48, low: 41, high: 56, soldOutRaised: false, ranOutLastTime: false },
      { key: 'item-1', dish: 'Pepperoni', aheadNow: 6, expected: 36, low: 30, high: 43, soldOutRaised: false, ranOutLastTime: false },
      { key: 'item-2', dish: 'Nduja & Honey', aheadNow: 4, expected: 27, low: 22, high: 33, soldOutRaised: true, ranOutLastTime: true },
      { key: 'item-3', dish: 'Garlic Bread', aheadNow: 5, expected: 29, low: 24, high: 35, soldOutRaised: false, ranOutLastTime: false },
    ] }
}
function outlook(sc) {
  const full = sc.outlook !== 'prep'
  return { ok: true, withheld: full ? [] : ['forecast'], forecastOff: sc.plan === 'payg', markets: [{
    event: { id: 'ev-1', date: sc.date, start: sc.s, end: sc.e, status: sc.status, venue: sc.venue || VENUE, isPrivate: false, place: (sc.venue || VENUE).toLowerCase() },
    prep: PREP,
    forecast: full ? forecast2(sc.outlook) : null,
    weather: WEATHER,
    notes: [],
    holiday: { name: null, known: true },
    lastTime: sc.outlook === 'new' ? null : { eventId: 'past-0', date: daysAgo(7), venue: VENUE, notes: [note('n-1', 'Busy from 18:00 — two people on the oven. Nduja ran out at 19:40.')] },
    accuracy: full && sc.outlook === 'full' ? [{ eventId: 'past-0', date: daysAgo(7), venue: VENUE, kind: 'regular', low: 68, high: 92, actual: 84 }, { eventId: 'past-1', date: daysAgo(14), venue: VENUE, kind: 'regular', low: 70, high: 96, actual: 77 }] : null,
  }] }
}

async function wire(page, sc, token, asked) {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  // DEV-ONLY SHIM (React StrictMode), as in event-once-1-screens: let the dashboard's first read finish.
  await page.addInitScript(() => {
    const t0 = Date.now(); const ab = AbortController.prototype.abort
    AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) }
  })
  const ev = eventRow(sc)
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    const local = u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1'
    if (!local) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/dashboard') {
      return json({ truck: dashTruck(token, sc), orders: [], slots: [], payments: {}, heldAuthorisations: [], paymentFailures: [], effectiveOrderReady: false,
        vanOrderReadyDefault: false, vanShowCookingStep: false, catConfigs: {}, activeVanCount: 1, vanBuzzerCount: null, requiresPin: false, userRole: sc.role,
        offlinePauseEventId: ev.id, eventType: null })
    }
    if (u.pathname === '/api/events/manage') return json({ events: [ev], order_counts: { [ev.id]: 0 } })
    if (u.pathname === '/api/events/affected-orders') return json({ orders: [] })
    if (u.pathname === '/api/event-types') return json({ ok: true, types: [] })
    if (u.pathname.startsWith('/api/menu/')) return json(MENU)
    if (u.pathname.startsWith('/api/slots/')) return json({ slots: [], queueByCat: {}, catConfigs: {}, tz: TZ, queryDate: ev.event_date, capacityInputs: null })
    if (u.pathname === '/api/manage') {
      const body = JSON.parse(req.postData() || '{}')
      if (body.action === 'get_market_outlook') { asked.n++; return json(outlook(sc)) }
      return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
    }
    if (u.pathname === '/api/auth/me') return json({ error: 'signed out' }, 401)
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return errors
}

// (reports-layout-1: the panel's geometry check went with the panel — its layout is checked in Manage › Reports › Forecasts, scripts/reports-one-1-screens.cjs (the retired reports-layout-1-screens' checks))

async function run() {
  const browser = await pw.chromium.launch()
  const iphone = pw.devices['iPhone 13']
  try {
    for (const scName of SCENARIOS) {
      const sc = SCEN[scName]
      const token = 'fu1-test-kitchen-fixture'
      for (const width of WIDTHS) {
        const dev = width <= 430 ? iphone : null
        const ua = (dev ? dev.userAgent : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15') + ' HatchGrabNativeApp'
        const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: width <= 430 ? 844 : 900 }, deviceScaleFactor: 1,
          isMobile: !!dev, hasTouch: !!dev, userAgent: ua, locale: 'en-GB', timezoneId: TZ })
        const page = await ctx.newPage()
        const asked = { n: 0 }
        const errors = await wire(page, sc, token, asked)
        const id = `${scName} ${width}`
        try {
          await page.goto(`${BASE}/dashboard/${token}?tab=orders`, { waitUntil: 'domcontentloaded', timeout: 120000 })
          await page.waitForSelector('#dashboard-event-bar', { timeout: 60000 })
          // ⚠️ RE-PINNED (reports-layout-1, 26 Dec 2026, docs/reports-layout-1-report.md): the dashboard is for live service only — the Next
          //    market panel is gone from the Orders tab in EVERY state (before a market, during it), and the outlook is never asked here. Its
          //    content is checked on Manage › Reports › Forecasts by scripts/reports-one-1-screens.cjs (the retired reports-layout-1-screens' checks).
          await page.waitForTimeout(3500)
          t(`${id}: no Next market panel on the dashboard (reports-layout-1)`, (await page.locator('[data-next-market]').count()) === 0)
          t(`${id}: get_market_outlook never asked by the dashboard`, asked.n === 0, `asked ${asked.n}×`)
          t(`${id}: the Orders tab's counts are there (New / Confirmed / Done)`, await page.getByText('Confirmed', { exact: true }).first().isVisible())
          t(`${id}: no page error`, errors.length === 0, errors.join(' / '))
          t(`${id}: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)))
          await page.screenshot({ path: path.join(OUT, `screens-${scName}-${width}.png`) })   // the viewport, as the operator sees it
        } catch (e) { t(`${id}: loaded`, false, e.message) }
        await page.close(); await ctx.close()
      }
    }
  } finally { await browser.close() }
}

;(async () => {
  await run()
  console.log(`\nforecast-ui-1-screens: ${pass} passed, ${fail} failed`)
  fs.writeFileSync(path.join(OUT, 'screens-results.json'), JSON.stringify({ pass, fail, fails }, null, 1))
  process.exit(fail ? 1 : 0)
})()
