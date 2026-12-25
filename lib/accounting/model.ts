// lib/accounting/model.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): THE DAILY SUMMARY — ONE MODEL UNDER THE
// IMPORT FILES, THE AUDIT REPORT AND THE XERO / QUICKBOOKS POSTING.
//
// PURE AND CLIENT-SAFE: no database, no clock (every "now" is passed in), no React. lib/accounting/close.ts reads the rows and stores
// what this returns; the harness (scripts/accounting-1.cjs) runs it over fixtures.
//
// 🔴 THE RULES, ONE PLACE (Dominic, accounting-1):
//   TRADING DAY   the truck's clock with a 04:00 cut-off: 00:30 belongs to the day before. An order at an event belongs to its event's
//                 date (a pre-order for Saturday is Saturday's sale, and an event's late orders stay with it); an order with no event
//                 goes by the time it was placed.
//   COMPLETE      past 04:00 the next morning on the truck's clock AND every event that day has ended (an event that runs past
//                 midnight ends the next day).
//   AMOUNTS       each order's OWN stored figures, added up — never worked out again from the total, and tax never recalculated:
//                 the stored breakdown (orders.tax_breakdown) per rate, else the stored tax, else the "estimated" amount from the
//                 truck's rate (lib/accounts/ledger orderTax — the same figure Reports shows) and the day is marked "includes
//                 estimated tax", else no tax. A delivery charge's share of a rate's stored tax is apportioned (largest remainder, in
//                 proportion to the food and the delivery in that rate), never recalculated.
//   NOT REGISTERED  a truck with no tax rate and an order with no stored tax, or an order sold under franchise en base → no tax at
//                 all (treatment "none").
//   LINES         sales by tax rate and treatment (taxable / zero / exempt / none), keeping tax-inclusive vs tax-exclusive; delivery
//                 charges as their own line with the order's own tax; tips as their own line, no tax; a service fee or card surcharge
//                 (none on any live order today) as its own line. Free loyalty dishes are already £0 lines (no negative line); money-
//                 off rewards and promo codes are already inside the food figure, so they reduce the sales line they apply to.
//   PAYMENTS      online card (Stripe) / at the truck: cash / card / not marked (no button tapped, or the order still unpaid).
//   REFUNDS       a refund lowers the sale only beyond what was overpaid (an edit that lowered a paid order, then refunded the
//                 difference, is counted once), and a cancelled order counts only the money it kept.
//   LATER CHANGES an order from a day already summarised (closed) that is refunded, cancelled or edited later is NOT put back into its
//                 day: its difference from the frozen snapshot goes in an ADJUSTMENT on the day the change happens (HG-YYYYMMDD-ADJ) —
//                 a CREDIT NOTE when it lowers the total, an extra invoice when it raises it. A closed day is never changed.
//   NOTHING ELSE  no customer name, email or phone; no cost or profit.
import { allocate } from '@/lib/order-tax'
import { minorDigits } from '@/lib/money-format'
import { orderTax, type TaxRule } from '@/lib/accounts/ledger'

export type Part = 'sales' | 'delivery' | 'tips' | 'service'
export type Treatment = 'taxable' | 'zero' | 'exempt' | 'none'
export type PayType = 'online' | 'cash' | 'card' | 'unmarked'
export const PARTS: readonly Part[] = ['sales', 'delivery', 'tips', 'service']
export const PAY_TYPES: readonly PayType[] = ['online', 'cash', 'card', 'unmarked']
export const CUTOFF_HOUR = 4

/** One line of a summary: a part at one rate and treatment. Minor units; gross = net + tax. */
export interface Line { part: Part; treatment: Treatment; rateMilli: number | null; inclusive: boolean; netMinor: number; taxMinor: number; grossMinor: number }
export type Payments = Record<PayType, number>

export interface AccOrder {
  order_key: string
  id?: string | number | null
  created_at: string | null
  updated_at?: string | null
  event_date: string | null
  event_id: string | null
  van_id?: string | null
  customer_email?: string | null
  status: string | null
  total: number | string | null
  total_minor?: number | null
  currency?: string | null
  items?: unknown
  discount_amt?: number | string | null
  discount_code?: string | null
  food_minor?: number | null
  tax_minor?: number | null
  tax_inclusive?: boolean | null
  tax_rate_milli?: number | null
  tax_breakdown?: unknown
  tip_minor?: number | null
  service_fee_minor?: number | null
  card_surcharge_minor?: number | null
  delivery_fee_minor?: number | null
  vat_regime?: string | null
}
/** A payment row ALREADY netted (no reversal pairs), live and succeeded only — lib/accounting/close.ts filters. */
export interface AccPayment { order_key: string; kind: 'charge' | 'refund'; channel: string | null; method?: string | null; amount_minor: number; created_at: string | null }
export interface AccEvent { id: string; event_date: string; start_time?: string | null; end_time?: string | null; name: string; status?: string | null; auto_close?: boolean | null }

/** What one order contributes, as accounted: its lines and its payment split (both add up to `grossMinor`). */
export interface Share {
  orderKey: string
  day: string
  eventId: string | null
  online: boolean
  lines: Line[]
  payments: Payments
  grossMinor: number
  estimated: boolean
  freeDishes: number
  freeDishValueMinor: number
  moneyOffMinor: number
  promoMinor: number
  refundedMinor: number
  /** Money the customer paid beyond the sale that has not gone back yet (an edit that lowered a paid order) — shown in the audit, never posted. */
  refundDueMinor: number
}

const int = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? Math.round(n) : 0 }
const CANCELLED = new Set(['cancelled', 'rejected'])
const emptyPayments = (): Payments => ({ online: 0, cash: 0, card: 0, unmarked: 0 })

// ── TRADING DAY ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
function wallParts(iso: string, timeZone: string): { y: number; m: number; d: number; h: number; mi: number } | null {
  const t = new Date(iso)
  if (Number.isNaN(t.getTime())) return null
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(t).map(x => [x.type, x.value]))
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute }
}
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return t.toISOString().slice(0, 10)
}
/** The trading day an instant belongs to on the truck's clock (04:00 cut-off). */
export function tradingDayOf(iso: string | null | undefined, timeZone: string): string | null {
  if (!iso) return null
  const p = wallParts(iso, timeZone)
  if (!p) return null
  const day = `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`
  return p.h < CUTOFF_HOUR ? addDays(day, -1) : day
}
/** An order's trading day: its event's date when it has one, else the trading day it was placed on. */
export function orderDay(o: Pick<AccOrder, 'event_date' | 'event_id' | 'created_at'>, timeZone: string): string | null {
  if (o.event_id && o.event_date) return o.event_date
  return tradingDayOf(o.created_at, timeZone) ?? o.event_date ?? null
}
/** The instant a wall-clock time on the truck's clock happens (DST-safe: two passes). */
export function wallToInstant(day: string, hhmm: string, timeZone: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  const [hh, mm] = hhmm.split(':').map(Number)
  const want = Date.UTC(y, m - 1, d, hh, mm || 0)
  let guess = want
  for (let i = 0; i < 2; i++) {
    const p = wallParts(new Date(guess).toISOString(), timeZone)!
    const seen = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi)
    guess += want - seen
  }
  return new Date(guess)
}
/** Never — a day with an event still taking orders. */
export const NOT_YET = new Date(8.64e15)
/** An event still taking orders however late it is: opened by hand and left open — it doesn't close itself at its end time (auto-close
 *  off), or it has no end time to close at. Its orders carry its date, so its day can't be closed until the truck closes it. */
export const eventStillOpen = (e: AccEvent): boolean => e.status === 'open' && (e.auto_close === false || !e.end_time)
/** When `day` is complete: 04:00 the next morning, or the last event's end if later — and never while one of its events is still open
 *  (accounting-1 review: a download or a posting must never close a day in progress). */
export function dayCompleteAt(day: string, timeZone: string, events: readonly AccEvent[]): Date {
  let at = wallToInstant(addDays(day, 1), `${String(CUTOFF_HOUR).padStart(2, '0')}:00`, timeZone).getTime()
  for (const e of events) {
    if (e.event_date !== day || e.status === 'cancelled') continue
    if (eventStillOpen(e)) return NOT_YET
    if (!e.end_time) continue
    const end = e.end_time.slice(0, 5), start = (e.start_time ?? '00:00').slice(0, 5)
    const endDay = end <= start ? addDays(day, 1) : day     // runs past midnight → ends the next day
    at = Math.max(at, wallToInstant(endDay, end, timeZone).getTime())
  }
  return new Date(at)
}
export function dayComplete(day: string, timeZone: string, events: readonly AccEvent[], now: Date): boolean {
  return now.getTime() >= dayCompleteAt(day, timeZone, events).getTime()
}

// ── ONE ORDER'S SHARE ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
interface BdRow { rate: number | null; food: number; net: number; tax: number; gross: number }
function breakdownOf(v: unknown): BdRow[] | null {
  if (!Array.isArray(v) || v.length === 0) return null
  return (v as Record<string, unknown>[]).map(r => ({
    rate: typeof r?.rate_milli === 'number' && Number.isSafeInteger(r.rate_milli) && (r.rate_milli as number) >= 0 ? r.rate_milli as number : null,
    food: int(r?.food_minor), net: int(r?.net_minor), tax: int(r?.tax_minor), gross: int(r?.gross_minor),
  }))
}
/** lib/order-charges splitByParts, the same arithmetic: the delivery charge over the rates by their food. */
function splitByFood(total: number, foods: readonly number[]): number[] {
  if (total <= 0 || foods.length === 0) return foods.map(() => 0)
  const whole = foods.reduce((s, f) => s + Math.max(0, f), 0)
  if (whole <= 0) return foods.map((_, i) => (i === 0 ? total : 0))
  const raw = foods.map(f => (total * Math.max(0, f)) / whole)
  const out = raw.map(Math.floor)
  let left = total - out.reduce((s, n) => s + n, 0)
  const order = raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f || a.i - b.i)
  for (const o of order) { if (left <= 0) break; out[o.i]++; left-- }
  return out
}
const treatmentOf = (rate: number | null, registered: boolean): Treatment => (!registered || rate === null ? 'none' : rate === 0 ? 'zero' : 'taxable')
const keyOf = (l: Pick<Line, 'part' | 'treatment' | 'rateMilli' | 'inclusive'>) => `${l.part}|${l.treatment}|${l.rateMilli ?? 'none'}|${l.inclusive ? 'i' : 'x'}`

export interface ShareInput {
  order: AccOrder
  /** This order's payment rows (netted, live, succeeded). */
  payments: readonly AccPayment[]
  /** The truck's tax rule today (for the estimate) and whether the truck charges tax at all. */
  rule: TaxRule
  timeZone: string
  currency: string
}

/** The order's lines at its full stored amounts (before refunds), or null for an order that never counts. */
function fullLines(o: AccOrder, rule: TaxRule, currency: string): { lines: Line[]; gross: number; estimated: boolean } {
  const d = minorDigits(currency)
  const gross = o.total_minor != null ? int(o.total_minor) : Math.round((Number(o.total) || 0) * 10 ** d)
  const tip = Math.max(0, int(o.tip_minor)), delivery = Math.max(0, int(o.delivery_fee_minor))
  const service = Math.max(0, int(o.service_fee_minor)) + Math.max(0, int(o.card_surcharge_minor))
  const franchise = o.vat_regime === 'franchise'
  const lines: Line[] = []
  let estimated = false
  const bd = breakdownOf(o.tax_breakdown)
  const inclusive = o.tax_inclusive ?? rule.inclusive
  if (!franchise && bd && o.tax_inclusive != null) {
    // 1 · the stored breakdown: each rate's food, its share of delivery (and, tax added, the fees on the default rate's row), its tax.
    const deliv = splitByFood(delivery, bd.map(r => r.food))
    const feeRow = !inclusive && service > 0 ? bd.findIndex(r => r.net - r.food - deliv[bd.indexOf(r)] > 0) : -1
    bd.forEach((r, i) => {
      const fee = i === feeRow ? Math.max(0, r.net - r.food - deliv[i]) : 0
      const [taxFood, taxDel, taxFee] = allocate(r.tax, [r.food, deliv[i], fee])
      const t = treatmentOf(r.rate, true)
      const mk = (part: Part, base: number, tax: number) => {
        if (base === 0 && tax === 0) return
        const grossPart = inclusive ? base : base + tax
        lines.push({ part, treatment: t, rateMilli: r.rate, inclusive, netMinor: grossPart - tax, taxMinor: tax, grossMinor: grossPart })
      }
      mk('sales', r.food, taxFood); mk('delivery', deliv[i], taxDel); if (fee) mk('service', fee, taxFee)
    })
    // the part of the service charge not on a row (fees untaxed, or tax included): no tax
    const onRows = lines.filter(l => l.part === 'service').reduce((s, l) => s + (inclusive ? l.grossMinor : l.netMinor), 0)
    if (service - onRows > 0) lines.push({ part: 'service', treatment: 'none', rateMilli: null, inclusive, netMinor: service - onRows, taxMinor: 0, grossMinor: service - onRows })
  } else {
    // 2 · one rate: the stored tax, else the estimate from the truck's rate (Reports' own figure), else none.
    const food = o.food_minor != null ? int(o.food_minor) : Math.max(0, gross - tip - delivery - service)
    const tx = franchise ? { minor: 0, basis: 'none' as const } : orderTax({ ...o, food_minor: food + delivery } as never, gross, rule)
    estimated = tx.basis === 'estimated'
    const rate = tx.basis === 'stored' ? (int(o.tax_rate_milli) || null) : tx.basis === 'estimated' ? (rule.rateMilli ?? null) : null
    const t = treatmentOf(rate, tx.basis !== 'none')
    const [taxFood, taxDel] = allocate(tx.minor, [food, delivery])
    const mk = (part: Part, base: number, tax: number) => {
      if (base === 0 && tax === 0) return
      const grossPart = inclusive ? base : base + tax
      lines.push({ part, treatment: t, rateMilli: t === 'none' ? null : rate, inclusive, netMinor: grossPart - tax, taxMinor: tax, grossMinor: grossPart })
    }
    mk('sales', food, taxFood); mk('delivery', delivery, taxDel)
    if (service > 0) lines.push({ part: 'service', treatment: 'none', rateMilli: null, inclusive, netMinor: service, taxMinor: 0, grossMinor: service })
  }
  if (tip > 0) lines.push({ part: 'tips', treatment: 'none', rateMilli: null, inclusive, netMinor: tip, taxMinor: 0, grossMinor: tip })
  // Whatever the stored parts don't reach (an order from before the snapshot columns, a rounding penny) is sales with no tax change:
  // it keeps the order's lines adding up to what the customer was charged.
  const sum = lines.reduce((s, l) => s + l.grossMinor, 0)
  if (sum !== gross) {
    const sales = lines.find(l => l.part === 'sales')
    if (sales) { sales.grossMinor += gross - sum; sales.netMinor += gross - sum }
    else lines.push({ part: 'sales', treatment: 'none', rateMilli: null, inclusive, netMinor: gross - sum, taxMinor: 0, grossMinor: gross - sum })
  }
  return { lines: lines.filter(l => l.grossMinor !== 0 || l.taxMinor !== 0), gross, estimated }
}

/** Every line scaled to a new total (largest remainder on the gross, the tax scaled with it). */
function scaleLines(lines: readonly Line[], from: number, to: number): Line[] {
  if (from === to) return lines.map(l => ({ ...l }))
  if (to === 0 || from === 0) return []
  const gross = allocate(to, lines.map(l => Math.max(0, l.grossMinor)))
  return lines.map((l, i) => {
    const tax = l.grossMinor > 0 ? Math.round(l.taxMinor * gross[i] / l.grossMinor) : 0
    return { ...l, grossMinor: gross[i], taxMinor: tax, netMinor: gross[i] - tax }
  }).filter(l => l.grossMinor !== 0 || l.taxMinor !== 0)
}

const payTypeOf = (p: AccPayment): Exclude<PayType, 'unmarked'> | null =>
  p.channel === 'online' ? 'online' : p.channel === 'in_person_stripe' ? 'card' : p.method === 'cash' ? 'cash' : p.method === 'card' ? 'card' : null

/** 🔴 THE SHARE: what one order contributes now. null = it never counts (cancelled without keeping money, or nothing at all). */
export function orderShare(input: ShareInput): Share | null {
  const { order: o, rule, timeZone, currency } = input
  const day = orderDay(o, timeZone)
  if (!day) return null
  const full = fullLines(o, rule, currency)
  const charges = input.payments.filter(p => p.kind === 'charge')
  const refunds = input.payments.filter(p => p.kind === 'refund')
  const charged = charges.reduce((s, p) => s + int(p.amount_minor), 0)
  const refunded = refunds.reduce((s, p) => s + int(p.amount_minor), 0)
  const cancelled = CANCELLED.has(String(o.status ?? ''))
  let effective: number
  if (cancelled) effective = Math.min(full.gross, Math.max(0, charged - refunded))
  else {
    const overpaid = Math.max(0, charged - full.gross)
    effective = Math.max(0, full.gross - Math.max(0, refunded - overpaid))
  }
  if (cancelled && charged === 0) return null
  const lines = scaleLines(full.lines, full.gross, effective)
  // Payments: net per type (charges − refunds of that type); what is not covered is "not marked"; anything beyond the sale is a refund
  // still due — trimmed from the types that paid last, so the split always adds up to the sale.
  const payments = emptyPayments()
  for (const p of charges) { const t = payTypeOf(p) ?? 'unmarked'; payments[t] += int(p.amount_minor) }
  for (const p of refunds) { const t = payTypeOf(p) ?? 'unmarked'; payments[t] -= int(p.amount_minor) }
  let refundDue = 0
  // a negative type (refunded by another means than it was paid) is netted against the rest, never shown below zero
  for (const t of PAY_TYPES) if (payments[t] < 0) { const owe = -payments[t]; payments[t] = 0; payments.unmarked -= owe }
  let paid = PAY_TYPES.reduce((s, t) => s + payments[t], 0)
  if (paid > effective) {
    refundDue = paid - effective
    let left = refundDue
    const order = [...charges].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(p => payTypeOf(p) ?? 'unmarked')
    for (const t of [...new Set([...order, 'unmarked', 'cash', 'card', 'online'] as PayType[])]) {
      const take = Math.min(left, Math.max(0, payments[t])); payments[t] -= take; left -= take; if (!left) break
    }
    paid = effective
  }
  payments.unmarked += effective - paid
  if (payments.unmarked < 0) payments.unmarked = 0
  // audit: free loyalty dishes (already £0 lines), money-off rewards and promo codes (already inside the food)
  let freeDishes = 0, freeValue = 0
  for (const it of (Array.isArray(o.items) ? o.items : []) as Record<string, unknown>[]) {
    if (it && it.loyalty === true) { freeDishes += Math.max(1, int(it.quantity) || 1); freeValue += Math.round((Number(it.loyalty_value) || 0) * 10 ** minorDigits(currency)) }
  }
  const discount = Math.round((Number(o.discount_amt) || 0) * 10 ** minorDigits(currency))
  const isReward = typeof o.discount_code === 'string' && o.discount_code.startsWith('LOYALTY:')
  return {
    orderKey: o.order_key, day, eventId: o.event_id, online: !!o.customer_email, lines, payments, grossMinor: effective,
    estimated: full.estimated, freeDishes, freeDishValueMinor: freeValue,
    moneyOffMinor: isReward ? discount : 0, promoMinor: !isReward && discount > 0 ? discount : 0, refundedMinor: refunded, refundDueMinor: refundDue,
  }
}

// ── ADDING UP ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Lines added together by part, treatment, rate and inclusive/exclusive, in a fixed order (sales, delivery, tips, service; rate up). */
export function addLines(groups: readonly (readonly Line[])[], sign = 1): Line[] {
  const m = new Map<string, Line>()
  for (const g of groups) for (const l of g) {
    const k = keyOf(l)
    const e = m.get(k) ?? { part: l.part, treatment: l.treatment, rateMilli: l.rateMilli, inclusive: l.inclusive, netMinor: 0, taxMinor: 0, grossMinor: 0 }
    e.netMinor += sign * l.netMinor; e.taxMinor += sign * l.taxMinor; e.grossMinor += sign * l.grossMinor
    m.set(k, e)
  }
  return [...m.values()].filter(l => l.grossMinor !== 0 || l.taxMinor !== 0)
    .sort((a, b) => PARTS.indexOf(a.part) - PARTS.indexOf(b.part) || (a.rateMilli ?? -1) - (b.rateMilli ?? -1) || Number(a.inclusive) - Number(b.inclusive))
}
export function addPayments(list: readonly Payments[], sign = 1): Payments {
  const out = emptyPayments()
  for (const p of list) for (const t of PAY_TYPES) out[t] += sign * (p[t] || 0)
  return out
}
export const linesTotal = (lines: readonly Line[]) => lines.reduce((s, l) => s + l.grossMinor, 0)
export const paymentsTotal = (p: Payments) => PAY_TYPES.reduce((s, t) => s + p[t], 0)

/** A document's payment split with no type below zero, still adding up to the same total (a negative type folds into "not marked",
 *  and a negative "not marked" into the largest type). Recorded in the audit as `folded`. */
export function foldPayments(p: Payments): { payments: Payments; folded: number } {
  const out = { ...p }
  let folded = 0
  for (const t of ['online', 'cash', 'card'] as const) if (out[t] < 0) { folded += -out[t]; out.unmarked += out[t]; out[t] = 0 }
  while (out.unmarked < 0) {
    const big = (['online', 'cash', 'card'] as const).reduce((a, b) => (out[b] > out[a] ? b : a), 'online')
    if (out[big] <= 0) break
    const take = Math.min(out[big], -out.unmarked); out[big] -= take; out.unmarked += take; folded += take
  }
  return { payments: out, folded }
}

// ── THE DAY ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface Doc {
  kind: 'sales' | 'adjustment'
  /** adjustment only: a credit note (the changes lowered the total) or extra lines on the day's invoice (they raised it). */
  credit: boolean
  reference: string
  lines: Line[]
  payments: Payments
  totalMinor: number
}
export interface DayAudit {
  orders: number
  online: { orders: number; grossMinor: number }
  walkup: { orders: number; grossMinor: number }
  freeDishes: number
  freeDishValueMinor: number
  moneyOffMinor: number
  promoMinor: number
  refundsMinor: number
  refundDueMinor: number
  /** Orders from earlier summarised days changed on this day. */
  changedOrders: number
  /** Payments recorded today for earlier days' orders that only moved money between payment types (shown, not posted). */
  movedPaymentsMinor: number
  estimatedTax: boolean
  otherCurrencyOrders: number
  events: { id: string | null; name: string; orders: number; grossMinor: number }[]
}
export interface DaySummary {
  version: 1
  day: string
  book: string
  currency: string
  sales: Doc
  /** null when nothing from an earlier day changed (or the changes cancel out). */
  adjustment: Doc | null
  audit: DayAudit
}

/** HG-YYYYMMDD-SALES / HG-YYYYMMDD-ADJ, and -2, -3… for a truck's second, third… van with books of its own (book index 0 = none). */
export function referenceFor(day: string, kind: 'sales' | 'adjustment', bookIndex = 0): string {
  return `HG-${day.replace(/-/g, '')}-${kind === 'sales' ? 'SALES' : 'ADJ'}${bookIndex > 0 ? `-${bookIndex + 1}` : ''}`
}

export interface BuildDayInput {
  day: string
  book?: string
  bookIndex?: number
  currency: string
  /** Shares of this day's orders (computed now). */
  shares: readonly Share[]
  /** Changes to orders from EARLIER CLOSED days that happened on this day: the share now and the snapshot it is compared with. */
  changes: readonly { now: Share | null; before: Share }[]
  /** Refunds today for earlier days' orders — for the audit's refund figure (their effect is already in `changes`). */
  events: readonly AccEvent[]
  otherCurrencyOrders?: number
}

export function buildDay(input: BuildDayInput): DaySummary {
  const bookIndex = input.bookIndex ?? 0
  const shares = input.shares
  const salesLines = addLines(shares.map(s => s.lines))
  const salesPay = addPayments(shares.map(s => s.payments))
  const sales: Doc = { kind: 'sales', credit: false, reference: referenceFor(input.day, 'sales', bookIndex), lines: salesLines, payments: salesPay, totalMinor: linesTotal(salesLines) }
  // adjustments: the difference between each changed order now and its snapshot
  const deltaLines = addLines([...input.changes.map(c => c.now?.lines ?? []), ...input.changes.map(c => c.before.lines.map(l => ({ ...l, netMinor: -l.netMinor, taxMinor: -l.taxMinor, grossMinor: -l.grossMinor })))])
  const deltaPay = addPayments([...input.changes.map(c => c.now?.payments ?? emptyPayments()), addPayments(input.changes.map(c => c.before.payments), -1)])
  const deltaTotal = linesTotal(deltaLines)
  let adjustment: Doc | null = null
  let moved = 0
  if (deltaTotal !== 0) {
    const credit = deltaTotal < 0
    const sign = credit ? -1 : 1
    const lines = deltaLines.map(l => ({ ...l, netMinor: sign * l.netMinor, taxMinor: sign * l.taxMinor, grossMinor: sign * l.grossMinor }))
    const pay = foldPayments(addPayments([deltaPay], sign)).payments
    adjustment = { kind: 'adjustment', credit, reference: referenceFor(input.day, 'adjustment', bookIndex), lines, payments: pay, totalMinor: Math.abs(deltaTotal) }
  } else {
    moved = PAY_TYPES.reduce((s, t) => s + Math.max(0, deltaPay[t]), 0)
  }
  const counted = shares.filter(s => s.grossMinor > 0)
  const evName = new Map(input.events.map(e => [e.id, e.name]))
  const evs = new Map<string, { id: string | null; name: string; orders: number; grossMinor: number }>()
  for (const s of counted) {
    const k = s.eventId ?? ''
    const e = evs.get(k) ?? { id: s.eventId, name: s.eventId ? (evName.get(s.eventId) ?? '') : '', orders: 0, grossMinor: 0 }
    e.orders++; e.grossMinor += s.grossMinor; evs.set(k, e)
  }
  const online = counted.filter(s => s.online), walkup = counted.filter(s => !s.online)
  const refundsToday = input.changes.reduce((s, c) => s + Math.max(0, (c.now?.refundedMinor ?? 0) - c.before.refundedMinor), 0) + shares.reduce((s, x) => s + x.refundedMinor, 0)
  return {
    version: 1, day: input.day, book: input.book ?? '', currency: input.currency, sales, adjustment,
    audit: {
      orders: counted.length,
      online: { orders: online.length, grossMinor: online.reduce((s, x) => s + x.grossMinor, 0) },
      walkup: { orders: walkup.length, grossMinor: walkup.reduce((s, x) => s + x.grossMinor, 0) },
      freeDishes: shares.reduce((s, x) => s + x.freeDishes, 0), freeDishValueMinor: shares.reduce((s, x) => s + x.freeDishValueMinor, 0),
      moneyOffMinor: shares.reduce((s, x) => s + x.moneyOffMinor, 0), promoMinor: shares.reduce((s, x) => s + x.promoMinor, 0),
      refundsMinor: refundsToday, refundDueMinor: shares.reduce((s, x) => s + x.refundDueMinor, 0),
      changedOrders: input.changes.length, movedPaymentsMinor: moved,
      estimatedTax: shares.some(s => s.estimated) || input.changes.some(c => c.now?.estimated),
      otherCurrencyOrders: input.otherCurrencyOrders ?? 0,
      events: [...evs.values()].sort((a, b) => a.name.localeCompare(b.name)),
    },
  }
}

/** Two shares the same for accounting (lines and payments)? Used to find the orders that changed since their snapshot. */
export function sameShare(a: Share | null, b: Share | null): boolean {
  if (!a || !b) return a === b
  if (a.grossMinor !== b.grossMinor) return false
  if (PAY_TYPES.some(t => a.payments[t] !== b.payments[t])) return false
  const la = addLines([a.lines]), lb = addLines([b.lines])
  return la.length === lb.length && la.every((l, i) => keyOf(l) === keyOf(lb[i]) && l.grossMinor === lb[i].grossMinor && l.taxMinor === lb[i].taxMinor)
}

/** 🔴 THE BALANCE RULE: every document's lines add up to its payments, and each line's net + tax = gross. */
export function balances(s: DaySummary): { ok: boolean; problems: string[] } {
  const problems: string[] = []
  for (const d of [s.sales, s.adjustment].filter(Boolean) as Doc[]) {
    if (linesTotal(d.lines) !== paymentsTotal(d.payments)) problems.push(`${d.reference}: lines ${linesTotal(d.lines)} ≠ payments ${paymentsTotal(d.payments)}`)
    if (linesTotal(d.lines) !== d.totalMinor) problems.push(`${d.reference}: total ${d.totalMinor} ≠ lines ${linesTotal(d.lines)}`)
    for (const l of d.lines) if (l.netMinor + l.taxMinor !== l.grossMinor) problems.push(`${d.reference}: ${l.part} net + tax ≠ gross`)
    for (const t of PAY_TYPES) if (d.payments[t] < 0) problems.push(`${d.reference}: ${t} below zero`)
  }
  return { ok: problems.length === 0, problems }
}
export { keyOf as lineKey }
