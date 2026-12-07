// lib/admin-format.ts — demo-kitchen-3 (7 December 2026, docs/demo-kitchen-3-report.md): the two formats Admin › Demos and
// Admin › Trucks share, so a row reads the same on both tabs and on any admin's machine.
//   • whenUK  — the date AND time on UK time (Europe/London), whatever the viewer's clock: "6 Dec 2026, 19:15" (Safari writes
//               "6 Dec 2026 at 19:15" — the same words, its own joiner);
//   • country — the English name from the ISO code ("BE" → "Belgium"), or the code when the browser has no name for it.

/** "6 Dec 2026, 19:15" on Europe/London; '—' for nothing. */
export function whenUK(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** "7 Dec, 09:00" on Europe/London — the year left off, for a time close to one shown in full beside it. */
export function whenUKShort(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

const regionNames = (() => { try { return new Intl.DisplayNames(['en-GB'], { type: 'region' }) } catch { return null } })()
/** The country's English name ("Belgium"), or its code when there is no name; null for nothing. */
export function countryName(code: string | null | undefined): string | null {
  if (!code) return null
  const c = code.toUpperCase()
  try { return regionNames?.of(c) ?? c } catch { return c }
}
