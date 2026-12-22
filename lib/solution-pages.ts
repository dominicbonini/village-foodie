// lib/solution-pages.ts — seo-wording-2 (22 December 2026, docs/seo-wording-2-report.md): THE THREE SEARCH PAGES. Pure.
//
// /<country>/food-truck-pre-order-system, /<country>/food-truck-online-ordering and /<country>/food-truck-kitchen-display-system:
// one page each for what people search for, in every switched-on country and its language, built from the same plan, price and
// feature data and country gates as the product information page (components/public/SolutionPage.tsx). Each is a MarketingPage
// (lib/marketing-country.ts): routed from its un-prefixed address like /faq, built ahead, with the same canonical, hreflang, sitemap
// and /llms.txt rules. The address is the same English words in every country — the brief names it so.
// The words: `seo.<key>.*` (title, description) and `solutionPages.*` (the page, its name and its link text from the other pages).
import type { MarketingPage } from '@/lib/marketing-country'

export const SOLUTION_PAGES = ['food-truck-pre-order-system', 'food-truck-online-ordering', 'food-truck-kitchen-display-system'] as const
export type SolutionPage = (typeof SOLUTION_PAGES)[number]

/** Each page's message key — `seo.<key>` and `solutionPages.<key>`, `solutionPages.names.<key>`, `solutionPages.links.<key>`. */
export const SOLUTION_KEY = {
  'food-truck-pre-order-system': 'preOrder',
  'food-truck-online-ordering': 'onlineOrdering',
  'food-truck-kitchen-display-system': 'kds',
} as const satisfies Record<SolutionPage, string>
export type SolutionKey = (typeof SOLUTION_KEY)[SolutionPage]

export const isSolutionPage = (p: MarketingPage | string): p is SolutionPage => (SOLUTION_PAGES as readonly string[]).includes(p)

/** The date the three pages' own words last changed (their sitemap lastmod never goes below it). Move it when their words change. */
export const SOLUTION_PAGES_UPDATED = '2026-12-22'
