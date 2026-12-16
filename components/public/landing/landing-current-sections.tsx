// components/public/landing/landing-current-sections.tsx — landing-preview-1 (8 December 2026, docs/landing-preview-1-report.md)
// THE PRE-REDESIGN LANDING'S SECTIONS, ONE COMPONENT EACH — the `current` variants of ./landing-sections.ts.
// 🔴 release-17 (16 December 2026, docs/release-17-report.md): the live landing is now BUILT FROM ./landing-sections.ts (./landing-page.tsx)
// with every section on its `new` variant, so none of these sections is on a public page any more; they stay as the preview's
// `current` choices. What the live page DOES use from here: landingContextOf (its data reads) and LandingJsonLd (its JSON-LD, which
// the new hero does not carry). The notes below are from when these were copies of the then-live page.
// The live landing (app/(public)/(site)/landing/page.tsx) builds every section as inline JSX inside one function, so the preview cannot
// import a section on its own. Each block below is COPIED FROM app/(public)/(site)/landing/page.tsx@b4ff9145 — MAY DRIFT — with only
// the wiring changed: the values the page computes at its top (`visitor`, `s`, `t`, `catalog`, `trialMonths`, …) come in as `ctx`
// (loadLandingContext below makes the same reads). The live file's long design comments are left in the live file; the markup, classes,
// attributes and words are its, byte for byte. Everything the blocks use — MarketingFrame, PricingSection, DemoCta, HeroCtaWatcher,
// next/image, the message catalogs, the data loaders — is IMPORTED, not copied.
// Copied blocks (live file lines at b4ff9145):
//   HeroSection        233–371  the hero (JSON-LD, title, CTA row, HeroCtaWatcher, the screenshot fan) + the trust strip under it
//   DoesSection        375–473  "What it does" (the six tiles, WHATSAPP_LIVE's two branches)
//   StepsSection       500–511  "How it works" (band)
//   TestimonialSection 526–574  Pizzeria Gusto (GB only)
//   PricingBlock       595–628  pricing (PricingSection) and the switching block
//   FinalSection       634–672  the final call to action
//   Check, TileIcon    170–195  the two small helpers
// scripts/landing-preview-1-screens.cjs compares this preview, "all current", with the live /uk pixel by pixel — that is the drift alarm.
import Image from 'next/image'
import { DemoCta } from '@/components/landing/DemoUpload'
import { HeroCtaWatcher } from '@/components/landing/HeroCtaWatcher'
import { comparisonFlagsOf } from '@/lib/comparison-server'
import { PricingSection } from '@/components/pricing/PricingSection'
import { getPlanCatalog } from '@/lib/plans-server'
import { localizePlans } from '@/lib/plan-names'
import { offerTrialMonths } from '@/lib/plan-offer'
import { priceText } from '@/lib/price-text'
import { PRICE_WORD } from '@/lib/price-words'
import '@/lib/i18n/catalog/pricing'
import '@/lib/i18n/catalog/planPrompt'
import { landingScreenshot } from '@/lib/landing-screens'
import { resolveCountryAddress, type VisitorCountry } from '@/lib/visitor-country'
import { marketingCountry } from '@/lib/marketing-meta'
import { landingGraph } from '@/lib/structured-data'
import { aboutPhotoUrl } from '@/lib/about-server'
import { HATCHGRAB_ORIGIN, countryPagePath } from '@/lib/marketing-country'
import { BRANDS } from '@/lib/brand'
import { WHATSAPP_LIVE } from '@/lib/whatsapp-live'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/landing'
import { Clock, Gauge, MonitorSmartphone, Image as ImageIcon, MessageCircle, WifiOff } from 'lucide-react'
import '@/app/(public)/(site)/landing/landing.css'
import { markMarketingRender } from '@/lib/marketing-render'

/** What the live page computes at its top, once, for every section. */
export type LandingContext = Awaited<ReturnType<typeof loadLandingContext>>

/** The live page's reads (page.tsx 198–224), for a country address segment ('uk', 'fr', …). resolveCountryAddress is what the live
 *  page's resolveBuiltAheadCountry calls, minus its built-ahead marker (the preview is rendered per request, not built ahead). */
export async function loadLandingContext(segment: string) {
  markMarketingRender()
  return landingContextOf(await resolveCountryAddress(segment, 'landing'))
}

/** release-17 (16 Dec 2026): the same reads for a visitor already resolved — the LIVE landing (app/(public)/(site)/landing/page.tsx)
 *  resolves its own (resolveBuiltAheadCountry at a country address, the visitor's country at /landing) and hands it here. */
export async function landingContextOf(visitor: VisitorCountry) {
  const seo = marketingCountry(visitor.settings)
  const s = visitor.settings
  const catalog = localizePlans(await getPlanCatalog(), s.locale)
  const trialMonths = offerTrialMonths(catalog)
  const showTestimonial = s.countryCode === 'GB'
  const appFlags = await comparisonFlagsOf(s.countryCode)
  return { visitor, seo, s, catalog, trialMonths, showTestimonial, appFlags }
}

const Check = () => (
  <span className="tick"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.5 L4.6 9 L10 3" /></svg></span>
)

function TileIcon({ icon: Icon }: { icon: typeof Clock }) {
  return <span className="does-ico" aria-hidden="true"><Icon /></span>
}

/** The page's JSON-LD (seo-fixes M5 + S9: Organization, WebSite, SoftwareApplication + Offers, built from data) — the live page's own
 *  block, moved out of the hero (release-17) so the landing keeps it whichever hero it shows: the `current` hero renders it in place,
 *  as before; with the NEW hero the landing renders it once at the top of the page (./landing-page.tsx). It draws nothing. */
export function LandingJsonLd({ ctx }: { ctx: LandingContext }) {
  const { visitor, seo, s, catalog, appFlags } = ctx
  const t = translatorFor(s.locale, 'landing')
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(landingGraph({
        countryCode: s.countryCode,
        currency: s.currency,
        pageUrl: HATCHGRAB_ORIGIN + (countryPagePath(s.countryCode, 'landing') ?? ''),
        catalog,
        founderImage: aboutPhotoUrl(),
        pricesShown: s.enabled,
        apps: { ios: appFlags.iosApp, android: appFlags.androidApp },
        app: {
          name: BRANDS.HATCHGRAB.name,
          applicationCategory: 'BusinessApplication',
          applicationSubCategory: t('jsonLd.subCategory'),
          description: t('jsonLd.description', { country: seo.short }),
          inLanguage: seo.lang,
          countriesSupported: visitor.menu.options.map(o => o.code),
          audience: { '@type': 'BusinessAudience', audienceType: t('jsonLd.audience') },
        },
      })) }}
    />
  )
}

/** HERO + TRUST STRIP (page.tsx 233–371). */
export function HeroSection({ ctx }: { ctx: LandingContext }) {
  const { s, trialMonths } = ctx
  const t = translatorFor(s.locale, 'landing')
  const br = () => <br />
  const lean = (c: React.ReactNode) => <span className="lean">{c}</span>
  return (
    <>
      <header className="hero">
        <div className="wrap hero-grid">
          <div>
            <LandingJsonLd ctx={ctx} />
            <h1>{t.rich('hero.title', { lean })}</h1>
            <p className="hero-sub-sm">{t.rich('hero.subSmall', { br })}</p>
            <div className="hero-cta-row">
              <DemoCta id="hero-cta" className="btn btn-primary btn-lg">{t('hero.cta')}</DemoCta>
              <p className="hero-cta-note">{t.rich('hero.ctaNote', {
                lead: (c: React.ReactNode) => <span className="hero-cta-lead">{c}</span>,
                small: (c: React.ReactNode) => <span className="hero-cta-small">{c}</span>,
              })}</p>
            </div>
            <HeroCtaWatcher targetId="hero-cta" />
          </div>
          <div className="fan">
            <div className="shot shot-kds">
              <Image src={landingScreenshot('kitchen', s.countryCode)} alt={t('shots.kitchenAlt')} width={320} height={240} sizes="(max-width: 939px) 58vw, 320px" loading="eager" fetchPriority="low" />
            </div>
            <div className="shot shot-dash">
              <Image src={landingScreenshot('dashboard', s.countryCode)} alt={t('shots.dashboardAlt')} width={800} height={551} sizes="(max-width: 939px) 72vw, 400px" priority />
            </div>
            <div className="shot shot-phone">
              <Image src={landingScreenshot('phone', s.countryCode)} alt={t('shots.phoneAlt')} width={1284} height={2778} sizes="(max-width: 939px) 26vw, 140px" loading="eager" fetchPriority="low" />
            </div>
          </div>
        </div>
      </header>
      <div className="trust-strip">
        <ul className="trust-in wrap">
          {trialMonths !== null && <li><Check />{' ' + t('trust.freeMonth', { months: trialMonths })}</li>}
          <li><Check />{' ' + t('trust.noCard')}</li>
          <li><Check />{' ' + t('trust.cancel')}</li>
        </ul>
      </div>
    </>
  )
}

/** WHAT IT DOES (page.tsx 375–473). */
export function DoesSection({ ctx }: { ctx: LandingContext }) {
  const t = translatorFor(ctx.s.locale, 'landing')
  const soon = (c: React.ReactNode) => <span className="soon-inline">{c}</span>
  return (
    <section>
      <div className="wrap">
        <p className="eyebrow">{t('does.eyebrow')}</p>
        <h2>{t('does.title')}</h2>
        <p className="lede">{t('does.lede')}</p>
        <div className="does">
          <div className="does-item"><h3><TileIcon icon={Clock} /><span>{t('does.slotsTitle')}</span></h3><p>{t('does.slotsBody')}</p></div>
          <div className="does-item"><h3><TileIcon icon={Gauge} /><span>{t('does.capacityTitle')}</span></h3><p>{t('does.capacityBody')}</p></div>
          <div className="does-item"><h3><TileIcon icon={MonitorSmartphone} /><span>{t('does.devicesTitle')}</span></h3><p>{t('does.devicesBody')}</p></div>
          <div className="does-item"><h3><TileIcon icon={ImageIcon} /><span>{t('does.postsTitle')}</span></h3><p>{t('does.postsBody')}</p></div>
          {WHATSAPP_LIVE && (
            <div className="does-item"><h3><TileIcon icon={MessageCircle} /><span>{t('does.whatsappTitle')}</span></h3><p>{t('does.whatsappBody')}</p></div>
          )}
          <div className="does-item"><h3><TileIcon icon={WifiOff} /><span>{t('does.offlineTitle')}</span></h3><p>{t('does.offlineBody')}</p></div>
          {!WHATSAPP_LIVE && (
            <div className="does-item"><h3><TileIcon icon={MessageCircle} /><span>{t.rich('does.whatsappSoonTitle', { soon })}</span></h3><p>{t('does.whatsappSoonBody')}</p></div>
          )}
        </div>
      </div>
    </section>
  )
}

/** HOW IT WORKS (page.tsx 500–511). */
export function StepsSection({ ctx }: { ctx: LandingContext }) {
  const t = translatorFor(ctx.s.locale, 'landing')
  return (
    <section className="band">
      <div className="wrap">
        <p className="eyebrow">{t('steps.eyebrow')}</p>
        <h2>{t('steps.title')}</h2>
        <p className="lede">{t('steps.lede')}</p>
        <div className="steps">
          <div className="step"><h3>{t('steps.menuTitle')}</h3><p>{t('steps.menuBody')}</p></div>
          <div className="step"><h3>{t('steps.scheduleTitle')}</h3><p>{t('steps.scheduleBody')}</p></div>
          <div className="step"><h3>{t('steps.shareTitle')}</h3><p>{t('steps.shareBody')}</p></div>
        </div>
      </div>
    </section>
  )
}

/** TESTIMONIAL (page.tsx 526–574) — GB only, as on the live page: nothing elsewhere. */
export function TestimonialSection({ ctx }: { ctx: LandingContext }) {
  if (!ctx.showTestimonial) return null
  const t = translatorFor(ctx.s.locale, 'landing')
  return (
    <section className="quote-sec">
      <div className="wrap quote-in">
        <span className="quote-mark">“</span>
        <blockquote>{t('testimonial.quote')}</blockquote>
        <div className="quote-by">
          <Image className="quote-logo" src="/gusto-logo.png" alt="" width={320} height={233} sizes="96px" />
          <span className="quote-who">
            <span className="quote-name">{t('testimonial.business')}</span>
            <span className="quote-cred" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.15rem', marginTop: '0.35rem', width: '100%' }}>
              <span className="cred-title" style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', whiteSpace: 'nowrap', color: 'var(--orange)', fontWeight: 700, fontSize: '0.78rem', letterSpacing: '0.01em' }}>
                <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" style={{ flex: 'none', fill: 'var(--orange)' }}><path d="M8 0l2.2 4.6 5 .7-3.6 3.5.9 5L8 11.4 3.5 13.8l.9-5L.8 5.3l5-.7z" /></svg>
                {t('testimonial.award')}
                <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" style={{ flex: 'none', fill: 'var(--orange)' }}><path d="M8 0l2.2 4.6 5 .7-3.6 3.5.9 5L8 11.4 3.5 13.8l.9-5L.8 5.3l5-.7z" /></svg>
              </span>
              <span className="cred-scope" style={{ display: 'block', textAlign: 'center', color: 'var(--ink-faint)', fontWeight: 600, fontSize: '0.68rem' }}>{t('testimonial.awardScope')}</span>
            </span>
            <span className="quote-role" style={{ marginTop: '0.35rem' }}>{t('testimonial.byline')}</span>
          </span>
        </div>
      </div>
    </section>
  )
}

/** PRICING (page.tsx 595–628). */
export function PricingBlock({ ctx }: { ctx: LandingContext }) {
  const { visitor, s, catalog, showTestimonial } = ctx
  const t = translatorFor(s.locale, 'landing')
  const tPricing = translatorFor(s.locale, 'pricing')
  const tPrompt = translatorFor(s.locale, 'planPrompt')
  return (
    <section id="pricing" className={showTestimonial ? 'band' : undefined}>
      <div className="wrap">
        <div className="price-head">
          <p className="eyebrow">{t('pricing.eyebrow')}</p>
          <h2>{t('pricing.title')}</h2>
        </div>
        <PricingSection
          catalog={catalog}
          settings={s}
          t={tPricing}
          tPrompt={tPrompt}
          brand={priceText(PRICE_WORD.payAtHatch, s.locale)}
          featuresHref={visitor.paths.features}
          cta={(className, label) => <DemoCta className={className}>{label}</DemoCta>}
        />
        <div className="switch-block" style={showTestimonial ? undefined : { background: 'var(--wash)' }}>
          <p className="switch-head">{t('pricing.switchHead')}</p>
          <p className="switch-body">{t('pricing.switchBody')}</p>
          <p className="switch-cta"><a href={visitor.paths.compare}>{t('pricing.switchCta')}</a></p>
        </div>
      </div>
    </section>
  )
}

/** FINAL CTA (page.tsx 634–672). */
export function FinalSection({ ctx }: { ctx: LandingContext }) {
  const { s, trialMonths, showTestimonial } = ctx
  const t = translatorFor(s.locale, 'landing')
  return (
    <section id="try" className={showTestimonial ? undefined : 'band'}>
      <div className="wrap final">
        <svg className="truck" viewBox="24.0 18.0 351.5 176.0" xmlns="http://www.w3.org/2000/svg" role="img" aria-label={t('final.truckLabel')}>
          <g transform="translate(399.5,0) scale(-1,1)">
            <path d="M30.0 121.2 L30.0 159.3 L31.2 161.7 L35.5 165.3 L364.6 165.3 L368.2 162.4 L369.9 159.3 L369.9 30.0 L368.9 27.8 L367.2 25.9 L365.3 24.7 L362.7 24.0 L96.8 24.2 L93.4 25.9 L90.5 30.2 L74.4 85.0 L73.2 90.4 L71.3 95.4 L69.7 97.0 L36.7 111.9 L32.6 115.5 Z" fill="var(--head, #16314F)"/>
            <circle cx="95.1" cy="165.4" r="29.3" fill="#FFFFFF"/>
            <circle cx="316.2" cy="165.4" r="29.3" fill="#FFFFFF"/>
            <circle cx="95.1" cy="165.4" r="23.1" fill="var(--head, #16314F)"/>
            <circle cx="316.2" cy="165.4" r="23.1" fill="var(--head, #16314F)"/>
            <circle cx="95.1" cy="165.4" r="10.1" fill="#FFFFFF"/>
            <circle cx="316.2" cy="165.4" r="10.1" fill="#FFFFFF"/>
            <path d="M102.52 48.49 L139.33 48.49 Q143.33 48.49 143.33 52.49 L143.33 92.51 Q143.33 96.51 139.33 96.51 L88.16 96.51 Q84.16 96.51 85.31 92.68 L97.37 52.32 Q98.52 48.49 102.52 48.49 Z" fill="#FFFFFF"/>
            <rect x="162.5" y="48.5" width="153.7" height="61.2" rx="4.0" fill="#FFFFFF"/>
            <rect x="162.5" y="110.7" width="153.7" height="6.2" rx="4.0" fill="var(--orange, #EF8B2C)"/>
          </g>
        </svg>
        <h2>{t('final.title')}</h2>
        <p className="lede">{t('final.lede')}</p>
        <DemoCta className="btn btn-primary btn-lg">{t('final.cta')}</DemoCta>
        <ul className="proof">
          {trialMonths !== null && <li><Check />{' ' + t('trust.freeMonth', { months: trialMonths })}</li>}
          <li><Check />{' ' + t('trust.noCard')}</li>
          <li><Check />{' ' + t('trust.cancel')}</li>
        </ul>
      </div>
    </section>
  )
}
