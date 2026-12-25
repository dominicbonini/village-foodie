// lib/reviews/model.ts — Google review requests, the RULES (reviews-weather-1, 5 November 2026; changed by reviews-1, 25 December 2026 —
// docs/reviews-1-report.md). Pure: no database, no network, no clock (every "now" is a parameter). lib/reviews/run.ts applies them; the
// harnesses (scripts/reviews-weather-1.cjs, scripts/reviews-1.cjs) prove them.
//
// 🔴 GOOGLE'S RULE: ASK EVERY CUSTOMER THE SAME WAY. There is no satisfaction step, no "only happy customers" filter, no rating
// question before the link and no incentive (Google: "Don't discourage or prohibit negative reviews or selectively solicit positive
// reviews from customers"). Every eligible order gets the same email, worded by us, with the same one link. The truck writes nothing.
//
// DOMINIC'S DECISIONS (reviews-1, 25 Dec 2026, final):
//   • An order is complete ONLY when it is marked collected, or delivered. The old "confirmed / ready when the market closes" rule is
//     GONE (it would have asked a no-show for a review).
//   • One email per order, never a reminder; at most once per customer per truck every 60 days; never cancelled or refunded orders.
//   • Never between 21:00 and 08:00 on the truck's clock: a request due then is held to 08:00 (QUIET_*).
//   • When: 1 hour, 2 hours (default), 4 hours after completion, or the next morning (08:30 on the truck's clock the next day).
import { createHash, randomBytes } from 'node:crypto'
import { addDaysYmd, instantOfLocal, localDateOfInstant, minsOfInstantInTz } from '@/lib/time-utils'
export { checkGoogleReviewUrl, reviewUrlForPlace, type UrlCheck } from './link'

export const REVIEW_REPEAT_DAYS = 60
/** Orders completed longer ago than this are never picked up (a switch turned on does not mail last month's customers). It also covers
 *  "next morning": an order collected late in the evening is still picked up the next day. */
export const LOOKBACK_HOURS = 48
/** A request that failed this many sends is given up. */
export const MAX_ATTEMPTS = 3
/** Requests older than this are deleted (the 60-day rule only needs 60 days). */
export const KEEP_DAYS = 120

// ── when the email goes ─────────────────────────────────────────────────────────────────────────────────────────────────
export const TIMINGS = ['1h', '2h', '4h', 'next_morning'] as const
export type Timing = (typeof TIMINGS)[number]
export const DEFAULT_TIMING: Timing = '2h'
const TIMING_MINUTES: Record<Exclude<Timing, 'next_morning'>, number> = { '1h': 60, '2h': 120, '4h': 240 }
/** "Next morning": this time on the truck's clock, the day after the order was completed. */
export const NEXT_MORNING = '08:30'
/** Quiet hours on the truck's clock: nothing is sent from 21:00 until 08:00; a request due then waits until QUIET_END. */
export const QUIET_START_MIN = 21 * 60
export const QUIET_END_MIN = 8 * 60
export const QUIET_END = '08:00'

export const timingOf = (v: unknown): Timing => ((TIMINGS as readonly string[]).includes(v as string) ? (v as Timing) : DEFAULT_TIMING)

export const inQuietHours = (iso: string, tz: string): boolean => {
  const m = minsOfInstantInTz(iso, tz)
  return m >= QUIET_START_MIN || m < QUIET_END_MIN
}
/** The same instant, or — when it falls in the quiet hours — 08:00 on the truck's clock that morning (the next day after 21:00). */
export function outOfQuietHours(iso: string, tz: string): string {
  if (!inQuietHours(iso, tz)) return iso
  const day = localDateOfInstant(iso, tz)
  const morning = minsOfInstantInTz(iso, tz) >= QUIET_START_MIN ? addDaysYmd(day, 1) : day
  return new Date(instantOfLocal(morning, QUIET_END, tz)).toISOString()
}
/** When a request is due: the completion plus the truck's choice, never in the quiet hours. */
export function dueAtOf(completedAt: string, timing: Timing, tz: string): string {
  const due = timing === 'next_morning'
    ? new Date(instantOfLocal(addDaysYmd(localDateOfInstant(completedAt, tz), 1), NEXT_MORNING, tz)).toISOString()
    : new Date(Date.parse(completedAt) + TIMING_MINUTES[timing] * 60_000).toISOString()
  return outOfQuietHours(due, tz)
}

// ── the customer ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** A usable customer email, lower-cased and trimmed, or null. */
export function normaliseEmail(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const e = v.trim().toLowerCase()
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null
}

/** The customer as stored: sha256 of the truck id and the email, so the address itself is never kept and the same customer at
 *  two trucks cannot be linked. */
export function emailHash(truckId: string, email: string): string {
  return createHash('sha256').update(`${truckId}\n${email}`).digest('hex')
}

/** 24 random bytes as base64url: 32 characters (the table's CHECK). */
export function newUnsubscribeToken(): string {
  return randomBytes(24).toString('base64url')
}
export const isToken = (t: unknown): t is string => typeof t === 'string' && /^[A-Za-z0-9_-]{32}$/.test(t)

// ── when an order is complete ───────────────────────────────────────────────────────────────────────────────────────────
// ONLY these two (Dominic, 25 Dec 2026):
//   1. COLLECTED — `status = 'collected'` on a collection or table order, at `collected_at`;
//   2. DELIVERED — a delivery order (`order_type = 'delivery'`). ⚠️ The app has no "delivered" state: "Out for delivery" IS the collected
//      action (delivery-1), and nothing records the hand-over at the door. So a delivery counts once it is out for delivery, timed at
//      the later of `collected_at` and its promised arrival (`delivery_due_at`) — never before the food can have arrived.
// Never: pending, confirmed, ready, modified (whatever happened to the market), cancelled, rejected; never a refunded order
// (payment_status refunded / refund_due, or a succeeded refund in the payment ledger).
export type OrderFacts = {
  orderKey: string
  status: string | null
  collectedAt: string | null
  customerEmail: string | null
  paymentStatus: string | null
  /** A succeeded `refund` row in order_payments. */
  hasRefund: boolean
  /** 'collection' | 'table' | 'delivery' (null = collection). */
  orderType?: string | null
  /** A delivery's promised arrival. */
  deliveryDueAt?: string | null
}
export type Signal = 'collected' | 'delivered'
export type Completion =
  | { complete: true; at: string; signal: Signal }
  | { complete: false; reason: 'not_complete' | 'cancelled' | 'refunded' | 'no_time' }

export function completionOf(o: OrderFacts): Completion {
  if (o.status === 'cancelled' || o.status === 'rejected') return { complete: false, reason: 'cancelled' }
  if (o.hasRefund || o.paymentStatus === 'refunded' || o.paymentStatus === 'refund_due') return { complete: false, reason: 'refunded' }
  if (o.status !== 'collected') return { complete: false, reason: 'not_complete' }
  if (!o.collectedAt) return { complete: false, reason: 'no_time' }
  if (o.orderType === 'delivery') {
    const due = o.deliveryDueAt && Number.isFinite(Date.parse(o.deliveryDueAt)) ? o.deliveryDueAt : null
    const at = due && Date.parse(due) > Date.parse(o.collectedAt) ? new Date(Date.parse(due)).toISOString() : o.collectedAt
    return { complete: true, at, signal: 'delivered' }
  }
  return { complete: true, at: o.collectedAt, signal: 'collected' }
}

/** A request already counts against the 60 days when it is scheduled or sent, timed by when it is (or was) due. */
export type PriorRequest = { status: string; dueAt: string; sentAt: string | null }
export function askedWithin(prior: PriorRequest[], aroundIso: string, days = REVIEW_REPEAT_DAYS): boolean {
  const t = Date.parse(aroundIso), span = days * 86_400_000
  return prior.some(p => (p.status === 'scheduled' || p.status === 'sent') && Math.abs(Date.parse(p.sentAt ?? p.dueAt) - t) < span)
}

// ── the decision for one order ──────────────────────────────────────────────────────────────────────────────────────────
export type Decision =
  | { schedule: true; emailHash: string; completedAt: string; signal: Signal; dueAt: string }
  | { schedule: false; reason: 'no_email' | 'not_complete' | 'cancelled' | 'refunded' | 'no_time' | 'too_old' | 'opted_out' | 'asked_recently'; emailHash?: string }

export function decide(args: {
  truckId: string
  order: OrderFacts
  timing: Timing
  timeZone: string
  nowIso: string
  optedOut: (hash: string) => boolean
  prior: (hash: string) => PriorRequest[]
}): Decision {
  const email = normaliseEmail(args.order.customerEmail)
  if (!email) return { schedule: false, reason: 'no_email' }
  const c = completionOf(args.order)
  if (!c.complete) return { schedule: false, reason: c.reason }
  if (Date.parse(args.nowIso) - Date.parse(c.at) > LOOKBACK_HOURS * 3_600_000) return { schedule: false, reason: 'too_old' }
  const hash = emailHash(args.truckId, email)
  if (args.optedOut(hash)) return { schedule: false, reason: 'opted_out', emailHash: hash }
  const dueAt = dueAtOf(c.at, timingOf(args.timing), args.timeZone)
  if (askedWithin(args.prior(hash), dueAt)) return { schedule: false, reason: 'asked_recently', emailHash: hash }
  return { schedule: true, emailHash: hash, completedAt: c.at, signal: c.signal, dueAt }
}
