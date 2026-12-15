// components/public/landing/more-built-in-copy.ts — landing-page-7 (9 December 2026, docs/landing-page-7-report.md)
// "AND THERE'S MORE" — THE SECTION'S NEW WORDS, IN ENGLISH (the wording in Dominic's briefs; "more" in the orange, his note; landing-page-8:
// the heading, the line and the schedule card reworded; the schedule card's title "Automatic schedule imports", Dominic's later note).
// One word is a live key, read in MoreBuiltIn.tsx and so already translated: the "Staff logins" card title (comparison.features.staff.label).
// ⚠️ TEMPORARY HOME, as the other new sections' copy, until the message files have it. The cards are checked against the /features table
// (lib/feature-table.ts): every one is a live row (report §1). The "Coming soon" line was taken off (Dominic, 9 Dec 2026).
// Pure data, no imports: safe for a public page (35.ap-1).

// landing-i18n-1 (9 Dec 2026): the words are keys now — landingNew.more.* (new keys: the card titles differ from the /features rows'
// wording) — plus the live Staff logins title, still read in MoreBuiltIn.tsx (title: null).
import { landingNewT, accentPartsOf, ACCENT_TAG } from './landing-new-words'

/** Which icon a card shows (lucide-react, the project's icon set — MoreBuiltIn.tsx maps these). */
export type MoreIcon = 'package' | 'tag' | 'lock' | 'printer' | 'users' | 'trendingUp' | 'calendarCheck' | 'shieldCheck'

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

export function moreBuiltInCopyFor(locale: string): MoreBuiltInCopy {
  const t = landingNewT(locale)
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
      { icon: 'users', title: null, text: t('more.staffText') },
      { icon: 'trendingUp', title: t('more.profitTitle'), text: t('more.profitText') },
      // landing-page-10 (Dominic, 10 Dec 2026): stock, events (new title), imports (new title) and certificates reworded in place
      { icon: 'calendarCheck', title: t('more.importsTitle'), text: t('more.importsText') },
      { icon: 'shieldCheck', title: t('more.certificatesTitle'), text: t('more.certificatesText') },
    ],
    link: t('more.link'),
  }
}

export const MORE_BUILT_IN_COPY: MoreBuiltInCopy = moreBuiltInCopyFor('en-GB')
