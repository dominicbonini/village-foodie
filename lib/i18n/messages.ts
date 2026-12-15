// lib/i18n/messages.ts — 🔴 HOW THE MESSAGE FILES LOAD (Language Phase 0, docs/language-phase-0-report.md §1).
//
// ⚠️ THE WHOLE CATALOGUE — FOR THE SERVER'S next-intl REQUEST CONFIG (lib/i18n/request.ts) AND THE HARNESSES. Since
// Language Phase 1b no client module imports this file: the browser reads one namespace at a time through
// lib/i18n/registry.ts, so a bundle carries only the words its files use (docs/language-phase-1b-report.md).
// messages/en-GB.json is the FULL base. messages/en-US.json holds ONLY the keys whose US
// wording differs, and is deep-merged OVER en-GB here — so a key the US file lacks shows the UK text, never a
// raw key. A later language is a full file of its own, checked for completeness by scripts/messages-parity.cjs.
// languages-1 (22 October 2026): the other locales' files come from lib/i18n/locale-files.ts, GENERATED from the one locale list
// (lib/i18n/locales.ts) — this file names no locale. A non-English base (LANGUAGE_BASES) is merged over en-GB the same way, so a
// key its file lacks shows the English (the last resort, listed by scripts/translation-check.cjs), never a raw key.
import enGB from '@/messages/en-GB.json'
import type { Messages } from 'next-intl'
import { DEFAULT_LOCALE, overrideChain, resolveLocale, type AppLocale } from './locales'
import { deepMerge, type Tree } from './merge'
import { LOCALE_FILES } from './locale-files'
/* i18n-dev-reload:dev-start */
// i18n-dev-reload (10 December 2026, docs/i18n-dev-reload-report.md): IN DEVELOPMENT, ON THE SERVER, messagesFor() reads the authored
// files from disk as they stand (./dev-files.ts), so a key added to messages/<locale>.json shows on the next page load with no restart.
// Without it, a running server kept its first copy: en-GB.json is a static import, each other file is required once and stored over its
// loader (fileOf), and CACHE keeps every merge. The test is a literal `process.env.NODE_ENV !== 'production'`, inlined to false and
// dropped by the production build — production runs exactly the code outside these blocks, with the same caches and no file reads.
import { devFileReading, devMessageFile } from './dev-files'
const DEV_CACHE = new Map<AppLocale, { parts: Tree[]; merged: Messages }>()
/** Dev only: messagesFor from the files on disk — en-GB.json, then each file of the chain that has a loader or words here (the same
 *  files as production); a file missing on disk falls back to production's copy. The merge is kept while every file is unchanged. */
function devMessagesFor(l: AppLocale): Messages {
  const parts: Tree[] = [devMessageFile(['en-GB.json']) ?? (enGB as Tree)]
  for (const x of overrideChain(l)) {
    if (!(x in OVERRIDES)) continue
    const o = devMessageFile([`${x}.json`]) ?? fileOf(x)
    if (o) parts.push(o)
  }
  const hit = DEV_CACHE.get(l)
  if (hit && hit.parts.length === parts.length && hit.parts.every((p, i) => p === parts[i])) return hit.merged
  const merged = parts.slice(1).reduce((acc, o) => deepMerge(acc, o), parts[0]) as unknown as Messages
  DEV_CACHE.set(l, { parts, merged })
  return merged
}
/* i18n-dev-reload:dev-end */

export { deepMerge }

// perf-1 (5 November 2026, docs/perf-1-report.md): a non-English file is a LOADER (lib/i18n/locale-files.ts), run the first time a
// request asks for that language — so a cold server holds the English files only. Its words, once loaded, are kept here.
const OVERRIDES = { ...LOCALE_FILES } as Partial<Record<AppLocale, unknown>>
const fileOf = (l: AppLocale): Tree | undefined => {
  const f = OVERRIDES[l]
  if (typeof f !== 'function') return f as Tree | undefined
  const tree = (f as () => unknown)() as Tree
  OVERRIDES[l] = tree
  return tree
}
const CACHE = new Map<AppLocale, Messages>()

/** Every message for a locale: en-GB itself, or en-GB with that locale's file merged over it — and, for a locale written
 *  over another (canada-1: en-CA over en-US, lib/i18n/locales.ts LOCALE_PARENT), its parent's file first. */
export function messagesFor(locale: string | null | undefined): Messages {
  const l = resolveLocale(locale)
  /* i18n-dev-reload:dev-start */
  if (process.env.NODE_ENV !== 'production' && devFileReading()) return devMessagesFor(l)
  /* i18n-dev-reload:dev-end */
  let m = CACHE.get(l)
  if (!m) {
    const overs = overrideChain(l).map(x => fileOf(x)).filter((o): o is Tree => !!o)
    m = (overs.length ? overs.reduce((acc, o) => deepMerge(acc, o), enGB as Tree) : enGB) as Messages
    CACHE.set(l, m)
  }
  return m
}

/** Only the namespaces a screen needs — what a layout's provider sends to the browser. */
export function pickNamespaces(messages: Messages, namespaces: readonly string[]): Messages {
  const all = messages as unknown as Tree
  return Object.fromEntries(namespaces.filter(n => n in all).map(n => [n, all[n]])) as unknown as Messages
}

export const BASE_MESSAGES: Messages = messagesFor(DEFAULT_LOCALE)

/** perf-1: the authored non-English files loaded so far (each is required the first time a request asks for its language) —
 *  read-only, for scripts/perf-1.cjs. */
export function loadedLocaleFiles(): string[] {
  return (Object.keys(OVERRIDES) as AppLocale[]).filter(l => !l.startsWith('en-') && typeof OVERRIDES[l] !== 'function').sort()
}
