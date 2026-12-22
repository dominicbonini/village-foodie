// app/faq/page.tsx — 🔴 THE FAQ PAGE: /<country>/faq (faq-4, 2 November 2026; docs/faq-4-report.md). Served at its country address
// through app/[country]/faq/page.tsx (the same module, not a copy — as /features); /faq itself is the router (proxy.ts → the visitor's
// country's /faq, exactly as /features).
//
// WHAT IT SHOWS: the published questions, in the page's language, by lib/faq/public.ts faqPage — the rules faq-3 and faq-2 set: a
// non-English page shows only up-to-date translations; show_in and the check leave questions out; an empty section is left out.
// 🔴 NOTHING TO SHOW → 404, and the country is left out of the sitemap, the FAQ pages' hreflang and the footer's FAQ link (they all
// read faqCountries / faqHrefFor from the same module, so they can never disagree with this page).
// SEARCH AND AI: self-canonical; hreflang only between /faq pages that have content (+ x-default → /faq); the FAQPage JSON-LD on
// this page only, "<canonical>#faq", every question and answer the visible text exactly (lib/structured-data.ts faqPageLd, the
// builder the comparison pages use). The frame is /features' own (components/landing/MarketingFrame.tsx); the question list is the
// shared <FaqDetails> (components/faq/FaqDetails.tsx) in the faq-3 look (./faq.css).
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { isHatchGrabHost } from '@/lib/brand'
import { MarketingFrame } from '@/components/landing/MarketingFrame'
import { FaqDetails } from '@/components/faq/FaqDetails'
import { resolveVisitorCountry, resolveBuiltAheadCountry } from '@/lib/visitor-country'
import { marketingCountry, countryPageAlternates } from '@/lib/marketing-meta'
import { HATCHGRAB_ORIGIN, ROUTER_PATH } from '@/lib/marketing-country'
import { seoMeta } from '@/lib/seo-meta'   // seo-wording
import { ProductInfoLink } from '@/components/public/ProductInfoLink'
import { TseLink } from '@/components/public/TseLink'   // website-content-v3
import { organizationLd, websiteLd, faqPageLd } from '@/lib/structured-data'
import { faqPage, faqCountries } from '@/lib/faq/public'
import { aboutPhotoUrl } from '@/lib/about-server'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/landing'
import '../landing/landing.css'
import './faq.css'
import { markMarketingRender } from '@/lib/marketing-render'   // perf-1
import { hatchgrabShareCard } from '@/lib/brand'

export const dynamic = 'force-dynamic'

async function onHatchGrab(): Promise<boolean> {
  return isHatchGrabHost((await headers()).get('host') || '')
}

type Props = { params?: Promise<{ country?: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

/** The page's country, its FAQ (null → 404) and its canonical / hreflang among the FAQ pages that have content. */
async function load({ params, searchParams }: Props) {
  // cwv-2: at a country address (/uk/faq, built ahead) nothing from the request is read — proxy.ts gates the host.
  const segment = (await params)?.country
  if (segment === undefined && !(await onHatchGrab())) notFound()
  const visitor = segment !== undefined ? await resolveBuiltAheadCountry(segment, 'faq') : await resolveVisitorCountry((await searchParams)?.country)
  const data = await faqPage(visitor.settings)
  if (!data) notFound()
  const withContent = (await faqCountries()).map(c => ({ code: c.code, locale: c.locale }))
  const at = visitor.countryPage ? countryPageAlternates('faq', visitor.settings.countryCode, withContent) : null
  return { visitor, data, at, canonical: at ? at.canonical : HATCHGRAB_ORIGIN + ROUTER_PATH.faq }
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  markMarketingRender()   // perf-1: this render reads the marketing pages' tagged shared cache (lib/marketing-render.ts)
  const { visitor, at, canonical } = await load(props)
  // seo-wording (22 December 2026, docs/seo-wording-report.md): Dominic's approved title and description, the `seo.faq` messages in the
  // page's language (lib/seo-meta.ts) — delivery named only where the country offers it. `landing.faq.meta*` is no longer read.
  const { title, description } = seoMeta('faq', visitor.settings)
  return {
    title: { absolute: title },
    description,
    robots: { index: true, follow: true },
    alternates: at ? { canonical: at.canonical, languages: at.languages } : { canonical },
    openGraph: {
      type: 'website', siteName: 'HatchGrab', url: canonical, title, description,
      images: [{ ...hatchgrabShareCard(), alt: 'HatchGrab' }],
      locale: marketingCountry(visitor.settings).ogLocale,
    },
    twitter: { card: 'summary_large_image', title, description, images: [hatchgrabShareCard().url] },
  }
}

export default async function FaqPage(props: Props) {
  markMarketingRender()   // perf-1: this render reads the marketing pages' tagged shared cache (lib/marketing-render.ts)
  const { visitor, data, canonical } = await load(props)
  const settings = visitor.settings
  const t = translatorFor(settings.locale, 'landing')
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [organizationLd(settings.countryCode, aboutPhotoUrl()), websiteLd(), faqPageLd(`${canonical}#faq`, data.sections.flatMap(s => s.items))],
  }
  return (
    <MarketingFrame visitor={visitor}>
      <section className="band features-page">
        <div className="wrap">
          <h1>{t('faq.title')}</h1>
          <div className="faq">
            {data.sections.map(sec => (
              <div key={sec.title} className="faq-group">
                <p className="faq-label">{sec.title}</p>
                <FaqDetails items={sec.items} className="faq-q" />
              </div>
            ))}
          </div>
          {/* seo-wording: the link to this country's product information page (/features and /faq only). */}
          <ProductInfoLink code={settings.countryCode} locale={settings.locale} />
          {/* website-content-v3: Germany only — the TSE page (/de/tse-kasse-foodtruck). */}
          <TseLink code={settings.countryCode} centred />
        </div>
      </section>
      {/* The FAQPage, the visible questions and answers exactly (no rating, no review: 35.ak-7). */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(graph).replace(/</g, '\\u003c') }} />
    </MarketingFrame>
  )
}
