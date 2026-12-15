// components/public/landing/caveat-font.ts — what-it-does-1 (8 December 2026); subsets widened by landing-sections-perf-1 (8 December 2026,
// docs/landing-sections-perf-1-report.md)
// THE ONE next/font instance of Caveat, shared by every landing section that writes by hand: the chalkboard (ChalkboardToMenu.tsx)
// and the social-post sketch (WhatItDoes.tsx). One instance = one @font-face family, so a page with both sections never loads Caveat twice.
//
// 🔴 §87.1: Caveat is an AGREED EXCEPTION to the landing's font budget (Dominic, 7 Dec 2026, V16.45), on condition it loads late. The
// sections never put Caveat on the page themselves: the server HTML only carries its family as a CSS variable (--hand-font), used by a
// rule that matches once the section's island sets data-chalk="1" near the viewport — and a browser fetches a webfont only when text
// using it is laid out.
// SUBSETS (landing-sections-perf-1): latin, latin-ext, cyrillic, cyrillic-ext — every script Caveat draws. Each subset is its own file
// with its own unicode-range, so a visitor downloads only the files their text needs (English: latin; Polish: + latin-ext; Russian:
// cyrillic + latin for "£"). `subsets` only chooses what next/font would PRELOAD, and nothing is preloaded. Languages Caveat cannot draw
// never get it at all (./handwriting.ts). Weights 500 and 700, display: swap.
// Pure next/font, no other import: safe for a public page (35.ap-1).
import { Caveat } from 'next/font/google'

export const caveat = Caveat({ subsets: ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext'], weight: ['500', '700'], display: 'swap', preload: false })
