// lib/faq/public-cache.ts — perf-1 (5 November 2026, docs/perf-1-report.md): THE PUBLIC FAQ'S READS IN THE MARKETING PAGES' TAGGED
// SHARED CACHE (lib/marketing-cache.ts — the same rules: Next 16 data cache, tagged, 5-minute expiry, expired at once on a write, keyed
// by country and locale only, never a failed read). In lib/faq so that the country and plan readers never pull the FAQ code in.
// Read only by lib/faq/public.ts, and only while a marketing page is rendering (lib/marketing-render.ts).
import 'server-only'
import { shared } from '@/lib/marketing-cache'
import { MARKETING_TAGS } from '@/lib/marketing-tags'

const ALL = [MARKETING_TAGS.countries, MARKETING_TAGS.plans, MARKETING_TAGS.faq]

/** The published FAQ rows (lib/faq/public.ts readPublished, strict: an unreadable translations table throws instead of reading empty).
 *  db-load-fixes (24 December 2026, docs/db-load-fixes-report.md — fix #2): no longer ONE entry holding every locale (~1.9 MB a read).
 *  Now small pieces a page puts together: the English (sections + questions, ~22 KB) and ONE ENTRY PER TRANSLATION LOCALE (the locale
 *  is in the key; ≤ ~46 KB) — a page takes the locales of its chain (faqRowLocales: fr-NC → fr-FR + fr-NC; en-GB → none, no query).
 *  ⚠️ Next 16 BYPASSES an unstable_cache nested inside another (unstable-cache.js: "when we are nested inside of other
 *  unstable_cache's we should bypass cache") — so inside faq-page / faq-countries below these pieces are always READ, never served;
 *  what keeps a page's miss light is that it reads only its own pieces (~51 KB, not 1.9 MB), and computeFaqCountries reads each piece
 *  once (lib/faq/public.ts strictFaqInputs). Outside a cache (a marketing render's own published()) they are served from the cache.
 *  All carry the marketing-faq tag, so they are refreshed together. */
export const marketingFaqEnglish = shared('faq-english', [MARKETING_TAGS.faq], async () => {
  const { readFaqEnglish } = await import('@/lib/faq/public')
  return readFaqEnglish()
})
export const marketingFaqLocale = shared('faq-translations-of-locale', [MARKETING_TAGS.faq], async (locale: string) => {
  const { readFaqTranslations } = await import('@/lib/faq/public')
  return readFaqTranslations(true, [locale])
})
/** A page's rows: the English and the translations of its locale's chain. */
export async function marketingFaqRows(locale: string): Promise<import('@/lib/faq/public').Published> {
  const { faqRowLocales } = await import('@/lib/faq/public')
  const [english, ...perLocale] = await Promise.all([marketingFaqEnglish(), ...faqRowLocales(locale).map(l => marketingFaqLocale(l))])
  return { translations: perLocale.flat(), ...english }
}

/** One country's resolved FAQ page, by its code and locale. Strict: a failed read throws (the reader then answers as before). */
export const marketingFaqPage = shared('faq-page', ALL, async (code: string, locale: string) => {
  const { computeFaqPage } = await import('@/lib/faq/public')
  return computeFaqPage(code, locale)
})

/** vercel-usage-2 (30 December 2026, docs/vercel-usage-2-report.md): THE COUNTRIES WHOSE FAQ PAGE SHOWS SOMETHING — their codes, sorted.
 *  What every non-FAQ marketing page reads for its Help / FAQ link (lib/faq/public.ts faqHrefFor), instead of that country's whole
 *  resolved FAQ page. Tagged countries + plans (what decides a country's FAQ besides the FAQ itself) and marketing-faq-links — NOT
 *  marketing-faq, so a FAQ edit no longer re-stales the landing, features, pricing and solution pages. Strict. */
export const marketingFaqLinks = shared('faq-links', [MARKETING_TAGS.countries, MARKETING_TAGS.plans, MARKETING_TAGS.faqLinks], async (): Promise<string[]> => {
  const { computeFaqCountries } = await import('@/lib/faq/public')
  return (await computeFaqCountries()).map(c => c.code).sort()
})

/** vercel-usage-2: after a FAQ change (marketing-faq refreshed — an Admin › FAQ save, the translator, a FAQ migration through
 *  /api/revalidate): work the set of countries out again from the DATABASE (computeFaqCountries fresh — never the FAQ entries just
 *  marked stale) and compare it with the cached one; only when they differ refresh marketing-faq-links, so a country's link appears or
 *  goes everywhere. A failed compare refreshes it anyway (never a missing or dead link kept). Run after the response (keepAlive).
 *  Returns what it did, for the log and the check. */
export async function refreshFaqLinksIfChanged(why: string, opts: { now?: boolean } = {}): Promise<'unchanged' | 'changed' | 'refreshed-after-error'> {
  const { revalidateMarketing } = await import('@/lib/marketing-cache')
  try {
    const { computeFaqCountries } = await import('@/lib/faq/public')
    const [cached, fresh] = await Promise.all([marketingFaqLinks(), computeFaqCountries({ fresh: true }).then(l => l.map(c => c.code).sort())])
    if (JSON.stringify(cached) === JSON.stringify(fresh)) return 'unchanged'
    revalidateMarketing([MARKETING_TAGS.faqLinks], `${why}: the FAQ countries changed (${cached.length} → ${fresh.length})`, opts)
    return 'changed'
  } catch (e) {
    console.error(`[faq] could not compare the FAQ countries after ${why} — refreshing the links to be safe:`, e instanceof Error ? e.message : e)
    revalidateMarketing([MARKETING_TAGS.faqLinks], `${why}: compare failed`, opts)
    return 'refreshed-after-error'
  }
}

/** The FAQ pages' hreflang set and the sitemap's FAQ list: every switched-on country whose FAQ has content. Strict. */
export const marketingFaqCountries = shared('faq-countries', ALL, async () => {
  const { computeFaqCountries } = await import('@/lib/faq/public')
  return computeFaqCountries()
})
