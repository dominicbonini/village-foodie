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
      '/api/manage/geocode': 'no sign-in at all (flagged in the report)',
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

  out(`\n${fail ? '🔴 ' : ''}app-token-gap: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { out('🔴 app-token-gap crashed: ' + (e && e.stack || e)); process.exit(1) })
