// lib/flags.ts — a country's flag as a small image, for the country menus (Phase 2D-1). SERVER-ONLY.
// 🔴 FROM A MAINTAINED PACKAGE, NEVER EMOJI: country-flag-icons, pinned exactly in package.json. The SVGs are
// read HERE, on the server, and only the flags actually shown travel to a browser — the marketing country menu as static file
// addresses (flagPath, vercel-usage-2), the sign-up and Admin pickers as data URIs (flagDataUri) — so the client bundle never
// carries the whole set.
import 'server-only'
import * as FLAGS from 'country-flag-icons/string/3x2'

/** vercel-usage-2 (30 December 2026, docs/vercel-usage-2-report.md): THE FLAG AS A STATIC FILE — `/flags/3x2/<CODE>.svg`, the same
 *  SVG (public/flags/3x2/ is written from this package's strings, byte for byte; scripts/vercel-usage-2.cjs checks every file), served
 *  by the CDN. The country picker used data URIs: 211 of them, ~190 KB, once in the HTML and again in the RSC payload of every
 *  marketing page — half of each page and of every ISR write. Null for a code the package does not know (as flagDataUri). */
export function flagPath(code: string): string | null {
  const k = code.toUpperCase()
  return /^[A-Z]{2}$/.test(k) && typeof (FLAGS as unknown as Record<string, string | undefined>)[k] === 'string' ? `/flags/3x2/${k}.svg` : null
}

/** `data:` URI of the country's 3:2 flag, or null for a code the package does not know. (The sign-up and Admin pickers still use it.) */
export function flagDataUri(code: string): string | null {
  const svg = (FLAGS as unknown as Record<string, string | undefined>)[code.toUpperCase()]
  return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null
}
