// lib/forecast/review.ts — reports-layout-1 (26 December 2026, docs/reports-layout-1-report.md). "HOW CLOSE WERE WE? — LAST MARKETS" on
// Manage › Reports › Forecasts: the truck's latest recorded forecasts (forecast_snapshots, written at each market's start by the cron —
// lib/forecast/snapshots.ts) against what happened, each tagged In range / Busier / Quieter.
//   • Only snapshots the model produced (status ok) with their actual filled in, newest market first, at most `limit` (default 10).
//   • Markets that CLOSED EARLY or whose ORDERS STOPPED early are left out — model 2's own rule (forecast2.ts unusualReason, with no pool, so
//     the "very different" test is not applied: that one needs the other markets and is about history, not about a market's own record).
//   • Read-only. Owners and managers with 'forecasting' only (the route checks).
import { loadHistory, type OutlookTruck } from './outlook'
import { unusualReason } from './forecast2'
import { readSnapshots, type ReadDb } from './history'

export type ReviewTag = 'in_range' | 'busier' | 'quieter'
export type ReviewRow = { eventId: string; date: string; venue: string | null; expected: number; low: number; high: number; actual: number; tag: ReviewTag }
export const REVIEW_LIMIT = 10

/** In range when the actual is within the forecast's range (both ends included), Busier above it, Quieter below it. */
export function tagOf(low: number, high: number, actual: number): ReviewTag {
  return actual > high ? 'busier' : actual < low ? 'quieter' : 'in_range'
}

export async function forecastReview(db: ReadDb, truck: OutlookTruck, tz: string, now: Date, limit = REVIEW_LIMIT): Promise<ReviewRow[]> {
  const snaps = await readSnapshots(db, truck.id)            // newest first (by as_of), ok and filled only, at most 50
  if (!snaps.length) return []
  const dates = snaps.map(s => s.date).sort()
  const { history } = await loadHistory(db, truck, tz, now, dates[0], dates[dates.length - 1])
  const byId = new Map(history.map(h => [h.id, h]))
  const out: ReviewRow[] = []
  for (const s of snaps) {
    const m = byId.get(s.eventId)
    const why = m ? unusualReason(m, []) : null
    if (why === 'closed_early' || why === 'orders_stopped') continue
    out.push({ eventId: s.eventId, date: s.date, venue: s.venue, expected: s.expected, low: s.low, high: s.high, actual: s.actual, tag: tagOf(s.low, s.high, s.actual) })
    if (out.length >= limit) break
  }
  return out
}
