// lib/forecast/backtest.ts — forecast-3 (30 November 2026, docs/forecast-3-report.md); the range's width and calibration added by forecast-4
// (docs/forecast-4-report.md). THE BACK-TEST, pure: replay every past market as if it were upcoming, H hours before its start, with only the
// markets before it as history and only its own orders placed by then; compare the forecast with what it finally sold. ERROR FIGURES ONLY
// (no orders, names or customer data — Dominic, 29 Nov).
//   per lead H and per level (auto = the cascade; place / weekday / all forced; "ahead only" = what the prep alone shows):
//   n (markets forecast), MAE (mean absolute error, units), MAPE (mean absolute % error — swollen by small markets), WAPE (Σ|error| ÷ Σ actual,
//   the volume-weighted %), bias (mean signed error), how often the final total fell inside the forecast's range, and the range's width
//   (mean units, and Σ width ÷ Σ actual).
// 🔴 CALIBRATION (forecast-4): `calibrateRange` chooses the range's multiplier, then its small-sample factor, so the final total falls inside
//    the range about RANGE_TARGET (75 %) of the time — chosen so the WORST dataset (Gusto's real history, the made-up one) is nearest the
//    target (minimax), so neither decides alone; the point estimate is untouched.
import { forecastMarket, rangeBounds, SMALL_SAMPLE, RANGE_TARGET, type HistMarket, type Level, type RangeModel } from './forecast'
import { forecastMarket2, ordersOf, type Market2, type Forecast2Options } from './forecast2'

export type BacktestRow = { lead: number; level: Level | 'auto' | 'ahead_only'; n: number; mae: number | null; mape: number | null; wape: number | null
  bias: number | null; inRange: number | null; width: number | null; relWidth: number | null }

const r1 = (x: number) => Math.round(x * 10) / 10
const units = (m: HistMarket) => m.lines.reduce((n, l) => n + l.qty, 0)
const usable = (history: HistMarket[]) => history.filter(m => !m.isPrivate && m.startMs != null && units(m) > 0).sort((a, b) => (a.startMs as number) - (b.startMs as number))

export function backtest(history: HistMarket[], opts: { leads?: number[]; levels?: (Level | 'auto' | 'ahead_only')[]; range?: RangeModel } = {}): BacktestRow[] {
  const leads = opts.leads ?? [72, 24, 3, 0]
  const levels = opts.levels ?? ['auto', 'place', 'weekday', 'all', 'ahead_only']
  const markets = usable(history)
  const out: BacktestRow[] = []
  for (const lead of leads) {
    for (const level of levels) {
      const errs: { e: number; actual: number; inside: boolean | null; width: number | null }[] = []
      for (const m of markets) {
        const nowMs = (m.startMs as number) - lead * 3_600_000
        const actual = units(m)
        const sofar = m.lines.filter(l => l.placedMs != null && l.placedMs < nowMs)
        if (level === 'ahead_only') { errs.push({ e: sofar.reduce((n, l) => n + l.qty, 0) - actual, actual, inside: null, width: null }); continue }
        const f = forecastMarket({ id: m.id, date: m.date, weekday: m.weekday, place: m.place, startMs: m.startMs, lines: sofar },
          markets.filter(h => (h.startMs as number) < (m.startMs as number)), { nowMs, level: level === 'auto' ? undefined : level, range: opts.range })
        if (f.status !== 'ok' || f.expected == null) continue
        errs.push({ e: f.expected - actual, actual, inside: f.low != null && f.high != null ? actual >= f.low && actual <= f.high : null, width: f.low != null && f.high != null ? f.high - f.low : null })
      }
      const n = errs.length
      const ins = errs.filter(x => x.inside != null), wid = errs.filter(x => x.width != null)
      out.push({ lead, level, n,
        mae: n ? r1(errs.reduce((s, x) => s + Math.abs(x.e), 0) / n) : null,
        mape: n ? r1(100 * errs.reduce((s, x) => s + Math.abs(x.e) / x.actual, 0) / n) : null,
        wape: n ? r1(100 * errs.reduce((s, x) => s + Math.abs(x.e), 0) / errs.reduce((s, x) => s + x.actual, 0)) : null,
        bias: n ? r1(errs.reduce((s, x) => s + x.e, 0) / n) : null,
        inRange: ins.length ? Math.round(100 * ins.filter(x => x.inside).length / ins.length) : null,
        width: wid.length ? r1(wid.reduce((s, x) => s + (x.width as number), 0) / wid.length) : null,
        relWidth: wid.length ? r1(100 * wid.reduce((s, x) => s + (x.width as number), 0) / wid.reduce((s, x) => s + x.actual, 0)) : null })
    }
  }
  return out
}

// ── calibration ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** One back-tested forecast, reduced to what the range needs (no names, no orders). */
export type CalRecord = { dataset: string; lead: number; actual: number; expected: number; rounded: number; spread: number; markets: number; aheadNow: number }

/** The cascade's ("auto") forecasts of every usable market, at each lead, with their unrounded estimate and spread. */
export function calibrationRecords(dataset: string, history: HistMarket[], leads: number[] = [72, 24, 3]): CalRecord[] {
  const markets = usable(history), out: CalRecord[] = []
  for (const lead of leads) for (const m of markets) {
    const nowMs = (m.startMs as number) - lead * 3_600_000
    const sofar = m.lines.filter(l => l.placedMs != null && l.placedMs < nowMs)
    const f = forecastMarket({ id: m.id, date: m.date, weekday: m.weekday, place: m.place, startMs: m.startMs, lines: sofar },
      markets.filter(h => (h.startMs as number) < (m.startMs as number)), { nowMs, raw: true })
    if (f.status !== 'ok' || !f.raw) continue
    out.push({ dataset, lead, actual: units(m), expected: f.raw.expected, rounded: f.expected as number, spread: f.raw.spread, markets: f.raw.markets, aheadNow: f.aheadNow })
  }
  return out
}

/** In-range share and mean width of these records under a model — exactly forecastMarket's rule (rangeBounds, then rounding). */
export function scoreRange(records: CalRecord[], model: { multiplier: number; smallFactor: number }): { n: number; inRange: number | null; width: number | null } {
  if (!records.length) return { n: 0, inRange: null, width: null }
  let inside = 0, width = 0
  for (const r of records) {
    const [lo, hi] = rangeBounds(r.expected, r.spread, r.markets, r.aheadNow, model)
    const low = Math.round(lo), high = Math.round(hi)
    if (r.actual >= low && r.actual <= high) inside++
    width += high - low
  }
  return { n: records.length, inRange: inside / records.length, width: width / records.length }
}

const grid = (from: number, to: number, step: number) => { const out: number[] = []; for (let x = from; x <= to + 1e-9; x += step) out.push(Math.round(x * 100) / 100); return out }
/** The value on the grid whose WORST dataset is nearest the target (minimax over datasets, so no one dataset can pull the others off it); ties
 *  → the nearer mean, then the narrower (the smaller value). */
function pick(datasets: string[], score: (d: string, v: number) => number | null, values: number[], target: number): { value: number; inRange: number | null } {
  let best: { value: number; inRange: number | null; worst: number; meanGap: number } | null = null
  for (const v of values) {
    const s = datasets.map(d => score(d, v)).filter((x): x is number => x != null)
    if (!s.length) continue
    const worst = Math.max(...s.map(x => Math.abs(x - target))), mean = s.reduce((a, b) => a + b, 0) / s.length, meanGap = Math.abs(mean - target)
    if (!best || worst < best.worst - 1e-12 || (Math.abs(worst - best.worst) <= 1e-12 && meanGap < best.meanGap - 1e-12)) best = { value: v, inRange: mean, worst, meanGap }
  }
  return best ? { value: best.value, inRange: best.inRange } : { value: values[0], inRange: null }
}

export type Calibration = {
  target: number; multiplier: number; smallFactor: number; smallFactorUnconstrained: number
  /** The same choice made on each dataset alone (a check that no one dataset decides). */
  alone: Record<string, { multiplier: number; smallFactor: number }>
  records: Record<string, { large: number; small: number }>
}
/** 🔴 Choose the multiplier on the forecasts with ≥ SMALL_SAMPLE comparison markets, then the small-sample factor (at least `minSmallFactor`,
 *  so a forecast from fewer markets is always WIDER) on those with fewer — minimax over the datasets. */
export function calibrateRange(records: CalRecord[], opts: { target?: number; minSmallFactor?: number } = {}): Calibration {
  const target = opts.target ?? RANGE_TARGET, minF = opts.minSmallFactor ?? 1.1
  const datasets = [...new Set(records.map(r => r.dataset))]
  const large = (d: string) => records.filter(r => r.dataset === d && r.markets >= SMALL_SAMPLE), small = (d: string) => records.filter(r => r.dataset === d && r.markets < SMALL_SAMPLE)
  const mGrid = grid(0.1, 8, 0.05), fGrid = grid(1, 4, 0.05)
  const choose = (ds: string[]) => {
    const m = pick(ds, (d, v) => scoreRange(large(d), { multiplier: v, smallFactor: 1 }).inRange, mGrid, target).value
    const fFree = pick(ds, (d, v) => scoreRange(small(d), { multiplier: m, smallFactor: v }).inRange, fGrid, target).value
    return { multiplier: m, smallFactor: Math.max(minF, fFree), fFree }
  }
  const all = choose(datasets)
  return {
    target, multiplier: all.multiplier, smallFactor: all.smallFactor, smallFactorUnconstrained: all.fFree,
    alone: Object.fromEntries(datasets.map(d => { const c = choose([d]); return [d, { multiplier: c.multiplier, smallFactor: c.smallFactor }] })),
    records: Object.fromEntries(datasets.map(d => [d, { large: large(d).length, small: small(d).length }])),
  }
}

// ── forecast-ui-1 (24 December 2026): THREE MODELS SIDE BY SIDE — a simple historical average, model 1 (forecast.ts) and model 2
// (forecast2.ts) — on the ORDERS TOTAL and on DISHES, rolling and without future leakage: each past market is forecast H hours before its start
// from the markets before it only, with only its own orders placed by then. Scored on the markets where all three forecast (≥ 3 earlier
// markets each), so the rows compare like with like. ERROR FIGURES ONLY.
//   • Historical average: the mean of the last 8 earlier public markets (orders; per dish its mean units, 0 where absent); range = their
//     20th–80th percentile.
//   • Model 1 on orders: model 1's own arithmetic run on one line per order (its range constants as they are).
//   • Dishes: every dish forecast or sold at the market (a dish removed from the menu today is NOT left out here — that would use today's
//     menu on the past), error per (market, dish).
export type ModelKey = 'hist_avg' | 'v1' | 'v2'
export type CompareRow = { lead: number; model: ModelKey; measure: 'orders' | 'dishes'; n: number; mae: number | null; bias: number | null; coverage: number | null; width: number | null; relWidth: number | null }
function pct(sorted: number[], p: number): number {
  if (!sorted.length) return 0
  const i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo)
}
const asOrderLines = (m: HistMarket): HistMarket => ({ ...m, lines: ordersOf(m.lines).map(o => ({ key: '__order', dish: '__order', qty: 1, options: [], placedMs: o.placedMs })), soldOut: {} })
type Err = { e: number; actual: number; inside: boolean; width: number }
function score(lead: number, model: ModelKey, measure: 'orders' | 'dishes', errs: Err[]): CompareRow {
  const n = errs.length
  return { lead, model, measure, n,
    mae: n ? Math.round(100 * errs.reduce((s, x) => s + Math.abs(x.e), 0) / n) / 100 : null,
    bias: n ? Math.round(100 * errs.reduce((s, x) => s + x.e, 0) / n) / 100 : null,
    coverage: n ? Math.round(100 * errs.filter(x => x.inside).length / n) : null,
    width: n ? Math.round(100 * errs.reduce((s, x) => s + x.width, 0) / n) / 100 : null,
    relWidth: n ? Math.round(100 * errs.reduce((s, x) => s + x.width, 0) / Math.max(1, errs.reduce((s, x) => s + x.actual, 0))) : null }
}
export function compareModels(history: Market2[], opts: { leads?: number[]; v2?: Partial<Forecast2Options>; onlyUsual?: boolean } = {}): CompareRow[] {
  const leads = opts.leads ?? [72, 24, 3, 0]
  const markets = usable(history) as Market2[]
  const out: CompareRow[] = []
  for (const lead of leads) {
    const errs: Record<ModelKey, { orders: Err[]; dishes: Err[] }> = { hist_avg: { orders: [], dishes: [] }, v1: { orders: [], dishes: [] }, v2: { orders: [], dishes: [] } }
    for (const m of markets) {
      const nowMs = (m.startMs as number) - lead * 3_600_000
      const before = markets.filter(h => (h.startMs as number) < (m.startMs as number))
      if (before.length < 3) continue
      const sofar = m.lines.filter(l => l.placedMs != null && l.placedMs < nowMs)
      const target = { id: m.id, date: m.date, weekday: m.weekday, place: m.place, startMs: m.startMs, lines: sofar }
      const f1u = forecastMarket(target, before, { nowMs })
      const f1o = forecastMarket({ ...target, lines: asOrderLines({ ...m, lines: sofar }).lines }, before.map(asOrderLines), { nowMs })
      const f2 = forecastMarket2({ ...target, pitchId: m.pitchId ?? null, endMs: m.endMs }, before, { nowMs, ...(opts.v2 ?? {}) })
      if (f1u.status !== 'ok' || f1o.status !== 'ok' || f2.status !== 'ok' || f2.orders.expected == null) continue
      const actualOrders = ordersOf(m.lines).length
      const actualDish = new Map<string, number>()
      for (const l of m.lines) actualDish.set(l.key, (actualDish.get(l.key) ?? 0) + l.qty)
      // Historical average.
      const last = [...before].sort((a, b) => (b.startMs as number) - (a.startMs as number)).slice(0, 8)
      const oT = last.map(h => ordersOf(h.lines).length).sort((a, b) => a - b)
      const avg = oT.reduce((s, x) => s + x, 0) / oT.length
      const hLow = Math.min(Math.round(pct(oT, 0.2)), Math.round(avg)), hHigh = Math.max(Math.round(pct(oT, 0.8)), Math.round(avg))
      errs.hist_avg.orders.push({ e: Math.round(avg) - actualOrders, actual: actualOrders, inside: actualOrders >= hLow && actualOrders <= hHigh, width: hHigh - hLow })
      errs.v1.orders.push({ e: (f1o.expected as number) - actualOrders, actual: actualOrders, inside: actualOrders >= (f1o.low as number) && actualOrders <= (f1o.high as number), width: (f1o.high as number) - (f1o.low as number) })
      errs.v2.orders.push({ e: f2.orders.expected - actualOrders, actual: actualOrders, inside: actualOrders >= (f2.orders.low as number) && actualOrders <= (f2.orders.high as number), width: (f2.orders.high as number) - (f2.orders.low as number) })
      // Dishes: the union of what each model forecast and what was sold.
      const keys = new Set<string>([...actualDish.keys(), ...f1u.dishes.map(d => d.key), ...f2.dishes.map(d => d.key)])
      const per = (h: HistMarket, k: string) => h.lines.filter(l => l.key === k).reduce((s, l) => s + l.qty, 0)
      for (const k of keys) {
        const actual = actualDish.get(k) ?? 0
        const hv = last.map(h => per(h, k)).sort((a, b) => a - b)
        const ha = Math.round(hv.reduce((s, x) => s + x, 0) / hv.length)
        const hl = Math.min(Math.round(pct(hv, 0.2)), ha), hh = Math.max(Math.round(pct(hv, 0.8)), ha)
        errs.hist_avg.dishes.push({ e: ha - actual, actual, inside: actual >= hl && actual <= hh, width: hh - hl })
        const d1 = f1u.dishes.find(d => d.key === k), d2 = f2.dishes.find(d => d.key === k)
        const v1 = d1 ?? { expected: 0, low: 0, high: 0 }, v2 = d2 ?? { expected: 0, low: 0, high: 0 }
        errs.v1.dishes.push({ e: v1.expected - actual, actual, inside: actual >= v1.low && actual <= v1.high, width: v1.high - v1.low })
        errs.v2.dishes.push({ e: v2.expected - actual, actual, inside: actual >= v2.low && actual <= v2.high, width: v2.high - v2.low })
      }
    }
    for (const model of ['hist_avg', 'v1', 'v2'] as ModelKey[]) for (const measure of ['orders', 'dishes'] as const) out.push(score(lead, model, measure, errs[model][measure]))
  }
  return out
}

/** Model 2's back-tested forecasts, reduced to what its two ranges need (orders; and each dish), for the calibration. */
export type CalRecord2 = { dataset: string; lead: number; markets: number; orders: { actual: number; expected: number; spread: number; aheadNow: number }; dishes: { actual: number; expected: number; spread: number; aheadNow: number }[] }
export function calibrationRecords2(dataset: string, history: Market2[], leads: number[] = [72, 24, 3]): CalRecord2[] {
  const markets = usable(history) as Market2[], out: CalRecord2[] = []
  for (const lead of leads) for (const m of markets) {
    const nowMs = (m.startMs as number) - lead * 3_600_000
    const sofar = m.lines.filter(l => l.placedMs != null && l.placedMs < nowMs)
    const f = forecastMarket2({ id: m.id, date: m.date, weekday: m.weekday, place: m.place, startMs: m.startMs, lines: sofar, pitchId: m.pitchId ?? null, endMs: m.endMs },
      markets.filter(h => (h.startMs as number) < (m.startMs as number)), { nowMs, raw: true })
    if (f.status !== 'ok' || !f.raw) continue
    const actualDish = new Map<string, number>()
    for (const l of m.lines) actualDish.set(l.key, (actualDish.get(l.key) ?? 0) + l.qty)
    out.push({ dataset, lead, markets: f.raw.markets,
      orders: { actual: ordersOf(m.lines).length, expected: f.raw.orders.expected, spread: f.raw.orders.spread, aheadNow: f.orders.aheadNow },
      dishes: f.raw.dishes.map(d => ({ actual: actualDish.get(d.key) ?? 0, expected: d.expected, spread: d.spread, aheadNow: d.aheadNow })) })
  }
  return out
}
/** Calibrate one of model 2's ranges ('orders' or 'dishes') as forecast-4/-5 calibrated model 1's: the multiplier on forecasts with
 *  ≥ SMALL_SAMPLE markets, then the few-market factor (≥ 1.10) on those with fewer — by minimax over the datasets, or by one dataset alone
 *  (`from` / `smallFrom`: forecast-5's rule, the real history decides). forecast-ui-1 uses Gusto alone for both (the made-up history
 *  over-covers and pulled Gusto's coverage down to 55 %). */
export function calibrateRange2(records: CalRecord2[], which: 'orders' | 'dishes', opts: { target?: number; smallFrom?: string; from?: string } = {}) {
  const target = opts.target ?? RANGE_TARGET
  const items = (rs: CalRecord2[]) => rs.flatMap(r => (which === 'orders' ? [r.orders] : r.dishes).map(x => ({ ...x, markets: r.markets })))
  const scoreOf = (rs: CalRecord2[], model: { multiplier: number; smallFactor: number }) => {
    const xs = items(rs)
    if (!xs.length) return null
    let inside = 0, width = 0
    for (const x of xs) { const [lo, hi] = rangeBounds(x.expected, x.spread, x.markets, x.aheadNow, model); const l = Math.round(lo), h = Math.round(hi); if (x.actual >= l && x.actual <= h) inside++; width += h - l }
    return { n: xs.length, inRange: inside / xs.length, width: width / xs.length }
  }
  const datasets = [...new Set(records.map(r => r.dataset))]
  const large = (d: string) => records.filter(r => r.dataset === d && r.markets >= SMALL_SAMPLE), small = (d: string) => records.filter(r => r.dataset === d && r.markets < SMALL_SAMPLE)
  const m = pick(opts.from ? [opts.from] : datasets, (d, v) => scoreOf(large(d), { multiplier: v, smallFactor: 1 })?.inRange ?? null, grid(0.1, 8, 0.05), target).value
  const smallSets = opts.smallFrom ? [opts.smallFrom] : datasets
  const fFree = pick(smallSets, (d, v) => scoreOf(small(d), { multiplier: m, smallFactor: v })?.inRange ?? null, grid(1, 4, 0.05), target).value
  const chosen = { multiplier: m, smallFactor: Math.max(1.1, fFree) }
  const figures = Object.fromEntries(datasets.map(d => [d, { large: scoreOf(large(d), chosen), small: scoreOf(small(d), chosen), all: scoreOf(records.filter(r => r.dataset === d), chosen) }]))
  return { which, target, ...chosen, smallFactorUnconstrained: fFree, figures }
}
