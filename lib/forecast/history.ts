// lib/forecast/history.ts — forecast-3 (30 November 2026, docs/forecast-3-report.md). THE READS for the prep summary and the forecast:
// markets, their orders (with placed times), the menu, renames and sold-outs from forecast_change_log, weather (event_weather) and notes
// (event_notes). READ-ONLY. Every list is read in pages of 1,000 (the API's row cap) and ids in chunks of 100.
// The client is narrow on purpose (`from().select().eq().in().gte().lte().is().order().range()`): the Manage route passes the service-role
// Supabase client; scripts/forecast-3-proofs.cjs passes the same calls over a pg connection inside a rolled-back transaction.
import type { SupabaseClient } from '@supabase/supabase-js'
import { placeKey, type MarketRow } from './markets'
import type { MenuDish, Rename } from './forecast'

export type ReadDb = Pick<SupabaseClient, 'from'>
const PAGE = 1000, CHUNK = 100

export const MARKET_COLS = 'id, truck_id, event_date, start_time, end_time, status, venue_name, postcode, venue_id, truck_place_id, is_private, van_id, confirmed_at, opened_at, closed_at, regular_pitch_id'
export const ORDER_COLS = 'order_key, event_id, status, items, deals, line_notes, slot, notes, source, placed_at, created_at, customer_email'
export type OrderRow = { order_key: string; event_id: string; status: string; items: unknown; deals: unknown; line_notes: unknown; slot: string | null; notes: string | null; source: string | null; placed_at: string | null; created_at: string | null; customer_email: string | null }

type Paged = { range: (a: number, b: number) => PromiseLike<{ data: unknown; error: { message: string } | null }> }
/** Every page of a query (ordered, so pages never overlap). */
async function pages<T>(build: () => Paged): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; ; i += PAGE) {
    const { data, error } = await build().range(i, i + PAGE - 1)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < PAGE) return out
  }
}
const chunks = <T>(xs: T[]) => { const out: T[][] = []; for (let i = 0; i < xs.length; i += CHUNK) out.push(xs.slice(i, i + CHUNK)); return out }

/** The truck's markets: by ids, or dated from … to (YYYY-MM-DD, inclusive). Cancelled ones too — callers filter by status. */
export async function readMarkets(db: ReadDb, truckId: string, f: { ids?: string[]; from?: string; to?: string }): Promise<MarketRow[]> {
  if (f.ids) {
    const out: MarketRow[] = []
    for (const c of chunks(f.ids)) out.push(...await pages<MarketRow>(() => db.from('truck_events').select(MARKET_COLS).eq('truck_id', truckId).in('id', c).order('id')))
    return out
  }
  return pages<MarketRow>(() => {
    let q = db.from('truck_events').select(MARKET_COLS).eq('truck_id', truckId)
    if (f.from) q = q.gte('event_date', f.from)
    if (f.to) q = q.lte('event_date', f.to)
    return q.order('event_date').order('id')
  })
}

/** The orders of these markets with these statuses. */
export async function readOrders(db: ReadDb, truckId: string, eventIds: string[], statuses: readonly string[]): Promise<OrderRow[]> {
  const out: OrderRow[] = []
  for (const c of chunks(eventIds)) {
    out.push(...await pages<OrderRow>(() => db.from('orders').select(ORDER_COLS).eq('truck_id', truckId).in('event_id', c).in('status', [...statuses]).order('order_key')))
  }
  return out
}

export async function readMenu(db: ReadDb, truckId: string): Promise<(MenuDish & { default_stock?: number | null })[]> {
  // forecast-ui-1: + default_stock (a dish's limit when its market has none — model 2's "stock reached zero").
  return pages<MenuDish & { default_stock?: number | null }>(() => db.from('menu_items_db').select('id, name, is_active, default_stock').eq('truck_id', truckId).order('id'))
}

type LogRow = { kind: string; event_id: string | null; ref_id: string | null; ref_name: string | null; old_value: unknown; new_value: unknown; changed_at: string }
/** Dish renames (forecast_change_log kind dish_rename: old and new names as JSON strings). */
export async function readRenames(db: ReadDb, truckId: string): Promise<Rename[]> {
  const rows = await pages<LogRow>(() => db.from('forecast_change_log').select('kind, event_id, ref_id, ref_name, old_value, new_value, changed_at').eq('truck_id', truckId).eq('kind', 'dish_rename').order('changed_at'))
  return rows.filter(r => r.ref_id && typeof r.old_value === 'string' && typeof r.new_value === 'string')
    .map(r => ({ id: r.ref_id as string, oldName: r.old_value as string, newName: r.new_value as string, atMs: Date.parse(r.changed_at) }))
}

/** Dishes that sold out at these markets: for each market, dish name → the first time the log saw it become unavailable (null = sold out by
 *  event_item_stock with no logged time — the log only exists since 29 Nov 2026). Also the dish id when the log knows it. */
export async function readSoldOut(db: ReadDb, truckId: string, eventIds: string[]): Promise<Map<string, Map<string, { atMs: number | null; refId: string | null }>>> {
  return (await readStockFacts(db, truckId, eventIds)).soldOut
}

/** forecast-ui-1: model 2's stock facts per market — every logged dish_stock change (time, available, stock_count) by dish name, each dish's
 *  limit on its market row, and whether a market_pause took effect — read in the SAME pass as model 1's sold-outs (one read of the log and of
 *  event_item_stock per chunk, as before, plus the market_pause rows). */
export type StockFacts = {
  soldOut: Map<string, Map<string, { atMs: number | null; refId: string | null }>>
  events: Map<string, Map<string, { refId: string | null; atMs: number; available: boolean | null; stockCount: number | null }[]>>
  limits: Map<string, Map<string, number>>
  pauses: Map<string, number[]>
}
export async function readStockFacts(db: ReadDb, truckId: string, eventIds: string[]): Promise<StockFacts> {
  const out = new Map<string, Map<string, { atMs: number | null; refId: string | null }>>()
  const events: StockFacts['events'] = new Map(), limits: StockFacts['limits'] = new Map(), pauses: StockFacts['pauses'] = new Map()
  const put = (ev: string, name: string, atMs: number | null, refId: string | null) => {
    const m = out.get(ev) ?? new Map(); const cur = m.get(name)
    if (!cur || (atMs != null && (cur.atMs == null || atMs < cur.atMs))) m.set(name, { atMs, refId: refId ?? cur?.refId ?? null })
    out.set(ev, m)
  }
  for (const c of chunks(eventIds)) {
    const log = await pages<LogRow>(() => db.from('forecast_change_log').select('kind, event_id, ref_id, ref_name, old_value, new_value, changed_at').eq('truck_id', truckId).eq('kind', 'dish_stock').in('event_id', c).order('changed_at'))
    for (const r of log) {
      const nv = r.new_value as { available?: unknown; stock_count?: unknown } | null
      if (r.event_id && r.ref_name && nv && nv.available === false) put(r.event_id, r.ref_name, Date.parse(r.changed_at), r.ref_id)
      if (r.event_id && r.ref_name) {
        const m = events.get(r.event_id) ?? new Map(); const list = m.get(r.ref_name) ?? []
        // A deleted row (new_value NULL) says nothing: the dish is back to "available, no limit".
        list.push({ refId: r.ref_id, atMs: Date.parse(r.changed_at), available: nv ? (typeof nv.available === 'boolean' ? nv.available : null) : true,
          stockCount: nv && typeof nv.stock_count === 'number' ? nv.stock_count : null })
        m.set(r.ref_name, list); events.set(r.event_id, m)
      }
    }
    const stock = await pages<{ event_id: string; item_name: string; available: boolean | null; stock_count?: number | null }>(() => db.from('event_item_stock').select('event_id, item_name, available, stock_count').eq('truck_id', truckId).in('event_id', c).order('item_name'))
    for (const s of stock) {
      if (s.available === false && !out.get(s.event_id)?.has(s.item_name)) put(s.event_id, s.item_name, null, null)
      if (typeof s.stock_count === 'number') { const m = limits.get(s.event_id) ?? new Map(); m.set(s.item_name, s.stock_count); limits.set(s.event_id, m) }
    }
    const pz = await pages<LogRow>(() => db.from('forecast_change_log').select('kind, event_id, ref_id, ref_name, old_value, new_value, changed_at').eq('truck_id', truckId).eq('kind', 'market_pause').in('event_id', c).order('changed_at'))
    for (const r of pz) {
      const nv = r.new_value as { paused_until?: unknown; online_paused_until?: unknown } | null
      if (r.event_id && nv && (nv.paused_until != null || nv.online_paused_until != null)) pauses.set(r.event_id, [...(pauses.get(r.event_id) ?? []), Date.parse(r.changed_at)])
    }
  }
  return { soldOut: out, events, limits, pauses }
}

export type WeatherRow = { event_id: string; kind: string | null; run_slot: string | null; status: string; fetched_at: string | null; window_start: string | null; window_end: string | null
  temp_min_c: number | null; temp_mean_c: number | null; temp_max_c: number | null; precip_mm: number | null; precip_chance_max: number | null; wind_ms_max: number | null
  wind_kph_max: number | null; cloud_pct_mean: number | null; symbol_code: string | null }
export async function readWeather(db: ReadDb, truckId: string, eventIds: string[]): Promise<WeatherRow[]> {
  const out: WeatherRow[] = []
  for (const c of chunks(eventIds)) out.push(...await pages<WeatherRow>(() => db.from('event_weather')
    .select('event_id, kind, run_slot, status, fetched_at, window_start, window_end, temp_min_c, temp_mean_c, temp_max_c, precip_mm, precip_chance_max, wind_ms_max, wind_kph_max, cloud_pct_mean, symbol_code')
    .eq('truck_id', truckId).eq('provider', 'met_norway').in('event_id', c).order('fetched_at').order('event_id')))
  return out
}

export type NoteRow = { id: string; event_id: string; tag: string | null; body: string; language: string | null; author_role: string | null; created_at: string; updated_at: string }
export async function readNotes(db: ReadDb, truckId: string, eventIds: string[]): Promise<NoteRow[]> {
  const out: NoteRow[] = []
  for (const c of chunks(eventIds)) out.push(...await pages<NoteRow>(() => db.from('event_notes').select('id, event_id, tag, body, language, author_role, created_at, updated_at')
    .eq('truck_id', truckId).in('event_id', c).is('deleted_at', null).order('created_at').order('id')))
  return out
}

/** forecast-ui-1: the truck's latest forecasts with their actuals (public.forecast_snapshots, written by /api/cron/forecast-snapshots), newest
 *  first, at most 50 read — each with its market's date, venue and place key. Model 2's rows only carry `orders_*`; rows without an actual yet
 *  are left out. */
export type SnapshotOut = { eventId: string; date: string; venue: string | null; place: string | null; expected: number; low: number; high: number; actual: number }
export async function readSnapshots(db: ReadDb, truckId: string): Promise<SnapshotOut[]> {
  type Row = { event_id: string; status: string; orders_expected: number | null; orders_low: number | null; orders_high: number | null; actual_orders: number | null }
  const { data, error } = await db.from('forecast_snapshots').select('event_id, status, orders_expected, orders_low, orders_high, actual_orders')
    .eq('truck_id', truckId).order('as_of', { ascending: false }).range(0, 49)
  if (error) throw new Error(error.message)
  const rows = ((data ?? []) as Row[]).filter(r => r.status === 'ok' && r.actual_orders != null && r.orders_expected != null && r.orders_low != null && r.orders_high != null)
  if (!rows.length) return []
  const markets = new Map((await readMarkets(db, truckId, { ids: rows.map(r => r.event_id) })).map(m => [m.id, m]))
  return rows.filter(r => markets.has(r.event_id)).map(r => {
    const m = markets.get(r.event_id) as MarketRow
    return { eventId: r.event_id, date: m.event_date, venue: m.venue_name, place: placeKey(m), expected: r.orders_expected as number, low: r.orders_low as number, high: r.orders_high as number, actual: r.actual_orders as number }
  })
}
