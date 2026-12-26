// components/public/landing/LandingFooter.tsx — landing-page-4 (9 December 2026, docs/landing-page-4-report.md)
// 🔴 THE NEW LANDING'S FOOTER — A COPY OF THE LIVE FOOTER (components/landing/LandingFooter.tsx), which is NOT edited: the same links, keys,
// store badges (the vendors' artwork untouched, §88.7), country selector, text and empty id slots, so a desktop looks exactly like the
// live one. Three differences: the wordmark is the landing's orange (since brand-logo-2 the live footer's is too: both are HatchGrabWordmark); the <footer>
// carries this file's module class (footer.module.css — THE PHONE LAYOUT below 760px: the logo centred, the badges splitting the width,
// Product / Company / Legal at the start / centre / end); and `data-new-footer` (the preview hides the live footer by it).
// BACKGROUND WORK — shown only on /dev/landing-preview's "Footer" row (new); every live page keeps the live footer.
//
// ── what follows is the live file's own header, kept as it is ──
// components/landing/LandingFooter.tsx
// 🔴 THE LANDING'S FOOTER, EXTRACTED 23 August 2026 — MOVED, NOT REWRITTEN. Byte-identical to what sat
// inline in app/landing/page.tsx apart from a uniform 4-space dedent, which JSX does not render.
//
// ── 🔴 IT MUST BE RENDERED INSIDE `.hg-landing` ────────────────────────────────────────────────────
// Every rule in app/landing/landing.css is scoped under `.hg-landing` (195 of 195), and the wrapper must
// carry the three font CSS variables too. Outside it this is unstyled markup.
// ⚠️ Unlike the nav, this has NO client dependency — no DemoCta, no state. It is a plain server
// component and needs no provider.
import { HEADER_BG } from '@/lib/brand'
import { legalPath, copyrightYear } from '@/lib/legal'
import { CountryMenu } from '@/components/landing/CountryMenu'
import type { VisitorCountryMenu } from '@/lib/visitor-country-types'
// Language Phase 1e: the footer's words are `landingFooter` messages, in the page's locale (`locale` — the visitor's
// country's; omitted = en-GB, which is today's text exactly).
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/landingFooter'
// footer-1c: the header logo's accessible name (landingNav.homeLabel), reused for the footer's logo link.
import '@/lib/i18n/catalog/landingNav'

// ⚠️ `landingHref` — see the long note in LandingNav.tsx for why this is a prop and not a hardcoded
// path. Default '' keeps the bare fragment, which is the landing's own behaviour and is byte-identical.
/**
 * THE APP STORE PRODUCT-PAGE URL. Supplied by Dominic 2 September 2026 and VERIFIED LIVE, not assumed:
 * Apple's own lookup API returns resultCount 1 for id 6803543106 on the GB storefront —
 *   trackName "HatchGrab" · sellerName "HATCHGRAB LTD" · Business · Free · iOS 15.0+ · iPhone AND iPad
 *   released 2026-08-31, version 1.0(2)
 *
 * 🔴 THE `/gb/` SEGMENT IS LOAD-BEARING. DO NOT "TIDY" IT OUT.
 * The URL as first supplied had no country code — https://apps.apple.com/app/hatchgrab/id6803543106 —
 * and it **404s**. Measured with a browser user-agent following redirects:
 *     404  https://apps.apple.com/app/hatchgrab/id6803543106       <- as supplied
 *     200  https://apps.apple.com/gb/app/hatchgrab/id6803543106    <- this one
 * The reason is that the app is published to the **GB storefront only**: the same lookup returns
 * resultCount 0 for `us` and for the default storefront. A locale-less apps.apple.com link resolves
 * against the VISITOR'S storefront, so for anyone outside GB it finds nothing and 404s. Naming the
 * storefront explicitly makes the link work for every visitor, which matters because this footer is
 * served to whoever loads the page.
 * ⚠️ WHEN THE APP IS PUBLISHED TO MORE STOREFRONTS, revisit this: a locale-less URL then becomes the
 * better link, because it sends each visitor to their OWN store rather than forcing them to the UK one.
 * ⚠️ NO `?uo=4`. Apple's lookup returns the canonical URL with that affiliate parameter attached; it is
 * not needed and is deliberately not carried.
 *
 * ⚠️ IT IS THE PRODUCT PAGE, NOT A SMART/REDIRECT URL, which is what Apple requires the badge to link to.
 * See docs/landing-footer-badge-report.md 4 for what Android and desktop visitors see, and why this
 * link cannot open an already-installed app today (no associated-domains entitlement, no AASA file).
 */
// 🔴 THE STORE CONSTANTS MOVED TO lib/app-badges.ts (5 September 2026) so Manage → Settings can read
// the same two URLs. Re-exported here because this file was their home and an importer may still name
// it — moving a constant should not break a path nobody was asked to change.
import { StoreBadges } from '@/components/StoreBadges'
import { contactHref } from '@/lib/contact-topics'
import { ABOUT_PATH } from '@/lib/about'
import { AdminOnly } from '@/components/landing/AdminOnly'
import s from './footer.module.css'
import { HatchGrabWordmark } from '@/components/brand/HatchGrabWordmark'
import { countryPagePath, ROUTER_PATH, type MarketingPage } from '@/lib/marketing-country'

/** website-content-v3: the Resources column, in Dominic's order — page and its link name (landingFooter.*). */
const RESOURCES = [
  ['food-truck-pre-order-system', 'preOrderSystem'],
  ['food-truck-online-ordering', 'onlineOrdering'],
  ['food-truck-kitchen-display-system', 'kds'],
  ['food-truck-loyalty-program', 'loyalty'],   // website-features-1: only where `loyaltyPage` (the page is offered there)
  ['product-information', 'productInfo'],
  ['guides/food-truck-pre-orders', 'guides'],
] as const satisfies readonly (readonly [MarketingPage, string])[]
const resourceHref = (code: string | undefined, page: MarketingPage) => countryPagePath(code ?? 'GB', page) ?? countryPagePath('GB', page) ?? ROUTER_PATH[page]

/** The footer's wordmark: the live HatchGrabWordmark's "dark" (white) one — the same component and size (brand-logo-2: one orange everywhere). */
function LandingWordmark({ className }: { className: string }) {
  return <HatchGrabWordmark variant="dark" className={className} />   // brand-logo-2: the live component (its default 127 × 28)
}

/** compare-de-1 (24 October 2026): the "Vergleich" column — the visitor's own country's comparison page. The page builds
 *  it (lib/comparison-server.ts comparisonFooter): 'live' renders in the server HTML; 'admin' renders only in the browser
 *  of a signed-in admin (AdminOnly asks /api/auth/me), so the server HTML never names a draft; 'off' passes nothing. */
import type { FooterComparison } from '@/components/landing/LandingFooter'

// store-badges-1 (2 November 2026): `apps` — the page's country's app flags (country_settings.ios_app_available /
// android_app_available), which each page reads through lib/comparison-flags.ts appsOf (60-second cached). Absent → no badges:
// the footer never claims an app it was not told about (35.ak-7). Kept SYNCHRONOUS so every renderer can still draw it.
// faq-4 (2 November 2026): `faqHref` — the country's FAQ page, passed only where it has a question to show (lib/faq/public.ts
// faqHrefFor); absent → no FAQ link.
// ── 🔴 footer-1 (30 November 2026, Dominic's approved mockup; docs/footer-1-report.md) — THE DESKTOP FOOTER IN COLUMNS ───────────────
// From 721px up (the footer's own breakpoint: landing.css's @media(max-width:720px) is the phone footer): the wordmark with the store
// badges under it on the left; three headed columns — Product (Features, Pricing, FAQ, Compare), Company (About, Contact), Legal
// (Privacy, Terms); a divider; then "© year HatchGrab" left, the Village Foodie line in the centre, the country picker right as a pill
// (globe + code) that opens the same box. Tablets (721–899px) put the brand row above the three columns. Same colours as before.
// ── footer-mobile-1 (7 December 2026, Dominic's phone design; docs/footer-mobile-1-report.md) — THE PHONE FOOTER (≤720px), CSS ONLY:
// the wordmark at the start, the two badges on one row, the same three headed columns side by side, the divider, the copyright and the
// Village Foodie line centred, the country pill (globe + code) centred under it — landing.css's max-width:720px footer block, a grid on
// .foot-wrap like the desktop's. This markup did not change for it (one server HTML serves every width; React's ids are as before).
// ⚠️ DESKTOP PLACEMENT IS A CSS GRID ON .foot-wrap (landing.css): .foot-grid, .foot-right and .foot-links are `display: contents`
// there, so the brand, the three columns, the country menu, the badges and .foot-base are its items. The country menu sits in the DOM
// as the links' last item (where the phone needs it) and is placed into the bottom line by `grid-area: base` — never moved in the DOM.
export function LandingFooter({ landingHref = '', featuresHref = '/features', country, locale, comparison, apps, faqHref, loyaltyPage = false }: { landingHref?: string; featuresHref?: string; country?: VisitorCountryMenu; locale?: string; comparison?: FooterComparison; apps?: { ios: boolean; android: boolean }; faqHref?: string; loyaltyPage?: boolean } = {}) {
  const t = translatorFor(locale, 'landingFooter')
  const tNav = translatorFor(locale, 'landingNav')
  // compare-de-1 / compare-ux-1: 'live' → in the server HTML; 'admin' → in an admin's browser only (AdminOnly); absent → nothing.
  const compareLink = comparison
    ? (comparison.mode === 'live'
      ? <a href={comparison.href} className="foot-compare" data-footer-comparison="live">{comparison.heading}</a>
      : <AdminOnly><a href={comparison.href} className="foot-compare" data-footer-comparison="admin">{comparison.heading}</a></AdminOnly>)
    : null
  return (
  <footer className={`${HEADER_BG} ${s.root}`} data-new-footer="">
    <div className="wrap foot-wrap">
      <div className="foot-grid">
        <div className="foot-brand">
          {/* `foot-logo` is the phone's centring hook (landing.css): Tailwind's mx-auto is inert under `.hg-landing * { margin: 0 }`.
              footer-1c (30 November 2026, Dominic): the wordmark links home EXACTLY as the header's does (LandingNav.tsx's `.nav-logo`):
              the same `landingHref || '#'` — the frame hands both the same address: the country's landing on every other page, and a bare
              '#' on the landing itself (and the unlisted preview), which keeps the visitor on the page they are on — and the same accessible
              name, landingNav.homeLabel ("HatchGrab home"), so a screen reader hears the link once, not the logo's alt as well.
              `.foot-home` (landing.css) is display: block and only as wide as the logo, so nothing moves at any width. */}
          <a href={landingHref || '#'} className="foot-home" aria-label={tNav('homeLabel')}>
            <LandingWordmark className="block foot-logo" />
          </a>
        </div>
        {/* 🔴 EMPTY SLOTS THAT KEEP REACT'S GENERATED IDS (the country menu's useId: aria-controls, the box's and the region tabs' ids)
            EXACTLY AS BEFORE on every page. A useId follows the element tree's shape — each parent's child count and the child's index —
            so this {null} (compare-ux-1's old column slot) stays, and the two nulls below (three until website-content-v3's Resources column took the
            first) keep the country menu the SEVENTH child of .foot-links, as it was when the row held seven items. They render nothing. Removing them renumbers every page's ids. */}
        {null}
        <div className="foot-right">
          <div className="foot-links">
            {/* PRODUCT — Features at every width (the header shows it only from 820px); FAQ only where the country's /faq has a question
                (faq-4); Compare only where the country's comparison page is live, or for an admin (compare-ux-1). */}
            <div className="foot-group">
              <h2 className="foot-h">{t('columns.product')}</h2>
              <a href={featuresHref}>{t('features')}</a>
              <a href={`${landingHref}#pricing`}>{t('pricing')}</a>
              {faqHref && <a href={faqHref}>{t('faq')}</a>}
              {compareLink}
            </div>
            {/* RESOURCES — website-content-v3 (Dominic, 22 December 2026; docs/website-content-v3-report.md): the three solution pages, the product
                information page and the guides, each the visitor's OWN country's page (the menu's current country; none → the UK's). "Guides"
                is the pre-orders guide until a guides index page exists. Product information is here only — nowhere else in the footer.
                It takes the old first empty slot, so the country menu is still the seventh child of .foot-links (React's ids unchanged). */}
            <div className="foot-group" data-footer-resources="">
              <h2 className="foot-h">{t('columns.resources')}</h2>
              {/* website-features-1: "Loyalty cards" only when the caller says the page is offered in this country (lib/solution-pages.ts) */}
              {RESOURCES.filter(([page]) => page !== 'food-truck-loyalty-program' || loyaltyPage)
                .map(([page, key]) => <a key={key} href={resourceHref(country?.current.code, page)}>{t(key)}</a>)}
            </div>
            {/* COMPANY — the founder's page (about-page) and /contact, whose `?topic=` opens the form on General Enquiry. */}
            <div className="foot-group">
              <h2 className="foot-h">{t('columns.company')}</h2>
              <a href={ABOUT_PATH}>{t('about')}</a>
              <a href={contactHref('general')}>{t('contact')}</a>
            </div>
            {/* LEGAL — the documents in the page's language (legal-languages-1, lib/legal.ts legalPath). */}
            <div className="foot-group">
              <h2 className="foot-h">{t('columns.legal')}</h2>
              <a href={legalPath('privacy', { country: country?.current.code, locale })}>{t('privacy')}</a>
              <a href={legalPath('terms', { country: country?.current.code, locale })}>{t('terms')}</a>
            </div>
            {null}{null}
            {/* country-picker-1: the trigger — a pill (globe + code): centred under the bottom line on a phone, at its end from 721px. */}
            {country && <CountryMenu menu={country} />}
          </div>
          {/* 🔴 THE STORE BADGES — components/StoreBadges.tsx, the vendors' own artwork untouched (35.aq-11): Apple's first, each only where
              its app is in this country's store (store-badges-1), neither → nothing. Under the wordmark on a phone (one row) and from
              721px (grid-area: apps). `.foot-apps`' gap (1.25rem; .75rem on a phone) and the space above it keep Apple's clear space (a quarter of 40px = 10px). */}
          <StoreBadges className="foot-apps" linkClassName="foot-badge" countryCode={country?.current.code} locale={locale} apps={apps ?? { ios: false, android: false }} />
        </div>
      </div>
      <div className="foot-base">
        <span>{t('copyright', { year: copyrightYear() })}</span>
        <span className="vf">{t.rich('credit', { b: c => <b>{c}</b> })}</span>
      </div>
    </div>
  </footer>
  )
}
