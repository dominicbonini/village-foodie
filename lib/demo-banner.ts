// lib/demo-banner.ts — demo-v3-2 (14 December 2026, docs/demo-v3-2-report.md)
// The demo's 44px banner (the order page's "Demo · Customer view", the walkthrough phone's "Demo · Your screen") must be ONE line at
// 320px with its "Start free →" button never cut. demo-v3-1 fitted 18 languages by shortening the BUTTON ("Free →"); Dominic
// (14 Dec 2026): the button says the language's normal "Start free →" everywhere, and in those 18 languages the LABEL is shortened
// instead, to the marker alone ("Demo"). Matched by language, so a regional locale follows its base (ru-KG → ru, sr-ME → sr).
// Every other language keeps "<marker> · <view>". Pure: safe on the server and the client.
import { languageOf } from '@/lib/i18n/locales'

/** The languages whose demo banner shows only the marker (the 18 whose button demo-v3-1 had shortened). */
export const DEMO_BANNER_MARKER_ONLY: ReadonlySet<string> = new Set([
  'bg', 'ca', 'el', 'fi', 'fil', 'hy', 'ka', 'lt', 'lv', 'mk', 'ru', 'sk', 'sl', 'sr', 'sw', 'ta', 'uk', 'vi',
])

/** The banner's words: "Demo · Customer view" / "Demo · Your screen", or just "Demo" in DEMO_BANNER_MARKER_ONLY's languages. */
export function demoBannerLabel(locale: string | null | undefined, marker: string, view: string): string {
  return DEMO_BANNER_MARKER_ONLY.has(languageOf(locale)) ? marker : `${marker} · ${view}`
}
