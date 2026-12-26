// lib/seo-meta.ts — seo-wording (22 December 2026, docs/seo-wording-report.md): THE MARKETING PAGES' <title> AND META DESCRIPTION.
//
// One place for the four pages Dominic's approved wording covers (the landing, /features, /faq and the comparison page) plus the new
// /<country>/product-information. Every word is a `seo` message in the page's language — written per language from the search terms
// people type there, not word for word — and every variant is chosen from DATA, never from a country typed here:
//   • {country} is the country's own short name (country_settings.short_name, else name — lib/marketing-meta.ts marketingCountry);
//   • a title that would be 60 characters or more with the country in it uses the same words without it (titleNoCountry);
//   • the features and FAQ descriptions name delivery only where the country offers it (settings.deliveryOffered — the gate the
//     features table's delivery row and the FAQ's show_in 'delivery' use);
//   • the comparison description names a competitor only when the country's comparison_country_copy.meta_vendor_id names one AND that
//     competitor is a column the public page shows (the caller checks; app/(public)/[country]/[section]/[slug]/page.tsx).
// Limits (the brief): titles under 60 characters, descriptions under 155 — counted in characters (code points).
import type { CountrySettings } from '@/lib/country-settings-types'
import { marketingCountry } from '@/lib/marketing-meta'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/seo'

/** The date the product information page's own words last changed (its sitemap lastmod and "Last updated" never go below it). */
export const PRODUCT_INFO_UPDATED = '2026-12-22'

export const TITLE_MAX = 59
export const DESCRIPTION_MAX = 154

// seo-wording-2 (22 December 2026, docs/seo-wording-2-report.md): + the three search pages (lib/solution-pages.ts SOLUTION_KEY).
// website-features-1 (26 December 2026): + 'loyalty' (/<country>/food-truck-loyalty-program).
export type SeoPage = 'home' | 'features' | 'faq' | 'comparison' | 'productInfo' | 'preOrder' | 'onlineOrdering' | 'kds' | 'loyalty'

const chars = (s: string) => [...s].length

/** The first candidate within `max` characters, else the last (the shortest by construction). */
export function fitTo(max: number, ...candidates: string[]): string {
  return candidates.find(c => chars(c) <= max) ?? candidates[candidates.length - 1]
}

/** A page's title and description in its country's language. `vendor`: comparison only — the competitor the description names.
 *  `apps` (kds only): both apps are in the country's stores — the description names them only then (country_settings app flags). */
export function seoMeta(page: SeoPage, s: Pick<CountrySettings, 'locale' | 'shortName' | 'name' | 'deliveryOffered'>, opts: { vendor?: string | null; apps?: boolean } = {}):
  { title: string; description: string } {
  const t = translatorFor(s.locale, 'seo')
  const country = marketingCountry(s).short
  const delivery = s.deliveryOffered === true
  switch (page) {
    case 'home':
      return { title: t('home.title'), description: t('home.description') }
    case 'features':
      return {
        title: fitTo(TITLE_MAX, t('features.title', { country }), t('features.titleNoCountry')),
        description: t(delivery ? 'features.description' : 'features.descriptionNoDelivery'),
      }
    case 'faq':
      return {
        title: fitTo(TITLE_MAX, t('faq.title', { country }), t('faq.titleNoCountry')),
        description: t(delivery ? 'faq.description' : 'faq.descriptionNoDelivery'),
      }
    case 'comparison': {
      const plain = t('comparison.description', { country })
      return {
        title: fitTo(TITLE_MAX, t('comparison.title', { country }), t('comparison.titleNoCountry')),
        description: opts.vendor ? fitTo(DESCRIPTION_MAX, t('comparison.descriptionNamed', { country, vendor: opts.vendor }), plain) : plain,
      }
    }
    case 'productInfo':
      return {
        title: fitTo(TITLE_MAX, t('productInfo.title', { country }), t('productInfo.titleNoCountry')),
        description: fitTo(DESCRIPTION_MAX, t('productInfo.description', { country }), t('productInfo.descriptionNoCountry')),
      }    // seo-wording-2: the three search pages. The pre-order title names no country (the approved UK title has none); a language whose
    // full title cannot fit uses its short one.
    case 'preOrder':
      return { title: fitTo(TITLE_MAX, t('preOrder.title'), t('preOrder.titleShort')), description: t('preOrder.description') }
    case 'onlineOrdering':
      return {
        title: fitTo(TITLE_MAX, t('onlineOrdering.title', { country }), t('onlineOrdering.titleNoCountry')),
        description: t('onlineOrdering.description'),
      }
    case 'kds':
      return {
        title: fitTo(TITLE_MAX, t('kds.title', { country }), t('kds.titleNoCountry')),
        description: t(opts.apps ? 'kds.description' : 'kds.descriptionWeb'),
      }
    // website-features-1: Dominic's title and description (no country in either)
    case 'loyalty':
      return { title: t('loyalty.title'), description: t('loyalty.description') }
  }
}

/** The SoftwareApplication's description (the approved "standard description", section 4), in the page's language. */
export const appDescriptionOf = (locale: string): string => translatorFor(locale, 'seo')('appDescription')

/** The link to the product information page from /features and /faq, in the page's language. */
export const productInfoLinkText = (locale: string): string => translatorFor(locale, 'seo')('productInfoLink')
