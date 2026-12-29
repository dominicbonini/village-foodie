// scripts/_named-security-tidy-1.cjs — ⚠️ RE-PINNED (security-tidy-1, 29 December 2026; docs/security-tidy-1-report.md). A MODULE,
// read by scripts/_lp1d-named.cjs (language-phase-1d's named code changes).
//
// 1 · A missing or no-longer-valid Manage link now reads "This link is no longer valid. Open Manage from your latest link." — the
//     code `link_invalid` (errorsManage), status unchanged — where it was the bare "Unauthorised" (or "Token required" on
//     process-schedule's missing link). PRECISE: F = BEFORE with only the body replaced by that refusal.
// 2 · /api/manage/geocode needs a valid Manage link (it calls Gemini on our key). The two views send none, so they are now refused:
//     401 + the same refusal, where they were a free { lat: null, lng: null }. PRECISE.
// scripts/app-token-gap.cjs proves both on the routes themselves (sections D and E), in more than one language.
const LINK = JSON.stringify({ error: 'This link is no longer valid. Open Manage from your latest link.', code: 'link_invalid', params: {} })
const LINK_VIEWS = ['affected|badToken', 'allergens|badToken', 'allergens|noToken', 'commitMenu|badToken', 'menu|badToken', 'menu|noToken', 'schedule|badToken', 'schedule|noToken']
const GEOCODE_VIEWS = ['geocode|empty', 'geocode|failed']

function entries() {
  return ['GB', 'US'].flatMap(cc => [
    { id: 'security-tidy-1-link-invalid', country: cc, agent: 'security-tidy-1 (29 Dec 2026)',
      what: '⚠️ RE-PINNED (security-tidy-1, 29 December 2026): a missing or bad Manage link reads "This link is no longer valid. Open Manage from your latest link." (code link_invalid), status unchanged. PRECISE.',
      views: id => LINK_VIEWS.some(v => id === `api/${cc}|${v}`),
      expect: b => ({ ...b, body: LINK }) },
    { id: 'security-tidy-1-geocode-link', country: cc, agent: 'security-tidy-1 (29 Dec 2026)',
      what: '⚠️ RE-PINNED (security-tidy-1, 29 December 2026): /api/manage/geocode refuses a call with no Manage link — 401 + link_invalid (was a free { lat: null, lng: null }). PRECISE.',
      views: id => GEOCODE_VIEWS.some(v => id === `api/${cc}|${v}`),
      expect: b => ({ ...b, status: 401, body: LINK }) },
  ])
}

/** language-phase-1d2 (scripts/_lp1d2-named.cjs): its WhatsApp preview / sign-up views (the body keeps `ok` and `kind` first), and
 *  Part 1's views re-rendered there as smoke (`smoke-api/…`, the same two changes as entries() above). */
const WA = JSON.stringify({ ok: false, kind: 'unauthorised', error: 'This link is no longer valid. Open Manage from your latest link.', code: 'link_invalid', params: {} })
const WA_VIEWS = ['waPreview|noToken', 'waPreview|badToken', 'waSignup|noToken', 'waSignup|badToken']
function entries1d2() {
  return [
    { id: 'security-tidy-1-whatsapp-link', country: 'both', agent: 'security-tidy-1 (29 Dec 2026)',
      what: '⚠️ RE-PINNED (security-tidy-1, 29 December 2026): WhatsApp preview and sign-up with a missing or bad link — ok:false and kind "unauthorised" kept, the words now "This link is no longer valid. Open Manage from your latest link." (code link_invalid, was token_required / invalid_token), status unchanged. PRECISE.',
      views: id => WA_VIEWS.some(v => id === `api/GB|${v}` || id === `api/US|${v}`),
      expect: b => ({ ...b, body: WA }) },
    { id: 'security-tidy-1-link-invalid-smoke', country: 'both', smokeOnly: true, agent: 'security-tidy-1 (29 Dec 2026)',
      what: '⚠️ RE-PINNED (security-tidy-1, 29 December 2026): Part 1\'s bad-link refusals, re-rendered as smoke — link_invalid, status unchanged. PRECISE.',
      views: id => LINK_VIEWS.some(v => id === `smoke-api/GB|${v}` || id === `smoke-api/US|${v}`),
      expect: b => ({ ...b, body: LINK }) },
    { id: 'security-tidy-1-geocode-link-smoke', country: 'both', smokeOnly: true, agent: 'security-tidy-1 (29 Dec 2026)',
      what: '⚠️ RE-PINNED (security-tidy-1, 29 December 2026): geocode with no Manage link, re-rendered as smoke — 401 + link_invalid. PRECISE.',
      views: id => GEOCODE_VIEWS.some(v => id === `smoke-api/GB|${v}` || id === `smoke-api/US|${v}`),
      expect: b => ({ ...b, status: 401, body: LINK }) },
  ]
}

module.exports = { entries, entries1d2, LINK, LINK_VIEWS, GEOCODE_VIEWS }
