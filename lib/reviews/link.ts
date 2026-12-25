// lib/reviews/link.ts — reviews-1 (25 December 2026, docs/reviews-1-report.md): a truck's Google review link, the RULE.
// Pure and browser-safe (no node:crypto), so Manage › Settings › "Ask for Google reviews" checks a pasted link with the same function
// the server saves it with, and the job checks it again before every send. (It was checkGoogleReviewUrl in lib/reviews/model.ts,
// reviews-weather-1, which accepted only the two review-link shapes; model.ts re-exports it from here.)
//
// ACCEPTED (Dominic, 25 Dec 2026: "Google's official review link / g.page / Maps / search.google.com links"), https only, the host exactly
// (never a look-alike such as g.page.example.com), no credentials, no port:
//   • the official review link   https://search.google.com/local/writereview?placeid=<place id>   (normalised: other parameters dropped)
//   • the reviews page           https://search.google.com/local/reviews?placeid=<place id>        → normalised to the writereview link
//   • the business short link    https://g.page/r/<code>  (optionally /review)
//   • a Google Maps link         https://maps.app.goo.gl/<code>, https://goo.gl/maps/<code>,
//                                https://www.google.<tld>/maps/…, https://google.<tld>/maps/…, https://maps.google.<tld>/…
//                                (kept as given, without its #fragment: it opens the business on Maps, where the review button is)
// Anything else → refused, with a reason the screen turns into one short sentence.

export type UrlCheck =
  | { ok: true; url: string; kind: 'review' | 'g_page' | 'maps'; placeId: string | null }
  | { ok: false; reason: 'empty' | 'not_url' | 'not_https' | 'not_google_review' | 'too_long' }

export const MAX_REVIEW_URL = 500
const PLACE_ID = /^[A-Za-z0-9_-]{10,200}$/
/** google.com, google.co.uk, google.com.au, google.de … (a two-letter country, or co./com. + a two-letter country). */
const GOOGLE_HOST = /^(?:www\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/
const MAPS_HOST = /^maps\.google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/

/** The official review link for a Google place id (from "Find my business"). */
export const reviewUrlForPlace = (placeId: string): string | null => (PLACE_ID.test(placeId) ? `https://search.google.com/local/writereview?placeid=${placeId}` : null)

export function checkGoogleReviewUrl(raw: unknown): UrlCheck {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false, reason: 'empty' }
  const s = raw.trim()
  if (s.length > MAX_REVIEW_URL) return { ok: false, reason: 'too_long' }
  let u: URL
  try { u = new URL(s) } catch { return { ok: false, reason: 'not_url' } }
  if (u.protocol !== 'https:') return { ok: false, reason: 'not_https' }
  if (u.username || u.password || u.port) return { ok: false, reason: 'not_google_review' }
  const host = u.hostname.toLowerCase()
  if (host === 'search.google.com' && (u.pathname === '/local/writereview' || u.pathname === '/local/reviews')) {
    const placeId = u.searchParams.get('placeid')
    if (!placeId || !PLACE_ID.test(placeId)) return { ok: false, reason: 'not_google_review' }
    return { ok: true, url: `https://search.google.com/local/writereview?placeid=${placeId}`, kind: 'review', placeId }
  }
  if (host === 'g.page') {
    const m = /^\/r\/([A-Za-z0-9_-]{6,100})(\/review)?\/?$/.exec(u.pathname)
    if (!m || u.search) return { ok: false, reason: 'not_google_review' }
    return { ok: true, url: `https://g.page/r/${m[1]}${m[2] ?? ''}`, kind: 'g_page', placeId: null }
  }
  const maps = (host === 'maps.app.goo.gl' && /^\/[A-Za-z0-9_-]{4,100}\/?$/.test(u.pathname))
    || (host === 'goo.gl' && /^\/maps\/[A-Za-z0-9_-]{4,100}\/?$/.test(u.pathname))
    || (GOOGLE_HOST.test(host) && /^\/maps(\/|$)/.test(u.pathname))
    || (MAPS_HOST.test(host) && (u.pathname !== '/' || u.search !== ''))
  if (maps) {
    u.hash = ''
    const url = u.toString()
    if (url.length > MAX_REVIEW_URL) return { ok: false, reason: 'too_long' }
    return { ok: true, url, kind: 'maps', placeId: null }
  }
  return { ok: false, reason: 'not_google_review' }
}
