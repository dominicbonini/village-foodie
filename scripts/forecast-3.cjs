#!/usr/bin/env node
// scripts/forecast-3.cjs — forecast-3 (30 November 2026, docs/forecast-3-report.md): the prep summary and forecast backend. NO NETWORK, NO
// DATABASE: the real lib/forecast modules and the REAL app/api/manage/route.ts over an in-memory Supabase; every truck, market, order and
// dish is made up.
//   1 · lines.ts: every line shape; the same per-dish totals as the order path's two readers
//   2 · markets.ts: the place key, starts and ends past midnight, ahead / atMarket, who took it (the 18 Aug rule), opening, upcoming / past
//   3 · prep.ts: slots (past midnight, ASAP last), combinations, deals, pending apart, notes only when allowed
//   4 · forecast.ts: the arithmetic by hand; levels, the last 8, too little history, private markets, late confirms, renames, sold-outs
//   5 · a made-up 20-market history and the back-test (error per level)
//   6 · get_market_outlook through the real route: owner, manager, staff; refusals; the 'forecasting' key off
//   7 · notes: staff delete their own; the 'forecasting' key; nothing else changed
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs')
const path = require('path')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'forecast-3' })

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 1200) : JSON.stringify(detail).slice(0, 1200)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const H = 3_600_000, D = 24 * H
const J = x => JSON.stringify(x)

// ── an in-memory Supabase that applies writes and honours the filters the forecast reads use ─────────────────────────────────────
let seq = 0
const uuid = () => `00000000-0000-4000-8000-${(++seq).toString(16).padStart(12, '0')}`
function applyingDb(seed) {
  const T = {}; for (const [k, v] of Object.entries(seed)) T[k] = v.map(r => ({ ...r }))
  const reads = [], writes = []
  const cmp = (a, b) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0)
  function from(table) {
    const filters = []; let op = 'select', payload = null, single = null, orders = [], rangeAB = null
    const c = {
      select() { return c }, insert(p) { op = 'insert'; payload = [].concat(p); return c }, update(p) { op = 'update'; payload = p; return c },
      eq(k, v) { filters.push(r => String(r[k]) === String(v)); return c }, neq(k, v) { filters.push(r => String(r[k]) !== String(v)); return c },
      in(k, vs) { filters.push(r => vs.map(String).includes(String(r[k]))); return c }, is(k, v) { filters.push(r => (r[k] ?? null) === v); return c },
      gte(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) >= 0); return c }, lte(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) <= 0); return c },
      lt(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) < 0); return c }, gt(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) > 0); return c },
      not() { return c }, or() { return c }, limit() { return c },
      order(k, o) { orders.push({ k, asc: !o || o.ascending !== false }); return c }, range(a, b) { rangeAB = [a, b]; return c },
      maybeSingle() { single = 'maybe'; return c }, single() { single = 'one'; return c },
      then(res, rej) { return Promise.resolve(run()).then(res, rej) },
    }
    const out = list => {
      const rows = list.map(r => ({ ...r }))
      if (single === 'maybe') return { data: rows[0] ?? null, error: null }
      if (single === 'one') return rows.length === 1 ? { data: rows[0], error: null } : { data: null, error: { message: 'no rows', code: 'PGRST116' } }
      return { data: rows, error: null, count: rows.length }
    }
    function run() {
      const rows = (T[table] ??= [])
      if (op === 'insert') { const made = payload.map(r => ({ id: uuid(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted_at: null, ...r })); rows.push(...made); writes.push({ table, op }); return out(made) }
      let hit = rows.filter(r => filters.every(f => f(r)))
      if (op === 'update') { hit.forEach(r => Object.assign(r, payload)); writes.push({ table, op }); return out(hit) }
      reads.push(table)
      for (const o of [...orders].reverse()) hit = [...hit].sort((a, b) => (o.asc ? 1 : -1) * cmp(a[o.k], b[o.k]))
      if (rangeAB) hit = hit.slice(rangeAB[0], rangeAB[1] + 1)
      return out(hit)
    }
    return c
  }
  return { from, T, reads, writes, rpc: async () => ({ data: null, error: null }), channel: () => ({ on() { return this }, subscribe() { return this } }), removeChannel() {} }
}

;(async () => {
  const L = await kit.bundle('forecast3-lib', [
    "export * as LN from '@/lib/forecast/lines'", "export * as MK from '@/lib/forecast/markets'", "export * as PR from '@/lib/forecast/prep'",
    "export * as FC from '@/lib/forecast/forecast'", "export * as BT from '@/lib/forecast/backtest'", "export * as NT from '@/lib/forecast/event-notes'",
    "export { normaliseOrderLines } from '@/lib/slot-bookings'", "export { getLiveItemCounts } from '@/lib/stock-availability'",
    "export { FEATURES } from '@/lib/features'", "export { instantOfLocal } from '@/lib/time-utils'",
  ].join('\n'))
  const { LN, MK, PR, FC, BT, NT } = L
  const TZ = 'Europe/London'

  // ══ 1 ══
  head('1 · lines.ts — one expansion of an order into lines')
  const order1 = {
    slot: '9:05',
    items: [
      { name: 'Margherita', quantity: 2, unit_price: 9, modifiers: [{ name: 'Extra cheese', price: 1 }, { name: 'Olives', price: 0.5 }], cartKey: 'Margherita::Extra cheese|Olives::note:old text', specialInstructions: ' well done ' },
      { name: 'Garlic bread', quantity: '3', unit_price: 4 },
      { name: 'Cola', quantity: 'two', unit_price: 2 },
      { name: 'Water', quantity: '0', unit_price: 1 },
      { name: '', quantity: 1 }, null,
    ],
    deals: [{ name: 'Dinner for two', price: 25, slots: { pizza: 'Pepperoni', side: 'Garlic bread', drink: '' }, slotModifiers: { pizza: [{ name: 'Chilli', price: 0 }] }, slotNotes: { pizza: 'cut in 8' } },
      { name: 'Dinner for two', price: 25, slots: { pizza: 'Pepperoni' } }],
  }
  const l1 = LN.orderLines(order1)
  t('items: dish, quantity (a number, "3" → 3, a non-number and "0" → 1 like every reader), options in stored order, the note trimmed; nameless lines skipped',
    J(l1.slice(0, 4).map(l => [l.dish, l.qty, l.options, l.note])) === J([['Margherita', 2, ['Extra cheese', 'Olives'], 'well done'], ['Garlic bread', 3, [], null], ['Cola', 1, [], null], ['Water', 1, [], null]]), l1)
  t('deals: one line per FILLED slot, quantity 1, that slot\'s options and note, with the deal and slot named; two deals are two lines',
    J(l1.slice(4).map(l => [l.dish, l.qty, l.options, l.deal, l.dealSlot, l.note])) === J([['Pepperoni', 1, ['Chilli'], 'Dinner for two', 'pizza', 'cut in 8'], ['Garlic bread', 1, [], 'Dinner for two', 'side', null], ['Pepperoni', 1, [], 'Dinner for two', 'pizza', null]]), l1.slice(4))
  t('the slot "9:05" → "09:05" on every line; none → null (ASAP); cartKey never used', l1.every(l => l.slot === '09:05') && LN.orderLines({ items: [{ name: 'X', quantity: 1 }] })[0].slot === null && !J(l1).includes('note:old text'))
  t('withNotes: false → every note null (staff)', LN.orderLines(order1, { withNotes: false }).every(l => l.note === null))
  const split = { items: [{ name: 'Margherita', quantity: 1, cartKey: 'k1' }], deals: [{ name: 'Lunch', slots: { main: 'Veggie' } }],
    line_notes: { v: 1, items: { 'k:k1': { at: 3, note: 'no basil' } }, deals: { '#0': { at: 2, slotNotes: { main: 'vegan cheese' } } } } }
  t('notes kept outside the lines (orders.line_notes, france-notes-1) are merged back', J(LN.orderLines(split).map(l => l.note)) === J(['no basil', 'vegan cheese']), LN.orderLines(split))
  t('the option combination is the sorted set: "Olives + Extra cheese" = "Extra cheese + Olives"', LN.comboKey(['Olives', 'Extra cheese', 'Olives']) === 'Extra cheese + Olives' && LN.comboKey([]) === '')
  // Parity with the order path's two readers, on every shape above plus more.
  const corpus = [order1, split, { items: [{ name: 'A', quantity: '12' }, { name: 'B', quantity: 1.0 }], deals: [] }, { items: [], deals: [{ slots: { a: 'A', b: 'A', c: null } }] }, { items: [{ name: 'Café crème', quantity: 2 }] }]
  const ours = {}; for (const o of corpus) for (const [k, v] of Object.entries(LN.dishTotals(LN.orderLines(o)))) ours[k] = (ours[k] ?? 0) + v
  const norm = {}; for (const o of corpus) for (const l of L.normaliseOrderLines(o.items.filter(i => i && i.name), o.deals)) norm[l.name] = (norm[l.name] ?? 0) + l.quantity
  const tally = await L.getLiveItemCounts({ from: () => { const q = { select: () => q, eq: () => q, neq: () => q, then: (res) => res({ data: corpus.map(o => ({ items: o.items.filter(i => i && i.name), deals: o.deals })), error: null }) }; return q } }, 't', 'e')
  const sortK = o => J(Object.keys(o).sort().map(k => [k, o[k]]))
  t('PARITY: per-dish totals equal lib/stock-availability.ts tallyItemCounts (the stock guard) and lib/slot-bookings.ts normaliseOrderLines on every shape',
    sortK(ours) === sortK(tally) && sortK(ours) === sortK(norm), { ours, tally, norm })

  // ══ 2 ══
  head('2 · markets.ts — places, times, ahead / atMarket, who took it')
  t('the place key: the truck\'s place, else the venue, else the venue name folded + postcode; none → null',
    MK.placeKey({ truck_place_id: 'p1', venue_id: 'v1', venue_name: 'X' }) === 'place:p1' && MK.placeKey({ venue_id: 'v1', venue_name: 'X' }) === 'venue:v1'
    && MK.placeKey({ venue_name: '  Église  St-Jean!! ', postcode: 'cb8 8pd' }) === 'name:eglise st jean|CB88PD' && MK.placeKey({ venue_name: 'Eglise St Jean', postcode: 'CB8 8PD' }) === 'name:eglise st jean|CB88PD' && MK.placeKey({ venue_name: '' }) === null)
  const winter = { event_date: '2026-12-04', start_time: '17:00:00', end_time: '20:00:00' }, night = { event_date: '2026-12-04', start_time: '22:00', end_time: '01:30' }
  t('start and end instants in the truck\'s zone; a market past midnight ends the next day; no start → null',
    MK.marketStart(winter, TZ) === Date.UTC(2026, 11, 4, 17) && MK.marketEnd(winter, TZ) === Date.UTC(2026, 11, 4, 20) && MK.marketEnd(night, TZ) === Date.UTC(2026, 11, 5, 1, 30)
    && MK.marketStart({ event_date: '2026-07-04', start_time: '17:00' }, TZ) === Date.UTC(2026, 6, 4, 16) && MK.marketStart({ event_date: '2026-12-04', start_time: null }, TZ) === null)
  const st = Date.UTC(2026, 11, 4, 17)
  t('ahead = placed before the start; at or after = atMarket; placed_at wins over created_at; no start → null',
    MK.whenPlaced({ placed_at: '2026-12-04T16:59:59Z' }, st) === 'ahead' && MK.whenPlaced({ placed_at: '2026-12-04T17:00:00Z' }, st) === 'atMarket'
    && MK.whenPlaced({ placed_at: '2026-12-04T18:00:00Z', created_at: '2026-12-03T10:00:00Z' }, st) === 'atMarket' && MK.whenPlaced({ created_at: '2026-12-03T10:00:00Z' }, st) === 'ahead' && MK.whenPlaced({ created_at: 'x' }, st) === null && MK.whenPlaced({ created_at: '2026-12-03T10:00:00Z' }, null) === null)
  t('who took it: "manual" = the truck; before 18 Aug 2026 every row said "web", so no email = the truck (legacy); from 18 Aug the source decides',
    MK.takenBy({ source: 'manual', created_at: '2026-10-01T00:00:00Z' }) === 'truck' && MK.takenBy({ source: 'web', created_at: '2026-07-01T00:00:00Z', customer_email: null }) === 'truck'
    && MK.takenBy({ source: 'web', created_at: '2026-07-01T00:00:00Z', customer_email: 'a@b.co' }) === 'online' && MK.takenBy({ source: 'web', created_at: '2026-09-01T00:00:00Z', customer_email: null }) === 'online' && MK.takenBy({ source: 'whatsapp', placed_at: '2026-10-01T00:00:00Z' }) === 'online')
  t('ordering ahead opened: on_confirm → confirmed_at; "2d" → 00:00 two days before, never before the confirm; unknown → null',
    MK.openedForOrdersAt({ event_date: '2026-12-04', confirmed_at: '2026-12-01T09:00:00Z' }, 'on_confirm', TZ) === Date.UTC(2026, 11, 1, 9) && MK.openedForOrdersAt({ event_date: '2026-12-04', confirmed_at: '2026-11-20T09:00:00Z' }, '2d', TZ) === Date.UTC(2026, 11, 2)
    && MK.openedForOrdersAt({ event_date: '2026-12-04', confirmed_at: '2026-12-03T09:00:00Z' }, '2d', TZ) === Date.UTC(2026, 11, 3, 9) && MK.openedForOrdersAt({ event_date: '2026-12-04', confirmed_at: null }, 'on_confirm', TZ) === null)
  const now1 = new Date(Date.UTC(2026, 11, 5, 0, 30))
  t('upcoming: confirmed / open, today or later — and a market from yesterday still running past midnight; unconfirmed never; past: over and trading',
    MK.isUpcomingMarket({ ...night, status: 'confirmed' }, TZ, now1) && !MK.isUpcomingMarket({ ...winter, status: 'confirmed' }, TZ, now1) && !MK.isUpcomingMarket({ event_date: '2026-12-06', start_time: '10:00', end_time: '12:00', status: 'unconfirmed' }, TZ, now1)
    && MK.isPastMarket({ ...winter, status: 'closed' }, TZ, now1) && !MK.isPastMarket({ ...night, status: 'confirmed' }, TZ, now1) && !MK.isPastMarket({ ...winter, status: 'cancelled' }, TZ, now1) && MK.weekdayOf('2026-12-04') === 5)

  // ══ 3 ══
  head('3 · prep.ts — the prep summary of one market')
  const mk = (status, slot, items, deals, extra = {}) => ({ status, slot, items, deals, placed_at: extra.placed_at ?? '2026-12-04T12:00:00Z', created_at: '2026-12-04T12:00:00Z', notes: extra.notes ?? null, line_notes: null, source: 'web', customer_email: 'x@y.z' })
  const nightM = { start_time: '22:00', end_time: '01:30' }
  const prepOrders = [
    mk('confirmed', '23:30', [{ name: 'Margherita', quantity: 2, modifiers: [{ name: 'Olives' }, { name: 'Extra cheese' }], specialInstructions: 'no basil' }], [], { notes: 'Ring when ready' }),
    mk('confirmed', '00:15', [{ name: 'Margherita', quantity: 1, modifiers: [{ name: 'Extra cheese' }, { name: 'Olives' }] }], [{ name: 'Duo', slots: { pizza: 'Margherita', side: 'Fries' }, slotModifiers: { pizza: [{ name: 'Olives' }] }, slotNotes: { side: 'extra salt' } }]),
    mk('collected', null, [{ name: 'Fries', quantity: '2' }], [], { placed_at: '2026-12-04T22:30:00Z' }),
    mk('pending', '23:30', [{ name: 'Margherita', quantity: 5 }], []),
    mk('cancelled', '23:30', [{ name: 'Margherita', quantity: 9 }], []),
    mk('rejected', '23:30', [{ name: 'Fries', quantity: 9 }], []),
  ]
  const pStart = Date.UTC(2026, 11, 4, 22)
  const p = PR.buildPrep(nightM, prepOrders, { startMs: pStart, withNotes: true })
  t('slots in the market\'s own order — 23:30, then 00:15 (past midnight), then ASAP last', J(p.slots.map(s => s.slot)) === J(['23:30', '00:15', null]), p.slots.map(s => s.slot))
  const mg = p.dishes.find(d => d.dish === 'Margherita')
  t('per dish: the total and each option combination (sorted set) — deal dishes counted with their slot\'s options',
    mg.total === 4 && J(mg.combos) === J([{ options: ['Extra cheese', 'Olives'], count: 3 }, { options: ['Olives'], count: 1 }]) && J(mg.options) === J({ Olives: 4, 'Extra cheese': 3 }), mg)
  t('totals: dishes and options across slots; cancelled and rejected never count', p.units === 7 && J(p.dishes.map(d => [d.dish, d.total])) === J([['Margherita', 4], ['Fries', 3]]) && J(p.options) === J({ Olives: 4, 'Extra cheese': 3 }), { units: p.units, dishes: p.dishes.map(d => [d.dish, d.total]) })
  t('pending apart (Dominic): 1 order, 5 units, its own slots — not in the prep totals', p.counts.pending === 1 && p.pending.units === 5 && p.pending.slots[0].slot === '23:30' && p.counts.counted === 3, p.pending)
  t('ASAP orders counted; ahead / atMarket by the start (the walk-up at 22:30 is atMarket)', p.counts.asap === 1 && p.counts.ahead === 2 && p.counts.atMarket === 1 && p.dishes.find(d => d.dish === 'Fries').atMarket === 2 && p.dishes.find(d => d.dish === 'Fries').ahead === 1)
  t('notes for owners and managers: line notes, deal slot notes and the order\'s note (pending included), with their slot and dish',
    J(p.notes.map(n => [n.kind, n.slot, n.dish, n.note])) === J([['line', '23:30', 'Margherita', 'no basil'], ['order', '23:30', null, 'Ring when ready'], ['line', '00:15', 'Fries', 'extra salt']]), p.notes)
  const ps = PR.buildPrep(nightM, prepOrders, { startMs: pStart, withNotes: false })
  t('for staff: notes null and no customer text anywhere in the summary', ps.notes === null && !/no basil|Ring when|extra salt/.test(J(ps)) && ps.units === p.units)

  // ══ 4 ══
  head('4 · forecast.ts — the arithmetic, the levels, renames, sold-outs')
  const line = (key, qty, placedMs, options = [], dish = key) => ({ key, dish, qty, options, placedMs })
  const hm = (id, date, startMs, ls, extra = {}) => ({ id, date, weekday: MK.weekdayOf(date), place: 'place:p1', isPrivate: false, startMs, endMs: startMs + 3 * H, openedMs: null, lines: ls, soldOut: {}, ...extra })
  // Three comparison markets: totals 10, 20, 30; half of each ordered by 24 h before.
  const s0 = Date.UTC(2026, 0, 9, 17)
  const hand = [10, 20, 30].map((T, i) => hm(`h${i}`, `2026-01-${String(9 + 7 * i).padStart(2, '0')}`, s0 + i * 7 * D, [line('id:a', T / 2, s0 + i * 7 * D - 30 * H), line('id:a', T / 2, s0 + i * 7 * D + H)]))
  const tStart = s0 + 21 * D
  const f1 = FC.forecastMarket({ id: 'm', date: '2026-01-30', weekday: 5, place: 'place:p1', startMs: tStart, lines: [line('id:a', 8, tStart - 40 * H)] }, hand, { nowMs: tStart - 24 * H })
  // ⚠️ RE-PINNED (forecast-4, 30 November 2026): the range is now calibrated (lib/forecast/forecast.ts RangeModel; docs/forecast-4-report.md).
  t('BY HAND: Eᵣ = 8 × Tᵣ / Pᵣ = 16, 16, 16; w = median(Pᵣ/Tᵣ) = 0.5; E = 0.5 × 16 + 0.5 × median(10, 20, 30) = 18 (unchanged by forecast-4)',
    f1.status === 'ok' && f1.level === 'place' && f1.expected === 18 && f1.usuallyAheadShare === 0.5 && f1.aheadNow === 8 && f1.hoursBefore === 24, f1)
  // ⚠️ RE-PINNED (forecast-5, 30 November 2026; Dominic): the few-market factor is 1.80 (Gusto's own choice), was 1.15.
  t('BY HAND, THE RANGE (forecast-4; factor 1.80 since forecast-5): Bᵣ = 0.5 × 16 + 0.5 × Tᵣ = 13, 18, 23; spread = 20th–80th percentile width = 21 − 15 = 6; 3 markets (< 5) → half = 2.05 × 6 / 2 × 1.80 = 11.07; 18 ± 11.07 → 8 (the 8 already ahead) – 29',
    f1.spread === 6 && f1.low === 8 && f1.high === 29 && FC.RANGE_MULTIPLIER === 2.05 && FC.RANGE_SMALL_FACTOR === 1.8, { spread: f1.spread, low: f1.low, high: f1.high })
  const f1old = FC.forecastMarket({ id: 'm', date: '2026-01-30', weekday: 5, place: 'place:p1', startMs: tStart, lines: [line('id:a', 8, tStart - 40 * H)] }, hand, { nowMs: tStart - 24 * H, range: 'forecast3' })
  t('forecast-3\'s range is kept only for the back-test\'s before / after: 16–16 widened to 18, the same point estimate', f1old.low === 16 && f1old.high === 18 && f1old.expected === 18)
  const K = { multiplier: FC.RANGE_MULTIPLIER, smallFactor: FC.RANGE_SMALL_FACTOR }
  const big = FC.rangeBounds(18, 6, 5, 2, K), small = FC.rangeBounds(18, 6, 4, 2, K), floor = FC.rangeBounds(18, 30, 8, 8, K)
  t('rangeBounds: fewer than 5 comparison markets → wider (× 1.80, forecast-5); the low never under the units already ordered ahead', small[1] - small[0] > big[1] - big[0] && Math.abs((small[1] - 18) / (big[1] - 18) - 1.8) < 1e-9 && floor[0] === 8, { big, small, floor })
  t('per dish: expected = max(ahead now, E × share); the markets used are counted with their dates only', f1.dishes[0].expected === 18 && f1.dishes[0].aheadNow === 8 && J(f1.marketsUsed) === J({ count: 3, dates: ['2026-01-23', '2026-01-16', '2026-01-09'] }))
  const fewer = FC.forecastMarket({ id: 'm', date: '2026-01-30', weekday: 5, place: 'place:p1', startMs: tStart, lines: [] }, hand.slice(0, 2), { nowMs: tStart - 24 * H })
  t('fewer than 3 comparison markets → "not enough history", prep only (no numbers)', fewer.status === 'not_enough_history' && fewer.expected === null && fewer.level === null)
  t('no start time → no forecast', FC.forecastMarket({ id: 'm', date: '2026-01-30', weekday: 5, place: null, startMs: null, lines: [] }, hand, { nowMs: tStart }).status === 'no_start')
  const priv = [...hand, hm('p', '2026-01-28', tStart - 2 * D, [line('id:a', 500, tStart - 3 * D)], { isPrivate: true })]
  t('a private event is never a comparison market', FC.forecastMarket({ id: 'm', date: '2026-01-30', weekday: 5, place: 'place:p1', startMs: tStart, lines: [line('id:a', 8, tStart - 40 * H)] }, priv, { nowMs: tStart - 24 * H }).expected === 18)
  const late = hand.map((h, i) => (i === 2 ? { ...h, openedMs: h.startMs - 2 * H } : h))
  const fl = FC.forecastMarket({ id: 'm', date: '2026-01-30', weekday: 5, place: 'place:p1', startMs: tStart, lines: [line('id:a', 8, tStart - 40 * H)] }, late, { nowMs: tStart - 24 * H })
  t('a LATE CONFIRM (opened 2 h before its start) has no pace at 24 h: its Eᵣ is its total (30), w = median(0.5, 0.5) of the other two; E = 0.5 × median(16, 16, 30) + 0.5 × 20 = 18; Bᵣ 13, 18, 30 → spread 10.2 → half 2.05 × 5.1 × 1.80 = 18.8 → 8 (the ahead floor) – 37; warned', fl.warnings.some(w => w.code === 'late_confirm' && w.markets === 1) && fl.expected === 18 && fl.usuallyAheadShare === 0.5 && fl.spread === 10.2 && fl.low === 8 && fl.high === 37, fl)
  const so = hand.map((h, i) => (i === 0 ? { ...h, soldOut: { 'id:a': { atMs: h.startMs + 30 * 60_000 } } } : i === 1 ? { ...h, soldOut: { 'id:a': { atMs: null } } } : h))
  const fs1 = FC.forecastMarket({ id: 'm', date: '2026-01-30', weekday: 5, place: 'place:p1', startMs: tStart, lines: [] }, so, { nowMs: tStart - 24 * H })
  t('SOLD OUT: sold out 30 min into a 3 h market → × 6, capped at × 2 (10 → 20); without a logged time the last order is the guess (20 → 40 at 1 h in = × 3, capped × 2), marked; nothing ahead yet, so E = (1 − w) × median(20, 40, 30) with w = median(5/20, 10/40, 15/30) = 0.25 → 22.5 → 23',
    fs1.warnings.some(w => w.code === 'sold_out_raised' && w.dishes === 2 && w.guessed === 1) && fs1.dishes[0].soldOutRaised === true && fs1.usuallyAheadShare === 0.25 && fs1.expected === 23, fs1)
  // Levels and the last 8.
  const mkH = (n, f) => Array.from({ length: n }, (_, i) => f(i))
  const pool = [
    ...mkH(10, i => hm(`P${i}`, `2026-02-${String(1 + i).padStart(2, '0')}`, Date.UTC(2026, 1, 1 + i, 17), [line('id:a', 10, Date.UTC(2026, 1, 1 + i, 10))], { place: 'place:p1' })),
    ...mkH(4, i => hm(`W${i}`, `2026-01-${String(6 + 7 * i).padStart(2, '0')}`, Date.UTC(2026, 0, 6 + 7 * i, 17), [line('id:a', 10, Date.UTC(2026, 0, 6 + 7 * i, 10))], { place: 'place:other' })),
  ]
  const tgt = (place, date) => ({ id: 'x', date, weekday: MK.weekdayOf(date), place, startMs: Date.UTC(2026, 2, 3, 17), lines: [] })
  const cmPlace = FC.comparisonMarkets(tgt('place:p1', '2026-03-03'), pool), cmWd = FC.comparisonMarkets(tgt('place:new', '2026-03-03'), pool), cmAll = FC.comparisonMarkets(tgt('place:new', '2026-03-05'), pool.slice(0, 2).concat(pool.slice(10, 12)))
  t('levels: the same place if ≥ 3 (the most recent 8 of its 10); else the same weekday (≥ 3); else all', cmPlace.level === 'place' && cmPlace.markets.length === 8 && cmPlace.markets[0].id === 'P9'
    && cmWd.level === 'weekday' && cmWd.markets.every(m => m.weekday === 2) && cmAll.level === 'all' && cmAll.markets.length === 4, { cmPlace: cmPlace.markets.map(m => m.id), cmWd: cmWd.level, cmAll: cmAll.level })
  // Renames.
  const resolve = FC.dishResolver([{ id: 'd2', name: 'Pepperoni', is_active: true }, { id: 'd9', name: 'Old one', is_active: false }, { id: 'd1', name: 'Margherita', is_active: true }, { id: 'd1x', name: 'Margherita', is_active: false }],
    [{ id: 'd2', oldName: 'Pepperoni Classic', newName: 'Pepperoni', atMs: Date.UTC(2026, 1, 15) }])
  t('RENAMES: "Pepperoni Classic" before its rename joins dish d2 (shown as "Pepperoni"); an active dish wins a shared name; an inactive dish still matches; an unknown name stays its own',
    J(resolve('Pepperoni Classic', Date.UTC(2026, 1, 1))) === J({ key: 'id:d2', dish: 'Pepperoni', matched: true }) && resolve('Margherita', 0).key === 'id:d1' && resolve('Old one', 0).key === 'id:d9'
    && J(resolve('Mystery special', 0)) === J({ key: 'name:Mystery special', dish: 'Mystery special', matched: false }) && resolve('Pepperoni', Date.UTC(2026, 2, 1)).key === 'id:d2')

  // ══ 5 ══
  head('5 · a made-up 20-market history and the back-test')
  // The made-up history lives in scripts/_forecast-madeup.cjs (forecast-4): the calibration uses exactly the same markets.
  const hist = require('./_forecast-madeup.cjs').madeUpHistory(MK, FC)
  t('the made-up history: 20 public markets (8 at A on Fridays, 7 at B on Tuesdays, 5 at C) + 1 private; a rename, two sold-outs (one guessed), a late confirm, an unmatched name',
    hist.length === 21 && hist.filter(h => h.place === 'place:A' && !h.isPrivate).length === 8 && hist.filter(h => h.place === 'place:B').length === 7 && hist.filter(h => h.place === 'name:fair|').length === 5)
  const last = hist.filter(h => !h.isPrivate).sort((a, b) => b.startMs - a.startMs)[0]
  const fA = FC.forecastMarket({ id: 'next', date: '2026-03-27', weekday: 5, place: 'place:A', startMs: Date.UTC(2026, 2, 27, 17), lines: [line('id:d1', 6, Date.UTC(2026, 2, 26, 12))] }, hist, { nowMs: Date.UTC(2026, 2, 26, 17) })
  t('a market at A, 24 h ahead: the place level, 8 markets, a range around E, per-dish expectations ≥ the ahead units; the private event left out; the rename joined (no "Pepperoni Classic" line)',
    fA.level === 'place' && fA.marketsUsed.count === 8 && fA.low <= fA.expected && fA.expected <= fA.high && fA.expected > 20 && fA.expected < 70 && fA.dishes.every(d => d.expected >= d.aheadNow)
    && !fA.dishes.some(d => d.dish === 'Pepperoni Classic') && fA.dishes.some(d => d.dish === 'Pepperoni'), fA)
  const fM = FC.forecastMarket({ id: 'n2', date: '2026-02-20', weekday: 5, place: 'place:A', startMs: Date.UTC(2026, 1, 20, 17), lines: [] }, hist.filter(h => h.startMs < Date.UTC(2026, 1, 20)), { nowMs: Date.UTC(2026, 1, 19, 17), level: 'all' })
  t('warnings name the sold-out raise, the guess, the late confirm and the unmatched name (counts only)', ['sold_out_raised', 'names_not_matched'].every(c => fM.warnings.some(w => w.code === c)) && fM.warnings.find(w => w.code === 'names_not_matched').units >= 1, fM.warnings)
  void last
  const bt = BT.backtest(hist, { leads: [72, 24, 3, 0] })
  console.log('\n  back-test on the made-up history (error figures only):')
  console.log('    lead  level        n   MAE   MAPE%  WAPE%  bias  in-range%')
  for (const r of bt) console.log(`    ${String(r.lead).padStart(3)}h  ${r.level.padEnd(11)} ${String(r.n).padStart(2)}  ${String(r.mae ?? '—').padStart(5)}  ${String(r.mape ?? '—').padStart(5)}  ${String(r.wape ?? '—').padStart(5)}  ${String(r.bias ?? '—').padStart(5)}  ${String(r.inRange ?? '—').padStart(5)}`)
  fs.mkdirSync(path.join(REPO, 'docs/forecast-3'), { recursive: true })
  fs.writeFileSync(path.join(REPO, 'docs/forecast-3/backtest-madeup.json'), J(bt, null, 2) + '\n')
  const row = (lead, level) => bt.find(r => r.lead === lead && r.level === level)
  t('the back-test runs every lead and level; the forecast beats "ahead only" (what the prep alone shows) at 24 h and 3 h', bt.length === 20 && row(24, 'auto').n >= 15 && row(24, 'auto').mape < row(24, 'ahead_only').mape && row(3, 'auto').mape < row(3, 'ahead_only').mape, bt)
  t('the place level is the most accurate on this history (it was built with a place effect)', row(24, 'place').mape <= row(24, 'all').mape, { place: row(24, 'place'), all: row(24, 'all') })
  // ── forecast-4: the range's calibration (docs/forecast-4/calibration.json, written by scripts/forecast-3-proofs.cjs --calibrate) ──
  const CAL = JSON.parse(read('docs/forecast-4/calibration.json'))
  t('the constants come from the calibration: the multiplier is its minimax choice (2.05, forecast-4); the few-market factor is GUSTO\'S OWN choice (1.80 — Dominic, forecast-5), not the minimax 1.15',
    FC.RANGE_MULTIPLIER === CAL.chosen.multiplier && FC.RANGE_SMALL_FACTOR === CAL.alone.gusto.smallFactor && CAL.alone.gusto.smallFactor === 1.8 && CAL.chosen.smallFactor === 1.15 && CAL.target === 0.75, { chosen: CAL.chosen, gusto: CAL.alone.gusto })
  const madeRecs = BT.calibrationRecords('madeUp', hist, [72, 24, 3])
  const madeCal = BT.calibrateRange(madeRecs)
  t('…the file is current: the made-up history\'s own choice, recomputed now, is the one recorded (2.00 / 1.10), from the same 27 + 24 forecasts',
    madeCal.multiplier === CAL.alone.madeUp.multiplier && madeCal.smallFactor === CAL.alone.madeUp.smallFactor && madeCal.records.madeUp.large === CAL.records.madeUp.large && madeCal.records.madeUp.small === CAL.records.madeUp.small, { madeCal, rec: CAL.alone.madeUp })
  const CMP = JSON.parse(read('docs/forecast-5/range-compare.json'))   // forecast-5: written by scripts/forecast-3-proofs.cjs --range-compare
  const sz = (big, m) => Math.round(BT.scoreRange(madeRecs.filter(r => (r.markets >= 5) === big), m).inRange * 100)
  const f4m = { multiplier: 2.05, smallFactor: 1.15 }, f5m = { multiplier: FC.RANGE_MULTIPLIER, smallFactor: FC.RANGE_SMALL_FACTOR }
  t('…and the made-up history\'s in-range under forecast-4\'s numbers is forecast-4\'s recorded one, and under today\'s the one forecast-5 recorded (≥ 5 markets and < 5)',
    sz(true, f4m) === CAL.bySampleSize.madeUp_atLeast5.inRange && sz(false, f4m) === CAL.bySampleSize.madeUp_under5.inRange
    && sz(true, f5m) === CMP.bySampleSize.madeUp_atLeast5.forecast5.inRange && sz(false, f5m) === CMP.bySampleSize.madeUp_under5.forecast5.inRange && J(CMP.constants) === J(f5m), { f4: [sz(true, f4m), sz(false, f4m)], f5: [sz(true, f5m), sz(false, f5m)] })
  t('…Gusto and the made-up history agree on the multiplier on their own (2.05 / 2.00); the choice is minimax over both, so neither decides alone',
    Math.abs(CAL.alone.gusto.multiplier - CAL.alone.madeUp.multiplier) <= 0.1 && CAL.chosen.multiplier >= Math.min(CAL.alone.gusto.multiplier, CAL.alone.madeUp.multiplier) && CAL.chosen.smallFactor >= Math.min(CAL.alone.gusto.smallFactor, CAL.alone.madeUp.smallFactor) && CAL.chosen.smallFactor <= Math.max(CAL.alone.gusto.smallFactor, CAL.alone.madeUp.smallFactor))
  const btNow = BT.backtest(hist, { leads: [72, 24, 3], levels: ['auto'] }), btOld = BT.backtest(hist, { leads: [72, 24, 3], levels: ['auto'], range: 'forecast3' })
  t('the made-up back-test now: in range 65–90 % at every lead where forecast-3\'s range caught 29–59 %; the point estimate (MAE) unchanged; the figures forecast-5 recorded',
    btNow.every(r => r.inRange >= 65 && r.inRange <= 90) && btNow.every((r, k) => r.mae === btOld[k].mae && r.n === btOld[k].n)
    && J(btNow.map(r => [r.inRange, r.width])) === J(CMP.byDatasetAndLead.madeUp.map(r => [r.forecast5.inRange, r.forecast5.width])), { now: btNow.map(r => [r.lead, r.inRange, r.width]), old: btOld.map(r => [r.lead, r.inRange, r.width]) })
  t('…and on Gusto (recorded read-only by --range-compare): the factor 1.80 brings the few-market forecasts from 67 % to about 75 %, the point estimate unchanged',
    CMP.bySampleSize.gusto_under5.forecast4.inRange === 67 && Math.abs(CMP.bySampleSize.gusto_under5.forecast5.inRange - 75) <= 5 && CMP.bySampleSize.gusto_atLeast5.forecast5.inRange === CMP.bySampleSize.gusto_atLeast5.forecast4.inRange, CMP.bySampleSize)

  // ══ 6 ══
  head('6 · get_market_outlook through the REAL app/api/manage/route.ts')
  const ACCESS = { file: 'app/api/manage/route.ts', from: /const access = await resolveTruckAccess\(req, truck\)/g, to: 'const access = globalThis.__access as any' }
  const KEY = { file: 'app/api/manage/route.ts', from: /!truckCan\(truck, await getPlanCatalog\(\), 'forecasting'\)/g, to: '(globalThis.__forecastOff === true)' }
  const R = await kit.bundle('forecast3-manage', "export { POST } from '@/app/api/manage/route'", { patches: [ACCESS, KEY], stubs: {
    '@/lib/supabase/server': 'export async function createSupabaseServerClient() { return { auth: { getUser: async () => ({ data: { user: null }, error: null }) } } }',
    '@/lib/i18n/server-locale': "export async function localeForTruck() { return 'en-GB' }\nexport async function localeForOperator() { return 'en-GB' }",
    '@/lib/truck-time': "const S = { timeZone: 'Europe/London', locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }\nexport async function truckTimeZone() { return 'Europe/London' }\nexport async function truckTimeSettings() { return S }\nexport async function countryTimeSettings() { return S }",
  } })
  const nowD = new Date()
  const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  const plusDays = n => ymd(new Date(nowD.getTime() + n * D))
  const TRUCK = 'harness-truck'
  const EV = { up: uuid(), up2: uuid(), other: uuid(), cancelled: uuid() }
  const past = [7, 14, 21, 28].map(n => ({ id: uuid(), truck_id: TRUCK, event_date: plusDays(-n), start_time: '17:00:00', end_time: '20:00:00', status: 'closed', venue_name: 'The Green', postcode: 'CB8 8PD', venue_id: null, truck_place_id: 'tp-1', is_private: false, confirmed_at: null }))
  const upcoming = { id: EV.up, truck_id: TRUCK, event_date: plusDays(1), start_time: '17:00:00', end_time: '20:00:00', status: 'confirmed', venue_name: 'The Green', postcode: 'CB8 8PD', venue_id: null, truck_place_id: 'tp-1', is_private: false, confirmed_at: new Date(nowD.getTime() - 3 * D).toISOString() }
  const ord = (event, status, items, placedOffsetH, extra = {}) => ({ order_key: uuid(), truck_id: TRUCK, event_id: event.id, status, items, deals: [], line_notes: null, slot: '17:30', notes: extra.notes ?? null, source: 'web', customer_email: 'c@x.test',
    placed_at: new Date(Date.parse(`${event.event_date}T17:00:00Z`) + placedOffsetH * H).toISOString(), created_at: new Date().toISOString() })
  const orders = []
  for (const pm of past) { for (let i = 0; i < 6; i++) orders.push(ord(pm, 'collected', [{ name: 'Margherita', quantity: 2, modifiers: [{ name: 'Olives' }] }], i < 3 ? -48 : 1)) }
  orders.push(ord(upcoming, 'confirmed', [{ name: 'Margherita', quantity: 3, specialInstructions: 'allergy: nuts' }], -48, { notes: 'Call on arrival' }))
  orders.push(ord(upcoming, 'pending', [{ name: 'Margherita', quantity: 1 }], -47))
  const world = () => applyingDb({
    trucks: [{ id: TRUCK, name: 'Harness Kitchen', dashboard_token: 'tok', operator_id: 'op-1', country: 'GB', feature_overrides: {}, preorder_open_rule: 'on_confirm', preorders_enabled: false }],
    operators: [], truck_events: [...past, upcoming, { ...upcoming, id: EV.up2, event_date: plusDays(40) }, { ...upcoming, id: EV.other, truck_id: 'other-truck' }, { ...upcoming, id: EV.cancelled, status: 'cancelled' }],
    orders, menu_items_db: [{ id: 'd1', truck_id: TRUCK, name: 'Margherita', is_active: true }], forecast_change_log: [], event_item_stock: [],
    event_weather: [{ event_id: EV.up, truck_id: TRUCK, provider: 'met_norway', kind: 'day_before', run_slot: 'evening', status: 'ok', fetched_at: '2026-11-30T18:00:05Z', window_start: null, window_end: null,
      temp_min_c: '6.1', temp_mean_c: '7.0', temp_max_c: '8.2', precip_mm: '0.4', precip_chance_max: null, wind_ms_max: '4.1', wind_kph_max: '14.8', cloud_pct_mean: '72.0', symbol_code: 'cloudy' }],
    event_notes: [{ id: uuid(), truck_id: TRUCK, event_id: EV.up, tag: 'nearby_event', body: 'School fair next door', language: 'en-GB', author_role: 'owner', created_at: '2026-11-29T10:00:00Z', updated_at: '2026-11-29T10:00:00Z', deleted_at: null }],
  })
  const call = async (role, payload) => {
    globalThis.__access = { ok: true, role, userId: 'u-' + role, operatorId: null, via: 'harness' }
    const res = await kit.quietAsync(() => R.POST(new Request('http://127.0.0.1/api/manage', { method: 'POST', headers: { 'content-type': 'application/json' }, body: J({ token: 'tok', action: 'get_market_outlook', ...payload }) })))
    return { status: res.status, body: await res.json().catch(() => null) }
  }
  let db = world(); globalThis.__harnessDb = db
  const ow = await call('owner', {})
  const m0 = ow.body?.markets?.[0]
  t('owner, no arguments: the upcoming market within 7 days (not the one in 40 days, not another truck\'s, not a cancelled one)', ow.status === 200 && ow.body.markets.length === 1 && m0.event.id === EV.up && J(ow.body.withheld) === '[]' && ow.body.forecastOff === false, ow)
  if (!m0) { console.log('  (stopping: no market)'); process.exit(1) }
  t('…its prep: 3 counted, 1 pending apart, the order and line notes', m0.prep.units === 3 && m0.prep.counts.pending === 1 && m0.prep.pending.units === 1 && J(m0.prep.notes.map(n => n.note)) === J(['allergy: nuts', 'Call on arrival']))
  // ⚠️ RE-PINNED (reports-layout-1, 26 Dec 2026): the panel left the dashboard — its logic moved to Manage › Reports › Forecasts
  //    (components/manage/reports/ReportsForecasts.tsx, the agreed screen now); the old dashboard path is kept for an older tree.
  const AGREED_SCREENS = [path.join('dashboard', 'NextMarketPanel.tsx'), path.join('manage', 'reports', 'ReportsForecasts.tsx')]
  // ⚠️ RE-PINNED (forecast-ui-1, 24 Dec 2026): the outlook now runs model 2 (lib/forecast/forecast2.ts, outlook.ts MODEL = 'v2'): the level is
  //    kind_place (a regular pitch at the same place), the markets are in `compared`, the ahead count in units.aheadNow, and model 2 forecasts
  //    dishes only (model 1's per-option split of past markets, Olives, is not forecast).
  t('…its forecast: the place level (4 past markets at the same truck place), 3 ahead now, Margherita expected ≥ 3 (model 2: dishes, no option split)', m0.forecast.status === 'ok' && m0.forecast.model === 'v2' && m0.forecast.level === 'kind_place' && m0.forecast.compared.length === 4 && m0.forecast.units.aheadNow === 3 && m0.forecast.dishes[0].dish === 'Margherita' && m0.forecast.dishes[0].expected >= 3, m0.forecast)
  t('…its weather (MET\'s numbers, with the credit "Weather data from MET Norway (CC BY 4.0)") and its notes', m0.weather.credit === 'Weather data from MET Norway (CC BY 4.0)' && m0.weather.readings[0].tempMeanC === 7 && m0.weather.readings[0].symbol === 'cloudy' && m0.notes.length === 1 && m0.notes[0].body === 'School fair next door')
  t('only reads: nothing written', db.writes.length === 0, db.writes)
  const mgr = await call('manager', { eventIds: [EV.up] })
  t('a manager: the same (forecast and notes)', mgr.status === 200 && mgr.body.markets[0].forecast?.status === 'ok' && mgr.body.markets[0].notes.length === 1)
  const sf = await call('staff', {})
  const s0m = sf.body?.markets?.[0]
  // ⚠️ RE-PINNED (forecast-4, Dominic 30 Nov): staff get the prep WITH the order notes, the weather and the market notes; only the forecast is withheld.
  t('STAFF (forecast-4): the prep with the order and line notes, the weather and the market notes — only the forecast withheld (withheld: ["forecast"])',
    sf.status === 200 && s0m.prep.units === 3 && s0m.forecast === null && J(s0m.prep.notes.map(n => n.note)) === J(['allergy: nuts', 'Call on arrival']) && s0m.notes.length === 1 && s0m.notes[0].body === 'School fair next door'
    && J(sf.body.withheld) === J(['forecast']) && s0m.weather.readings.length === 1, sf.body && { w: sf.body.withheld })
  t('…the same notes as list_event_notes gives staff (forecast-2), so the two agree', /'list_event_notes'/.test(read('app/api/manage/route.ts')) && !read('lib/forecast/event-notes.ts').includes("role === 'staff') return refusal(403, 'insufficient_permissions')\n  // list"))
  db = world(); globalThis.__harnessDb = db
  await call('staff', {})
  t('staff: the forecast\'s history is never read (the notes are)', !db.reads.includes('forecast_change_log') && !db.reads.includes('menu_items_db') && db.reads.includes('event_notes'), db.reads)
  // One at a time: kit.quietAsync silences the console per call, so overlapping calls would leave it silenced.
  const bad = []
  for (const pl of [{ eventIds: 'x' }, { eventIds: ['nope'] }, { days: 0 }, { days: 32 }, { days: 1.5 }, { eventIds: [EV.other] }, { eventIds: [EV.cancelled] }]) bad.push(await call('owner', pl))
  t('refusals are errorsManage codes: malformed ids or days → event_id_required (400); another truck\'s market or a cancelled one → event_not_found (404)',
    bad.slice(0, 5).every(r => r.status === 400 && r.body.code === 'event_id_required') && bad.slice(5).every(r => r.status === 404 && r.body.code === 'event_not_found' && r.body.error === 'Event not found'), bad.map(r => [r.status, r.body?.code]))
  globalThis.__forecastOff = true
  const off = await call('owner', {})
  t('the \'forecasting\' key switched off (an override): the prep still comes, the forecast is null and forecastOff says so', off.status === 200 && off.body.forecastOff === true && off.body.markets[0].forecast === null && off.body.markets[0].prep.units === 3)
  delete globalThis.__forecastOff
  const far = await call('owner', { days: 31 })
  t('days 31 reaches the market 40 days out? no — 31 days is the limit; eventIds may name it', far.body.markets.length === 1 && (await call('owner', { eventIds: [EV.up2] })).body.markets[0].event.id === EV.up2)
  delete globalThis.__harnessDb; delete globalThis.__access
  fs.writeFileSync(path.join(REPO, 'docs/forecast-3/outlook-example.json'), J({ withheld: ow.body.withheld, forecastOff: ow.body.forecastOff, markets: ow.body.markets }, null, 2) + '\n')

  // ══ 7 ══
  head('7 · notes, the key, and nothing else changed')
  const ndb = applyingDb({ truck_events: [{ id: 'e1', truck_id: TRUCK, event_date: '2026-12-02' }], event_notes: [] })
  const st1 = { truckId: TRUCK, role: 'staff', userId: 'u1', isAdmin: false, defaultLanguage: 'en-GB' }, st2 = { ...st1, userId: 'u2' }
  const a = await NT.addEventNote(ndb, st1, { eventId: '11111111-1111-4111-8111-111111111111', body: 'x' })
  ndb.T.truck_events[0].id = '11111111-1111-4111-8111-111111111111'
  const n1 = await NT.addEventNote(ndb, st1, { eventId: '11111111-1111-4111-8111-111111111111', body: 'mine' }), n2 = await NT.addEventNote(ndb, st2, { eventId: '11111111-1111-4111-8111-111111111111', body: 'theirs' })
  const dOther = await NT.deleteEventNote(ndb, st1, { noteId: n2.note.id }), dOwn = await NT.deleteEventNote(ndb, st1, { noteId: n1.note.id })
  t('notes (Dominic, 30 Nov): staff soft-delete their OWN note; another person\'s → insufficient_permissions', !a.ok && dOwn.ok && ndb.T.event_notes.find(n => n.id === n1.note.id).deleted_at && !dOther.ok && dOther.code === 'insufficient_permissions' && !ndb.T.event_notes.find(n => n.id === n2.note.id).deleted_at)
  // ⚠️ RE-PINNED (forecast-ui-1, 24 Dec 2026): forecasting became Pro / Unlimited — ONE migration writes it (20261184, payg false, run after the
  //    deploy), and the pricing cards list it only as a HIDDEN added-feature bullet (lib/feature-table.ts ADDED_FEATURE_BULLETS).
  t('\'forecasting\' is in lib/features.ts FEATURES; no plan_features row is written anywhere (no migration in this work); it is in no pricing table or card list',
    L.FEATURES.includes('forecasting') && fs.readdirSync(path.join(REPO, 'supabase/migrations')).filter(f => /plan_features[^;]*'forecasting'/.test(read(`supabase/migrations/${f}`))).join() === '20261184_forecast_ui_1_plans.sql'
    && (read('lib/feature-table.ts').match(/forecasting/g) || []).length === (read('lib/feature-table.ts').match(/\{ feature: 'forecasting', hidden: true \}/g) || []).length + (read('lib/feature-table.ts').match(/\/\/[^\n]*forecasting/g) || []).length && !/forecasting/.test(read('lib/plan-offer.ts')))
  const route = read('app/api/manage/route.ts')
  t('the route: get_market_outlook in MANAGE_TAB_ACTIONS, one block handing it to lib/forecast/outlook.ts, after the access check; not in the staff-blocked list',
    // ⚠️ RE-PINNED (reviews-1, 25 Dec 2026): reviews-1 lists its three actions after get_market_outlook, so the check is "in the set", not "last in it"
    (route.match(/const MANAGE_TAB_ACTIONS: ReadonlySet<string> = new Set\(\[[\s\S]*?\n\]\)/) || [''])[0].includes("'get_market_outlook',") && (route.match(/@\/lib\/forecast\/outlook/g) || []).length === 1 && route.indexOf("action === 'get_market_outlook'") > route.indexOf('const access = await resolveTruckAccess(req, truck)', 1000)
    && !route.slice(route.indexOf('const staffBlockedActions'), route.indexOf('if (staffBlockedActions.includes')).includes('market_outlook'))
  const NOTES_OR_FC = /lib\/forecast\/|get_market_outlook/
  // ⚠️ RE-PINNED (forecast-ui-1, 24 Dec 2026): the dashboard's Next market panel is the agreed screen for the outlook; no other component.
  t('no screen, message file or order-path file uses the new code', !fs.readdirSync(path.join(REPO, 'components'), { recursive: true }).some(f => /\.(tsx?|jsx?)$/.test(String(f)) && !AGREED_SCREENS.includes(String(f)) && NOTES_OR_FC.test(read(path.join('components', String(f)))))
    && !NOTES_OR_FC.test(read('messages/en-GB.json')) && !NOTES_OR_FC.test(read('lib/stock-availability.ts') + read('lib/slot-bookings.ts') + read('app/api/orders/submit/route.ts')))

  console.log(`\n${fail ? '🔴' : '✅'} forecast-3: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
