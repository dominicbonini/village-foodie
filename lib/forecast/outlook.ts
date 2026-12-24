// lib/forecast/outlook.ts — forecast-3 (30 November 2026, docs/forecast-3-report.md). THE MARKET OUTLOOK behind the Manage action
// get_market_outlook { eventIds?, days? } → { markets: [{ event, prep, forecast, weather, notes }] }. No screen yet.
//   • Which markets: the ones named (the truck's own, not cancelled; at most 31), else the truck's upcoming markets (confirmed / open,
//     running past midnight included) dated within `days` (1–31, default 7) of its today.
//   • prep (lib/forecast/prep.ts): for everyone with access, ON EVERY PLAN, with the order and line notes (Dominic, 30 Nov — forecast-4;
//     forecast-3 had withheld them from staff).
//   • forecast (lib/forecast/forecast.ts): owners and managers, when the truck has 'forecasting' (lib/features.ts; no plan_features row =
//     on) — the ONLY part that follows the key. Staff never get it: `withheld: ['forecast']`.
//   • weather (event_weather, MET Norway) and notes (event_notes): returned with each market, NOT used in the arithmetic yet (Dominic,
//     30 Nov). Weather and market notes are shown to everyone with access, staff
//     included (forecast-4 — the same as list_event_notes); weather carries MET's credit.
// Refusals are errorsManage codes: a malformed request → event_id_required; a market that isn't the truck's (or is cancelled) →
// event_not_found.
// 🔴 forecast-ui-1 (24 December 2026, docs/forecast-ui-1-report.md): the forecast is MODEL 2 (lib/forecast/forecast2.ts: orders as the
//    headline, dishes in units, market kind, recency, sell-outs from the log, market length, unusual markets left out) — chosen by the
//    back-test (MODEL below; model 1 stays selectable). Each market also carries: its public holiday (offline, lib/forecast/holidays.ts —
//    shown, not used), the notes from the last market at the same place ("Notes from last time", everyone), and for owners and managers with
//    the forecast, recent forecasts against what happened (forecast_snapshots). The dashboard's "Next market" panel reads all of it.
import { buildPrep, type Prep } from './prep'
import { orderLines } from './lines'
import { forecastMarket, dishResolver, type Forecast, type ForecastWarning, type HistLine, type HistMarket } from './forecast'
import { forecastMarket2, type Forecast2, type Market2, type StockEvent } from './forecast2'
import { publicHoliday, holidayCovered } from './holidays'
import { placeKey, weekdayOf, marketStart, marketEnd, placedMs, openedForOrdersAt, isUpcomingMarket, isPastMarket, localDate, localMins,
  COUNTED_STATUSES, PENDING_STATUS, type MarketRow } from './markets'
import { readMarkets, readOrders, readMenu, readRenames, readStockFacts, readWeather, readNotes, readSnapshots, type ReadDb, type OrderRow, type WeatherRow, type NoteRow } from './history'
import { addDaysYmd, clockMins } from '@/lib/time-utils'
import { isPreorderDeadlinePassed } from '@/lib/preorder'

export const WEATHER_CREDIT = 'Weather data from MET Norway (CC BY 4.0)'
/** 🔴 WHICH MODEL THE SCREEN SHOWS — chosen by the back-test (docs/forecast-ui-1-report.md §3): model 2 only if it is at least as good as
 *  model 1 on the orders total AND on dishes. */
export const MODEL: 'v1' | 'v2' = 'v2'
export const MAX_DAYS = 31, DEFAULT_DAYS = 7, MAX_EVENT_IDS = 31
const HISTORY_DAYS = 400
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type OutlookTruck = { id: string; preorder_open_rule?: string | null; preorders_enabled?: boolean | null; preorder_deadline_type?: string | null
  preorder_deadline_value?: number | null; preorder_past_action?: string | null; country?: string | null }
export type OutlookCtx = { truck: OutlookTruck; tz: string; role: 'owner' | 'manager' | 'staff'; forecastAllowed: boolean; now: Date }
export type OutlookWeather = { kind: string | null; slot: string | null; status: string; fetchedAt: string | null; windowStart: string | null; windowEnd: string | null
  tempMinC: number | null; tempMeanC: number | null; tempMaxC: number | null; precipMm: number | null; precipChance: number | null; windMaxMs: number | null
  windMaxKph: number | null; cloudPct: number | null; symbol: string | null }
export type OutlookNote = { id: string; tag: string | null; body: string; language: string | null; authorRole: string | null; createdAt: string; updatedAt: string }
export type OutlookAccuracy = { date: string; venue: string | null; expected: number; low: number; high: number; actual: number }
export type OutlookMarket = {
  event: { id: string; date: string; start: string | null; end: string | null; status: string; venue: string | null; isPrivate: boolean; place: string | null }
  prep: Prep
  forecast: Forecast | Forecast2 | null
  weather: { credit: string; readings: OutlookWeather[] }
  notes: OutlookNote[]
  /** forecast-ui-1: the public holiday that day in the truck's country (`known` false = the data doesn't cover it). Shown, not used. */
  holiday: { name: string | null; known: boolean }
  /** forecast-ui-1: the most recent past market at the same place, with its notes ("Notes from last time"); null when none. */
  lastTime: { eventId: string; date: string; venue: string | null; notes: OutlookNote[] } | null
  /** forecast-ui-1: owners and managers with the forecast — the latest forecasts against what happened (forecast_snapshots), the same place
   *  first; null otherwise. */
  accuracy: OutlookAccuracy[] | null
}
export type OutlookResult = { ok: true; markets: OutlookMarket[]; withheld: 'forecast'[]; forecastOff: boolean }
export type OutlookRefusal = { ok: false; status: number; code: 'event_id_required' | 'event_not_found' }

const num = (v: unknown): number | null => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null)
const hm = (t: string | null) => (t ? t.slice(0, 5) : null)

/** Lines with their dish keys (renamed dishes joined by id) and their order (model 2 counts orders). */
export function keyed(orders: OrderRow[], resolve: ReturnType<typeof dishResolver>): HistLine[] {
  const out: HistLine[] = []
  for (const o of orders) {
    const p = placedMs(o)
    for (const l of orderLines(o, { withNotes: false })) { const r = resolve(l.dish, p); out.push({ key: r.key, dish: r.dish, qty: l.qty, options: l.options, placedMs: p, orderKey: o.order_key }) }
  }
  return out
}
const noteOut = (n: NoteRow): OutlookNote => ({ id: n.id, tag: n.tag, body: n.body, language: n.language, authorRole: n.author_role, createdAt: n.created_at, updatedAt: n.updated_at })

/** The truck's past trading markets dated from … to, as the forecast's history: public (not private), over, with their counted orders' lines
 *  (dish keys joined through renames) and their sold-outs. Shared by the outlook, the back-test and scripts/forecast-3-proofs.cjs. */
export async function loadHistory(db: ReadDb, truck: OutlookTruck, tz: string, now: Date, from: string, to: string): Promise<{ history: Market2[]; resolve: ReturnType<typeof dishResolver>; removed: Set<string> }> {
  const past = (await readMarkets(db, truck.id, { from, to })).filter(m => !m.is_private && isPastMarket(m, tz, now))
  const pIds = past.map(m => m.id)
  const emptyFacts = { soldOut: new Map(), events: new Map(), limits: new Map(), pauses: new Map() } as Awaited<ReturnType<typeof readStockFacts>>
  const [pOrders, menu, renames, facts] = await Promise.all([
    pIds.length ? readOrders(db, truck.id, pIds, COUNTED_STATUSES) : Promise.resolve([] as OrderRow[]),
    readMenu(db, truck.id), readRenames(db, truck.id),
    pIds.length ? readStockFacts(db, truck.id, pIds) : Promise.resolve(emptyFacts),
  ])
  const soldOut = facts.soldOut
  const resolve = dishResolver(menu, renames)
  // A dish removed from the menu (is_active false today, no active dish of the same name) is not forecast (model 2).
  const removed = new Set(menu.filter(d => d.is_active === false && !menu.some(x => x.is_active !== false && x.name === d.name)).map(d => `id:${d.id}`))
  const defaultLimit = new Map<string, number>()
  for (const d of menu) if (typeof d.default_stock === 'number' && d.default_stock > 0) defaultLimit.set(`id:${d.id}`, d.default_stock)
  const pBy = new Map<string, OrderRow[]>()
  for (const o of pOrders) pBy.set(o.event_id, [...(pBy.get(o.event_id) ?? []), o])
  const history = past.map(m => {
    const startMs = marketStart(m, tz)
    const closed = m.closed_at ? Date.parse(m.closed_at) : NaN
    const endMs = marketEnd(m, tz) ?? (Number.isFinite(closed) ? closed : null)
    const so: HistMarket['soldOut'] = {}
    for (const [name, v] of soldOut.get(m.id) ?? new Map<string, { atMs: number | null; refId: string | null }>()) {
      const key = v.refId ? `id:${v.refId}` : resolve(name, v.atMs ?? startMs).key
      so[key] = { atMs: v.atMs }
    }
    // Model 2's stock facts, by dish key: the logged changes, each dish's limit (its market row, else the menu's default), a pause.
    const stockEvents: Record<string, StockEvent[]> = {}
    for (const [name, list] of facts.events.get(m.id) ?? new Map()) {
      for (const e of list as { refId: string | null; atMs: number; available: boolean | null; stockCount: number | null }[]) {
        const key = e.refId ? `id:${e.refId}` : resolve(name, e.atMs).key
        ;(stockEvents[key] ??= []).push({ atMs: e.atMs, available: e.available, stockCount: e.stockCount })
      }
    }
    const limits: Record<string, number> = {}
    for (const [k, v] of defaultLimit) limits[k] = v
    for (const [name, v] of facts.limits.get(m.id) ?? new Map()) limits[resolve(name as string, startMs).key] = v as number
    const pz = facts.pauses.get(m.id) ?? []
    return { id: m.id, date: m.event_date, weekday: weekdayOf(m.event_date), place: placeKey(m), isPrivate: !!m.is_private, startMs, endMs,
      openedMs: openedForOrdersAt(m, truck.preorder_open_rule, tz), lines: keyed(pBy.get(m.id) ?? [], resolve), soldOut: so,
      pitchId: m.regular_pitch_id ?? null, venue: m.venue_name, closedMs: Number.isFinite(closed) ? closed : null, stockEvents, limits,
      paused: startMs != null && endMs != null && pz.some(t => t >= startMs && t < endMs) }
  })
  return { history, resolve, removed }
}

/** 🔴 THE OUTLOOK. Throws on a database error (the route answers 500 with its message). */
export async function marketOutlook(db: ReadDb, ctx: OutlookCtx, input: Record<string, unknown>): Promise<OutlookResult | OutlookRefusal> {
  const { truck, tz, now } = ctx
  const staff = ctx.role === 'staff'
  // ── which markets ──
  let ids: string[] | null = null
  if (input.eventIds !== undefined && input.eventIds !== null) {
    if (!Array.isArray(input.eventIds) || !input.eventIds.length || input.eventIds.length > MAX_EVENT_IDS || !input.eventIds.every(x => typeof x === 'string' && UUID.test(x))) return { ok: false, status: 400, code: 'event_id_required' }
    ids = [...new Set(input.eventIds as string[])]
  }
  let days = DEFAULT_DAYS
  if (input.days !== undefined && input.days !== null) {
    if (typeof input.days !== 'number' || !Number.isInteger(input.days) || input.days < 1 || input.days > MAX_DAYS) return { ok: false, status: 400, code: 'event_id_required' }
    days = input.days
  }
  const today = localDate(now, tz)
  let targets: MarketRow[]
  if (ids) {
    targets = await readMarkets(db, truck.id, { ids })
    if (targets.length !== ids.length || targets.some(m => m.status === 'cancelled')) return { ok: false, status: 404, code: 'event_not_found' }
  } else {
    targets = (await readMarkets(db, truck.id, { from: addDaysYmd(today, -1), to: addDaysYmd(today, days) })).filter(m => isUpcomingMarket(m, tz, now))
  }
  targets.sort((a, b) => a.event_date.localeCompare(b.event_date) || (clockMins(a.start_time) ?? 0) - (clockMins(b.start_time) ?? 0))
  const tIds = targets.map(m => m.id)
  if (!tIds.length) return { ok: true, markets: [], withheld: staff ? ['forecast'] : [], forecastOff: !ctx.forecastAllowed }

  // ── reads ──
  // forecast-ui-1: the truck's past markets (markets only — cheap) find each target's last market at the same place, for everyone.
  const recent = (await readMarkets(db, truck.id, { from: addDaysYmd(targets[0].event_date, -HISTORY_DAYS), to: targets[targets.length - 1].event_date }))
    .filter(m => !m.is_private && isPastMarket(m, tz, now))
  const lastAt = new Map<string, MarketRow>()
  for (const m of targets) {
    const key = placeKey(m)
    const prev = key ? recent.filter(r => placeKey(r) === key && r.id !== m.id && (r.event_date < m.event_date || (r.event_date === m.event_date && (marketStart(r, tz) ?? 0) < (marketStart(m, tz) ?? 0))))
      .sort((a, b) => b.event_date.localeCompare(a.event_date) || (marketStart(b, tz) ?? 0) - (marketStart(a, tz) ?? 0))[0] : undefined
    if (prev) lastAt.set(m.id, prev)
  }
  const lastIds = [...new Set([...lastAt.values()].map(m => m.id))]
  const [orders, weather, notes] = await Promise.all([
    readOrders(db, truck.id, tIds, [...COUNTED_STATUSES, PENDING_STATUS]),
    readWeather(db, truck.id, tIds),
    readNotes(db, truck.id, [...tIds, ...lastIds]),
  ])
  const ordersBy = new Map<string, OrderRow[]>()
  for (const o of orders) ordersBy.set(o.event_id, [...(ordersBy.get(o.event_id) ?? []), o])

  // ── the forecast's history (owners and managers, 'forecasting' on) ──
  const doForecast = !staff && ctx.forecastAllowed
  let history: Market2[] = [], resolve: ReturnType<typeof dishResolver> | null = null, removed = new Set<string>()
  let snaps: Awaited<ReturnType<typeof readSnapshots>> = []
  if (doForecast) {
    const h = await loadHistory(db, truck, tz, now, addDaysYmd(targets[0].event_date, -HISTORY_DAYS), targets[targets.length - 1].event_date)
    history = h.history; resolve = h.resolve; removed = h.removed
    snaps = await readSnapshots(db, truck.id)
  }
  const venueOf = new Map(recent.map(m => [m.id, m.venue_name]))

  const nowDate = today, nowMins = localMins(now, tz)
  const markets: OutlookMarket[] = targets.map(m => {
    const startMs = marketStart(m, tz)
    const mine = ordersBy.get(m.id) ?? []
    const prep = buildPrep(m, mine, { startMs, withNotes: true })
    let forecast: Forecast | null = null
    let forecast2: Forecast2 | null = null
    if (doForecast && resolve) {
      const counted = mine.filter(o => (COUNTED_STATUSES as readonly string[]).includes(o.status))
      const target = { id: m.id, date: m.event_date, weekday: weekdayOf(m.event_date), place: placeKey(m), startMs, lines: keyed(counted, resolve) }
      if (MODEL === 'v2') {
        forecast2 = forecastMarket2({ ...target, pitchId: m.regular_pitch_id ?? null, endMs: marketEnd(m, tz) }, history.filter(h => h.id !== m.id), { nowMs: now.getTime(), removed })
      } else {
        forecast = forecastMarket(target, history.filter(h => h.id !== m.id) as HistMarket[], { nowMs: now.getTime() })
      }
    }
    if (forecast) {
      const start = clockMins(m.start_time)
      if (truck.preorders_enabled && start != null) {
        const v = isPreorderDeadlinePassed({ enabled: true, deadlineType: (truck.preorder_deadline_type as 'hours_before' | 'daily_cutoff' | null) ?? null,
          deadlineValue: truck.preorder_deadline_value ?? null, pastAction: (truck.preorder_past_action as 'sold_out' | 'force_pending' | null) ?? null }, m.event_date, start, nowDate, nowMins)
        if (v.isPreorder && v.passed) forecast.warnings.push({ code: 'deadline_passed' } as ForecastWarning)
      }
    }
    const readings = weather.filter(w => w.event_id === m.id).map((w: WeatherRow): OutlookWeather => ({
      kind: w.kind, slot: w.run_slot, status: w.status, fetchedAt: w.fetched_at, windowStart: w.window_start, windowEnd: w.window_end,
      tempMinC: num(w.temp_min_c), tempMeanC: num(w.temp_mean_c), tempMaxC: num(w.temp_max_c), precipMm: num(w.precip_mm), precipChance: num(w.precip_chance_max),
      windMaxMs: num(w.wind_ms_max), windMaxKph: num(w.wind_kph_max), cloudPct: num(w.cloud_pct_mean), symbol: w.symbol_code,
    }))
    const prev = lastAt.get(m.id)
    const place = placeKey(m)
    const accuracy = doForecast
      ? [...snaps.filter(x => x.place === place), ...snaps.filter(x => x.place !== place)].slice(0, 3)
        .map(x => ({ date: x.date, venue: venueOf.get(x.eventId) ?? x.venue, expected: x.expected, low: x.low, high: x.high, actual: x.actual }))
      : null
    return {
      event: { id: m.id, date: m.event_date, start: hm(m.start_time), end: hm(m.end_time), status: m.status, venue: m.venue_name, isPrivate: !!m.is_private, place },
      prep, forecast: forecast2 ?? forecast,
      weather: { credit: WEATHER_CREDIT, readings },
      notes: notes.filter(n => n.event_id === m.id).map(noteOut),
      holiday: { name: publicHoliday(truck.country, m.event_date), known: holidayCovered(truck.country, m.event_date) },
      lastTime: prev ? { eventId: prev.id, date: prev.event_date, venue: prev.venue_name, notes: notes.filter(n => n.event_id === prev.id).map(noteOut) } : null,
      accuracy,
    }
  })
  const withheld: OutlookResult['withheld'] = staff ? ['forecast'] : []
  return { ok: true, markets, withheld, forecastOff: !ctx.forecastAllowed }
}
