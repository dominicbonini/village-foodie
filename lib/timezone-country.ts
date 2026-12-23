// lib/timezone-country.ts — country-detection (23 December 2026, docs/country-detection-report.md): THE DEVICE TIME ZONE AS A SECOND OPINION.
// Pure and client-safe (no imports), so the server (the signup guess, the recorded signals) and the harness use the SAME rule. The location
// strip's inline script (components/public/landing/LocationBanner.tsx) carries an ES5 copy of `zoneOffsetMinutes` / `isFarFrom` /
// `timezoneCountryOf`, because it must run before the first paint with no bundle; scripts/country-detection.cjs checks the two agree.
//
// 🔴 THE MAP COMES FROM THE ONE COUNTRY CONFIGURATION: country_settings.timezones of the SWITCHED-ON countries — never a hand-kept list.
//   • A zone counts only when it belongs to exactly ONE switched-on country (Pacific/Noumea → NC). A zone two countries list is ignored.
//   • A zone the configuration does not list (America/Detroit, say) has no country: it is never an opinion.
//   • Browsers may name a zone by an older alias (Chrome: "Asia/Calcutta" for Asia/Kolkata). `timezoneCountryOf` falls back to comparing
//     the runtime's canonical names of both, so an alias still maps — no alias list is kept here either.
// 🔴 "POINTING ELSEWHERE" NEEDS 3 HOURS: a zone only counts against a country when its CURRENT UTC offset differs by 3 hours or more from
//   EVERY zone of that country (Europe/Paris vs the UK — 1 hour — is ignored; Pacific/Noumea vs France — 9 or 10 hours — counts).

/** 3 hours, in minutes. */
export const FAR_MINUTES = 180

export interface ZoneCountryRow { countryCode: string; enabled?: boolean; timezones: readonly string[] }

/** zone → country, for the zones that belong to exactly one of the given (switched-on) countries. */
export function uniqueZoneMap(rows: readonly ZoneCountryRow[]): Record<string, string> {
  const owners = new Map<string, Set<string>>()
  for (const r of rows) {
    if (r.enabled === false) continue
    for (const z of r.timezones ?? []) {
      if (typeof z !== 'string' || !z) continue
      const s = owners.get(z) ?? new Set<string>()
      s.add(r.countryCode.toUpperCase()); owners.set(z, s)
    }
  }
  const out: Record<string, string> = {}
  for (const [z, s] of owners) if (s.size === 1) out[z] = [...s][0]
  return out
}

/** A zone's current UTC offset in minutes (Pacific/Noumea → 660), or null when the runtime does not know the zone. */
export function zoneOffsetMinutes(zone: string, at: Date = new Date()): number | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour12: false, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at)
    const o: Record<string, number> = {}
    for (const p of parts) o[p.type] = Number(p.value)
    const local = Date.UTC(o.year, o.month - 1, o.day, o.hour % 24, o.minute)
    const utc = Math.floor(at.getTime() / 60000) * 60000
    return Math.round((local - utc) / 60000)
  } catch {
    return null
  }
}

/** True when `zone`'s offset is FAR_MINUTES or more from EVERY one of `countryZones` (and both are known). An unknown zone, or a country with
 *  no known zone, is never "far" — no opinion. */
export function isFarFrom(zone: string, countryZones: readonly string[], at: Date = new Date()): boolean {
  const mine = zoneOffsetMinutes(zone, at)
  if (mine === null) return false
  let compared = 0
  for (const z of countryZones) {
    const theirs = zoneOffsetMinutes(z, at)
    if (theirs === null) continue
    compared++
    if (Math.abs(mine - theirs) < FAR_MINUTES) return false
  }
  return compared > 0
}

/** The runtime's canonical name for a zone ("Asia/Kolkata" may come back as "Asia/Calcutta"), or null when unknown. */
function canonicalZone(zone: string): string | null {
  try { return new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone } catch { return null }
}

/** The one switched-on country a device zone belongs to, or null (unlisted, shared, or not a zone). */
export function timezoneCountryOf(zone: string | null | undefined, map: Readonly<Record<string, string>>): string | null {
  if (!zone || typeof zone !== 'string') return null
  if (Object.prototype.hasOwnProperty.call(map, zone)) return map[zone]
  const want = canonicalZone(zone)
  if (!want) return null
  const slash = zone.indexOf('/')
  const area = slash > 0 ? zone.slice(0, slash + 1) : ''
  for (const z of Object.keys(map)) {
    if (area && z.indexOf(area) !== 0) continue   // aliases keep their area (Asia/Calcutta ↔ Asia/Kolkata): compare within it only
    if (canonicalZone(z) === want) return map[z]
  }
  return null
}

/**
 * The time zone's suggestion against a country (rule d of the location strip; the signup guess's exception): the zone's own country when it
 * is a different switched-on country AND 3+ hours from every zone of `against`; otherwise null.
 */
export function timezoneSuggestion(o: {
  zone: string | null | undefined
  against: string
  rows: readonly ZoneCountryRow[]
  at?: Date
}): string | null {
  const against = String(o.against ?? '').toUpperCase()
  if (!o.zone || !against) return null
  const own = o.rows.find(r => r.countryCode.toUpperCase() === against && r.enabled !== false)
  if (!own) return null
  const tc = timezoneCountryOf(o.zone, uniqueZoneMap(o.rows))
  if (!tc || tc === against) return null
  return isFarFrom(o.zone, own.timezones, o.at) ? tc : null
}

/**
 * country-detection-fixes (23 December 2026, open item 134): RULE C STEPS ASIDE FOR THE PAGE'S OWN TIME ZONE — true when the device zone
 * belongs to exactly one switched-on country, that country IS the page's, and the zone is 3+ hours from every zone of the IP country. An NC
 * device on /nc behind a French IP: true, so the strip does not ask "In France?". Unknown zone, shared zone, or an IP country with no known
 * zone → false (rule c stands, as before). The strip's inline script carries the ES5 copy; scripts/country-detection.cjs checks they agree.
 */
export function timezoneKeepsPage(o: {
  zone: string | null | undefined
  page: string
  ip: string
  rows: readonly ZoneCountryRow[]
  at?: Date
}): boolean {
  const page = String(o.page ?? '').toUpperCase(), ip = String(o.ip ?? '').toUpperCase()
  if (!o.zone || !page || !ip || page === ip) return false
  const ipRow = o.rows.find(r => r.countryCode.toUpperCase() === ip && r.enabled !== false)
  if (!ipRow) return false
  if (timezoneCountryOf(o.zone, uniqueZoneMap(o.rows)) !== page) return false
  return isFarFrom(o.zone, ipRow.timezones, o.at)
}

/** A device zone as sent by a browser: an IANA-looking name, at most 64 characters, else null. */
export function cleanZone(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const z = v.trim()
  return z.length > 0 && z.length <= 64 && /^[A-Za-z][A-Za-z0-9_+\-]*(\/[A-Za-z0-9_+\-]+)*$/.test(z) ? z : null
}

/** A two-letter country code, upper case, else null. */
export function cleanCountry(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const c = v.trim().toUpperCase()
  return /^[A-Z]{2}$/.test(c) ? c : null
}

/** The first entry of an Accept-Language header ("fr-NC,fr;q=0.9" → "fr-NC"), at most 35 characters, else null. */
export function firstAcceptLanguage(v: string | null | undefined): string | null {
  if (!v) return null
  const first = v.split(',')[0].split(';')[0].trim()
  return first && first.length <= 35 && /^[A-Za-z]{1,8}(-[A-Za-z0-9]{1,8})*$/.test(first) ? first : null
}
