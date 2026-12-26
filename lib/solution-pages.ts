// lib/solution-pages.ts — seo-wording-2 (22 December 2026, docs/seo-wording-2-report.md): THE THREE SEARCH PAGES. Pure.
//
// /<country>/food-truck-pre-order-system, /<country>/food-truck-online-ordering and /<country>/food-truck-kitchen-display-system:
// one page each for what people search for, in every switched-on country and its language, built from the same plan, price and
// feature data and country gates as the product information page (components/public/SolutionPage.tsx). Each is a MarketingPage
// (lib/marketing-country.ts): routed from its un-prefixed address like /faq, built ahead, with the same canonical, hreflang, sitemap
// and /llms.txt rules. The address is the same English words in every country — the brief names it so.
// The words: `seo.<key>.*` (title, description) and `solutionPages.*` (the page, its name and its link text from the other pages).
// website-features-1 (26 December 2026, docs/website-features-1-report.md): + a fourth page, /<country>/food-truck-loyalty-program ("Loyalty cards
// for food trucks"), same template and gates — and one more gate: it exists only where an offered plan has its feature (SOLUTION_FEATURE,
// solutionPageOffered). Elsewhere its address is a 404 and it is in no sitemap, hreflang set, footer, link list or /llms.txt.
import type { MarketingPage } from '@/lib/marketing-country'
import type { Feature } from '@/lib/features'
import { planAllowsFeature, type PlanCatalog } from '@/lib/plans'
import { offerPlans } from '@/lib/plan-offer'

export const SOLUTION_PAGES = ['food-truck-pre-order-system', 'food-truck-online-ordering', 'food-truck-kitchen-display-system', 'food-truck-loyalty-program'] as const
export type SolutionPage = (typeof SOLUTION_PAGES)[number]

/** Each page's message key — `seo.<key>` and `solutionPages.<key>`, `solutionPages.names.<key>`, `solutionPages.links.<key>`. */
export const SOLUTION_KEY = {
  'food-truck-pre-order-system': 'preOrder',
  'food-truck-online-ordering': 'onlineOrdering',
  'food-truck-kitchen-display-system': 'kds',
  'food-truck-loyalty-program': 'loyalty',   // website-features-1
} as const satisfies Record<SolutionPage, string>
export type SolutionKey = (typeof SOLUTION_KEY)[SolutionPage]

export const isSolutionPage = (p: MarketingPage | string): p is SolutionPage => (SOLUTION_PAGES as readonly string[]).includes(p)

/** The date the pages' own words last changed (their sitemap lastmod never goes below it). Move it when their words change.
 *  website-features-1: 26 Dec 2026 — the loyalty page, and the other three gained a link to it. */
export const SOLUTION_PAGES_UPDATED = '2026-12-26'

/** website-features-1: a page that exists only where an offered plan has this feature. */
export const SOLUTION_FEATURE: Partial<Record<SolutionPage, Feature>> = { 'food-truck-loyalty-program': 'loyalty' }

/** Whether a page exists in a country: always, unless it names a feature (SOLUTION_FEATURE) that no plan offered there has. */
export function solutionPageOffered(page: SolutionPage, catalog: PlanCatalog, countryCode: string): boolean {
  const f = SOLUTION_FEATURE[page]
  if (!f) return true
  return offerPlans(catalog, countryCode).some(p => planAllowsFeature(catalog, p.plan.key, f))
}

/** The three original pages (no feature gate) — the lists the brief did not ask to change keep exactly these: the guide's related links and
 *  the /features and /faq link line (components/public/ProductInfoLink.tsx). */
export const UNGATED_SOLUTION_PAGES: readonly SolutionPage[] = SOLUTION_PAGES.filter(p => !SOLUTION_FEATURE[p])

/** The pages a country has, in order. */
export const offeredSolutionPages = (catalog: PlanCatalog, countryCode: string): SolutionPage[] =>
  SOLUTION_PAGES.filter(p => solutionPageOffered(p, catalog, countryCode))
