// lib/software-app-ld.ts — seo-wording (22 December 2026, docs/seo-wording-report.md): THE ONE SoftwareApplication GRAPH for the
// landing, /features and /<country>/product-information.
//
// Organization (HatchGrab Ltd — lib/company.ts), WebSite and SoftwareApplication with an Offer per plan offered in the country, in its
// currency, from public.plans / plan_prices (lib/structured-data.ts landingGraph → planOffersLd → offerPlans: the SAME rows the pricing
// cards, /features and the product information page render). Its description is the approved standard description (`seo.appDescription`,
// section 4 of the wording) in the page's language. ⛔ No aggregateRating and no review — HatchGrab has none to show (35.ak-7).
// The landing renders it as before (components/public/landing/landing-current-sections.tsx LandingJsonLd), its Offers' url "<landing>#pricing";
// the other two pages pass their own address as `offerUrl`, because the prices they show are on that page.
import 'server-only'
import type { VisitorCountry } from '@/lib/visitor-country'
import type { PlanCatalog } from '@/lib/plans'
import { landingGraph } from '@/lib/structured-data'
import { aboutPhotoUrl } from '@/lib/about-server'
import { HATCHGRAB_ORIGIN, countryPagePath } from '@/lib/marketing-country'
import { marketingCountry } from '@/lib/marketing-meta'
import { BRANDS } from '@/lib/brand'
import { appDescriptionOf } from '@/lib/seo-meta'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/landing'

export function softwareGraph(opts: {
  visitor: VisitorCountry
  /** The plan catalogue in the page's language (localizePlans). */
  catalog: PlanCatalog
  /** The country's app flags (country_settings.ios_app_available / android_app_available). */
  apps: { ios: boolean; android: boolean }
  /** The page that shows the prices; omitted on the landing. */
  offerUrl?: string
}) {
  const s = opts.visitor.settings
  const t = translatorFor(s.locale, 'landing')
  return landingGraph({
    countryCode: s.countryCode,
    currency: s.currency,
    pageUrl: HATCHGRAB_ORIGIN + (countryPagePath(s.countryCode, 'landing') ?? ''),
    catalog: opts.catalog,
    founderImage: aboutPhotoUrl(),
    pricesShown: s.enabled,
    apps: opts.apps,
    offerUrl: opts.offerUrl,
    app: {
      name: BRANDS.HATCHGRAB.name,
      applicationCategory: 'BusinessApplication',
      applicationSubCategory: t('jsonLd.subCategory'),
      description: appDescriptionOf(s.locale),
      inLanguage: marketingCountry(s).lang,
      countriesSupported: opts.visitor.menu.options.map(o => o.code),
      audience: { '@type': 'BusinessAudience', audienceType: t('jsonLd.audience') },
    },
  })
}

/** The graph as a <script> body: `<` escaped, as the FAQ and comparison pages do. */
export const ldJson = (graph: unknown): string => JSON.stringify(graph).replace(/</g, '\\u003c')
