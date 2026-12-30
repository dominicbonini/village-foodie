// app/api/revalidate/route.ts — perf-1 (5 November 2026, docs/perf-1-report.md): EXPIRE THE MARKETING PAGES' CACHED DATA, for the
// writers that are not the app — scripts/db-migrate.cjs after a migration, the FAQ translation run (scripts/faq-translate) after it
// writes. The app's own writes call revalidateMarketing() directly (Admin › Countries, its comparison status, Admin › FAQ).
//
//   POST /api/revalidate   header  x-revalidate-secret: <REVALIDATE_SECRET>   body  {"tags": ["marketing-faq", …]}
//
// 🔴 THE RULES:
//   • POST only; the secret travels in a header, never the URL; compared in constant time (SHA-256 of each, timingSafeEqual);
//   • REVALIDATE_SECRET unset → 503 and nothing done (an unconfigured endpoint is closed, not open);
//   • a wrong or missing secret → 401, the same short answer whatever was wrong;
//   • every tag must be on the allow-list (lib/marketing-tags.ts) — anything else → 400 and nothing done;
//     compare-cache-1 (27 November 2026): the allow-list also takes one country's comparison page, `comparison-GB` (isComparisonTag);
//   • the tags are EXPIRED at once (revalidateTag(tag, { expire: 0 })): the next request reads the database.
//     db-load-fixes (24 December 2026, docs/db-load-fixes-report.md — the 23 Dec outage): NOT ANY MORE BY DEFAULT. The tags are marked
//     STALE (`revalidateTag(tag, 'max')`, stale-while-revalidate): visitors keep the old page while one render refreshes it. Only a body
//     with `"now": true` (scripts/revalidate-pages.cjs --now — an explicit admin price/FAQ fix) expires them at once, as before.
//     The answer names the mode: {"revalidated": [...], "mode": "stale-while-revalidate" | "now"}.
// It returns no data. vercel-usage-2: after a marketing-faq refresh it reads the FAQ once more, after the answer (refreshFaqLinksIfChanged).
import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { isMarketingTag, isRefreshTag, MARKETING_TAG_LIST, MARKETING_TAGS, MAX_REFRESH_TAGS } from '@/lib/marketing-tags'
import { refreshFaqLinksIfChanged } from '@/lib/faq/public-cache'   // vercel-usage-2
import { keepAlive } from '@/lib/runtime/after-response'
import { revalidateMarketing, refreshProfile } from '@/lib/marketing-cache'
import { secretMatches } from '@/lib/revalidate-secret'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const expected = process.env.REVALIDATE_SECRET
  if (!expected) return NextResponse.json({ error: 'Revalidation is not configured.' }, { status: 503 })
  if (!secretMatches(req.headers.get('x-revalidate-secret'), expected)) return NextResponse.json({ error: 'Not allowed.' }, { status: 401 })
  let tags: unknown, now = false
  try { const body = await req.json(); tags = body?.tags; now = body?.now === true } catch { tags = null }
  if (!Array.isArray(tags) || tags.length === 0 || tags.length > MAX_REFRESH_TAGS || !tags.every(isRefreshTag)) {
    return NextResponse.json({ error: `Give "tags": one or more of ${MARKETING_TAG_LIST.join(', ')}, or comparison-<COUNTRY CODE>.` }, { status: 400 })
  }
  const unique = [...new Set(tags)]
  revalidateMarketing(unique.filter(isMarketingTag), 'api/revalidate', { now })
  // vercel-usage-2 (30 December 2026, docs/vercel-usage-2-report.md): the FAQ translator and a FAQ migration send marketing-faq, which now
  // reaches only the FAQ pages; the other pages' FAQ link (marketing-faq-links) is refreshed only if the set of countries with a FAQ
  // changed — worked out after this answer. Named explicitly (revalidate-pages.cjs's default sends every tag), it is refreshed as asked.
  if (unique.includes(MARKETING_TAGS.faq) && !unique.includes(MARKETING_TAGS.faqLinks)) {
    keepAlive(async () => console.log(`[revalidate] FAQ links: ${await refreshFaqLinksIfChanged('api/revalidate', { now })}`), 'faq links')
  }
  // compare-cache-1: a country's comparison page and its twins — refreshed the same way as the marketing tags (db-load-fixes:
  // stale-while-revalidate unless "now").
  const profile = refreshProfile(now)
  for (const t of unique.filter(x => !isMarketingTag(x))) {
    try { revalidateTag(t, profile) } catch (e) { console.error(`[revalidate] could not refresh ${t}:`, e instanceof Error ? e.message : e) }
  }
  const mode = now ? 'now' : 'stale-while-revalidate'
  console.log(`[revalidate] ${mode}: ${unique.join(', ')}`)
  return NextResponse.json({ revalidated: unique, mode })
}
