// components/public/landing/LandingHeader.tsx — landing-hero-1 (8 December 2026, docs/landing-hero-1-report.md)
// THE NEW LANDING HEADER (hero-mockup-desktop / -mobile.html) — BACKGROUND WORK: shown only on /dev/hero-section and in
// /dev/landing-preview's "New header + hero" choice. The live header (components/landing/LandingNav.tsx via MarketingFrame) is untouched.
//
// A SERVER COMPONENT with no script of its own:
//   • desktop (≥ 760px): the wordmark in the landing's orange (HatchGrabWordmark, lib/brand.ts — landing-page-4; everywhere since brand-logo-2) → the landing; Features · Pricing · Help; "Log in"
//     (white, outlined) and "Try free" (orange);
//   • phones: the wordmark, "Try free" and a menu button — a native <details> disclosure holding the same four links (no JavaScript).
// Link targets and words are the live header's: Features → the country's /features address, Pricing → #pricing, Log in → /login, and
// "Try free" is the live landing's own entry point (<DemoCta>, the "Upload my menu" pop-up — as the live pricing cards' "Try free").
// Words: landingNav (homeLabel, features, pricing, logIn) and pricing.card.tryFree — existing keys, translated everywhere; "Help" and the
// menu button's name have no key and are English in landing-header-copy.ts. Help → the country's FAQ page (faqHrefFor), else /contact.
// landing-page-5: "Try free" is now <LandingCta> — the NEW, simpler pop-up (UploadPopup.tsx, mounted once by UploadPopupHost).
// RTL: logical properties throughout; the order mirrors by itself. Sizes are tokens at the top of landing-header.module.css.
import { LandingCta } from './LandingCta'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/landingNav'
import '@/lib/i18n/catalog/pricing'
import { LANDING_HEADER_COPY, type LandingHeaderCopy } from './landing-header-copy'
import s from './landing-header.module.css'
import './landing-brand.css'   // landing-page-2: the one orange and navy (`hg-brand` on the root)
import { HatchGrabWordmark } from '@/components/brand/HatchGrabWordmark'

export interface LandingHeaderWords {
  homeLabel: string
  features: string
  pricing: string
  logIn: string
  tryFree: string
}

export interface LandingHeaderHrefs {
  home: string
  features: string
  pricing: string
  help: string
  login: string
}

/** The header's translated words for a locale — the live header's keys. (A page may pass its own, e.g. pseudo-localised.) */
export function landingHeaderWordsFor(locale: string): LandingHeaderWords {
  const t = translatorFor(locale, 'landingNav'), tp = translatorFor(locale, 'pricing')
  return { homeLabel: t('homeLabel'), features: t('features'), pricing: t('pricing'), logIn: t('logIn'), tryFree: tp('card.tryFree') }
}

function MenuIcon() {
  return (
    <svg className={s.menuIcon} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

export function LandingHeader({ locale = 'en-GB', dir = 'ltr', hrefs, words, copy = LANDING_HEADER_COPY }: {
  locale?: string
  dir?: 'ltr' | 'rtl'
  hrefs: LandingHeaderHrefs
  /** Defaults to the live header's translated words in `locale`. */
  words?: LandingHeaderWords
  copy?: LandingHeaderCopy
}) {
  const w = words ?? landingHeaderWordsFor(locale)
  const links = [
    { href: hrefs.features, label: w.features },
    { href: hrefs.pricing, label: w.pricing },
    { href: hrefs.help, label: copy.help },
  ]
  return (
    <header className={`${s.root} hg-brand`} lang={locale} dir={dir} data-landing-header="">
      <div className={s.inner}>
        <a href={hrefs.home} className={s.logo} aria-label={w.homeLabel}>
          <HatchGrabWordmark alt="" width={168} height={37} className={s.logoImg} />
        </a>
        <nav className={s.nav}>
          {links.map(l => <a key={l.label} href={l.href} className={s.navLink}>{l.label}</a>)}
        </nav>
        <div className={s.actions}>
          <a href={hrefs.login} className={s.login}>{w.logIn}</a>
          <LandingCta className={s.tryFree}>{w.tryFree}</LandingCta>
          <details className={s.menu}>
            <summary className={s.menuButton} aria-label={copy.menu}><MenuIcon /></summary>
            <div className={s.menuPanel}>
              {links.map(l => <a key={l.label} href={l.href} className={s.menuLink}>{l.label}</a>)}
              <a href={hrefs.login} className={s.menuLink}>{w.logIn}</a>
            </div>
          </details>
        </div>
      </div>
    </header>
  )
}
