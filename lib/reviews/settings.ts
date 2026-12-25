// lib/reviews/settings.ts — Manage › Settings › "Ask for Google reviews" (reviews-1, 25 December 2026; docs/reviews-1-report.md).
// The server side of the card: read the truck's settings, save them, and "Find my business" (Google Places Text Search, server-side key).
// Available on EVERY plan (Dominic, 25 Dec 2026) — no feature gate. The truck switches it on; nothing is asked of customers.
//
// 🔴 THE SWITCH NEEDS A LINK: review requests cannot be on without a valid Google review link (lib/reviews/link.ts) — saving
// enabled = true with no valid link is refused, and clearing the link switches it off.
// The link is either PASTED (Google's review link, g.page, Maps or search.google.com — anything else is refused) or BUILT from the
// place the truck confirmed with "Find my business" (https://search.google.com/local/writereview?placeid=<id>).
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { checkGoogleReviewUrl, reviewUrlForPlace } from './link'
import { TIMINGS, timingOf, type Timing } from './model'

export type ReviewPlace = { placeId: string; name: string; address: string }
export type ReviewSettings = {
  enabled: boolean
  /** The stored review link (null = none). */
  url: string | null
  /** The business confirmed with Find my business; null when the link was pasted. */
  place: ReviewPlace | null
  timing: Timing
}
export type SaveInput = { enabled?: unknown; link?: unknown; place?: unknown; timing?: unknown }
export type SaveResult = { ok: true; settings: ReviewSettings } | { ok: false; code: 'invalid_url' | 'settings_save_failed' }

type Row = Record<string, unknown>
const str = (v: unknown) => (typeof v === 'string' ? v : null)
const PLACE_ID = /^[A-Za-z0-9_-]{10,300}$/

function settingsOf(row: Row | null): ReviewSettings {
  if (!row) return { enabled: false, url: null, place: null, timing: timingOf(null) }
  const placeId = str(row.google_place_id)
  return {
    enabled: row.review_requests_enabled === true,
    url: str(row.google_review_url),
    place: placeId ? { placeId, name: str(row.google_place_name) ?? '', address: str(row.google_place_address) ?? '' } : null,
    timing: timingOf(row.review_request_timing),
  }
}

export async function readReviewSettings(db: SupabaseClient, truckId: string): Promise<ReviewSettings> {
  const { data } = await db.from('truck_review_settings')
    .select('review_requests_enabled, google_review_url, review_request_timing, google_place_id, google_place_name, google_place_address')
    .eq('truck_id', truckId).maybeSingle()
  return settingsOf((data as Row | null) ?? null)
}

/** A place from the browser: an id Google could have given, and the name and address the truck saw (trimmed, capped). */
export function placeOf(v: unknown): ReviewPlace | null | 'invalid' {
  if (v === null) return null
  if (!v || typeof v !== 'object') return 'invalid'
  const p = v as Row
  const placeId = str(p.placeId)?.trim() ?? ''
  if (!PLACE_ID.test(placeId)) return 'invalid'
  return { placeId, name: (str(p.name) ?? '').trim().slice(0, 200), address: (str(p.address) ?? '').trim().slice(0, 300) }
}

/** The new settings from the old and the input, or the refusal. Pure (the harness proves it). */
export function nextSettings(cur: ReviewSettings, input: SaveInput): { ok: true; settings: ReviewSettings } | { ok: false; code: 'invalid_url' | 'settings_save_failed' } {
  const next: ReviewSettings = { ...cur }
  if (input.place !== undefined) {
    const place = placeOf(input.place)
    if (place === 'invalid') return { ok: false, code: 'invalid_url' }
    next.place = place
    next.url = place ? reviewUrlForPlace(place.placeId) : null
  } else if (input.link !== undefined) {
    const raw = typeof input.link === 'string' ? input.link.trim() : input.link === null ? '' : null
    if (raw === null) return { ok: false, code: 'invalid_url' }
    if (raw === '') { next.url = null; next.place = null }
    else {
      const c = checkGoogleReviewUrl(raw)
      if (!c.ok) return { ok: false, code: 'invalid_url' }
      next.url = c.url
      next.place = null
    }
  }
  if (input.timing !== undefined) {
    if (!(TIMINGS as readonly unknown[]).includes(input.timing)) return { ok: false, code: 'settings_save_failed' }
    next.timing = input.timing as Timing
  }
  if (input.enabled !== undefined) {
    if (typeof input.enabled !== 'boolean') return { ok: false, code: 'settings_save_failed' }
    next.enabled = input.enabled
  }
  const linkOk = !!next.url && checkGoogleReviewUrl(next.url).ok
  if (next.enabled && !linkOk) {
    // Asking to switch on without a link is refused; losing the link (cleared) switches it off.
    if (input.enabled === true) return { ok: false, code: 'invalid_url' }
    next.enabled = false
  }
  return { ok: true, settings: next }
}

export async function saveReviewSettings(db: SupabaseClient, truckId: string, input: SaveInput, updatedBy: string | null): Promise<SaveResult> {
  const cur = await readReviewSettings(db, truckId)
  const r = nextSettings(cur, input)
  if (!r.ok) return r
  const s = r.settings
  const { error } = await db.from('truck_review_settings').upsert({
    truck_id: truckId, review_requests_enabled: s.enabled, google_review_url: s.url, review_request_timing: s.timing,
    google_place_id: s.place?.placeId ?? null, google_place_name: s.place?.name || null, google_place_address: s.place?.address || null,
    updated_at: new Date().toISOString(), updated_by: updatedBy,
  }, { onConflict: 'truck_id' })
  if (error) { console.error('[reviews] settings save failed:', error.message); return { ok: false, code: 'settings_save_failed' } }
  return { ok: true, settings: s }
}

// ── Find my business ──────────────────────────────────────────────────────────────────────────────────────────────────
export type FindResult = { state: 'ok'; results: ReviewPlace[] } | { state: 'none'; reason: 'no_key' | 'short' | 'google_failed' }
const SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText'
const TIMEOUT_MS = 4000
export const FIND_MAX = 5

/** Businesses matching what the truck typed (its name, and a town if it likes), in its own country: name and address only.
 *  Never throws; no key → `{ state: 'none', reason: 'no_key' }` (the card then offers only the paste box). */
export async function findBusiness(query: string, country: string | null, f: typeof fetch = fetch): Promise<FindResult> {
  const key = process.env.GOOGLE_MAPS_API_KEY?.trim()
  if (!key) return { state: 'none', reason: 'no_key' }
  const q = query.trim().slice(0, 120)
  if (q.length < 2) return { state: 'none', reason: 'short' }
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS)
  try {
    const res = await f(SEARCH_URL, {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress' },
      body: JSON.stringify({ textQuery: q, pageSize: FIND_MAX, ...(country && /^[A-Za-z]{2}$/.test(country) ? { regionCode: country.toLowerCase() } : {}) }),
    })
    if (!res.ok) throw new Error(`Places ${res.status}`)
    const data = await res.json() as { places?: { id?: string; displayName?: { text?: string }; formattedAddress?: string }[] }
    const results = (data.places ?? []).flatMap(p => p.id && PLACE_ID.test(p.id)
      ? [{ placeId: p.id, name: (p.displayName?.text ?? '').slice(0, 200), address: (p.formattedAddress ?? '').slice(0, 300) }] : []).slice(0, FIND_MAX)
    return { state: 'ok', results }
  } catch (e) {
    console.error('[reviews] Find my business failed:', e instanceof Error ? e.message : e)
    return { state: 'none', reason: 'google_failed' }
  } finally { clearTimeout(timer) }
}

/** Whether Find my business can run here (the server has the Google key). */
export const findAvailable = () => !!process.env.GOOGLE_MAPS_API_KEY?.trim()
