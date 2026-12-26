// components/public/landing/more-built-in-copy.ts — landing-page-7 (9 December 2026, docs/landing-page-7-report.md)
// "AND THERE'S MORE" — THE SECTION'S NEW WORDS, IN ENGLISH (the wording in Dominic's briefs; "more" in the orange, his note; landing-page-8:
// the heading, the line and the schedule card reworded; the schedule card's title "Automatic schedule imports", Dominic's later note).
// (Until website-features-1 one word was a live key, the "Staff logins" card title — that card came off the landing on 26 Dec 2026.)
// ⚠️ TEMPORARY HOME, as the other new sections' copy, until the message files have it. The cards are checked against the /features table
// (lib/feature-table.ts): every one is a live row (report §1). The "Coming soon" line was taken off (Dominic, 9 Dec 2026).
// Pure data, no imports: safe for a public page (35.ap-1).

// landing-i18n-1 (9 Dec 2026): the words are keys now — landingNew.more.* (new keys: the card titles differ from the /features rows'
// wording) — plus the live Staff logins title, still read in MoreBuiltIn.tsx (title: null).
import { landingNewT, accentPartsOf, ACCENT_TAG } from './landing-new-words'

/** Which icon a card shows (lucide-react, the project's icon set — MoreBuiltIn.tsx maps these). */
export type MoreIcon = 'package' | 'tag' | 'lock' | 'printer' | 'users' | 'trendingUp' | 'calendarCheck' | 'shieldCheck' | 'gift' | 'star'

export interface MoreBuiltInCopy {
  /** The small orange capitals above the heading (landing-page-10). */
  eyebrow: string
  /** The heading as parts; `accent` parts are the orange highlight. */
  heading: readonly { text: string; accent?: boolean }[]
  line: string
  /** The eight cards, in order. `title: null` takes the live key named in MoreBuiltIn.tsx (the Staff logins card). */
  cards: readonly { icon: MoreIcon; title: string | null; text: string }[]
  /** → the country's /features page. A trailing "→" is drawn as "←" on right-to-left pages (landing-page-8). */
  link: string
}

/** website-features-1: what card 7 may say about accounting. `sage` — Sage's files are offered in the page's country (lib/accounting/offer.ts
 *  SAGE_COUNTRIES: GB and IE); `connection` — the Xero / QuickBooks connection is switched on (lib/accounting/connection-shown.ts). */
export interface MoreBuiltInOptions { sage?: boolean; connection?: boolean }

export function moreBuiltInCopyFor(locale: string, opts: MoreBuiltInOptions = {}): MoreBuiltInCopy {
  const t = landingNewT(locale)
  // website-features-1 (Dominic, 26 Dec 2026, Q2 B): "Sales files ready for …" while the connection is off; "Sales sent to Xero or QuickBooks
  // automatically…" once it is on. Sage is named only where its files are offered (GB, IE).
  const profitKey = opts.connection ? (opts.sage ? 'more.profitTextSent' : 'more.profitTextSentNoSage') : (opts.sage ? 'more.profitText' : 'more.profitTextNoSage')
  return {
    // site-look-1 C (Dominic, 9 Dec 2026): was "And there’s more." / "Everything else a busy truck needs, in one place."
    eyebrow: t('more.eyebrow'),   // landing-page-10 (Dominic, 10 Dec 2026)
    heading: accentPartsOf(t.markup('more.heading', ACCENT_TAG)),
    line: t('more.line'),
    cards: [
      { icon: 'package', title: t('more.stockTitle'), text: t('more.stockText') },
      { icon: 'tag', title: t('more.dealsTitle'), text: t('more.dealsText') },
      { icon: 'lock', title: t('more.eventsTitle'), text: t('more.eventsText') },
      // Dominic, 9 Dec 2026: "your own" printer (the /features footnote: a compatible printer, not supplied)
      { icon: 'printer', title: t('more.printingTitle'), text: t('more.printingText') },
      // website-features-1 (Dominic, 26 Dec 2026): the bottom row is Loyalty cards, Google reviews, Profit, forecasts & accounting (was "Profit &
      // reports") and Certificates & reminders — Staff logins and Automatic schedule import come off the cards (they stay /features rows).
      { icon: 'gift', title: t('more.loyaltyTitle'), text: t('more.loyaltyText') },
      { icon: 'star', title: t('more.reviewsTitle'), text: t('more.reviewsText') },
      { icon: 'trendingUp', title: t('more.profitTitle'), text: t(profitKey) },
      // landing-page-10 (Dominic, 10 Dec 2026): stock, events (new title) and certificates reworded in place
      { icon: 'shieldCheck', title: t('more.certificatesTitle'), text: t('more.certificatesText') },
    ],
    link: t('more.link'),
  }
}

export const MORE_BUILT_IN_COPY: MoreBuiltInCopy = moreBuiltInCopyFor('en-GB', { sage: true })
