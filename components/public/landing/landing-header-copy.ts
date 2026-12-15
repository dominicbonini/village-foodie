// components/public/landing/landing-header-copy.ts — landing-hero-1 (8 December 2026, docs/landing-hero-1-report.md)
// THE NEW LANDING HEADER'S WORDS THAT HAVE NO EXISTING TRANSLATION KEY — English only, until they move into the message files.
// Everything else the header says comes from keys the live header already uses (landingNav: homeLabel, features, pricing, logIn;
// pricing.card.tryFree — the live pricing cards' "Try free"), so it is already translated in every language.
// Pure data, no imports: safe for a public page.
// landing-i18n-1 (9 Dec 2026): the words are keys now — landingNew.header.* (./landing-new-words.ts); client-safe.
import { landingNewT } from './landing-new-words'

export interface LandingHeaderCopy {
  /** The nav link to the help pages (the country's FAQ page; /contact where the country has none). No existing key. */
  help: string
  /** The phone menu button's accessible name. No existing key. */
  menu: string
}

export function landingHeaderCopyFor(locale: string): LandingHeaderCopy {
  const t = landingNewT(locale)
  return { help: t('header.help'), menu: t('header.menu') }
}

export const LANDING_HEADER_COPY: LandingHeaderCopy = landingHeaderCopyFor('en-GB')
