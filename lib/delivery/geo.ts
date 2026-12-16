// lib/delivery/geo.ts — delivery-1 (15 December 2026); delivery-2 (16 December 2026, docs/delivery-2-report.md).
// THE ONE PLACE A POSTCODE OR AN ADDRESS BECOMES A POINT. Server only. The swappable lookup module:
//   • country GB → postcodes.io (free, no key, Open Government Licence data), exactly as delivery-1. Only GB — the Crown
//     Dependencies (GG, IM, JE) share GB's address format but go to Google (Dominic, 16 Dec 2026).
//   • every other country → the Google Geocoding API, server side only, with GOOGLE_MAPS_API_KEY (never sent to a browser),
//     restricted to the country (components=country:XX), asked the address format's geocode template (templates.geocode),
//     4 s timeout. No key, a Google error or a timeout → 'unavailable' (never blocking anything else).
// Distance is a straight line (haversineM).
//
// 🔴 THE ORIGIN is the event's own place, looked up here: its postcode with postcodes.io in GB; its address (venue, suburb,
// town, region, postal code, country) with Google elsewhere — NEVER the AI-guessed truck_events latitude/longitude.
//
// 🔴 PRECISION: a postal-code check accepts only a postal-code result; a full-address check only a street- or premise-level
// one; the event's place anything finer than a town. Anything vaguer is 'not found' (googlePrecise, tested in
// scripts/delivery-2.cjs).
//
// 🔴 GOOGLE'S TERMS (Maps Service Specific Terms §6.3.1, read 16 Dec 2026: lat/lng "for up to 30 consecutive calendar days,
// after which Customer must delete"): the memory cache keeps a Google point for at most GOOGLE_TTL_MS (6 hours — far
// inside 30 days, asserted below); it keeps the point only — never Google's address text, which is neither stored nor
// shown. Orders that keep a Google point lose it, and the distance, after 30 days (lib/order-retention.ts).

import { haversineM } from '@/lib/discovery-gate'
import { normalisePostcode, type AreaResult } from '@/lib/delivery/rules'
import type { AddressFormat } from '@/lib/address-formats'
import { addressGeocodeQuery, eventGeocodeQuery, postcodeGeocodeQuery, tidyPostcode } from '@/lib/delivery/address'
import { POSTCODES_IO_COUNTRIES } from '@/lib/delivery/providers'

export interface PostcodePoint { lat: number; lng: number; town: string | null; postcode: string }
export type LookupResult = { kind: 'found'; point: PostcodePoint } | { kind: 'not_found' } | { kind: 'unavailable' }
export type LookupProvider = 'postcodes_io' | 'google'

const TIMEOUT_MS = 4000
const TTL_MS = 6 * 60 * 60 * 1000
/** Google's own limit on keeping a geocoded latitude/longitude (Service Specific Terms §6.3.1). */
export const GOOGLE_MAX_CACHE_MS = 30 * 24 * 60 * 60 * 1000
/** How long this module keeps a Google point in memory. Must never exceed GOOGLE_MAX_CACHE_MS. */
export const GOOGLE_TTL_MS = TTL_MS
if (GOOGLE_TTL_MS > GOOGLE_MAX_CACHE_MS) throw new Error('delivery geo: the Google cache may not outlive Google’s 30-day limit')
const MAX_CACHE = 5000
// Per-instance memory cache: found AND not-found answers (a not-found postcode stays not found); 'unavailable' is never cached.
const cache = new Map<string, { at: number; value: LookupResult }>()

function remember(key: string, value: LookupResult): LookupResult {
  if (value.kind === 'unavailable') return value
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string)
  cache.set(key, { at: Date.now(), value })
  return value
}
function recall(key: string): LookupResult | null {
  const hit = cache.get(key)
  if (!hit) return null
  if (Date.now() - hit.at >= TTL_MS) { cache.delete(key); return null }
  return hit.value
}

/** Test seams: a stand-in fetch, a stand-in key, the cache's entries (scripts/delivery-1.cjs, scripts/delivery-2.cjs). */
// delivery-6: two plain parameters, not a spread — a spread of `typeof fetch`'s arguments fails to compile (TS2556) under the
// stand-alone tsconfigs some harnesses use (no DOM `lib` overload tuple). Same call, same behaviour.
type FetchFn = (input: string, init?: RequestInit) => Promise<Response>
const realFetch: FetchFn = (input, init) => fetch(input, init)
let fetchImpl: FetchFn = realFetch
export function __setDeliveryGeoFetch(f: typeof fetch | null): void { fetchImpl = f ?? realFetch; cache.clear() }
let keyOverride: string | null | undefined
export function __setGoogleKey(k: string | null | undefined): void { keyOverride = k; cache.clear() }
export function __cacheEntries(): Array<{ key: string; ageMs: number; value: LookupResult }> {
  return [...cache.entries()].map(([key, v]) => ({ key, ageMs: Date.now() - v.at, value: v.value }))
}
/** Test seam: age every cache entry by `ms` (the TTL check). */
export function __ageCache(ms: number): void { for (const v of cache.values()) v.at -= ms }

function googleKey(): string | null {
  const k = keyOverride !== undefined ? keyOverride : process.env.GOOGLE_MAPS_API_KEY
  return k && k.trim() ? k.trim() : null
}

const upper = (c: string | null | undefined) => String(c ?? '').trim().toUpperCase()
export { POSTCODES_IO_COUNTRIES }
/** Which lookup a country uses: postcodes.io for country GB only, Google for every other. */
export const lookupProviderFor = (country: string | null | undefined): LookupProvider => (POSTCODES_IO_COUNTRIES.includes(upper(country)) ? 'postcodes_io' : 'google')
/** Is the country's lookup ready? GB: always (postcodes.io needs no key). Elsewhere: GOOGLE_MAPS_API_KEY is set. A country
 *  whose lookup is not ready offers no delivery at all (lib/delivery/server.ts deliveryGate). */
export function lookupReady(country: string | null | undefined): boolean {
  if (!upper(country)) return false
  return lookupProviderFor(country) === 'postcodes_io' ? true : googleKey() !== null
}
/** delivery-1's name for the same question. */
export const lookupAvailableIn = (country: string | null | undefined): boolean => lookupReady(country)

// ── postcodes.io (country GB) ────────────────────────────────────────────────────────────────────────────────────────
async function postcodesIo(pc: string): Promise<LookupResult> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS)
  try {
    const res = await fetchImpl(`https://api.postcodes.io/postcodes/${encodeURIComponent(pc)}`, { signal: ctl.signal, headers: { accept: 'application/json' } })
    if (res.status === 404) return { kind: 'not_found' }
    if (!res.ok) return { kind: 'unavailable' }
    const body = await res.json() as { result?: { latitude?: number | null; longitude?: number | null; postcode?: string; parish?: string | null; admin_ward?: string | null; admin_district?: string | null; post_town?: string | null } }
    const r = body?.result
    if (!r || typeof r.latitude !== 'number' || typeof r.longitude !== 'number') return { kind: 'not_found' }
    // Town: the parish (a village or town name in England), else the ward, else the district. A best guess the customer can edit.
    const parish = r.parish && !/unparished/i.test(r.parish) ? r.parish.replace(/,\s*unparished.*$/i, '') : null
    const town = r.post_town ?? parish ?? r.admin_ward ?? r.admin_district ?? null
    return { kind: 'found', point: { lat: r.latitude, lng: r.longitude, town, postcode: r.postcode ?? pc } }
  } catch {
    return { kind: 'unavailable' }
  } finally {
    clearTimeout(timer)
  }
}

// ── Google Geocoding (every other country) ───────────────────────────────────────────────────────────────────────────
export type GooglePrecision = 'postcode' | 'address' | 'origin'
export interface GoogleResult {
  types?: string[]; partial_match?: boolean
  geometry?: { location?: { lat?: number; lng?: number }; location_type?: string }
  place_id?: string
}
const STREET_TYPES = ['street_address', 'premise', 'subpremise', 'route', 'intersection', 'establishment', 'point_of_interest']
/** Is a Google result precise enough? 'postcode': a postal-code result, matched whole. 'address': street or premise level
 *  (never APPROXIMATE, which is a town, a postal code or wider). 'origin' (the event's own place): a postal code, or anything
 *  street-level or finer (a venue, a park). Pure; scripts/delivery-2.cjs checks every rule. */
export function googlePrecise(r: GoogleResult | null | undefined, need: GooglePrecision): boolean {
  if (!r) return false
  const loc = r.geometry?.location
  if (typeof loc?.lat !== 'number' || typeof loc?.lng !== 'number') return false
  const types = r.types ?? []
  const lt = r.geometry?.location_type ?? ''
  if (need === 'postcode') return types.includes('postal_code') && r.partial_match !== true
  if (need === 'address') return lt !== 'APPROXIMATE' && types.some(t => STREET_TYPES.includes(t))
  return types.includes('postal_code') || (lt !== 'APPROXIMATE' && types.some(t => STREET_TYPES.includes(t) || t === 'park' || t === 'natural_feature'))
}

async function google(query: string, country: string, need: GooglePrecision, postcodeForDisplay: string): Promise<LookupResult> {
  const k = googleKey()
  if (!k) return { kind: 'unavailable' }
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS)
  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(query)}&components=${encodeURIComponent(`country:${upper(country)}`)}&key=${encodeURIComponent(k)}`
    const res = await fetchImpl(url, { signal: ctl.signal, headers: { accept: 'application/json' } })
    if (!res.ok) { console.error('[delivery geo] Google HTTP', res.status); return { kind: 'unavailable' } }
    const body = await res.json() as { status?: string; results?: GoogleResult[]; error_message?: string }
    if (body.status === 'ZERO_RESULTS') return { kind: 'not_found' }
    if (body.status !== 'OK') { console.error('[delivery geo] Google status', body.status, body.error_message ?? ''); return { kind: 'unavailable' } }
    const hit = (body.results ?? []).find(r => googlePrecise(r, need))
    if (!hit) return { kind: 'not_found' }
    // Only the point leaves this function: Google's address text is never kept or shown.
    return { kind: 'found', point: { lat: hit.geometry!.location!.lat!, lng: hit.geometry!.location!.lng!, town: null, postcode: postcodeForDisplay } }
  } catch {
    return { kind: 'unavailable' }
  } finally {
    clearTimeout(timer)
  }
}

export interface GeoContext { format: AddressFormat; countryName: string }

/** A postcode's point (and town, GB only), by the country's provider. */
export async function pointForPostcode(country: string | null | undefined, postcode: string | null | undefined, ctx?: GeoContext): Promise<LookupResult> {
  const pc = normalisePostcode(postcode)
  if (!pc) return { kind: 'not_found' }
  if (!lookupReady(country)) return { kind: 'unavailable' }
  const c = upper(country)
  if (lookupProviderFor(c) === 'postcodes_io') {
    if (!/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(pc)) return { kind: 'not_found' }
    const key = `GB:${pc}`
    return recall(key) ?? remember(key, await postcodesIo(pc))
  }
  if (!ctx) return { kind: 'unavailable' }
  const shown = tidyPostcode(ctx.format, String(postcode))
  const key = `G:${c}:postcode:${pc}`
  return recall(key) ?? remember(key, await google(postcodeGeocodeQuery(shown, ctx.format, ctx.countryName), c, 'postcode', shown))
}

/** A full address's point — Google countries only (country GB checks the postcode alone). */
export async function pointForAddress(country: string | null | undefined, a: { street: string; town: string; region?: string | null; postcode?: string | null }, ctx: GeoContext): Promise<LookupResult> {
  if (!String(a.street ?? '').trim() || !String(a.town ?? '').trim()) return { kind: 'not_found' }
  const c = upper(country)
  if (!lookupReady(c) || lookupProviderFor(c) !== 'google') return { kind: 'unavailable' }
  const pc = tidyPostcode(ctx.format, a.postcode ?? '')
  const q = addressGeocodeQuery({ street: a.street, town: a.town, region: a.region ?? undefined, postcode: pc }, ctx.format, ctx.countryName)
  const key = `G:${c}:address:${q.toLowerCase().replace(/\s+/g, ' ')}`
  return recall(key) ?? remember(key, await google(q, c, 'address', pc))
}

export interface EventPlace { postcode?: string | null; venue_name?: string | null; town?: string | null; region?: string | null; suburb?: string | null }
/** Does an event say enough about where it is to measure from? GB: a postcode. Elsewhere: a postal code, a venue or a town. */
export function eventHasPlace(country: string | null | undefined, e: EventPlace | null | undefined): boolean {
  if (!e) return false
  if (lookupProviderFor(country) === 'postcodes_io') return !!String(e.postcode ?? '').trim()
  return !!(String(e.postcode ?? '').trim() || String(e.venue_name ?? '').trim() || String(e.town ?? '').trim())
}
/** The event's own point: GB its postcode (postcodes.io); elsewhere its address (Google). */
export async function pointForEvent(country: string | null | undefined, e: EventPlace, ctx?: GeoContext): Promise<LookupResult> {
  const c = upper(country)
  if (lookupProviderFor(c) === 'postcodes_io') return pointForPostcode(c, e.postcode)
  if (!lookupReady(c) || !ctx || !eventHasPlace(c, e)) return { kind: 'unavailable' }
  const q = eventGeocodeQuery(e, ctx.format, ctx.countryName)
  const key = `G:${c}:origin:${q.toLowerCase().replace(/\s+/g, ' ')}`
  return recall(key) ?? remember(key, await google(q, c, 'origin', tidyPostcode(ctx.format, e.postcode ?? '')))
}

/** The town for a postcode (for pre-filling the address), or null. GB only — Google's address text is never shown. */
export async function townForPostcode(country: string | null | undefined, postcode: string | null | undefined): Promise<string | null> {
  if (lookupProviderFor(country) !== 'postcodes_io') return null
  const r = await pointForPostcode(country, postcode)
  return r.kind === 'found' ? r.point.town : null
}

export interface AreaCheck {
  result: AreaResult
  /** Straight-line metres from the event (inside / outside only). */
  distanceM: number | null
  point: PostcodePoint | null
  /** Who found the point: decides how long an order may keep it (lib/order-retention.ts). */
  provider: LookupProvider
}

function measure(origin: LookupResult, dest: LookupResult, radiusM: number, provider: LookupProvider): AreaCheck {
  if (dest.kind === 'not_found') return { result: 'not_found', distanceM: null, point: null, provider }
  if (origin.kind !== 'found' || dest.kind !== 'found') return { result: 'unavailable', distanceM: null, point: null, provider }
  const d = Math.round(haversineM({ latitude: origin.point.lat, longitude: origin.point.lng }, { latitude: dest.point.lat, longitude: dest.point.lng }))
  return { result: d <= radiusM ? 'inside' : 'outside', distanceM: d, point: dest.point, provider }
}

/** delivery-1's postcode check, country GB: origin = the event's postcode. Any other country → 'unavailable' here (it needs
 *  checkDeliveryArea, which knows the address format). */
export async function checkArea(country: string | null | undefined, eventPostcode: string | null | undefined, customerPostcode: string | null | undefined, radiusM: number | null): Promise<AreaCheck> {
  const provider = lookupProviderFor(country)
  if (!normalisePostcode(customerPostcode)) return { result: 'not_found', distanceM: null, point: null, provider }
  if (provider !== 'postcodes_io') return { result: 'unavailable', distanceM: null, point: null, provider }
  if (!eventPostcode || !radiusM || !lookupReady(country)) return { result: 'unavailable', distanceM: null, point: null, provider }
  const [origin, dest] = await Promise.all([pointForPostcode(country, eventPostcode), pointForPostcode(country, customerPostcode)])
  return measure(origin, dest, radiusM, provider)
}

/** delivery-2: THE CHECK, in the country's way. `by: 'postcode'` — the postal code alone (the sheet; GB always);
 *  `by: 'address'` — the full address (the checkout and server re-check of a 'postcodeThenAddress' format, and every check
 *  of an 'address' format). Origin = the event's own place. Country GB always checks the postcode (delivery-1). */
export async function checkDeliveryArea(opts: {
  country: string | null | undefined; ctx: GeoContext; event: EventPlace; radiusM: number | null
  by: 'postcode' | 'address'
  customer: { postcode?: string | null; street?: string | null; town?: string | null; region?: string | null }
}): Promise<AreaCheck> {
  const { country, ctx, event, radiusM, by, customer } = opts
  const provider = lookupProviderFor(country)
  if (provider === 'postcodes_io') return checkArea(country, event.postcode, customer.postcode, radiusM)
  if (by === 'postcode' && !normalisePostcode(customer.postcode)) return { result: 'not_found', distanceM: null, point: null, provider }
  if (by === 'address' && (!String(customer.street ?? '').trim() || !String(customer.town ?? '').trim())) return { result: 'not_found', distanceM: null, point: null, provider }
  if (!radiusM || !lookupReady(country)) return { result: 'unavailable', distanceM: null, point: null, provider }
  const [origin, dest] = await Promise.all([
    pointForEvent(country, event, ctx),
    by === 'postcode'
      ? pointForPostcode(country, customer.postcode, ctx)
      : pointForAddress(country, { street: String(customer.street ?? ''), town: String(customer.town ?? ''), region: customer.region ?? null, postcode: customer.postcode ?? '' }, ctx),
  ])
  return measure(origin, dest, radiusM, provider)
}

// delivery-2: providers (which country uses postcodes.io) live in lib/delivery/providers.ts, shared with lib/order-retention.ts.
