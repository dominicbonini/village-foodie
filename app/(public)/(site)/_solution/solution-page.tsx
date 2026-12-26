// app/(public)/(site)/_solution/solution-page.tsx — seo-wording-2 (22 December 2026, docs/seo-wording-2-report.md): THE SEARCH
// PAGES — /<country>/food-truck-pre-order-system, /<country>/food-truck-online-ordering, /<country>/food-truck-kitchen-display-system
// (lib/solution-pages.ts) and, since website-features-1 (26 December 2026), /<country>/food-truck-loyalty-program — only where an offered plan
// has loyalty (404 elsewhere). One module for all of them; each route file (app/(public)/(site)/<page>/page.tsx, and its country address
// app/(public)/[country]/<page>/page.tsx — the same module, not a copy) only names its page. `_solution` is a private folder: no route.
//
// WHAT EACH SHOWS (Dominic's final wording, section 5, checked against the code first — the report's §1 lists what changed): its heading,
// its sections, the pricing line, the Upload my menu demo (components/landing/DemoUpload.tsx DemoCta — the comparison page's own) and
// links to the other two pages with descriptive words. EVERY ITEM FROM DATA AND THE COUNTRY'S GATES, as the product information page:
//   • a plan feature no offered plan has → the item is left out; one only some offered plans have → "(Pro and Unlimited)" from
//     plan_features (lib/plans.ts planAllowsFeature);
//   • delivery only where the country offers it (settings.deliveryOffered); the apps — and printing, app-only — only where both app
//     flags are on (country_settings, comparisonFlagsOf);
//   • the pricing line from the country's plan rows (lib/plan-offer.ts offerPlans): "No monthly fee on <plan> (<fee> on online orders)."
//     for the plan with no monthly price; its card-processing sentence only where trucks take online card payments.
// NOTHING IS TYPED: no plan, price, fee, currency or country is written here. Every word is a `solutionPages` or `seo` message.
// Built ahead and kept like /faq and the product information page (the country route): no database read per request.
// JSON-LD: the landing's graph (Organization HatchGrab Ltd, WebSite, SoftwareApplication with the standard definition and the
// country's plans as Offers, priced on the product information page — lib/software-app-ld.ts). No rating, no review.
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { isHatchGrabHost, hatchgrabShareCard } from '@/lib/brand'
import { MarketingFrame } from '@/components/landing/MarketingFrame'
import { DemoCta } from '@/components/landing/DemoUpload'
import { resolveVisitorCountry, resolveBuiltAheadCountry, type VisitorCountry } from '@/lib/visitor-country'
import { marketingCountry, countryPageAlternates } from '@/lib/marketing-meta'
import { HATCHGRAB_ORIGIN, ROUTER_PATH, countryPagePath } from '@/lib/marketing-country'
import { getPlanCatalog } from '@/lib/plans-server'
import { localizePlans } from '@/lib/plan-names'
import { offerPlans, type OfferPlan } from '@/lib/plan-offer'
import { planAllowsFeature, type PlanCatalog } from '@/lib/plans'
import type { Feature } from '@/lib/features'
import { planMoneyFormatOf, offersOnlineCardPayments, type CountrySettings } from '@/lib/country-settings-types'
import { formatAmount, pctLabel } from '@/lib/money-format'
import { comparisonFlagsOf } from '@/lib/comparison-flags'
import { seoMeta } from '@/lib/seo-meta'
import { softwareGraph, ldJson } from '@/lib/software-app-ld'
import { SOLUTION_KEY, SOLUTION_FEATURE, solutionPageOffered, offeredSolutionPages, type SolutionPage } from '@/lib/solution-pages'
import { GUIDE_PAGES, GUIDE_KEY } from '@/lib/guides'   // website-content-v3
import '@/lib/i18n/catalog/guides'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/solutionPages'
import '@/lib/i18n/catalog/landingNav'
import { markMarketingRender } from '@/lib/marketing-render'
import '../landing/landing.css'
import '../product-information/product-info.css'

type Props = { params?: Promise<{ country?: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }
type T = ReturnType<typeof translatorFor<'solutionPages'>>

/** The page's country. At a country address (built ahead) nothing from the request is read — proxy.ts gates the host. */
async function visitorOf(page: SolutionPage, { params, searchParams }: Props): Promise<VisitorCountry> {
  const segment = (await params)?.country
  if (segment === undefined && !isHatchGrabHost((await headers()).get('host') || '')) notFound()
  return segment !== undefined ? resolveBuiltAheadCountry(segment, page) : resolveVisitorCountry((await searchParams)?.country)
}

const listOf = (names: string[], locale: string) => new Intl.ListFormat(locale, { type: 'conjunction' }).format(names)
const plansWith = (catalog: PlanCatalog, plans: OfferPlan[], f: Feature) => plans.filter(p => planAllowsFeature(catalog, p.plan.key, f))

/** An item gated by a plan feature: its words, "(Pro and Unlimited)" where only some offered plans have it, null where none does. */
function gated(text: string, f: Feature | null, catalog: PlanCatalog, plans: OfferPlan[], locale: string, t: T): string | null {
  if (!f) return text
  const withIt = plansWith(catalog, plans, f)
  if (!withIt.length) return null
  return withIt.length === plans.length ? text : t('withPlans', { item: text, plans: listOf(withIt.map(p => p.plan.name), locale) })
}

/** website-features-1: whether a page's existence depends on a plan feature (lib/solution-pages.ts SOLUTION_FEATURE). */
const SOLUTION_FEATURE_PAGE = (page: SolutionPage) => !!SOLUTION_FEATURE[page]

/** One page's sections: [heading, items, ordered?]. */
type Section = { title: string; items: string[]; ordered?: boolean }

function sectionsOf(page: SolutionPage, s: CountrySettings, apps: boolean, catalog: PlanCatalog, plans: OfferPlan[], t: T): Section[] {
  const L = s.locale
  const keep = (xs: (string | null)[]) => xs.filter((x): x is string => !!x)
  const qr = (prefix: 'onlineOrdering.share') => {
    const branded = plansWith(catalog, plans, 'branded_qr_code')
    if (!branded.length) return t(`${prefix}.qrPlain`)
    if (branded.length === plans.length) return t(`${prefix}.qrAll`)
    return t(`${prefix}.qrBranded`, { plans: listOf(branded.map(p => p.plan.name), L) })
  }
  switch (page) {
    case 'food-truck-pre-order-system':
      return [
        { title: t('preOrder.howTitle'), ordered: true, items: [t('preOrder.how.share'), t('preOrder.how.choose'), t('preOrder.how.screen'), t('preOrder.how.collect')] },
        { title: t('preOrder.controlTitle'), items: keep([
          gated(t('preOrder.control.capacity'), 'smart_batch_pacing', catalog, plans, L, t),
          gated(t('preOrder.control.spacing'), 'time_slot_selection', catalog, plans, L, t),
          gated(t('preOrder.control.stock'), 'stock_countdown', catalog, plans, L, t),
          gated(t('preOrder.control.events'), 'advance_preordering', catalog, plans, L, t),
        ]) },
      ]
    case 'food-truck-online-ordering': {
      const delivery = s.deliveryOffered === true ? plansWith(catalog, plans, 'delivery') : []
      return [
        { title: t('onlineOrdering.pageTitle'), items: keep([
          t('onlineOrdering.page.menu'), t('onlineOrdering.page.allergens'),
          gated(t('onlineOrdering.page.deals'), 'meal_deals', catalog, plans, L, t),
          gated(t('onlineOrdering.page.times'), 'time_slot_selection', catalog, plans, L, t),
          delivery.length === 0 ? null : delivery.length === plans.length ? t('onlineOrdering.page.deliveryAll')
            : t('onlineOrdering.page.delivery', { plans: listOf(delivery.map(p => p.plan.name), L) }),
        ]) },
        { title: t('onlineOrdering.shareTitle'), items: [t('onlineOrdering.share.social'), t('onlineOrdering.share.website'), qr('onlineOrdering.share'), t('onlineOrdering.share.schedule')] },
        { title: t('onlineOrdering.builtTitle'), items: keep([
          t('onlineOrdering.built.events'),
          gated(t('onlineOrdering.built.private'), 'private_events', catalog, plans, L, t),
          gated(t('onlineOrdering.built.oneScreen'), 'walkup_orders', catalog, plans, L, t),
          t('onlineOrdering.built.suits'),
        ]) },
      ]
    }
    case 'food-truck-kitchen-display-system':
      return [
        { title: t('kds.screenTitle'), items: [t('kds.screen.together'), t('kds.screen.waiting'), t('kds.screen.ready')] },
        { title: t('kds.busyTitle'), items: keep([
          gated(t('kds.busy.walkUp'), 'walkup_orders', catalog, plans, L, t),
          apps ? gated(t('kds.busy.printing'), 'ticket_printing', catalog, plans, L, t) : null,   // printing is in the apps only
          gated(t(apps ? 'kds.busy.offlineApps' : 'kds.busy.offlineWeb'), 'offline_protection', catalog, plans, L, t),
          t('kds.busy.terminal'),
        ]) },
      ]
    // website-features-1 (Dominic's wording, 26 December 2026): the page exists only where an offered plan has loyalty (the caller 404s
    // elsewhere), so every item is the feature's own; the walk-up step needs walk-up orders, the kitchen-screen item the kitchen screen.
    case 'food-truck-loyalty-program':
      return [
        { title: t('loyalty.howTitle'), ordered: true, items: keep([t('loyalty.how.switchOn'), t('loyalty.how.order'), t('loyalty.how.full'),
          gated(t('loyalty.how.walkUp'), 'walkup_orders', catalog, plans, L, t)]) },
        { title: t('loyalty.controlTitle'), items: [t('loyalty.control.stamps'), t('loyalty.control.reward'), t('loyalty.control.lasts'), t('loyalty.control.logo')] },
        { title: t('loyalty.builtTitle'), items: keep([t('loyalty.built.automatic'), t('loyalty.built.everywhere'),
          t('loyalty.built.kitchen'), t('loyalty.built.dashboard')]) },
      ]
  }
}

/** "No monthly fee on Pay as you go (0.99% on online orders). Card processing fees apply to online orders." — from the plan rows. */
function pricingLine(s: CountrySettings, plans: OfferPlan[], t: T): string | null {
  const free = plans.find(p => p.monthlyMinor === 0 && p.shape !== 'noFee')
  const cheapest = [...plans].sort((a, b) => a.monthlyMinor - b.monthlyMinor)[0]
  const first = free ? t('pricing.noMonthly', { plan: free.plan.name, fee: pctLabel(free.feeBps / 100, { locale: s.locale }) })
    : cheapest ? t('pricing.from', { plan: cheapest.plan.name, price: formatAmount(cheapest.monthlyMinor, planMoneyFormatOf(s)) })
    : null
  if (!first) return null
  return offersOnlineCardPayments(s) ? `${first} ${t('pricing.cardFees')}` : first
}

/** The module for one page: its <head> and its body. */
export function solutionPage(page: SolutionPage) {
  const key = SOLUTION_KEY[page]

  async function generateMetadata(props: Props): Promise<Metadata> {
    markMarketingRender()
    const visitor = await visitorOf(page, props)
    const s = visitor.settings
    const flags = await comparisonFlagsOf(s.countryCode)
    // website-features-1: a page that needs a plan feature (the loyalty page) — 404 where no offered plan has it, and its hreflang set
    // names only the countries where it exists
    const catalog = SOLUTION_FEATURE_PAGE(page) ? await getPlanCatalog() : null
    if (catalog && !solutionPageOffered(page, catalog, s.countryCode)) notFound()
    const alternates = visitor.countryPage ? (catalog ? visitor.countryPage.alternates.filter(a => solutionPageOffered(page, catalog, a.code)) : visitor.countryPage.alternates) : null
    const at = visitor.countryPage && countryPageAlternates(page, s.countryCode, alternates ?? [])
    const canonical = at ? at.canonical : HATCHGRAB_ORIGIN + ROUTER_PATH[page]
    const { title, description } = seoMeta(key, s, { apps: flags.iosApp && flags.androidApp })
    return {
      title: { absolute: title },
      description,
      robots: { index: true, follow: true },
      alternates: at ? { canonical: at.canonical, languages: at.languages } : { canonical },
      openGraph: {
        type: 'website', siteName: 'HatchGrab', url: canonical, title, description,
        images: [{ ...hatchgrabShareCard(), alt: 'HatchGrab' }], locale: marketingCountry(s).ogLocale,
      },
      twitter: { card: 'summary_large_image', title, description, images: [hatchgrabShareCard().url] },
    }
  }

  async function Page(props: Props) {
    markMarketingRender()
    const visitor = await visitorOf(page, props)
    const s = visitor.settings
    const t = translatorFor(s.locale, 'solutionPages')
    const catalog = localizePlans(await getPlanCatalog(), s.locale)
    if (!solutionPageOffered(page, catalog, s.countryCode)) notFound()   // website-features-1: the loyalty page, where no offered plan has loyalty
    const plans = offerPlans(catalog, s.countryCode)
    const flags = await comparisonFlagsOf(s.countryCode)
    const apps = flags.iosApp && flags.androidApp
    // website-features-1: the loyalty page's intro, then the plans that have loyalty where not every offered plan does — "(Pro and Unlimited)"
    const intro = page === 'food-truck-kitchen-display-system' ? t(apps ? 'kds.introApps' : 'kds.introWeb')
      : page === 'food-truck-loyalty-program' ? gated(t('loyalty.intro'), 'loyalty', catalog, plans, s.locale, t) ?? t('loyalty.intro')
      : t(`${key as 'preOrder' | 'onlineOrdering'}.intro`)
    const sections = sectionsOf(page, s, apps, catalog, plans, t)
    const pricing = pricingLine(s, plans, t)
    // website-features-1: the other pages this country has (the loyalty page only where it exists — "loyalty cards")
    const others = offeredSolutionPages(catalog, s.countryCode).filter(p => p !== page).map(p => ({ href: countryPagePath(s.countryCode, p), text: t(`links.${SOLUTION_KEY[p]}`) }))
      .filter((l): l is { href: string; text: string } => !!l.href)
    // website-content-v3 (22 December 2026): + the guide, after the other two pages (its own link words, guides.<key>.linkText).
    const guideT = translatorFor(s.locale, 'guides')
    for (const g of GUIDE_PAGES) { const href = countryPagePath(s.countryCode, g); if (href) others.push({ href, text: guideT(`${GUIDE_KEY[g]}.linkText`) }) }
    const infoPath = countryPagePath(s.countryCode, 'product-information') ?? ROUTER_PATH['product-information']
    const graph = softwareGraph({ visitor, catalog, apps: { ios: flags.iosApp, android: flags.androidApp }, offerUrl: `${HATCHGRAB_ORIGIN}${infoPath}#pricing` })

    return (
      <MarketingFrame visitor={visitor}>
        <section className="band features-page">
          <div className="wrap product-info solution-page">
            <h1>{t(`names.${key}`)}</h1>
            <p className="lede">{intro}</p>
            {sections.map(sec => (
              <div key={sec.title}>
                <h2>{sec.title}</h2>
                {sec.ordered
                  ? <ol>{sec.items.map(i => <li key={i}>{i}</li>)}</ol>
                  : <ul>{sec.items.map(i => <li key={i}>{i}</li>)}</ul>}
              </div>
            ))}
            {/* page-tweaks-1 (24 December 2026, Dominic's approved mockup; docs/page-tweaks-1-report.md): the pricing line, the upload line and the
                Upload my menu button together in one light box (product-info.css .solution-close) — the same three elements and words, in the
                same order; the links to the other pages stay after it. */}
            <div className="solution-close" data-solution-close="">
              {pricing && <p className="solution-pricing">{pricing}</p>}
              {/* website-features-1: the loyalty page has no upload line of its own (the brief gives none) — the pricing line and the button */}
              {key !== 'loyalty' && <p className="solution-cta">{t(`${key}.cta`)}</p>}
              <p><DemoCta className="btn btn-primary">{translatorFor(s.locale, 'landingNav')('cta')}</DemoCta></p>
            </div>
            <ul className="solution-links">{others.map(l => <li key={l.href}><a href={l.href}>{l.text}</a></li>)}</ul>
          </div>
        </section>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(graph) }} />
      </MarketingFrame>
    )
  }

  return { Page, generateMetadata }
}
