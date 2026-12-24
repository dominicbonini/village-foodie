// lib/forecast/snapshots.ts — forecast-ui-1 (24 December 2026, docs/forecast-ui-1-report.md). ACCURACY, AUTOMATIC: the cron route
// /api/cron/forecast-snapshots (every 15 minutes, vercel.json) calls these two steps. Nothing changes for a truck; nothing is asked of anyone.
//   1. takeSnapshots — every public market that STARTED in the last 6 hours and has no snapshot yet gets one row in forecast_snapshots: the
//      forecast as it stood AT ITS START (nowMs = the start, so only orders placed before it count and a late run changes nothing), with its
//      kind, level, history label, per-dish figures and the public holiday. Every trading truck's markets, whatever its plan (recording only;
//      the screen still follows 'forecasting'); demo trucks and private markets are skipped.
//   2. fillActuals — every snapshot without an actual whose market ended (its end, else its close) at least 30 minutes ago, within 7 days:
//      the actual counted orders and per-dish units (dish keys as the forecast keys them) are stored on the row.
// public.forecast_accuracy (a view) keeps MAE, bias, range coverage and width per truck and per market kind from these rows.
// Light by design: a run with nothing to do is two small selects; each market's history is one paged read of that truck's past markets.
import { isDemoIdentifier } from '@/lib/demo'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadHistory, keyed, MODEL, type OutlookTruck } from './outlook'
import { forecastMarket2 } from './forecast2'
import { forecastMarket } from './forecast'
import { marketStart, marketEnd, placeKey, weekdayOf, COUNTED_STATUSES, type MarketRow } from './markets'
import { readOrders, MARKET_COLS, type ReadDb } from './history'
import { publicHoliday, holidayCovered } from './holidays'
import { addDaysYmd } from '@/lib/time-utils'
import { truckTimeZone } from '@/lib/truck-time'

const HISTORY_DAYS = 400
export const SNAPSHOT_WINDOW_HOURS = 6, ACTUAL_AFTER_MIN = 30, ACTUAL_WITHIN_DAYS = 7
const TRUCK_COLS = 'id, slug, country, timezone, preorder_open_rule'

type TruckRow = OutlookTruck & { slug?: string | null; timezone?: string | null }
// A demo truck (its id or slug starts demo-, lib/demo.ts): never recorded.
const isDemo = (t: TruckRow) => isDemoIdentifier(t.id) || isDemoIdentifier(t.slug)

/** Step 1. Returns counts only. */
export async function takeSnapshots(db: SupabaseClient, now: Date = new Date()): Promise<{ markets: number; written: number; skipped: number; failed: number }> {
  const nowMs = now.getTime()
  const from = addDaysYmd(now.toISOString().slice(0, 10), -2), to = addDaysYmd(now.toISOString().slice(0, 10), 1)
  const { data: evs, error } = await db.from('truck_events').select(MARKET_COLS).gte('event_date', from).lte('event_date', to).in('status', ['confirmed', 'open', 'closed'])
  if (error) throw new Error(error.message)
  const candidates = ((evs ?? []) as MarketRow[]).filter(e => !e.is_private && e.start_time)
  if (!candidates.length) return { markets: 0, written: 0, skipped: 0, failed: 0 }
  const { data: done } = await db.from('forecast_snapshots').select('event_id').in('event_id', candidates.map(e => e.id))
  const have = new Set(((done ?? []) as { event_id: string }[]).map(r => r.event_id))
  const todo = candidates.filter(e => !have.has(e.id))
  if (!todo.length) return { markets: 0, written: 0, skipped: 0, failed: 0 }
  const { data: trucks } = await db.from('trucks').select(TRUCK_COLS).in('id', [...new Set(todo.map(e => e.truck_id))])
  const byId = new Map(((trucks ?? []) as TruckRow[]).map(t => [t.id, t]))
  let markets = 0, written = 0, skipped = 0, failed = 0
  for (const m of todo) {
    const truck = byId.get(m.truck_id)
    if (!truck || isDemo(truck)) { skipped++; continue }
    const tz = await truckTimeZone(truck as unknown as Parameters<typeof truckTimeZone>[0])
    const startMs = marketStart(m, tz)
    if (startMs == null || startMs > nowMs || startMs < nowMs - SNAPSHOT_WINDOW_HOURS * 3_600_000) continue
    markets++
    try {
      const row = await snapshotRow(db, truck, tz, m, startMs)
      const { error: insErr } = await db.from('forecast_snapshots').upsert(row, { onConflict: 'event_id', ignoreDuplicates: true })
      if (insErr) throw new Error(insErr.message)
      written++
    } catch (e) {
      failed++
      console.error(`[forecast-snapshots] ${m.id}:`, e instanceof Error ? e.message : e)
    }
  }
  return { markets, written, skipped, failed }
}

/** The row for one market, the forecast standing at its start. Exported for the harness. */
export async function snapshotRow(db: ReadDb, truck: OutlookTruck, tz: string, m: MarketRow, startMs: number): Promise<Record<string, unknown>> {
  const at = new Date(startMs)
  const h = await loadHistory(db, truck, tz, at, addDaysYmd(m.event_date, -HISTORY_DAYS), m.event_date)
  const counted = await readOrders(db, truck.id, [m.id], COUNTED_STATUSES)
  const target = { id: m.id, date: m.event_date, weekday: weekdayOf(m.event_date), place: placeKey(m), startMs, lines: keyed(counted, h.resolve) }
  const base = { truck_id: truck.id, event_id: m.id, as_of: at.toISOString(), holiday: publicHoliday(truck.country, m.event_date), holiday_known: holidayCovered(truck.country, m.event_date) }
  if (MODEL === 'v2') {
    const f = forecastMarket2({ ...target, pitchId: m.regular_pitch_id ?? null, endMs: marketEnd(m, tz) }, h.history.filter(x => x.id !== m.id), { nowMs: startMs, removed: h.removed })
    return { ...base, model: 'v2', status: f.status, market_kind: f.kind, level: f.level, history_label: f.historyLabel, markets_used: f.compared.length,
      orders_ahead: f.orders.aheadNow, orders_expected: f.orders.expected, orders_low: f.orders.low, orders_high: f.orders.high,
      dishes: f.dishes.map(d => ({ key: d.key, dish: d.dish, ahead: d.aheadNow, expected: d.expected, low: d.low, high: d.high })) }
  }
  const f = forecastMarket(target, h.history.filter(x => x.id !== m.id), { nowMs: startMs })
  return { ...base, model: 'v1', status: f.status, market_kind: null, level: f.level, history_label: null, markets_used: f.marketsUsed.count,
    orders_ahead: null, orders_expected: null, orders_low: null, orders_high: null,
    dishes: f.dishes.map(d => ({ key: d.key, dish: d.dish, ahead: d.aheadNow, expected: d.expected, low: d.low, high: d.high })) }
}

/** Step 2. Returns counts only. */
export async function fillActuals(db: SupabaseClient, now: Date = new Date()): Promise<{ awaiting: number; filled: number; failed: number }> {
  const since = new Date(now.getTime() - ACTUAL_WITHIN_DAYS * 86_400_000).toISOString()
  const { data, error } = await db.from('forecast_snapshots').select('id, truck_id, event_id, as_of').is('actual_at', null).gte('as_of', since).order('as_of').limit(200)
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as { id: number; truck_id: string; event_id: string; as_of: string }[]
  if (!rows.length) return { awaiting: 0, filled: 0, failed: 0 }
  const { data: evs } = await db.from('truck_events').select(MARKET_COLS).in('id', rows.map(r => r.event_id))
  const evBy = new Map(((evs ?? []) as MarketRow[]).map(e => [e.id, e]))
  const { data: trucks } = await db.from('trucks').select(TRUCK_COLS).in('id', [...new Set(rows.map(r => r.truck_id))])
  const tBy = new Map(((trucks ?? []) as TruckRow[]).map(t => [t.id, t]))
  let filled = 0, failed = 0
  for (const r of rows) {
    const m = evBy.get(r.event_id), truck = tBy.get(r.truck_id)
    if (!m || !truck) continue
    try {
      const tz = await truckTimeZone(truck as unknown as Parameters<typeof truckTimeZone>[0])
      const closed = m.closed_at ? Date.parse(m.closed_at) : NaN
      const end = marketEnd(m, tz) ?? (Number.isFinite(closed) ? closed : null)
      if (end == null || end > now.getTime() - ACTUAL_AFTER_MIN * 60_000) continue
      const actual = await actualOf(db, truck, tz, m)
      const { error: upErr } = await db.from('forecast_snapshots').update({ actual_orders: actual.orders, actual_dishes: actual.dishes, actual_at: now.toISOString() }).eq('id', r.id).is('actual_at', null)
      if (upErr) throw new Error(upErr.message)
      filled++
    } catch (e) {
      failed++
      console.error(`[forecast-snapshots] actual ${r.event_id}:`, e instanceof Error ? e.message : e)
    }
  }
  return { awaiting: rows.length, filled, failed }
}

/** What a market finally sold: counted orders, and units per dish key (renames joined as the forecast joins them). Exported for the harness. */
export async function actualOf(db: ReadDb, truck: OutlookTruck, tz: string, m: MarketRow): Promise<{ orders: number; dishes: Record<string, number> }> {
  const h = await loadHistory(db, truck, tz, new Date(), m.event_date, m.event_date)
  const counted = await readOrders(db, truck.id, [m.id], COUNTED_STATUSES)
  const dishes: Record<string, number> = {}
  for (const l of keyed(counted, h.resolve)) dishes[l.key] = (dishes[l.key] ?? 0) + l.qty
  return { orders: counted.length, dishes }
}
