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
