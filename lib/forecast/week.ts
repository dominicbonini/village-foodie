// lib/forecast/week.ts — reports-layout-1 (26 December 2026, docs/reports-layout-1-report.md). "NEXT 7 DAYS — FOR BUYING STOCK" on
// Manage › Reports › Forecasts, from the outlook's markets (lib/forecast/outlook.ts get_market_outlook, every market in the next 7 days, each
// forecast on its own — model 2). PURE AND CLIENT-SAFE.
//   • one row per market: its expected orders (the range) and its three busiest dishes (by expected units, their ranges); a market with no
//     forecast (fewer than 3 comparable markets, a new pitch) says so;
//   • "This week: about {low}–{high} orders": the markets' ranges added up (markets with a forecast only);
//   • "Prep list for the week": each dish's expected range added up across the week's markets (dish names as the forecast keys them —
//     renames joined), busiest first; a CSV (lib/accounts/csv.ts's format: BOM, CRLF, a formula-looking cell made safe).
import { csvFile } from '@/lib/accounts/csv'

export type WeekDish = { key: string; dish: string; expected: number; low: number; high: number }
export type WeekForecast = { status: string; orders: { expected: number | null; low: number | null; high: number | null }; dishes: WeekDish[] }
export type WeekMarket = { event: { id: string; date: string; start: string | null; venue: string | null }; forecast: (WeekForecast & { model?: string }) | null }
export type WeekRow = { id: string; date: string; start: string | null; venue: string | null; low: number | null; high: number | null; expected: number | null; top: WeekDish[]; noForecast: boolean }

const okForecast = (f: WeekMarket['forecast']): f is WeekForecast =>
  !!f && f.status === 'ok' && f.orders.low != null && f.orders.high != null && f.orders.expected != null

export function weekRows(markets: readonly WeekMarket[]): WeekRow[] {
  return markets.map(m => {
    const f = okForecast(m.forecast) ? m.forecast : null
    const top = f ? [...f.dishes].sort((a, b) => b.expected - a.expected || b.high - a.high || a.dish.localeCompare(b.dish)).slice(0, 3) : []
    return { id: m.event.id, date: m.event.date, start: m.event.start, venue: m.event.venue, low: f?.orders.low ?? null, high: f?.orders.high ?? null,
      expected: f?.orders.expected ?? null, top, noForecast: !f }
  })
}

/** The week's orders: the forecast markets' ranges added up; null when no market has a forecast. */
export function weekTotal(markets: readonly WeekMarket[]): { low: number; high: number } | null {
  const fs = markets.map(m => m.forecast).filter(okForecast)
  if (!fs.length) return null
  return { low: fs.reduce((s, f) => s + (f.orders.low as number), 0), high: fs.reduce((s, f) => s + (f.orders.high as number), 0) }
}

/** Each dish's expected units added up across the week's forecast markets, busiest first (by the added-up expected figure). */
export function weekPrep(markets: readonly WeekMarket[]): { key: string; dish: string; low: number; high: number; expected: number; markets: number }[] {
  const by = new Map<string, { key: string; dish: string; low: number; high: number; expected: number; markets: number }>()
  for (const f of markets.map(m => m.forecast).filter(okForecast)) {
    for (const d of f.dishes) {
      const a = by.get(d.key) ?? { key: d.key, dish: d.dish, low: 0, high: 0, expected: 0, markets: 0 }
      a.low += d.low; a.high += d.high; a.expected += d.expected; a.markets++
      a.dish = d.dish                     // the latest market's name for a renamed dish
      by.set(d.key, a)
    }
  }
  return [...by.values()].sort((a, b) => b.expected - a.expected || b.high - a.high || a.dish.localeCompare(b.dish))
}

/** The week's prep list as a CSV: one row per dish — its name and the expected range (low, high). */
export function weekPrepCsv(markets: readonly WeekMarket[], header: { dish: string; low: string; high: string }): string {
  return csvFile([header.dish, header.low, header.high], weekPrep(markets).map(d => [d.dish, d.low, d.high]))
}
