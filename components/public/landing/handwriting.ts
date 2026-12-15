// components/public/landing/handwriting.ts — landing-sections-perf-1 (8 December 2026, docs/landing-sections-perf-1-report.md)
// WHICH LANGUAGES THE HANDWRITTEN PARTS (the chalkboard, the social-post sketch) MAY WRITE IN CAVEAT.
//
// Caveat draws Latin, Latin Extended and Cyrillic (Google's subsets: latin, latin-ext, cyrillic, cyrillic-ext) — nothing else, not even
// Vietnamese (no `vietnamese` subset). Derived from the project's only language list, lib/i18n/locales.ts LOCALES (58 language bases on
// 8 Dec 2026), and the scripts its header records: sr-RS, bs-BA and uz-UZ are written in Latin, mn-MN and kk-KZ in Cyrillic.
// For every other language the handwritten parts keep the page's own font for that language — the landing's body font, and on a public
// page that language's script font (lib/public-script.ts) — and the Caveat file is never requested. The same fixed line heights apply,
// so nothing shifts either way.
// 🔴 A LANGUAGE NOT IN EITHER LIST GETS NO CAVEAT (the safe answer: a missing glyph would fall back letter by letter, mid-word).
// scripts/landing-sections-perf-1.cjs fails when a base in LOCALES is in neither list, so a new language is classified on purpose.
// Pure, no imports: safe for a public page (35.ap-1).

/** Language bases whose script Caveat draws (Latin or Cyrillic). */
export const CAVEAT_BASES: readonly string[] = [
  'az', 'bg', 'bs', 'ca', 'cs', 'da', 'de', 'en', 'es', 'et', 'fi', 'fil', 'fr', 'hr', 'hu', 'id', 'is', 'it', 'kk', 'lt', 'lv', 'mk', 'mn',
  'ms', 'nb', 'nl', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sq', 'sr', 'sv', 'sw', 'tr', 'uk', 'uz',
]

/** Language bases whose script Caveat does not draw: Ethiopic, Arabic, Bengali, Greek, Hebrew, Devanagari, Armenian, Japanese, Georgian,
 *  Khmer, Korean, Lao, Sinhala, Tamil, Thai, Vietnamese (Latin, but beyond Caveat's subsets) and Chinese. */
export const NO_CAVEAT_BASES: readonly string[] = ['am', 'ar', 'bn', 'el', 'he', 'hi', 'hy', 'ja', 'ka', 'km', 'ko', 'lo', 'ne', 'si', 'ta', 'th', 'ur', 'vi', 'zh']

/** True when the handwritten parts may write in Caveat for this locale (e.g. 'en-GB', 'pl-PL', 'ru-KZ'); false for any other. */
export function handwritesInCaveat(locale: string | null | undefined): boolean {
  const base = String(locale ?? '').toLowerCase().split(/[-_]/)[0]
  return CAVEAT_BASES.includes(base)
}
