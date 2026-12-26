// components/public/landing/landing-sections.ts — landing-preview-1 (8 December 2026, docs/landing-preview-1-report.md)
// THE LANDING'S SECTIONS, IN ORDER — one list the redesign is assembled from, section by section.
// Each entry: an id (used in /dev/landing-preview's ?s=), a label (the preview toolbar's), and its variants:
//   current — the live landing's section (today: dev-only copies, ./landing-current-sections.tsx, until the live page is built from here);
//   new     — the redesign's section (./landing-new-sections.tsx).
// THE ORDER IS DOMINIC'S PAGE ORDER OF 9 DECEMBER 2026 (landing-page-2), with "And there's more built in" placed after What it does
// (landing-page-7, same day): hero (the new header + hero), the four-icon feature strip, ordering ("Make ordering simple"), What it does,
// more built in, Getting going, the chalkboard ("See your menu live"), the testimonial, pricing, the closing panel, the footer. Each
// entry's default variant is `new` where there is one (the hero's written out). A new section arrives by adding a `new` variant to its
// entry, or a new entry with only `new`.
// 🔴 release-17 (16 December 2026, docs/release-17-report.md): THIS LIST IS THE LIVE LANDING. Its defaults (every section `new`, none
// hidden) are what every country address renders (./landing-page.tsx LIVE_ARRANGEMENT); /dev/landing-preview starts from the same
// defaults and can still try `current` / `hidden` per section. Changing a default here changes the live page.
import { createElement, Fragment, type ComponentType } from 'react'
import type { LandingContext } from './landing-current-sections'
import { HeroSection, DoesSection, StepsSection, TestimonialSection, PricingBlock, FinalSection } from './landing-current-sections'
import { ChalkboardNew, WhatItDoesNew } from './landing-new-sections'
import { LandingHeader } from './LandingHeader'
import { LocationBanner } from './LocationBanner'   // demo-email, Part 5
import { HeroOrderDemo, heroTimeOf } from './HeroOrderDemo'
import { FeatureStrip } from './FeatureStrip'
import { OrderingSection } from './OrderingSection'
import { GettingGoing } from './GettingGoing'
import { LandingPricing } from './LandingPricing'
import { ClosingPanel } from './ClosingPanel'
import { TestimonialNew, testimonialWordsFor } from './TestimonialNew'
import { LandingFooter as NewLandingFooter } from './LandingFooter'
import { comparisonFooter } from '@/lib/comparison-server'
import { appsOf } from '@/lib/comparison-flags'
import { isRtlLang } from '@/lib/public-script'
import { landingHeaderWordsFor } from './LandingHeader'
import { landingHeaderCopyFor } from './landing-header-copy'
import { heroWordsFor } from './HeroOrderDemo'
import { heroCopyFor } from './hero-copy'
import { landingSampleFor } from './sample-data'
import { moneyFormatOf } from '@/lib/country-settings-types'
import { featureStripCopyFor } from './FeatureStrip'
import { orderingCopyFor } from './ordering-copy'
import { gettingGoingWordsFor } from './GettingGoing'
import { closingCopyFor } from './closing-copy'
import { closingWordsFor } from './ClosingPanel'
import { pseudoCopy } from './pseudo-locale'
import { MoreBuiltIn, moreBuiltInWordsFor } from './MoreBuiltIn'
import { moreBuiltInCopyFor } from './more-built-in-copy'
import { SAGE_COUNTRIES } from '@/lib/accounting/offer'   // website-features-1
import { accountingConnectionShown } from '@/lib/accounting/connection-shown'   // website-features-1
import { pseudoHero } from './dev-pseudo'

/** landing-page-2: /dev/landing-preview's ?pseudo=1 — the preview passes `pseudo` in the context; the NEW sections' wrappers then hand
 *  their components pseudo-localised words (dev only; the live sections and the pricing data's words are left as they are). */
const isPseudo = (ctx: LandingContext) => !!(ctx as LandingContext & { pseudo?: boolean }).pseudo
const ps = <T,>(ctx: LandingContext, v: T): T => (isPseudo(ctx) ? pseudoCopy(v) : v)
import { faqHrefFor } from '@/lib/faq/public'
import { solutionPageOffered } from '@/lib/solution-pages'   // website-features-1
import { contactHref } from '@/lib/contact-topics'
// site-look-1: the preview's new header and footer switch the marketing pages' dev "new look" on (SiteLookAutoOn.tsx)
import { SiteLookAutoOn } from './SiteLookAutoOn'

export type LandingSectionComponent = ComponentType<{ ctx: LandingContext }>
export type LandingVariant = 'current' | 'new'

export interface LandingSectionEntry {
  id: string
  label: string
  variants: { current?: LandingSectionComponent; new?: LandingSectionComponent }
  /** The toolbar's name for the `new` variant, where "new" alone would not say what it swaps in (landing-hero-1). */
  newLabel?: string
  /** The variant shown by default, where it should not follow "new wherever there is one" (landing-hero-1; the new header + hero is
   *  now the default too, written out). */
  defaultVariant?: LandingVariant
}

/** landing-hero-1 (8 Dec 2026): the hero entry's `new` variant — the NEW HEADER (LandingHeader) and the ANIMATED HERO (HeroOrderDemo)
 *  together, in place of the live header and hero (/dev/landing-preview hides the live header while it is chosen). The country's words,
 *  free months and addresses, as the live header: Features → its /features, Pricing → #pricing, Help → its FAQ page (else /contact),
 *  Log in → /login. English copy where there is no key yet (hero-copy.ts, landing-header-copy.ts). landing-hero-3: the drawing's times in
 *  the country's own format (heroTimeOf — formatSlot's settings from the country row already read). */
const HeroNew = (async ({ ctx }: { ctx: LandingContext }) => {
  const locale = ctx.s.locale, dir = isRtlLang(locale) ? 'rtl' : 'ltr'
  const hrefs = { home: '#', features: ctx.visitor.paths.features, pricing: '#pricing', help: (await faqHrefFor(ctx.s)) ?? contactHref('general'), login: '/login' }
  const pseudo = isPseudo(ctx)
  // landing-local-1: the page country's sample prices (its currency and price level) and customers' names — ./sample-data.ts
  const heroCopy = heroCopyFor(locale, landingSampleFor(ctx.s.countryCode, locale, moneyFormatOf(ctx.s)))
  return createElement(Fragment, null,
    // demo-email (23 December 2026, Part 5): the location strip above the header — in the header's own slot (a nested fragment), so the
    // hero's and every later element's position (and React id) is unchanged.
    createElement(Fragment, null,
      createElement(LocationBanner, { visitor: ctx.visitor, locale }),
      createElement(LandingHeader, { locale, dir, hrefs, words: ps(ctx, landingHeaderWordsFor(locale)), copy: ps(ctx, landingHeaderCopyFor(locale)) })),
    createElement(SiteLookAutoOn),
    createElement(HeroOrderDemo, { locale, dir, trialMonths: ctx.trialMonths, time: heroTimeOf(ctx.s),
      words: ps(ctx, heroWordsFor(locale, ctx.trialMonths)), copy: pseudo ? pseudoHero(heroCopy) : heroCopy }))
}) as unknown as LandingSectionComponent

/** landing-ordering-1 (9 Dec 2026): the two sections directly below the hero in the designer's final design — the four-icon feature strip
 *  and the ordering section with its photo ("Built for food trucks, not restaurants." since Dominic's swap; the "Explore how online
 *  ordering works →" link moved to What it does, → the country's /features page). The live landing has neither, so each offers new /
 *  hidden only. */
const StripNew = (({ ctx }: { ctx: LandingContext }) => {
  const locale = ctx.s.locale   // landing-page-13: the same four items in every country (landing-page-12's payments variant removed)
  return createElement(FeatureStrip, { locale, dir: isRtlLang(locale) ? 'rtl' : 'ltr', copy: ps(ctx, featureStripCopyFor(locale)) })
}) as LandingSectionComponent
const OrderingNew = (({ ctx }: { ctx: LandingContext }) => {
  const locale = ctx.s.locale
  return createElement(OrderingSection, { locale, dir: isRtlLang(locale) ? 'rtl' : 'ltr', copy: ps(ctx, orderingCopyFor(locale)) })
}) as LandingSectionComponent

/** landing-page-2 (9 Dec 2026): the new "Getting going" (the live How-it-works keys), pricing (the live plan data, the design's cards) and
 *  closing panel (in place of "Want to see how easy setup is?"). Each has a live equivalent, so each offers current / new / hidden. */
const dirOfLocale = (locale: string) => (isRtlLang(locale) ? 'rtl' : 'ltr') as 'ltr' | 'rtl'
const StepsNew = (({ ctx }: { ctx: LandingContext }) => createElement(GettingGoing, { locale: ctx.s.locale, dir: dirOfLocale(ctx.s.locale), words: ps(ctx, gettingGoingWordsFor(ctx.s.locale)) })) as LandingSectionComponent
const PricingNew = (async ({ ctx }: { ctx: LandingContext }) => createElement(LandingPricing, {
  locale: ctx.s.locale, dir: dirOfLocale(ctx.s.locale), catalog: ctx.catalog, settings: ctx.s, featuresHref: ctx.visitor.paths.features, compareHref: ctx.visitor.paths.compare,
  connection: await accountingConnectionShown(),   // website-features-1: Pro's "Xero & QuickBooks connection" only while it is switched on
  // landing-page-11 (Dominic, 10 Dec 2026): pricing is always the landing's cream (its own stylesheet) — the `cream` switch is gone
})) as unknown as LandingSectionComponent
const ClosingNew = (({ ctx }: { ctx: LandingContext }) => createElement(ClosingPanel, {
  locale: ctx.s.locale, dir: dirOfLocale(ctx.s.locale), trialMonths: ctx.trialMonths, copy: ps(ctx, closingCopyFor(ctx.s.locale)), words: ps(ctx, closingWordsFor(ctx.s.locale, ctx.trialMonths)),
})) as LandingSectionComponent

/** landing-page-7 (9 Dec 2026): "And there's more built in" — eight small feature cards, a coming-soon line and "Explore all features →"
 *  (the country's /features page, as the header's Features link). The live landing has no such section, so it offers new / hidden only. */
// ?pseudo=1 lengthens the words but not the icon names (keys, not words)
// website-features-1: card 7 names Sage only where its files are offered (lib/accounting/offer.ts SAGE_COUNTRIES) and says "sent" only while the
// Xero / QuickBooks connection is switched on (lib/accounting/connection-shown.ts — accounting-1's own check).
const pseudoMore = (ctx: LandingContext, connection: boolean) => {
  const words = moreBuiltInCopyFor(ctx.s.locale, { sage: SAGE_COUNTRIES.includes(ctx.s.countryCode), connection }), c = ps(ctx, words)
  return c === words ? c : { ...c, cards: c.cards.map((x, i) => ({ ...x, icon: words.cards[i].icon })) }
}
const MoreNew = (async ({ ctx }: { ctx: LandingContext }) => createElement(MoreBuiltIn, {
  locale: ctx.s.locale, dir: dirOfLocale(ctx.s.locale), href: ctx.visitor.paths.features, copy: pseudoMore(ctx, await accountingConnectionShown()), words: ps(ctx, moreBuiltInWordsFor(ctx.s.locale)),
})) as unknown as LandingSectionComponent

/** landing-page-3 (9 Dec 2026): the new testimonial. landing-i18n-1 (9 Dec 2026): shown in EVERY country on the new landing (its words are
 *  the live landing.testimonial keys, translated in every language; "Pizzeria Gusto" and the names stay). The live landing — and the
 *  `current` variant here (./landing-current-sections.tsx, ctx.showTestimonial) — stays GB-only. */
const TestimonialNewSection = (({ ctx }: { ctx: LandingContext }) =>
  createElement(TestimonialNew, { locale: ctx.s.locale, dir: dirOfLocale(ctx.s.locale), words: ps(ctx, testimonialWordsFor(ctx.s.locale)) })
) as LandingSectionComponent

/** landing-page-4 (9 Dec 2026): the footer row. `current` is the live footer, which the page's frame (MarketingFrame) always draws — so it
 *  renders nothing here; /dev/landing-preview hides the frame's footer when the row is `new` or `hidden`. `new` is the new landing's
 *  footer (the live one's copy with the phone layout and the landing-orange logo), fed exactly as the frame feeds the live one. */
const FooterCurrent = (() => null) as LandingSectionComponent
const FooterNew = (async ({ ctx }: { ctx: LandingContext }) => {
  const s = ctx.s
  // (the footer's props parameter is optional, which createElement's overloads cannot match — hence the typed cast)
  const Footer = NewLandingFooter as (p: NonNullable<Parameters<typeof NewLandingFooter>[0]>) => ReturnType<typeof NewLandingFooter>
  return createElement(Fragment, null, createElement(Footer, {
    featuresHref: ctx.visitor.paths.features, country: ctx.visitor.menu, locale: s.locale,
    comparison: await comparisonFooter(s.countryCode, s.locale), apps: await appsOf(s.countryCode), faqHref: (await faqHrefFor(s)) ?? undefined,
    loyaltyPage: solutionPageOffered('food-truck-loyalty-program', ctx.catalog, s.countryCode),   // website-features-1
  }), createElement(SiteLookAutoOn))
}) as unknown as LandingSectionComponent

export const LANDING_SECTIONS: readonly LandingSectionEntry[] = [
  // Dominic, 8 Dec 2026: "New header + hero" is the preview's DEFAULT ("current" shows the live header and hero)
  { id: 'hero', label: 'Hero (with the trust strip)', variants: { current: HeroSection, new: HeroNew }, newLabel: 'New header + hero', defaultVariant: 'new' },
  // Dominic, 9 Dec 2026 (landing-page-2) — the page order: hero (with the feature strip under it), ordering ("Order ahead, collect with
  // ease"), What it does, Getting going, the 60-second conversion, the testimonial, pricing, the closing panel. (The live landing has no
  // FAQ section to place.)
  { id: 'strip', label: 'Feature strip (four icons)', variants: { new: StripNew } },
  { id: 'ordering', label: 'Make ordering simple', variants: { new: OrderingNew } },
  { id: 'does', label: 'What it does', variants: { current: DoesSection, new: WhatItDoesNew } },
  // landing-page-7 (Dominic, 9 Dec 2026): directly after the feature cards, before Getting going — a white band between the cream and the navy
  { id: 'more', label: 'And there’s more built in', variants: { new: MoreNew } },
  { id: 'steps', label: 'How it works / Getting going', variants: { current: StepsSection, new: StepsNew }, newLabel: 'Getting going (navy band)' },
  { id: 'chalkboard', label: 'Chalkboard → online menu', variants: { new: ChalkboardNew } },
  { id: 'testimonial', label: 'Testimonial', variants: { current: TestimonialSection, new: TestimonialNewSection }, newLabel: 'Testimonial (white band)' },
  { id: 'pricing', label: 'Pricing', variants: { current: PricingBlock, new: PricingNew }, newLabel: 'Pricing (new cards)' },
  { id: 'final', label: 'Final call to action', variants: { current: FinalSection, new: ClosingNew }, newLabel: 'Closing panel' },
  { id: 'footer', label: 'Footer', variants: { current: FooterCurrent, new: FooterNew }, newLabel: 'Footer (phone layout)' },
]

/** The variant a section shows by default: the new one where there is one. */
export const defaultVariantOf = (e: LandingSectionEntry): LandingVariant => e.defaultVariant ?? (e.variants.new ? 'new' : 'current')
