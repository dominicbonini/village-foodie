// components/public/landing/closing-copy.ts — landing-page-2 (9 December 2026, docs/landing-page-2-report.md)
// THE CLOSING PANEL'S NEW WORDS, IN ENGLISH (the wording agreed with Dominic). The button ("Upload my menu →", landing.hero.cta) and the
// three trust items (landing.trust.*) are the live keys, read in ClosingPanel.tsx. ⚠️ TEMPORARY HOME, as the other new sections' copy.
// Pure data, no imports: safe for a public page (35.ap-1).
// landing-i18n-1 (9 Dec 2026): the words are keys now — landingNew.closing.* (new keys: the line differs from the live
// landing.hero.ctaNote, and the heading carries the orange <o> part).
import { landingNewT, accentPartsOf, ACCENT_TAG } from './landing-new-words'

export interface ClosingCopy {
  /** The heading as parts; `accent` parts are the orange highlight. */
  heading: readonly { text: string; accent?: boolean }[]
  line: string
  /** "Got a question?" and the link's words. */
  question: string
  questionLink: string
}

export function closingCopyFor(locale: string): ClosingCopy {
  const t = landingNewT(locale)
  return {
    heading: accentPartsOf(t.markup('closing.heading', ACCENT_TAG)),
    line: t('closing.line'),
    question: t('closing.question'),
    questionLink: t('closing.questionLink'),
  }
}

export const CLOSING_COPY: ClosingCopy = closingCopyFor('en-GB')
