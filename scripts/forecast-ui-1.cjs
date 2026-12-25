#!/usr/bin/env node
// scripts/forecast-ui-1.cjs — forecast-ui-1 (24 December 2026, docs/forecast-ui-1-report.md). NO NETWORK, NO DATABASE: the real lib/forecast
// modules (model 2, holidays, the outlook, the snapshot rows) over made-up markets and an in-memory Supabase; every truck, market, order and
// dish is made up.
//   1 · model 2's rules one by one: kind, the cascade and the last 8, recency, pace at the same lead, dish QUANTITIES, sold-outs from the log
//       (sold out / temporary / not offered / limit reached / guessed), lost demand from the rate, market length, unusual markets with reasons,
//       history labels, removed dishes, "ran out last time"
//   2 · the back-test's decision and the calibrated ranges are the recorded ones (docs/forecast-ui-1/{backtest,calibration}.json)
//   3 · holidays (offline)
//   4 · the outlook: owner (model 2), staff and a plan without forecasting (prep, weather, notes only), last time's notes, holiday
//   5 · the snapshot row at a market's start and its actuals
//   6 · wiring: the panel only before a market starts and never on demos; the words; pricing unchanged; the cron; the migrations
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'forecast-ui-1' })

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 1200) : JSON.stringify(detail).slice(0, 1200)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const H = 3_600_000, M = 60_000, D = 24 * H

function memDb(seed) {
  const T = {}; for (const [k, v] of Object.entries(seed)) T[k] = v.map(r => ({ ...r }))
  const cmp = (a, b) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0)
  return { T, from(table) {
    const filters = []; const orders = []; let rangeAB = null
    const c = {
      select() { return c },
      eq(k, v) { filters.push(r => String(r[k]) === String(v)); return c }, in(k, vs) { filters.push(r => vs.map(String).includes(String(r[k]))); return c },
      is(k, v) { filters.push(r => (r[k] ?? null) === v); return c },
      gte(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) >= 0); return c }, lte(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) <= 0); return c },
      order(k, o) { orders.push({ k, asc: !o || o.ascending !== false }); return c }, range(a, b) { rangeAB = [a, b]; return c },
      then(res, rej) {
        let hit = (T[table] ?? []).filter(r => filters.every(f => f(r)))
        for (const o of [...orders].reverse()) hit = [...hit].sort((a, b) => (o.asc ? 1 : -1) * cmp(a[o.k], b[o.k]))
        if (rangeAB) hit = hit.slice(rangeAB[0], rangeAB[1] + 1)
        return Promise.resolve({ data: hit.map(r => ({ ...r })), error: null }).then(res, rej)
      },
    }
    return c
  } }
}

;(async () => {
  const L = await kit.bundle('forecast-ui-1-lib', [
    "export * as F2 from '@/lib/forecast/forecast2'", "export * as FC from '@/lib/forecast/forecast'", "export * as MK from '@/lib/forecast/markets'",
    "export * as HD from '@/lib/forecast/holidays'", "export * as OL from '@/lib/forecast/outlook'", "export * as SN from '@/lib/forecast/snapshots'",
    "export * as BT from '@/lib/forecast/backtest'",
  ].join('\n'), { stubs: { '@/lib/truck-time': 'export async function truckTimeZone() { return "Europe/London" }' } })
  const { F2, MK, HD, OL, SN } = L

  // ── made-up markets ──
  const START = Date.UTC(2026, 10, 6, 17)   // a Friday, 17:00 UTC (= London)
  const line = (key, qty, placedMs, orderKey) => ({ key, dish: key.replace(/^id:/, ''), qty, options: [], placedMs, orderKey })
  /** A 3-hour market with `n` orders (half ahead, half at the market), each order one Margherita and one Garlic bread (×2 on every 3rd). */
  const mk = (i, o = {}) => {
    const start = START - (o.weeksAgo ?? i + 1) * 7 * D + (o.dayShift ?? 0) * D
    const n = o.n ?? 20, lines = []
    for (let k = 0; k < n; k++) {
      const placed = k < n / 2 ? start - (1 + k) * H : start + (k - n / 2 + 1) * ((o.atMarketSpread ?? 150) * M) / (n / 2)
      lines.push(line('id:marg', 1, placed, `${i}-${k}`), line('id:garlic', k % 3 === 0 ? 2 : 1, placed, `${i}-${k}`))
    }
    const date = new Date(start).toISOString().slice(0, 10)
    return { id: `m${i}`, date, weekday: MK.weekdayOf(date), place: o.place ?? 'place:green', isPrivate: false, startMs: start, endMs: start + (o.hours ?? 3) * H,
      openedMs: null, lines, soldOut: {}, pitchId: o.pitchId ?? null, venue: o.venue ?? 'The Green', closedMs: o.closedMs ?? null, stockEvents: o.stockEvents ?? {}, limits: o.limits ?? {}, paused: false }
  }
  const target = (o = {}) => ({ id: 'T', date: '2026-11-06', weekday: 5, place: o.place ?? 'place:green', startMs: START, endMs: START + (o.hours ?? 3) * H, pitchId: o.pitchId ?? null, lines: o.lines ?? [] })

  head('1 · model 2, rule by rule')
  {
    const pc = new Map([['place:green', 2], ['place:once', 1]])
    t('kind: a regular pitch date is regular', F2.kindOf({ isPrivate: false, pitchId: 'p1', place: 'place:once' }, pc) === 'regular')
    t('kind: a place traded at twice or more is regular', F2.kindOf({ isPrivate: false, pitchId: null, place: 'place:green' }, pc) === 'regular')
    t('kind: a first-time place is a one-off; private is private', F2.kindOf({ isPrivate: false, place: 'place:once' }, pc) === 'one_off' && F2.kindOf({ isPrivate: true, place: 'place:green' }, pc) === 'private')

    const hist = Array.from({ length: 10 }, (_, i) => mk(i))
    const f = F2.forecastMarket2(target(), hist, { nowMs: START - 24 * H })
    t('the cascade: same kind and place first, the last 8', f.status === 'ok' && f.level === 'kind_place' && f.compared.length === 8 && f.compared[0].id === 'm0', { level: f.level, n: f.compared.length })
    t('recency: the newest weighs 1, each older one 0.92 of the next', f.compared[0].weight === 1 && f.compared[1].weight === 0.92 && f.compared[7].weight === Math.round(Math.pow(0.92, 7) * 100) / 100)
    t('the headline is ORDERS (20 a market, all alike → about 20)', f.orders.expected === 20, f.orders)
    t('dishes are QUANTITIES: garlic bread ×2 on every third order → 27 units a market, not 20', f.dishes.find(d => d.key === 'id:garlic').expected === 27 && f.dishes.find(d => d.key === 'id:marg').expected === 20, f.dishes)
    t('history label: 8 markets at the same place → "good"', f.historyLabel === 'good')
    t('history labels: place 3–4 → some; weekday ≥ 5 → some; weekday 3–4 or all → early', F2.historyLabel('place', 3) === 'some' && F2.historyLabel('kind_weekday', 5) === 'some' && F2.historyLabel('weekday', 4) === 'early' && F2.historyLabel('all', 8) === 'early' && F2.historyLabel(null, 0) === null)

    // Pace at the SAME lead: the target has 10 orders 24 h ahead; each past market had 10 by its own start but only 1 by 24 h before it
    // (orders k placed k+1 hours ahead → at 24 h ahead none of k < 10 … use a market whose ahead orders are 1–10 h ahead: 0 by 24 h).
    const twoLead = F2.forecastMarket2(target({ lines: Array.from({ length: 6 }, (_, k) => line('id:marg', 1, START - 30 * H, `t${k}`)) }), hist, { nowMs: START - 24 * H })
    t('pace compares the same lead: past markets had 0 orders 24 h before their start, so no pace — the usual total stands', twoLead.usuallyAheadShare === 0 && twoLead.orders.expected === 20, twoLead.orders)
    const late = F2.forecastMarket2(target({ lines: Array.from({ length: 5 }, (_, k) => line('id:marg', 1, START - 2 * H, `t${k}`)) }), hist, { nowMs: START - 0.5 * H })
    t('…and 30 min before the start, 9 of 20 usually in (45 %): 5 in now pulls the estimate down from 20', late.orders.expected < 20 && late.usuallyAheadShare > 0.4, late.orders)

    t('fewer than 3 comparable markets → no forecast, "First market here" count 0 at a new place', (() => { const g = F2.forecastMarket2(target({ place: 'place:new' }), hist.slice(0, 2), { nowMs: START - H }); return g.status === 'not_enough_history' && g.atThisPlace === 0 })())
    const wk = F2.forecastMarket2(target({ place: 'place:new' }), hist, { nowMs: START - H })
    t('a new place with history elsewhere: same kind (one-off) and weekday is empty → same weekday (all Fridays here)', wk.status === 'ok' && wk.level === 'weekday' && wk.kind === 'one_off' && wk.atThisPlace === 0, { level: wk.level, kind: wk.kind })

    // Market length: comparison markets of 3 h, the target 6 h → at-market orders × 2 (10 ahead + 10 × 2 = 30).
    const long = F2.forecastMarket2(target({ hours: 6 }), hist, { nowMs: START - 24 * H })
    t('market length: a 6-hour target from 3-hour markets scales the at-market orders × 2 (10 + 20 = 30)', long.orders.expected === 30, long.orders)
    const tooLong = F2.forecastMarket2(target({ hours: 12 }), hist, { nowMs: START - 24 * H })
    t('…held to 2× (a 12-hour target still 30)', tooLong.orders.expected === 30)

    // Unusual markets.
    const early = mk(0, { closedMs: START - 7 * D + 90 * M })   // a 3-hour market closed after 1 h 30 (90 min early, 50 %)
    t('unusual: closed 90 min (50 %) early → closed_early', F2.unusualReason(early, []) === 'closed_early')
    t('…closed 30 min early → kept', F2.unusualReason(mk(0, { closedMs: START - 7 * D + 150 * M }), []) === null)
    const stopped = mk(0, { atMarketSpread: 50 })  // every at-market order in the first 50 min of 180
    t('unusual: ≥ 5 at-market orders, the last before 40 % of the hours → orders_stopped', F2.unusualReason(stopped, []) === 'orders_stopped')
    const others = Array(8).fill(20)
    t('unusual: with ≥ 8 markets, 2 orders against a median of 20 (below ⅛ is 2.5) → outlier; 4 orders kept', F2.unusualReason(mk(0, { n: 2 }), others) === 'outlier' && F2.unusualReason(mk(0, { n: 4 }), others) === null)
    t('…with only 6 other markets no outlier test', F2.unusualReason(mk(0, { n: 2 }), Array(6).fill(20)) === null)
    const withOdd = [early, ...hist.slice(1)]
    const g = F2.forecastMarket2(target(), withOdd, { nowMs: START - 24 * H })
    t('a left-out market is listed with its reason and not compared', g.leftOut.some(l => l.id === 'm0' && l.reason === 'closed_early') && !g.compared.some(c => c.id === 'm0'), { leftOut: g.leftOut })

    // Sold out.
    const base = mk(0)
    const s = base.startMs
    const call = (o) => F2.soldOutCall({ ...base, ...o }, 'id:marg')
    t('sold out during the market (logged, stays off) → sold_out at that time', JSON.stringify(call({ stockEvents: { 'id:marg': [{ atMs: s + 60 * M, available: false, stockCount: null }] } })) === JSON.stringify({ how: 'sold_out', atMs: s + 60 * M }))
    t('switched off then back on before the end → temporary (no raise)', call({ stockEvents: { 'id:marg': [{ atMs: s + 60 * M, available: false, stockCount: null }, { atMs: s + 90 * M, available: true, stockCount: null }] } }).how === 'temporary')
    t('switched off before the start, its limit not reached → not offered (no raise)', call({ stockEvents: { 'id:marg': [{ atMs: s - 5 * H, available: false, stockCount: 50 }] } }).how === 'not_offered')
    t('switched off before the start because ahead orders reached the limit → before_start', call({ stockEvents: { 'id:marg': [{ atMs: s - 0.5 * H, available: false, stockCount: 10 }] } }).how === 'before_start')
    t('no log, a limit reached by orders (walk-ups never switch a dish off) → sold_out at that order', (() => { const c = call({ limits: { 'id:marg': 15 } }); return c.how === 'sold_out' && c.atMs > s })())
    t('the old unlogged mark → guessed at the last order', call({ soldOut: { 'id:marg': { atMs: null } } }).how === 'guessed')
    // Rate: 10 at-market units of Margherita between start and +150 min … sold out at +75 min with 5 sold → 5 / 75 per min × 105 min left = 7.
    const lost = F2.lostUnits(base, 'id:marg', s + 75 * M)
    t('lost demand = the at-market rate before it ran out × the time left (5 in 75 min × 105 min = 7)', Math.abs(lost - 7) < 1e-9, lost)
    t('…held to × 2 of the dish (at most +20 here); at the start → the cap', F2.lostUnits(base, 'id:marg', s + 5 * M) === 20)
    const so = F2.forecastMarket2(target(), [mk(0, { stockEvents: { 'id:marg': [{ atMs: START - 7 * D + 75 * M, available: false, stockCount: null }] } }), ...hist.slice(1)], { nowMs: START - 24 * H })
    t('the sell-out is listed and marks "ran out last time" on the newest market', so.soldOut.some(x => x.id === 'm0' && x.how === 'sold_out' && x.lostUnits === 7) && so.dishes.find(d => d.key === 'id:marg').ranOutLastTime === true, so.soldOut)
    const tmp = F2.forecastMarket2(target(), [mk(0, { stockEvents: { 'id:marg': [{ atMs: START - 7 * D + 60 * M, available: false, stockCount: null }, { atMs: START - 7 * D + 70 * M, available: true, stockCount: null }] } }), ...hist.slice(1)], { nowMs: START - 24 * H })
    t('a temporary switch-off raises nothing and is counted as not raised', tmp.soldOut.length === 0 && tmp.notRaised.temporary === 1)
    const rm = F2.forecastMarket2(target(), hist, { nowMs: START - 24 * H, removed: new Set(['id:garlic']) })
    t('a dish removed from the menu is not forecast', !rm.dishes.some(d => d.key === 'id:garlic') && rm.dishes.some(d => d.key === 'id:marg'))
    t('weighted quantile: equal weights → the median; more weight pulls it', F2.wMedian([1, 2, 3], [1, 1, 1]) === 2 && F2.wMedian([1, 10], [3, 1]) < 5.5)
  }

  head('2 · the back-test decision and the calibrated ranges are the recorded ones')
  {
    const cal = JSON.parse(read('docs/forecast-ui-1/calibration.json'))
    t('ORDERS_RANGE is the calibration\'s choice', F2.ORDERS_RANGE.multiplier === cal.orders.multiplier && F2.ORDERS_RANGE.smallFactor === cal.orders.smallFactor, { code: F2.ORDERS_RANGE, cal: cal.orders })
    t('DISH_RANGE is the calibration\'s choice', F2.DISH_RANGE.multiplier === cal.dishes.multiplier && F2.DISH_RANGE.smallFactor === cal.dishes.smallFactor, { code: F2.DISH_RANGE, cal: cal.dishes })
    t('…which put Gusto\'s orders and dishes at about 75 % (70–80 %)', [cal.orders.figures.gusto.all.inRange, cal.dishes.figures.gusto.all.inRange].every(x => x >= 70 && x <= 80))
    const bt = JSON.parse(read('docs/forecast-ui-1/backtest.json'))
    const rows = bt.rows.gusto
    const better = [72, 24, 3, 0].every(lead => ['orders', 'dishes'].every(m => rows.find(r => r.lead === lead && r.model === 'v2' && r.measure === m).mae <= rows.find(r => r.lead === lead && r.model === 'v1' && r.measure === m).mae))
    t('on Gusto, model 2 is at least as good as model 1 on the orders total AND on dishes at every lead → MODEL = v2', better && OL.MODEL === 'v2')
    t('the back-test ran with the calibrated ranges', JSON.stringify(bt.calibration.orders) === JSON.stringify(F2.ORDERS_RANGE) && JSON.stringify(bt.calibration.dishes) === JSON.stringify(F2.DISH_RANGE))
  }

  head('3 · holidays (offline)')
  t('Christmas Day 2026 in GB', HD.publicHoliday('GB', '2026-12-25') === 'Christmas Day')
  t('24 December is not a GB public holiday; the data covers GB 2026', HD.publicHoliday('GB', '2026-12-24') === null && HD.holidayCovered('GB', '2026-12-24') === true)
  t('a year outside the data is "not known", not "no holiday"', HD.holidayCovered('GB', '2031-01-01') === false && HD.holidayCovered(null, '2026-01-01') === false)
  t('a lower-case country code works; another country (FR, 14 July)', HD.publicHoliday('fr', '2026-07-14') !== null)

  head('4 · the outlook: owner, staff, a plan without forecasting')
  {
    const truck = { id: 'tr1', country: 'GB', preorder_open_rule: 'on_confirm' }
    const now = new Date(START - 24 * H)
    const mkt = (id, date, extra = {}) => ({ id, truck_id: 'tr1', event_date: date, start_time: '17:00:00', end_time: '20:00:00', status: 'closed', venue_name: 'The Green', postcode: 'AB1 2CD', venue_id: null, truck_place_id: 'p1', is_private: false, van_id: null, confirmed_at: null, opened_at: null, closed_at: null, regular_pitch_id: null, ...extra })
    const past = Array.from({ length: 6 }, (_, i) => mkt(`00000000-0000-4000-8000-00000000010${i}`, new Date(START - (i + 1) * 7 * D).toISOString().slice(0, 10)))
    const up = mkt('00000000-0000-4000-8000-000000000200', '2026-11-06', { status: 'confirmed', confirmed_at: new Date(START - 5 * D).toISOString() })
    const orders = []
    past.forEach((m, i) => { for (let k = 0; k < 10; k++) orders.push({ order_key: `o${i}-${k}`, truck_id: 'tr1', event_id: m.id, status: 'collected', items: [{ name: 'Margherita', quantity: 1 }], deals: [], line_notes: null, slot: null, notes: null, source: 'web', placed_at: new Date(Date.parse(m.event_date + 'T17:00:00Z') + (k + 1) * 10 * M).toISOString(), created_at: null, customer_email: 'x@example.com' }) })
    orders.push({ order_key: 'u1', truck_id: 'tr1', event_id: up.id, status: 'confirmed', items: [{ name: 'Margherita', quantity: 2 }], deals: [], line_notes: null, slot: '17:30', notes: null, source: 'web', placed_at: new Date(START - 30 * H).toISOString(), created_at: null, customer_email: 'y@example.com' })
    const db = memDb({ truck_events: [...past, up], orders, menu_items_db: [{ id: 'd1', truck_id: 'tr1', name: 'Margherita', is_active: true, default_stock: null }],
      forecast_change_log: [], event_item_stock: [], event_weather: [{ event_id: up.id, truck_id: 'tr1', provider: 'met_norway', kind: 'day_before', run_slot: 'evening', status: 'ok', fetched_at: '2026-11-05T18:00:00Z', temp_min_c: 7, temp_max_c: 9, precip_mm: 0.4, symbol_code: 'cloudy' }],
      event_notes: [{ id: 'n1', truck_id: 'tr1', event_id: past[0].id, tag: null, body: 'Busy after the football', language: 'en-GB', author_role: 'owner', created_at: '2026-10-30T20:00:00Z', updated_at: '2026-10-30T20:00:00Z', deleted_at: null }],
      forecast_snapshots: [{ event_id: past[0].id, truck_id: 'tr1', status: 'ok', as_of: new Date(START - 7 * D).toISOString(), orders_expected: 11, orders_low: 8, orders_high: 14, actual_orders: 10 }] })
    const owner = await OL.marketOutlook(db, { truck, tz: 'Europe/London', role: 'owner', forecastAllowed: true, now }, { eventIds: [up.id] })
    const m = owner.markets[0]
    t('owner: model 2\'s forecast — 6 markets at this place, "Some history"… (≥ 5 → good)', m.forecast.model === 'v2' && m.forecast.status === 'ok' && m.forecast.historyLabel === 'good' && m.forecast.compared.length === 6, m.forecast && { status: m.forecast.status, label: m.forecast.historyLabel })
    t('owner: orders so far 1, the dish row with 2 ordered', m.prep.orders === 1 && m.prep.dishes[0].total === 2)
    t('everyone: notes from last time (the last market at this place)', m.lastTime && m.lastTime.eventId === past[0].id && m.lastTime.notes[0].body === 'Busy after the football')
    t('owner: recent forecast against what happened', JSON.stringify(m.accuracy) === JSON.stringify([{ date: past[0].event_date, venue: 'The Green', expected: 11, low: 8, high: 14, actual: 10 }]), m.accuracy)
    t('the holiday is recorded (none on 6 Nov 2026, the data knows GB)', m.holiday.name === null && m.holiday.known === true)
    const staff = await OL.marketOutlook(db, { truck, tz: 'Europe/London', role: 'staff', forecastAllowed: true, now }, { eventIds: [up.id] })
    t('staff: the prep, weather and notes; no forecast, no accuracy', staff.markets[0].forecast === null && staff.markets[0].accuracy === null && staff.markets[0].weather.readings.length === 1 && staff.markets[0].lastTime.notes.length === 1 && staff.withheld[0] === 'forecast')
    const off = await OL.marketOutlook(db, { truck, tz: 'Europe/London', role: 'owner', forecastAllowed: false, now }, { eventIds: [up.id] })
    t('a plan without forecasting: the prep, weather and notes; no forecast', off.forecastOff === true && off.markets[0].forecast === null && off.markets[0].prep.orders === 1 && off.markets[0].notes !== undefined)

    head('5 · the snapshot at the start, and the actual after')
    const row = await SN.snapshotRow(db, truck, 'Europe/London', up, START)
    t('a snapshot row stands at the start: model v2, ok, orders expected with its range, per-dish figures, kind and label', row.model === 'v2' && row.status === 'ok' && row.as_of === new Date(START).toISOString() && row.orders_expected != null && Array.isArray(row.dishes) && row.dishes[0].key === 'id:d1' && row.market_kind === 'regular' && row.history_label === 'good', row)
    t('…with the holiday recorded', row.holiday === null && row.holiday_known === true)
    const act = await SN.actualOf(db, truck, 'Europe/London', past[0])
    t('the actual: counted orders and units per dish key', act.orders === 10 && act.dishes['id:d1'] === 10, act)
  }

  head('6 · wiring')
  {
    const page = read('app/(app)/dashboard/[token]/page.tsx')
    const at = page.indexOf('<NextMarketPanel')
    const guard = page.slice(Math.max(0, at - 900), at)
    t('the panel renders only for an approved, not-started market whose start is ahead; never on a demo or the walk-through', at > 0 && /!isDemo&&!inWalk&&activeEvent&&activeEvent\.status==='confirmed'/.test(guard) && /startAt=\{startAt\}/.test(page.slice(at, at + 300))
      // the start check lives in the panel (no Date.now() in the dashboard's render): nothing once started, a timer flips it at the start
      && /useState\(\(\) => Date\.now\(\) >= startAt\)/.test(read('components/dashboard/NextMarketPanel.tsx')) && /setTimeout\(\(\) => setStarted\(true\)/.test(read('components/dashboard/NextMarketPanel.tsx'))
      && /if \(started\) return null/.test(read('components/dashboard/NextMarketPanel.tsx')))
    t('it sits in the Orders tab above the counts; the counts, strip and orders below are untouched', page.indexOf('<NextMarketPanel') < page.indexOf("{id:'new',label:tDash('orders.statNew')"))
    const panel = read('components/dashboard/NextMarketPanel.tsx')
    // Q1 = B (Dominic, 25 Dec 2026): the event bar shows the market's venue, date and time; the panel's header never repeats them.
    t('Q1 B: the panel has no venue heading and no date/time line (formatTime unused); the weather has its own line', !/<h2[^>]*>\{ev\.venue/.test(panel) && !/formatTime/.test(panel) && !/const when =/.test(panel) && /data-next-market-weather>\{weatherLine\}/.test(panel))
    t('the panel says orders and has no upsell or plan wording', !/upgrade|Pro plan|Unlimited|unlock/i.test(panel))
    const en = JSON.parse(read('messages/en-GB.json')).dashboard.nextMarket
    // every 'nextMarket.x' literal: t('nextMarket.x') and the ternaries that pick a key (the history label, the left-out reason)
    const used = [...new Set([...panel.matchAll(/'nextMarket\.([a-zA-Z]+)'/g)].map(x => x[1]))]
    t('every word the panel uses is in en-GB (and only those)', used.every(k => en[k]) && Object.keys(en).every(k => used.includes(k)), { missing: used.filter(k => !en[k]), unused: Object.keys(en).filter(k => !used.includes(k)) })
    t('the brief\'s English, exactly', en.expectRange === 'Expect {low}–{high} orders' && en.basedPlace === 'Based on your previous markets at {place} and the orders received so far.' && en.basedLimited === 'Based on limited trading history. It will improve as you trade more.'
      && en.labelGood === 'Good history' && en.labelSome === 'Some history' && en.labelEarly === 'Early estimate' && en.firstHere === 'First market here' && en.noForecast === 'No forecast yet'
      && en.needMarkets === 'We need a few markets here first. Your forecast starts after your third market at this pitch.' && en.addNote === '+ Add a note' && en.notesTitle === 'Notes from last time' && en.ranOut === 'ran out last time')
    const ft = read('lib/feature-table.ts')
    t('pricing unchanged: forecasting is a hidden card bullet', /\{ feature: 'forecasting', hidden: true \}/.test(ft))
    const vj = JSON.parse(read('vercel.json'))
    t('the snapshot cron runs every 15 minutes', vj.crons.some(c => c.path === '/api/cron/forecast-snapshots' && c.schedule === '7,22,37,52 * * * *'))
    const m1 = read('supabase/migrations/20261183_forecast_ui_1_snapshots.sql'), m2 = read('supabase/migrations/20261184_forecast_ui_1_plans.sql')
    t('migration 20261183: forecast_snapshots (RLS, no grants) and the forecast_accuracy view', /enable row level security/.test(m1) && /revoke all on public\.forecast_snapshots from public, anon, authenticated/.test(m1) && /create or replace view public\.forecast_accuracy with \(security_invoker = true\)/.test(m1))
    t('migration 20261184: payg forecasting off, to run after the deploy', /\('payg', 'forecasting', false\)/.test(m2) && /RUN IT ONLY AFTER THE DEPLOY/.test(m2))
    t('model 1 is untouched apart from the order key on a line', /orderKey\?: string/.test(read('lib/forecast/forecast.ts')) && /RANGE_MULTIPLIER = 2\.05, RANGE_SMALL_FACTOR = 1\.80/.test(read('lib/forecast/forecast.ts')))
  }

  console.log(`\n${fail ? '🔴' : '✓'} forecast-ui-1: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
