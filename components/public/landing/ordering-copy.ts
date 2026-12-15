// components/public/landing/ordering-copy.ts — landing-ordering-1 (9 December 2026, docs/landing-ordering-1-report.md)
// THE ORDERING SECTION'S WORDS (the section with the food-truck photo), IN ENGLISH — one object. Since Dominic's swap (9 Dec 2026) it
// reads "Built for food trucks, not restaurants." with the "Most ordering systems…" paragraph. The heading's orange words are `accent`
// parts (./accent-text.tsx). "Built for food trucks, not restaurants." exists translated as landing.does.title, without the orange part;
// it moves into the message files with a tag for it.
// ⚠️ TEMPORARY HOME, as the other new sections' copy. Pure data, no imports: safe for a public page (35.ap-1).

// landing-i18n-1 (9 Dec 2026): the heading is landingNew.ordering.heading (a NEW key: the live landing.does.title has no orange <o> part,
// and its value is never changed); the paragraph IS the live landing.does.lede (same words, same place); the alt is landingNew.
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/landing'
import { landingNewT, accentPartsOf, ACCENT_TAG } from './landing-new-words'

export interface OrderingCopy {
  /** landing-page-11 (Dominic, 10 Dec 2026): the eyebrow above the heading, "MADE FOR LIFE ON THE ROAD" (stored in sentence case,
   *  capitalised by CSS like the other eyebrows) — a NEW key, landingNew.ordering.eyebrow. */
  eyebrow: string
  /** The H2 as parts; `accent` parts are drawn in the brand orange (./accent-text.tsx). */
  heading: readonly { text: string; accent?: boolean }[]
  paragraph: string
  /** The photo's alt text. */
  photoAlt: string
}

export function orderingCopyFor(locale: string): OrderingCopy {
  const t = landingNewT(locale), live = translatorFor(locale, 'landing')
  // landing-page-8 (Dominic, 9 Dec 2026): the eyebrow "ORDER AHEAD, COLLECT WITH EASE" removed
  // Dominic, 9 Dec 2026: the heading and paragraph SWAPPED with the "What it does" section's (which now carries "Make ordering simple for
  // your customers.", the "Give customers the freedom…" paragraph and the link); the "BUILT FOR FOOD TRUCKS, NOT RESTAURANTS" line removed.
  return {
    eyebrow: t('ordering.eyebrow'),   // landing-page-11
    heading: accentPartsOf(t.markup('ordering.heading', ACCENT_TAG)),
    paragraph: live('does.lede'),
    // landing-i18n-2 (Dominic, 10 Dec 2026): the Sammich queue photo's alt is its own NEW key, landingNew.ordering.queuePhotoAlt —
    // "Customers queuing at a food truck’s serving window" in every language. (landingNew.ordering.photoAlt, the old photo's key, already
    // carried the same words since landing-i18n-1; it is kept, unread, as keys are only ever added.)
    photoAlt: t('ordering.queuePhotoAlt'),
  }
}

export const ORDERING_COPY: OrderingCopy = orderingCopyFor('en-GB')
