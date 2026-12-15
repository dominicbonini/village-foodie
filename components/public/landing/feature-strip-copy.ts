// components/public/landing/feature-strip-copy.ts — landing-ordering-1 (9 December 2026, docs/landing-ordering-1-report.md)
// THE FOUR-ICON FEATURE STRIP'S NEW WORDS, IN ENGLISH. landing-page-2 (9 Dec 2026): the four items are now devices, no signal, payments
// and set-up. Two headings already exist, translated, as the live landing's "What it does" tile titles (landing.does.devicesTitle,
// does.offlineTitle): FeatureStrip.tsx featureStripCopyFor() reads those in the page's language and lays them over this object. The rest —
// "Paid straight to you", "Set up in minutes" and the four short lines — is new and English-only until the message files have it.
// ⚠️ TEMPORARY HOME, as the other new sections' copy. Pure data, no imports: safe for a public page (35.ap-1).

// landing-i18n-1 (9 Dec 2026): the words are keys now — landingNew.strip.* — plus the two live headings (landing.does.devicesTitle,
// offlineTitle without its full stop), read in FeatureStrip.tsx featureStripCopyFor().
import { landingNewT } from './landing-new-words'

export interface FeatureStripItem {
  heading: string
  /** The short line under the heading (desktop only; phones show the icon and heading). */
  line: string
}

/** The strip's words, in order: devices, social media, WhatsApp, no signal. */
export interface FeatureStripCopy {
  /** The strip's accessible name (it is a list of four features). */
  label: string
  items: readonly [FeatureStripItem, FeatureStripItem, FeatureStripItem, FeatureStripItem]
}

/** The strip's own words; the devices, WhatsApp and no-signal headings are left empty here — FeatureStrip.tsx lays the live keys over them.
 *  landing-page-13 (Dominic, 10 Dec 2026): the designer's four, the SAME in every country — landing-page-12's payments variant ("Paid
 *  upfront" / "Orders before you open") and "15-minute setup" are gone from the strip (offersOnlineCardPayments() itself untouched). NEW keys
 *  strip.socialTitle / socialLine / whatsappLine; devicesLine and offlineLine as before. The unused strip keys (paidTitle, paidLine,
 *  setupTitle, setupLine, setupFast*, paidUpfront*, orderAhead*) stay in the message files, read by nothing. */
export function featureStripOwnCopyFor(locale: string): FeatureStripCopy {
  const t = landingNewT(locale)
  return {
    label: t('strip.label'),
    items: [
      // Dominic, 9 Dec 2026: "No signal" last
      { heading: '', line: t('strip.devicesLine') },
      { heading: t('strip.socialTitle'), line: t('strip.socialLine') },
      { heading: '', line: t('strip.whatsappLine') },
      { heading: '', line: t('strip.offlineLine') },
    ],
  }
}
