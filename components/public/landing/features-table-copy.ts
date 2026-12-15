// components/public/landing/features-table-copy.ts — site-look-1 (9 December 2026, docs/site-look-1-report.md)
// The words of /features' compact plan table (FeaturesPlanTable.tsx) that have no live key — English, as the new landing's other copy
// files (landing-page-6's list of untranslated strings). `perMonth` and `soon` are used on English pages only; every other language
// reads the live keys (planTable.perMonth without its price, planTable.cell.comingSoon). No live key says "the trial includes everything"
// on its own (planTable.meta.description carries it inside the page description), so the note is new copy.
// landing-i18n-1 (9 Dec 2026): the words are keys now — landingNew.features.* — in every language ({months} an ICU argument; a language
// may pluralise it). FeaturesPlanTable reads them through featuresTableCopyFor; the English constant stays for the dev pages.
import { landingNewT } from './landing-new-words'

export interface FeaturesTableCopy {
  /** {months} = the trial length from the plan data (offerTrialMonths) — the first {…} is replaced, so a pseudo-localised copy works too.
   *  landing-i18n-2 (10 Dec 2026): landingNew.features.trialLine — the note WITHOUT the 🎁 (site-look-2), a new key (trialNote kept, unread). */
  trialNote: string
  perMonth: string
  soon: string
  hint: string
  /** landing-i18n-2: shorter feature names for the PHONE rows only (site-look-2 Decision 1B), by plan-feature row id — every language. */
  phoneRows: Readonly<Record<string, string>>
}

/** The plan-feature rows that have a shorter phone name (landingNew.features.phoneRow.<id>). */
const PHONE_ROW_IDS = ['messenger_instagram_replies'] as const

/** `months` given: the note with the trial length filled in; without it (the English constant for the dev pages), a literal "{months}"
 *  where the number goes — the table fills it. */
export function featuresTableCopyFor(locale: string, months?: number): FeaturesTableCopy {
  const t = landingNewT(locale)
  return {
    trialNote: months == null ? t('features.trialLine', { months: 9 }).replace('9', '{months}') : t('features.trialLine', { months }),
    perMonth: t('features.perMonth'),
    soon: t('features.soon'),
    hint: t('features.hint'),
    phoneRows: Object.fromEntries(PHONE_ROW_IDS.map(id => [id, t(`features.phoneRow.${id}`)])),
  }
}

export const FEATURES_TABLE_COPY: FeaturesTableCopy = featuresTableCopyFor('en-GB')

/** site-look-2 Decision 1B (Dominic, 9 Dec 2026): "Messenger & Instagram auto-replies" took three lines at 390px, so the PHONE rows use a
 *  shorter name (the desktop table keeps the live one). landing-i18n-2 (10 Dec 2026): it is the key landingNew.features.phoneRow.<id> in every
 *  language (was English pages only, PHONE_ROW_NAMES_EN) — read through featuresTableCopyFor(...).phoneRows. */
