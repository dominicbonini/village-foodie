// app/llms.txt/route.ts — serves /llms.txt on the HatchGrab host: a short markdown summary for AI answer engines
// (ai-search-1, 21 October 2026; docs/ai-search-1-report.md; the format is llmstxt.org's — an H1, a one-line summary in a
// blockquote, then sections of plain facts and links).
//
// 🔴 BUILT FROM DATA AT REQUEST TIME, LIKE THE PRICING SECTION: the switched-on countries (country_settings, through the
// cached loader — a switched-off or address-less country never appears), each one's public plans and prices
// (plan_prices via lib/plan-offer.ts offerPlans — the rows the pricing cards render), the fee each plan charges, the
// trial length and the plan a trial falls back to (plans), and each country's card-processing rate (country_settings).
// ⛔ NO CLAIM THE SITE DOES NOT ALREADY MAKE: every sentence is the pricing section's or the landing's own, in plain text.
// ⚠️ HOST-AWARE: the Village Foodie host has no llms.txt (404), as its sitemap lists no HatchGrab page.
import { headers } from 'next/headers'
import { listCountrySettingsCached } from '@/lib/country-settings'
import { getPlanCatalog } from '@/lib/plans-server'
import { MARKETING_COUNTRY, routableCountries } from '@/lib/marketing-country'
import { llmsText } from '@/lib/llms-text'
// compare-de-1: the live comparison pages, under "Comparisons" (none while every country is off or admin-only).
import { liveComparisonPages } from '@/lib/comparison-server'
import { landingFaq } from '@/lib/faq/public'
import { accountingConnectionShown } from '@/lib/accounting/connection-shown'   // website-features-1: the connection line only while switched on

export async function GET() {
  const host = (await headers()).get('host') ?? ''
  if (!host.includes('hatchgrab')) return new Response('Not found', { status: 404 })
  const all = await listCountrySettingsCached()
  const live = new Set(routableCountries(all.filter(c => c.enabled).map(c => c.countryCode)))
  // The marketing order: the UK first (the site's floor), then by name — as the country menu lists them.
  const countries = all.filter(c => live.has(c.countryCode)).sort((a, b) => (a.countryCode === MARKETING_COUNTRY ? -1 : b.countryCode === MARKETING_COUNTRY ? 1 : a.name.localeCompare(b.name)))
  const catalog = await getPlanCatalog()
  // faq-2-seo-geo-2 B4: the English FAQ as the UK page shows it (the GB row; none → no FAQ section).
  const gb = all.find(c => c.countryCode === MARKETING_COUNTRY && c.enabled)
  const faq = gb ? await landingFaq(gb) : null
  return new Response(llmsText(countries, catalog, await liveComparisonPages(), faq, { connection: await accountingConnectionShown() }), {
    // vercel-usage-1 (30 December 2026, docs/vercel-usage-1-report.md): s-maxage too — max-age alone is the browser's, so Vercel's CDN
    // answered MISS and ran this function (and sent ~300 KB from the origin) on every request. The CDN now keeps it an hour, per host
    // (HatchGrab and Village Foodie answer differently; Vercel's cache key includes the host). Same text, at most an hour old.
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=3600, s-maxage=3600' },
  })
}
