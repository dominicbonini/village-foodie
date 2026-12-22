// app/(public)/[country]/tse-kasse-foodtruck/page.tsx — website-content-v3 (22 December 2026, docs/website-content-v3-report.md): /de/tse-kasse-foodtruck,
// GERMANY ONLY, in German, word for word as approved (lib/tse-page.ts TSE_WORDS). Built ahead for 'de' only (dynamicParams false: any
// other country's /<x>/tse-kasse-foodtruck is a 404; a non-HatchGrab host is proxy.ts's 404 — the address is in its countryShaped list).
// THE SOLUTION PAGES' SET-UP (app/(public)/(site)/_solution/solution-page.tsx): the shared header and footer (MarketingFrame), the Upload
// my menu demo as the closing call to action, the SoftwareApplication graph (lib/software-app-ld.ts) with Germany's plans; canonical is
// itself and hreflang names itself only (de-DE) — one country, one language, like a live comparison page. Sitemap and /llms.txt list it.
import type { Metadata } from 'next'
import { hatchgrabShareCard } from '@/lib/brand'
import { MarketingFrame } from '@/components/landing/MarketingFrame'
import { DemoCta } from '@/components/landing/DemoUpload'
import { resolveBuiltAheadCountry } from '@/lib/visitor-country'
import { marketingCountry } from '@/lib/marketing-meta'
import { HATCHGRAB_ORIGIN, countryPagePath, hreflangOf } from '@/lib/marketing-country'
import { getPlanCatalog } from '@/lib/plans-server'
import { localizePlans } from '@/lib/plan-names'
import { comparisonFlagsOf } from '@/lib/comparison-flags'
import { softwareGraph, ldJson } from '@/lib/software-app-ld'
import { TSE_COUNTRY, TSE_PATH, TSE_WORDS } from '@/lib/tse-page'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/landingNav'
import { markMarketingRender } from '@/lib/marketing-render'
import '../../(site)/landing/landing.css'
import '../../(site)/product-information/product-info.css'

type Props = { params: Promise<{ country: string }> }

export const revalidate = false
export const dynamicParams = false
export function generateStaticParams() {
  return [{ country: 'de' }]
}

const W = TSE_WORDS
const URL_ = HATCHGRAB_ORIGIN + TSE_PATH

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  markMarketingRender()
  const visitor = await resolveBuiltAheadCountry((await params).country, 'landing')
  const s = visitor.settings
  return {
    title: { absolute: W.title },
    description: W.description,
    robots: { index: true, follow: true },
    alternates: { canonical: URL_, languages: { [hreflangOf(s.locale, TSE_COUNTRY)]: URL_ } },
    openGraph: {
      type: 'website', siteName: 'HatchGrab', url: URL_, title: W.title, description: W.description,
      images: [{ ...hatchgrabShareCard(), alt: 'HatchGrab' }], locale: marketingCountry(s).ogLocale,
    },
    twitter: { card: 'summary_large_image', title: W.title, description: W.description, images: [hatchgrabShareCard().url] },
  }
}

export default async function TseKassePage({ params }: Props) {
  markMarketingRender()
  const visitor = await resolveBuiltAheadCountry((await params).country, 'landing')
  const s = visitor.settings
  const catalog = localizePlans(await getPlanCatalog(), s.locale)
  const flags = await comparisonFlagsOf(s.countryCode)
  const infoPath = countryPagePath(s.countryCode, 'product-information')
  const graph = softwareGraph({ visitor, catalog, apps: { ios: flags.iosApp, android: flags.androidApp }, offerUrl: `${HATCHGRAB_ORIGIN}${infoPath}#pricing` })
  return (
    <MarketingFrame visitor={visitor}>
      <section className="band features-page" data-tse-page="">
        <div className="wrap product-info solution-page">
          <h1>{W.h1}</h1>
          <p className="lede">{W.intro}</p>
          <h2>{W.hatchgrabTitle}</h2>
          <ul>{W.hatchgrab.map(i => <li key={i}>{i}</li>)}</ul>
          <h2>{W.tillTitle}</h2>
          <ul>{W.till.map(i => <li key={i}>{i}</li>)}</ul>
          <h2>{W.togetherTitle}</h2>
          <ol>{W.together.map(i => <li key={i}>{i}</li>)}</ol>
          <h2>{W.bookkeepingTitle}</h2>
          <p>{W.bookkeeping}</p>
          <p className="solution-cta">{W.closing}</p>
          <p><DemoCta className="btn btn-primary">{translatorFor(s.locale, 'landingNav')('cta')}</DemoCta></p>
        </div>
      </section>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(graph) }} />
    </MarketingFrame>
  )
}
