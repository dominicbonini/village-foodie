// app/(app)/dev/hero-section/page.tsx — landing-hero-1 (8 December 2026, docs/landing-hero-1-report.md)
// DEV-ONLY PREVIEW of the new landing header (components/public/landing/LandingHeader.tsx) and the animated hero
// (HeroOrderDemo.tsx), alone. 🔴 GATED: under app/(app)/dev/, whose layout notFound()s in production; noindex.
// What it reproduces of the landing: the `.hg-landing` chrome (landing.css and the landing's two fonts as the same CSS variables), the
// demo pop-up (DemoModalProvider / DemoModal, as MarketingFrame mounts them) and the country's data (loadLandingContext — its language,
// its free months, its addresses).
// Query (all dev-only):
//   ?country=xx  the country address's segment (uk default; ae for Arabic / right to left, kg for Russian …)
//   ?pseudo=1    every string pseudo-localised, ~35% longer (components/public/landing/pseudo-locale.ts)
// The drawing's times use the country's format (heroTimeOf): ?country=us shows "5:30 PM" (landing-hero-3).
// Below the hero: the feature strip and "Make ordering simple" (landing-ordering-1).
// The Replay button (the chalkboard preview's ReplayFrame) remounts both, so the hero plays again.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Archivo, Public_Sans } from 'next/font/google'
import { DemoModalProvider, DemoModal } from '@/components/landing/DemoUpload'
import { LandingHeader, landingHeaderWordsFor } from '@/components/public/landing/LandingHeader'
import { LANDING_HEADER_COPY } from '@/components/public/landing/landing-header-copy'
import { HeroOrderDemo, heroWordsFor, heroTimeOf } from '@/components/public/landing/HeroOrderDemo'
import { HERO_COPY } from '@/components/public/landing/hero-copy'
import { pseudoCopy } from '@/components/public/landing/pseudo-locale'
import { pseudoHero } from '@/components/public/landing/dev-pseudo'
import { FeatureStrip, featureStripCopyFor } from '@/components/public/landing/FeatureStrip'
import { OrderingSection } from '@/components/public/landing/OrderingSection'
import { ORDERING_COPY } from '@/components/public/landing/ordering-copy'
import { loadLandingContext } from '@/components/public/landing/landing-current-sections'
import { countryOfSegment } from '@/lib/marketing-country'
import { isRtlLang } from '@/lib/public-script'
import { faqHrefFor } from '@/lib/faq/public'
import { contactHref } from '@/lib/contact-topics'
import { UploadPopupHost } from '@/components/public/landing/UploadPopupHost'
import { UPLOAD_POPUP_COPY } from '@/components/public/landing/upload-popup-copy'
import { ReplayFrame } from '../chalkboard-section/ReplayFrame'
import '@/app/(public)/(site)/landing/landing.css'

export const metadata: Metadata = { title: 'Hero section (dev)', robots: { index: false, follow: false } }

const archivo = Archivo({ subsets: ['latin'], style: ['normal'], variable: '--font-archivo', display: 'swap' })
const publicSans = Public_Sans({ subsets: ['latin'], variable: '--font-public-sans', display: 'swap' })


type Query = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default async function HeroSectionPreview({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams
  const segment = (one(q.country) || 'uk').toLowerCase()
  if (!countryOfSegment(segment)) notFound()
  const ctx = await loadLandingContext(segment)
  const locale = ctx.s.locale
  const dir = isRtlLang(locale) ? 'rtl' : 'ltr'
  const pseudo = one(q.pseudo) === '1'
  const hrefs = { home: '#', features: ctx.visitor.paths.features, pricing: '#pricing', help: (await faqHrefFor(ctx.s)) ?? contactHref('general'), login: '/login' }
  const headerWords = landingHeaderWordsFor(locale), heroWords = heroWordsFor(locale, ctx.trialMonths)
  return (
    <DemoModalProvider>
      <div className={`hg-landing ${archivo.variable} ${publicSans.variable}`} style={{ minHeight: '100vh', background: '#FFF9F3' }}>
        <ReplayFrame>
          <LandingHeader locale={locale} dir={dir} hrefs={hrefs}
            words={pseudo ? pseudoCopy(headerWords) : headerWords} copy={pseudo ? pseudoCopy(LANDING_HEADER_COPY) : LANDING_HEADER_COPY} />
          <HeroOrderDemo locale={locale} dir={dir} trialMonths={ctx.trialMonths} time={heroTimeOf(ctx.s)}
            words={pseudo ? pseudoCopy(heroWords) : heroWords} copy={pseudo ? pseudoHero(HERO_COPY) : HERO_COPY} />
          {/* landing-ordering-1: the two sections directly below the hero in the final design */}
          <FeatureStrip locale={locale} dir={dir} copy={pseudo ? pseudoCopy(featureStripCopyFor(locale)) : featureStripCopyFor(locale)} />
          <OrderingSection locale={locale} dir={dir} copy={pseudo ? pseudoCopy(ORDERING_COPY) : ORDERING_COPY} />
          {/* room below, so the hero can be scrolled away (the play rule's checks) */}
          <div data-dev-spacer style={{ height: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', font: '14px system-ui, sans-serif', color: '#9CA3AF' }}>below the hero (dev spacer)</div>
        </ReplayFrame>
        <DemoModal />
        {/* landing-page-5: the new sections' buttons open the new pop-up */}
        <UploadPopupHost dir={dir} locale={locale} pseudo={pseudo} copy={pseudo ? pseudoCopy(UPLOAD_POPUP_COPY) : UPLOAD_POPUP_COPY} />
      </div>
    </DemoModalProvider>
  )
}
