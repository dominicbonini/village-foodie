// lib/marketing-cache.ts — perf-1 (5 November 2026, docs/perf-1-report.md): THE MARKETING PAGES' SHARED, TAGGED DATA CACHE.
//
// Read ONLY while lib/marketing-render.ts says a marketing page is rendering (the shared readers send that one caller here). The FAQ's
// own cached reads are lib/faq/public-cache.ts (so nothing that reads countries or plans pulls the FAQ code in). Next 16's
// data cache (`unstable_cache`), so it is shared by every server instance and outlives a cold start:
//   • TAGGED (lib/marketing-tags.ts) — an app write calls revalidateMarketing(), which EXPIRES the tag at once
//     (`revalidateTag(tag, { expire: 0 })`): the very next request reads the database, never a stale copy;
//     db-load-fixes (24 December 2026, docs/db-load-fixes-report.md; the 23 Dec outage, docs/db-outage-23dec-report.md): NO LONGER AT
//     ONCE BY DEFAULT — revalidateMarketing marks the tag STALE (`revalidateTag(tag, 'max')`, stale-while-revalidate): visitors keep
//     the old page while one render refreshes it in the background. `{ now: true }` keeps the old immediate expiry, for an explicit
//     admin price/FAQ fix (scripts/revalidate-pages.cjs --now, /api/revalidate {"now": true}); nothing passes it by default;
//   • a 5-minute expiry (MARKETING_REVALIDATE_SECONDS) for a change nothing announces (the Supabase dashboard);
//     vercel-cost-1 (23 November 2026, docs/vercel-cost-1-report.md): NO expiry now (MARKETING_REVALIDATE = false) — a change nothing
//     announces needs `node scripts/revalidate-pages.cjs`. And the key names THIS DEPLOYMENT (DEPLOYMENT_KEY): Vercel's data cache
//     outlives a deployment, and with no expiry an entry written by older code would otherwise be read by newer code for ever;
//   • KEYED BY COUNTRY/LOCALE ONLY — never a host, header, cookie, visitor, truck or order;
//   • NEVER A FAILED READ: each read here THROWS on a database error (unstable_cache keeps nothing that throws); the reader that
//     called it then answers exactly as it did before perf-1, uncached;
//   • deduplicated within one render by React `cache` (the page, its metadata and its footer read the same data once);
//   • db-load-fixes (fix #5): IDENTICAL CONCURRENT MISSES SHARE ONE READ within one server instance — the database read inside the
//     cache (never the unstable_cache call itself, which must still run per request so each page collects its tags) is one in-flight
//     promise per key + arguments, dropped when it settles (success or failure). Nothing else changes: a failure still throws to every
//     waiter and is never kept.
import 'server-only'
import { unstable_cache, revalidateTag } from 'next/cache'
import { cache } from 'react'
import { MARKETING_TAGS, MARKETING_REVALIDATE, type MarketingTag } from '@/lib/marketing-tags'
import type { CountrySettings } from '@/lib/country-settings-types'
import type { PlanCatalog } from '@/lib/plans'
import type { ComparisonFlags } from '@/lib/comparison-types'

const { countries, plans } = MARKETING_TAGS

/** vercel-cost-1: this deployment's name in every key — Vercel's deployment id (set at build and at run time), else the commit, else
 *  'local'. A new deployment starts with its own entries; the same deployment's build and functions share them. */
export const DEPLOYMENT_KEY = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || 'local'

/** db-load-fixes (fix #5): the reads in flight in THIS instance, by key + arguments. */
const inFlight = new Map<string, Promise<unknown>>()

/** db-load-fixes (fix #5): `read`, with identical concurrent calls sharing one promise (dropped once it settles). Exported for the
 *  harness (scripts/db-load-fixes.cjs). */
export function coalesced<A extends unknown[], R>(key: string, read: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return (...args: A): Promise<R> => {
    const k = `${key}\u0000${JSON.stringify(args)}`
    const running = inFlight.get(k) as Promise<R> | undefined
    if (running) return running
    const p: Promise<R> = read(...args).finally(() => { if (inFlight.get(k) === p) inFlight.delete(k) })
    inFlight.set(k, p)
    return p
  }
}

/** A read through the shared cache, under `key` (+ its arguments, which Next adds to the key), with `tags`. */
export function shared<A extends unknown[], R>(key: string, tags: MarketingTag[], read: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return cache(unstable_cache(coalesced(key, read), ['perf-1', key, DEPLOYMENT_KEY], { tags, revalidate: MARKETING_REVALIDATE }))
}

/** db-load-fixes (fix #1): how a refresh treats the cached pages and data — 'max' = stale-while-revalidate (the default), or an
 *  immediate expiry only when asked for in so many words. */
export const refreshProfile = (now: boolean | undefined): 'max' | { expire: 0 } => (now === true ? { expire: 0 } : 'max')

/** Refresh these tags (an app write; /api/revalidate). Default: STALE-WHILE-REVALIDATE — the old page is served while one render
 *  refreshes it. `{ now: true }`: expire at once, so the very next request reads the database (an explicit admin fix only). Never
 *  throws. */
export function revalidateMarketing(tags: readonly MarketingTag[], why: string, opts: { now?: boolean } = {}): void {
  const profile = refreshProfile(opts.now)
  for (const t of tags) {
    try { revalidateTag(t, profile) } catch (e) { console.error(`[marketing-cache] could not refresh ${t} (${why}):`, e instanceof Error ? e.message : e) }
  }
}

// ── the four reads ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Every country (lib/country-settings.ts listCountrySettings — throws on a failed read). */
export const marketingCountryList = shared('country-list', [countries], async (): Promise<CountrySettings[]> => {
  const { listCountrySettings } = await import('@/lib/country-settings')
  return listCountrySettings()
})

/** The plan catalogue (lib/plans-server.ts readPlanCatalog — throws on a failed read). */
export const marketingPlanCatalog = shared('plan-catalog', [plans], async (): Promise<PlanCatalog> => {
  const [{ supabase }, { readPlanCatalog }] = await Promise.all([import('@/lib/supabase'), import('@/lib/plans-server')])
  return readPlanCatalog(supabase)
})

/** The comparison and app switches, as entries (a Map does not survive the cache). A database without the columns (20261042 not
 *  run, 42703) is every country off, as before — that answer is real, so it is kept; any other failure throws. */
export const marketingComparisonEntries = shared('comparison-flags', [countries], async (): Promise<[string, ComparisonFlags][]> => {
  const [{ supabase }, { flagsFromRows, readPublishRows }] = await Promise.all([import('@/lib/supabase'), import('@/lib/comparison-flags')])
  const { data, error } = await supabase.from('country_settings').select('country_code, comparison_status, ios_app_available, android_app_available')
  if (error) {
    if (error.code === '42703' || /column .* does not exist/i.test(error.message)) return []
    throw new Error(`comparison switches: ${error.message}`)
  }
  // compare-autopublish-1: the auto-publish switches and verdicts (comparison_publish) — any failure throws, like the read above.
  return [...flagsFromRows(data ?? [], await readPublishRows(supabase as never)).entries()]
})
