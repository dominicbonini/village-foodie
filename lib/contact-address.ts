// lib/contact-address.ts — 🔴 THE EMAIL ADDRESS A COUNTRY'S PAGES GIVE (faq-email-1, 14 December 2026; docs/faq-email-1-report.md §B).
// PURE, SERVER-SAFE AND CLIENT-SAFE (Admin › FAQ runs it in the browser for the preview and the check).
//
// Until faq-email-1 the public site gave hello@hatchgrab.com everywhere (the contact page, the FAQ, the emails' Reply-To); no page
// chose an address by country. This is now the ONE rule, read by the FAQ's {email} (lib/faq/live-values.ts):
//   the country's language (the first part of its country_settings.locale: es-MX → es) → the alias for that language
//   (lib/inbox/aliases.ts ALIAS_LANGUAGE: es → hola@) — ONLY if that alias is in the mail aliases list (outreach_settings
//   'mail_aliases', read by lib/contact-address-server.ts) — else hello@hatchgrab.com.
// So GB → hello@, ES / AR / CO … → hola@, BR / PT → ola@, FR / LU → bonjour@, DE / AT / CH → hallo@, BE (nl-BE) → hello@ (no Dutch alias).
// Every alias is delivered into hello@ (inbox-1), so whichever address shows, the mail arrives. A country's address changes only by
// data: its locale, or an alias added to / removed from the list.
// ⛔ Nothing here sends or routes mail: the Inbox and enquiries (lib/inbox, lib/enquiries) are untouched by this rule.
import { ALIAS_LANGUAGE, HELLO_ADDRESS, parseAliases } from '@/lib/inbox/aliases'

/** The alias local part for each language (es → 'hola'), from ALIAS_LANGUAGE (one alias per language). */
const ALIAS_OF_LANGUAGE: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(ALIAS_LANGUAGE).map(([local, lang]) => [lang, local]))

/** A locale's language: 'es-MX' → 'es', 'fil-PH' → 'fil', 'sr-Latn-RS' → 'sr'. */
export const languageOf = (locale: string): string => String(locale ?? '').split(/[-_]/)[0].toLowerCase()

/** The address a country with this locale gives: its language's alias when that alias is in `aliases`, else hello@. */
export function countryEmail(locale: string, aliases: readonly string[] | null | undefined): string {
  const local = ALIAS_OF_LANGUAGE[languageOf(locale)]
  if (!local) return HELLO_ADDRESS
  const address = `${local}@hatchgrab.com`
  return parseAliases(aliases ?? []).includes(address) ? address : HELLO_ADDRESS
}
