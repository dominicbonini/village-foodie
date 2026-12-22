// app/(public)/(site)/product-information/page.tsx — seo-wording (22 December 2026, docs/seo-wording-report.md): THE PRODUCT
// INFORMATION PAGE, /<country>/product-information (served through app/(public)/[country]/product-information/page.tsx — the same
// module, not a copy, as /features and /faq). /product-information itself is the router: proxy.ts sends it to the visitor's country's
// page, exactly as /faq; on any other host it is a 404 (the brand gate below).
//
// WHAT IT SHOWS (Dominic's approved wording, section 3, checked against the code first — the report's §2 lists what changed):
//   • what HatchGrab is, the company (lib/company.ts) and the website;
//   • what it does — ONLY the features available in the country: an item whose plan feature no plan offered there has is left out;
//     one that only some offered plans have names them ("(Pro and Unlimited)"), from plan_features; delivery only where the country
//     offers it (settings.deliveryOffered); the apps, and printing (app-only), only where both app flags are on (country_settings);
//     WhatsApp only while WHATSAPP_LIVE;
//   • the country's prices — every plan offered there (lib/plan-offer.ts offerPlans: the SAME rows the pricing cards and /features
//     render), in its currency; the card-processing line only where trucks take online card payments; the trial line only while a
//     trial is offered;
//   • what it is not; the country's official pages (its FAQ only where that page has content, its comparison only while live);
//   • "Last updated": the latest of this page's words' date, the plan data and the country's settings (the sitemap's lastmod).
// NOTHING IS TYPED: no plan, price, fee, currency or country is written here. Every word is a `productInfo` message in the page's
// language. JSON-LD: the landing's graph (Organization HatchGrab Ltd, WebSite, SoftwareApplication with the Offers) — lib/software-app-ld.ts.
// Not linked from the landing or the footer (the brief): only from /features and /faq (components/public/ProductInfoLink.tsx).
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { isHatchGrabHost, hatchgrabShareCard } from '@/lib/brand'
import { MarketingFrame } from '@/components/landing/MarketingFrame'
import { resolveVisitorCountry, resolveBuiltAheadCountry, type VisitorCountry } from '@/lib/visitor-country'
import { marketingCountry, countryPageAlternates } from '@/lib/marketing-meta'
import { HATCHGRAB_ORIGIN, ROUTER_PATH, countryPagePath } from '@/lib/marketing-country'
import { getPlanCatalog } from '@/lib/plans-server'
import { localizePlans } from '@/lib/plan-names'
import { offerPlans, offerTrialMonths, type OfferPlan } from '@/lib/plan-offer'
import { planAllowsFeature, type PlanCatalog } from '@/lib/plans'
import type { Feature } from '@/lib/features'
import { planMoneyFormatOf, offersOnlineCardPayments, type CountrySettings } from '@/lib/country-settings-types'
import { formatAmount, formatWholeAmount, pctLabel } from '@/lib/money-format'
import { WHATSAPP_LIVE } from '@/lib/whatsapp-live'
import { COMPANY } from '@/lib/company'
import { regionNameIn } from '@/lib/region-name'
import { isEnglish } from '@/lib/i18n/locales'
import { comparisonFlagsOf, comparisonPath } from '@/lib/comparison-server'
import { faqHrefFor } from '@/lib/faq/public'
import { productInfoUpdatedAt } from '@/lib/sitemap-hatchgrab'
import { seoMeta } from '@/lib/seo-meta'
import { softwareGraph, ldJson } from '@/lib/software-app-ld'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/productInfo'
import { markMarketingRender } from '@/lib/marketing-render'
import '../landing/landing.css'
import './product-info.css'

export const dynamic = 'force-dynamic'

const PAGE = 'product-information' as const

type Props = { params?: Promise<{ country?: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

async function onHatchGrab(): Promise<boolean> {
  return isHatchGrabHost((await headers()).get('host') || '')
}

/** The page's country. At a country address (built ahead) nothing from the request is read — proxy.ts gates the host. */
async function visitorOf({ params, searchParams }: Props): Promise<VisitorCountry> {
  const segment = (await params)?.country
  if (segment === undefined && !(await onHatchGrab())) notFound()
  return segment !== undefined ? resolveBuiltAheadCountry(segment, PAGE) : resolveVisitorCountry((await searchParams)?.country)
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  markMarketingRender()
  const visitor = await visitorOf(props)
  const s = visitor.settings
  const at = visitor.countryPage && countryPageAlternates(PAGE, s.countryCode, visitor.countryPage.alternates)
  const canonical = at ? at.canonical : HATCHGRAB_ORIGIN + ROUTER_PATH[PAGE]
  const { title, description } = seoMeta('productInfo', s)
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

/** One "what it does" item: its words, the plan feature that gates it (none = every plan), and whether the country has it at all. */
interface DoesItem { key: string; feature?: Feature; available: boolean }

/** The items, in the approved order. `apps`: both app flags on in the country. */
function doesItems(s: CountrySettings, apps: boolean): DoesItem[] {
  return [
    { key: 'preorders', feature: 'advance_preordering', available: true },
    { key: 'collectionTimes', feature: 'time_slot_selection', available: true },
    { key: 'stock', feature: 'stock_countdown', available: true },
    { key: apps ? 'kitchenScreenApps' : 'kitchenScreenWeb', feature: 'walkup_orders', available: true },
    { key: 'schedulePage', available: true },
    { key: 'allergens', available: true },
    { key: 'mealDeals', feature: 'meal_deals', available: true },
    { key: 'privateEvents', feature: 'private_events', available: true },
    { key: 'delivery', feature: 'delivery', available: s.deliveryOffered === true },
    { key: 'ticketPrinting', feature: 'ticket_printing', available: apps },   // printing is in the apps only
    { key: 'whatsapp', feature: 'whatsapp_replies', available: WHATSAPP_LIVE },
    { key: 'socialGraphics', feature: 'schedule_graphics', available: true },
  ]
}

/** One plan's price line ("Pro: £29 a month, first £4,000 of online orders a month included, then 0.99%"), from its price row. */
function priceLine(p: OfferPlan, s: CountrySettings, t: ReturnType<typeof translatorFor<'productInfo'>>): string {
  const money = planMoneyFormatOf(s)
  const fee = pctLabel(p.feeBps / 100, { locale: s.locale })
  const monthly = p.monthlyMinor > 0 ? t('price.monthly', { price: formatAmount(p.monthlyMinor, money) }) : t('price.noMonthly')
  const terms = p.shape === 'noFee' ? t('price.noFee')
    : p.shape === 'included' && p.includedMinor !== null ? t('price.includedThen', { included: formatWholeAmount(p.includedMinor, money), fee })
    : t('price.fee', { fee })
  return t('price.line', { plan: p.plan.name, terms: t('price.join', { a: monthly, b: terms }) })
}

/** The item's words, with the plans that have it where not every offered plan does; null where none does. */
function itemText(item: DoesItem, catalog: PlanCatalog, plans: OfferPlan[], locale: string, t: ReturnType<typeof translatorFor<'productInfo'>>): string | null {
  if (!item.available) return null
  const text = t(`does.${item.key}` as never)
  if (!item.feature) return text
  const withIt = plans.filter(p => planAllowsFeature(catalog, p.plan.key, item.feature!))
  if (!withIt.length) return null
  if (withIt.length === plans.length) return text
  return t('withPlans', { item: text, plans: new Intl.ListFormat(locale, { type: 'conjunction' }).format(withIt.map(p => p.plan.name)) })
}

export default async function ProductInformationPage(props: Props) {
  markMarketingRender()
  const visitor = await visitorOf(props)
  const s = visitor.settings
  const t = translatorFor(s.locale, 'productInfo')
  const catalog = localizePlans(await getPlanCatalog(), s.locale)
  const plans = offerPlans(catalog, s.countryCode)
  const [flags, faqHref, updatedAt] = await Promise.all([comparisonFlagsOf(s.countryCode), faqHrefFor(s), productInfoUpdatedAt(s.countryCode, s.updatedAt)])
  const apps = flags.iosApp && flags.androidApp
  const comparison = flags.status === 'live' ? comparisonPath(s.countryCode, s.locale) : null
  const country = marketingCountry(s).name   // the full name, as the approved UK page has it: "Prices (United Kingdom)"
  const companyCountry = isEnglish(s.locale) ? 'United Kingdom' : (regionNameIn(s.locale, COMPANY.countryCode) ?? 'United Kingdom')
  const pageUrl = HATCHGRAB_ORIGIN + (countryPagePath(s.countryCode, PAGE) ?? ROUTER_PATH[PAGE])
  const does = doesItems(s, apps).map(i => itemText(i, catalog, plans, s.locale, t)).filter((x): x is string => !!x)
  const trial = offerTrialMonths(catalog) !== null
  const graph = softwareGraph({ visitor, catalog, apps: { ios: flags.iosApp, android: flags.androidApp }, offerUrl: `${pageUrl}#pricing` })
  const date = new Intl.DateTimeFormat(s.locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(updatedAt)
  const pages = [
    { href: countryPagePath(s.countryCode, 'features'), text: t('pages.features') },
    { href: faqHref ?? null, text: t('pages.faq') },
    { href: comparison, text: t('pages.comparison') },
  ].filter((p): p is { href: string; text: string } => !!p.href)

  return (
    <MarketingFrame visitor={visitor}>
      <section className="band features-page">
        <div className="wrap product-info">
          <h1>{t('h1')}</h1>
          <p className="lede">{t('intro')}</p>
          <dl>
            <dt>{t('company')}</dt><dd>{COMPANY.name}, {companyCountry}</dd>
            <dt>{t('website')}</dt><dd><a href={`${HATCHGRAB_ORIGIN}/`}>{HATCHGRAB_ORIGIN}</a></dd>
          </dl>

          <h2>{t('doesTitle')}</h2>
          <ul>{does.map(d => <li key={d}>{d}</li>)}</ul>

          <h2 id="pricing">{t('pricesTitle', { country })}</h2>
          <ul>
            {plans.map(p => <li key={p.plan.key}>{priceLine(p, s, t)}</li>)}
            <li>{t('walkUpFree')}</li>
            {offersOnlineCardPayments(s) && <li>{t('cardFees')}</li>}
            {trial && <li>{t('trial')}</li>}
          </ul>

          <h2>{t('notTitle')}</h2>
          <ul>
            <li>{t('notTill')}</li>
            <li>{t('notMarketplace')}</li>
          </ul>

          <h2>{t('pagesTitle')}</h2>
          <ul>{pages.map(p => <li key={p.href}><a href={p.href}>{p.text}</a></li>)}</ul>

          <p className="updated">{t('lastUpdated', { date })}</p>
        </div>
      </section>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(graph) }} />
    </MarketingFrame>
  )
}
