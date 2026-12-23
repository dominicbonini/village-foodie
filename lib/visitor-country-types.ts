// lib/visitor-country-types.ts — the country menu's props (Phase 2D-1). Client-safe: names and a flag image only,
// never a settings row.
// country-picker-1 (23 October 2026): `ownName` is the country's name IN ITS OWN LANGUAGE (Intl, in the row's locale —
// "Deutschland", "Ελλάδα", "United Kingdom"), and `lang` that locale, for the picker's list; `name` stays English (the
// list is sorted by it, so the order is the same for everyone).
export interface VisitorCountryOption { code: string; name: string; shortName: string; ownName: string; lang: string; flag: string | null }
export interface VisitorCountryMenu { current: VisitorCountryOption; options: VisitorCountryOption[]; remember: string | null }

/** The cookie a visitor's choice is kept in. Read on the server (lib/visitor-country.ts), written by the menu. */
export const VISITOR_COUNTRY_COOKIE = 'hg_country'
export const VISITOR_COUNTRY_MAX_AGE = 60 * 60 * 24 * 365

/** demo-email (23 December 2026, Part 5): the visitor's IP country (x-vercel-ip-country), copied by proxy.ts into a small first-party cookie
 *  on the country pages, so the location banner's inline script can decide BEFORE the first paint — the pages stay cacheable. Not httpOnly
 *  (the script reads it); not a choice (only hg_country is).
 *  🔴 country-detection (23 December 2026): A SESSION COOKIE NOW (no Max-Age / Expires — it ends with the browser session), set ONLY when the
 *  IP country differs from the page's country and holding just that two-letter code; cleared when they match. Its absence tells the strip the
 *  IP country is the page's own (the time-zone rule's condition). The 30-day cookie set on every country page is gone. */
export const IP_COUNTRY_COOKIE = 'hg_ipc'
/** The location banner's dismissal — a preference of its own, separate from hg_country: the time it was closed (ms since 1970), kept 90 days.
 *  country-detection (23 December 2026): was "closed" for a year. */
export const LOCATION_BANNER_CLOSED_COOKIE = 'hg_locbar'
export const LOCATION_BANNER_CLOSED_DAYS = 90
