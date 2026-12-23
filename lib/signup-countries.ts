// lib/signup-countries.ts — the countries a truck can be created in, as signup and admin need them. SERVER-ONLY.
//
// 🔴 SWITCHED-ON ONLY (country_settings.enabled). Each entry carries exactly what the "Where's your truck
// based?" step needs — names, zones, the phone copy and a flag — never the settings row.
import 'server-only'
import { listCountrySettingsCached } from '@/lib/country-settings'
import { phoneCopyOf } from '@/lib/phone-copy'
import { flagDataUri } from '@/lib/flags'
import { MARKETING_COUNTRY } from '@/lib/marketing-country'
import type { SignupCountry } from '@/lib/signup-country-types'
import { cleanCountry, cleanZone, timezoneKeepsPage, timezoneSuggestion } from '@/lib/timezone-country'   // country-detection

export async function signupCountries(): Promise<SignupCountry[]> {
  const all = await listCountrySettingsCached()
  return all.filter(c => c.enabled).map(c => ({
    code: c.countryCode,
    name: c.name,
    shortName: c.shortName,
    timezones: [...c.timezones],
    defaultTimezone: c.defaultTimezone,
    locale: c.locale,
    phone: phoneCopyOf(c),
    flag: flagDataUri(c.countryCode),
    addressFormat: c.addressFormat,
  }))
}

/** The pre-filled country: the visitor's (x-vercel-ip-country) when it is switched on, otherwise the marketing
 *  country (GB). `fromLocation` says which — the step only claims "we guessed this from where you are" when true.
 *  🔴 country-detection (23 December 2026, docs/country-detection-report.md §5): THE DEVICE TIME ZONE AS A SECOND OPINION — when the IP
 *  country equals the page's / demo's country (`pageCountry`) but the device time zone (`timezone`) belongs to exactly one OTHER switched-on
 *  country 3+ hours from every zone of that country (lib/timezone-country.ts, the location strip's own rule), the guess is the time zone's
 *  country. Without a page / demo country, or a time zone, the guess is exactly as before. `by` says which rule decided.
 *  🔴 country-detection-fixes (23 December 2026, open item 134's rule, docs/country-detection-fixes-report.md §2): and the other way round —
 *  when the IP country DIFFERS from the page's / demo's country but the device zone belongs to exactly one switched-on country, that country
 *  IS the page's / demo's, and the zone is 3+ hours from every zone of the IP country (timezoneKeepsPage), the guess is the page's / demo's
 *  country, not the IP's. Needed since the demo itself follows the time zone (item 135): an NC device behind a French IP now gets an NC
 *  demo, and without this its signup would pre-fill France. */
export function guessSignupCountry(list: SignupCountry[], ipCountry: string | null, opts: { pageCountry?: string | null; timezone?: string | null; at?: Date } = {}):
  { code: string; fromLocation: boolean; by: 'ip' | 'timezone' | 'default' } {
  const ip = (ipCountry ?? '').trim().toUpperCase()
  if (ip && list.some(c => c.code === ip)) {
    const page = cleanCountry(opts.pageCountry)
    if (page && page === ip) {
      const tc = timezoneSuggestion({ zone: cleanZone(opts.timezone), against: ip, rows: list.map(c => ({ countryCode: c.code, timezones: c.timezones })), at: opts.at })
      if (tc && list.some(c => c.code === tc)) return { code: tc, fromLocation: true, by: 'timezone' }
    } else if (page && list.some(c => c.code === page)
      && timezoneKeepsPage({ zone: cleanZone(opts.timezone), page, ip, rows: list.map(c => ({ countryCode: c.code, timezones: c.timezones })), at: opts.at })) {
      return { code: page, fromLocation: true, by: 'timezone' }
    }
    return { code: ip, fromLocation: true, by: 'ip' }
  }
  const fallback = list.find(c => c.code === MARKETING_COUNTRY) ?? list[0]
  return { code: fallback?.code ?? MARKETING_COUNTRY, fromLocation: false, by: 'default' }
}
