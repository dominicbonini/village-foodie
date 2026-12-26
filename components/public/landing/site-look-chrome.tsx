// components/public/landing/site-look-chrome.tsx — site-look-1 (9 December 2026, docs/site-look-1-report.md)
// THE "NEW LOOK" KIT FOR components/landing/MarketingFrame.tsx — imported by the frame on every page but the landing. release-17
// (16 December 2026): in production too, where the switch is always ON (it was dev-only and OFF in production until then).
//   • siteLook() — the switch (site-look.ts: ON in production; in development ON unless the cookie hg-look=old);
//   • newChrome() — with the switch ON, the new landing header and footer in place of the live LandingNav / LandingFooter, the new
//     header's pop-up ("Try free" → UploadPopup), and the chrome class for site-look.css;
//   • toggle() — the dev-only on / off pill (SiteLookToggle.tsx), on every marketing page (the frame calls it outside production only).
// The header's targets are the live header's on a sub-page: the logo → the country's landing, Features → its /features, Pricing → the
// landing's #pricing, Help → the country's FAQ page (else /contact), Log in → /login. The footer is fed exactly as the live one.
import type { ReactNode } from 'react'
import type { VisitorCountry } from '@/lib/visitor-country'
import type { FooterComparison } from '@/components/landing/LandingFooter'
import { contactHref } from '@/lib/contact-topics'
import { isRtlLang } from '@/lib/public-script'
import { LandingHeader, landingHeaderWordsFor } from './LandingHeader'
import { landingHeaderCopyFor } from './landing-header-copy'
import { LandingFooter as NewLandingFooter } from './LandingFooter'
import { UploadPopupHost } from './UploadPopupHost'
import { UPLOAD_POPUP_COPY } from './upload-popup-copy'
import { pseudoCopy } from './pseudo-locale'
import { SiteLookToggle } from './SiteLookToggle'
import { LocationBanner } from './LocationBanner'   // demo-email, Part 5
import './site-look.css'

export { siteLook } from './site-look'

export function newChrome({ visitor, locale, landingHref, comparison, apps, faqHref, pseudo, loyaltyPage = false }: {
  visitor: VisitorCountry
  locale: string
  landingHref: string | undefined
  comparison: FooterComparison | undefined
  apps: { ios: boolean; android: boolean } | undefined
  faqHref: string | null | undefined
  pseudo: boolean
  /** website-features-1: the footer's "Loyalty cards" link (the page is offered in this country) */
  loyaltyPage?: boolean
}): { nav: ReactNode; footer: ReactNode; popup: ReactNode; chromeClass: string } {
  const ps = <T,>(v: T): T => (pseudo ? pseudoCopy(v) : v)
  const dir = isRtlLang(locale) ? 'rtl' : 'ltr'
  const hrefs = { home: landingHref || '#', features: visitor.paths.features, pricing: `${landingHref ?? ''}#pricing`, help: faqHref ?? contactHref('general'), login: '/login' }
  return {
    // demo-email (23 December 2026, Part 5): the location strip ABOVE the header (hidden unless its script shows it). One slot: the header
    // and the strip are a fragment in the nav's place, so the page's other children keep their positions (and their React ids).
    nav: <><LocationBanner visitor={visitor} locale={locale} /><LandingHeader locale={locale} dir={dir} hrefs={hrefs} words={ps(landingHeaderWordsFor(locale))} copy={ps(landingHeaderCopyFor(locale))} /></>,
    footer: <NewLandingFooter landingHref={landingHref} featuresHref={visitor.paths.features} country={visitor.menu} locale={locale}
      comparison={comparison} apps={apps} faqHref={faqHref ?? undefined} loyaltyPage={loyaltyPage} />,
    popup: <UploadPopupHost dir={dir} locale={locale} pseudo={pseudo} copy={ps(UPLOAD_POPUP_COPY)} />,
    chromeClass: 'hg-look-new',
  }
}

export const toggle = (on: boolean) => <SiteLookToggle on={on} />
