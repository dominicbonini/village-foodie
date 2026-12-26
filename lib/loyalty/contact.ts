// lib/loyalty/contact.ts — loyalty-3 (26 December 2026, docs/loyalty-3-report.md): WHO A LOYALTY CARD BELONGS TO — an email address
// and/or a phone number. Client-safe (no hashing here): the screens use it to decide when to look a card up; the server hashes.
//   • email: trimmed and lower-cased, the same rule as reviews (lib/reviews/model.ts normaliseEmail);
//   • phone: put into international format (E.164, "+447700900123") using the truck's country for a number written nationally, or its
//     own country when it starts with + — libphonenumber's "possible" check (lib/phone.ts). Anything else is not a phone key.
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/min'

export function loyaltyEmail(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const e = v.trim().toLowerCase()
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null
}

/** A phone number in international format, or null. `country` = the truck's (ISO alpha-2). */
export function loyaltyPhone(v: unknown, country: string | null | undefined): string | null {
  if (typeof v !== 'string') return null
  const text = v.trim()
  if (!text || text.length > 40 || /[a-z@]/i.test(text)) return null
  try {
    const p = parsePhoneNumberFromString(text, String(country || 'GB').trim().toUpperCase() as CountryCode)
    return p && p.isPossible() ? p.number : null
  } catch { return null }
}

/** The contact a lookup can use: either is enough. */
export interface LoyaltyContact { email: string | null; phone: string | null }
export const contactOf = (email: unknown, phone: unknown, country: string | null | undefined): LoyaltyContact =>
  ({ email: loyaltyEmail(email), phone: loyaltyPhone(phone, country) })
export const hasContact = (c: LoyaltyContact): boolean => !!(c.email || c.phone)
