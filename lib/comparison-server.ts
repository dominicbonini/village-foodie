// lib/comparison-server.ts — a country's comparison page, loaded on the server (compare-de-1, 24 October 2026;
// docs/compare-de-1-report.md). SERVICE ROLE, SERVER ONLY.
//
// • `comparisonFlags()` (lib/comparison-flags.ts, small enough for proxy.ts) — every country's comparison_status and app flags (country_settings, 20261042), cached 60 s like
//   lib/country-settings.ts; Admin › Countries clears it after a save. 🔴 TOLERANT: before 20261042 runs the columns are
//   not there, and every country reads 'off' with no apps — the page, its footer link, sitemap, llms and hreflang entries
//   do not exist anywhere, which is also exactly the state the migration starts in.
// • `comparisonPage(code)` — what lib/comparison.ts needs: the country's settings and plan catalogue (in its language),
//   the competitors, their plans and the country's entries (public.competitors / competitor_plans / comparison_entries —
//   RLS on, no policies; read here with the service role, never by a browser).
// • `comparisonAddress(code)` — the page's path from the country's own messages (comparison.path.section / slug), or
//   null when the country's language has no comparison page.
import 'server-only'
import { regionNameIn } from '@/lib/region-name'
import { getCountrySettings } from '@/lib/country-settings'
import { getPlanCatalog } from '@/lib/plans-server'
import { localizePlans } from '@/lib/plan-names'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/comparison'
import '@/lib/i18n/catalog/comparisonSuits'   // compare-suits-1: "Which suits your food truck?" (every language base)
import { COUNTRY_PATH_SEGMENTS, HATCHGRAB_ORIGIN, countryPagePath, hreflangOf } from '@/lib/marketing-country'
import { servicePricingStore } from '@/lib/admin/pricing-check-store'
import { competitorOut, planOut, entryOut } from '@/lib/admin/pricing-check-actions'
import { buildComparison, type ComparisonFlags, type ComparisonInput, type ComparisonT, type CountryCopy } from '@/lib/comparison'
import { comparisonFlags, comparisonFlagsOf, flagsFromRows, readPublishRows } from '@/lib/comparison-flags'
import { unstable_cache, revalidateTag } from 'next/cache'
import { comparisonTag, COMPARISON_REVALIDATE_SECONDS } from '@/lib/marketing-tags'
import { DEPLOYMENT_KEY } from '@/lib/marketing-cache'
import { NO_COMPARISON_PAGE } from '@/lib/comparison-types'
export { comparisonFlags, comparisonFlagsOf, clearComparisonCache } from '@/lib/comparison-flags'
import { valueOut, countryCharges, featureCheckOut, type ComparisonFeature, type FeatureValueRow, type FeatureCheckRow } from '@/lib/comparison-features'
import { benchmarkOut } from '@/lib/admin/pricing-check-actions'
import type { Benchmark } from '@/lib/pricing-check'
import { featuresOrFile, FILE_FEATURES } from '@/lib/comparison-features-file'
import { isCountedCompetitor, isPendingPos, type Competitor, type CompetitorPlan, type ComparisonEntry } from '@/lib/pricing-check'

/** The countries whose page is public (sitemap, /llms.txt, footers). */
export async function liveComparisonCodes(): Promise<string[]> {
  return [...(await comparisonFlags()).values()].filter(f => f.status === 'live').map(f => f.countryCode)
}

/** The page's translator in the country's language. */
export function comparisonT(locale: string): ComparisonT & { has(key: string): boolean } {
  return translatorFor(locale, 'comparison' as never) as unknown as ComparisonT & { has(key: string): boolean }
}

/** compare-suits-1: the "Which suits your food truck?" words in the page's language (comparisonSuits — every language base). */
export function comparisonSuitsT(locale: string): (key: string, values?: Record<string, string | number>) => string {
  return translatorFor(locale, 'comparisonSuits' as never) as unknown as (key: string, values?: Record<string, string | number>) => string
}

/** The address of a country's comparison page — '/de/vergleich/foodtruck-bestellsystem', '/fr/comparatif/…' — or null when the
 *  country has no address, or is one that never has a comparison page (AE). compare-languages-1 (8 November 2026): the `comparison`
 *  namespace is in every language base now, so the address words come from the country's own language (comparison.path). */
export function comparisonPath(code: string, locale: string): string | null {
  const key = code.toUpperCase()
  const seg = COUNTRY_PATH_SEGMENTS[key]
  if (!seg || NO_COMPARISON_PAGE.includes(key)) return null
  const t = comparisonT(locale)
  return `/${seg}/${t('path.section')}/${t('path.slug')}`
}

/** compare-languages-1 §4: the hreflang set of the comparison pages — every LIVE country's page under ITS OWN code → its address
 *  (absolute). Each country's page is that country's version of the same page (its own competitors, prices and language).
 *  site-accuracy-fixes (21 December 2026): keyed by hreflangOf (the language + the page's own country: en-GB → /uk, en-MV → /mv,
 *  en-GU → /gu, de-AT → /at), never by the shared locale — which kept only the last country of each (en-GB named /je on most pages,
 *  en-US named /gu). x-default → the United Kingdom's page (English, the language of the router pages' x-default) while it is live.
 *  Never throws. */
export async function liveComparisonAlternates(): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  try {
    for (const code of await liveComparisonCodes()) {
      const s = await getCountrySettings(code)
      const p = comparisonPath(code, s.locale)
      if (p) out[hreflangOf(s.locale, code)] = HATCHGRAB_ORIGIN + p
    }
    const gb = out[hreflangOf('en-GB', 'GB')]
    if (gb) out['x-default'] = gb
  } catch (e) { console.error('[comparison] the hreflang set could not be read:', e instanceof Error ? e.message : e) }
  return out
}

/** The comparison data: competitors, their plans and the country's entries. Never throws — a failed read is an empty
 *  page (HatchGrab alone), logged. */
/** The four whole-table reads every country's comparison data starts from (competitors and plans, entries, the feature list, the
 *  answers). site-accuracy-fixes (21 December 2026): read ONCE for a run over every live country (liveComparisonPages — the sitemap and
 *  /llms.txt), where each country used to read all four again (94 countries × 4 whole tables). */
function comparisonGlobals() {
  return Promise.all([servicePricingStore.listAll(), servicePricingStore.listEntries(),
    servicePricingStore.features?.() ?? Promise.resolve(null), servicePricingStore.featureValues?.() ?? Promise.resolve([])])
}
type ComparisonGlobals = ReturnType<typeof comparisonGlobals>
/** site-accuracy-fixes: every country's feature checks and pending feature findings, read once for a run over every live page; each
 *  country takes its own rows (a check for it or for every country, ''; a finding for it or for none, null) — exactly what the
 *  per-country reads select. Null when the store has no such read (each country then reads its own). */
type CountryRowsReader = { checks: (code: string) => Promise<Row[]>; pending: (code: string) => Promise<Row[]> }
type Row = Record<string, unknown>
function countryRowsOnce(): CountryRowsReader | undefined {
  const st = servicePricingStore
  if (!st.allFeatureChecks || !st.allPendingFeatureFindings) return undefined
  const checks = st.allFeatureChecks(), pending = st.allPendingFeatureFindings()
  checks.catch(() => { /* each country's comparisonData reports it */ }); pending.catch(() => {})
  return {
    checks: async code => (await checks).filter(r => r.country_code === code || r.country_code === ''),
    pending: async code => (await pending).filter(r => r.country_code === code || r.country_code === null || r.country_code === undefined),
  }
}

async function comparisonData(code: string, globals?: ComparisonGlobals, rowsOnce?: CountryRowsReader): Promise<{ competitors: Competitor[]; plans: CompetitorPlan[]; entries: ComparisonEntry[]; features: ComparisonFeature[]; values: FeatureValueRow[]
  featureChecks: FeatureCheckRow[]; pendingFindings: { competitorId: string; featureKey: string; countryCode: string | null }[]; benchmarks: Benchmark[] }> {
  try {
    // comparison-features-1: the master list (the file's until the importer has seeded the table) and the answers.
    const [all, entries, featureRows, valueRows] = await (globals ?? comparisonGlobals())
    // competitor-check-1: a competitor that is not counted (a candidate, closed, not relevant) is never on a page.
    // global-players-1: except that a 'pos' competitor's entry (added automatically, unverified) reaches the page data so an
    // ADMIN sees it — lib/comparison.ts still shows it publicly only once it is counted AND verified.
    const counted = new Set(all.competitors.map(competitorOut).filter(c => isCountedCompetitor(c) || isPendingPos(c)).map(c => c.id))
    const mine = entries.map(entryOut).filter(e => e.countryCode === code && counted.has(e.competitorId))
    const ids = new Set(mine.map(e => e.competitorId))
    // compare-suits-1: the pages each feature's last check read, the feature findings waiting for review (never "not listed"),
    // and the benchmarks the price answers use. Each read is tolerant: a failure is logged and the page goes on without it.
    const [checkRows, pendingRows] = await Promise.all([
      ((rowsOnce ? rowsOnce.checks(code) : servicePricingStore.featureChecks?.(code)) ?? Promise.resolve([])).catch(e => { console.error('[comparison] feature checks:', e instanceof Error ? e.message : e); return [] }),
      ((rowsOnce ? rowsOnce.pending(code) : servicePricingStore.pendingFeatureFindings?.(code)) ?? Promise.resolve([])).catch(e => { console.error('[comparison] pending findings:', e instanceof Error ? e.message : e); return [] }),
    ])
    const featureChecks = checkRows.map(featureCheckOut).filter(c => ids.has(c.competitorId))
    const pendingFindings = pendingRows.map(r => ({ competitorId: String(r.competitor_id), countryCode: typeof r.country_code === 'string' ? r.country_code : null,
      featureKey: String(((r.found ?? {}) as Record<string, unknown>).feature_key ?? '') })).filter(p => p.featureKey && ids.has(p.competitorId))
    return {
      featureChecks, pendingFindings, benchmarks: all.benchmarks.map(benchmarkOut).filter(b => b.supersededAt === null),
      competitors: all.competitors.map(competitorOut).filter(c => ids.has(c.id)),
      plans: all.plans.map(planOut).filter(p => ids.has(p.competitorId) && p.countryCode === code),
      entries: mine,
      features: featuresOrFile(featureRows).features,
      values: valueRows.map(valueOut).filter(v => ids.has(v.competitorId) && (v.countryCode === null || v.countryCode === code)),
    }
  } catch (e) {
    console.error('[comparison] could not read the comparison data:', e instanceof Error ? e.message : e)
    return { competitors: [], plans: [], entries: [], features: [...FILE_FEATURES], values: [], featureChecks: [], pendingFindings: [], benchmarks: [] }
  }
}

/** compare-suits-fix-2 (20261148): the country's guide words — public.comparison_country_copy (RLS on, no policies; service role).
 *  Never throws: no row, no table yet (before 20261148) or a failed read is null, and the guide then follows the defaults (shown in an
 *  English locale with no apps named, hidden in every other language). */
async function countryCopy(code: string): Promise<CountryCopy | null> {
  try {
    const db = (await import('@/lib/supabase')).supabase
    const { data, error } = await db.from('comparison_country_copy').select('fit_off, delivery_apps, pay_methods_missing, collect_word').eq('country_code', code).maybeSingle()
    if (error) { if (!/does not exist|schema cache|42P01|PGRST205/i.test(`${error.code ?? ''} ${error.message}`)) console.error('[comparison] the guide words could not be read:', error.message); return null }
    if (!data) return null
    const r = data as Record<string, unknown>
    const apps = Array.isArray(r.delivery_apps) ? (r.delivery_apps as unknown[]).filter((a): a is string => typeof a === 'string') : null
    const word = r.collect_word === 'collection' || r.collect_word === 'pickup' ? r.collect_word : null
    return { fitOff: r.fit_off === true, deliveryApps: apps, payMethodsMissing: typeof r.pay_methods_missing === 'string' ? r.pay_methods_missing : null, collectWord: word }
  } catch (e) { console.error('[comparison] the guide words could not be read:', e instanceof Error ? e.message : e); return null }
}

/** Everything lib/comparison.ts needs for one country, or null when the country has no comparison address. */
export async function comparisonPage(code: string, flags?: ComparisonFlags, globals?: ComparisonGlobals, rowsOnce?: CountryRowsReader): Promise<ComparisonInput | null> {
  const key = code.toUpperCase()
  const settings = await getCountrySettings(key)
  const path = comparisonPath(key, settings.locale)
  if (!path) return null
  const [catalog, data, f, copy] = await Promise.all([getPlanCatalog(), comparisonData(key, globals, rowsOnce), flags ? Promise.resolve(flags) : comparisonFlagsOf(key), countryCopy(key)])
  const page = HATCHGRAB_ORIGIN + path
  let countryName = settings.name
  countryName = regionNameIn(settings.locale, key) ?? settings.name   // world-countries-5: Serbian in Latin script (lib/region-name.ts)
  // compare-languages-1: the English copy always says "in {country}" / "for {country}" — the two countries English names with "the".
  if (/^en(-|$)/i.test(settings.locale) && (key === 'GB' || key === 'US')) countryName = `the ${countryName}`
  return {
    settings, countryName, catalog: localizePlans(catalog, settings.locale), flags: f, ...data, copy,
    charges: countryCharges(settings),
    urls: {
      page, home: HATCHGRAB_ORIGIN + countryPagePath(key, 'landing'), features: HATCHGRAB_ORIGIN + countryPagePath(key, 'features'),
      md: `${page}.md`, json: `${page}.json`, contact: `${HATCHGRAB_ORIGIN}/contact?topic=comparison`,   // compare-autopublish-1: the correction topic (lib/contact.ts)
    },
    today: new Date().toISOString().slice(0, 10),
  }
}

/**
 * 🔴 THE ONE VISIBILITY RULE, for the page and both twins. Null = 404:
 *   • the segment is not a country address, or its language has no comparison page, or the section/slug is not the
 *     country's own (comparison.path in its messages);
 *   • comparison_status 'off' — for everyone, admins included (the page does not exist);
 *   • 'admin' — for everyone but a verified admin (`isAdmin` is lib/auth/admin.ts, asked only then).
 * 'live' is public. The host check (HatchGrab only) is the caller's, before this.
 */
/** compare-cache-1 (Dominic, 27 November 2026; docs/compare-cache-1-report.md): ONE COUNTRY'S COMPARISON SWITCHES, read through Next's
 *  data cache under that country's tag ONLY (comparison-GB) — so the cached page that reads them carries exactly that tag (never
 *  marketing-countries: a migration refreshes no comparison page), and the first read after a refresh is the database, never a warm
 *  server's 60-second in-memory copy (which could put a page that was just taken down back in the cache for 30 days). Keyed by country
 *  and deployment. A failed read THROWS (nothing failed is kept): a cached page then keeps its last good version. */
const taggedFlags = async (code: string): Promise<ComparisonFlags> => {
  try { return await taggedFlagsRead(code) } catch (e) {
    // Outside Next's runtime (a harness, a script) there is no data cache: the switches are read as before, uncached. Any other
    // failure is real and is thrown.
    if (e instanceof Error && /incrementalCache missing/.test(e.message)) return comparisonFlagsOf(code)
    throw e
  }
}
const taggedFlagsRead = (code: string): Promise<ComparisonFlags> => unstable_cache(async (): Promise<ComparisonFlags> => {
  const { supabase } = await import('@/lib/supabase')
  const { data, error } = await supabase.from('country_settings').select('country_code, comparison_status, ios_app_available, android_app_available').eq('country_code', code)
  if (error) throw new Error(`comparison switches (${code}): ${error.message}`)
  const publish = (await readPublishRows(supabase as never)).filter(r => (r as Record<string, unknown>).country_code === code)
  return flagsFromRows(data ?? [], publish).get(code) ?? { countryCode: code, status: 'off', iosApp: false, androidApp: false }
}, ['compare-cache-1', 'flags', code, DEPLOYMENT_KEY], { tags: [comparisonTag(code)], revalidate: COMPARISON_REVALIDATE_SECONDS })()

/** compare-cache-1: expire these countries' comparison pages (and twins) now — an Admin › Countries save calls it for the country it
 *  saved; the publish step reaches the same tags through /api/revalidate. Never throws. */
export function revalidateComparison(codes: readonly string[], why: string): void {
  for (const c of new Set(codes.map(x => x.trim().toUpperCase()).filter(x => /^[A-Z]{2}$/.test(x)))) {
    try { revalidateTag(comparisonTag(c), { expire: 0 }) } catch (e) { console.error(`[comparison] could not expire ${comparisonTag(c)} (${why}):`, e instanceof Error ? e.message : e) }
  }
}

export async function resolveComparison(segment: string, section: string, slug: string, isAdmin: () => Promise<boolean>):
  Promise<{ input: ComparisonInput; flags: ComparisonFlags; admin: boolean } | null> {
  const code = Object.entries(COUNTRY_PATH_SEGMENTS).find(([, s]) => s === segment)?.[0]
  if (!code) return null
  // compare-cache-1: through the country's tagged read (above), so every cached answer — the page, a 404 for a page not live — carries
  // the tag that refreshes it.
  const flags = await taggedFlags(code)
  if (flags.status === 'off') return null
  const admin = await isAdmin()
  if (flags.status === 'admin' && !admin) return null
  const input = await comparisonPage(code, flags)
  if (!input || input.urls.page !== `${HATCHGRAB_ORIGIN}/${segment}/${section}/${slug}`) return null
  return { input, flags, admin }
}

/** The footer's "Vergleich" column for a country's own pages (components/landing/LandingFooter.tsx): 'live' → in the
 *  server HTML; 'admin' → in an admin's browser only; 'off', no address, or no comparison language → undefined. Never throws. */
export async function comparisonFooter(code: string, locale: string): Promise<import('@/components/landing/LandingFooter').FooterComparison | undefined> {
  try {
    const f = await comparisonFlagsOf(code)
    if (f.status === 'off') return undefined
    const path = comparisonPath(code, locale)
    if (!path) return undefined
    const t = comparisonT(locale)
    return { mode: f.status, href: path, heading: t('footer.heading'), link: t('footer.link') }
  } catch { return undefined }
}

/** The live comparison pages (sitemap, /llms.txt): address, twins, language and the newest check date the PUBLIC page
 *  shows (lib/comparison.ts, public view). Never throws — a page that cannot be built is left out and logged. */
export async function liveComparisonPages(): Promise<(import('@/lib/llms-text').LlmsComparison & { code: string; locale: string })[]> {
  const out: (import('@/lib/llms-text').LlmsComparison & { code: string; locale: string })[] = []
  const codes = await liveComparisonCodes()
  const globals = codes.length ? comparisonGlobals() : undefined   // site-accuracy-fixes: the whole-table reads once for every country
  globals?.catch(() => { /* each country's comparisonData reports it */ })
  const rowsOnce = codes.length ? countryRowsOnce() : undefined
  // site-accuracy-fixes: six countries at a time (each still makes its own three small reads), not one after another — the sitemap
  // waited over a minute on 94 in a row. The list keeps the live list's order.
  const built: (typeof out[number] | null)[] = new Array(codes.length).fill(null)
  let next = 0
  const worker = async () => {
    for (let i = next++; i < codes.length; i = next++) {
      const code = codes[i]
      try {
        const input = await comparisonPage(code, undefined, globals, rowsOnce)
        if (!input) continue
        const v = buildComparison(input, comparisonT(input.settings.locale), { admin: false, publicView: true })
        let language = input.settings.locale
        try { language = new Intl.DisplayNames(['en'], { type: 'language' }).of(input.settings.locale.split('-')[0]) ?? language } catch { /* the code */ }
        built[i] = { code, locale: input.settings.locale, country: input.settings.name, language, url: input.urls.page, md: input.urls.md, json: input.urls.json, checked: v.checkedOn }
      } catch (e) { console.error(`[comparison] ${code} left out of the sitemap and llms.txt:`, e instanceof Error ? e.message : e) }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, codes.length) }, worker))
  for (const b of built) if (b) out.push(b)
  return out
}
