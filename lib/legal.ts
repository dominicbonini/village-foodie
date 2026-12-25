// lib/legal.ts
// ONE PLACE THAT KNOWS WHERE THE LEGAL DOCUMENTS LIVE.
//
// 🔴 NO ROUTE STRING FOR THESE DOCUMENTS MAY BE TYPED INLINE ANYWHERE. Import from here. Before this file
// there were SIX inline `"/privacy"` / `"/terms"` literals across four files, and a seventh would have been
// added by the next person to build a surface that needs one. A path that appears in six places is a path
// that gets renamed in five.
//
// ── 🔴 THE COMPLETE LIST OF PLACES THESE MUST BE LINKED FROM ────────────────────────────────────────────
// If you add a surface that collects an account, a payment, or personal data, add it to this list FIRST and
// then wire it. The list is the specification; the code is downstream of it.
//
// IN THIS CODEBASE:
//   1. ✅ Landing page footer — app/landing/page.tsx
//   2. ✅ Signup form, above the submit button — app/signup/page.tsx
//        🔴 Must be readable BEFORE the account is created. Consent by conduct is only defensible if the
//        documents were reachable at the moment of consent (§13 records terms_accepted_at + terms_version
//        as the evidence that it happened; these links are the evidence that it COULD have).
//   3. ✅ Demo → signup modal, same consent line — components/DemoGetStarted.tsx (two call sites: the
//        account step, and the marketing opt-in's privacy reference)
//   4. ✅ Operator account menu — components/dashboard/UserMenu.tsx
//        🔴 THIS ONE IS AN APP STORE REQUIREMENT, not a nicety. Guideline 5.1.1(i) requires the privacy
//        policy to be accessible WITHIN the app, not only in store metadata, and App Review may test
//        with ANY role. **This is the app's only in-app route** — do not remove it without providing
//        another one first.
//
//        ── 🔴 WHICH SURFACES ACTUALLY RENDER UserMenu — CORRECTED 10 August 2026 ────────────────────
//        THREE, and the KDS is NOT among them. Verified by `grep -rn "<UserMenu"`, which returns exactly:
//            app/dashboard/[token]/page.tsx:~2500   (the DASHBOARD)
//            app/manage/[token]/page.tsx:~530       (MANAGE)
//            app/admin/page.tsx:~655                (ADMIN)
//        ⚠️ THIS ENTRY PREVIOUSLY CLAIMED "dashboard, KDS, manage, admin". THAT WAS WRONG, AND THE
//        OVERSTATEMENT DID DAMAGE: it made moving the links out of this menu look cheap, because the KDS
//        appeared to be covered either way. It never was. The KDS renders no account menu at all — only a
//        native-only "This device" sheet.
//
//        ── 🔴 WHY THIS MENU IS THE RIGHT AND ONLY HOME: IT IS WHAT EVERY ROLE REACHES ────────────────
//        There are exactly TWO surfaces all three roles reach — the DASHBOARD and the KDS:
//          • `owner` / `manager` reach everything;
//          • `staff` are REDIRECTED OUT of Manage (`if (userRole === 'staff') router.replace(...)` in
//            app/manage/[token]/page.tsx) and appear in NO tab's `roles` array, so no part of Manage —
//            Settings included — is reachable by them.
//        This menu renders on the dashboard for EVERY role: its only wrapper there is a demo/breakpoint
//        condition, never a role gate. So one placement here serves owner, manager and staff by the SAME
//        route, which is what a single consistent location means.
//        🔴 THE KDS CARRIES NO LINK, DELIBERATELY. A staff member who spends a shift on the order screen
//        reaches these in ONE EXTRA TAP, via the KDS header's unconditional "← Dashboard" link — which
//        exists precisely because staff are auto-routed to that screen. Putting a legal link in the order
//        screen's own chrome was rejected: an order screen cannot carry a footer.
//
//        ⚠️ MOVED TO Manage → Settings ON 10 August 2026 AND MOVED BACK THE SAME DAY. That placement left
//        STAFF WITH NO IN-APP ROUTE AT ALL — a compliance failure, not a UX preference. Do not repeat it,
//        and do not add a second copy on Manage: one location, or the two drift.
//        ⚠️ NOT the marketing footer (components/Footer.tsx): it renders on landing, venues and truck
//        pages only, never on an operator surface, so it is not an option for this requirement.
//        ⚠️ RENDERED AS A QUIET BLOCK, NOT AS ACTION ITEMS — below an `<hr>`, at `text-xs text-slate-500`
//        against the actions' `text-sm text-slate-700`. That is load-bearing to the placement being
//        acceptable at all; promoting them to peers of Manage and Sign out is what the operator objected
//        to in the first place.
//   5. ✅ The legal pages themselves — each links the other, via the shared layout footer.
//
// OUTSIDE THIS CODEBASE — 🔴 EXTERNAL AND MANUAL. Nothing here can set or verify these; they are listed so
// the set is knowable, not because code touches them:
//   • App Store Connect → App Privacy → Privacy Policy URL. REQUIRED for submission (5.1.1(i)).
//   • Google Play Console → App content → Privacy Policy. REQUIRED for submission.
//   • Stripe Connect onboarding → the platform's terms/privacy URLs shown to connected accounts.
//   • Brevo (transactional email) sender/footer configuration, if a policy link is added to operator mail.
//   • The Google Play Data Safety form and Apple's App Privacy questionnaire must AGREE with the policy —
//     they are separate declarations, not a link, and an inconsistency is a rejection reason.
//
// ⚠️ LAST-UPDATED DATES ARE DATA, NOT DECORATION. They are rendered to the reader as the freshness signal
// and must move whenever the copy does. Update them HERE, never in the page.

import { COUNTRY_PATH_SEGMENTS, HATCHGRAB_ORIGIN } from '@/lib/marketing-country'
import { LANGUAGE_BASES, isEnglish, overrideChain, resolveLocale, type AppLocale } from '@/lib/i18n/locales'

/** Canonical route for the privacy policy. */
export const PRIVACY_PATH = '/privacy'

/** Canonical route for the terms. */
export const TERMS_PATH = '/terms'

/** Canonical route for the Country-specific terms — the one page of each country's extra rules, which forms part of the
 *  terms (19 October 2026; since france-privacy-1, 24 November 2026, no longer of the privacy policy, which is the same in every
 *  country). Linked from the terms and the legal footer. */
export const COUNTRY_TERMS_PATH = '/country-terms'

/** Human-readable last-updated dates.
 *  🔴 THESE MIRROR THE `**Last updated:**` LINE INSIDE content/legal/*.md, WHICH IS THE SOURCE OF TRUTH.
 *  The pages render the document's own line; these exist for anywhere else that needs the date without
 *  parsing the file. ⚠️ If you amend a document, change BOTH — the .md line is what a reader sees. */
export const PRIVACY_UPDATED = '25 December 2026'
export const TERMS_UPDATED = '16 December 2026'
export const COUNTRY_TERMS_UPDATED = '24 November 2026'

/** One of the dates above ("19 October 2026") as a Date (UTC midnight), for the sitemap's lastmod (seo-fixes S5). */
export function legalUpdatedDate(written: string): Date {
  const m = /^(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})$/.exec(written.trim())
  if (!m) throw new Error(`[legal] not a "D Month YYYY" date: ${written}`)
  const month = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].indexOf(m[2])
  return new Date(Date.UTC(Number(m[3]), month, Number(m[1])))
}

/** The version of the terms a signup accepts, recorded as `operators.terms_version` beside `terms_accepted_at`
 *  (app/api/signup). 🔴 MOVE IT WITH THE DOCUMENTS: it names the Terms of Service, Privacy Policy and Country-specific
 *  terms dated above — the latest of them; 25 December 2026 since the Privacy Policy names review requests (sent once per collected or
 *  delivered order for a truck that switched them on, at most one per truck every 60 days, one-tap unsubscribe, a scrambled email kept —
 *  reviews-1), 23 December 2026 before that, since the Privacy Policy names country detection, the demo reminder and
 *  14 days with an email (privacy-country; moved by terms-version), 16 December 2026 before that, since the Privacy Policy and the Terms name Google as the delivery address
 *  lookup outside the UK (the postcode or address only, its locations deleted within 30 days; the Terms' §8 Google Maps notice — delivery-2),
 *  15 December 2026 before that, since the Privacy Policy names delivery orders (the delivery address and
 *  driver's note, the postcode sent to postcodes.io, removed after 12 months and on account deletion — delivery-1b), 14 December 2026 before that, since the Privacy Policy's demo section said the demo no longer asks for an email
 *  (it is given, if at all, at the end of the demo) and a demo is kept 7 days, not 24 hours (demo-v3-1), 8 December 2026 before that, since the Privacy Policy's demo section said a question sent from the demo is
 *  kept, with the sender's email, like any contact-form message (demo-privacy-1), 7 December 2026 before that, since it said the founder may
 *  send one follow-up email (demo-kitchen-2), 27 November 2026 before that, since the Privacy Policy's section 6 named Anthropic (Claude) and
 *  Namecheap (privacy-processors-1), 24 November 2026 before that, since the Privacy Policy became one policy for every country and the
 *  Country-specific terms lost their per-country privacy parts (france-privacy-1), 19 November 2026 before that, since the Terms' post-pay wording (terms-postpay-1: the fee on every pre-order,
 *  monthly billing where it can't be taken from the payment, a card on file at the trial's end, the 5-day pause, the trial ending on Pay as
 *  you go), 4 November 2026 before that, since the Privacy Policy's compliance-documents paragraph (paperwork-1: stored, read by
 *  Gemini to fill in the details, shared only through expiring links, kept until deleted), 3 November 2026 for its demo-section wording (tidy-1: "simple counts",
 *  the two "If you sign up" sentences merged), 2 November 2026 for its contact-form paragraph (contact-1: HatchGrab's
 *  own form, emailed through Brevo, kept up to 24 months) before that, 1 November 2026 for the Terms' §4 (a finished trial moves to the plan shown for the
 *  country) and the Country-specific terms' eight new countries (world-countries-2) before that, 31 October 2026 for the Privacy Policy's
 *  demo section (demo-2b) before that,
 *  22 October 2026 for the Country-specific terms' Australia and New Zealand
 *  sections (anz-terms) before that, 21 October 2026 for the Ireland section (ireland-3) before that,
 *  20 October 2026 for the Terms' §4 rewrite (pricing-tidy) before that. It was
 *  'holding-2026-07-23', typed in the route, and stayed there while the documents moved twice (legal follow-ups,
 *  19 October 2026). ⚠️ It is only WRITTEN, at signup: nothing reads or compares it, so moving it asks no existing truck
 *  to re-accept anything (checked 20 October 2026 — app, edge functions, database functions and triggers). */
export const TERMS_VERSION = '2026-12-25'

/** Both documents, for anywhere that renders the pair (footers, consent lines). */
export const LEGAL_LINKS = [
  { label: 'Privacy', href: PRIVACY_PATH },
  { label: 'Terms', href: TERMS_PATH },
] as const

/** The year in the footers' "© {year} HatchGrab" line (Language Phase 1e tidy: it was typed as 2026) — this year in
 *  Europe/London, at render. The same zone on the server and in the browser, so a hydrated footer agrees. */
export function copyrightYear(now: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric' }).format(now))
}

// ══ legal-languages-1 (1 November 2026, docs/legal-languages-1-report.md §1): THE DOCUMENTS IN THE READER'S LANGUAGE ══════════
// The English documents above are the GOVERNING version, at /privacy, /terms and /country-terms, reachable from every country.
// Each non-English language has a faithful translation of all three (content/legal/<language base>/<file>), served at its
// country's address — /fr/privacy, /de/terms, /jp/country-terms (app/[country]/(legal)/…) — with one line at the top saying it is
// a translation and that the English version applies, linking to the English page. An English-speaking country (or one with no
// address, or one switched off) has no translated address: its readers get the English page.
// ⚠️ Translating moves NO date here: a translation shows its English document's own date (the legal-date rule, manual §43).

/** The three legal documents by name. */
export type LegalDoc = 'privacy' | 'terms' | 'country-terms'
export const LEGAL_DOCS: readonly LegalDoc[] = ['privacy', 'terms', 'country-terms']
/** Each document's English (governing) address. */
export const LEGAL_DOC_PATH: Readonly<Record<LegalDoc, string>> = { privacy: PRIVACY_PATH, terms: TERMS_PATH, 'country-terms': COUNTRY_TERMS_PATH }
/** Each document's file: the English one in content/legal/, a translation in content/legal/<language base>/. */
export const LEGAL_DOC_FILE: Readonly<Record<LegalDoc, string>> = { privacy: 'privacy-policy.md', terms: 'terms-and-conditions.md', 'country-terms': 'country-specific-terms.md' }

/** The language base whose translation a locale reads (de-AT → de-DE, es-MX → es-ES, de-CH → de-DE written the Swiss way),
 *  or null for English — which reads the English documents. */
export function legalBaseOf(locale: string | null | undefined): AppLocale | null {
  if (isEnglish(locale)) return null
  return overrideChain(resolveLocale(locale)).find(l => (LANGUAGE_BASES as readonly string[]).includes(l)) ?? null
}

/** The address of a legal document for a reader in `country` reading `locale`: its translation at /<country>/<doc> where the
 *  language is not English and the country has an address; otherwise the English page. Without a country, the locale's
 *  region names it. Every link to a legal document —
 *  footers, consent lines, the order page, emails, the documents' own cross-references — asks this. */
export function legalPath(doc: LegalDoc, where: { country?: string | null; locale?: string | null } = {}): string {
  // No country given: the locale's own region, which is its country in every locale HatchGrab has (fr-FR → FR, de-AT → AT).
  const code = where.country ?? (/^[a-z]{2}-([A-Z]{2})$/.exec(String(where.locale ?? '')) || [])[1]
  const seg = code ? COUNTRY_PATH_SEGMENTS[String(code).toUpperCase()] : undefined
  return seg && legalBaseOf(where.locale) ? `/${seg}/${doc}` : LEGAL_DOC_PATH[doc]
}
/** The same, absolute — for an email, which has no page to be relative to. */
export const legalUrl = (doc: LegalDoc, where: { country?: string | null; locale?: string | null } = {}): string =>
  `${HATCHGRAB_ORIGIN}${legalPath(doc, where)}`

/** Which translated legal address a pathname is: '/fr/privacy' → { segment: 'fr', doc: 'privacy' }; anything else → null. */
export function legalAddressOf(pathname: string): { segment: string; doc: LegalDoc } | null {
  const m = /^\/([a-z]{2})\/(privacy|terms|country-terms)$/.exec(pathname)
  return m ? { segment: m[1], doc: m[2] as LegalDoc } : null
}
