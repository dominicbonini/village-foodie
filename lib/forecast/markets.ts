// lib/forecast/markets.ts — forecast-3 (30 November 2026, docs/forecast-3-report.md; design docs/forecast-0-report.md §2–§3, §6).
// MARKETS AND ORDER TIMES, PURE: the place key, which markets are upcoming / past, start and end instants (lib/event-window.ts), when
// pre-ordering opened, and whether an order came AHEAD (placed before the start) or AT THE MARKET.
//
// 🔴 THE WORDS. "ahead" / "atMarket" — never "pre-order", which in this code means the per-dish deadline feature (advance_preordering,
//    lib/preorder.ts). Dominic's rule (29 Nov): placed_at, else created_at, BEFORE the market's start = ahead; at or after = atMarket.
// 🔴 WHO TOOK IT. source = 'manual' → the truck; 'web' / 'whatsapp' → online. `source` is reliable only from 18 Aug 2026: before that
//    every row reads 'web', so an order placed before then with no customer email was taken by the truck (Dominic, 29 Nov).
import { instantOfLocal, clockMins } from '@/lib/time-utils'
import { eventEndInstant, isUpcomingOrRunning } from '@/lib/event-window'
import { preorderOpenDate } from '@/lib/preorder'

export type MarketRow = {
  id: string
  truck_id: string
  event_date: string
  start_time: string | null
  end_time: string | null
  status: string
  venue_name: string | null
  postcode?: string | null
  venue_id?: string | null
  truck_place_id?: string | null
  is_private?: boolean | null
  van_id?: string | null
  confirmed_at?: string | null
  opened_at?: string | null
  closed_at?: string | null
  /** forecast-ui-1: the regular pitch this date belongs to (repeat-events, 20261180). */
  regular_pitch_id?: string | null
}

export type OrderTimes = { placed_at?: string | null; created_at?: string | null; source?: string | null; customer_email?: string | null }

/** Orders that count for prep and the forecast (food was or will be made); `pending` is counted on its own. */
export const COUNTED_STATUSES = ['confirmed', 'modified', 'cooking', 'ready', 'collected'] as const
export const PENDING_STATUS = 'pending'
/** Markets that trade: upcoming ones are confirmed / open; past ones confirmed / open / closed. Unconfirmed take no orders. */
export const UPCOMING_STATUSES = ['confirmed', 'open'] as const
export const PAST_STATUSES = ['confirmed', 'open', 'closed'] as const
/** From this day `orders.source` is reliable. */
export const SOURCE_RELIABLE_FROM = '2026-08-18T00:00:00Z'

const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** 🔴 THE PLACE KEY: the truck's own place, else the venue, else the venue name (folded) + postcode (no spaces). Null when none. */
export function placeKey(m: Pick<MarketRow, 'truck_place_id' | 'venue_id' | 'venue_name' | 'postcode'>): string | null {
  if (m.truck_place_id) return `place:${m.truck_place_id}`
  if (m.venue_id) return `venue:${m.venue_id}`
  const name = m.venue_name ? fold(m.venue_name) : ''
  if (!name) return null
  const pc = (m.postcode ?? '').toUpperCase().replace(/\s+/g, '')
  return `name:${name}|${pc}`
}

/** The weekday of a market's date (0 = Sunday), zone-free. */
export function weekdayOf(eventDate: string): number {
  const [y, mo, d] = eventDate.split('-').map(Number)
  return new Date(Date.UTC(y, (mo || 1) - 1, d || 1)).getUTCDay()
}

const hhmm = (t: string | null | undefined) => (clockMins(t) == null ? null : (t as string).slice(0, 5))

/** The market's start as an instant (ms) in the truck's zone; null without a start time. */
export function marketStart(m: Pick<MarketRow, 'event_date' | 'start_time'>, tz: string): number | null {
  const s = hhmm(m.start_time)
  return s ? instantOfLocal(m.event_date, s, tz) : null
}
/** The market's end (the next day's for one that runs past midnight); null without an end. */
export function marketEnd(m: Pick<MarketRow, 'event_date' | 'start_time' | 'end_time'>, tz: string): number | null {
  return eventEndInstant(m.event_date, m.start_time, m.end_time, tz)
}

/** When the order was placed: placed_at, else created_at (ms); null when neither reads. */
export function placedMs(o: OrderTimes): number | null {
  const t = Date.parse(String(o.placed_at ?? o.created_at ?? ''))
  return Number.isFinite(t) ? t : null
}

/** 🔴 ahead (placed before the start) or atMarket (at or after). Null when the market has no start or the order no time. */
export function whenPlaced(o: OrderTimes, startMs: number | null): 'ahead' | 'atMarket' | null {
  const p = placedMs(o)
  if (p == null || startMs == null) return null
  return p < startMs ? 'ahead' : 'atMarket'
}

/** Who took the order: the truck, or online (the customer). Before 18 Aug 2026: 'manual' or no email = the truck. */
export function takenBy(o: OrderTimes): 'truck' | 'online' {
  if (o.source === 'manual') return 'truck'
  const p = placedMs(o)
  if (p != null && p < Date.parse(SOURCE_RELIABLE_FROM)) return o.customer_email ? 'online' : 'truck'
  return 'online'
}

/** When ordering ahead opened for a market (ms): the truck's opening rule ('on_confirm' → confirmed_at; 'day_of' / 'Nd' → 00:00 that day,
 *  but never before it was confirmed). Null when unknown (an older market without confirmed_at under 'on_confirm'). */
export function openedForOrdersAt(m: Pick<MarketRow, 'event_date' | 'confirmed_at'>, openRule: string | null | undefined, tz: string): number | null {
  const confirmed = m.confirmed_at ? Date.parse(m.confirmed_at) : NaN
  const ruleDate = preorderOpenDate(openRule, m.event_date)
  const ruleMs = ruleDate ? instantOfLocal(ruleDate, '00:00', tz) : NaN
  if (Number.isFinite(confirmed) && Number.isFinite(ruleMs)) return Math.max(confirmed, ruleMs)
  if (Number.isFinite(confirmed)) return confirmed
  return Number.isFinite(ruleMs) ? ruleMs : null
}

/** Upcoming: confirmed / open, dated today or later in the truck's zone, or running past midnight from yesterday. */
export function isUpcomingMarket(m: Pick<MarketRow, 'event_date' | 'start_time' | 'end_time' | 'status'>, tz: string, now: Date = new Date()): boolean {
  if (!(UPCOMING_STATUSES as readonly string[]).includes(m.status)) return false
  return isUpcomingOrRunning(m, localDate(now, tz), localMins(now, tz))
}
/** Past and trading: confirmed / open / closed, and over (its end, else its date, before now). */
export function isPastMarket(m: Pick<MarketRow, 'event_date' | 'start_time' | 'end_time' | 'status'>, tz: string, now: Date = new Date()): boolean {
  if (!(PAST_STATUSES as readonly string[]).includes(m.status)) return false
  const end = marketEnd(m, tz)
  if (end != null) return end <= now.getTime()
  return m.event_date < localDate(now, tz)
}

/** The truck-local date ('YYYY-MM-DD') and minute of day of an instant — `now` is a parameter, so tests choose it. */
export function localDate(now: Date, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}
export function localMins(now: Date, tz: string): number {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(now)
  return Number(p.find(x => x.type === 'hour')?.value) * 60 + Number(p.find(x => x.type === 'minute')?.value)
}
