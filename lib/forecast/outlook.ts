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
import { buildPrep, type Prep } from './prep'
import { orderLines } from './lines'
import { forecastMarket, dishResolver, type Forecast, type ForecastWarning, type HistLine, type HistMarket } from './forecast'
import { placeKey, weekdayOf, marketStart, marketEnd, placedMs, openedForOrdersAt, isUpcomingMarket, isPastMarket, localDate, localMins,
  COUNTED_STATUSES, PENDING_STATUS, type MarketRow } from './markets'
import { readMarkets, readOrders, readMenu, readRenames, readSoldOut, readWeather, readNotes, type ReadDb, type OrderRow, type WeatherRow } from './history'
import { addDaysYmd, clockMins } from '@/lib/time-utils'
import { isPreorderDeadlinePassed } from '@/lib/preorder'

export const WEATHER_CREDIT = 'Weather data from MET Norway (CC BY 4.0)'
export const MAX_DAYS = 31, DEFAULT_DAYS = 7, MAX_EVENT_IDS = 31
const HISTORY_DAYS = 400
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type OutlookTruck = { id: string; preorder_open_rule?: string | null; preorders_enabled?: boolean | null; preorder_deadline_type?: string | null
  preorder_deadline_value?: number | null; preorder_past_action?: string | null }
export type OutlookCtx = { truck: OutlookTruck; tz: string; role: 'owner' | 'manager' | 'staff'; forecastAllowed: boolean; now: Date }
export type OutlookWeather = { kind: string | null; slot: string | null; status: string; fetchedAt: string | null; windowStart: string | null; windowEnd: string | null
  tempMinC: number | null; tempMeanC: number | null; tempMaxC: number | null; precipMm: number | null; precipChance: number | null; windMaxMs: number | null
  windMaxKph: number | null; cloudPct: number | null; symbol: string | null }
export type OutlookMarket = {
  event: { id: string; date: string; start: string | null; end: string | null; status: string; venue: string | null; isPrivate: boolean; place: string | null }
  prep: Prep
  forecast: Forecast | null
  weather: { credit: string; readings: OutlookWeather[] }
  notes: { id: string; tag: string | null; body: string; language: string | null; authorRole: string | null; createdAt: string; updatedAt: string }[]
}
export type OutlookResult = { ok: true; markets: OutlookMarket[]; withheld: 'forecast'[]; forecastOff: boolean }
export type OutlookRefusal = { ok: false; status: number; code: 'event_id_required' | 'event_not_found' }

const num = (v: unknown): number | null => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null)
const hm = (t: string | null) => (t ? t.slice(0, 5) : null)

/** Lines with their dish keys (renamed dishes joined by id). */
function keyed(orders: OrderRow[], resolve: ReturnType<typeof dishResolver>): HistLine[] {
  const out: HistLine[] = []
  for (const o of orders) {
    const p = placedMs(o)
    for (const l of orderLines(o, { withNotes: false })) { const r = resolve(l.dish, p); out.push({ key: r.key, dish: r.dish, qty: l.qty, options: l.options, placedMs: p }) }
  }
  return out
}

/** The truck's past trading markets dated from … to, as the forecast's history: public (not private), over, with their counted orders' lines
 *  (dish keys joined through renames) and their sold-outs. Shared by the outlook, the back-test and scripts/forecast-3-proofs.cjs. */
export async function loadHistory(db: ReadDb, truck: OutlookTruck, tz: string, now: Date, from: string, to: string): Promise<{ history: HistMarket[]; resolve: ReturnType<typeof dishResolver> }> {
  const past = (await readMarkets(db, truck.id, { from, to })).filter(m => !m.is_private && isPastMarket(m, tz, now))
  const pIds = past.map(m => m.id)
  const [pOrders, menu, renames, soldOut] = await Promise.all([
    pIds.length ? readOrders(db, truck.id, pIds, COUNTED_STATUSES) : Promise.resolve([] as OrderRow[]),
    readMenu(db, truck.id), readRenames(db, truck.id),
    pIds.length ? readSoldOut(db, truck.id, pIds) : Promise.resolve(new Map<string, Map<string, { atMs: number | null; refId: string | null }>>()),
  ])
  const resolve = dishResolver(menu, renames)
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
    return { id: m.id, date: m.event_date, weekday: weekdayOf(m.event_date), place: placeKey(m), isPrivate: !!m.is_private, startMs, endMs,
      openedMs: openedForOrdersAt(m, truck.preorder_open_rule, tz), lines: keyed(pBy.get(m.id) ?? [], resolve), soldOut: so }
  })
  return { history, resolve }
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
  const [orders, weather, notes] = await Promise.all([
    readOrders(db, truck.id, tIds, [...COUNTED_STATUSES, PENDING_STATUS]),
    readWeather(db, truck.id, tIds),
    readNotes(db, truck.id, tIds),
  ])
  const ordersBy = new Map<string, OrderRow[]>()
  for (const o of orders) ordersBy.set(o.event_id, [...(ordersBy.get(o.event_id) ?? []), o])

  // ── the forecast's history (owners and managers, 'forecasting' on) ──
  const doForecast = !staff && ctx.forecastAllowed
  let history: HistMarket[] = [], resolve: ReturnType<typeof dishResolver> | null = null
  if (doForecast) {
    const h = await loadHistory(db, truck, tz, now, addDaysYmd(targets[0].event_date, -HISTORY_DAYS), targets[targets.length - 1].event_date)
    history = h.history; resolve = h.resolve
  }

  const nowDate = today, nowMins = localMins(now, tz)
  const markets: OutlookMarket[] = targets.map(m => {
    const startMs = marketStart(m, tz)
    const mine = ordersBy.get(m.id) ?? []
    const prep = buildPrep(m, mine, { startMs, withNotes: true })
    let forecast: Forecast | null = null
    if (doForecast && resolve) {
      const counted = mine.filter(o => (COUNTED_STATUSES as readonly string[]).includes(o.status))
      forecast = forecastMarket({ id: m.id, date: m.event_date, weekday: weekdayOf(m.event_date), place: placeKey(m), startMs, lines: keyed(counted, resolve) },
        history.filter(h => h.id !== m.id), { nowMs: now.getTime() })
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
    return {
      event: { id: m.id, date: m.event_date, start: hm(m.start_time), end: hm(m.end_time), status: m.status, venue: m.venue_name, isPrivate: !!m.is_private, place: placeKey(m) },
      prep, forecast,
      weather: { credit: WEATHER_CREDIT, readings },
      notes: notes.filter(n => n.event_id === m.id).map(n => ({ id: n.id, tag: n.tag, body: n.body, language: n.language, authorRole: n.author_role, createdAt: n.created_at, updatedAt: n.updated_at })),
    }
  })
  const withheld: OutlookResult['withheld'] = staff ? ['forecast'] : []
  return { ok: true, markets, withheld, forecastOff: !ctx.forecastAllowed }
}
