// lib/forecast/forecast.ts — forecast-3 (30 November 2026, docs/forecast-3-report.md). THE FORECAST ARITHMETIC of docs/forecast-0-report.md
// §8.2, with Dominic's decisions (29–30 Nov). PURE: no database, no clock (`nowMs` is a parameter), so the tests and the back-test run it on
// made-up history.
//
// For a market M, H hours before its start:
//   1. COMPARISON MARKETS: the truck's past public markets with a start time and at least one unit, before M — the same PLACE if there are
//      ≥ 3, else the same WEEKDAY (≥ 3), else ALL (≥ 3); the most recent 8. Fewer than 3: no forecast, "not enough history" (prep only).
//      Private events and unconfirmed markets never reach here (history.ts leaves them out; `isPrivate` is checked again).
//   2. For each comparison market r: its total Tᵣ (units, and per dish) and its units ordered AHEAD by the same lead, Pᵣ(H) = units placed
//      before startᵣ − H — counted only when r was open for orders by then (a late confirm has no pace to compare).
//   3. Eᵣ = P_M(H) × Tᵣ / Pᵣ(H) when r was open and Pᵣ(H) ≥ 3, else Tᵣ. w = median(Pᵣ(H) / Tᵣ) over the open r (0 if none);
//      E = w × median(Eᵣ) + (1 − w) × median(Tᵣ). The range: E ± a back-test-calibrated multiple of the markets' spread (see RangeModel;
//      forecast-4), wider with fewer than 5 markets.
//   4. Per dish: share = its units ÷ all units over the comparison markets (renamed dishes joined by id); expected = max(its ahead units now,
//      E × share) — the same for low and high. Options the same way inside each dish.
//   5. SOLD OUT: a dish that sold out at a comparison market has its Tᵣ raised by trading minutes ÷ minutes until it sold out, at most × 2,
//      and is marked. The time comes from forecast_change_log; without one, the time of that dish's last order there is used, marked as a guess.
//   6. The answer carries the units ahead now, E with its range, the level, the markets used (count and dates only), and the warnings.
// Weather and notes travel with each market (outlook.ts) but are NOT used here yet (Dominic, 30 Nov).

export type Level = 'place' | 'weekday' | 'all'
export type HistLine = { key: string; dish: string; qty: number; options: string[]; placedMs: number | null; /** forecast-ui-1: the order it belongs to (model 2 counts orders). */ orderKey?: string }
export type SoldOut = { atMs: number | null }
export type HistMarket = {
  id: string; date: string; weekday: number; place: string | null; isPrivate: boolean
  startMs: number | null; endMs: number | null
  /** When ordering ahead opened (lib/forecast/markets.ts openedForOrdersAt); null = unknown (treated as open). */
  openedMs: number | null
  /** The counted orders' lines, each with its dish key (dishResolver). */
  lines: HistLine[]
  /** Dishes (by key) that sold out there; atMs null when the time is unknown (then the last order is the guess). */
  soldOut: Record<string, SoldOut>
}
export type TargetMarket = { id: string; date: string; weekday: number; place: string | null; startMs: number | null; lines: HistLine[] }
/** 🔴 THE RANGE (forecast-4, 30 November 2026; docs/forecast-4-report.md). Each comparison market's own blend Bᵣ = w × Eᵣ + (1 − w) × Tᵣ (the
 *  point estimate's formula, market by market); its spread = the 20th–80th percentile width of the Bᵣ. The range is E ± multiplier × spread / 2,
 *  × smallFactor when fewer than SMALL_SAMPLE comparison markets are used, never below the units already ordered ahead. The two numbers are
 *  CHOSEN BY THE BACK-TEST (scripts/forecast-3-proofs.cjs --calibrate: Pizzeria Gusto read-only and the made-up history, leads 72 / 24 / 3 h)
 *  so the final total falls inside about 75 % of the time — not set by hand: the multiplier by minimax over both histories, the few-market
 *  factor by Gusto's history alone (forecast-5). The point estimate is unchanged.
 *  'forecast3' = forecast-3's range (the middle of the Eᵣ), kept only so the back-test can show before and after. */
export type RangeModel = { multiplier: number; smallFactor: number } | 'forecast3'
// Calibrated 30 Nov 2026 (docs/forecast-4/calibration.json): Gusto (123 back-tested forecasts) and the made-up history (51), minimax per dataset.
// Each alone would choose 2.05 / 1.80 (Gusto) and 2.00 / 1.10 (made-up): the multiplier agrees (2.05 kept). The few-market factor is 1.80 —
// GUSTO'S OWN CHOICE (Dominic, 30 Nov, forecast-5: the real history decides it, not the made-up one; was the minimax 1.15).
// Revisit as history grows.
export const RANGE_MULTIPLIER = 2.05, RANGE_SMALL_FACTOR = 1.80
export const SMALL_SAMPLE = 5
/** The calibrated range's bounds (unrounded): E ± multiplier × spread / 2 (× smallFactor under SMALL_SAMPLE markets), never below the units
 *  already ordered ahead. Shared by forecastMarket and the back-test's calibration, so both use one rule. */
export function rangeBounds(expected: number, spread: number, markets: number, aheadNow: number, model: { multiplier: number; smallFactor: number }): [number, number] {
  const half = model.multiplier * spread / 2 * (markets < SMALL_SAMPLE ? model.smallFactor : 1)
  const low = Math.max(aheadNow, expected - half)
  return [low, Math.max(low, expected + half)]
}
export const RANGE_TARGET = 0.75
export type ForecastOptions = { nowMs: number; minMarkets?: number; maxMarkets?: number; soldOutCap?: number; level?: Level; range?: RangeModel; raw?: boolean }

export type ForecastWarning =
  | { code: 'names_not_matched'; names: number; units: number }
  | { code: 'sold_out_raised'; dishes: number; guessed: number }
  | { code: 'sold_out_no_end'; dishes: number }
  | { code: 'late_confirm'; markets: number }
  | { code: 'deadline_passed' }
export type ForecastOption = { option: string; aheadNow: number; expected: number }
export type ForecastDish = { key: string; dish: string; aheadNow: number; expected: number; low: number; high: number; soldOutRaised: boolean; options: ForecastOption[] }
export type Forecast = {
  status: 'ok' | 'not_enough_history' | 'no_start'
  level: Level | null
  hoursBefore: number | null
  aheadNow: number
  expected: number | null
  low: number | null
  high: number | null
  /** How much of a market's units usually arrive ahead by this lead (the blend's weight). */
  usuallyAheadShare: number | null
  /** The spread the range is built on (units; the 20th–80th percentile width of the markets' own blends). */
  spread: number | null
  /** Only with `raw: true` (the back-test's calibration): the unrounded estimate, spread and market count. */
  raw?: { expected: number; spread: number; markets: number }
  marketsUsed: { count: number; dates: string[] }
  dishes: ForecastDish[]
  warnings: ForecastWarning[]
}

// ── names → lasting ids ───────────────────────────────────────────────────────────────────────────────────────────────────────────
export type MenuDish = { id: string; name: string; is_active: boolean | null }
/** A rename from forecast_change_log (kind dish_rename): the dish `id` was called `oldName` until `atMs`. */
export type Rename = { id: string; oldName: string; newName: string; atMs: number }
export type ResolvedDish = { key: string; dish: string; matched: boolean }

/** Orders store dish NAMES. A name is joined to the dish's lasting id: first a rename that says the dish was still called that when the line
 *  was placed (the earliest one after it), then today's menu (an active dish wins a shared name, as get_report does), else unmatched
 *  (`name:<name>`). The display name is the dish's name today. */
export function dishResolver(menu: MenuDish[], renames: Rename[]): (name: string, placedMs: number | null) => ResolvedDish {
  const byName = new Map<string, MenuDish>()
  for (const d of [...menu].sort((a, b) => Number(b.is_active !== false) - Number(a.is_active !== false))) if (!byName.has(d.name)) byName.set(d.name, d)
  const nameOf = new Map(menu.map(d => [d.id, d.name]))
  const sorted = [...renames].sort((a, b) => a.atMs - b.atMs)
  return (name, placedMs) => {
    const r = sorted.find(x => x.oldName === name && (placedMs == null || x.atMs > placedMs))
    const id = r?.id ?? byName.get(name)?.id
    if (!id) return { key: `name:${name}`, dish: name, matched: false }
    return { key: `id:${id}`, dish: nameOf.get(id) ?? r?.newName ?? name, matched: true }
  }
}

// ── small statistics ────────────────────────────────────────────────────────────────────────────────────────────────────────────
export function median(xs: number[]): number {
  const v = [...xs].sort((a, b) => a - b), n = v.length
  if (!n) return 0
  return n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2
}
function percentile(sorted: number[], p: number): number {
  const i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo)
}
/** The range of the Eᵣ: 20th–80th percentile; with 3–5 values the second lowest and second highest. */
export function middleRange(xs: number[]): [number, number] {
  const v = [...xs].sort((a, b) => a - b)
  if (v.length <= 2) return [v[0] ?? 0, v[v.length - 1] ?? 0]
  if (v.length <= 5) return [v[1], v[v.length - 2]]
  return [percentile(v, 0.2), percentile(v, 0.8)]
}
const round1 = (x: number) => Math.round(x * 10) / 10
const sumQty = (ls: HistLine[]) => ls.reduce((n, l) => n + l.qty, 0)

/** The comparison markets for a target, by Dominic's levels. */
export function comparisonMarkets(target: Pick<TargetMarket, 'startMs' | 'place' | 'weekday'>, history: HistMarket[], o: { minMarkets?: number; maxMarkets?: number; level?: Level } = {}): { level: Level | null; markets: HistMarket[] } {
  const min = o.minMarkets ?? 3, max = o.maxMarkets ?? 8
  const pool = history.filter(h => !h.isPrivate && h.startMs != null && target.startMs != null && h.startMs < target.startMs && sumQty(h.lines) > 0)
    .sort((a, b) => (b.startMs as number) - (a.startMs as number))
  const at: Record<Level, HistMarket[]> = {
    place: target.place ? pool.filter(h => h.place === target.place) : [],
    weekday: pool.filter(h => h.weekday === target.weekday),
    all: pool,
  }
  const order: Level[] = o.level ? [o.level] : ['place', 'weekday', 'all']
  for (const l of order) if (at[l].length >= min) return { level: l, markets: at[l].slice(0, max) }
  return { level: null, markets: [] }
}

/** Each dish's total at a market, raised where it sold out (§5). */
function adjustedTotals(h: HistMarket, cap: number): { perDish: Map<string, number>; raised: number; guessed: number; noEnd: number } {
  const perDish = new Map<string, number>()
  for (const l of h.lines) perDish.set(l.key, (perDish.get(l.key) ?? 0) + l.qty)
  let raised = 0, guessed = 0, noEnd = 0
  for (const [key, so] of Object.entries(h.soldOut)) {
    const units = perDish.get(key)
    if (!units || h.startMs == null) continue
    if (h.endMs == null) { noEnd++; continue }
    let at = so.atMs, guess = false
    if (at == null) {
      const times = h.lines.filter(l => l.key === key && l.placedMs != null).map(l => l.placedMs as number)
      if (!times.length) continue
      at = Math.max(...times); guess = true
    }
    const trading = h.endMs - h.startMs, until = at - h.startMs
    const factor = until <= 0 ? cap : Math.min(cap, trading / until)
    if (factor > 1) { perDish.set(key, units * factor); raised++; if (guess) guessed++ }
  }
  return { perDish, raised, guessed, noEnd }
}

/** 🔴 THE FORECAST of one market. */
export function forecastMarket(target: TargetMarket, history: HistMarket[], opts: ForecastOptions): Forecast {
  const cap = opts.soldOutCap ?? 2
  const aheadLines = target.lines.filter(l => l.placedMs == null || target.startMs == null || l.placedMs < Math.min(opts.nowMs, target.startMs))
  const aheadNow = sumQty(aheadLines)
  const aheadBy = (key: string) => sumQty(aheadLines.filter(l => l.key === key))
  const empty = (status: Forecast['status'], level: Level | null = null): Forecast => ({
    status, level, hoursBefore: target.startMs == null ? null : round1(Math.max(0, (target.startMs - opts.nowMs) / 3_600_000)), aheadNow,
    expected: null, low: null, high: null, usuallyAheadShare: null, spread: null, marketsUsed: { count: 0, dates: [] }, dishes: [], warnings: [],
  })
  if (target.startMs == null) return empty('no_start')
  const { level, markets } = comparisonMarkets(target, history, opts)
  if (!level) return empty('not_enough_history')

  const leadMs = Math.max(0, target.startMs - opts.nowMs)
  const warnings: ForecastWarning[] = []
  let raised = 0, guessed = 0, noEnd = 0, late = 0
  const rows = markets.map(r => {
    const adj = adjustedTotals(r, cap)
    raised += adj.raised; guessed += adj.guessed; noEnd += adj.noEnd
    const T = [...adj.perDish.values()].reduce((a, b) => a + b, 0)
    const cut = (r.startMs as number) - leadMs
    const open = r.openedMs == null || r.openedMs <= cut
    if (!open) late++
    const P = sumQty(r.lines.filter(l => l.placedMs != null && l.placedMs < cut))
    const E = open && P >= 3 ? aheadNow * T / P : T
    return { r, adj, T, P, open, E }
  })
  const w = (() => { const s = rows.filter(x => x.open && x.T > 0).map(x => Math.min(1, x.P / x.T)); return s.length ? median(s) : 0 })()
  const expected = w * median(rows.map(x => x.E)) + (1 - w) * median(rows.map(x => x.T))
  const blends = rows.map(x => w * x.E + (1 - w) * x.T).sort((a, b) => a - b)
  const spread = blends.length >= 2 ? percentile(blends, 0.8) - percentile(blends, 0.2) : 0
  const model = opts.range ?? { multiplier: RANGE_MULTIPLIER, smallFactor: RANGE_SMALL_FACTOR }
  let low: number, high: number
  if (model === 'forecast3') {
    [low, high] = middleRange(rows.map(x => x.E))
    low = Math.min(low, expected); high = Math.max(high, expected)
  } else {
    [low, high] = rangeBounds(expected, spread, rows.length, aheadNow, model)
  }
  if (raised) warnings.push({ code: 'sold_out_raised', dishes: raised, guessed })
  if (noEnd) warnings.push({ code: 'sold_out_no_end', dishes: noEnd })
  if (late) warnings.push({ code: 'late_confirm', markets: late })

  // Per dish, then options inside each dish.
  const totalAll = rows.reduce((n, x) => n + x.T, 0)
  const dishUnits = new Map<string, number>(), dishName = new Map<string, string>(), optUnits = new Map<string, Map<string, number>>(), rawDish = new Map<string, number>()
  for (const x of rows) {
    for (const [k, v] of x.adj.perDish) dishUnits.set(k, (dishUnits.get(k) ?? 0) + v)
    for (const l of x.r.lines) {
      dishName.set(l.key, l.dish)
      rawDish.set(l.key, (rawDish.get(l.key) ?? 0) + l.qty)
      const m = optUnits.get(l.key) ?? new Map<string, number>()
      for (const op of new Set(l.options)) m.set(op, (m.get(op) ?? 0) + l.qty)
      optUnits.set(l.key, m)
    }
  }
  for (const l of target.lines) if (!dishName.has(l.key)) dishName.set(l.key, l.dish)
  const raisedKeys = new Set(rows.flatMap(x => [...x.adj.perDish.entries()].filter(([k, v]) => v !== sumQty(x.r.lines.filter(l => l.key === k))).map(([k]) => k)))
  const dishes: ForecastDish[] = [...dishName.keys()].map(key => {
    const share = totalAll > 0 ? (dishUnits.get(key) ?? 0) / totalAll : 0
    const a = aheadBy(key)
    const exp = Math.max(a, expected * share)
    const opts2 = optUnits.get(key) ?? new Map<string, number>()
    const targetOpt = new Map<string, number>()
    for (const l of aheadLines.filter(l => l.key === key)) for (const op of new Set(l.options)) targetOpt.set(op, (targetOpt.get(op) ?? 0) + l.qty)
    const options = [...new Set([...opts2.keys(), ...targetOpt.keys()])].map(op => {
      const s = (rawDish.get(key) ?? 0) > 0 ? (opts2.get(op) ?? 0) / (rawDish.get(key) as number) : 0
      return { option: op, aheadNow: targetOpt.get(op) ?? 0, expected: Math.round(Math.max(targetOpt.get(op) ?? 0, exp * s)) }
    }).sort((x, y) => y.expected - x.expected || x.option.localeCompare(y.option))
    return { key, dish: dishName.get(key) as string, aheadNow: a, expected: Math.round(exp), low: Math.round(Math.max(a, low * share)), high: Math.round(Math.max(a, high * share)),
      soldOutRaised: raisedKeys.has(key), options }
  }).sort((x, y) => y.expected - x.expected || x.dish.localeCompare(y.dish))

  const unmatched = new Map<string, number>()
  for (const x of rows) for (const l of x.r.lines) if (l.key.startsWith('name:')) unmatched.set(l.key, (unmatched.get(l.key) ?? 0) + l.qty)
  if (unmatched.size) warnings.push({ code: 'names_not_matched', names: unmatched.size, units: [...unmatched.values()].reduce((a, b) => a + b, 0) })

  return {
    status: 'ok', level, hoursBefore: round1(leadMs / 3_600_000), aheadNow,
    expected: Math.round(expected), low: Math.round(low), high: Math.round(high), usuallyAheadShare: Math.round(w * 100) / 100, spread: round1(spread),
    ...(opts.raw ? { raw: { expected, spread, markets: rows.length } } : {}),
    marketsUsed: { count: markets.length, dates: markets.map(m => m.date) }, dishes, warnings,
  }
}
