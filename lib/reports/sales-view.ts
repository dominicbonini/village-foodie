// lib/reports/sales-view.ts — reports-one-1 (29 December 2026, docs/reports-one-1-report.md): REPORTS › SALES AS ONE REPORT — the pure
// pieces, so scripts/reports-one-1.cjs can drive them. PURE AND CLIENT-SAFE: no React, no clock (today is passed in), no database.
//   • the date chips: Today · Yesterday · This week · Last week · This month · Last month (weeks start on the locale's first day — Monday in
//     GB). reports-one-2: Today and Yesterday are TRADING days — the screen passes the trading day (lib/accounting/model.ts tradingDayOf,
//     the accounting send's 04:00 cut-off) as `today`, so a market running past midnight is one day;
//   • the period before, for "▲ 12% on the week before" / "on the month before" / "on the previous 7 days";
//   • By day: one row per trading day (the order's event date — the report reads orders by event date, as the import files do), its markets,
//     orders, sales, profit on items and the accounting status; and how many days in the dates were closed;
//   • What sold and How customers paid over the same orders;
//   • the Daily VAT totals file's whole periods (france-records-1's periods: a month, two months or a third of a month).
import type { AccountRow, PaidSplit } from '@/lib/accounts/ledger'
import { periodContaining, type PeriodKind } from '@/lib/accounts/periods'

export type ChipKey = 'today' | 'yesterday' | 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth' | 'custom'
export const CHIP_KEYS: readonly Exclude<ChipKey, 'custom'>[] = ['today', 'yesterday', 'thisWeek', 'lastWeek', 'thisMonth', 'lastMonth']
/** reports-one-2: one day on its own — no "▲ x% on the … before" (one market isn't comparable with the day before). */
export const isDayChip = (k: ChipKey): boolean => k === 'today' || k === 'yesterday'
export interface Range { from: string; to: string }

const pad = (n: number) => String(n).padStart(2, '0')
const ymdOf = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
const at = (ymd: string) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, (m || 1) - 1, d || 1)) }
export const addDays = (ymd: string, n: number) => { const d = at(ymd); d.setUTCDate(d.getUTCDate() + n); return ymdOf(d) }
export const daysBetween = (a: string, b: string) => Math.round((at(b).getTime() - at(a).getTime()) / 86_400_000) + 1
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()   // m 1–12

/** The locale's first day of the week, 1 = Monday … 7 = Sunday (Intl's weekInfo; Monday where the engine doesn't say). */
export function weekStartDay(locale: string): number {
  try {
    const L = new Intl.Locale(locale) as Intl.Locale & { weekInfo?: { firstDay: number }; getWeekInfo?: () => { firstDay: number } }
    const info = typeof L.getWeekInfo === 'function' ? L.getWeekInfo() : L.weekInfo
    if (info && info.firstDay >= 1 && info.firstDay <= 7) return info.firstDay
  } catch { /* an engine without Intl.Locale */ }
  return 1
}
/** The week (first day … last day) that holds `day`. */
export function weekOf(day: string, firstDay: number): Range {
  const dow = ((at(day).getUTCDay() + 6) % 7) + 1                              // 1 = Monday … 7 = Sunday
  const back = (dow - firstDay + 7) % 7
  const from = addDays(day, -back)
  return { from, to: addDays(from, 6) }
}
/** A chip's dates; never past today (This week / This month end today). */
export function chipRange(key: Exclude<ChipKey, 'custom'>, today: string, firstDay: number): Range {
  const [y, m] = today.split('-').map(Number)
  if (key === 'today') return { from: today, to: today }
  if (key === 'yesterday') { const d = addDays(today, -1); return { from: d, to: d } }
  if (key === 'thisWeek') return { from: weekOf(today, firstDay).from, to: today }
  if (key === 'lastWeek') return weekOf(addDays(weekOf(today, firstDay).from, -1), firstDay)
  if (key === 'thisMonth') return { from: `${y}-${pad(m)}-01`, to: today }
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1
  return { from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-${pad(daysInMonth(py, pm))}` }
}
/** Which chip a range is (custom when none). The first match in CHIP_KEYS' order wins (on a Monday, Today before This week). */
export function chipOf(r: Range, today: string, firstDay: number): ChipKey {
  for (const k of CHIP_KEYS) { const c = chipRange(k, today, firstDay); if (c.from === r.from && c.to === r.to) return k }
  return 'custom'
}

export type CompareBasis = 'day' | 'week' | 'month' | 'days'
/** The period before, to compare with: the same days of the week before (This week, Last week), the same days of the month before (This
 *  month: 1st … today's date, capped at that month's end; Last month: the whole month before), otherwise the n days just before. */
export function comparisonRange(key: ChipKey, r: Range): Range & { basis: CompareBasis; days: number } {
  const n = daysBetween(r.from, r.to)
  if (key === 'today' || key === 'yesterday') return { from: addDays(r.from, -1), to: addDays(r.to, -1), basis: 'day', days: n }   // read, never shown
  if (key === 'thisWeek' || key === 'lastWeek') return { from: addDays(r.from, -7), to: addDays(r.to, -7), basis: 'week', days: n }
  if (key === 'thisMonth' || key === 'lastMonth') {
    const [y, m] = r.from.split('-').map(Number)
    const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1
    const last = daysInMonth(py, pm)
    const toDay = key === 'lastMonth' ? last : Math.min(Number(r.to.split('-')[2]), last)
    return { from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-${pad(toDay)}`, basis: 'month', days: n }
  }
  return { from: addDays(r.from, -n), to: addDays(r.from, -1), basis: 'days', days: n }
}
/** The change as a fraction (0.12 = 12% up), or null when there is nothing to compare with. */
export const changeOf = (now: number, before: number): number | null => (before > 0 ? (now - before) / before : null)

// ── the orders the screen holds (get_report's rows) ────────────────────────────────────────────────────────────────────────────────────
export interface ReportOrder {
  order_key: string; id?: string | number | null; status?: string | null; total?: number | string | null; created_at?: string | null
  event_date?: string | null; event_id?: string | null; customer_email?: string | null
  items?: unknown; tip_minor?: number | string | null
}
export interface EventInfo { venue_name: string | null; town?: string | null }
const CANCELLED = new Set(['cancelled', 'rejected'])
export const isCancelled = (o: { status?: string | null }) => CANCELLED.has(String(o.status ?? ''))
/** An order's market: its event's venue (trimmed); '' when it has none. */
export const marketOf = (eventId: string | null | undefined, eventDate: string | null | undefined, events: Record<string, EventInfo>, byDate: Record<string, EventInfo>) =>
  ((eventId && events[eventId]?.venue_name) || (eventDate && byDate[eventDate]?.venue_name) || '').trim()

export interface DayRow {
  day: string
  markets: string[]
  orders: number
  salesMinor: number
  /** net − the cost of the dishes that have one; null when no dish sold that day has a cost. */
  profitMinor: number | null
  paid: PaidSplit
  orderKeys: string[]
  /** each market's orders and sales that day */
  byMarket: { market: string; orders: number; salesMinor: number }[]
}
const emptyPaid = (): PaidSplit => ({ online: 0, card: 0, cash: 0, unmarked: 0 })

/** One row per trading day with orders, oldest first. `rows` are the accounts' rows the screen keeps (staff have none: then `orders`, with
 *  each order's total as its sales and no profit). */
export function byDay(input: { rows: readonly AccountRow[] | null; orders: readonly ReportOrder[]; marketOfRow: (eventId: string | null, eventDate: string | null) => string; minorOf: (o: ReportOrder) => number }): DayRow[] {
  const map = new Map<string, DayRow & { dishes: number; dishesWithCost: number; netMinor: number; costMinor: number; m: Map<string, { orders: number; salesMinor: number }> }>()
  const get = (day: string) => {
    let d = map.get(day)
    if (!d) { d = { day, markets: [], orders: 0, salesMinor: 0, profitMinor: null, paid: emptyPaid(), orderKeys: [], byMarket: [], dishes: 0, dishesWithCost: 0, netMinor: 0, costMinor: 0, m: new Map() }; map.set(day, d) }
    return d
  }
  if (input.rows) {
    for (const r of input.rows) {
      const day = r.eventDate || r.date
      if (!day) continue
      const d = get(day)
      const market = input.marketOfRow(r.eventId, r.eventDate)
      d.orders++; if (!r.cancelled) d.orderKeys.push(r.orderKey)   // counted as the totals count them (summarise: every row)
      d.salesMinor += r.grossMinor; d.netMinor += r.netMinor; d.costMinor += r.costMinor; d.dishes += r.dishes; d.dishesWithCost += r.dishesWithCost
      for (const k of ['online', 'card', 'cash', 'unmarked'] as const) d.paid[k] += r.paid?.[k] ?? 0
      const mm = d.m.get(market) ?? { orders: 0, salesMinor: 0 }
      mm.orders++
      mm.salesMinor += r.grossMinor; d.m.set(market, mm)
    }
  } else {
    for (const o of input.orders) {
      if (isCancelled(o) || !o.event_date) continue
      const d = get(o.event_date)
      const market = input.marketOfRow(o.event_id ?? null, o.event_date ?? null)
      d.orders++; d.orderKeys.push(o.order_key); d.salesMinor += input.minorOf(o)
      const mm = d.m.get(market) ?? { orders: 0, salesMinor: 0 }
      mm.orders++; mm.salesMinor += input.minorOf(o); d.m.set(market, mm)
    }
  }
  return [...map.values()].filter(d => d.orders > 0 || d.salesMinor !== 0).sort((a, b) => a.day.localeCompare(b.day)).map(d => ({
    day: d.day, orders: d.orders, salesMinor: d.salesMinor, paid: d.paid, orderKeys: d.orderKeys,
    profitMinor: input.rows && d.dishesWithCost > 0 ? d.netMinor - d.costMinor : null,
    byMarket: [...d.m.entries()].map(([market, v]) => ({ market, ...v })).sort((a, b) => b.salesMinor - a.salesMinor),
    markets: [...d.m.keys()].filter(Boolean).sort(),
  }))
}
/** How many days in the dates (up to today) had no trading. */
export function closedDays(r: Range, today: string, tradingDays: readonly string[]): number {
  const end = r.to < today ? r.to : today
  if (end < r.from) return 0
  const set = new Set(tradingDays)
  let n = 0
  for (let d = r.from; d <= end; d = addDays(d, 1)) if (!set.has(d)) n++
  return n
}
/** The four payment ways, added up. */
export function paidTotals(rows: readonly { paid?: PaidSplit }[]): PaidSplit {
  const t = emptyPaid()
  for (const r of rows) for (const k of ['online', 'card', 'cash', 'unmarked'] as const) t[k] += r.paid?.[k] ?? 0
  return t
}
/** What sold: every dish over the orders (cancelled left out), most sold first (then by sales, then by name). */
export function itemsSold(orders: readonly ReportOrder[]): { name: string; qty: number; revenue: number }[] {
  const m = new Map<string, { qty: number; revenue: number }>()
  for (const o of orders) {
    if (isCancelled(o)) continue
    for (const it of (Array.isArray(o.items) ? o.items : []) as { name?: unknown; quantity?: unknown; unit_price?: unknown }[]) {
      if (typeof it?.name !== 'string' || !it.name) continue
      const q = Math.max(1, Number(it.quantity) || 1)
      const v = m.get(it.name) ?? { qty: 0, revenue: 0 }
      v.qty += q; v.revenue += (Number(it.unit_price) || 0) * q; m.set(it.name, v)
    }
  }
  return [...m.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.qty - a.qty || b.revenue - a.revenue || a.name.localeCompare(b.name))
}

// ── the accounting status column ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type HistStatus = 'sent' | 'draft' | 'failed' | 'paused' | 'nothing' | 'not_trading' | 'waiting' | 'sending' | null
export type DayBadge = 'in' | 'draft' | 'tomorrow' | 'attention' | null
/** The By day status for a trading day: "✓ In Xero", "Draft in Xero", "Sends tomorrow" (complete and going at the next run, or still in
 *  progress with the connection on) or "! Needs attention" (failed, paused, an event left open, or finished but not going because the
 *  connection was lost). Nothing for a day the history doesn't know or that has nothing to send. */
export function dayBadge(h: { status: HistStatus; summary: unknown; totalMinor: number | null } | undefined, connection: 'active' | 'paused' | 'revoked' | null): DayBadge {
  if (!connection) return null
  if (!h) return connection === 'active' ? 'tomorrow' : null
  switch (h.status) {
    case 'sent': return 'in'
    case 'draft': return 'draft'
    case 'sending': return 'tomorrow'
    case 'failed': case 'paused': case 'waiting': return 'attention'
    case 'nothing': case 'not_trading': return null
  }
  if (!h.summary) return connection === 'active' ? 'tomorrow' : null            // still in progress
  return (h.totalMinor ?? 0) > 0 && connection !== 'active' ? 'attention' : null
}

/** The Daily VAT totals file covers whole periods (the truck's VAT returns are filed per period: a month; for France, two months under
 *  franchise en base or thirds of a month under réel normal monthly — lib/accounts/periods.ts). The chosen dates are widened to the whole
 *  period(s) they touch; `widened` says whether that changed them. */
export function dailyTotalsSpan(kind: PeriodKind, r: Range): Range & { widened: boolean; periods: number } {
  const from = periodContaining(kind, r.from).from, to = periodContaining(kind, r.to).to
  let periods = 0
  for (let d = from; d <= to; d = addDays(periodContaining(kind, d).to, 1)) periods++
  return { from, to, widened: from !== r.from || to !== r.to, periods }
}
