import type { MetadataRoute } from 'next'
import { hatchgrabSitemap } from '@/lib/sitemap-hatchgrab'

// app/sitemap.ts — serves /sitemap.xml. There was none before.
//
// 🔴 SCOPE IS DELIBERATELY TINY, AND TWO OF THE THREE URLS ASKED FOR DO NOT EXIST AS ROUTES:
//   • `/pricing` is NOT a route — it is `<section id="pricing">` on the landing page
//     (app/landing/page.tsx). A sitemap entry for it would be a 404, which is worse than no entry.
//   • `/landing` and `/` are THE SAME PAGE on a hatchgrab host: proxy.ts rewrites '/' to '/landing'.
//     Listing both would contradict the canonical this page now declares (the apex-less www root).
// So the HatchGrab sitemap carried exactly one URL, and that was honest rather than thin.
//
// ── 🟢 /features IS THE SECOND URL, ADDED 6 October 2026 ───────────────────────────────────────────
// It is a REAL ROUTE (app/features/page.tsx), unlike the `/pricing` non-route above, and it is
// `robots: { index: true, follow: true }` with its own canonical — so a sitemap entry agrees with the
// page's own declarations instead of contradicting them, which is the test the three exclusions below
// each fail. It carries the comparison table that used to be a section of the landing page; indexing
// it is what stops a move from a public page making that content unfindable.
// ⚠️ `priority` 0.8 AND `changeFrequency: 'monthly'` — below the root, because it is a reference page
// rather than the entry point, and the table only changes when a plan does.
//
// 🔴 EXCLUDED ON PURPOSE:
//   • /compare — still robots:{index:false}, a separate launch decision that is not mine to reverse.
//   • /trucks/[slug] — already `X-Robots-Tag: noindex` from vercel.json, so a sitemap entry would
//     contradict a header the CDN is already sending.
//   • /venues/[slug] — indexable, and a real opportunity, but some venues carry stale events and the
//     set changes constantly. Enumerating them is a separate decision with its own data-quality work.
//
// ── 🟢 THE COUNTRY ADDRESSES, ADDED 16 October 2026 (Language Phase 1e) ─────────────────────────────────────
// /uk and /uk/features — and /us, /us/features while the US is switched on — are each a page's own canonical, so
// they are listed, with the same frequency and priority the router address of the same page had.
// ⛔ '/' AND '/features' ARE NO LONGER LISTED (Language Phase 1e tidy, Dominic): they are the router now — a 302 to
// the visitor's country page — and a sitemap must not list a redirect. They stay each page's hreflang x-default.
// 🔴 A SWITCHED-OFF COUNTRY IS LEFT OUT — its address 302s to the GB page, and a sitemap must not list a redirect.
// 🔴 /compare STAYS OUT FOR EVERY COUNTRY (/uk/compare, /us/compare too): every compare address is still robots
// noindex, and listing a page that asks not to be indexed contradicts it — the same reason /compare was excluded.
// ⚠️ THE COUNTRY LIST IS READ THROUGH THE 60-SECOND CACHED LOADER; if it cannot be read, GB alone is listed rather
// than the sitemap failing.
//
// ⚠️ HOST-AWARE: one deployment serves both brands, and a host-blind sitemap would advertise
// HatchGrab URLs on villagefoodie.co.uk.
//
// ── 🟢 seo-fixes S5 (20 October 2026, docs/seo-fixes-report.md) ────────────────────────────────────────────────────────
//   • lastmod is a REAL content date, never request time: a country page's is the latest of its copy date
//     (MARKETING_COPY_UPDATED), the plan data it shows (plans / that country's plan_prices / plan_features updated_at)
//     and the country's settings row; a legal page's is its own "Last updated" date (lib/legal.ts). /contact has no
//     content date, so it carries no lastmod rather than an invented one.
//   • the indexable legal pages (/privacy, /terms, /country-terms) and /contact are listed — on the HatchGrab host only
//     (their canonical is the HatchGrab address on every host, so the Village Foodie sitemap does not list them).
//   • each country page carries its hreflang alternates as xhtml:link — the SAME set as its <head>
//     (lib/marketing-meta.ts countryPageAlternates: every listed country + x-default).
//
// ── 🟢 site-accuracy-fixes (21 December 2026, docs/site-accuracy-fixes-report.md): STATIC, HATCHGRAB ONLY, NO hreflang ────────────────
// This file now serves the HATCHGRAB sitemap only, built ahead and kept (lib/sitemap-hatchgrab.ts says why: 204 seconds before).
//   • it reads nothing from the request, so Next builds it once and serves the copy; `revalidate` refreshes it at most daily, and the
//     marketing tags (a country switched on, a plan or FAQ change) expire it at once;
//   • ⚠️ THE HOST CHECK MOVED TO proxy.ts: /sitemap.xml on any host that is not HatchGrab is rewritten to /sitemap-villagefoodie.xml
//     (app/sitemap-villagefoodie.xml/route.ts — Village Foodie's two URLs, unchanged);
//   • ⛔ THE ENTRIES CARRY NO hreflang ANY MORE. The two notes above that say "each country page carries its hreflang alternates as
//     xhtml:link" and "each legal document's hreflang cluster" are SUPERSEDED: every page declares its set in its own <head>, the one
//     source (the report says why the head and not the sitemap).
export const revalidate = 86400   // = SITEMAP_REVALIDATE_SECONDS (lib/sitemap-hatchgrab.ts); a route config must be a literal

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return hatchgrabSitemap()
}
