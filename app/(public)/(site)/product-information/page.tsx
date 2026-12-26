// app/(public)/(site)/product-information/page.tsx — seo-wording (22 December 2026, docs/seo-wording-report.md): THE PRODUCT
// INFORMATION PAGE, /<country>/product-information (served through app/(public)/[country]/product-information/page.tsx — the same
// module, not a copy, as /features and /faq). /product-information itself is the router: proxy.ts sends it to the visitor's country's
// page, exactly as /faq; on any other host it is a 404 (the brand gate below).
//
// WHAT IT SHOWS (seo-wording-2, 22 December 2026: Dominic's final wording, section 4 — restructured; the report's §1 lists the wording
// the fact check changed):
//   • the standard definition (seo.appDescription — the SoftwareApplication's description too), the company and the website;
//   • who it is for, best for / not for;
//   • what customers can do — "order and pay online" only where trucks take online card payments;
//   • what the truck can do — ONLY what the country has: an item whose plan feature no offered plan has is left out; one that only some
//     offered plans have names them ("(Pro and Unlimited)"), from plan_features; delivery only where the country offers it
//     (settings.deliveryOffered); the apps, and printing (app-only), only where both app flags are on; WhatsApp only while WHATSAPP_LIVE;
//   • the country's prices — every plan offered there (lib/plan-offer.ts offerPlans: the SAME rows the pricing cards and /features
//     render), in its currency; the card-processing line only where trucks take online card payments; the trial line only while a
//     trial is offered; "which plan is cheapest", solved from those rows (cheapestBands, rounded to easy numbers);
//   • what it is not; the country's official pages (its FAQ only where that page has content, its comparison only while live, and
//     the three search pages — lib/solution-pages.ts);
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
import { offerPlans, offerTrialMonths, cheapestBands, type OfferPlan } from '@/lib/plan-offer'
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
import { seoMeta, appDescriptionOf } from '@/lib/seo-meta'
import { SOLUTION_KEY, offeredSolutionPages } from '@/lib/solution-pages'   // seo-wording-2: the search pages in "Official pages" (website-features-1: the ones the country has)
import { GUIDE_PAGES, GUIDE_KEY } from '@/lib/guides'   // website-content-v3: the guide in "Official pages"
import '@/lib/i18n/catalog/guides'
import '@/lib/i18n/catalog/solutionPages'
import { softwareGraph, ldJson } from '@/lib/software-app-ld'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/productInfo'
// website-features-1: the new features' lines — the features table's own words (planFeatures.row.*.name, featuresPage.detail.*)
import '@/lib/i18n/catalog/planFeatures'
import '@/lib/i18n/catalog/featuresPage'
import { SAGE_COUNTRIES } from '@/lib/accounting/offer'
import { accountingConnectionShown } from '@/lib/accounting/connection-shown'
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

/** One list item: its words, the plan feature that gates it (none = every plan), and whether the country has it at all. */
interface GatedItem { key: string; feature?: Feature; available: boolean }

/** seo-wording-2: "What the truck can do", in the approved order. `apps`: both app flags on in the country. The QR code and the
 *  WhatsApp/graphics items are built separately (qrItem, chatItems) — their words depend on which plans have what. */
function truckItems(s: CountrySettings, apps: boolean): GatedItem[] {
  return [
    { key: apps ? 'kitchenScreenApps' : 'kitchenScreenWeb', feature: 'walkup_orders', available: true },
    { key: 'capacity', feature: 'smart_batch_pacing', available: true },
    { key: 'stock', feature: 'stock_countdown', available: true },
    { key: 'schedule', available: true },
    { key: 'mealDeals', feature: 'meal_deals', available: true },
    { key: 'privateEvents', feature: 'private_events', available: true },
    { key: apps ? 'offlineApps' : 'offlineWeb', feature: 'offline_protection', available: true },
  ]
}
/** …and after the QR code: delivery (only where the country offers it), printing (the apps only). */
function truckItemsAfterQr(s: CountrySettings, apps: boolean): GatedItem[] {
  return [
    { key: 'delivery', feature: 'delivery', available: s.deliveryOffered === true },
    { key: 'printing', feature: 'ticket_printing', available: apps },   // printing is in the apps only
  ]
}

type T = ReturnType<typeof translatorFor<'productInfo'>>
const listOf = (names: string[], locale: string) => new Intl.ListFormat(locale, { type: 'conjunction' }).format(names)
/** The offered plans that have a feature. */
const plansWith = (catalog: PlanCatalog, plans: OfferPlan[], f: Feature) => plans.filter(p => planAllowsFeature(catalog, p.plan.key, f))

/** One plan's price line ("Pro: £29 a month, first £4,000 of online orders a month included, then 0.99%"), from its price row. */
function priceLine(p: OfferPlan, s: CountrySettings, t: T): string {
  const money = planMoneyFormatOf(s)
  const fee = pctLabel(p.feeBps / 100, { locale: s.locale })
  const monthly = p.monthlyMinor > 0 ? t('price.monthly', { price: formatAmount(p.monthlyMinor, money) }) : t('price.noMonthly')
  const terms = p.shape === 'noFee' ? t('price.noFee')
    : p.shape === 'included' && p.includedMinor !== null ? t('price.includedThen', { included: formatWholeAmount(p.includedMinor, money), fee })
    : t('price.fee', { fee })
  return t('price.line', { plan: p.plan.name, terms: t('price.join', { a: monthly, b: terms }) })
}

/** An item's words, with the plans that have it where not every offered plan does; null where none does (or the country lacks it). */
function gatedText(item: GatedItem, catalog: PlanCatalog, plans: OfferPlan[], locale: string, t: T, group: 'truck'): string | null {
  if (!item.available) return null
  const text = t(`${group}.${item.key}` as never)
  if (!item.feature) return text
  const withIt = plansWith(catalog, plans, item.feature)
  if (!withIt.length) return null
  if (withIt.length === plans.length) return text
  return t('withPlans', { item: text, plans: listOf(withIt.map(p => p.plan.name), locale) })
}

/** "Use a plain QR code on every plan, or a branded QR code on Pro and Unlimited" — the plans from plan_features (branded_qr_code). */
function qrItem(catalog: PlanCatalog, plans: OfferPlan[], locale: string, t: T): string {
  const branded = plansWith(catalog, plans, 'branded_qr_code')
  if (!branded.length) return t('truck.qrPlain')
  if (branded.length === plans.length) return t('truck.qrAll')
  return t('truck.qrBranded', { plans: listOf(branded.map(p => p.plan.name), locale) })
}

/** WhatsApp auto-replies and the schedule graphics: one item when both are available on the same plans (the approved line), else each
 *  on its own. WhatsApp only while WHATSAPP_LIVE. */
function chatItems(catalog: PlanCatalog, plans: OfferPlan[], locale: string, t: T): string[] {
  const label = (key: string, withIt: OfferPlan[]) => withIt.length === plans.length ? t(`truck.${key}` as never)
    : t('withPlans', { item: t(`truck.${key}` as never), plans: listOf(withIt.map(p => p.plan.name), locale) })
  const wa = WHATSAPP_LIVE ? plansWith(catalog, plans, 'whatsapp_replies') : []
  const gr = plansWith(catalog, plans, 'schedule_graphics')
  const same = wa.length > 0 && gr.length > 0 && wa.map(p => p.plan.key).join() === gr.map(p => p.plan.key).join()
  if (same) return [label('whatsappGraphics', wa)]
  return [...(wa.length ? [label('whatsapp', wa)] : []), ...(gr.length ? [label('graphics', gr)] : [])]
}

/** website-features-1 (26 December 2026): loyalty cards, Google review requests, sales forecasts, the accounting files (Sage only in
 *  SAGE_COUNTRIES) and — only while it is switched on — the Xero & QuickBooks connection, each in the FEATURES TABLE's words ("{name}:
 *  {detail}", productInfo.truck.named), with the plans that have it where not every offered plan does (from plan_features). */
function newFeatureItems(s: CountrySettings, catalog: PlanCatalog, plans: OfferPlan[], connection: boolean, t: T): string[] {
  const row = translatorFor(s.locale, 'planFeatures'), detail = translatorFor(s.locale, 'featuresPage')
  const files = SAGE_COUNTRIES.includes(s.countryCode) ? 'accounting_files_sage' : 'accounting_files'
  const items: [string, Feature | null][] = [['loyalty_stamp_cards', 'loyalty'], ['google_review_requests', null], ['sales_forecasts', 'forecasting'],
    [files, null], ...(connection ? [['accounting_connection', 'accounting_connection'] as [string, Feature]] : [])]
  return items.map(([id, f]) => {
    const text = t('truck.named', { name: row(`row.${id}.name` as never), detail: detail(`detail.${id}` as never) })
    if (!f) return text
    const withIt = plansWith(catalog, plans, f)
    if (!withIt.length) return null
    return withIt.length === plans.length ? text : t('withPlans', { item: text, plans: listOf(withIt.map(p => p.plan.name), s.locale) })
  }).filter((x): x is string => !!x)
}

/** "Which plan is cheapest: Pay as you go below about £2,900 …, Pro from about £2,900 to £8,000, and Unlimited above about £8,000."
 *  The bands are solved from the country's plan rows (lib/plan-offer.ts cheapestBands, rounded to easy numbers); null with fewer than two. */
function cheapestLine(plans: OfferPlan[], s: CountrySettings, t: T): string | null {
  const bands = cheapestBands(plans, s.currency, 'easy')
  if (bands.length < 2) return null
  const money = planMoneyFormatOf(s)
  const amt = (m: number) => formatWholeAmount(m, money)
  const parts = bands.map((b, i) => i === 0 ? t('cheapest.first', { plan: b.plan.plan.name, amount: amt(b.toMinor!) })
    : b.toMinor === null ? t('cheapest.last', { plan: b.plan.plan.name, amount: amt(b.fromMinor!) })
    : t('cheapest.middle', { plan: b.plan.plan.name, from: amt(b.fromMinor!), to: amt(b.toMinor) }))
  let joined = parts[0]
  for (let i = 1; i < parts.length; i++) joined = t(i === parts.length - 1 ? 'cheapest.joinLast' : 'cheapest.joinMore', { a: joined, b: parts[i] })
  return t('cheapest.line', { bands: joined })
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
  const truck = [
    ...truckItems(s, apps).map(i => gatedText(i, catalog, plans, s.locale, t, 'truck')),
    qrItem(catalog, plans, s.locale, t),
    ...truckItemsAfterQr(s, apps).map(i => gatedText(i, catalog, plans, s.locale, t, 'truck')),
    ...chatItems(catalog, plans, s.locale, t),
    ...newFeatureItems(s, catalog, plans, await accountingConnectionShown(), t),   // website-features-1
  ].filter((x): x is string => !!x)
  const cardPayments = offersOnlineCardPayments(s)
  const customers = [
    t('customers.menu'),
    ...(cardPayments ? [t('customers.payOnline')] : []),   // only where trucks take online card payments
    t('customers.collectionTime'), t('customers.qr'), t('customers.allergens'),
  ]
  const cheapest = cheapestLine(plans, s, t)
  const trial = offerTrialMonths(catalog) !== null
  const graph = softwareGraph({ visitor, catalog, apps: { ios: flags.iosApp, android: flags.androidApp }, offerUrl: `${pageUrl}#pricing` })
  const date = new Intl.DateTimeFormat(s.locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(updatedAt)
  const sp = translatorFor(s.locale, 'solutionPages')
  const pages = [
    { href: countryPagePath(s.countryCode, 'features'), text: t('pages.features') },
    { href: faqHref ?? null, text: t('pages.faq') },
    { href: comparison, text: t('pages.comparison') },
    ...offeredSolutionPages(catalog, s.countryCode).map(p => ({ href: countryPagePath(s.countryCode, p), text: sp(`names.${SOLUTION_KEY[p]}`) })),   // seo-wording-2
    ...GUIDE_PAGES.map(p => ({ href: countryPagePath(s.countryCode, p), text: translatorFor(s.locale, 'guides')(`${GUIDE_KEY[p]}.linkText`) })),   // website-content-v3
  ].filter((p): p is { href: string; text: string } => !!p.href)

  return (
    <MarketingFrame visitor={visitor}>
      <section className="band features-page">
        <div className="wrap product-info">
          <h1>{t('h1')}</h1>
          <p className="lede">{appDescriptionOf(s.locale)}</p>

          <h2>{t('whoTitle')}</h2>
          <ul>
            <li>{t('who.trucks')}</li>
            <li>{t('who.markets')}</li>
            <li>{t('who.caterers')}</li>
          </ul>
          <p>{t('bestFor')}</p>
          <p>{t('notFor')}</p>

          <h2>{t('customersTitle')}</h2>
          <ul>{customers.map(c => <li key={c}>{c}</li>)}</ul>

          <h2>{t('truckTitle')}</h2>
          <ul>{truck.map(d => <li key={d}>{d}</li>)}</ul>

          <h2 id="pricing">{t('pricesTitle', { country })}</h2>
          <ul>
            {plans.map(p => <li key={p.plan.key}>{priceLine(p, s, t)}</li>)}
            <li>{t('walkUpFree')}</li>
            {cardPayments && <li>{t('cardFees')}</li>}
            {trial && <li>{t('trial')}</li>}
          </ul>
          {cheapest && <p>{cheapest}</p>}

          <h2>{t('notTitle')}</h2>
          <ul>
            <li>{t('notTill')}</li>
            <li>{t('notCardReader')}</li>
            <li>{t('notMarketplace')}</li>
          </ul>

          <h2>{t('pagesTitle')}</h2>
          <ul>{pages.map(p => <li key={p.href}><a href={p.href}>{p.text}</a></li>)}</ul>

          <p className="updated">{t('lastUpdated', { date })}</p>

          {/* page-tweaks-1 (24 December 2026, Dominic's approved mockup; docs/page-tweaks-1-report.md): the Company and Website rows, moved from
              under the lede to the very bottom, under a thin divider, quiet (product-info.css .product-facts). Same words; the JSON-LD
              (the Organization in softwareGraph) is unchanged — only where the rows show moved. */}
          <dl className="product-facts" data-product-facts="">
            <dt>{t('company')}</dt><dd>{COMPANY.name}, {companyCountry}</dd>
            <dt>{t('website')}</dt><dd><a href={`${HATCHGRAB_ORIGIN}/`}>{HATCHGRAB_ORIGIN}</a></dd>
          </dl>
        </div>
      </section>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(graph) }} />
    </MarketingFrame>
  )
}
