// lib/delivery/rules.ts — delivery-1 (15 December 2026, docs/delivery-1-report.md).
// THE DELIVERY RULES, PURE: no imports, no I/O, so the order page, the phone panel and the server all run the SAME function for
// the charge, the free-from, the minimum, the delivery time and the half-hour window. The server is the authority — it re-runs
// these with its own numbers on every submit, promotion and edit.

export interface DeliverySettings {
  /** trucks.delivery_on */
  on: boolean
  /** trucks.delivery_radius_m — straight line from the event's postcode. Null = no area set (no delivery can be checked). */
  radiusM: number | null
  feeMinor: number
  /** delivery-7: trucks.delivery_phone_fee_minor — the charge for PHONE orders (Add order). Null = the same as online (feeMinor);
   *  0 = free. Free-from still applies. Online orders never read it. */
  phoneFeeMinor: number | null
  /** Food total (after discounts) at or above which the charge is 0. Null = always charge. */
  freeFromMinor: number | null
  /** Food total (after discounts) an ONLINE delivery order needs. Null = no minimum. Phone orders ignore it. */
  minOrderMinor: number | null
  /** Minutes added to the kitchen ready time. */
  mins: number
  /** Delivery orders per fixed half-hour window (by delivery time). Null = no limit. */
  maxPer30: number | null
}

type TruckDeliveryCols = {
  delivery_on?: boolean | null; delivery_radius_m?: number | null; delivery_fee_minor?: number | null
  delivery_free_from_minor?: number | null; delivery_min_order_minor?: number | null; delivery_mins?: number | null
  delivery_max_per_30?: number | null; delivery_phone_fee_minor?: number | null
}

const int = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Math.round(Number(v)) : null)

export function deliverySettingsOf(t: TruckDeliveryCols | null | undefined): DeliverySettings {
  return {
    on: t?.delivery_on === true,
    radiusM: int(t?.delivery_radius_m),
    feeMinor: Math.max(0, int(t?.delivery_fee_minor) ?? 0),
    phoneFeeMinor: (() => { const v = int(t?.delivery_phone_fee_minor); return v == null ? null : Math.max(0, v) })(),
    freeFromMinor: int(t?.delivery_free_from_minor),
    minOrderMinor: int(t?.delivery_min_order_minor),
    mins: Math.max(0, int(t?.delivery_mins) ?? 20),
    maxPer30: int(t?.delivery_max_per_30),
  }
}

/** The delivery charge for a food total (after discounts): 0 at or above free-from. */
export function deliveryFeeFor(foodMinor: number, s: Pick<DeliverySettings, 'feeMinor' | 'freeFromMinor'>): number {
  if (s.freeFromMinor != null && foodMinor >= s.freeFromMinor) return 0
  return Math.max(0, s.feeMinor)
}

/** delivery-7: the charge a PHONE order (Add order) starts from: the phone-order charge when set (0 = free), else the online
 *  charge — with free-from applied as online, so it never charges where the same order online would be free. */
export function phoneDeliveryFeeFor(foodMinor: number, s: Pick<DeliverySettings, 'feeMinor' | 'freeFromMinor' | 'phoneFeeMinor'>): number {
  return deliveryFeeFor(foodMinor, { feeMinor: s.phoneFeeMinor ?? s.feeMinor, freeFromMinor: s.freeFromMinor })
}

/** delivery-7: the most staff may set as a delivery charge in Add order (minor units) — a typo guard, not a price rule: the
 *  larger of the order's food total, ten times the truck's online charge, and 100 in the currency's major units. */
export function maxEditedDeliveryFeeMinor(foodMinor: number, onlineFeeMinor: number, hundredMajorMinor: number): number {
  return Math.max(Math.round(foodMinor) || 0, (Math.round(onlineFeeMinor) || 0) * 10, Math.round(hundredMajorMinor) || 0)
}

/** delivery-7: an edited charge from the staff Add order path → minor units, or null when it is not a whole number in 0…max. */
export function editedDeliveryFeeOf(v: unknown, maxMinor: number): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || !Number.isInteger(v)) return null
  return v >= 0 && v <= maxMinor ? v : null
}

/** How much more food an online delivery order needs to reach the minimum (0 = reached). */
export function minimumShortfall(foodMinor: number, s: Pick<DeliverySettings, 'minOrderMinor'>): number {
  return s.minOrderMinor != null && foodMinor < s.minOrderMinor ? s.minOrderMinor - foodMinor : 0
}

/** How much more food gets free delivery: null when free-from is not set, already reached, or the charge is 0 anyway. */
export function freeDeliveryShortfall(foodMinor: number, s: Pick<DeliverySettings, 'feeMinor' | 'freeFromMinor'>): number | null {
  if (s.freeFromMinor == null || s.feeMinor <= 0 || foodMinor >= s.freeFromMinor) return null
  return s.freeFromMinor - foodMinor
}

// ── clock helpers (minutes on the event's timeline; "HH:MM" may run past 24 on the engine clock) ──────────
export function hhmmToMins(t: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t ?? '').trim())
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}
export function minsToHhmm(mins: number): string {
  const m = ((Math.round(mins) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** The delivery time for a kitchen ready time: ready + delivery minutes ("HH:MM", canonical clock). */
export function deliveryTimeFor(readySlot: string | null | undefined, mins: number): string | null {
  const r = hhmmToMins(readySlot)
  return r == null ? null : minsToHhmm(r + mins)
}

/** The fixed clock half-hour a delivery time falls in, as minutes since midnight of its start (18:00–18:29 → 1080). */
export function windowStartMins(deliveryMins: number): number {
  return Math.floor(deliveryMins / 30) * 30
}
/** The window's label: "18:00". */
export const windowKey = (deliveryMins: number): string => minsToHhmm(windowStartMins(deliveryMins))

export interface WindowOrder { slot: string | null; requested_slot?: string | null; delivery_mins: number | null; order_key?: string }

/** Delivery orders per half-hour window, keyed by windowKey. Each order counts at ITS OWN snapshot minutes (slot + the
 *  order's delivery_mins), so changing the truck's minutes later never moves existing orders. `excludeKey` leaves one order out
 *  (an edit re-checking its own move). Orders with no time yet (pending ASAP with no slot) are not in any window. */
export function windowCounts(orders: readonly WindowOrder[], excludeKey?: string | null): Record<string, number> {
  const out: Record<string, number> = {}
  for (const o of orders) {
    if (excludeKey && o.order_key === excludeKey) continue
    const ready = hhmmToMins(o.slot ?? o.requested_slot ?? null)
    if (ready == null) continue
    const k = windowKey(ready + (o.delivery_mins ?? 0))
    out[k] = (out[k] ?? 0) + 1
  }
  return out
}

/** Is there room in the window a ready slot's delivery would fall in? */
export function windowHasRoom(readySlot: string, s: Pick<DeliverySettings, 'mins' | 'maxPer30'>, counts: Record<string, number>): boolean {
  if (s.maxPer30 == null) return true
  const r = hhmmToMins(readySlot)
  if (r == null) return true
  return (counts[windowKey(r + s.mins)] ?? 0) < s.maxPer30
}

/** Latest kitchen ready time for delivery on an event: end − delivery minutes (the delivery itself must be by the end). */
export function lastReadyMins(eventEndMins: number | null, mins: number): number | null {
  return eventEndMins == null ? null : eventEndMins - mins
}

// ── distance ───────────────────────────────────────────────────────────────────────────────────────────
export type DistanceUnit = 'miles' | 'km'
export const METRES_PER_MILE = 1609.344
export const unitOf = (u: unknown): DistanceUnit => (u === 'km' ? 'km' : 'miles')
/** A radius typed in the country's unit → metres. */
export function radiusToMetres(value: number, unit: DistanceUnit): number {
  return Math.round(value * (unit === 'km' ? 1000 : METRES_PER_MILE))
}
/** Metres → a number in the unit, one decimal place at most ("3", "2.4"). */
export function metresToUnit(m: number, unit: DistanceUnit): number {
  return Math.round((m / (unit === 'km' ? 1000 : METRES_PER_MILE)) * 10) / 10
}

// ── the order's address ─────────────────────────────────────────────────────────────────────────────────
export interface DeliveryAddress {
  street: string; flat: string | null; town: string; postcode: string
  /** delivery-2: the region's code where the country's address format has one (a US state, an AU state, an emirate). Absent for GB. */
  region?: string
}

/** A UK-style postcode for display and storage: upper case, one space before the last three characters ("BA21 5AB"). */
export function formatPostcode(raw: string | null | undefined): string {
  const s = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  return s.length > 3 ? `${s.slice(0, -3)} ${s.slice(-3)}` : s
}
export const normalisePostcode = (raw: string | null | undefined): string => String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

export function addressOf(v: unknown): DeliveryAddress | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const str = (k: string) => (typeof o[k] === 'string' ? (o[k] as string).trim() : '')
  const a: DeliveryAddress = { street: str('street'), flat: str('flat') || null, town: str('town'), postcode: formatPostcode(str('postcode')) }
  if (str('region')) a.region = str('region')   // delivery-2: kept when a format has a region (lib/delivery/address.ts formats it)
  return a.street || a.postcode ? a : null
}
/** Address lines in reading order: street, flat, town, postcode (empty ones dropped). */
export function addressLines(a: DeliveryAddress | null | undefined): string[] {
  if (!a) return []
  return [a.street, a.flat ?? '', a.town, a.postcode].map(s => s.trim()).filter(Boolean)
}
export const addressOneLine = (a: DeliveryAddress | null | undefined): string => addressLines(a).join(', ')

export type AreaResult = 'inside' | 'outside' | 'not_found' | 'unavailable'
export type DeliveryOverride = 'outside_area' | 'not_checked'
