// scripts/payments-owner-message.cjs — mondo-payments-1 (29 December 2026), hotfix/payments-owner-message.
// Manage › Payments in the NATIVE app showed "Only the truck's owner can set up payments" over a "Set up online payments" button
// that answered a bare "Unauthorised" — for the truck's REAL owner. Manage reads the caller from the cookie OR the app's Bearer;
// app/api/stripe/connect read the cookie only, and the tab sent no Bearer. This proves the fix:
//   A · the route: cookie owner and app (Bearer) owner both pass; no session, another operator, a truck_users 'owner' member and
//       an unknown token are refused with the tab's own words (never "Unauthorised", never an address); an admin may read only.
//   B · the tab: it sends the app's Bearer; no button under a refusal; the refusal names the owner's email SHORTENED; a refused
//       "Set up online payments" press toasts the same sentence; an ordinary owner still gets the button.
//   C · lib/mask-email.
//   D · the new words: managePayments.permission.ownerOnly in every language file that has the permission box, {email} once.
// Nothing reaches a database (an in-memory table set), Stripe (lib/stripe/connect is a stand-in) or the network.
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'payments-owner-message' })
const { makeFakePg } = require('./_fake-pg.cjs')
const SEEDS = require('./_country-settings-gb.cjs')
const FX = require('./_lp1d-fixtures.cjs')
const REPO = kit.REPO
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const snake = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/[A-Z]/g, c => '_' + c.toLowerCase()), v]))

let pass = 0, fail = 0
const out = s => process.stdout.write(s + '\n')
const t = (label, ok, detail) => { if (ok) { pass++; out('  ✓ ' + label) } else { fail++; out('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => out(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
for (const k of ['log', 'info', 'warn', 'error', 'debug']) console[k] = () => {}

const OWNER_EMAIL = 'sam.owner@example.test'
const MASKED = 'sam•••r@example.test'
const EN = JSON.parse(read('messages/en-GB.json')).managePayments.permission
const OWNER_ONLY = EN.ownerOnly.replace('{email}', MASKED)
const TOKEN = 'tok-harness', TRUCK = 'harness-truck'
// Users: the owner (operator op-owner), another operator, a crew member with an 'owner' truck_users row, a platform admin.
const U = { owner: 'u-owner', other: 'u-other', member: 'u-member', admin: 'u-admin' }
const JWT = { 'jwt-owner': U.owner, 'jwt-other': U.other }

;(async () => {
  const B = await kit.bundle('payments-owner-message', [
    "export { POST } from '@/app/api/stripe/connect/route'",
    "export { NextRequest } from 'next/server'",
    "export { clearCountrySettingsCache } from '@/lib/country-settings'",
    "export { maskEmail } from '@/lib/mask-email'",
  ].join('\n'), {
    stubs: {
      '@/lib/supabase/server': 'export async function createSupabaseServerClient() { return { auth: { getUser: async () => ({ data: { user: globalThis.__cookieUser ? { id: globalThis.__cookieUser } : null } }) } } }',
      '@/lib/auth/admin': 'export async function verifyAdmin() { return !!globalThis.__isAdmin }\nexport async function adminUser() { return null }',
      '@/lib/stripe/connect': [
        'export async function createConnectedAccount() { globalThis.__created = (globalThis.__created || 0) + 1; return { id: "acct_harness", livemode: false } }',
        'export async function createAccountSession() { return "cs_harness" }',
        'export async function readAccountReadiness() { return { chargesEnabled: false, detailsSubmitted: false, cardPaymentsStatus: null } }',
        'export async function readAccountPosture() { return {} }',
        'export function postureMismatches() { return [] }',
        'export async function readAccountRequirements() { return {} }',
        'export async function registerPaymentMethodDomains() { return [] }',
        'export function platformKeyLivemode() { return false }',
      ].join('\n'),
    },
  })

  function db() {
    const pg = makeFakePg({
      country_settings: [snake(SEEDS.gbFromSeed())],
      trucks: [{ id: TRUCK, dashboard_token: TOKEN, operator_id: 'op-owner', country: 'GB' }],
      operators: [
        { id: 'op-owner', auth_user_id: U.owner, email: OWNER_EMAIL, is_admin: false, stripe_account_id: null, stripe_charges_enabled: false, stripe_account_synced_at: null },
        { id: 'op-other', auth_user_id: U.other, email: 'someone.else@example.test', is_admin: false, stripe_account_id: null },
        { id: 'op-admin', auth_user_id: U.admin, email: 'admin@example.test', is_admin: true, stripe_account_id: null },
      ],
      truck_users: [{ id: 'tu-1', truck_id: TRUCK, auth_user_id: U.member, role: 'owner', email: 'crew@example.test' }],
    })
    // The service client's own getUser(jwt) — how the native Bearer is read (lib/truck-access userIdFromBearer).
    pg.auth = { getUser: async jwt => ({ data: { user: JWT[jwt] ? { id: JWT[jwt] } : null } }) }
    globalThis.__harnessDb = pg
    B.clearCountrySettingsCache?.()
    globalThis.__cookieUser = null; globalThis.__isAdmin = false; globalThis.__created = 0
    return pg
  }
  const call = async (action, { cookie = null, bearer = null, admin = false, token = TOKEN } = {}) => {
    db(); globalThis.__cookieUser = cookie; globalThis.__isAdmin = admin
    const headers = { 'content-type': 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) }
    const r = await B.POST(new B.NextRequest('http://hatchgrab.localhost:3000/api/stripe/connect', { method: 'POST', headers, body: JSON.stringify({ token, action }) }))
    return { status: r.status, body: await r.json().catch(() => ({})) }
  }
  const refusedWell = (r, label) => {
    t(`${label}: 403 NOT_PERMITTED`, r.status === 403 && r.body.code === 'NOT_PERMITTED', r)
    t(`${label}: the words are the tab's "${EN.title}", not "Unauthorised"`, r.body.error === EN.title && !/unauthori[sz]ed/i.test(JSON.stringify(r.body)), r.body)
    t(`${label}: no address in the answer (the token alone learns nothing about the owner)`, !JSON.stringify(r.body).includes('@'), r.body)
  }

  // ── A · the route ────────────────────────────────────────────────────────────────────────────────────────────────
  head('A · app/api/stripe/connect: who may read and press')
  {
    const a = await call('status', { cookie: U.owner })
    t('web owner (cookie): status 200, viewer owner', a.status === 200 && a.body.viewer === 'owner', a)
    const b = await call('status', { bearer: 'jwt-owner' })
    t('🔴 app owner (Bearer, no cookie): status 200, viewer owner — this was the 403 Mondo saw', b.status === 200 && b.body.viewer === 'owner', b)
    const c = await call('create_account', { bearer: 'jwt-owner' })
    t('🔴 app owner (Bearer): "Set up online payments" goes through (one account created)', c.status === 200 && c.body.accountId === 'acct_harness' && globalThis.__created === 1, c)
    refusedWell(await call('status', {}), 'no session')
    refusedWell(await call('create_account', {}), 'no session, pressing the button')
    refusedWell(await call('status', { bearer: 'jwt-other' }), 'another operator (Bearer)')
    refusedWell(await call('create_account', { cookie: U.other }), 'another operator (cookie), pressing the button')
    refusedWell(await call('status', { cookie: U.member }), "a truck_users 'owner' member who is not the truck's operator")
    refusedWell(await call('status', { bearer: 'jwt-unknown' }), 'a Bearer that resolves to no one')
    refusedWell(await call('status', { cookie: U.owner, token: 'tok-nope' }), 'an unknown token')
    const d = await call('status', { cookie: U.admin, admin: true })
    t('platform admin: status 200, viewer platform_admin (reads only)', d.status === 200 && d.body.viewer === 'platform_admin', d)
    const e = await call('create_account', { cookie: U.admin, admin: true })
    t('platform admin: create_account still refused ADMIN_READ_ONLY, nothing created', e.status === 403 && e.body.code === 'ADMIN_READ_ONLY' && globalThis.__created === 0, e)
    const src = read('app/api/stripe/connect/route.ts')
    t("the route no longer sends a bare 'Unauthorised'", !/error:\s*'Unauthorised'/.test(src))
    t('the route reads the caller with lib/truck-access resolveCallerId (cookie, then Bearer) — the question Manage asks', /resolveCallerId\(supabase, req\)/.test(src) && /export async function resolveCallerId/.test(read('lib/truck-access.ts')))
  }

  // ── B · the tab ──────────────────────────────────────────────────────────────────────────────────────────────────
  head('B · components/manage/PaymentsTab: no button under a refusal; the owner named, shortened')
  {
    const ctx = FX.context(kit, REPO)
    const PAY = 'components/manage/PaymentsTab.tsx'
    const M = await kit.bundle('payments-owner-message-tab', [
      "export * as PAY from '@/components/manage/PaymentsTab'",
      "export { featureAccessView } from '@/lib/useFeatures'",
      FX.PROVIDERS,
    ].join('\n'), {
      stubs: {
        '@stripe/connect-js': "export const loadConnectAndInitialize = () => ({ __stub: true })\nexport const loadConnect = async () => ({})",
        '@stripe/react-connect-js': "export const ConnectComponentsProvider = ({ children }) => children\nconst mk = () => () => null\nexport const ConnectAccountOnboarding = mk(); export const ConnectAccountManagement = mk(); export const ConnectNotificationBanner = mk(); export const ConnectPayments = mk(); export const ConnectPayouts = mk()",
        '@/lib/native/session': 'export async function nativeAuthHeader() { return globalThis.__bearer ? { Authorization: "Bearer " + globalThis.__bearer } : {} }',
      },
      // ⚠️ PRODUCTION MODE: the catalogue is precompiled, and a development bundle hands back the bare key for any message with
      // an argument ({email}) — a harness artifact, not the app (emails-i18n-1 bundles the same way).
      define: { 'process.env.NODE_ENV': '"production"' },
      patches: [
        { file: PAY, states: ctx.states(PAY, ['status', 'loading', 'creating', 'fetchError', 'permissionError']) },
        { file: PAY, from: 'const createAccount = async () => {', to: 'const createAccount = (globalThis as any).__payCreate = async () => {' },
      ],
    })
    const Tab = M.PAY.PaymentsTab
    const GB = ctx.GB
    const features = M.featureAccessView({ plan: 'trial', trial_expires_at: null, feature_overrides: {} }, ctx.PLAN_CATALOG, 'GB')
    const toasts = []
    const el = props => FX.inManage(M, GB, kit.h(Tab, { token: TOKEN, onTrial: true, features, showToast: (m, ty) => toasts.push({ m, ty }), ...props }))
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = 'pk_test_harness'
    const notConnected = { accountId: null, chargesEnabled: false, syncedAt: null, detailsSubmitted: false, cardPaymentsStatus: null, viewer: 'owner', livemode: false }
    const BUTTON = JSON.parse(read('messages/en-GB.json')).managePayments.setUp.button
    const html = (state, props) => { const r = ctx.html({ loading: false, ...state }, el(props)); return r.startsWith('ERROR') ? r : kit.textOf(r).text }

    const r1 = html({ permissionError: 'not_permitted' }, { ownerEmail: OWNER_EMAIL })
    t('refused, owner known: the box says "' + OWNER_ONLY + '"', r1.includes(OWNER_ONLY), r1.slice(0, 600))
    t('🔴 refused: NO "' + BUTTON + '" button under it', !r1.includes(BUTTON), r1.slice(0, 900))
    t('refused: the full address never shows', !r1.includes(OWNER_EMAIL))
    const r2 = html({ permissionError: 'not_permitted' }, {})
    t('refused, owner unknown: the box keeps its general body, still no button', r2.includes(EN.title) && r2.includes(EN.body) && !r2.includes(BUTTON), r2.slice(0, 600))
    const r3 = html({ status: notConnected }, { ownerEmail: OWNER_EMAIL })
    t('the owner, not connected: the button is there as before, and no refusal box', r3.includes(BUTTON) && !r3.includes(EN.title), r3.slice(0, 600))

    // The press, refused: the handler is the tab's own (exposed by the patch); fetch answers as the route now does.
    const seen = []
    globalThis.fetch = async (url, init) => { seen.push(init.headers); return { ok: false, status: 403, json: async () => ({ error: EN.title, code: 'NOT_PERMITTED' }) } }
    globalThis.__bearer = 'jwt-owner'
    ctx.html({ loading: false, status: notConnected }, el({ ownerEmail: OWNER_EMAIL }))
    await globalThis.__payCreate()
    t('a refused press toasts "' + OWNER_ONLY + '" as an error — never "Unauthorised"', toasts.length === 1 && toasts[0].m === OWNER_ONLY && toasts[0].ty === 'error', toasts)
    t('🔴 the call carries the app\'s Bearer (nativeAuthHeader)', seen.length === 1 && seen[0].Authorization === 'Bearer jwt-owner', seen)
    toasts.length = 0; seen.length = 0; globalThis.__bearer = null
    globalThis.fetch = async (url, init) => { seen.push(init.headers); return { ok: false, status: 500, json: async () => ({ error: 'Stripe says no' }) } }
    ctx.html({ loading: false, status: notConnected }, el({ ownerEmail: OWNER_EMAIL }))
    await globalThis.__payCreate()
    t('any other failure still toasts the route\'s own words (unchanged); on web no Authorization header', toasts.length === 1 && toasts[0].m === 'Stripe says no' && !('Authorization' in (seen[0] || {})), { toasts, seen })
    t('Manage passes the owner\'s email it already has to the tab', /<PaymentsTab[^>]*ownerEmail=\{ownerEmail\}/.test(read('app/(app)/manage/[token]/page.tsx')))
    t('Manage\'s own "requirements" read (the Payments badge) sends the app\'s Bearer too', /nativeAuthHeader\(\)\.then\(auth => fetch\('\/api\/stripe\/connect'[\s\S]{0,200}\.\.\.auth \}/.test(read('app/(app)/manage/[token]/page.tsx')))
  }

  // ── C · lib/mask-email ───────────────────────────────────────────────────────────────────────────────────────────
  head('C · lib/mask-email')
  {
    const cases = [
      ['pizzapastamondoontour1@gmail.com', 'piz•••1@gmail.com'], [OWNER_EMAIL, MASKED], ['sam@x.com', 's•••@x.com'],
      ['abcdef@x.com', 'abc•••f@x.com'], ['  padded.name@x.com ', 'pad•••e@x.com'], ['no-at-sign', null], ['@x.com', null], ['a@', null], [null, null],
    ]
    for (const [i, want] of cases) t(`maskEmail(${JSON.stringify(i)}) → ${JSON.stringify(want)}`, B.maskEmail(i) === want, B.maskEmail(i))
  }

  // ── D · the words ────────────────────────────────────────────────────────────────────────────────────────────────
  head('D · managePayments.permission.ownerOnly in every language that has the permission box')
  {
    const dir = path.join(REPO, 'messages')
    const bad = [], have = []
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
      const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).managePayments?.permission
      if (!p || !p.body) continue
      const v = p.ownerOnly
      if (typeof v !== 'string' || v.split('{email}').length !== 2 || v === EN.ownerOnly && f !== 'en-GB.json' && !f.startsWith('en-')) bad.push(f); else have.push(f)
      const ns = path.join(dir, 'ns', f.slice(0, -5), 'managePayments.json')
      if (fs.existsSync(ns) && JSON.parse(fs.readFileSync(ns, 'utf8')).permission?.ownerOnly !== v) bad.push(f + ' (ns file out of step)')
    }
    t(`all ${have.length} language files with the box carry it, {email} exactly once, translated (60 expected)`, bad.length === 0 && have.length === 60, bad)
    t('en-GB reads "Only the owner ({email}) can set up payments. Sign in with that email."', EN.ownerOnly === 'Only the owner ({email}) can set up payments. Sign in with that email.', EN.ownerOnly)
  }

  out(`\n${fail ? '🔴 ' : ''}payments-owner-message: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { out('🔴 payments-owner-message crashed: ' + (e && e.stack || e)); process.exit(1) })
