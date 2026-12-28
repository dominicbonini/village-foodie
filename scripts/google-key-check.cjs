// google-key-check-1 — the three Google calls the app makes, through the app's OWN functions (bundled from the repo).
// Prints ONLY: whether GOOGLE_MAPS_API_KEY is set (with its last 4 characters), then per call "OK" or Google's error status
// and message. Never prints the key, a URL or a header. Stores nothing (the geocoder's cache is in memory and ends with the run).
// Run from the repo root:  node --env-file=.env.local <this file>
const path = require('path')
const REPO = process.cwd()
require(path.join(REPO, 'scripts/_harness-tmp.cjs'))
const out = s => process.stdout.write(s + '\n')
const KEY = (process.env.GOOGLE_MAPS_API_KEY || '').trim()
// Anything printed passes through this: the key itself, and any Google-style key, become "[key]".
const red = s => { let t = String(s ?? ''); if (KEY) t = t.split(KEY).join('[key]'); return t.replace(/AIza[0-9A-Za-z_-]{30,}/g, '[key]') }
for (const k of ['log', 'info', 'warn', 'error', 'debug']) console[k] = () => {}   // the app's own logs stay quiet

;(async () => {
  out(`GOOGLE_MAPS_API_KEY: ${KEY ? `set (…${KEY.slice(-4)})` : 'not set'}`)
  const kit = require(path.join(REPO, 'scripts/_render-kit.cjs'))({ cacheTag: 'google-key-check-1' })
  const B = await kit.bundle('google-key-check-1', [
    "export { pointForAddress, __setDeliveryGeoFetch } from '@/lib/delivery/geo'",
    "export { suggestTowns } from '@/lib/places'",
    "export { findBusiness } from '@/lib/reviews/settings'",
    "export { addressFormatOrDefault } from '@/lib/address-formats'",
  ].join('\n'), { stubs: { '@/lib/auth/admin': 'export async function verifyAdmin() { return false }\nexport async function adminUser() { return null }' } })

  // Google's answer, captured from the response body only (status, reason, message) — never the request.
  let seen = null
  const realFetch = globalThis.fetch
  const watch = async (input, init) => {
    const res = await realFetch(input, init)
    try {
      const b = await res.clone().json()
      seen = { http: res.status, status: b.status ?? b.error?.status ?? null, message: b.error_message ?? b.error?.message ?? null,
        reason: (b.error?.details ?? []).map(d => d.reason).filter(Boolean).join(',') || null }
    } catch { seen = { http: res.status, status: null, message: null, reason: null } }
    return res
  }
  const fail = () => seen ? `${seen.status || `HTTP ${seen.http}`}${seen.reason ? ` (${seen.reason})` : ''}${seen.message ? ` — ${red(seen.message)}` : ''}`
    : 'no answer from Google (timeout or network)'

  // 1 · Geocoding API — the delivery check outside GB.
  seen = null; B.__setDeliveryGeoFetch(watch)
  const g = KEY ? await B.pointForAddress('FR', { street: '10 Rue de Rivoli', town: 'Paris', postcode: '75004' }, { format: B.addressFormatOrDefault('fr'), countryName: 'France' }) : null
  out(`Geocoding API (lib/delivery/geo.ts pointForAddress, "10 Rue de Rivoli, 75004 Paris"): ${!KEY ? 'not run (no key)'
    : g.kind === 'found' ? 'OK' : seen && seen.status === 'OK' ? 'OK (Google answered; no street-level match)' : seen && seen.status === 'ZERO_RESULTS' ? 'OK (ZERO_RESULTS)' : fail()}`)

  // 2 · Places API (New) autocomplete — "Where's your truck based?" at sign-up.
  seen = null
  const s = KEY ? await B.suggestTowns('Paris', 'FR', require('crypto').randomUUID(), watch, 'fr') : null
  out(`Places API (New) autocomplete (lib/places.ts suggestTowns, "Paris"): ${!KEY ? 'not run (no key)' : s.state === 'ok' ? `OK (${s.suggestions.length} suggestions)` : fail()}`)

  // 3 · Places API (New) Text Search — Settings › Reviews "Find my business".
  seen = null
  const f = KEY ? await B.findBusiness('Pizzeria Paris 4e', 'FR', watch) : null
  out(`Places API (New) Text Search (lib/reviews/settings.ts findBusiness, "Pizzeria Paris 4e"): ${!KEY ? 'not run (no key)' : f.state === 'ok' ? `OK (${f.results.length} results)` : fail()}`)
  process.exit(0)
})().catch(e => { out('check failed to run: ' + red(e && e.message || e)); process.exit(1) })
