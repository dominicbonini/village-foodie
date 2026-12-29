#!/usr/bin/env node
// scripts/reports-layout-1.cjs — reports-layout-1 (26 December 2026, docs/reports-layout-1-report.md): Manage › Reports' three sub-tabs, the
// Forecasts and Accounting pages, and the dashboard without the "Next market" panel.
// NO NETWORK, NO DATABASE, NEVER A LIVE TRUCK: the real lib code runs over an in-memory database (made-up GB markets and orders on a made-up
// truck); no Xero / QuickBooks program is called.
//   1 · the dashboard: exactly as before forecast-ui-1        2 · step 3e: every market in the next 7 days gets its own forecast
//   3 · the next 7 days: rows, the week's total, the prep list and its CSV        4 · how close were we (snapshots, tags, left out)
//   5 · daily summaries: statuses (pure)        6 · daily summaries over the database: read-only, waiting, sent, drafts, nothing, not trading
//   7 · the route        8 · the Manage page: pills, URL, the moved block, Settings › Accounting        9 · the import files unchanged
//   10 · translations
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'reports-layout-1' })

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
// ⚠️ RE-PINNED (reports-one-1, 29 December 2026): AccountingSettings.tsx, AccountingDownloads.tsx and ReportsSent.tsx were removed (Reports ›
// Sales is one report with an Accounting panel); this round's checks on them read them as they last stood (5d7a66c2) — what this round
// built. Today's screen is checked by scripts/reports-one-1.cjs and reports-one-1-screens.cjs.
const RO1_GONE = ['components/manage/AccountingSettings.tsx', 'components/manage/AccountingDownloads.tsx', 'components/manage/reports/ReportsSent.tsx']
const read = f => (RO1_GONE.includes(f) && !fs.existsSync(path.join(REPO, f)) ? require('child_process').execFileSync('git', ['show', `5d7a66c2:${f}`], { cwd: REPO, encoding: 'utf8' }) : fs.readFileSync(path.join(REPO, f), 'utf8'))
const git = (...a) => execFileSync('git', a, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

const COUNTRY = { GB: { countryCode: 'GB', locale: 'en-GB', currency: 'GBP', defaultTimezone: 'Europe/London', dateOrder: 'dmy', timeFormat: '24h', weekStart: 'monday', taxLabel: 'VAT' } }

/** An in-memory stand-in for the Supabase client: the query shapes lib/forecast and lib/accounting use, nothing more. Records every write. */
function memDb(seed) {
  const T = {}; for (const [k, v] of Object.entries(seed)) T[k] = v.map(r => ({ ...r }))
  const writes = []
  const cmp = (a, b) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0)
  return { T, writes,
    rpc(name, args) { writes.push({ rpc: name, args }); return Promise.resolve({ data: 'closed', error: null }) },
    from(table) {
      const filters = []; const orders = []; let rangeAB = null; let lim = null; let single = false
      const c = {
        select() { return c },
        insert(r) { writes.push({ insert: table, r }); return c }, update(r) { writes.push({ update: table, r }); return c }, upsert(r) { writes.push({ upsert: table, r }); return c }, delete() { writes.push({ delete: table }); return c },
        eq(k, v) { filters.push(r => String(r[k]) === String(v)); return c }, in(k, vs) { filters.push(r => vs.map(String).includes(String(r[k]))); return c },
        is(k, v) { filters.push(r => (r[k] ?? null) === v); return c }, not() { return c },
        gte(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) >= 0); return c }, lte(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) <= 0); return c },
        lt(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) < 0); return c },
        order(k, o) { orders.push({ k, asc: !o || o.ascending !== false }); return c }, range(a, b) { rangeAB = [a, b]; return c }, limit(n) { lim = n; return c },
        maybeSingle() { single = true; return c },
        then(res, rej) {
          let hit = (T[table] ?? []).filter(r => filters.every(f => f(r)))
          for (const o of [...orders].reverse()) hit = [...hit].sort((a, b) => (o.asc ? 1 : -1) * cmp(a[o.k], b[o.k]))
          if (rangeAB) hit = hit.slice(rangeAB[0], rangeAB[1] + 1)
          if (lim != null) hit = hit.slice(0, lim)
          const data = single ? (hit[0] ? { ...hit[0] } : null) : hit.map(r => ({ ...r }))
          return Promise.resolve({ data, error: null }).then(res, rej)
        },
      }
      return c
    } }
}

;(async () => {
  globalThis.__country = COUNTRY
  const L = await kit.bundle('reports-layout-1', [
    "export * as OL from '@/lib/forecast/outlook'", "export * as WK from '@/lib/forecast/week'", "export * as RV from '@/lib/forecast/review'",
    "export * as HI from '@/lib/accounting/history'", "export * as AM from '@/lib/accounting/model'", "export * as AC from '@/lib/accounting/close'",
    "export * as AS from '@/lib/accounting/store'",
  ].join('\n'), {
    define: { 'process.env.NODE_ENV': '"production"' },
    stubs: {
      'server-only': 'export {}',
      '@/lib/truck-time': "export async function truckTimeZone() { return 'Europe/London' }\nexport async function truckTimeSettings() { return { timeZone: 'Europe/London', locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' } }",
      '@/lib/country-settings': "const pick = t => globalThis.__country[(t && t.country) || 'GB'] || globalThis.__country.GB\nexport async function getCountrySettings(c) { return globalThis.__country[c] || globalThis.__country.GB }\nexport async function countrySettingsForTruck(t) { return pick(t) }",
      '@/lib/i18n/server-locale': "export async function localeForTruck() { return 'en-GB' }",
      '@/lib/order-charge-rules': "export async function loadChargeRules(t) { return { taxInclusive: true, taxRateMilli: t.tax_rate_milli ?? null, taxLabel: 'VAT' } }",
      '@/lib/email': 'export async function sendConfirmationEmail() { return true }',
      '@/lib/accounting/service': "export const PROGRAM_NAMES = { xero: 'Xero', quickbooks: 'QuickBooks' }\nexport const providerOf = p => ({ drafts: p === 'xero' })\nexport const dayText = (day) => 'D:' + day",
      '@/lib/accounting/config': "export const configuredProviders = () => globalThis.__providers || []\nexport const providerConfigured = p => (globalThis.__providers || []).includes(p)",
    },
  })
  const { OL, WK, RV, HI, AM, AC, AS } = L

  // ══ 1 ══
  head('1 · the dashboard is for live service only: the Orders tab is exactly as it was before forecast-ui-1')
  {
    const now = read('app/(app)/dashboard/[token]/page.tsx')
    const before = git('show', 'c2385518~1:app/(app)/dashboard/[token]/page.tsx')
    // loyalty-3 (26 Dec 2026) changes this page on purpose (the Loyalty link and panel, the reward line in Edit order), so "byte for byte"
    // became: nothing forecast-ui-1 added is back — every line added since c2385518~1 is free of forecast / outlook / Next market words.
    const beforeLines = new Set(before.split('\n'))
    const added = now.split('\n').filter(l => !beforeLines.has(l))
    t('the dashboard page adds nothing of forecast-ui-1 to the page before it (c2385518~1); later changes are loyalty-3\'s', !added.some(l => /forecast|outlook|NextMarket|next-market/i.test(l)), added.filter(l => /forecast|outlook/i.test(l)).slice(0, 3))
    t('no Next market panel on the dashboard at any width (no import, no mount)', !/NextMarketPanel|data-next-market|get_market_outlook/.test(now))
    t('the panel component left the dashboard folder (its logic lives in Manage › Reports › Forecasts)', !fs.existsSync(path.join(REPO, 'components/dashboard/NextMarketPanel.tsx')) && fs.existsSync(path.join(REPO, 'components/manage/reports/ReportsForecasts.tsx')))
    t('nothing else imports the old panel', (() => { try { return !git('grep', '-l', 'NextMarketPanel', '--', 'app', 'components', 'lib').trim() } catch (e) { return e.status === 1 } })())
  }

  // ── made-up markets: a GB truck trading at The Green every Friday and Saturday, and a new pitch ──
  const truck = { id: 'rl1', country: 'GB', preorder_open_rule: 'on_confirm', tax_rate_milli: 20000, currency: 'GBP' }
  const now = new Date(Date.UTC(2026, 10, 2, 10))                // 10:00 London
  const ymdPlus = n => new Date(Date.UTC(2026, 10, 2 + n)).toISOString().slice(0, 10)
  let n = 0
  const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
  const mkt = (date, extra = {}) => ({ id: uuid(), truck_id: 'rl1', event_date: date, start_time: '17:00:00', end_time: '20:00:00', status: 'closed', venue_name: 'The Green', postcode: 'AB1 2CD', venue_id: null,
    truck_place_id: 'p1', is_private: false, van_id: null, confirmed_at: null, opened_at: null, closed_at: null, regular_pitch_id: null, auto_close: true, private_name: null, ...extra })
  const past = Array.from({ length: 8 }, (_, i) => mkt(ymdPlus(-3 - 7 * Math.floor(i / 2) - (i % 2))))   // Fri / Sat over four weeks
  const upGreenFri = mkt(ymdPlus(4), { status: 'confirmed' }), upGreenSat = mkt(ymdPlus(5), { status: 'confirmed' })
  const upNew = mkt(ymdPlus(6), { status: 'confirmed', venue_name: 'Fair Field', postcode: 'ZZ9 9ZZ', truck_place_id: 'p2' })
  const orders = []
  const dishes = ['Margherita', 'Pepperoni', 'Garlic Bread', 'Nduja']
  past.forEach((m, i) => {
    for (let k = 0; k < 20 + (i % 3); k++) {
      const st = Date.parse(`${m.event_date}T17:00:00Z`)
      orders.push({ order_key: `o${i}-${k}`, truck_id: 'rl1', event_id: m.id, status: 'collected', items: [{ name: dishes[k % 4], quantity: 1 + (k % 2) }], deals: [], line_notes: null, slot: null, notes: null, source: 'web',
        placed_at: new Date(st + (k - 5) * 8 * 60000).toISOString(), created_at: new Date(st + (k - 5) * 8 * 60000).toISOString(), customer_email: null })
    }
  })
  orders.push({ order_key: 'pre1', truck_id: 'rl1', event_id: upGreenFri.id, status: 'confirmed', items: [{ name: 'Margherita', quantity: 2 }], deals: [], line_notes: null, slot: '17:30', notes: null, source: 'web', placed_at: now.toISOString(), created_at: now.toISOString(), customer_email: null })
  const menu = dishes.map((d, i) => ({ id: `d${i}`, truck_id: 'rl1', name: d, is_active: true, default_stock: null }))
  const fdb = memDb({ truck_events: [...past, upGreenFri, upGreenSat, upNew], orders, menu_items_db: menu, forecast_change_log: [], event_item_stock: [], event_weather: [], event_notes: [], forecast_snapshots: [] })

  // ══ 2 ══
  head('2 · step 3e: the model forecasts EVERY market in the next 7 days, each on its own (no model change)')
  let week
  {
    const r = await OL.marketOutlook(fdb, { truck, tz: 'Europe/London', role: 'owner', forecastAllowed: true, now }, { days: 7 })
    week = r.markets
    t('get_market_outlook { days: 7 } returns the three markets of the week, in date order', r.ok && week.map(m => m.event.id).join() === [upGreenFri.id, upGreenSat.id, upNew.id].join())
    t('…each with its own model-2 forecast: The Green (Fri and Sat) from its own markets; the new pitch from all the truck\'s markets (an early estimate — forecast-ui-1\'s fallback)', week[0].forecast?.status === 'ok' && week[1].forecast?.status === 'ok' && week[2].forecast?.status === 'ok'
      && ['kind_place', 'place'].includes(week[0].forecast.level) && week[2].forecast.level === 'all' && week[2].forecast.atThisPlace === 0, week.map(m => [m.forecast?.status, m.forecast?.level]))
    // a truck with only two markets so far: fewer than 3 comparable markets anywhere → "not enough history" for every market
    const sparse = memDb({ ...fdb.T, truck_events: [past[0], past[1], upGreenFri, upNew] })
    const sp = await OL.marketOutlook(sparse, { truck, tz: 'Europe/London', role: 'owner', forecastAllowed: true, now }, { days: 7 })
    t('a truck with fewer than 3 comparable markets: "not enough history" (the No forecast yet state)', sp.markets.length === 2 && sp.markets.every(m => m.forecast?.status === 'not_enough_history'), sp.markets.map(m => m.forecast?.status))
    globalThis.__sparse = sp.markets
    t('…a later market is measured at its own lead time (hours before its start), not the next market\'s', week[1].forecast.hoursBefore > week[0].forecast.hoursBefore)
    t('…the pre-order on Friday counts as "so far" for Friday only', week[0].prep.orders === 1 && week[1].prep.orders === 0)
    const off = await OL.marketOutlook(fdb, { truck, tz: 'Europe/London', role: 'owner', forecastAllowed: false, now }, { days: 7 })
    t('Pay as you go (no \'forecasting\'): the same markets with their prep, no forecast (the prep-only state)', off.forecastOff && off.markets.length === 3 && off.markets.every(m => m.forecast === null))
  }

  // ══ 3 ══
  head('3 · NEXT 7 DAYS — FOR BUYING STOCK: rows, the week\'s total, the prep list (CSV totals)')
  {
    const rows = WK.weekRows(week)
    const f0 = week[0].forecast, f1 = week[1].forecast, f2 = week[2].forecast
    t('one row per market, each with a forecast', rows.length === 3 && rows.every(r => !r.noForecast))
    const sr = WK.weekRows(globalThis.__sparse)
    t('a market with no forecast: "No forecast yet — we need a few markets here first." (noForecast, no dishes), and no week total', sr.every(r => r.noForecast && r.top.length === 0) && WK.weekTotal(globalThis.__sparse) === null)
    t('each forecast row: the expected range and the three busiest dishes (by expected units)', rows[0].low === f0.orders.low && rows[0].high === f0.orders.high && rows[0].top.length === 3
      && rows[0].top[0].expected >= rows[0].top[1].expected && rows[0].top[1].expected >= rows[0].top[2].expected)
    const tot = WK.weekTotal(week)
    t('"This week: about {low}–{high} orders" adds up the forecast markets\' ranges', tot.low === f0.orders.low + f1.orders.low + f2.orders.low && tot.high === f0.orders.high + f1.orders.high + f2.orders.high, tot)
    const prep = WK.weekPrep(week)
    const sum = (k, f) => [f0, f1, f2].reduce((s, x) => s + (x.dishes.find(d => d.key === k)?.[f] ?? 0), 0)
    t('the prep list: each dish\'s range summed across the week\'s markets', prep.length === new Set([...f0.dishes, ...f1.dishes, ...f2.dishes].map(d => d.key)).size && prep.every(d => d.low === sum(d.key, 'low') && d.high === sum(d.key, 'high')))
    const csv = WK.weekPrepCsv(week, { dish: 'Dish', low: 'Low', high: 'High' })
    const lines = csv.replace(/^\uFEFF/, '').split('\r\n')
    t('the CSV: BOM, one header row (Dish, Low, High), one row per dish, CRLF', csv.startsWith('\uFEFF') && lines[0] === 'Dish,Low,High' && lines.length === prep.length + 2 && lines.at(-1) === '')
    t('the CSV totals equal the summed ranges', prep.every((d, i) => lines[i + 1] === `${d.dish},${d.low},${d.high}`), lines.slice(0, 4))
    const fixed = WK.weekPrepCsv([
      { event: { id: 'a', date: '2026-01-02', start: '17:00', venue: 'X' }, forecast: { status: 'ok', orders: { expected: 10, low: 8, high: 12 }, dishes: [{ key: 'k1', dish: 'Margherita', expected: 6, low: 5, high: 8 }, { key: 'k2', dish: '=Chips', expected: 2, low: 1, high: 3 }] } },
      { event: { id: 'b', date: '2026-01-03', start: '17:00', venue: 'X' }, forecast: { status: 'ok', orders: { expected: 20, low: 15, high: 25 }, dishes: [{ key: 'k1', dish: 'Margherita', expected: 12, low: 10, high: 14 }] } },
      { event: { id: 'c', date: '2026-01-04', start: '17:00', venue: 'Y' }, forecast: { status: 'not_enough_history', orders: { expected: null, low: null, high: null }, dishes: [] } },
    ], { dish: 'Dish', low: 'Low', high: 'High' })
    t('a worked example: Margherita 5–8 + 10–14 = 15–22; a formula-looking dish name is made safe; a market with no forecast adds nothing', fixed === '\uFEFFDish,Low,High\r\nMargherita,15,22\r\n\'=Chips,1,3\r\n', JSON.stringify(fixed))
    t('the week\'s total with no forecast at all is null (the line is not shown)', WK.weekTotal([{ event: { id: 'c', date: 'x', start: null, venue: null }, forecast: null }]) === null)
  }

  // ══ 4 ══
  head('4 · HOW CLOSE WERE WE? — LAST MARKETS (forecast_snapshots; closed early / orders stopped left out)')
  {
    t('tags: within the range (ends included) In range; above Busier; below Quieter', RV.tagOf(10, 20, 10) === 'in_range' && RV.tagOf(10, 20, 20) === 'in_range' && RV.tagOf(10, 20, 21) === 'busier' && RV.tagOf(10, 20, 9) === 'quieter')
    const early = past[0], stopped = past[1]
    const db = memDb({ ...Object.fromEntries(Object.entries(fdb.T)), truck_events: fdb.T.truck_events.map(e => e.id === early.id ? { ...e, closed_at: `${e.event_date}T18:00:00Z` } : e),
      orders: fdb.T.orders.filter(o => o.event_id !== stopped.id).concat(Array.from({ length: 12 }, (_, k) => ({ order_key: `st-${k}`, truck_id: 'rl1', event_id: stopped.id, status: 'collected', items: [{ name: 'Margherita', quantity: 1 }], deals: [], line_notes: null, slot: null, notes: null, source: 'web', placed_at: `${stopped.event_date}T17:0${k % 10}:00Z`, created_at: `${stopped.event_date}T17:0${k % 10}:00Z`, customer_email: null }))),
      forecast_snapshots: past.slice(0, 6).map((m, i) => ({ event_id: m.id, truck_id: 'rl1', status: 'ok', as_of: `${m.event_date}T17:00:00Z`, orders_expected: 20, orders_low: 17, orders_high: 23, actual_orders: [20, 20, 26, 14, 17, 23][i] }))
        .concat([{ event_id: past[6].id, truck_id: 'rl1', status: 'not_enough_history', as_of: `${past[6].event_date}T17:00:00Z`, orders_expected: null, orders_low: null, orders_high: null, actual_orders: 21 },
          { event_id: past[7].id, truck_id: 'rl1', status: 'ok', as_of: `${past[7].event_date}T17:00:00Z`, orders_expected: 20, orders_low: 17, orders_high: 23, actual_orders: null }]) })
    const rows = await RV.forecastReview(db, truck, 'Europe/London', now)
    t('the market that closed early (an hour before its end) and the one whose orders stopped are left out', !rows.some(r => r.eventId === early.id) && !rows.some(r => r.eventId === stopped.id), rows.map(r => r.eventId))
    t('a snapshot without a forecast, and one without its actual yet, are not shown', !rows.some(r => r.eventId === past[6].id || r.eventId === past[7].id))
    t('the rest, newest market first, tagged Busier / Quieter / In range / In range', rows.map(r => r.tag).join() === 'busier,quieter,in_range,in_range' && rows[0].date >= rows[1].date, rows.map(r => [r.date, r.tag]))
    t('each row: day, market, expected range and actual', rows[0].venue === 'The Green' && rows[0].low === 17 && rows[0].high === 23 && rows[0].actual === 26)
    t('at most 10 rows', RV.REVIEW_LIMIT === 10)
  }

  // ══ 5 ══
  head('5 · DAILY SUMMARIES — the status of each day (pure)')
  {
    const sum = (day, total, adj = null, orders = 1, evs = []) => ({ version: 1, day, book: '', currency: 'GBP',
      sales: { kind: 'sales', credit: false, reference: `HG-${day.replace(/-/g, '')}-SALES`, lines: [], payments: { online: total, cash: 0, card: 0, unmarked: 0 }, totalMinor: total },
      adjustment: adj ? { kind: 'adjustment', credit: adj < 0, reference: `HG-${day.replace(/-/g, '')}-ADJ`, lines: [], payments: { online: 0, cash: 0, card: 0, unmarked: Math.abs(adj) }, totalMinor: Math.abs(adj) } : null,
      audit: { orders, online: { orders, grossMinor: total }, walkup: { orders: 0, grossMinor: 0 }, freeDishes: 0, freeDishValueMinor: 0, moneyOffMinor: 0, promoMinor: 0, refundsMinor: 0, refundDueMinor: 0, changedOrders: 0, movedPaymentsMinor: 0, estimatedTax: false, otherCurrencyOrders: 0, events: evs } })
    const ev = (id, day, extra = {}) => ({ id, event_date: day, start_time: '11:00', end_time: '14:00', name: 'Market Square', status: 'closed', auto_close: true, label: 'Market Square', ...extra })
    const doc = (day, kind, status) => ({ trading_day: day, kind, reference: `HG-${day.replace(/-/g, '')}-${kind === 'sales' ? 'SALES' : 'ADJ'}`, status, total_minor: 1000 })
    const days = ['2026-12-09', '2026-12-08', '2026-12-07', '2026-12-06', '2026-12-05', '2026-12-04', '2026-12-03', '2026-12-02', '2026-12-01']
    const summaries = new Map([
      ['2026-12-08', { summary: sum('2026-12-08', 1000, -250), closed: true }],
      ['2026-12-07', { summary: sum('2026-12-07', 1000), closed: true }],
      ['2026-12-06', { summary: sum('2026-12-06', 1000), closed: true }],
      ['2026-12-05', { summary: sum('2026-12-05', 1000), closed: true }],
      ['2026-12-04', { summary: sum('2026-12-04', 0, null, 0), closed: true }],
      ['2026-12-03', { summary: sum('2026-12-03', 0, null, 0), closed: true }],
      ['2026-12-02', { summary: sum('2026-12-02', 1000), closed: false }],
      ['2026-12-01', { summary: sum('2026-12-01', 1000), closed: true }],
    ])
    const events = [ev('a', '2026-12-09', { status: 'open', auto_close: false, label: 'Night Market' }), ev('b', '2026-12-08'), ev('c', '2026-12-07'), ev('d', '2026-12-06'), ev('e', '2026-12-05'), ev('f', '2026-12-04'), ev('g', '2026-12-02'), ev('h', '2026-12-01')]
    const docs = [doc('2026-12-08', 'sales', 'sent'), doc('2026-12-08', 'adjustment', 'draft'), doc('2026-12-07', 'sales', 'sent'), doc('2026-12-06', 'sales', 'failed'), doc('2026-12-05', 'sales', 'pending'), doc('2026-12-01', 'sales', 'pending')]
    const conn = { provider: 'xero', status: 'active', start_day: '2026-12-02' }
    const rows = HI.historyDays({ days, summaries, events, docs, conn })
    const by = Object.fromEntries(rows.map(r => [r.day, r]))
    t('Waiting — an event still open that day holds it (accounting-1 open item 9), with the event\'s name', by['2026-12-09'].status === 'waiting' && by['2026-12-09'].waitingEvent === 'Night Market' && by['2026-12-09'].totalMinor === null)
    t('Sent as draft — every document accepted, one still a draft; the refund shows as a credit with its own reference', by['2026-12-08'].status === 'draft' && by['2026-12-08'].adjustment.credit && by['2026-12-08'].adjustment.totalMinor === 250 && by['2026-12-08'].references.join() === 'HG-20261208-SALES,HG-20261208-ADJ')
    t('Sent', by['2026-12-07'].status === 'sent')
    t('Couldn\'t send — retrying (a failed document, connection active)', by['2026-12-06'].status === 'failed')
    t('pending and due at the next run: "Sending soon" (loyalty-3 9c)', by['2026-12-05'].status === 'sending' && by['2026-12-05'].totalMinor === 1000)
    t('Nothing to send — a trading day (a market) with nothing in it', by['2026-12-04'].status === 'nothing' && by['2026-12-04'].references.length === 0)
    t('Not trading — no market and no sales', by['2026-12-03'].status === 'not_trading')
    t('a day worked out but not closed (no download, no posting yet) has its total and, connected, "Sending soon" (loyalty-3 9c)', by['2026-12-02'].status === 'sending' && by['2026-12-02'].closed === false && by['2026-12-02'].totalMinor === 1000)
    t('a day before the connection started: no status (the files are how it reaches the books)', by['2026-12-01'].status === null)
    const paused = HI.historyDays({ days, summaries, events, docs, conn: { ...conn, status: 'paused' } })
    t('Paused — pick an account again (the connection is paused; days not sent wait)', paused.find(r => r.day === '2026-12-06').status === 'paused' && paused.find(r => r.day === '2026-12-05').status === 'paused' && paused.find(r => r.day === '2026-12-07').status === 'sent')
    const none = HI.historyDays({ days, summaries, events, docs, conn: null })
    t('not connected: closed days carry no sending status (sent ones still say Sent); complete-but-unsent days stay blank (loyalty-3 9c)', none.find(r => r.day === '2026-12-06').status === null && none.find(r => r.day === '2026-12-05').status === null && none.find(r => r.day === '2026-12-02').status === null && none.find(r => r.day === '2026-12-07').status === 'sent')
    t('paused: a day not closed yet is not "Sending soon" (loyalty-3 9c)', paused.find(r => r.day === '2026-12-02').status === null)
    t('markets come from the day\'s events (cancelled ones left out)', HI.historyDays({ days: ['2026-12-07'], summaries, events: [ev('x', '2026-12-07', { label: 'A' }), ev('y', '2026-12-07', { label: 'B', status: 'cancelled' })], docs: [], conn: null })[0].markets.join() === 'A')
  }

  // ══ 6 ══
  head('6 · DAILY SUMMARIES over the database: read-only, the default 14 days, waiting, sent, worked out like a download would')
  {
    const tz = 'Europe/London'
    const at = (day, hhmm) => AM.wallToInstant(day, hhmm, tz).toISOString()
    const N = new Date(at('2026-12-10', '09:00'))         // last possible day: 9 December
    const ev = (id, day, extra = {}) => ({ id, truck_id: 'test-truck', event_date: day, start_time: '11:00:00', end_time: '14:00:00', venue_name: 'Market Square', private_name: null, status: 'closed', auto_close: true, ...extra })
    const ord = (k, eid, day, minor) => ({ order_key: `00000000-0000-4000-9000-${String(k).padStart(12, '0')}`, id: k, truck_id: 'test-truck', created_at: at(day, '12:00'), updated_at: at(day, '12:00'), event_date: day, event_id: eid, van_id: null,
      customer_email: null, status: 'collected', total: minor / 100, total_minor: minor, currency: null, items: [], deals: [], tip_minor: 0, delivery_fee_minor: 0, service_fee_minor: 0, card_surcharge_minor: 0, food_minor: minor,
      tax_inclusive: true, tax_rate_milli: 20000, tax_minor: Math.round(minor / 6) })
    const events = [ev('e9', '2026-12-09', { status: 'open', auto_close: false, venue_name: 'Night Market' }), ev('e8', '2026-12-08'), ev('e7', '2026-12-07'), ev('e5', '2026-12-05')]
    const ords = [ord(1, 'e9', '2026-12-09', 1500), ord(2, 'e8', '2026-12-08', 1200), ord(3, 'e8', '2026-12-08', 800), ord(4, 'e7', '2026-12-07', 950)]
    const db = memDb({ truck_events: events, orders: ords, order_payments: [], accounting_days: [], accounting_documents: [], accounting_order_snapshots: [], accounting_connections: [] })
    // 7 December was closed by an earlier download and sent: freeze it with the real closeDays over the real store, then mark it sent
    const books = { id: 'test-truck', currency: 'GBP', timeZone: tz, rule: { inclusive: true, rateMilli: 20000 } }
    const realStore = AS.supabaseCloseStore(db)
    realStore.closeDay = async (_t, book, day, summary) => { db.T.accounting_days.push({ truck_id: 'test-truck', book, trading_day: day, summary }); db.T.accounting_documents.push({ truck_id: 'test-truck', book, trading_day: day, kind: 'sales', reference: summary.sales.reference, status: 'sent', total_minor: summary.sales.totalMinor }); return 'closed' }
    await AC.closeDays(realStore, books, '2026-12-07', '2026-12-07', N)
    db.T.accounting_connections.push({ truck_id: 'test-truck', provider: 'xero', org_name: 'Pizza Kitchen Ltd', status: 'active', drafts: true, start_day: '2026-12-01' })
    globalThis.__providers = ['xero', 'quickbooks']
    const writesBefore = db.writes.length
    const r = await HI.accountingHistory(db, { id: 'test-truck', country: 'GB', tax_rate_milli: 20000 }, true, undefined, undefined, N)
    t('READ-ONLY: looking writes nothing (no close, no insert, no update)', db.writes.length === writesBefore && db.T.accounting_days.length === 1, db.writes.slice(writesBefore))
    t('the default range: the last 14 days, ending at the last day that can be complete (9 December), newest first', r.ok && r.from === '2026-11-26' && r.to === '2026-12-09' && r.days.length === 14 && r.days[0].day === '2026-12-09')
    const by = Object.fromEntries(r.days.map(d => [d.day, d]))
    // the screens harness (scripts/reports-one-1-screens.cjs (the retired reports-layout-1-screens' checks)) draws this real answer
    fs.mkdirSync(path.join(REPO, 'docs/reports-layout-1'), { recursive: true }); fs.writeFileSync(path.join(REPO, 'docs/reports-layout-1/history-example.json'), JSON.stringify(r, null, 1) + '\n')
    t('9 Dec: Waiting — close Night Market to finish this day (the open event, auto-close off)', by['2026-12-09'].status === 'waiting' && by['2026-12-09'].waitingEvent === 'Night Market' && by['2026-12-09'].total === null)
    t('8 Dec: worked out now, exactly as a download would freeze it (£20.00), not closed, connected → "Sending soon" (loyalty-3 9c)', by['2026-12-08'].totalMinor === 2000 && by['2026-12-08'].closed === false && by['2026-12-08'].status === 'sending' && by['2026-12-08'].total === '£20.00', by['2026-12-08'])
    t('7 Dec: Sent, its reference, its total', by['2026-12-07'].status === 'sent' && by['2026-12-07'].references.join() === 'HG-20261207-SALES' && by['2026-12-07'].totalMinor === 950)
    t('5 Dec: a market with no orders → Nothing to send; 6 Dec: no market → Not trading', by['2026-12-05'].status === 'nothing' && by['2026-12-06'].status === 'not_trading')
    t('the status card: connected to Xero, drafts on, organisation', r.available && r.connection.program === 'Xero' && r.connection.orgName === 'Pizza Kitchen Ltd' && r.connection.drafts === true && r.planAllows === true)
    t('the oldest day an open event holds back, for Settings (9 Dec, Night Market)', r.waiting && r.waiting.day === '2026-12-09' && r.waiting.event === 'Night Market')
    const dry = await AC.closeDays(AS.supabaseCloseStore(db), books, '2026-12-08', '2026-12-08', N).catch(e => e)
    t('the worked-out day equals what closing it gives (same sales document)', !(dry instanceof Error) && dry[0] && JSON.stringify(dry[0].summary.sales) === JSON.stringify(by['2026-12-08'].summary.sales), dry instanceof Error ? dry.message : undefined)
    globalThis.__providers = []
    const off = await HI.accountingHistory(db, { id: 'test-truck', country: 'GB', tax_rate_milli: 20000 }, true, '2026-12-01', '2026-12-09', N)
    t('connections switched off (no environment variables): available false → no status card; the days still show', off.ok && off.available === false && off.connection === null && off.days.length === 9)
    t('a range over 93 days, or back to front, is refused', (await HI.accountingHistory(db, { id: 'test-truck', country: 'GB' }, true, '2026-01-01', '2026-12-09', N)).ok === false
      && (await HI.accountingHistory(db, { id: 'test-truck', country: 'GB' }, true, '2026-12-09', '2026-12-01', N)).ok === false)
  }

  // ══ 7 ══
  head('7 · the route')
  {
    const route = read('app/api/manage/route.ts')
    t('get_forecast_review: Pro and Unlimited (the \'forecasting\' gate), read-only', /if \(action === 'get_forecast_review'\) \{\s*\n\s*const refused = await gateFeature\('forecasting' as Feature\)/.test(route) && /forecastReview\(supabase, truck as never, await truckTimeZone\(truck\), new Date\(\)\)/.test(route))
    t('get_accounting_history: every plan, the connection\'s plan flag passed, its range', /accountingHistory\(supabase, truck as never, truckCan\(truck, await getPlanCatalog\(\), 'accounting_connection' as Feature\), body\.from, body\.to,/.test(route))   // RE-PINNED (reports-sales-1): a 7th argument, the dev preview, follows the range
    t('both are tab actions (errorsManage codes) and refused to staff (Reports is owner / manager)', (route.match(/'get_forecast_review', 'get_accounting_history'/g) || []).length === 2)
    t('get_accounting_settings adds the waiting day for a connected truck', /waiting: await waitingDay\(supabase, truck as never, b\.locale, b\.timeZone\)/.test(route))
    t('the outlook route is unchanged (days 1–31; the 7-day read is days: 7)', /if \(action === 'get_market_outlook'\)/.test(route) && /MAX_DAYS = 31, DEFAULT_DAYS = 7/.test(read('lib/forecast/outlook.ts')))
  }

  // ══ 8 ══
  head('8 · the Manage page: the pills, the URL, the moved block, Settings › Accounting (RE-PINNED reports-sales-1: two pills, Sales + Forecasts)')
  {
    // ⚠️ RE-PINNED (reports-one-1, 29 December 2026): Reports › Sales became one report (ReportsSales.tsx) and Settings › Accounting went;
    // this section now checks the page as reports-sales-1 left it (5d7a66c2, before reports-one-1). Today's: scripts/reports-one-1.cjs.
    const page = git('show', '5d7a66c2:app/(app)/manage/[token]/page.tsx')
    t('RE-PINNED (reports-sales-1): Reports has the shared pill bar (SubTabBar + subtabBtn, as Settings / Menu): Sales, Forecasts — Sales first (default)', /const REPORTS_SECTIONS: ReportsSection\[\] = \['sales', 'forecasts'\]/.test(page)
      && /useState<ReportsSection>\('sales'\)/.test(page) && /<SubTabBar label=\{t\('sections\.label'\)\} className="mb-4">\s*\n\s*\{REPORTS_SECTIONS\.map\(id => \(\s*\n\s*<button key=\{id\} role="tab" aria-selected=\{section === id\} onClick=\{\(\) => onSection\(id\)\} className=\{subtabBtn\(section === id\)\}/.test(page))
    t('the bar pins flush: reports is in TABS_WITH_SUBTABS; the notices render under the bar', /const TABS_WITH_SUBTABS: Tab\[\] = \['menu', 'schedule', 'social', 'settings', 'reports'\]/.test(page) && /<\/SubTabBar>\s*\n\s*\{notices\}/.test(page))
    t('?section=forecasts / accounting opens that pill (and Reports); Sales & profit writes no param', /else if \(isReportsSection\(sectionParam\)\) \{\s*\n\s*setReportsSection\(sectionParam\)/.test(page) && /\? \(reportsSection === 'sales' \? null : reportsSection\)/.test(page))
    const reportsTab = page.slice(page.indexOf('function ReportsTab('), page.indexOf('function ReportsArea('))
    t('RE-PINNED (reports-sales-1): Sales = ReportsTab with ONE accountant card (AccountingDownloads, for the applied dates) holding the two spreadsheets and the daily totals by VAT rate', (reportsTab.match(/<AccountingDownloads /g) || []).length === 1 && /<AccountingDownloads api=\{api\} from=\{applied\.from\} to=\{applied\.to\}/.test(reportsTab) && /downloadAccounts\(kind\)/.test(reportsTab) && /spreadsheetBtn\('orders'\)\}\{spreadsheetBtn\('events'\)/.test(reportsTab) && /<DailyTotalsCsv/.test(reportsTab))
    // RE-PINNED (reports-sales-1): reports-sales-1 rebuilt the Sales code, so the undo is checked on the page as this round left it (1641a646, before reports-sales-1)
    t('RE-PINNED (reports-sales-1): this round\'s page edits, undone on the page as it left them (1641a646), give accounting-1\'s page (scripts/_named-reports-layout-1.cjs)', require('./_named-reports-layout-1.cjs').asBefore('app/(app)/manage/[token]/page.tsx', git('show', '1641a646:app/(app)/manage/[token]/page.tsx')) === git('show', '6774c813:app/(app)/manage/[token]/page.tsx'))
    const acc = read('components/manage/reports/ReportsSent.tsx')   // RE-PINNED (reports-sales-1): ReportsAccounting.tsx → ReportsSent.tsx, mounted in Sales
    t('RE-PINNED (reports-sales-1): the Accounting pill is gone — "Sent to …" (ReportsSent) is mounted in Sales for the applied dates, and there is no standalone block', !fs.existsSync(path.join(REPO, 'components/manage/reports/ReportsAccounting.tsx')) && /export function ReportsSent\(/.test(acc) && /<ReportsSent api=\{api\} fmt=\{truckFmt\} from=\{applied\.from\} to=\{applied\.to\}/.test(page) && !/<AccountingDownloads[^>]*standalone/.test(page))
    t('RE-PINNED (reports-sales-1): AccountingDownloads asks for the files exactly as accounting-1 did (get_accounting_file { format, from, to } and the offer)', /api\('get_accounting_file', \{ format, from, to \}\)/.test(read('components/manage/AccountingDownloads.tsx')) && /format: 'offer', from, to/.test(read('components/manage/AccountingDownloads.tsx')))
    t('Forecasts: allowed = the truck\'s \'forecasting\' feature; Pay as you go sees "Available on Pro and Unlimited"', /allowed=\{truck \? features\.can\('forecasting'\) : false\}/.test(page) && /data-forecasts-locked=""/.test(read('components/manage/reports/ReportsForecasts.tsx')))
    t('"Settings ›" opens Settings › Accounting (#accounting, the tab\'s own jump)', /u\.hash = 'accounting'/.test(page) && /setActiveTab\('settings'\)/.test(page))
    const set = read('components/manage/AccountingSettings.tsx')
    t('Settings ›: the Accounting section (shown only after its own read) asks the #hash jump again once it is there (retryHash)', /const retryHash = useCallback\(\(\) => setHashTry\(n => n \+ 1\), \[\]\)/.test(page) && /\}, \[active, pinnedTop, jumpTo, hashTry\]\)/.test(page)
      && /onAvailable=\{a => \{ setAccountingShown\(a\); if \(a\) jump\.retryHash\(\) \}\}/.test(page))
    t('RE-PINNED (reports-sales-1): Settings › Accounting: "See what\'s been sent ›" opens Reports › Sales at the Sent section (and drops the #accounting "Settings ›" left)', /data-accounting-see-sent=""[^>]*>\{t\('accounting\.seeSent'\)\}/.test(set) && /onOpenReportsAccounting=\{\(\) => \{[\s\S]{0,400}?u\.hash = ''[\s\S]{0,200}?setReportsSection\('sales'\); setSentFocus\(n => n \+ 1\); setActiveTab\('reports'\)/.test(page))
    t('Settings › Accounting: "{day} is waiting for {event} to be closed." when a day is held', /page\.waiting && <p [^>]*data-accounting-waiting=""[^>]*>\{t\('accounting\.waiting', \{ day: page\.waiting\.label/.test(set))
    t('Settings keeps the connection, the mapping, the drafts switch and the one-line Last sent', /data-accounting-connected=""/.test(set) && /data-accounting-where=""/.test(set) && /data-accounting-drafts=""/.test(set) && /data-accounting-last-sent=""/.test(set))
  }

  // ══ 9 ══
  head('9 · the import files: the same code as accounting-1 (byte for byte)')
  {
    // RE-PINNED (reports-sales-1): AccountingDownloads.tsx left this list (it now takes the page's dates; its requests are pinned in section 8)
    const same = ['lib/accounting/files.ts', 'lib/accounting/export.ts', 'lib/accounting/close.ts', 'lib/accounting/model.ts', 'lib/accounting/store.ts', 'lib/accounting/coding.ts', 'lib/accounting/offer.ts']
    const changed = same.filter(f => read(f) !== git('show', `6774c813:${f}`))
    t('every file that makes or downloads an import file is unchanged since accounting-1 (6774c813)', !changed.length, changed)
    t('the route\'s get_accounting_file branch is unchanged', (() => { const a = read('app/api/manage/route.ts'), b = git('show', '6774c813:app/api/manage/route.ts'); const cut = s => s.slice(s.indexOf("if (action === 'get_accounting_file') {"), s.indexOf('// Settings › Accounting: shown only'))
      // ⚠️ RE-PINNED (reports-one-1): the offer also answers "Your accountant uses" (accountantUses) — that one addition taken back; every file request is unchanged
      .replace(/\n *\/\/ reports-one-1: \+ the truck's "Your accountant uses"[^\n]*/, '').replace('NextResponse.json({ ...(await accountingOffer(supabase, truck as never, from, to)), accountantUses: await readAccountantSoftware(supabase, truck.id) })', 'NextResponse.json(await accountingOffer(supabase, truck as never, from, to))'); return cut(a) === cut(b) && cut(a).length > 100 })())
  }

  // ══ 10 ══
  head('10 · translations: every new string in en-GB and the 54 used bases (and the regional overrides)')
  {
    // RE-PINNED (reports-sales-1 Q2, 27 December 2026): the list as it stands now — sections.accounting and accountingTab.sending / asDrafts /
    // eachMorning / loadError were removed from every language file (scripts/_reports-sales-1-keys.cjs)
    const RS1 = require('./_reports-sales-1-keys.cjs')
    const en = RS1.current(JSON.parse(read('docs/reports-layout-1/strings-en.json')))
    en['manageReports.sections.sales'] = 'Sales'   // RE-PINNED (reports-sales-1): the pill is "Sales" now (was "Sales & profit")
    const get = (o, k) => k.split('.').reduce((x, p) => (x == null ? undefined : x[p]), o)
    const enGB = JSON.parse(read('messages/en-GB.json'))
    t('RE-PINNED (reports-sales-1 Q2): the brief\'s English, exactly (the keys removed since are absent from en-GB)', Object.entries(RS1.current({
      'manageReports.sections.sales': 'Sales', 'manageReports.sections.forecasts': 'Forecasts', 'manageReports.sections.accounting': 'Accounting',
      'manageReports.forecasts.locked': 'Available on Pro and Unlimited', 'manageReports.forecasts.prep': 'Prep', 'manageReports.forecasts.fullList': 'Full list ›',
      'manageReports.forecasts.weekTotal': 'This week: about {low}–{high} orders', 'manageReports.forecasts.weekCsv': '⬇ Prep list for the week',
      'manageReports.forecasts.noForecastYet': 'No forecast yet — we need a few markets here first.', 'manageReports.forecasts.inRange': 'In range', 'manageReports.forecasts.busier': 'Busier', 'manageReports.forecasts.quieter': 'Quieter',
      'manageReports.forecasts.accNote': 'Markets that closed early or stopped orders are left out automatically. Based only on orders taken in HatchGrab.',
      'manageReports.accountingTab.sending': '✓ Sending to {program} · {organisation}', 'manageReports.accountingTab.asDrafts': 'As drafts',
      'manageReports.accountingTab.eachMorning': "Each morning, yesterday's sales go over as one daily summary.", 'manageReports.accountingTab.settings': 'Settings ›',
      'manageReports.accountingTab.notConnected': 'Connect Xero or QuickBooks to send your sales automatically.', 'manageReports.accountingTab.refund': '+ refund −{amount}',
      'manageReports.accountingTab.status.sent': 'Sent', 'manageReports.accountingTab.status.draft': 'Sent as draft', 'manageReports.accountingTab.status.failed': "Couldn't send — retrying",
      'manageReports.accountingTab.status.paused': 'Paused — pick an account again', 'manageReports.accountingTab.status.nothing': 'Nothing to send',
      'manageReports.accountingTab.status.waiting': 'Waiting — close {event} to finish this day', 'manageReports.accountingTab.status.notTrading': 'Not trading',
      'manageSettings.accounting.seeSent': "See what's been sent ›", 'manageSettings.accounting.waiting': '{day} is waiting for {event} to be closed.',
    })).every(([k, v]) => get(enGB, k) === v && en[k] === v) && RS1.REMOVED.every(k => get(enGB, k) === undefined))
    t('en-GB carries every new key', Object.keys(en).every(k => get(enGB, k) === en[k]))
    const bases = ['am-ET', 'ar-AE', 'az-AZ', 'bg-BG', 'bn-BD', 'bs-BA', 'ca-AD', 'cs-CZ', 'da-DK', 'de-DE', 'el-GR', 'es-ES', 'et-EE', 'fi-FI', 'fr-FR', 'he-IL', 'hr-HR', 'hu-HU', 'hy-AM', 'id-ID', 'is-IS', 'it-IT', 'ja-JP', 'ka-GE', 'kk-KZ', 'km-KH', 'ko-KR', 'lo-LA',
      'lt-LT', 'lv-LV', 'mk-MK', 'mn-MN', 'ms-MY', 'nb-NO', 'ne-NP', 'nl-NL', 'pl-PL', 'pt-BR', 'pt-PT', 'ro-RO', 'ru-KZ', 'si-LK', 'sk-SK', 'sl-SI', 'sq-AL', 'sr-RS', 'sv-SE', 'sw-TZ', 'th-TH', 'tr-TR', 'uk-UA', 'uz-UZ', 'zh-HK', 'zh-TW']
    const ph = s => [...new Set([...String(s).matchAll(/\{\s*(\w+)\s*[,}]/g)].map(m => m[1]))].sort().join(',')
    const probs = []
    for (const loc of bases) {
      const m = JSON.parse(read(`messages/${loc}.json`))
      for (const [k, v] of Object.entries(en)) {
        const x = get(m, k)
        if (typeof x !== 'string' || !x.trim()) probs.push(`${loc} missing ${k}`)
        else if (ph(x) !== ph(v)) probs.push(`${loc} placeholders ${k}`)
        else if (x === v && !/^(Xero|QuickBooks|⬇|✓)/.test(v) && v.length > 12) probs.push(`${loc} untranslated ${k}`)
      }
    }
    t(`all ${bases.length} used bases carry every new key, placeholders intact, translated`, !probs.length, probs.slice(0, 12))
    // the regional overrides (as accounting-1): voseo for es-AR / es-UY / es-PY, Mexican words for es-MX — only where they differ from es-ES
    const reg = { 'es-AR': ['manageReports.accountingTab.notConnected', /^Conectá /], 'es-UY': ['manageReports.accountingTab.status.paused', /volvé/], 'es-PY': ['manageReports.accountingTab.status.waiting', /terminá \{event\}/], 'es-MX': ['manageReports.forecasts.colDish', /^Platillo$/] }
    t('RE-PINNED (reports-sales-1): regional overrides: es-AR / es-UY / es-PY voseo (Conectá, volvé, terminá), es-MX (Platillo; its "Ventas y ganancia" override is gone — "Sales" is es-ES "Ventas")', Object.entries(reg).every(([l, [k, re]]) => re.test(String(get(JSON.parse(read(`messages/${l}.json`)), k))))
      && get(JSON.parse(read('messages/es-MX.json')), 'manageReports.sections.sales') === undefined)
    t('messages/ns and the catalogue match messages/*.json', (() => { try { return /✓/.test(execFileSync('node', ['scripts/split-messages.cjs', '--check'], { cwd: REPO, encoding: 'utf8' })) } catch { return false } })())
  }

  console.log(`\n${fail ? '🔴' : '✓'} reports-layout-1: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
