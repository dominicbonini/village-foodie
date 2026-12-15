// components/public/landing/landing-new-words.ts — landing-i18n-1 (9 December 2026, docs/landing-i18n-1-report.md)
// THE NEW LANDING'S WORDS COME FROM ONE NAMESPACE, `landingNew` (messages/<locale>.json), plus the live keys whose wording and place
// are the same (each copy file names the ones it borrows). Every *-copy.ts builds its object with `xxxCopyFor(locale)`, and its
// English constant is `xxxCopyFor('en-GB')` — so an English page reads exactly as before, now from messages/en-GB.json.
// CLIENT-SAFE: translatorFor and the catalog module only (the upload pop-up and the /features rows build words in the browser).
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/landingNew'
import type { AccentPart } from './accent-text'

/** The `landingNew` translator for a locale (English variants and regional languages resolve through lib/i18n/locales.ts). */
export const landingNewT = (locale: string | null | undefined) => translatorFor(locale, 'landingNew')
export type LandingNewT = ReturnType<typeof landingNewT>

const OPEN = '\u0001', CLOSE = '\u0002'
/** A message's <o>…</o> spans as AccentText parts (the orange words). The messages are precompiled, so t.markup renders the tags
 *  as marker characters, which are split here (as HeroOrderDemo's title). */
export function accentPartsOf(marked: string): AccentPart[] {
  const parts: AccentPart[] = []
  const re = new RegExp(`${OPEN}([^${CLOSE}]*)${CLOSE}`, 'g')
  let at = 0
  for (let m = re.exec(marked); m; m = re.exec(marked)) {
    if (m.index > at) parts.push({ text: marked.slice(at, m.index) })
    if (m[1]) parts.push({ text: m[1], accent: true })
    at = m.index + m[0].length
  }
  if (at < marked.length) parts.push({ text: marked.slice(at) })
  return parts
}
export const ACCENT_TAG = { o: (c: string) => `${OPEN}${c}${CLOSE}` }

/** An English locale (en-GB and every English variant): the sample times and dates stay exactly as the English design wrote them. */
export const isEnglishLocale = (locale: string | null | undefined) => !locale || /^en(-|$)/i.test(locale)

/** A hyphen inside a word may not end a line (landing-page-8's "no hyphenated breaks"): a word joiner after it. */
export const noHyphenBreak = (text: string) => text.replace(/-(?=\p{L})/gu, '-⁠')
