// scripts/app-token-gap.cjs — app-token-gap-1 (29 December 2026), hotfix/payments-owner-message.
// The iPhone/Android app has no website cookie: its sign-in reaches the server only as `Authorization: Bearer` (lib/native/
// session.ts nativeAuthHeader, lib/native/staffFetch.ts). A call that sends no Bearer, or a route that reads only the cookie,
// treats the app's owner as "nobody signed in". This proves, on an in-memory copy of the test truck (`test-truck` — no live
// database, no network), for each route the fix touches:
//   (a) the website cookie   (b) the app's Bearer   (c) nothing
// and FAILS if (b) is refused or unrecognised for the owner, or if (c) is let through where a signed-in caller is required.
//   A · routes that REQUIRE a signed-in caller: /api/manage (Manage's private-link "new link"), /api/auth/update-profile (the
//       dashboard's name), /api/setup (Manage's "?import=demo" read) — (c) must be refused. (The Payments route is proved the
//       same way by scripts/payments-owner-message.cjs, which the sweep runs by hand because it names the payment provider.)
//   B · routes the dashboard LINK authorises (by design; the member rule is log-only, lib/auth/require-member.ts AUTH_MODE):
//       (c) is let through on purpose, so the check is that (c) gets NO identity and is recorded as a caller the rule would
//       refuse, while (a) and (b) are the signed-in person — /api/events/manage (every requireMember route reads the caller
//       the same way), /api/native/bind-device (the single-van staff hint), /api/manage/commit-menu (who imported the menu).
//   C · the audit, re-run from the source: every call Manage, the dashboard and the kitchen screen make to our own API carries
//       the app's sign-in, apart from a named list that needs none.
// security-tidy-1 (29 December 2026; docs/security-tidy-1-report.md) adds:
//   D · /api/manage/geocode (Gemini on our key): refused with no link and with a bad link, whatever the sign-in; allowed with a
//       valid link (cookie, app Bearer); a repeat address is answered from the cache (no Gemini call, no count); past the
//       truck's daily limit a polite 429 with no pin; Redis or the limiter down → fails OPEN. Gemini is a stub — never called.
//   E · a missing or no-longer-valid link reads "This link is no longer valid. Open Manage from your latest link." (code
//       link_invalid) in the page's language (X-HG-Locale, lib/i18n/caller-locale.ts), with the status it always had; staffFetch
//       sends the header once a truck page set it; Manage's geocode calls send the link through staffFetch.
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'app-token-gap' })
const { makeFakePg } = require('./_fake-pg.cjs')
const SEEDS = require('./_country-settings-gb.cjs')
const REPO = kit.REPO
const snake = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/[A-Z]/g, c => '_' + c.toLowerCase()), v]))

let pass = 0, fail = 0
const out = s => process.stdout.write(s + '\n')
const t = (label, ok, detail) => { if (ok) { pass++; out('  ✓ ' + label) } else { fail++; out('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => out(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
for (const k of ['log', 'info', 'warn', 'error', 'debug']) console[k] = () => {}
globalThis.fetch = async () => { throw new Error('no network in this harness') }

const TOKEN = 'tok-test-truck'
const TRUCK = { id: 'test-truck', slug: 'test-kitchen', name: 'Test Kitchen', active: true, plan: 'pro', country: 'GB', currency: 'GBP', timezone: 'Europe/London',
  operator_id: 'op-owner', dashboard_token: TOKEN, dashboard_pin: null, contact_email: 'kitchen@example.test', setup_step: 'done' }
// The owner (u-owner → op-owner), a staff member on exactly one van (u-staff), and the Bearer each would send from the app.
const JWT = { 'jwt-owner': 'u-owner', 'jwt-staff': 'u-staff' }
const CREDS = { cookie: { cookie: 'u-owner' }, bearer: { bearer: 'jwt-owner' }, nothing: {} }

;(async () => {
  const STUBS = {
    '@/lib/supabase/server': 'export async function createSupabaseServerClient() { return { auth: { getUser: async () => ({ data: { user: globalThis.__cookieUser ? { id: globalThis.__cookieUser } : null } }) } } }',
    '@/lib/auth/admin': 'export async function verifyAdmin() { return false }\nexport async function adminUser() { return null }',
    '@/lib/menu-commit': 'export async function commitMenu(sb, truck, data, actor) { globalThis.__importActor = actor; return { ok: true, categories: 0, items: 0 } }\nexport async function clearMenu() { return { ok: true } }',
  }
  const routes = {}
  for (const [k, r, m] of [
    ['manage', 'manage', 'POST'], ['profile', 'auth/update-profile', 'POST'], ['setup', 'setup', 'GET'],
    ['events', 'events/manage', 'GET'], ['bind', 'native/bind-device', 'GET'], ['commit', 'manage/commit-menu', 'POST'],
  ]) {
    try {
      routes[k] = await kit.bundle(`app-token-gap-${k}`, `export { ${m} as handler } from '@/app/api/${r}/route'\nexport { flushAuthShadow, __resetAuthShadowThrottle } from '@/lib/auth/require-member'\nexport { NextRequest } from 'next/server'\nexport { clearCountrySettingsCache } from '@/lib/country-settings'`,
        { stubs: STUBS, patches: [{ file: 'lib/email.ts', from: 'export async function sendConfirmationEmail(params: {', to: 'export async function sendConfirmationEmail(params: any) { return true }\nasync function __real(params: {', optional: true }] })
    } catch (e) { routes[k] = { error: String(e && e.message || e).slice(0, 400) } }
  }

  function db() {
    const pg = makeFakePg({
      country_settings: [snake(SEEDS.gbFromSeed())],
      trucks: [{ ...TRUCK }],
      operators: [
        { id: 'op-owner', auth_user_id: 'u-owner', email: 'owner@example.test', name: 'Test Owner', is_admin: false, stripe_account_id: null },
        { id: 'op-staff', auth_user_id: 'u-staff', email: 'staff@example.test', name: 'Test Staff', is_admin: false },
      ],
      truck_users: [{ id: 'tu-staff', truck_id: 'test-truck', auth_user_id: 'u-staff', role: 'staff', email: 'staff@example.test', name: 'Test Staff' }],
      truck_user_vans: [{ truck_user_id: 'tu-staff', van_id: 'v1' }],
      truck_vans: [{ id: 'v1', truck_id: 'test-truck', name: 'Van 1', active: true }],
      van_devices: [], truck_events: [], action_audit_log: [], demo_sessions: [],
      ...require('./_lp1c-fixtures.cjs').planTables(),
    })
    pg.auth = { getUser: async jwt => ({ data: { user: JWT[jwt] ? { id: JWT[jwt] } : null } }) }
    pg.rpc = async () => ({ data: null, error: null })
    globalThis.__harnessDb = pg
    globalThis.__cookieUser = null; globalThis.__importActor = undefined
    return pg
  }
  const call = async (k, { method = 'POST', url, body, cookie = null, bearer = null, ua } = {}) => {
    const m = routes[k]
    if (!m || m.error) return { status: -1, body: { bundleError: m && m.error } }
    const pg = db(); m.clearCountrySettingsCache?.(); m.__resetAuthShadowThrottle?.(); globalThis.__cookieUser = cookie
    const headers = { 'content-type': 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...(ua ? { 'user-agent': ua } : {}) }
    const r = await kit.quietAsync(() => m.handler(new m.NextRequest(`http://localhost:3000${url}`, method === 'GET' ? { method, headers } : { method, headers, body: JSON.stringify(body ?? {}) })))
    await m.flushAuthShadow?.()
    const shadow = pg.tables.action_audit_log.filter(x => String(x.action).startsWith('auth_shadow:')).map(x => x.after_state?.caller_kind)
    return { status: r.status, body: await r.json().catch(() => ({})), shadow }
  }
  const signInRefusal = r => r.status === 401 || r.status === 403
  const APP = 'Mozilla/5.0 (iPhone) HatchGrabNativeApp'

  // ── A · routes that REQUIRE a signed-in caller ───────────────────────────────────────────────────────────────────
  head('A · routes that need a signed-in caller: (a) cookie and (b) app Bearer pass for the owner; (c) nothing is refused')
  {
    const cases = [
      ['manage', "/api/manage — Manage's \"new private link\" (PrivateLinkPanel)", c => call('manage', { url: '/api/manage', body: { token: TOKEN, action: 'private_new_link', id: 'ev-none' }, ...c })],
      ['profile', "/api/auth/update-profile — the dashboard's profile name", c => call('profile', { url: '/api/auth/update-profile', body: { name: 'Test Owner' }, ...c })],
      ['setup', '/api/setup (GET) — Manage\'s "?import=demo" read', c => call('setup', { method: 'GET', url: '/api/setup?check=truck', ...c })],
    ]
    for (const [k, label, run] of cases) {
      const a = await run(CREDS.cookie), b = await run(CREDS.bearer), c = await run(CREDS.nothing)
      if (a.status === -1) { t(`${label}: bundled`, false, a.body); continue }
      t(`${label}: (a) website cookie — not refused (${a.status})`, !signInRefusal(a), a)
      t(`${label}: (b) app Bearer — not refused (${b.status})`, !signInRefusal(b), b)
      t(`${label}: (c) nothing — refused (${c.status})`, signInRefusal(c), c)
      const words = c.body && typeof c.body.error === 'string' ? c.body.error : ''
      t(`${label}: (c)'s refusal is a sentence, not a bare "Unauthorised" ("${words}")`, words.length > 0 && !/^unauthori[sz]ed\.?$/i.test(words.trim()), c.body)
    }
  }

  // ── B · routes the dashboard LINK authorises ─────────────────────────────────────────────────────────────────────
  head('B · link-authorised routes: (a) and (b) are the signed-in person; (c) has no identity and is logged as one the rule would refuse')
  {
    const ev = c => call('events', { method: 'GET', url: `/api/events/manage?token=${TOKEN}&upcoming=true`, ...c })
    const a = await ev(CREDS.cookie), b = await ev({ ...CREDS.bearer, ua: APP }), c = await ev({ ua: APP })
    if (a.status === -1) t('/api/events/manage bundled', false, a.body)
    else {
      t(`/api/events/manage (a) cookie: 200, not logged as a caller the rule would refuse`, a.status === 200 && a.shadow.length === 0, a)
      t(`/api/events/manage (b) app Bearer: 200, recognised as a member (no "would refuse" row)`, b.status === 200 && b.shadow.length === 0, b)
      t(`/api/events/manage (c) nothing: still answered (the link authorises — unchanged), logged as token_only`, c.status === 200 && c.shadow.includes('token_only'), c)
    }
    const bind = c => call('bind', { method: 'GET', url: `/api/native/bind-device?token=${TOKEN}&device_id=dev-1`, ...c })
    const ba = await bind({ cookie: 'u-staff' }), bb = await bind({ bearer: 'jwt-staff', ua: APP }), bc = await bind({ ua: APP })
    if (ba.status === -1) t('/api/native/bind-device bundled', false, ba.body)
    else {
      t('/api/native/bind-device (a) cookie, single-van staff: the van hint is v1', ba.status === 200 && ba.body.vanHint === 'v1', ba)
      t('/api/native/bind-device (b) app Bearer, single-van staff: the van hint is v1 (it was null — the app never got it)', bb.status === 200 && bb.body.vanHint === 'v1', bb)
      t('/api/native/bind-device (c) nothing: no hint (no identity), logged as token_only', bc.status === 200 && bc.body.vanHint === null && bc.shadow.includes('token_only'), bc)
    }
    const commit = async c => { const r = await call('commit', { url: '/api/manage/commit-menu', body: { token: TOKEN, categories: [], items: [] }, ...c }); return { ...r, actor: globalThis.__importActor } }
    const ca = await commit(CREDS.cookie), cb = await commit(CREDS.bearer), cc = await commit(CREDS.nothing)
    if (ca.status === -1) t('/api/manage/commit-menu bundled', false, ca.body)
    else {
      t('/api/manage/commit-menu (a) cookie: the import is recorded as the owner', ca.actor?.actor_user_id === 'u-owner' && ca.actor?.auth_method === 'authenticated', ca)
      t('/api/manage/commit-menu (b) app Bearer: the import is recorded as the owner (it was token-only)', cb.actor?.actor_user_id === 'u-owner' && cb.actor?.auth_method === 'authenticated', cb)
      t('/api/manage/commit-menu (c) nothing: recorded as token-only, no person', cc.actor?.actor_user_id === null && cc.actor?.auth_method === 'token', cc)
    }
  }

  // ── C · the audit, from the source ───────────────────────────────────────────────────────────────────────────────
  head('C · every call Manage, the dashboard and the kitchen screen make to our API carries the app\'s sign-in')
  {
    const exts = ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx']
    const res = (from, sp) => { let b; if (sp.startsWith('@/')) b = path.join(REPO, sp.slice(2)); else if (sp.startsWith('.')) b = path.resolve(path.dirname(from), sp); else return null
      for (const e of exts) { const p = b + e; if (fs.existsSync(p) && fs.statSync(p).isFile()) return p } return null }
    const seen = new Set()
    const walk = f => { if (seen.has(f)) return; seen.add(f); const s = fs.readFileSync(f, 'utf8')
      for (const m of s.matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g)) { const sp = m[1] || m[2] || m[3]; if (!sp || /\.json$/.test(sp)) continue; const r = res(f, sp); if (r) walk(r) } }
    for (const r of ['app/(app)/manage/[token]/page.tsx', 'app/(app)/manage/[token]/layout.tsx', 'app/(app)/dashboard/[token]/page.tsx', 'app/(app)/dashboard/[token]/kds/page.tsx', 'app/(app)/dashboard/[token]/layout.tsx']) { const p = path.join(REPO, r); if (fs.existsSync(p)) walk(p) }
    // Calls that need no sign-in, each for a reason (docs/app-token-gap-1-report.md §1):
    const NO_SIGN_IN = {
      '/api/heartbeat': 'the link only, by design — refusing a heartbeat would pause online ordering (lib/auth/require-member.ts)',
      '/api/menu/': 'public menu read', '/api/slots/': 'public slot read', '/api/places/': 'public place search',
      '/api/setup/countries': 'the country list; the sign-in is a soft guess used only on /setup',
    }
    const DEMO_FILES = new Set(['components/DemoGetStarted.tsx', 'components/PartnerCodeField.tsx'])   // a prospect's demo sign-up, before any account
    const missing = []; let checked = 0
    for (const abs of seen) {
      const f = path.relative(REPO, abs); if (f.startsWith('app/api/') || DEMO_FILES.has(f)) continue
      const s = fs.readFileSync(abs, 'utf8')
      for (const m of s.matchAll(/\b([A-Za-z_$][\w$.]*)\s*\(\s*([`'"])\/api\/([^`'"?$]*)/g)) {
        const fn = m[1]; if (fn !== 'fetch' && fn !== 'staffFetch') continue
        const target = '/api/' + m[3]
        if (Object.keys(NO_SIGN_IN).some(k => target.startsWith(k))) continue
        checked++
        if (fn === 'staffFetch') continue
        let d = 0, end = 0; const win = s.slice(m.index, m.index + 700)
        for (let i = win.indexOf('('); i < win.length; i++) { if (win[i] === '(') d++; else if (win[i] === ')') { d--; if (d === 0) { end = i; break } } }
        const callText = win.slice(0, end || 700), pre = s.slice(Math.max(0, m.index - 80), m.index)
        const ok = /nativeAuthHeader|Authorization|\.\.\.auth\b|headers:\s*h\b/.test(callText) || /nativeAuthHeader\(\)\s*\.then\(\s*\(?\w+\)?\s*=>\s*$/.test(pre)
        if (!ok) missing.push(`${f}:${s.slice(0, m.index).split('\n').length} ${target}`)
      }
    }
    t(`all ${checked} calls to routes that read a sign-in carry the app's Bearer (staffFetch / nativeAuthHeader)`, missing.length === 0 && checked > 50, missing)
  }

  // ── D · /api/manage/geocode ──────────────────────────────────────────────────────────────────────────────────────
  head('D · /api/manage/geocode: a valid Manage link is a hard check; cache; per-truck daily limit; Gemini stubbed')
  {
    let geo
    try {
      geo = await kit.bundle('app-token-gap-geocode', "export { POST as handler } from '@/app/api/manage/geocode/route'\nexport { flushAuthShadow, __resetAuthShadowThrottle } from '@/lib/auth/require-member'\nexport { NextRequest } from 'next/server'\nexport { geocodeCacheKey } from '@/lib/geocode-cache'", {
        stubs: {
          ...STUBS,
          // The daily limit, in memory: globalThis.__rlUsed[key] counts; 'throw' = the limiter is down.
          '@/lib/ratelimit': "export const GEOCODE_DAILY_LIMIT = 300\nexport const geocodeRatelimit = { async limit(k) { if (globalThis.__rlMode === 'throw') throw new Error('limiter down'); const u = globalThis.__rlUsed; u[k] = (u[k] || 0) + 1; return { success: u[k] <= 300, remaining: Math.max(0, 300 - u[k]) } } }",
          // Upstash Redis, in memory: globalThis.__redis (a Map); 'throw' = Redis is down.
          '@upstash/redis': "export class Redis { static fromEnv() { return new Redis() }\n  async get(k) { if (globalThis.__redisMode === 'throw') throw new Error('redis down'); return globalThis.__redis.has(k) ? globalThis.__redis.get(k) : null }\n  async set(k, v, o) { if (globalThis.__redisMode === 'throw') throw new Error('redis down'); globalThis.__redis.set(k, v); (globalThis.__redisTtl ||= {})[k] = o && o.ex } }",
        },
      })
    } catch (e) { geo = { error: String(e && e.message || e).slice(0, 400) } }
    if (geo.error) t('/api/manage/geocode bundled', false, geo.error)
    else {
      // Gemini, stubbed: the harness's fetch answers the Gemini host only, counts the calls and never prints the URL (it carries the key).
      let gemini = 0
      globalThis.fetch = async (url) => {
        if (!String(url).startsWith('https://generativelanguage.googleapis.com/')) throw new Error('no network in this harness')
        gemini++
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ lat: 52.2, lng: 0.12, confidence: 'high' }) }] } }] }), { status: 200 })
      }
      const fresh = () => { globalThis.__rlUsed = {}; globalThis.__rlMode = null; globalThis.__redis = new Map(); globalThis.__redisMode = null; globalThis.__redisTtl = {}; gemini = 0 }
      const g = async (body, { cookie = null, bearer = null, ua, locale } = {}) => {
        const pg = db(); geo.__resetAuthShadowThrottle?.(); globalThis.__cookieUser = cookie
        const headers = { 'content-type': 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...(ua ? { 'user-agent': ua } : {}), ...(locale ? { 'x-hg-locale': locale } : {}) }
        const r = await kit.quietAsync(() => geo.handler(new geo.NextRequest('http://localhost:3000/api/manage/geocode', { method: 'POST', headers, body: JSON.stringify(body) })))
        await geo.flushAuthShadow?.()
        const shadow = pg.tables.action_audit_log.filter(x => String(x.action).startsWith('auth_shadow:')).map(x => x.after_state?.caller_kind)
        return { status: r.status, body: await r.json().catch(() => ({})), shadow }
      }
      const PLACE = { venueName: 'The Green', town: 'Cambridge', postcode: 'CB1 1AA', country: 'UK', addressFormat: 'gb' }
      const LINK_EN = 'This link is no longer valid. Open Manage from your latest link.'
      fresh()
      for (const [label, body, cred] of [
        ['no link, nobody signed in', PLACE, {}], ['no link, the owner signed in (cookie)', PLACE, CREDS.cookie], ['no link, the owner in the app (Bearer)', PLACE, CREDS.bearer],
        ['a bad link, nobody signed in', { ...PLACE, token: 'tok-wrong' }, {}], ['a bad link, the owner signed in (cookie)', { ...PLACE, token: 'tok-wrong' }, CREDS.cookie],
        ['a bad link, the owner in the app (Bearer)', { ...PLACE, token: 'tok-wrong' }, CREDS.bearer], ['a link that is not a string', { ...PLACE, token: { $ne: null } }, {}],
      ]) {
        const r = await g(body, cred)
        t(`refused — ${label}: 401, code link_invalid, "${r.body.error}", no Gemini call`, r.status === 401 && r.body.code === 'link_invalid' && r.body.error === LINK_EN && gemini === 0, r)
      }
      const de = await g({ ...PLACE, token: 'tok-wrong' }, { locale: 'de-DE' })
      t(`refused — a bad link from a German page: the sentence in German ("${de.body.error}")`, de.status === 401 && de.body.code === 'link_invalid' && de.body.error === 'Dieser Link ist nicht mehr gültig. Öffnen Sie die Verwaltung über Ihren neuesten Link.', de)
      const junk = await g({ ...PLACE, token: 'tok-wrong' }, { locale: 'xx-<script>' })
      t('refused — an unknown X-HG-Locale is en-GB (the header picks words only)', junk.status === 401 && junk.body.error === LINK_EN, junk)
      const empty = await g({}, {})
      t('refused — an empty body (no link): 401 link_invalid (was a free { lat: null } to anyone)', empty.status === 401 && empty.body.code === 'link_invalid', empty)

      fresh()
      const a = await g({ ...PLACE, token: TOKEN }, CREDS.cookie)
      t(`allowed — a valid link + the owner's cookie: 200 with the pin, one Gemini call, not logged as a caller the rule would refuse`, a.status === 200 && a.body.lat === 52.2 && a.body.lng === 0.12 && gemini === 1 && a.shadow.length === 0, a)
      const used1 = globalThis.__rlUsed['geocode:test-truck']
      t(`…the lookup counted once against the truck's day (geocode:test-truck = ${used1})`, used1 === 1)
      t('…the pin is cached, under a hash (no address in the key), for 30 days', globalThis.__redis.size === 1 && [...globalThis.__redis.keys()].every(k => /^hg_geo:[0-9a-f]{40}$/.test(k)) && Object.values(globalThis.__redisTtl).every(x => x === 30 * 24 * 3600), [...globalThis.__redis.keys()])
      const b = await g({ ...PLACE, token: TOKEN }, { ...CREDS.bearer, ua: APP })
      t('allowed — the same address from the app (Bearer): 200 from the CACHE — no Gemini call, not counted; recognised as a member', b.status === 200 && b.body.lat === 52.2 && gemini === 1 && globalThis.__rlUsed['geocode:test-truck'] === 1 && b.shadow.length === 0, { b, gemini, used: globalThis.__rlUsed })
      const b2 = await g({ ...PLACE, venueName: 'Market Square', token: TOKEN }, { ...CREDS.bearer, ua: APP })
      t('allowed — a new address from the app (Bearer): 200, a Gemini call, counted', b2.status === 200 && gemini === 2 && globalThis.__rlUsed['geocode:test-truck'] === 2, b2)
      const c = await g({ ...PLACE, venueName: 'Mill Road', token: TOKEN }, { ua: APP })
      t('the link with nobody signed in: answered (the member rule is log-only, AUTH_MODE), logged as token_only', c.status === 200 && c.shadow.includes('token_only'), c)
      const nt = await g({ token: TOKEN, venueName: 'x' }, CREDS.cookie)
      t('a valid link but no town or postcode: { lat: null, lng: null } as before, no Gemini call', nt.status === 200 && nt.body.lat === null && nt.body.lng === null && gemini === 3, { nt, gemini })

      fresh()
      globalThis.__rlUsed['geocode:test-truck'] = 300
      const over = await g({ ...PLACE, token: TOKEN }, CREDS.cookie)
      // ⚠️ A message WITH VALUES renders as its key inside a kit bundle (raw JSON words + next-intl's precompiled-format runtime: the
      // known kit limit scripts/delivery-6.cjs proves). So the words are checked through next-intl itself, as the client's errorText reads them.
      const { createTranslator } = require(path.join(REPO, 'node_modules/next-intl'))
      const words = l => createTranslator({ locale: l, messages: require(path.join(REPO, `messages/${l}.json`)), namespace: 'errorsManage' })('geocode_limit', { limit: 300 })
      t(`past the daily limit (300 used): a polite 429 with no pin and no Gemini call (code geocode_limit, limit 300)`, over.status === 429 && over.body.code === 'geocode_limit' && over.body.lat === null && over.body.lng === null && gemini === 0
        && over.body.params?.limit === 300 && (over.body.error === words('en-GB') || over.body.error === 'errorsManage.geocode_limit'), over)
      t(`…its words: "${words('en-GB')}"`, words('en-GB') === 'You’ve reached today’s limit of 300 address lookups. Events still save without a map pin — try again tomorrow.')
      t(`…and in French: "${words('fr-FR')}"`, /300/.test(words('fr-FR')) && words('fr-FR') !== words('en-GB'))
      globalThis.__redis.set(geo.geocodeCacheKey('The Green, Cambridge, CB1 1AA, UK'), { lat: 51.5, lng: -0.1, confidence: 'high' })
      const cachedOver = await g({ ...PLACE, token: TOKEN }, CREDS.cookie)
      t('…but an address already cached is still answered past the limit (the cache costs nothing)', cachedOver.status === 200 && cachedOver.body.lat === 51.5 && gemini === 0, cachedOver)
      t('…the limit is counted per truck (the only key is geocode:test-truck)', JSON.stringify(Object.keys(globalThis.__rlUsed)) === '["geocode:test-truck"]', globalThis.__rlUsed)
      let n200 = 0, n429 = 0; fresh()
      for (let i = 0; i < 302; i++) { const r = await g({ ...PLACE, venueName: `Stop ${i}`, token: TOKEN }, CREDS.cookie); if (r.status === 200) n200++; else if (r.status === 429) n429++ }
      t(`302 different addresses in a day: 300 looked up, then 429 (got ${n200} × 200, ${n429} × 429, ${gemini} Gemini calls)`, n200 === 300 && n429 === 2 && gemini === 300)

      fresh(); globalThis.__rlMode = 'throw'; globalThis.__redisMode = 'throw'
      const down = await g({ ...PLACE, token: TOKEN }, CREDS.cookie)
      t('Redis and the limiter both down: fails OPEN — 200 with the pin (an outage never stops a save)', down.status === 200 && down.body.lat === 52.2 && gemini === 1, down)
      globalThis.fetch = async () => { throw new Error('no network in this harness') }
    }
  }

  // ── E · "This link is no longer valid…" in the page's language ───────────────────────────────────────────────────
  head('E · a missing or no-longer-valid link: "This link is no longer valid. Open Manage from your latest link." in the page\'s language, status unchanged')
  {
    const MSG = l => require(path.join(REPO, `messages/${l}.json`))
    const EN = MSG('en-GB').errorsManage.link_invalid, FR = MSG('fr-FR').errorsManage.link_invalid, FRK = MSG('fr-FR').errorsKitchen.link_invalid
    t(`en-GB: errorsManage and errorsKitchen link_invalid are the sentence ("${EN}")`, EN === 'This link is no longer valid. Open Manage from your latest link.' && MSG('en-GB').errorsKitchen.link_invalid === EN)
    const R = {}
    for (const [k, r, m] of [['commitBad', 'manage/commit-menu', 'POST'], ['menu', 'manage/process-menu', 'POST'], ['allergens', 'manage/process-allergens', 'POST'], ['schedule', 'manage/process-schedule', 'POST'],
      ['affected', 'events/affected-orders', 'GET'], ['bindGet', 'native/bind-device', 'GET'], ['bindPost', 'native/bind-device', 'POST'], ['waPreview', 'manage/whatsapp-preview', 'POST'], ['waSignup', 'manage/whatsapp-signup', 'POST'],
      ['printGet', 'printing', 'GET'], ['printPost', 'printing', 'POST'], ['action', 'dashboard/action', 'POST'], ['archive', 'till/archive', 'POST']]) {
      try { R[k] = await kit.bundle(`app-token-gap-link-${k}`, `export { ${m} as handler } from '@/app/api/${r}/route'\nexport { NextRequest } from 'next/server'`, { stubs: STUBS, patches: [{ file: 'lib/email.ts', from: 'export async function sendConfirmationEmail(params: {', to: 'export async function sendConfirmationEmail(params: any) { return true }\nasync function __real(params: {', optional: true }] }) }
      catch (e) { R[k] = { error: String(e && e.message || e).slice(0, 300) } }
    }
    const form = o => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.append(k, v); return f }
    const send = async (k, { method = 'POST', url, json, formData, locale }) => {
      const m = R[k]; if (!m || m.error) return { status: -1, body: { bundleError: m && m.error } }
      db(); globalThis.__cookieUser = null
      const headers = locale ? { 'x-hg-locale': locale } : {}
      const init = method === 'GET' ? { method, headers } : formData ? { method, headers, body: formData } : { method, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(json ?? {}) }
      const r = await kit.quietAsync(() => m.handler(new m.NextRequest(`http://localhost:3000${url}`, init)))
      return { status: r.status, body: await r.json().catch(() => ({})) }
    }
    // [label, route key, request, the status it always had, namespace, extra fields that must stay]
    const CASES = [
      ['commit-menu — bad link', 'commitBad', { url: '/api/manage/commit-menu', json: { token: 'tok-wrong', categories: [], items: [] } }, 401, 'm'],
      ['process-menu — no link', 'menu', { url: '/api/manage/process-menu', formData: form({ text: 'Pizza 10' }) }, 401, 'm'],
      ['process-menu — bad link', 'menu', { url: '/api/manage/process-menu', formData: form({ token: 'tok-wrong', text: 'Pizza 10' }) }, 401, 'm'],
      ['process-allergens — no link', 'allergens', { url: '/api/manage/process-allergens', formData: form({ text: 'x' }) }, 401, 'm'],
      ['process-allergens — bad link', 'allergens', { url: '/api/manage/process-allergens', formData: form({ token: 'tok-wrong', text: 'x' }) }, 401, 'm'],
      ['process-schedule — no link (400, as before)', 'schedule', { url: '/api/manage/process-schedule', formData: form({ text: 'x' }) }, 400, 'm'],
      ['process-schedule — bad link', 'schedule', { url: '/api/manage/process-schedule', formData: form({ token: 'tok-wrong', text: 'x' }) }, 401, 'm'],
      ['events/affected-orders — bad link', 'affected', { method: 'GET', url: '/api/events/affected-orders?eventId=ev-1&token=tok-wrong' }, 401, 'm'],
      ['bind-device GET — bad link', 'bindGet', { method: 'GET', url: '/api/native/bind-device?token=tok-wrong&device_id=dev-1' }, 401, 'k'],
      ['bind-device POST — bad link (reason kept)', 'bindPost', { url: '/api/native/bind-device', json: { token: 'tok-wrong', device_id: 'dev-1' } }, 401, 'k', { reason: 'unauthorised' }],
      ['whatsapp-preview — no link (kind kept)', 'waPreview', { url: '/api/manage/whatsapp-preview', json: { message: 'hi' } }, 401, 'm', { ok: false, kind: 'unauthorised' }],
      ['whatsapp-preview — bad link (kind kept)', 'waPreview', { url: '/api/manage/whatsapp-preview', json: { token: 'tok-wrong', message: 'hi' } }, 401, 'm', { ok: false, kind: 'unauthorised' }],
      ['whatsapp-signup — no link (kind kept)', 'waSignup', { url: '/api/manage/whatsapp-signup', json: {} }, 401, 'm', { ok: false, kind: 'unauthorised' }],
      ['whatsapp-signup — bad link (kind kept)', 'waSignup', { url: '/api/manage/whatsapp-signup', json: { token: 'tok-wrong' } }, 401, 'm', { ok: false, kind: 'unauthorised' }],
      ['printing GET — no link', 'printGet', { method: 'GET', url: '/api/printing' }, 401, 'k'],
      ['printing GET — bad link (requiresPin false kept)', 'printGet', { method: 'GET', url: '/api/printing?token=tok-wrong' }, 401, 'k', { requiresPin: false }],
      ['printing POST — no link', 'printPost', { url: '/api/printing', json: {} }, 401, 'k'],
      ['dashboard/action — bad link', 'action', { url: '/api/dashboard/action', json: { token: 'tok-wrong', action: 'noop' } }, 401, 'k'],
      ['till/archive — bad link', 'archive', { url: '/api/till/archive', json: { token: 'tok-wrong', from: '2026-12-01', to: '2026-12-02' } }, 401, 'm'],
    ]
    for (const [label, k, req, status, ns, keep = {}] of CASES) {
      const en = await send(k, req), fr = await send(k, { ...req, locale: 'fr-FR', formData: req.formData ? (() => { const f = new FormData(); for (const [a, v] of req.formData.entries()) f.append(a, v); return f })() : undefined })
      if (en.status === -1) { t(`${label}: bundled`, false, en.body); continue }
      const kept = Object.entries(keep).every(([f, v]) => JSON.stringify(en.body[f]) === JSON.stringify(v) && JSON.stringify(fr.body[f]) === JSON.stringify(v))
      t(`${label}: ${status} (unchanged), code link_invalid, English with no page language${Object.keys(keep).length ? ', ' + Object.keys(keep).join('/') + ' kept' : ''}`, en.status === status && en.body.code === 'link_invalid' && en.body.error === EN && kept, en)
      t(`${label}: from a French page, in French`, fr.status === status && fr.body.error === (ns === 'k' ? FRK : FR), fr.body.error)
    }
    // Unchanged on purpose: a wrong PIN is not a bad link.
    const pinTruck = async () => { const pg = db(); pg.tables.trucks[0].dashboard_pin = '1234'; return pg }
    {
      const m = R.printGet
      if (m && !m.error) { await pinTruck(); const r = await kit.quietAsync(() => m.handler(new m.NextRequest(`http://localhost:3000/api/printing?token=${TOKEN}&pin=9999`, { method: 'GET', headers: { 'x-hg-pin': '9999' } }))); const b = await r.json().catch(() => ({}))
        t(`printing — a wrong PIN is unchanged (401, "Unauthorised", requiresPin) (${r.status} ${b.code})`, r.status === 401 && b.code === 'unauthorised' && b.requiresPin === true, b) }
    }
    // staffFetch sends the page's language once a truck page set it (useTruckLocale), and nothing before.
    try {
      const W = await kit.bundle('app-token-gap-stafffetch', "export * from '@/lib/native/staffFetch'\nexport { setCallerLocale } from '@/lib/i18n/caller-locale'", { stubs: { '@/lib/native/session': 'export async function nativeAuthHeader() { return {} }' } })
      const sent = []; const real = globalThis.fetch
      globalThis.fetch = async (url, init) => { sent.push(Object.fromEntries(new Headers(init?.headers).entries())); return new Response('{}') }
      await W.staffFetch('/api/manage', {}); W.setCallerLocale('fr-FR'); await W.staffFetch('/api/manage', {}); await W.staffFetch('/api/manage', { headers: { 'X-HG-Locale': 'de-DE' } })
      globalThis.fetch = real
      t('staffFetch: no X-HG-Locale before a truck page set one; fr-FR after; never overrides one the caller set', !('x-hg-locale' in sent[0]) && sent[1]['x-hg-locale'] === 'fr-FR' && sent[2]['x-hg-locale'] === 'de-DE', sent)
    } catch (e) { t('staffFetch bundled', false, String(e && e.message || e).slice(0, 300)) }
    const strip = src => src.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n')
    const useT = strip(fs.readFileSync(path.join(REPO, 'lib/i18n/use-t.ts'), 'utf8'))
    t('useTruckLocale records the truck\'s locale for staffFetch (setCallerLocale)', /export function useTruckLocale[\s\S]{0,400}setCallerLocale\(resolveLocale\(tag\)\)/.test(useT))
    const manage = strip(fs.readFileSync(path.join(REPO, 'app/(app)/manage/[token]/page.tsx'), 'utf8'))
    const fnAt = manage.indexOf('async function geocodeLocation(')
    const fnSrc = manage.slice(fnAt, fnAt + 1500)
    t("Manage's geocodeLocation takes the link first and sends it through staffFetch", fnAt > 0 && /geocodeLocation\(\s*(\/\*\*[\s\S]*?\*\/\s*)?token: string,/.test(fnSrc) && /staffFetch\('\/api\/manage\/geocode'/.test(fnSrc) && /JSON\.stringify\(\{ token, venueName/.test(fnSrc))
    const calls = [...manage.matchAll(/(?<!function )geocodeLocation\(\s*([^,\s)]+)/g)].map(m => m[1])
    t(`every call of geocodeLocation passes the link first (${calls.length} calls)`, calls.length === 4 && calls.every(x => x === 'token'), calls)
    const others = [...strip(fs.readFileSync(path.join(REPO, 'components/manage/RegularPitches.tsx'), 'utf8')).matchAll(/\/api\/manage\/geocode/g)].length
    t('no other screen calls /api/manage/geocode directly (RegularPitches uses the prop Manage hands it)', others === 0)
  }

  out(`\n${fail ? '🔴 ' : ''}app-token-gap: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { out('🔴 app-token-gap crashed: ' + (e && e.stack || e)); process.exit(1) })
