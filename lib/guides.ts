// lib/guides.ts — website-content-v3 (22 December 2026, docs/website-content-v3-report.md): THE GUIDES. Pure.
//
// /<country>/guides/food-truck-pre-orders — "How to take online pre-orders for your food truck", in every switched-on country and its
// language (the `guides` messages, written from each market's own search terms). A MarketingPage like the three search pages
// (lib/solution-pages.ts): routed from its un-prefixed address /guides/food-truck-pre-orders like /faq, built ahead, with the same
// canonical, hreflang, sitemap and /llms.txt rules. The page: app/(public)/(site)/_guide/guide-page.tsx.
// There is no guides index page yet: the footer's "Guides" link goes to this guide until one exists (lib/guides.ts GUIDES_HOME).
import type { MarketingPage } from '@/lib/marketing-country'

export const GUIDE_PAGES = ['guides/food-truck-pre-orders'] as const
export type GuidePage = (typeof GUIDE_PAGES)[number]

/** Each guide's message key — `guides.<key>.*`. */
export const GUIDE_KEY = { 'guides/food-truck-pre-orders': 'preOrders' } as const satisfies Record<GuidePage, string>

/** Where the footer's "Guides" link goes: the pre-orders guide, until a guides index page exists (the brief). */
export const GUIDES_HOME: GuidePage = 'guides/food-truck-pre-orders'

export const isGuidePage = (p: MarketingPage | string): p is GuidePage => (GUIDE_PAGES as readonly string[]).includes(p)

/** The date the guides' own words were first published and last changed (Article JSON-LD; the sitemap's lastmod floor). */
export const GUIDES_PUBLISHED = '2026-12-22'
export const GUIDES_UPDATED = '2026-12-22'
