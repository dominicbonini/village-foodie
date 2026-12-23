// lib/country-signals.ts — country-detection (23 December 2026, docs/country-detection-report.md §7): WHAT WAS SEEN, for diagnosis.
// SERVER-ONLY. On each landing demo build (app/api/demo) and each signup (app/api/setup create_truck) one row of public.country_signals
// (migration 20261182) keeps the country signals the request carried — COUNTRY CODES ONLY, never an IP address:
//   detected:  ip_country (x-vercel-ip-country), device_timezone + timezone_country (lib/timezone-country.ts), accept_language (first entry)
//   selected:  page_country (the page / demo the visitor came from), chosen_country (the hg_country cookie — an explicit choice),
//              guessed_country + changed_country (signup only: the pre-filled country, and whether the visitor changed it)
//   business:  country_used — the country the demo was built in / the truck was created in.
// A demo's row goes with the demo (truck_id → trucks ON DELETE CASCADE, so the sweep's truck delete takes it); a signup's row is deleted by the
// hourly sweep after 12 months (purgeOldSignupSignals). 🔴 NEVER THROWS, never blocks a build or a signup: a failed write is logged, no more.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { listCountrySettingsCached } from '@/lib/country-settings'
import { VISITOR_COUNTRY_COOKIE } from '@/lib/visitor-country-types'
import { cleanCountry, cleanZone, firstAcceptLanguage, timezoneCountryOf, uniqueZoneMap } from '@/lib/timezone-country'

export type CountrySignalKind = 'demo_build' | 'signup'

export interface CountrySignalRow {
  kind: CountrySignalKind
  truck_id: string
  demo_id: string | null
  page_country: string | null
  ip_country: string | null
  chosen_country: string | null
  device_timezone: string | null
  timezone_country: string | null
  accept_language: string | null
  guessed_country: string | null
  country_used: string | null
  changed_country: boolean | null
}

/** The part of a request this reads: three headers-or-cookies, nothing else (no IP address). */
export interface SignalRequest {
  headers: { get(name: string): string | null }
  cookies: { get(name: string): { value: string } | undefined }
}

/** Twelve months, the longest a signup's row is kept. */
export const SIGNUP_SIGNAL_MONTHS = 12

/** The row, from the request and what the caller knows. Pure apart from the zone map, which the caller passes. */
export function countrySignalRow(req: SignalRequest, o: {
  kind: CountrySignalKind; truckId: string; demoId?: string | null; pageCountry?: unknown; timezone?: unknown
  guessedCountry?: unknown; countryUsed?: unknown; zoneMap: Readonly<Record<string, string>>
}): CountrySignalRow {
  const zone = cleanZone(o.timezone)
  const guessed = cleanCountry(o.guessedCountry)
  const used = cleanCountry(o.countryUsed)
  return {
    kind: o.kind,
    truck_id: o.truckId,
    demo_id: o.demoId ?? null,
    page_country: cleanCountry(o.pageCountry),
    ip_country: cleanCountry(req.headers.get('x-vercel-ip-country')),
    chosen_country: cleanCountry(req.cookies.get(VISITOR_COUNTRY_COOKIE)?.value),
    device_timezone: zone,
    timezone_country: timezoneCountryOf(zone, o.zoneMap),
    accept_language: firstAcceptLanguage(req.headers.get('accept-language')),
    guessed_country: o.kind === 'signup' ? guessed : null,
    country_used: used,
    changed_country: o.kind === 'signup' && guessed && used ? guessed !== used : null,
  }
}

/** The switched-on countries' unique zone map (lib/timezone-country.ts), from the 60-second cached settings; {} when they cannot be read. */
export async function switchedOnZoneMap(): Promise<Record<string, string>> {
  try {
    const all = await listCountrySettingsCached()
    return uniqueZoneMap(all.filter(c => c.enabled).map(c => ({ countryCode: c.countryCode, timezones: c.timezones })))
  } catch {
    return {}
  }
}

/** Write one row. Never throws. */
export async function recordCountrySignals(supabase: SupabaseClient, req: SignalRequest, o: Omit<Parameters<typeof countrySignalRow>[1], 'zoneMap'>): Promise<void> {
  try {
    const row = countrySignalRow(req, { ...o, zoneMap: await switchedOnZoneMap() })
    const { error } = await supabase.from('country_signals').insert(row)
    if (error) console.warn(`[country-signals] not recorded for ${o.truckId}: ${error.message}`)
  } catch (e) {
    console.warn(`[country-signals] not recorded for ${o.truckId}:`, e instanceof Error ? e.message : e)
  }
}

/** The operator's most recently claimed demo — its id and country — or null. The signup's "demo country" on /setup, and its demo_id. */
export async function claimedDemoOf(supabase: SupabaseClient, operatorId: string): Promise<{ demoId: string; country: string | null } | null> {
  try {
    // The same pick as lib/demo-menu-carry.ts: the operator's newest claimed session.
    const { data: session } = await supabase.from('demo_sessions').select('truck_id')
      .eq('claimed_by_operator_id', operatorId).order('created_at', { ascending: false }).limit(1).maybeSingle()
    const demoId = (session as { truck_id?: string } | null)?.truck_id
    if (!demoId) return null
    const { data: truck } = await supabase.from('trucks').select('country').eq('id', demoId).maybeSingle()
    return { demoId, country: cleanCountry((truck as { country?: string | null } | null)?.country ?? null) }
  } catch {
    return null
  }
}

/** The hourly sweep's step: signup rows older than 12 months go. Returns how many, or null when the delete failed. */
export async function purgeOldSignupSignals(supabase: SupabaseClient, now: Date = new Date()): Promise<number | null> {
  const cutoff = new Date(now); cutoff.setUTCMonth(cutoff.getUTCMonth() - SIGNUP_SIGNAL_MONTHS)
  const { data, error } = await supabase.from('country_signals').delete().eq('kind', 'signup').lt('created_at', cutoff.toISOString()).select('id')
  if (error) { console.warn('[country-signals] purge failed:', error.message); return null }
  return (data ?? []).length
}
