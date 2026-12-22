// lib/comparison-path.ts — seo-wording (22 December 2026): comparisonPath on its own, moved out of lib/comparison-server.ts (which
// re-exports it, so every existing import still works). The FAQ's {comparison.url} token (lib/faq/public.ts, lib/admin/faq-store.ts)
// needs the address only; importing lib/comparison-server for it pulled that module's whole graph — including a JSX component's type
// — into every plain-tsc compile of the FAQ modules (scripts/inbox-1.cjs, inbox-2.cjs, enquiries-backend-1.cjs).
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/comparison'
import { COUNTRY_PATH_SEGMENTS } from '@/lib/marketing-country'
import { NO_COMPARISON_PAGE } from '@/lib/comparison-types'

/** The address of a country's comparison page — '/de/vergleich/foodtruck-bestellsystem', '/fr/comparatif/…' — or null when the
 *  country has no address, or is one that never has a comparison page (AE). compare-languages-1 (8 November 2026): the `comparison`
 *  namespace is in every language base now, so the address words come from the country's own language (comparison.path). */
export function comparisonPath(code: string, locale: string): string | null {
  const key = code.toUpperCase()
  const seg = COUNTRY_PATH_SEGMENTS[key]
  if (!seg || NO_COMPARISON_PAGE.includes(key)) return null
  const t = translatorFor(locale, 'comparison' as never) as unknown as (key: string) => string
  return `/${seg}/${t('path.section')}/${t('path.slug')}`
}
