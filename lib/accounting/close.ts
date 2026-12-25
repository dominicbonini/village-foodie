// lib/accounting/close.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): CLOSING TRADING DAYS — the one place a daily
// summary is built from the orders and frozen (accounting_days, accounting_documents, accounting_order_snapshots through the atomic
// accounting_close_day). The import files and the Xero / QuickBooks posting both call `closeDays` and then read the frozen days, so a
// file and a posting can never disagree, and a day downloaded or sent once is never changed.
//
// SERVER ONLY in practice (a store reads the database); the logic itself is plain and runs over the harness's in-memory store.
//   • Only COMPLETE days close (lib/accounting/model.ts dayComplete), oldest first.
//   • A day's own orders: every order whose trading day it is and that has never been accounted (no snapshot) — so an order whose
//     event moved to another date is never counted twice.
//   • Its adjustment: every order already accounted (a snapshot from an earlier day) that changed ON this day — its last update or its
//     newest payment row falls inside this trading day — and whose share now differs from the snapshot. A change made on a later day
//     waits for that day.
//   • Orders in another currency than the truck's are left out and counted in the audit.
import { buildDay, orderShare, sameShare, dayComplete, addDays, tradingDayOf, wallToInstant, CUTOFF_HOUR,
  type AccEvent, type AccOrder, type AccPayment, type DaySummary, type Share } from '@/lib/accounting/model'
import type { TaxRule } from '@/lib/accounts/ledger'

export interface TruckBooks {
  id: string
  currency: string
  timeZone: string
  rule: TaxRule
}
export interface Snapshot { order_key: string; trading_day: string; share: Share; accounted_in: string }
export interface ClosedDay { trading_day: string; summary: DaySummary }

/** What closing needs from the database (lib/accounting/store.ts; the harness has an in-memory one). */
export interface CloseStore {
  /** Orders whose event date is within [from, to] (the trading day can be the day before the date a late order carries). */
  ordersByEventDate(truckId: string, from: string, to: string): Promise<AccOrder[]>
  /** Orders updated within [fromIso, toIso). */
  ordersUpdatedBetween(truckId: string, fromIso: string, toIso: string): Promise<AccOrder[]>
  ordersByKeys(truckId: string, keys: string[]): Promise<AccOrder[]>
  /** Payment rows (live, succeeded, reversal pairs removed) of these orders. */
  paymentsFor(truckId: string, keys: string[]): Promise<AccPayment[]>
  /** Order keys with a payment row created within [fromIso, toIso). */
  paymentOrderKeysBetween(truckId: string, fromIso: string, toIso: string): Promise<string[]>
  events(truckId: string, from: string, to: string): Promise<AccEvent[]>
  closedDays(truckId: string, book: string, from: string, to: string): Promise<ClosedDay[]>
  snapshots(keys: string[]): Promise<Snapshot[]>
  closeDay(truckId: string, book: string, day: string, summary: DaySummary, snapshots: Snapshot[]): Promise<'closed' | 'already'>
}

const dayStart = (day: string, tz: string) => wallToInstant(day, `${String(CUTOFF_HOUR).padStart(2, '0')}:00`, tz).toISOString()

/** The latest day that can be complete now (its completeness still depends on its events). */
export function lastPossibleDay(now: Date, tz: string): string {
  return addDays(tradingDayOf(now.toISOString(), tz) as string, -1)
}

/** Close every complete, not-yet-closed day in [from, to], oldest first. Returns the frozen days of the whole range (closed before or now). */
export async function closeDays(store: CloseStore, truck: TruckBooks, from: string, to: string, now: Date, book = ''): Promise<ClosedDay[]> {
  const tz = truck.timeZone
  const last = lastPossibleDay(now, tz)
  const end = to > last ? last : to
  const existing = new Map((await store.closedDays(truck.id, book, from, to)).map(d => [d.trading_day, d]))
  if (from > end) return [...existing.values()].sort((a, b) => a.trading_day.localeCompare(b.trading_day))
  const events = await store.events(truck.id, from, addDays(end, 1))
  const days: string[] = []
  for (let d = from; d <= end; d = addDays(d, 1)) if (!existing.has(d) && dayComplete(d, tz, events, now)) days.push(d)
  if (days.length) {
    // every order that can belong to these days, and every order changed or paid within them
    const own = await store.ordersByEventDate(truck.id, addDays(days[0], -1), addDays(days[days.length - 1], 1))
    const winFrom = dayStart(days[0], tz), winTo = dayStart(addDays(days[days.length - 1], 1), tz)
    const touched = await store.ordersUpdatedBetween(truck.id, winFrom, winTo)
    const paidKeys = await store.paymentOrderKeysBetween(truck.id, winFrom, winTo)
    const byKey = new Map<string, AccOrder>()
    for (const o of [...own, ...touched]) byKey.set(o.order_key, o)
    const missing = paidKeys.filter(k => !byKey.has(k))
    if (missing.length) for (const o of await store.ordersByKeys(truck.id, missing)) byKey.set(o.order_key, o)
    const keys = [...byKey.keys()]
    const payments = await store.paymentsFor(truck.id, keys)
    const payBy = new Map<string, AccPayment[]>()
    for (const p of payments) { const l = payBy.get(p.order_key) ?? []; l.push(p); payBy.set(p.order_key, l) }
    const snaps = new Map((await store.snapshots(keys)).map(s => [s.order_key, s]))
    const changeTime = (o: AccOrder): string => {
      const pays = (payBy.get(o.order_key) ?? []).map(p => p.created_at ?? '')
      return [o.updated_at ?? o.created_at ?? '', ...pays].sort().pop() ?? ''
    }
    for (const day of days) {
      const shareOf = (o: AccOrder): Share | null => orderShare({ order: o, payments: payBy.get(o.order_key) ?? [], rule: truck.rule, timeZone: tz, currency: truck.currency })
      const shares: Share[] = []
      let otherCurrency = 0
      const changes: { now: Share | null; before: Share }[] = []
      const snapOut: Snapshot[] = []
      const ref = (kind: 'sales' | 'adjustment') => `HG-${day.replace(/-/g, '')}-${kind === 'sales' ? 'SALES' : 'ADJ'}`
      for (const o of byKey.values()) {
        if (o.currency && o.currency !== truck.currency) {
          if (!snaps.has(o.order_key) && shareOf(o)?.day === day) otherCurrency++
          continue
        }
        const snap = snaps.get(o.order_key)
        if (!snap) {
          const s = shareOf(o)
          if (s && s.day === day) { shares.push(s); snapOut.push({ order_key: o.order_key, trading_day: day, share: s, accounted_in: ref('sales') }) }
          continue
        }
        if (snap.trading_day >= day) continue                     // accounted on this day or a later one already
        // a change made on a later day waits for that day (one made on an earlier day not yet compared — a day closed out of order — is
        // taken now, never lost)
        const changedOn = tradingDayOf(changeTime(o), tz)
        if (!changedOn || changedOn > day) continue
        const nowShare = shareOf(o)
        if (sameShare(nowShare, snap.share)) continue
        changes.push({ now: nowShare, before: snap.share })
        snapOut.push({ order_key: o.order_key, trading_day: snap.trading_day, share: nowShare ?? { ...snap.share, lines: [], payments: { online: 0, cash: 0, card: 0, unmarked: 0 }, grossMinor: 0 }, accounted_in: ref('adjustment') })
      }
      const summary = buildDay({ day, book, currency: truck.currency, shares, changes, events: events.filter(e => e.event_date === day), otherCurrencyOrders: otherCurrency })
      const r = await store.closeDay(truck.id, book, day, summary, snapOut)
      if (r === 'closed') {
        existing.set(day, { trading_day: day, summary })
        // later days in this run compare with what was just accounted
        for (const s of snapOut) snaps.set(s.order_key, s)
      }
    }
    if (days.some(d => !existing.has(d))) {
      for (const d of await store.closedDays(truck.id, book, from, to)) existing.set(d.trading_day, d)
    }
  }
  return [...existing.values()].sort((a, b) => a.trading_day.localeCompare(b.trading_day))
}

/** accounting-1 review: are there sales to put in a file for [from, to]? Reports shows "No sales in these dates." instead of the buttons
 *  when not. The files' own rule, without closing anything: a day already closed with an invoice or credit note in it; an order whose
 *  share falls on one of these trading days with something in it (a free-dish-only order at 0 is not a sale); or a refund or edit made
 *  on one of these days to an order already accounted on an earlier day (its credit note goes on that day). */
export async function hasSalesIn(store: CloseStore, truck: TruckBooks, from: string, to: string, book = ''): Promise<boolean> {
  const tz = truck.timeZone
  const closed = await store.closedDays(truck.id, book, from, to)
  if (closed.some(d => (d.summary.sales?.totalMinor ?? 0) !== 0 || (d.summary.adjustment?.totalMinor ?? 0) !== 0)) return true
  const closedSet = new Set(closed.map(d => d.trading_day))
  const own = (await store.ordersByEventDate(truck.id, addDays(from, -1), addDays(to, 1))).filter(o => !o.currency || o.currency === truck.currency)
  if (own.length) {
    const payments = await store.paymentsFor(truck.id, own.map(o => o.order_key))
    const payBy = new Map<string, AccPayment[]>()
    for (const p of payments) { const l = payBy.get(p.order_key) ?? []; l.push(p); payBy.set(p.order_key, l) }
    for (const o of own) {
      const s = orderShare({ order: o, payments: payBy.get(o.order_key) ?? [], rule: truck.rule, timeZone: tz, currency: truck.currency })
      if (s && s.day >= from && s.day <= to && !closedSet.has(s.day) && s.grossMinor !== 0) return true
    }
  }
  const winFrom = dayStart(from, tz), winTo = dayStart(addDays(to, 1), tz)
  const keys = new Set([...(await store.ordersUpdatedBetween(truck.id, winFrom, winTo)).map(o => o.order_key), ...(await store.paymentOrderKeysBetween(truck.id, winFrom, winTo))])
  if (!keys.size) return false
  return (await store.snapshots([...keys])).some(s => s.trading_day < from)
}
