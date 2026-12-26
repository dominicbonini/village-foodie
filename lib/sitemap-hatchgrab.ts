// lib/sitemap-hatchgrab.ts — site-accuracy-fixes (21 December 2026, docs/site-accuracy-fixes-report.md): THE HATCHGRAB SITEMAP'S ENTRIES,
// built once and kept (app/sitemap.ts serves them).
//
// 🔴 WHY THIS EXISTS: /sitemap.xml took 204 seconds and 9.4 MB in production (docs/gemini-claims-check-report.md). It was rebuilt on
// EVERY request (it read the host), asked the database for each country's plan dates one country at a time (about 210 × 3 reads),
// rebuilt each of the 94 live comparison pages from four whole tables each, and wrote every page's full hreflang set into the file
// (≈ 700 URLs × ≈ 200 alternates). Now:
//   • app/sitemap.ts is HatchGrab-only and STATIC (built ahead, refreshed at most daily, and at once when a marketing tag is expired):
//     proxy.ts sends /sitemap.xml on every other host to app/sitemap-villagefoodie.xml, so nothing here reads the request;
//   • the plan dates are THREE reads in all (plans, plan_features, and every country's plan_prices), not three per country;
//   • the comparison pages share the four whole-table reads (lib/comparison-server.ts liveComparisonPages);
//   • 🔴 NO hreflang IN THE SITEMAP. Each page declares its own set in its <head> (lib/marketing-meta.ts countryPageAlternates,
//     lib/comparison-server.ts liveComparisonAlternates, components/legal/translated-legal.tsx legalLanguages) — ONE source, which
//     Google accepts as fully as the sitemap form. The report says why the head and not the sitemap.
// The URL list itself is unchanged (seo-wording, 22 December 2026: + every live country's /product-information): every live country's landing and /features, every FAQ page with content, every live comparison
// page, the legal pages and their translations, /contact and /about. /compare (noindex) and the router addresses (302s) stay out.
import 'server-only'
import { unstable_cache } from 'next/cache'
import { HATCHGRAB_ORIGIN, MARKETING_COUNTRY, countryPagePath, routableCountries } from '@/lib/marketing-country'
import { MARKETING_COPY_UPDATED } from '@/lib/marketing-meta'
import { PRODUCT_INFO_UPDATED } from '@/lib/seo-meta'   // seo-wording
import { SOLUTION_PAGES_UPDATED, offeredSolutionPages } from '@/lib/solution-pages'   // seo-wording-2; website-features-1: only the pages a country has
import { GUIDE_PAGES, GUIDES_UPDATED } from '@/lib/guides'   // website-content-v3
import { TSE_COUNTRY, TSE_PATH, TSE_PAGE_UPDATED } from '@/lib/tse-page'   // website-content-v3
import { PRIVACY_PATH, TERMS_PATH, COUNTRY_TERMS_PATH, PRIVACY_UPDATED, TERMS_UPDATED, COUNTRY_TERMS_UPDATED, legalUpdatedDate } from '@/lib/legal'
import { ABOUT_PATH, ABOUT_UPDATED } from '@/lib/about'
import { MARKETING_TAGS } from '@/lib/marketing-tags'
import { DEPLOYMENT_KEY } from '@/lib/marketing-cache'

/** How long the built sitemap is kept when nothing expires it: one day (app/sitemap.ts's `revalidate` is the same number). */
export const SITEMAP_REVALIDATE_SECONDS = 86400

export interface SitemapEntry {
  url: string
  /** ISO date-time — a cached entry is JSON, so never a Date. */
  lastModified?: string
  changeFrequency: 'daily' | 'weekly' | 'monthly' | 'yearly'
  priority: number
}

type Row = { updated_at?: string | null; country_code?: string | null }

/** The newest updated_at of plans and plan_features (every country shows them) and of each country's plan_prices — three reads in
 *  all. Throws on a failed read (a sitemap with no dates is never kept). plan_prices is read in pages of 1,000 (a single read stops
 *  there — docs/plans-read-1000-cap). */
async function planDates(): Promise<{ shared: number | null; byCountry: Map<string, number> }> {
  const { supabase } = await import('@/lib/supabase')
  const newest = (rows: Row[] | null) => {
    let n: number | null = null
    for (const r of rows ?? []) { const t = r.updated_at ? Date.parse(r.updated_at) : NaN; if (Number.isFinite(t) && (n === null || t > n)) n = t }
    return n
  }
  const [plans, features] = await Promise.all([supabase.from('plans').select('updated_at'), supabase.from('plan_features').select('updated_at')])
  if (plans.error) throw new Error(`[sitemap] plans: ${plans.error.message}`)
  if (features.error) throw new Error(`[sitemap] plan_features: ${features.error.message}`)
  const shared = [newest(plans.data as Row[]), newest(features.data as Row[])].filter((t): t is number => t !== null)
  const byCountry = new Map<string, number>()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('plan_prices').select('country_code, plan_key, updated_at').order('country_code').order('plan_key').range(from, from + 999)
    if (error) throw new Error(`[sitemap] plan_prices: ${error.message}`)
    for (const r of (data ?? []) as Row[]) {
      const t = r.updated_at ? Date.parse(r.updated_at) : NaN
      const c = String(r.country_code ?? '').toUpperCase()
      if (c && Number.isFinite(t) && t > (byCountry.get(c) ?? -Infinity)) byCountry.set(c, t)
    }
    if (!data || data.length < 1000) break
  }
  return { shared: shared.length ? Math.max(...shared) : null, byCountry }
}

/** seo-wording (22 December 2026): the plan dates as JSON, through Next's data cache (expired by the marketing tags) — for the
 *  product information page's "Last updated", so its 210 built-ahead pages share one set of three reads instead of three each. */
const cachedPlanDates = unstable_cache(async () => {
  const d = await planDates()
  return { shared: d.shared, byCountry: Object.fromEntries(d.byCountry) as Record<string, number> }
}, ['seo-wording', 'plan-dates', DEPLOYMENT_KEY], { tags: [MARKETING_TAGS.countries, MARKETING_TAGS.plans], revalidate: false })
// ⚠️ revalidate FALSE, not a day: a timer here would give every built-ahead product page a one-day ISR timer (Next takes the shortest),
// which vercel-cost-1 took off the country pages. The tags expire it whenever plans, prices or countries change.

/** seo-wording: when a country's product information page last changed — the latest of its words' date (PRODUCT_INFO_UPDATED), the
 *  plans and plan features every country shows, the country's plan prices and its settings row (the sitemap's lastmod, the same rule). */
export async function productInfoUpdatedAt(code: string, settingsUpdatedAt: string | null | undefined): Promise<Date> {
  let d: { shared: number | null; byCountry: Record<string, number> }
  try { d = await cachedPlanDates() } catch (e) {
    if (!(e instanceof Error && /incrementalCache missing/.test(e.message))) throw e
    const raw = await planDates()   // a harness: no data cache
    d = { shared: raw.shared, byCountry: Object.fromEntries(raw.byCountry) }
  }
  const ts = [Date.parse(PRODUCT_INFO_UPDATED), d.shared, d.byCountry[code.toUpperCase()], settingsUpdatedAt ? Date.parse(settingsUpdatedAt) : null]
  return new Date(Math.max(...ts.filter((t): t is number => typeof t === 'number' && Number.isFinite(t))))
}

/** Three of the lists the sitemap is built from. STRICT is the tagged shared cache (lib/marketing-cache.ts — each read throws on a failure).
 *  LOOSE is the same data through the ordinary readers, for a run outside Next's runtime (a harness: no data cache there). */
interface SitemapReads {
  countries(): Promise<import('@/lib/country-settings-types').CountrySettings[]>
  faqs(): Promise<{ code: string; locale: string; updatedAt: string | null }[]>
  liveCount(): Promise<number>
  /** website-features-1: the plan catalogue — the loyalty page is listed only where an offered plan has loyalty. */
  catalog(): Promise<import('@/lib/plans').PlanCatalog>
}
const STRICT: SitemapReads = {
  countries: async () => (await import('@/lib/marketing-cache')).marketingCountryList(),
  faqs: async () => (await import('@/lib/faq/public-cache')).marketingFaqCountries(),
  liveCount: async () => (await (await import('@/lib/marketing-cache')).marketingComparisonEntries()).filter(([, f]) => f.status === 'live').length,
  catalog: async () => (await import('@/lib/marketing-cache')).marketingPlanCatalog(),
}
const LOOSE: SitemapReads = {
  countries: async () => (await import('@/lib/country-settings')).listCountrySettings(),
  faqs: async () => (await import('@/lib/faq/public')).faqCountries(),
  liveCount: async () => [...(await (await import('@/lib/comparison-flags')).comparisonFlags()).values()].filter(f => f.status === 'live').length,
  catalog: async () => (await import('@/lib/plans-server')).getPlanCatalog(),
}

/** Every entry, newest data. 🔴 STRICT: a failed read of the countries, the plan dates or the FAQ THROWS, so a thinned-out sitemap is
 *  never built and kept (Next keeps the last good one). A comparison page that cannot be built is left out and logged, as before. */
async function buildHatchgrabSitemap(reads: SitemapReads = STRICT): Promise<SitemapEntry[]> {
  const { liveComparisonPages } = await import('@/lib/comparison-server')
  const [rows, dates, faqs, comparisons, liveCount, catalog] = await Promise.all([reads.countries(), planDates(), reads.faqs(), liveComparisonPages(), reads.liveCount(), reads.catalog()])
  // liveComparisonPages reads the switches tolerantly (a failed read = no page live). The strict read says how many are live: if it
  // names some and none came back, the read failed — throw rather than keep a sitemap with no comparison pages for a day.
  if (comparisons.length === 0 && liveCount > 0) throw new Error('[sitemap] the comparison pages could not be read')
  let live = routableCountries(rows.filter(c => c.enabled).map(c => c.countryCode))
  if (!live.includes(MARKETING_COUNTRY)) live = [MARKETING_COUNTRY, ...live]   // GB's address never redirects
  const iso = (...ts: (number | null | undefined)[]) => new Date(Math.max(...ts.filter((t): t is number => typeof t === 'number' && Number.isFinite(t)))).toISOString()
  const copyAt = Date.parse(MARKETING_COPY_UPDATED)
  const productCopyAt = Date.parse(PRODUCT_INFO_UPDATED)

  const countryPages = live.flatMap((code): SitemapEntry[] => {
    const settingsAt = rows.find(r => r.countryCode === code)?.updatedAt
    // lastmod as before (seo-fixes S5): the latest of the pages' copy date, the plan data they show and the country's settings row.
    const lastModified = iso(copyAt, dates.shared, dates.byCountry.get(code), settingsAt ? Date.parse(settingsAt) : null)
    // seo-wording (22 December 2026): + the country's product information page — the same data, so the same rule, with its own words' date.
    const productAt = iso(productCopyAt, dates.shared, dates.byCountry.get(code), settingsAt ? Date.parse(settingsAt) : null)
    const solutionAt = iso(Date.parse(SOLUTION_PAGES_UPDATED), dates.shared, dates.byCountry.get(code), settingsAt ? Date.parse(settingsAt) : null)
    return [
      { url: HATCHGRAB_ORIGIN + countryPagePath(code, 'landing'), lastModified, changeFrequency: 'weekly', priority: 1 },
      { url: HATCHGRAB_ORIGIN + countryPagePath(code, 'features'), lastModified, changeFrequency: 'monthly', priority: 0.8 },
      { url: HATCHGRAB_ORIGIN + countryPagePath(code, 'product-information'), lastModified: productAt, changeFrequency: 'monthly', priority: 0.6 },
      // seo-wording-2 (22 December 2026): + the three search pages — the same data, so the same rule, with their own words' date.
      ...offeredSolutionPages(catalog, code).map((p): SitemapEntry => ({ url: HATCHGRAB_ORIGIN + countryPagePath(code, p), lastModified: solutionAt, changeFrequency: 'monthly', priority: 0.7 })),
      // website-content-v3 (22 December 2026): + the guide (its own words only, so its own date) and, in Germany, the TSE page.
      ...GUIDE_PAGES.map((p): SitemapEntry => ({ url: HATCHGRAB_ORIGIN + countryPagePath(code, p), lastModified: new Date(GUIDES_UPDATED).toISOString(), changeFrequency: 'monthly', priority: 0.6 })),
      ...(code === TSE_COUNTRY ? [{ url: HATCHGRAB_ORIGIN + TSE_PATH, lastModified: new Date(TSE_PAGE_UPDATED).toISOString(), changeFrequency: 'monthly', priority: 0.6 } satisfies SitemapEntry] : []),
    ]
  })
  // faq-4: each country's FAQ page — ONLY where it has a question to show; lastmod = the newest publish or translation time it shows.
  const faqPages: SitemapEntry[] = faqs.filter(f => live.includes(f.code)).map(f => ({
    url: HATCHGRAB_ORIGIN + countryPagePath(f.code, 'faq'), ...(f.updatedAt ? { lastModified: new Date(f.updatedAt).toISOString() } : {}),
    changeFrequency: 'weekly', priority: 0.6,
  }))
  // compare-de-1: a country's comparison page — ONLY while it is live; lastmod = the newest check date the public page shows.
  const comparisonPages: SitemapEntry[] = comparisons.map(c => ({
    url: c.url, ...(Number.isFinite(Date.parse(c.checked)) ? { lastModified: new Date(c.checked).toISOString() } : {}), changeFrequency: 'monthly', priority: 0.7,
  }))
  // gsc-index-2: the legal documents — the English page and every translation the site serves (the same set their <head>s name).
  const { legalLanguages } = await import('@/components/legal/translated-legal')
  const legalDate = { privacy: legalUpdatedDate(PRIVACY_UPDATED), terms: legalUpdatedDate(TERMS_UPDATED), 'country-terms': legalUpdatedDate(COUNTRY_TERMS_UPDATED) }
  const englishLegal = { privacy: HATCHGRAB_ORIGIN + PRIVACY_PATH, terms: HATCHGRAB_ORIGIN + TERMS_PATH, 'country-terms': HATCHGRAB_ORIGIN + COUNTRY_TERMS_PATH }
  const docs = ['privacy', 'terms', 'country-terms'] as const
  const translatedLegal: SitemapEntry[] = []
  for (const doc of docs) {
    for (const url of new Set(Object.values(await legalLanguages(doc)))) {
      if (url !== englishLegal[doc]) translatedLegal.push({ url, lastModified: legalDate[doc].toISOString(), changeFrequency: 'yearly', priority: 0.3 })
    }
  }
  return [
    ...countryPages,
    ...faqPages,
    ...comparisonPages,
    ...docs.map((doc): SitemapEntry => ({ url: englishLegal[doc], lastModified: legalDate[doc].toISOString(), changeFrequency: 'yearly', priority: 0.3 })),
    { url: HATCHGRAB_ORIGIN + '/contact', changeFrequency: 'yearly', priority: 0.3 },
    // about-page: lastmod is the page's own words' date (lib/about.ts ABOUT_UPDATED).
    { url: HATCHGRAB_ORIGIN + ABOUT_PATH, lastModified: legalUpdatedDate(ABOUT_UPDATED).toISOString(), changeFrequency: 'yearly', priority: 0.3 },
    ...translatedLegal,
  ]
}

/** The entries through Next's data cache: keyed by deployment, expired with the marketing tags (a country switched on, a plan or FAQ
 *  change — the same events that refresh the country pages) and after a day at most (a comparison page's new check date). */
const cachedHatchgrabSitemap = unstable_cache(() => buildHatchgrabSitemap(STRICT), ['site-accuracy-fixes', 'sitemap-hatchgrab', DEPLOYMENT_KEY], {
  tags: [MARKETING_TAGS.countries, MARKETING_TAGS.plans, MARKETING_TAGS.faq], revalidate: SITEMAP_REVALIDATE_SECONDS,
})
export async function hatchgrabSitemap(): Promise<SitemapEntry[]> {
  try { return await cachedHatchgrabSitemap() } catch (e) {
    // Outside Next's runtime (a harness) there is no data cache: built from the ordinary readers, uncached. Any other failure is real.
    if (e instanceof Error && /incrementalCache missing/.test(e.message)) return buildHatchgrabSitemap(LOOSE)
    throw e
  }
}
