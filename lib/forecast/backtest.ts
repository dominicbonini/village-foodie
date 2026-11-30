// lib/forecast/backtest.ts — forecast-3 (30 November 2026, docs/forecast-3-report.md). THE BACK-TEST, pure: replay every past market as if it
// were upcoming, H hours before its start, with only the markets before it as history and only its own orders placed by then; compare the
// forecast with what it finally sold. Reported as ERROR FIGURES ONLY (no orders, names or customer data — Dominic, 29 Nov).
//   per lead H and per level (auto = the cascade; place / weekday / all forced; "ahead only" = what the prep alone shows):
//   n (markets forecast), MAE (mean absolute error, units), MAPE (mean absolute % error — swollen by small markets), WAPE (Σ|error| ÷ Σ actual,
//   the volume-weighted %), bias (mean signed error), and how often the final total fell inside the forecast's range.
import { forecastMarket, type HistMarket, type Level } from './forecast'

export type BacktestRow = { lead: number; level: Level | 'auto' | 'ahead_only'; n: number; mae: number | null; mape: number | null; wape: number | null; bias: number | null; inRange: number | null }

const r1 = (x: number) => Math.round(x * 10) / 10
const units = (m: HistMarket) => m.lines.reduce((n, l) => n + l.qty, 0)

export function backtest(history: HistMarket[], opts: { leads?: number[]; levels?: (Level | 'auto' | 'ahead_only')[] } = {}): BacktestRow[] {
  const leads = opts.leads ?? [72, 24, 3, 0]
  const levels = opts.levels ?? ['auto', 'place', 'weekday', 'all', 'ahead_only']
  const markets = history.filter(m => !m.isPrivate && m.startMs != null && units(m) > 0).sort((a, b) => (a.startMs as number) - (b.startMs as number))
  const out: BacktestRow[] = []
  for (const lead of leads) {
    for (const level of levels) {
      const errs: { e: number; actual: number; inside: boolean | null }[] = []
      for (const m of markets) {
        const nowMs = (m.startMs as number) - lead * 3_600_000
        const actual = units(m)
        const sofar = m.lines.filter(l => l.placedMs != null && l.placedMs < nowMs)
        if (level === 'ahead_only') { errs.push({ e: sofar.reduce((n, l) => n + l.qty, 0) - actual, actual, inside: null }); continue }
        const f = forecastMarket({ id: m.id, date: m.date, weekday: m.weekday, place: m.place, startMs: m.startMs, lines: sofar },
          markets.filter(h => (h.startMs as number) < (m.startMs as number)), { nowMs, level: level === 'auto' ? undefined : level })
        if (f.status !== 'ok' || f.expected == null) continue
        errs.push({ e: f.expected - actual, actual, inside: f.low != null && f.high != null ? actual >= f.low && actual <= f.high : null })
      }
      const n = errs.length
      const ins = errs.filter(x => x.inside != null)
      out.push({ lead, level, n,
        mae: n ? r1(errs.reduce((s, x) => s + Math.abs(x.e), 0) / n) : null,
        mape: n ? r1(100 * errs.reduce((s, x) => s + Math.abs(x.e) / x.actual, 0) / n) : null,
        wape: n ? r1(100 * errs.reduce((s, x) => s + Math.abs(x.e), 0) / errs.reduce((s, x) => s + x.actual, 0)) : null,
        bias: n ? r1(errs.reduce((s, x) => s + x.e, 0) / n) : null,
        inRange: ins.length ? Math.round(100 * ins.filter(x => x.inside).length / ins.length) : null })
    }
  }
  return out
}
