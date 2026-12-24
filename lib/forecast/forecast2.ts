// lib/forecast/forecast2.ts — forecast-ui-1 (24 December 2026, docs/forecast-ui-1-report.md). THE FORECAST, MODEL 2. PURE: no database, no
// clock (`nowMs` is a parameter). Model 1 (lib/forecast/forecast.ts, forecast-3 → forecast-5) is kept unchanged beside it, so the back-test
// can compare the two and either can be shipped (MODEL in lib/forecast/outlook.ts).
//
// 🔴 WHAT IT FORECASTS. The headline is ORDERS (counted orders recorded in HatchGrab — online and walk-ups keyed into the dashboard; nothing
//    else: Dominic, forecast-ui-1). Dishes are UNITS (item quantities per market, lib/forecast/lines.ts — never "the share of orders that
//    contain a dish").
// 🔴 WHAT CHANGED FROM MODEL 1 (each rule documented where it is coded):
//    1. MARKET KIND — regular (a regular pitch's date, or a place the truck has traded at before), one-off, private (never history). The
//       comparison markets are, in order: same kind and same place (≥ 3) → same kind and same weekday (≥ 3) → same place → same weekday → all;
//       the most recent 8; fewer than 3 → no forecast.
//    2. RECENCY — the k-th most recent comparison market weighs RECENCY^k (0.92: the 8th weighs 0.56 of the newest). No market is dropped
//       for its age; the "last 8" is a count, as before.
//    3. PACE — unchanged and confirmed: a past market's orders are counted up to the SAME number of hours before ITS start as the target is
//       now (Pᵣ(H)), and only if it was open for orders by then.
//    4. DISHES — per-dish units; each comparison market contributes its own blend × that market's dish share, and the dish's figure is the
//       weighted MEDIAN of those (the median is what minimises the typical miss; the back-test chose it over "total × average share").
//    5. SOLD OUT — lost demand = the dish's at-market sales rate before it ran out × the trading time left, at most × 2 (SOLD_OUT_CAP). Only a
//       real sell-out raises demand: from forecast_change_log, "back on" before the end = temporarily unavailable (no raise); switched off before
//       the start with its limit not reached = not offered that day (no raise); a market pause never raises a dish; a dish removed from the
//       menu is not forecast. With no logged time (before 29 Nov 2026) the dish's last order is the guess, marked.
//    6. MARKET LENGTH — a comparison market's at-market orders (and lost demand) are scaled by the target's hours ÷ its hours, held to ½–2×.
//       Orders placed ahead don't depend on the hours and are not scaled.
//    7. UNUSUAL MARKETS are left out of history, each with its reason: closed early (≥ 45 min and ≥ 25 % of its hours before its end), orders
//       stopped (≥ 5 at-market orders, the last before 40 % of its hours), or an extreme outlier (with ≥ 8 markets, its orders above 8× or
//       below ⅛ of the median of the others).
// Weather and public holidays are recorded and shown (lib/forecast/outlook.ts) but are NOT used here (Dominic).
import { rangeBounds, type HistMarket, type TargetMarket, type HistLine } from './forecast'

export type Kind = 'regular' | 'one_off' | 'private'
export type Level2 = 'kind_place' | 'kind_weekday' | 'place' | 'weekday' | 'all'
export type LeftOutReason = 'closed_early' | 'orders_stopped' | 'outlier'
export type HistoryLabel = 'good' | 'some' | 'early'

/** A logged stock change for one dish at one market (forecast_change_log kind dish_stock). */
export type StockEvent = { atMs: number; available: boolean | null; stockCount: number | null }
/** Model 2's extra facts about a past market (all optional: model 1 ignores them). */
export type Market2 = HistMarket & {
  pitchId?: string | null
  venue?: string | null
  closedMs?: number | null
  /** Logged stock changes per dish key, in time order. */
  stockEvents?: Record<string, StockEvent[]>
  /** The dish's stock limit at that market (its market row, else the menu's default); absent = no limit. */
  limits?: Record<string, number>
  /** A pause (forecast_change_log market_pause) took effect during the market. */
  paused?: boolean
}
export type Target2 = TargetMarket & { pitchId?: string | null; endMs?: number | null }

export const RECENCY = 0.92
export const HOURS_CLAMP: [number, number] = [0.5, 2]
export const SOLD_OUT_CAP = 2
/** A sell-out this soon after the start (or before it) counts as "at the start": raised to the cap. */
export const SOLD_OUT_AT_START_MIN = 10
export type Unusual = { earlyCloseMin: number; earlyCloseShare: number; abruptMinAtMarket: number; abruptBefore: number; outlierMinPool: number; outlierRatio: number }
// The outlier test's "extreme" was chosen on Gusto's back-test among 4×, 5×, 6×, 8× and 10× (docs/forecast-ui-1-report.md §3): below 8× it
// threw out Gusto's real small markets and pushed every forecast up.
export const UNUSUAL: Unusual = { earlyCloseMin: 45, earlyCloseShare: 0.25, abruptMinAtMarket: 5, abruptBefore: 0.4, outlierMinPool: 8, outlierRatio: 8 }
/** 🔴 THE RANGES, CHOSEN BY THE BACK-TEST (scripts/forecast-ui-1-proofs.cjs --backtest → docs/forecast-ui-1/calibration.json), so the actual
 *  falls inside about 75 % of the time — for the orders total and, SEPARATELY, for each dish: the multiplier on forecasts from ≥ 5 markets,
 *  then the few-market factor (≥ 1.10) on those from fewer, both on Gusto's real history (forecast-5's rule: the real history decides; the
 *  made-up history over-covers). Gusto, leads 72 / 24 / 3 h: orders 76 % (147 forecasts), dishes 75 % (4,331 dish forecasts). */
export const ORDERS_RANGE = { multiplier: 2.45, smallFactor: 1.1 }
export const DISH_RANGE = { multiplier: 0.9, smallFactor: 1.3 }
export const MIN_MARKETS = 3, MAX_MARKETS = 8

export type SoldOutHow = 'sold_out' | 'before_start' | 'guessed'
export type Forecast2Dish = { key: string; dish: string; aheadNow: number; expected: number; low: number; high: number; soldOutRaised: boolean; ranOutLastTime: boolean }
export type Forecast2 = {
  model: 'v2'
  status: 'ok' | 'not_enough_history' | 'no_start'
  kind: Kind
  level: Level2 | null
  historyLabel: HistoryLabel | null
  hoursBefore: number | null
  orders: { aheadNow: number; expected: number | null; low: number | null; high: number | null; spread: number | null }
  units: { aheadNow: number; expected: number | null; low: number | null; high: number | null }
  usuallyAheadShare: number | null
  compared: { id: string; date: string; venue: string | null; kind: Kind; orders: number; weight: number }[]
  leftOut: { id: string; date: string; venue: string | null; reason: LeftOutReason }[]
  soldOut: { id: string; date: string; dish: string; how: SoldOutHow; lostUnits: number }[]
  notRaised: { temporary: number; notOffered: number; paused: number }
  /** Past markets at the target's place (any kind, unusual included) — 0 = "First market here". */
  atThisPlace: number
  dishes: Forecast2Dish[]
  /** Only with `raw`: unrounded numbers for the calibration. */
  raw?: { orders: { expected: number; spread: number }; dishes: { key: string; expected: number; spread: number; aheadNow: number }[]; markets: number }
}
/** `rules`: each of model 2's new rules can be switched off, ONLY so the back-test can show what each one earns (all on by default). */
export type Rules2 = { kind?: boolean; recency?: boolean; soldOut?: boolean; hours?: boolean; unusual?: boolean }
export type Forecast2Options = { nowMs: number; level?: Level2; raw?: boolean; removed?: ReadonlySet<string>; ordersRange?: { multiplier: number; smallFactor: number }; dishRange?: { multiplier: number; smallFactor: number }; rules?: Rules2
  /** Back-test only: other thresholds for the unusual-market rule. */ unusual?: Partial<Unusual>; /** Back-test only: the dish centre ('median' is the default). */ dishCentre?: 'share' | 'median' }

// ── small statistics (weighted) ────────────────────────────────────────────────────────────────────────────────────────────────────
/** The p-quantile of weighted values (linear between the midpoints of each value's weight). With equal weights it is the ordinary
 *  interpolated percentile's close cousin; a single value is itself. */
export function wQuantile(values: number[], weights: number[], p: number): number {
  const xs = values.map((v, i) => ({ v, w: Math.max(0, weights[i] ?? 0) })).filter(x => x.w > 0).sort((a, b) => a.v - b.v)
  if (!xs.length) return 0
  if (xs.length === 1) return xs[0].v
  const total = xs.reduce((s, x) => s + x.w, 0)
  let acc = 0
  const mids = xs.map(x => { const m = (acc + x.w / 2) / total; acc += x.w; return m })
  if (p <= mids[0]) return xs[0].v
  if (p >= mids[mids.length - 1]) return xs[xs.length - 1].v
  for (let i = 1; i < xs.length; i++) if (p <= mids[i]) { const t = (p - mids[i - 1]) / (mids[i] - mids[i - 1]); return xs[i - 1].v + t * (xs[i].v - xs[i - 1].v) }
  return xs[xs.length - 1].v
}
export const wMedian = (v: number[], w: number[]) => wQuantile(v, w, 0.5)
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const median = (xs: number[]) => wMedian(xs, xs.map(() => 1))
const round1 = (x: number) => Math.round(x * 10) / 10
const MIN = 60_000

// ── orders out of lines ────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Each counted order once, with its placed time (lines carry their order's key; a line without one counts as its own order). */
export function ordersOf(lines: HistLine[]): { placedMs: number | null }[] {
  const by = new Map<string, number | null>()
  lines.forEach((l, i) => { const k = l.orderKey ?? `line:${i}`; if (!by.has(k)) by.set(k, l.placedMs) })
  return [...by.values()].map(placedMs => ({ placedMs }))
}
const hoursOf = (m: { startMs: number | null; endMs: number | null }) => (m.startMs != null && m.endMs != null && m.endMs > m.startMs ? (m.endMs - m.startMs) / 3_600_000 : null)

// ── kind ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** 🔴 THE KIND, as of the target: private; regular = a regular pitch's date, or a place traded at more than once up to the target (the
 *  target included — so a place's second market is "regular" and its first was a one-off until then); else one-off. */
export function kindOf(m: { isPrivate: boolean; pitchId?: string | null; place: string | null }, placeCounts: Map<string, number>): Kind {
  if (m.isPrivate) return 'private'
  if (m.pitchId) return 'regular'
  if (m.place && (placeCounts.get(m.place) ?? 0) >= 2) return 'regular'
  return 'one_off'
}

// ── unusual markets ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Why a past market is left out of history, or null. `others` = the orders totals of the rest of the pool (for the outlier test). */
export function unusualReason(m: Market2, others: number[], U: Unusual = UNUSUAL): LeftOutReason | null {
  const orders = ordersOf(m.lines)
  const len = m.startMs != null && m.endMs != null ? m.endMs - m.startMs : null
  if (len != null && len > 0 && m.closedMs != null && m.endMs != null) {
    const early = m.endMs - m.closedMs
    if (early >= U.earlyCloseMin * MIN && early >= U.earlyCloseShare * len) return 'closed_early'
  }
  if (len != null && len > 0 && m.startMs != null) {
    const atMarket = orders.filter(o => o.placedMs != null && o.placedMs >= (m.startMs as number)).map(o => o.placedMs as number)
    if (atMarket.length >= U.abruptMinAtMarket && Math.max(...atMarket) < m.startMs + U.abruptBefore * len) return 'orders_stopped'
  }
  if (others.length + 1 >= U.outlierMinPool) {
    const med = median(others)
    if (med > 0 && (orders.length > med * U.outlierRatio || orders.length < med / U.outlierRatio)) return 'outlier'
  }
  return null
}

// ── sold out ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type SoldOutCall = { how: SoldOutHow; atMs: number } | { how: 'temporary' | 'not_offered' } | null
/** 🔴 WAS THIS A REAL SELL-OUT? From the dish's logged stock changes at the market; else the old unlogged "sold out" mark (guessed at the
 *  dish's last order); else a limit reached by orders ("stock reached zero" — walk-ups never switch a dish off, forecast-0 §5). */
export function soldOutCall(m: Market2, key: string): SoldOutCall {
  if (m.startMs == null || m.endMs == null) return null
  const start = m.startMs, end = m.endMs
  const lines = m.lines.filter(l => l.key === key).sort((a, b) => (a.placedMs ?? 0) - (b.placedMs ?? 0))
  const unitsBy = (t: number) => sum(lines.filter(l => l.placedMs != null && l.placedMs <= t).map(l => l.qty))
  const limit = m.limits?.[key]
  const ev = (m.stockEvents?.[key] ?? []).filter(e => e.atMs < end).sort((a, b) => a.atMs - b.atMs)
  const off = ev.find(e => e.available === false)
  if (off) {
    const backOn = ev.find(e => e.atMs > off.atMs && e.available === true)
    if (backOn) return { how: 'temporary' }
    const lim = off.stockCount ?? limit
    const reached = lim != null && unitsBy(off.atMs) >= lim
    if (off.atMs <= start) return reached ? { how: 'before_start', atMs: off.atMs } : { how: 'not_offered' }
    return { how: 'sold_out', atMs: off.atMs }
  }
  const legacy = m.soldOut[key]
  if (legacy) {
    if (legacy.atMs != null) return legacy.atMs <= start ? { how: 'before_start', atMs: legacy.atMs } : { how: 'sold_out', atMs: legacy.atMs }
    const last = lines.filter(l => l.placedMs != null).map(l => l.placedMs as number)
    if (!last.length) return null
    const at = Math.max(...last)
    return { how: 'guessed', atMs: at }
  }
  if (limit != null && limit > 0) {
    let acc = 0
    for (const l of lines) { acc += l.qty; if (acc >= limit && l.placedMs != null) return l.placedMs <= start ? { how: 'before_start', atMs: l.placedMs } : { how: 'sold_out', atMs: l.placedMs } }
  }
  return null
}

/** Lost units of a sold-out dish: its at-market rate before it ran out × the minutes left, the dish's total held to × SOLD_OUT_CAP.
 *  A sell-out before the start (or within SOLD_OUT_AT_START_MIN of it) has no rate: it is raised to the cap. */
export function lostUnits(m: Market2, key: string, atMs: number): number {
  if (m.startMs == null || m.endMs == null) return 0
  const lines = m.lines.filter(l => l.key === key)
  const units = sum(lines.map(l => l.qty))
  const capLost = units * (SOLD_OUT_CAP - 1)
  if (atMs - m.startMs <= SOLD_OUT_AT_START_MIN * MIN) return capLost
  if (atMs >= m.endMs) return 0
  const sold = sum(lines.filter(l => l.placedMs != null && l.placedMs >= (m.startMs as number) && l.placedMs <= atMs).map(l => l.qty))
  const rate = sold / ((atMs - m.startMs) / MIN)
  return Math.min(capLost, rate * ((m.endMs - atMs) / MIN))
}

// ── one comparison market, measured ────────────────────────────────────────────────────────────────────────────────────────────────
type Measured = {
  m: Market2; weight: number; open: boolean
  ordersT: number; ordersP: number; unitsT: number; unitsP: number
  dishT: Map<string, number>; lost: { key: string; how: SoldOutHow; units: number }[]
  notRaised: { temporary: number; notOffered: number }
}
function measure(m: Market2, weight: number, cutMs: number, targetHours: number | null, rules: Required<Rules2>): Measured {
  const start = m.startMs as number
  const h = (() => { const mh = hoursOf(m); if (!rules.hours || targetHours == null || mh == null) return 1; return Math.min(HOURS_CLAMP[1], Math.max(HOURS_CLAMP[0], targetHours / mh)) })()
  const open = m.openedMs == null || m.openedMs <= cutMs
  const orders = ordersOf(m.lines)
  const keys = [...new Set(m.lines.map(l => l.key))]
  const lost: Measured['lost'] = []
  const notRaised = { temporary: 0, notOffered: 0 }
  const dishT = new Map<string, number>()
  let unitsRaw = 0, lostAll = 0
  for (const k of keys) {
    const ls = m.lines.filter(l => l.key === k)
    const ahead = sum(ls.filter(l => l.placedMs != null && l.placedMs < start).map(l => l.qty))
    const total = sum(ls.map(l => l.qty))
    unitsRaw += total
    const call = rules.soldOut ? soldOutCall(m, k) : null
    let lo = 0
    if (call && (call.how === 'sold_out' || call.how === 'before_start' || call.how === 'guessed')) {
      lo = lostUnits(m, k, call.atMs)
      if (lo > 0) lost.push({ key: k, how: call.how, units: lo })
    } else if (call?.how === 'temporary') notRaised.temporary++
    else if (call?.how === 'not_offered') notRaised.notOffered++
    lostAll += lo
    dishT.set(k, ahead + (total - ahead + lo) * h)
  }
  const unitsAhead = sum(m.lines.filter(l => l.placedMs != null && l.placedMs < start).map(l => l.qty))
  const unitsT = unitsAhead + (unitsRaw - unitsAhead + lostAll) * h
  const oAhead = orders.filter(o => o.placedMs != null && o.placedMs < start).length
  const lostOrders = unitsRaw > 0 ? orders.length * lostAll / unitsRaw : 0
  const ordersT = oAhead + (orders.length - oAhead + lostOrders) * h
  return {
    m, weight, open, ordersT, unitsT, dishT, lost, notRaised,
    ordersP: orders.filter(o => o.placedMs != null && o.placedMs < cutMs).length,
    unitsP: sum(m.lines.filter(l => l.placedMs != null && l.placedMs < cutMs).map(l => l.qty)),
  }
}

/** E and its blends for one measure: Eᵣ = now × Tᵣ / Pᵣ when open and Pᵣ ≥ 3, else Tᵣ; w = the weighted median of Pᵣ / Tᵣ over the open
 *  markets; E = w × wmedian(Eᵣ) + (1 − w) × wmedian(Tᵣ); each market's own blend Bᵣ = w × Eᵣ + (1 − w) × Tᵣ. */
function blend(rows: { T: number; P: number; open: boolean; weight: number }[], now: number, wFixed?: number) {
  const E = rows.map(r => (r.open && r.P >= 3 ? now * r.T / r.P : r.T))
  const shares = rows.map((r, i) => ({ s: r.open && r.T > 0 ? Math.min(1, r.P / r.T) : null, w: rows[i].weight })).filter(x => x.s != null) as { s: number; w: number }[]
  const w = wFixed ?? (shares.length ? wMedian(shares.map(x => x.s), shares.map(x => x.w)) : 0)
  const weights = rows.map(r => r.weight)
  const expected = w * wMedian(E, weights) + (1 - w) * wMedian(rows.map(r => r.T), weights)
  const blends = rows.map((r, i) => w * E[i] + (1 - w) * r.T)
  const spread = blends.length >= 2 ? wQuantile(blends, weights, 0.8) - wQuantile(blends, weights, 0.2) : 0
  return { w, expected, blends, spread }
}

/** 🔴 THE HISTORY LABEL (shown on the panel): "Good history" — the same place with ≥ 5 comparison markets; "Some history" — the same place
 *  with 3–4, or the same weekday with ≥ 5; "Early estimate" — anything else that still forecasts (a weekday with 3–4, or all markets). */
export function historyLabel(level: Level2 | null, count: number): HistoryLabel | null {
  if (!level) return null
  const place = level === 'kind_place' || level === 'place', weekday = level === 'kind_weekday' || level === 'weekday'
  if (place && count >= 5) return 'good'
  if (place || (weekday && count >= 5)) return 'some'
  return 'early'
}

/** 🔴 THE FORECAST of one market, model 2. `history` = the truck's past markets (any order); only those before the target are used. */
export function forecastMarket2(target: Target2, history: Market2[], opts: Forecast2Options): Forecast2 {
  const cutNow = target.startMs == null ? opts.nowMs : Math.min(opts.nowMs, target.startMs)
  const aheadLines = target.lines.filter(l => l.placedMs == null || l.placedMs < cutNow)
  const aheadOrders = ordersOf(aheadLines).length
  const aheadUnits = sum(aheadLines.map(l => l.qty))
  const pool0 = history.filter(h => !h.isPrivate && h.startMs != null && target.startMs != null && h.startMs < target.startMs && h.lines.length > 0)
    .sort((a, b) => (b.startMs as number) - (a.startMs as number))
  const placeCounts = new Map<string, number>()
  for (const h of [...pool0, target as { place: string | null }]) if (h.place) placeCounts.set(h.place, (placeCounts.get(h.place) ?? 0) + 1)
  const kind = kindOf({ isPrivate: false, pitchId: target.pitchId, place: target.place }, placeCounts)
  const atThisPlace = target.place ? pool0.filter(h => h.place === target.place).length : 0
  const base = {
    model: 'v2' as const, kind, atThisPlace,
    hoursBefore: target.startMs == null ? null : round1(Math.max(0, (target.startMs - opts.nowMs) / 3_600_000)),
    usuallyAheadShare: null, compared: [], leftOut: [], soldOut: [], notRaised: { temporary: 0, notOffered: 0, paused: 0 }, dishes: [],
  }
  const empty = (status: Forecast2['status']): Forecast2 => ({ ...base, status, level: null, historyLabel: null,
    orders: { aheadNow: aheadOrders, expected: null, low: null, high: null, spread: null }, units: { aheadNow: aheadUnits, expected: null, low: null, high: null } })
  if (target.startMs == null) return empty('no_start')

  // Unusual markets out, each with its reason.
  const totals = pool0.map(h => ordersOf(h.lines).length)
  const reasons = new Map<string, LeftOutReason>()
  const rules: Required<Rules2> = { kind: true, recency: true, soldOut: true, hours: true, unusual: true, ...(opts.rules ?? {}) }
  const U = { ...UNUSUAL, ...(opts.unusual ?? {}) }
  if (rules.unusual) pool0.forEach((h, i) => { const r = unusualReason(h, totals.filter((_, j) => j !== i), U); if (r) reasons.set(h.id, r) })
  const pool = pool0.filter(h => !reasons.has(h.id))
  const kinds = new Map(pool0.map(h => [h.id, kindOf(h, placeCounts)]))
  const at: Record<Level2, Market2[]> = {
    kind_place: target.place ? pool.filter(h => h.place === target.place && kinds.get(h.id) === kind) : [],
    kind_weekday: pool.filter(h => h.weekday === target.weekday && kinds.get(h.id) === kind),
    place: target.place ? pool.filter(h => h.place === target.place) : [],
    weekday: pool.filter(h => h.weekday === target.weekday),
    all: pool,
  }
  const order: Level2[] = opts.level ? [opts.level] : rules.kind ? ['kind_place', 'kind_weekday', 'place', 'weekday', 'all'] : ['place', 'weekday', 'all']
  let level: Level2 | null = null, markets: Market2[] = []
  for (const l of order) if (at[l].length >= MIN_MARKETS) { level = l; markets = at[l].slice(0, MAX_MARKETS); break }
  if (!level) return empty('not_enough_history')
  const oldest = markets[markets.length - 1].startMs as number
  const levelFilter = (h: Market2) => (level === 'kind_place' ? h.place === target.place && kinds.get(h.id) === kind : level === 'kind_weekday' ? h.weekday === target.weekday && kinds.get(h.id) === kind
    : level === 'place' ? h.place === target.place : level === 'weekday' ? h.weekday === target.weekday : true)
  const leftOut = pool0.filter(h => reasons.has(h.id) && levelFilter(h) && (h.startMs as number) >= oldest)
    .map(h => ({ id: h.id, date: h.date, venue: h.venue ?? null, reason: reasons.get(h.id) as LeftOutReason }))

  const leadMs = Math.max(0, target.startMs - opts.nowMs)
  const tHours = hoursOf({ startMs: target.startMs, endMs: target.endMs ?? null })
  const rows = markets.map((m, k) => measure(m, rules.recency ? Math.pow(RECENCY, k) : 1, (m.startMs as number) - leadMs, tHours, rules))
  const ob = blend(rows.map(r => ({ T: r.ordersT, P: r.ordersP, open: r.open, weight: r.weight })), aheadOrders)
  const ub = blend(rows.map(r => ({ T: r.unitsT, P: r.unitsP, open: r.open, weight: r.weight })), aheadUnits)
  const oModel = opts.ordersRange ?? ORDERS_RANGE, dModel = opts.dishRange ?? DISH_RANGE
  const [oLow, oHigh] = rangeBounds(ob.expected, ob.spread, rows.length, aheadOrders, oModel)
  const [uLow, uHigh] = rangeBounds(ub.expected, ub.spread, rows.length, aheadUnits, oModel)

  // Dishes: centre = E(units) × the weighted dish share; spread = the 20–80 % width of each market's blend × its own dish share.
  const weights = rows.map(r => r.weight)
  const wUnits = sum(rows.map(r => r.unitsT * r.weight))
  const names = new Map<string, string>()
  for (const r of rows) for (const l of r.m.lines) names.set(l.key, l.dish)
  for (const l of target.lines) if (!names.has(l.key)) names.set(l.key, l.dish)
  const latest = rows[0]
  const latestOut = new Set(latest.lost.map(x => x.key))
  const raisedKeys = new Set(rows.flatMap(r => r.lost.map(x => x.key)))
  const rawDishes: NonNullable<Forecast2['raw']>['dishes'] = []
  const dishes: Forecast2Dish[] = [...names.keys()].filter(k => !opts.removed?.has(k)).map(key => {
    const share = wUnits > 0 ? sum(rows.map(r => (r.dishT.get(key) ?? 0) * r.weight)) / wUnits : 0
    const a = sum(aheadLines.filter(l => l.key === key).map(l => l.qty))
    const per = rows.map((r, i) => (r.unitsT > 0 ? ub.blends[i] * (r.dishT.get(key) ?? 0) / r.unitsT : 0))
    const centre = Math.max(a, (opts.dishCentre ?? 'median') === 'median' ? wMedian(per, weights) : ub.expected * share)
    const spread = per.length >= 2 ? wQuantile(per, weights, 0.8) - wQuantile(per, weights, 0.2) : 0
    const [lo, hi] = rangeBounds(centre, spread, rows.length, a, dModel)
    if (opts.raw) rawDishes.push({ key, expected: centre, spread, aheadNow: a })
    return { key, dish: names.get(key) as string, aheadNow: a, expected: Math.round(centre), low: Math.round(lo), high: Math.round(hi),
      soldOutRaised: raisedKeys.has(key), ranOutLastTime: latestOut.has(key) }
  }).sort((x, y) => y.expected - x.expected || x.dish.localeCompare(y.dish))

  const notRaised = { temporary: sum(rows.map(r => r.notRaised.temporary)), notOffered: sum(rows.map(r => r.notRaised.notOffered)), paused: rows.filter(r => r.m.paused).length }
  return {
    ...base, status: 'ok', level, historyLabel: historyLabel(level, rows.length),
    hoursBefore: round1(leadMs / 3_600_000),
    orders: { aheadNow: aheadOrders, expected: Math.round(ob.expected), low: Math.round(oLow), high: Math.round(oHigh), spread: round1(ob.spread) },
    units: { aheadNow: aheadUnits, expected: Math.round(ub.expected), low: Math.round(uLow), high: Math.round(uHigh) },
    usuallyAheadShare: Math.round(ob.w * 100) / 100,
    compared: rows.map(r => ({ id: r.m.id, date: r.m.date, venue: r.m.venue ?? null, kind: kinds.get(r.m.id) as Kind, orders: ordersOf(r.m.lines).length, weight: Math.round(r.weight * 100) / 100 })),
    leftOut,
    soldOut: rows.flatMap(r => r.lost.map(x => ({ id: r.m.id, date: r.m.date, dish: names.get(x.key) ?? x.key, how: x.how, lostUnits: round1(x.units) }))),
    notRaised, dishes,
    ...(opts.raw ? { raw: { orders: { expected: ob.expected, spread: ob.spread }, dishes: rawDishes, markets: rows.length } } : {}),
  }
}
