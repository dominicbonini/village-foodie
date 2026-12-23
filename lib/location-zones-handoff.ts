// lib/location-zones-handoff.ts — country-detection-fixes (23 December 2026, open item 139, docs/country-detection-fixes-report.md §4):
// THE LOCATION STRIP'S ZONE MAP, SENT ONCE PER PAGE. Client-safe (no imports).
//
// Before, the map rode on the strip as `data-z` / `data-hz`, and every attribute a server component writes is ALSO serialised into the RSC
// payload, so the ≈5 KB map reached the browser twice. Now:
//   1. the strip (a server component) builds the map text and hands it over here under a short key (`putZoneText`);
//   2. a tiny client component beside it (LocationZones) receives only that key as its prop, and during the server render picks the text up
//      (`takeZoneText`) and inserts `<script>self.__hgz="…"</script>` into the page's <head> with Next's useServerInsertedHTML — HTML only,
//      never in the RSC payload (the mechanism CSS-in-JS libraries use for their style tags);
//   3. the strip's inline script reads `self.__hgz` — the <head> is parsed before the strip, so the map is there before the first paint.
// 🔴 The server-component pass and the HTML pass run in the same Node process but load this module separately (two module layers), so the
//   hand-over goes through one process-wide slot on globalThis. The map is the same for every visitor (country_settings only — nothing about
//   the visitor), keyed by its own hash, and the slot keeps the last few maps only. No map found → no script → the strip simply has no
//   time-zone opinion (rule c works as before; rule d and the 134 exception stay silent) — never an error.

const SLOT = Symbol.for('hatchgrab.locationZones')
const KEEP = 8

type Slot = Map<string, string>
function slot(): Slot {
  const g = globalThis as unknown as Record<symbol, Slot | undefined>
  return (g[SLOT] ??= new Map())
}

/** A short, stable key for a map text: FNV-1a 32-bit in hex, plus the length. */
export function zoneTextKey(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return `${h.toString(16)}-${text.length.toString(36)}`
}

/** Server-component side: file the map text, return its key (the only thing the client component's props carry). */
export function putZoneText(text: string): string {
  const k = zoneTextKey(text)
  const s = slot()
  s.delete(k); s.set(k, text)
  while (s.size > KEEP) s.delete(s.keys().next().value as string)
  return k
}

/** HTML-pass side: the map text filed under this key, or null. */
export function takeZoneText(k: string): string | null {
  const v = slot().get(k)
  return typeof v === 'string' ? v : null
}

/** The <head> script's body: `self.__hgz="…"` (JSON string, "<" escaped so it can never close the script). */
export function zoneScriptBody(text: string): string {
  return `self.__hgz=${JSON.stringify(text).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')}`
}
