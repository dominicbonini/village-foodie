// HatchGrab landing page — 🔴 THIS IS hatchgrab.com's ROOT, AND IT IS ADMIN-ONLY.
// middleware.ts rewrites '/' to this route when the Host is hatchgrab, so an ADMIN sees this at
// `https://www.hatchgrab.com/`. Everyone else is redirected to /contact by the gate in layout.tsx.
// villagefoodie.co.uk's '/' is untouched and still renders app/page.tsx, the discovery map, for
// everyone.
// 🔴 THE GATE AND THE noindex ARE BOTH ON, and layout.tsx records the two things that must be true
// before either comes off: written permission for the Pizzeria Gusto testimonial, and real screenshots
// in place of the placeholders below.
// /landing itself still works: middleware redirects it to '/' (308) rather than breaking the links
// that exist to it.
// 🔴 LANGUAGE PHASE 1e (16 October 2026) — SUPERSEDES THE ROUTING NOTES ABOVE. This module now serves the COUNTRY
// addresses /uk and /us (app/[country]/page.tsx re-exports it; `params.country` picks the country). hatchgrab.com/,
// /landing and the unlisted preview are proxy.ts's country router: a 302 to /uk or /us, no longer a rewrite or a 308.
//
// SINGLE SOURCE: the pricing cards + the full comparison table render from lib/plan-features.ts
// (FEATURE_SECTIONS + detail + PLAN_ALLOWANCES + PLAN_PRICES + PLAN_DESCRIPTIONS + TRANSACTION_ROWS +
// FOOTNOTES) — the SAME source Admin and Manage → Billing render from. This route is a THIRD RENDERER, not a
// copy. Importing the source also runs findPlanParityViolations() (module-load guard) on this route.
//
// Self-contained: one route, a scoped stylesheet (./landing.css, all under `.hg-landing`), the wordmark
// component, self-hosted fonts via next/font, the Gusto logo via next/image. Touches nothing else.
// 🔴 release-17 (16 December 2026, docs/release-17-report.md) — THE REDESIGN IS LIVE. The page is now
// components/public/landing/landing-page.tsx: the sections of components/public/landing/landing-sections.ts on their defaults (the
// approved arrangement — every section `new`, none hidden), in the live frame (MarketingFrame: fonts, language boundary, demo pop-up),
// with the new header and footer as sections and the JSON-LD kept. /dev/landing-preview renders the same component. This file keeps the
// country resolution and generateMetadata (title, description, canonical, hreflang, Open Graph, robots) exactly as they were.
// The pre-redesign markup, with its long design notes, is in git before release-17 (e.g. `git show 8540d264:'app/(public)/(site)/landing/page.tsx'`);
// its sections live on as the preview's `current` variants (components/public/landing/landing-current-sections.tsx).
import type { Metadata } from 'next'
// 🔴 THE VISITOR'S COUNTRY (Phase 2D-1) — ?country, the hg_country cookie, the request's country, else GB; server-side.
import { resolveVisitorCountry, resolveBuiltAheadCountry } from '@/lib/visitor-country'
import { marketingCountry, countryPageAlternates } from '@/lib/marketing-meta'
// Language Phase 1e: every word on this page is a `landing` message, read in the visitor's country's locale.
import '@/lib/i18n/catalog/landing'
import { seoMeta } from '@/lib/seo-meta'   // seo-wording
import { markMarketingRender } from '@/lib/marketing-render'   // perf-1
import { hatchgrabShareCard } from '@/lib/brand'
import { landingContextOf } from '@/components/public/landing/landing-current-sections'
import { LandingPage as Landing } from '@/components/public/landing/landing-page'

// 🔴 US readiness (D37): the tags name the visitor's country — lib/marketing-meta.ts. For GB every value is the
// literal this page carried before ("UK", en_GB), byte-identical.
/** cwv-2 (6 November 2026): the page's country. At a COUNTRY address (/uk — app/(public)/[country]/page.tsx, built ahead) it is the
 *  address's, and NOTHING from the request is read (no ?country, no host: proxy.ts gates the host); at /landing and the unlisted
 *  preview it is the visitor's, from the request, exactly as before. */
async function visitorOf(params: Promise<{ country?: string }> | undefined, searchParams: Promise<Record<string, string | string[] | undefined>>) {
  const segment = (await params)?.country
  return segment !== undefined ? resolveBuiltAheadCountry(segment, 'landing') : resolveVisitorCountry((await searchParams)?.country)
}

export async function generateMetadata({ params, searchParams }: { params?: Promise<{ country?: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  markMarketingRender()   // perf-1: this render reads the marketing pages' tagged shared cache (lib/marketing-render.ts)
  // Language Phase 1e: at a COUNTRY address (/uk, /us — app/[country]/page.tsx) the country is the address's.
  const visitor = await visitorOf(params, searchParams)
  const c = marketingCountry(visitor.settings)
  // 🔴 canonical and og:url = the page's own country address; hreflang = every switched-on country + x-default → '/'.
  // With no country address (the old module path) both stay the literal they were.
  const at = visitor.countryPage && countryPageAlternates('landing', visitor.settings.countryCode, visitor.countryPage.alternates)
  // Language Phase 1e: the title and description are `landing.meta.*` in the page's country language (GB byte-identical;
  // US "Food truck & catering…", "from your spot without the line"). One title and one description, used three times.
  // ⛔ seo-wording (22 December 2026, docs/seo-wording-report.md): the title and description are now Dominic's approved wording, the
  // `seo.home` messages in the page's language (lib/seo-meta.ts) — HEAD ONLY: nothing visible on the landing changes. `landing.meta.*`
  // is no longer read. The notes below on "no POS" and "no street food" in the title were written for the old wording; the approved
  // title keeps both out, and its description names street food vans because operators search for them (section 1 of the wording).
  const { title: metaTitle, description: metaDescription } = seoMeta('home', visitor.settings)
  return {
    // ── TITLE. Terms first, brand last, because the job of this string is to be FOUND, not to be
    // recognised — nobody is searching the brand yet. "food truck" and "mobile catering" are the two
    // category terms UK operators actually use for themselves; "UK" is here because every competitor
    // ranking for this is American unless the page says otherwise. 59 chars, inside Google's ~60 cut.
    // 🔴 NO "POS" AND NO "EPOS" IN THE TITLE, DELIBERATELY. That category is owned by Toast, Epos Now,
    // POSApt and the directory sites, and — the part that actually decides it — THIS PRODUCT IS NOT A
    // TILL. It does not take card at the counter today. Titling it as one would win a click and lose
    // the operator in the first thirty seconds.
    // 🔴 NO "STREET FOOD". That is what a DINER types, and diners belong to Village Foodie.
    // 🔴 `absolute`, NOT a bare string. app/layout.tsx declares `title: { template: '%s | HatchGrab' }`,
    // so a plain string here renders "… — HatchGrab UK | HatchGrab" — the brand twice, at 75 chars, well
    // past Google's ~60. CAUGHT IN THE SERVED <head>, NOT IN THE SOURCE: the source read correctly.
    // ⚠️ THE PREVIOUS TITLE HAD THE SAME DEFECT ('HatchGrab — … | HatchGrab'). It is not new — it was
    // simply never looked at in rendered output, which is the whole reason this step demanded one.
    title: { absolute: metaTitle },

    // ── DESCRIPTION. There was none before; the page inherited the root layout's brand-generic one.
    // Problem-shaped, in an operator's own words, and it names the one thing this is NOT so the wrong
    // buyer self-selects out of the click rather than out of the trial. "POS" appears exactly once and
    // only to draw that boundary.
    // ⚠️ "MESSAGES GOING UNANSWERED" IS STILL LEFT OUT, AND THE REASON HAS CHANGED (16 September 2026).
    // It was excluded because WhatsApp auto-replies were coming soon behind WHATSAPP_LIVE; the flag is now
    // true and the feature ships. It stays out on EDITORIAL grounds instead: this description is two lines
    // of search metadata for "ordering and kitchen-screen software", and auto-replies are not what someone
    // typing that is looking for. 🔴 If it is ever added, it is now a factual claim rather than a forbidden
    // one — but check the flag before assuming that, because metadata is the place nobody re-reads.
    description: metaDescription,

    // ── 🟢 INDEXABLE, 8 September 2026. WHAT THIS REPLACED AND WHY IT WAS WRONG:
    // the previous comment read "noindex RESTORED … the admin gate in layout.tsx is back on while the
    // Pizzeria Gusto testimonial is unpermissioned and the screenshots are placeholders."
    // 🔴 EVERY CLAUSE OF THAT WAS FALSE BY 3 SEPTEMBER. app/landing/layout.tsx records the gate being
    // REMOVED that day, and records WHY: the testimonial has WRITTEN PERMISSION and the hero shots are
    // REAL captures. Verified here rather than taken on trust — the layout's component body is
    // `return <>{children}</>`, with no redirect, no verifyAdmin and no NODE_ENV check anywhere in it.
    // ⚠️ SO THE PAGE WAS PUBLIC AND UNINDEXED FOR FIVE DAYS, on a reason that had already expired. The
    // old comment's own instruction — "FLIP THIS BACK THE SAME DAY THE GATE COMES OFF" — was correct
    // and was simply not carried out. This is that flip.
    // 🔴 IF THE GATE EVER GOES BACK, THIS GOES BACK IN THE SAME COMMIT. The two belong together, and
    // the last time they were separated it cost five days of invisibility and a comment that lied.
    robots: { index: true, follow: true },

    alternates: at ? { canonical: at.canonical, languages: at.languages } : { canonical: 'https://www.hatchgrab.com/' },

    // ── OPEN GRAPH + TWITTER. There were none, so a link pasted into a WhatsApp group or a Facebook
    // traders' group rendered bare — which, given that outreach here happens in exactly those places,
    // is a more immediate cost than anything Google does.
    // ⚠️ THE IMAGE IS AN EXISTING ASSET, NOT A NEW ONE: the share card (lib/brand.ts hatchgrabShareCard), and the
    // dimensions below are READ FROM THE PNG HEADER (1200×630), not copied from another file. The root
    // layout carries a note about exactly this trap — a previous pair declared 1200×630 over a
    // 2397×1270 file. Re-measure if the card is ever re-rendered.
    openGraph: {
      type: 'website',
      siteName: 'HatchGrab',
      url: at ? at.canonical : 'https://www.hatchgrab.com/',
      title: metaTitle,
      description: metaDescription,
      images: [{ ...hatchgrabShareCard(), alt: 'HatchGrab' }],
      locale: c.ogLocale,
    },
    twitter: {
      card: 'summary_large_image',
      title: metaTitle,
      description: metaDescription,
      images: [hatchgrabShareCard().url],
    },
  }
}

export default async function LandingPage({ params, searchParams }: { params?: Promise<{ country?: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  markMarketingRender()   // perf-1: this render reads the marketing pages' tagged shared cache (lib/marketing-render.ts)
  // Language Phase 1e: at a country address (/uk, /us) the country is the ADDRESS's, never the visitor's (built ahead, reads no request).
  const visitor = await visitorOf(params, searchParams)
  // The same reads as before (the country's settings, the plan catalogue in its language, the trial's length, the store flags).
  return <Landing ctx={await landingContextOf(visitor)} />
}
