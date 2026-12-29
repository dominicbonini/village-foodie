// lib/i18n/caller-locale.ts — THE TRUCK'S LANGUAGE ON A CALL THE SERVER CANNOT TIE TO A TRUCK (security-tidy-1,
// 29 December 2026; docs/security-tidy-1-report.md).
//
// A Manage / dashboard / kitchen-screen call whose link is missing or no longer valid is refused before any truck is
// found, so the server has no truck to read the language from (lib/i18n/server-locale.ts localeForTruck). The page,
// though, already knows it: useTruckLocale (lib/i18n/use-t.ts) records it here, staffFetch (lib/native/staffFetch.ts)
// sends it as `X-HG-Locale`, and the route's refusal reads it back with callerLocale(req).
//
// 🔴 A LABEL, NEVER A CREDENTIAL. It only picks the words of a refusal; it grants nothing and is never trusted for
// anything else. An unknown or missing value is en-GB, as before.
// Client-safe: no server imports.
import { DEFAULT_LOCALE, LOCALES, type AppLocale } from './locales'

export const CALLER_LOCALE_HEADER = 'X-HG-Locale'

let current: AppLocale | null = null
/** useTruckLocale calls this with the truck's locale once it is known. */
export function setCallerLocale(locale: AppLocale | null): void { current = locale }
/** The locale staffFetch sends, or null before a truck page set one. */
export function getCallerLocale(): AppLocale | null { return current }

/** Server side: the caller's page language from `X-HG-Locale` if it is one of ours exactly, otherwise en-GB. */
export function callerLocale(req: { headers?: { get?(name: string): string | null } } | null | undefined): AppLocale {
  // Never a new way to fail: a request object without headers (a test double, an internal call) is en-GB.
  const v = (req?.headers?.get?.(CALLER_LOCALE_HEADER) || '').trim()
  return (LOCALES as readonly string[]).includes(v) ? (v as AppLocale) : DEFAULT_LOCALE
}
