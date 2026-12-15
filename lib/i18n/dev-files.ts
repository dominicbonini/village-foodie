// lib/i18n/dev-files.ts — i18n-dev-reload (10 December 2026, docs/i18n-dev-reload-report.md)
// 🔴 DEVELOPMENT ONLY, ON THE SERVER: read a message file from disk as it stands now, so a key added or edited shows on the next page
// load with no dev-server restart (and no scripts/split-messages.cjs run). Both lib/i18n/registry.ts (one namespace at a time) and
// lib/i18n/messages.ts (whole files) read the AUTHORED files, messages/<locale>.json, and fall back to their own loading when it says no.
//
// It answers `undefined` — "not reading files, use the normal path" — in PRODUCTION (process.env.NODE_ENV is inlined as 'production'
// at build, so the first line returns and nothing else here runs), in the BROWSER (typeof window), and wherever Node's built-ins are
// out of reach (an edge runtime). It imports nothing: node:fs and node:path are fetched at run time with process.getBuiltinModule, so
// no bundle (browser, edge or server) ever resolves them and a client bundle that carries the registry carries no Node module.
//
// A file is parsed again only when its modification time or size changes; until then the SAME object is returned, so callers can
// keep a merge while every part of it is the same object. A file being written (bad JSON for a moment) keeps its last good words.
//
// 🔴 PRECOMPILED, AS THE BUNDLE'S COPY: next.config.ts sets next-intl's `experimental.messages.precompile: true`, so every JSON file
// under messages/ is imported already compiled (next-intl's catalog loader runs icu-minify/compile on each message) and the
// formatter is next-intl's format-only one. A raw string read from disk would show "{count}" and plurals unformatted — so each file is
// compiled here with the same icu-minify/compile, fetched at run time from node_modules (createRequire, invisible to the bundler). If
// precompile is ever switched off in next.config.ts, switch it off here too (scripts/i18n-dev-reload-check.cjs a6 fails until then).
import type { Tree } from './merge'

type Fs = typeof import('node:fs')
type Path = typeof import('node:path')
interface Reader { root: string; fs: Fs; path: Path; compile: (message: string) => unknown; seen: Map<string, { mtimeMs: number; size: number; tree: Tree | null }> }
let reader: Reader | null | undefined

function readerOf(): Reader | null {
  if (reader !== undefined) return reader
  const getBuiltin = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } }).process?.getBuiltinModule
  const fs = getBuiltin?.('node:fs') as Fs | undefined, path = getBuiltin?.('node:path') as Path | undefined
  const nodeModule = getBuiltin?.('node:module') as typeof import('node:module') | undefined
  let compile: ((message: string) => unknown) | undefined
  try {
    const m = nodeModule?.createRequire(path ? path.join(process.cwd(), 'package.json') : '/')('icu-minify/compile') as { default?: unknown }
    compile = (typeof m === 'function' ? m : m?.default) as typeof compile
  } catch { compile = undefined }   // no compiler → no disk reading: the normal path, as before
  reader = fs && path && typeof compile === 'function' ? { root: path.join(process.cwd(), 'messages'), fs, path, compile, seen: new Map() } : null
  return reader
}

/** True when message files are read from disk on each ask: development, on the server, with Node's built-ins. */
export function devFileReading(): boolean {
  if (process.env.NODE_ENV === 'production' || typeof window !== 'undefined') return false
  return readerOf() !== null
}

/** A message file under messages/ (e.g. ['ns', 'de-DE', 'landingNew.json'] or ['en-GB.json']) as it stands on disk: its tree, null
 *  when the file does not exist, or undefined when files are not read (production, the browser) — then use the normal path. */
export function devMessageFile(parts: readonly string[]): Tree | null | undefined {
  if (process.env.NODE_ENV === 'production' || typeof window !== 'undefined') return undefined
  const r = readerOf()
  if (!r) return undefined
  const file = r.path.join(r.root, ...parts)
  let st: { mtimeMs: number; size: number }
  try { st = r.fs.statSync(file) } catch { r.seen.delete(file); return null }
  const hit = r.seen.get(file)
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.tree
  try {
    // through JSON once more, as next-intl's loader does (`JSON.parse(…)` in the module it emits): icu-minify builds plural/select
    // branches as null-prototype objects, which React will not pass from a server component to a client one
    const tree = JSON.parse(JSON.stringify(compileTree(JSON.parse(r.fs.readFileSync(file, 'utf8')) as Tree, r.compile))) as Tree
    r.seen.set(file, { mtimeMs: st.mtimeMs, size: st.size, tree })
    return tree
  } catch {
    return hit ? hit.tree : null   // mid-write: keep the last good words until the file parses again
  }
}

/** Every message string compiled, the tree's shape kept — what next-intl's catalog loader hands a JSON import (precompileMessages),
 *  which also leaves out an object holding no message (en-GB.json's empty "planNames": {}). */
function compileTree(tree: Tree, compile: (message: string) => unknown): Tree {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(tree)) {
    if (typeof v === 'string') { out[k] = compile(v); continue }
    const sub = compileTree(v, compile)
    if (Object.keys(sub).length > 0) out[k] = sub
  }
  return out as Tree
}

const EMPTY: Tree = {}   // a plain literal (no call), so a production bundle drops it with the rest of this file
/** One namespace of an AUTHORED file, messages/<locale>.json, as it stands — exactly what scripts/split-messages.cjs would write to
 *  messages/ns/<locale>/<namespace>.json (it only slices the file by namespace), so in development an edit shows without running the
 *  split either. {} when the file has no such namespace, null when there is no such file, undefined when files are not read. */
export function devNamespaceFile(locale: string, namespace: string): Tree | null | undefined {
  if (process.env.NODE_ENV === 'production' || typeof window !== 'undefined') return undefined
  const file = devMessageFile([`${locale}.json`])
  if (!file) return file
  const w = file[namespace]
  return typeof w === 'object' && w !== null ? w : EMPTY
}
