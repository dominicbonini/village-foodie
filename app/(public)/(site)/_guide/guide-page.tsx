// app/(public)/(site)/_guide/guide-page.tsx — website-content-v3 (22 December 2026, docs/website-content-v3-report.md): A GUIDE —
// /<country>/guides/food-truck-pre-orders (lib/guides.ts). One module; the route files (app/(public)/(site)/guides/<guide>/page.tsx and its
// country address app/(public)/[country]/guides/<guide>/page.tsx — the same module, not a copy) only name the guide. `_guide` is a private
// folder: no route.
//
// THE WORDS ARE DOMINIC'S APPROVED GUIDE (section 1 of ~/Downloads/hatchgrab-website-content-v3.md), the `guides.<key>` messages in every
// language, each written from its own market's search terms (not word for word). Nothing here is typed. The page is general advice; its only
// HatchGrab claims are the closing paragraph (walk-up and online orders on one kitchen screen, collection times, a free trial with no card —
// all on every plan) and the Upload my menu demo (components/landing/DemoUpload.tsx DemoCta, as the solution pages).
// SET UP EXACTLY AS THE SOLUTION PAGES (app/(public)/(site)/_solution/solution-page.tsx): built ahead at the country address (no database
// read per request), self-canonical, hreflang across the switched-on countries (lib/marketing-meta.ts countryPageAlternates), the sitemap
// and /llms.txt (lib/sitemap-hatchgrab.ts, lib/llms-text.ts).
// JSON-LD (lib/structured-data.ts guideGraph): Organization, WebSite, Article (headline = the h1, description = the meta description) and
// FAQPage — the three owner questions EXACTLY as the page shows them.
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { isHatchGrabHost, hatchgrabShareCard } from '@/lib/brand'
import { MarketingFrame } from '@/components/landing/MarketingFrame'
import { DemoCta } from '@/components/landing/DemoUpload'
import { resolveVisitorCountry, resolveBuiltAheadCountry, type VisitorCountry } from '@/lib/visitor-country'
import { marketingCountry, countryPageAlternates } from '@/lib/marketing-meta'
import { HATCHGRAB_ORIGIN, ROUTER_PATH, countryPagePath } from '@/lib/marketing-country'
import { guideGraph } from '@/lib/structured-data'
import { ldJson } from '@/lib/software-app-ld'
import { GUIDE_KEY, GUIDES_PUBLISHED, GUIDES_UPDATED, type GuidePage } from '@/lib/guides'
import { UNGATED_SOLUTION_PAGES, SOLUTION_KEY } from '@/lib/solution-pages'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/guides'
import '@/lib/i18n/catalog/solutionPages'
import '@/lib/i18n/catalog/landingNav'
import { markMarketingRender } from '@/lib/marketing-render'
import '../landing/landing.css'
import '../product-information/product-info.css'

type Props = { params?: Promise<{ country?: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

/** The page's country. At a country address (built ahead) nothing from the request is read — proxy.ts gates the host. */
async function visitorOf(page: GuidePage, { params, searchParams }: Props): Promise<VisitorCountry> {
  const segment = (await params)?.country
  if (segment === undefined && !isHatchGrabHost((await headers()).get('host') || '')) notFound()
  return segment !== undefined ? resolveBuiltAheadCountry(segment, page) : resolveVisitorCountry((await searchParams)?.country)
}

const STEPS = [1, 2, 3, 4, 5, 6, 7, 8] as const
const LOOK = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const
const QUESTIONS = [1, 2, 3] as const

export function guidePage(page: GuidePage) {
  const key = GUIDE_KEY[page]

  async function generateMetadata(props: Props): Promise<Metadata> {
    markMarketingRender()
    const visitor = await visitorOf(page, props)
    const s = visitor.settings
    const t = translatorFor(s.locale, 'guides')
    const at = visitor.countryPage && countryPageAlternates(page, s.countryCode, visitor.countryPage.alternates)
    const canonical = at ? at.canonical : HATCHGRAB_ORIGIN + ROUTER_PATH[page]
    const title = t(`${key}.title`), description = t(`${key}.description`)
    return {
      title: { absolute: title },
      description,
      robots: { index: true, follow: true },
      alternates: at ? { canonical: at.canonical, languages: at.languages } : { canonical },
      openGraph: {
        type: 'article', siteName: 'HatchGrab', url: canonical, title, description,
        images: [{ ...hatchgrabShareCard(), alt: 'HatchGrab' }], locale: marketingCountry(s).ogLocale,
        publishedTime: GUIDES_PUBLISHED, modifiedTime: GUIDES_UPDATED,
      },
      twitter: { card: 'summary_large_image', title, description, images: [hatchgrabShareCard().url] },
    }
  }

  async function Page(props: Props) {
    markMarketingRender()
    const visitor = await visitorOf(page, props)
    const s = visitor.settings
    const t = translatorFor(s.locale, 'guides')
    const sp = translatorFor(s.locale, 'solutionPages')
    const k = (x: string) => t(`${key}.${x}` as Parameters<typeof t>[0])   // the keys are the guide's own (lib/guides.ts GUIDE_KEY)
    const faq = QUESTIONS.map(n => ({ q: k(`q${n}`), a: k(`a${n}`) }))
    const pageUrl = HATCHGRAB_ORIGIN + (countryPagePath(s.countryCode, page) ?? ROUTER_PATH[page])
    const graph = guideGraph({
      countryCode: s.countryCode, pageUrl, headline: k('h1'), description: k('description'), inLanguage: marketingCountry(s).lang,
      image: hatchgrabShareCard().url, datePublished: GUIDES_PUBLISHED, dateModified: GUIDES_UPDATED, faq,
    })
    // the three search pages and the product information page, in the country's own words (their names, as the product information page)
    const related = [
      ...UNGATED_SOLUTION_PAGES.map(p => ({ href: countryPagePath(s.countryCode, p), text: sp(`names.${SOLUTION_KEY[p]}`) })),   // website-features-1: unchanged (the three)
    ].filter((l): l is { href: string; text: string } => !!l.href)

    return (
      <MarketingFrame visitor={visitor}>
        <article className="band features-page" data-guide={page}>
          <div className="wrap product-info solution-page guide-page">
            <h1>{k('h1')}</h1>
            <p className="lede">{k('intro')}</p>
            <p data-guide-definition><strong>{k('defQ')}</strong> {k('defA')}</p>
            {/* plain blocks, not <section>: landing.css pads every section as a band and centres its h2 on a phone */}
            {STEPS.map(n => (
              <div key={n} data-guide-step={n}>
                <h2>{k(`s${n}Title`)}</h2>
                <p>{k(`s${n}`)}</p>
              </div>
            ))}
            <div data-guide-checklist>
              <h2>{k('lookTitle')}</h2>
              <ul>{LOOK.map(n => <li key={n}>{k(`look${n}`)}</li>)}</ul>
            </div>
            <div id="faq" data-guide-faq>
              <h2>{k('faqTitle')}</h2>
              <dl className="guide-faq">
                {faq.map(f => (
                  <div key={f.q}>
                    <dt>{f.q}</dt>
                    <dd>{f.a}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <p className="solution-cta" data-guide-closing>{k('closing')}</p>
            <p><DemoCta className="btn btn-primary">{translatorFor(s.locale, 'landingNav')('cta')}</DemoCta></p>
            <ul className="solution-links">{related.map(l => <li key={l.href}><a href={l.href}>{l.text}</a></li>)}</ul>
          </div>
        </article>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(graph) }} />
      </MarketingFrame>
    )
  }

  return { Page, generateMetadata }
}
