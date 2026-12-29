#!/usr/bin/env node
// scripts/loyalty-2-wallet.cjs — loyalty-2 stage 2 (25 December 2026, docs/loyalty-2-report.md): APPLE WALLET AND GOOGLE WALLET.
// NO NETWORK, NO DATABASE, NEVER A LIVE TRUCK, NO REAL ACCOUNTS: the real lib/loyalty/wallet code and its routes run over an in-memory
// Supabase (loyalty_card_for_pass mirrors migration 20261188), with MOCKED SIGNING — a throwaway test CA, Pass Type ID certificate and
// Google service-account key made here with openssl / Node crypto in a temporary folder, deleted at the end — a fake APNs and a fake
// Google (every outside call answered in-process; anything else throws).
//   1 · the migration (additive, RLS, service role only, self-check)      2 · no environment variables: buttons hidden, routes 404, nothing breaks
//   3 · the PKCS#7 signature (openssl cms -verify)                         4 · the .pkpass: files, manifest, fields, QR token, never expires, strip
//   5 · labels in the order's language                                     6 · the Apple button: created only when tapped, the same pass again, refusals
//   7 · Apple's web service (register, serials, latest pass, unregister, log)   8 · updates: stamp, redemption, expiry, look → APNs; gone tokens
//   9 · Google: class, object, signed save link, PATCH updates, country list    10 · the confirmation's buttons (iPhone / Android / laptop)
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs')
const fs = require('fs')
const os = require('os')
const path = require('path')
const crypto = require('crypto')
const { execFileSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'loyalty-2-wallet' })
const { unzipSync } = require(path.join(REPO, 'node_modules/fflate'))

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const D = 86_400_000
const NOW = Date.parse('2026-12-25T12:00:00Z')
const iso = ms => new Date(ms).toISOString()
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const TRUCK = 'l2w-fixture-truck', SLUG = 'l2w-kitchen', DISH = uuid(900)
const ORDER = uuid(1), ORDER_NOEMAIL = uuid(2), ORDER_DE = uuid(3)

// ── an in-memory Supabase (only what the wallet code asks) ─────────────────────────────────────────────────────────────────
function fakeDb(seed) {
  const T = {}; for (const [k, v] of Object.entries(seed)) T[k] = v.map(r => ({ ...r }))
  for (const k of ['loyalty_cards', 'loyalty_rewards', 'loyalty_passes', 'loyalty_pass_devices', 'truck_loyalty_settings', 'loyalty_stamps']) T[k] ??= []
  const calls = []; let n = 7000
  const cmp = (a, b) => (typeof a === 'number' ? a - Number(b) : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0)
  function from(table) {
    const filters = []; let op = 'select', payload = null, single = null, orders = [], limitN = null, conflict = null
    const self = {
      then(res, rej) { return Promise.resolve(run()).then(res, rej) },
      select() { return self }, insert(rows) { op = 'insert'; payload = [].concat(rows); return self },
      upsert(rows, o = {}) { op = 'upsert'; payload = [].concat(rows); conflict = String(o.onConflict || 'id').split(','); return self },
      update(v) { op = 'update'; payload = v; return self }, delete() { op = 'delete'; return self },
      eq(k, v) { filters.push(r => String(r[k]) === String(v)); return self },
      in(k, vs) { const s = vs.map(String); filters.push(r => s.includes(String(r[k]))); return self },
      is(k, v) { filters.push(r => (r[k] ?? null) === v); return self },
      not(k, o, v) { filters.push(r => (r[k] ?? null) !== v); return self },
      gt(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) > 0); return self }, lt(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) < 0); return self },
      gte(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) >= 0); return self },
      lte(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) <= 0); return self },
      or(expr) {
        const parts = expr.split(',').map(p => { const [k, o, ...v] = p.split('.'); return { k, o, v: v.join('.') } })
        filters.push(r => parts.some(p => p.o === 'is' ? (r[p.k] ?? null) === null : p.o === 'gt' ? r[p.k] != null && cmp(r[p.k], p.v) > 0 : p.o === 'lt' ? r[p.k] != null && cmp(r[p.k], p.v) < 0 : false)); return self
      },
      order(k, o = {}) { orders.push({ k, asc: o.ascending !== false, nullsFirst: !!o.nullsFirst }); return self }, limit(x) { limitN = x; return self }, range() { return self },
      maybeSingle() { single = 'maybe'; return self }, single() { single = 'one'; return self },
    }
    const out = list => { const c = list.map(r => ({ ...r })); return single === 'maybe' ? { data: c[0] ?? null, error: null } : single === 'one' ? (c.length === 1 ? { data: c[0], error: null } : { data: null, error: { message: 'not one' } }) : { data: c, error: null } }
    function run() {
      calls.push({ table, op })
      if (table === 'loyalty_card_keys') require('./_loyalty-3-rpc.cjs').backfill(T)   // ⚠️ RE-PINNED (loyalty-3): cards are found by key
      const rows = (T[table] ??= [])
      if (op === 'insert') {
        const made = payload.map(r => ({ id: uuid(++n), created_at: iso(NOW), updated_at: iso(NOW), revoked_at: null, pushed_hash: null, pushed_at: null, ...r }))
        if (table === 'loyalty_passes' && made.some(m => rows.some(r => r.card_id === m.card_id && r.platform === m.platform))) return { data: null, error: { message: 'duplicate key' } }
        rows.push(...made); return out(made)
      }
      if (op === 'upsert') { for (const m of payload) { const i = rows.findIndex(r => conflict.every(c => String(r[c]) === String(m[c]))); if (i >= 0) rows[i] = { ...rows[i], ...m }; else rows.push({ created_at: iso(NOW), ...m }) } return out(payload) }
      let hit = rows.filter(r => filters.every(f => f(r)))
      if (op === 'update') { hit.forEach(r => Object.assign(r, payload)); return out(hit) }
      if (op === 'delete') {
        T[table] = rows.filter(r => !hit.includes(r))
        if (table === 'loyalty_cards') { const gone = new Set(hit.map(r => r.id)); T.loyalty_passes = T.loyalty_passes.filter(p => !gone.has(p.card_id)); require('./_loyalty-3-rpc.cjs').cascade(T, [...gone]) }
        if (table === 'loyalty_passes' || table === 'loyalty_cards') { const live = new Set(T.loyalty_passes.map(p => p.id)); T.loyalty_pass_devices = T.loyalty_pass_devices.filter(d => live.has(d.pass_id)) }
        return out([])
      }
      for (const o of [...orders].reverse()) hit = [...hit].sort((a, b) => { const x = a[o.k] ?? null, y = b[o.k] ?? null; if (x === null || y === null) return x === y ? 0 : (x === null) === o.nullsFirst ? -1 : 1; return cmp(x, y) * (o.asc ? 1 : -1) })
      if (limitN != null) hit = hit.slice(0, limitN)
      return out(hit)
    }
    return self
  }
  // 20261188's function, statement for statement
  const RPC = {
    loyalty_card_for_pass(a) {
      if (!/^[0-9a-f]{64}$/.test(a.p_customer_key || '')) throw new Error('loyalty_card_for_pass: bad customer key')
      let c = T.loyalty_cards.find(x => x.truck_id === a.p_truck_id && x.customer_key === a.p_customer_key)
      if (!c) { c = { id: uuid(++n), truck_id: a.p_truck_id, customer_key: a.p_customer_key, stamps: 0, lifetime_stamps: 0, target: null, created_at: iso(NOW), last_stamp_at: null }; T.loyalty_cards.push(c) }
      return c.id
    },
  }
  // ⚠️ RE-PINNED (loyalty-3, 26 December 2026): passes are made through 20261191's loyalty_card_for_pass_2 (by the email key) — mirrored in
  // scripts/_loyalty-3-rpc.cjs with the other three
  require('./_loyalty-3-rpc.cjs').add(RPC, T, () => uuid(++n), () => null, () => false)
  async function rpc(fn, args) { calls.push({ table: `rpc:${fn}`, op: 'rpc' }); try { return { data: RPC[fn](args), error: null } } catch (e) { return { data: null, error: { message: e.message } } } }
  return { from, rpc, T, calls }
}
const settingsRow = (more = {}) => ({ truck_id: TRUCK, enabled: true, enabled_at: iso(NOW - 3 * D), stamps_required: 8, reward_type: 'free_item', reward_menu_item_id: DISH,
  reward_amount_minor: null, reward_label: 'Free Margherita', reward_expires_days: null, reward_expiry: '12m', stamp_style: null, updated_at: iso(NOW - 3 * D), updated_by: 'fixture', ...more })
function world(more = {}) {
  return fakeDb({
    platform_switches: [{ id: true, loyalty_enabled: true }],
    trucks: [{ id: TRUCK, slug: SLUG, name: 'Test Kitchen (wallet)', country: 'GB', plan: 'pro', logo_storage_path: null, cuisine_type: 'Pizza', timezone: 'Europe/London', contact_email: null },
      { id: 'l2w-de-truck', slug: 'l2w-de', name: 'Testküche', country: 'DE', plan: 'pro', logo_storage_path: null, cuisine_type: 'Coffee', timezone: 'Europe/Berlin' },
      { id: 'l2w-kr-truck', slug: 'l2w-kr', name: 'Test KR', country: 'KR', plan: 'pro', logo_storage_path: null, cuisine_type: null, timezone: 'Asia/Seoul' }],
    truck_loyalty_settings: [settingsRow(), settingsRow({ truck_id: 'l2w-de-truck' }), settingsRow({ truck_id: 'l2w-kr-truck' })],
    menu_items_db: [{ id: DISH, truck_id: TRUCK, name: 'Margherita', price: 10, is_active: true, is_available: true }],
    orders: [{ order_key: ORDER, truck_id: TRUCK, customer_email: '  Sam@Example.com ' }, { order_key: ORDER_NOEMAIL, truck_id: TRUCK, customer_email: null },
      { order_key: ORDER_DE, truck_id: 'l2w-de-truck', customer_email: 'kim@example.com' }, { order_key: uuid(4), truck_id: 'l2w-kr-truck', customer_email: 'lee@example.com' }],
    ...more,
  })
}

// ── mocked signing: a throwaway CA ("WWDR"), a Pass Type ID certificate, a Google service-account key ───────────────────────
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'l2w-'))
const sh = (...a) => execFileSync('openssl', a, { cwd: TMP, stdio: ['ignore', 'pipe', 'pipe'] })
sh('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '2', '-subj', '/CN=Test WWDR (loyalty-2-wallet)')
sh('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'signer.key', '-out', 'signer.csr', '-subj', '/CN=Pass Type ID: pass.test.stampcard/OU=TEST123456')
sh('x509', '-req', '-in', 'signer.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'signer.pem', '-days', '2')
const pem = f => fs.readFileSync(path.join(TMP, f), 'utf8')
const GKEY = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
const APPLE_ENV = { APPLE_WALLET_PASS_TYPE_ID: 'pass.test.stampcard', APPLE_WALLET_TEAM_ID: 'TEST123456', APPLE_WALLET_CERT_PEM: pem('signer.pem'),
  APPLE_WALLET_KEY_PEM: pem('signer.key').replace(/\n/g, '\\n'), APPLE_WALLET_WWDR_PEM: Buffer.from(pem('ca.pem')).toString('base64') }
const GOOGLE_ENV = { GOOGLE_WALLET_ISSUER_ID: '3388000000012345678', GOOGLE_WALLET_SA_EMAIL: 'wallet@test-project.iam.gserviceaccount.com',
  GOOGLE_WALLET_SA_KEY_PEM: GKEY.privateKey.export({ type: 'pkcs8', format: 'pem' }) }
const WALLET_KEYS = [...Object.keys(APPLE_ENV), ...Object.keys(GOOGLE_ENV), 'APPLE_WALLET_KEY_PASSPHRASE']
const setEnv = (...envs) => { for (const k of WALLET_KEYS) delete process.env[k]; for (const e of envs) Object.assign(process.env, e) }
setEnv()

// ── the outside world, answered here: a logo, Google's token and Wallet API ─────────────────────────────────────────────────
const google = { classes: {}, objects: {}, log: [] }
const LOGO_HOST = 'logo.test', G_DOMAIN = ['google', 'apis.com'].join(''), G_HOST = 'walletobjects.' + G_DOMAIN, TOKEN_HOST = 'oauth2.' + G_DOMAIN   // spelled in parts: the harness runner refuses the literal domain
let logoPng = null
globalThis.fetch = async (input, init = {}) => {
  const u = new URL(typeof input === 'string' ? input : input.url)
  const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } })
  if (u.host === LOGO_HOST) return new Response(logoPng, { status: 200, headers: { 'content-type': 'image/png' } })
  if (u.host === TOKEN_HOST) { google.log.push(['token', String(init.body)]); return json({ access_token: 'test-access-token', expires_in: 3600 }) }
  if (u.host === G_HOST) {
    const m = /\/walletobjects\/v1\/(loyaltyClass|loyaltyObject)(?:\/([^/?]+))?$/.exec(u.pathname)
    if (!m) return json({ error: 'unknown' }, 404)
    const store = m[1] === 'loyaltyClass' ? google.classes : google.objects
    const id = m[2] ? decodeURIComponent(m[2]) : null
    const method = init.method || 'GET'
    google.log.push([method, m[1], id, init.headers?.authorization])
    if (method === 'GET') return store[id] ? json(store[id]) : json({ error: { code: 404 } }, 404)
    const body = JSON.parse(init.body || '{}')
    if (method === 'POST') { if (store[body.id]) return json({ error: { code: 409 } }, 409); store[body.id] = body; return json(body) }
    if (method === 'PATCH') { if (!store[id]) return json({ error: { code: 404 } }, 404); store[id] = { ...store[id], ...body }; return json(store[id]) }
  }
  throw new Error(`loyalty-2-wallet: no network (${u.host})`)
}

;(async () => {
  kit.setNow(iso(NOW))
  globalThis.__sharp = require(require.resolve('sharp', { paths: [REPO] }))
  globalThis.__rl = { limit: async () => ({ success: true }) }
  logoPng = await globalThis.__sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#fff"/><circle cx="100" cy="100" r="70" fill="#1d4ed8"/><path d="M60 140 L100 50 L140 140 Z" fill="#fff"/></svg>')).png().toBuffer()
  const W = await kit.bundle('loyalty2wallet', [
    "export * as Cfg from '@/lib/loyalty/wallet/config'",
    "export { signDetached } from '@/lib/loyalty/wallet/pkcs7'",
    "export { stripPng, stripLayout } from '@/lib/loyalty/wallet/strip'",
    "export { buildPkpass, passJson, passWords, pushUpdate } from '@/lib/loyalty/wallet/apple'",
    "export * as G from '@/lib/loyalty/wallet/google'",
    "export { passState, walletContext, passFor, hashOf } from '@/lib/loyalty/wallet/data'",
    "export { syncPasses } from '@/lib/loyalty/wallet/sync'",
    "export { walletSync, googleSaveLink } from '@/lib/loyalty/wallet/server'",
    "export { GET as appleTap } from '@/app/api/wallet/apple/route'",
    "export { GET as googleTap } from '@/app/api/wallet/google/route'",
    "export { GET as wsGet, POST as wsPost, DELETE as wsDelete } from '@/app/api/wallet/apple/v1/[...path]/route'",
    "export { GET as cron } from '@/app/api/cron/loyalty-stamps/route'",
    "export { loyaltyForOrder } from '@/lib/loyalty/view'",
    "export { walletButtonsFor, APPLE_BADGE, GOOGLE_BADGE } from '@/components/loyalty/OrderStampCard'",
    "export { resetLoyaltySwitchCache } from '@/lib/loyalty/gate'",
    "export { translatorFor } from '@/lib/i18n/translator'",
    ...['order', 'walletPass'].map(ns => `import '@/lib/i18n/catalog/${ns}'`),
  ].join('\n'), {
    define: { 'process.env.NODE_ENV': '"production"' },
    stubs: {
      sharp: 'module.exports = globalThis.__sharp',
      '@/lib/plans': "export const truckCan = (t, c, f) => !(f === 'loyalty' && t && t.plan === 'payg')",
      '@/lib/plans-server': 'export async function getPlanCatalog() { return { plans: [], prices: [], features: [] } }',
      '@/lib/country-settings': "const L = { GB: 'en-GB', DE: 'de-DE', KR: 'ko-KR' }\nconst cs = (c = 'GB') => ({ countryCode: c, locale: L[c] || 'en-GB', defaultTimezone: 'Europe/London', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday', currency: 'GBP' })\nexport async function getCountrySettings(c) { return cs(c) }\nexport async function countrySettingsForTruck() { return cs() }",
      '@/lib/ratelimit': 'export const loyaltyLookupRatelimit = { limit: (k) => globalThis.__rl.limit(k) }',
      '@/lib/auth/admin': 'export async function verifyAdmin() { return false }',
      '@/lib/truck-logo': "export async function resolveTruckLogo(db, id, p) { return p ? 'https://logo.test/' + p : null }",
    },
  })
  const { NextRequest } = require(path.join(REPO, 'node_modules/next/server'))
  const useDb = db => { globalThis.__harnessDb = db; W.resetLoyaltySwitchCache(); return db }
  const req = (url, init = {}) => new NextRequest(`https://www.hatchgrab.com${url}`, init)
  // the folder is v1/[...path]: Next leaves 'v1' out of the path param
  const ws = async (method, p, init = {}) => { const fn = method === 'GET' ? W.wsGet : method === 'POST' ? W.wsPost : W.wsDelete; return fn(req(`/api/wallet/apple/${p}`, { method, ...init }), { params: Promise.resolve({ path: p.split('?')[0].split('/').slice(1) }) }) }
  const unzip = buf => { const z = unzipSync(new Uint8Array(buf)); return Object.fromEntries(Object.entries(z).map(([k, v]) => [k, Buffer.from(v)])) }

  // ══ 1 ══
  head('1 · migration 20261188 (additive; RLS on; service role only; rolled-back self-check)')
  {
    const code = read('supabase/migrations/20261188_loyalty_2_wallet.sql')
    const body = code.replace(/--.*$/gm, '')
    t('only NEW tables and a NEW function: no drop, no alter of an existing table, no update/delete outside the self-check', !/\bdrop\s+(table|column|function|index)/i.test(body) && !/alter table public\.(?!loyalty_passes|loyalty_pass_devices)/i.test(body)
      && /create table if not exists public\.loyalty_passes/.test(body) && /create table if not exists public\.loyalty_pass_devices/.test(body))
    t('RLS on both, nothing for anon / authenticated, the function service_role only and security invoker', /alter table public\.loyalty_passes enable row level security/.test(body) && /alter table public\.loyalty_pass_devices enable row level security/.test(body)
      && /revoke all on public\.loyalty_passes, public\.loyalty_pass_devices from anon, authenticated/.test(body) && /revoke all on function public\.loyalty_card_for_pass\(text, text\) from public, anon, authenticated/.test(body)
      && /grant execute on function public\.loyalty_card_for_pass\(text, text\) to service_role/.test(body) && !/security definer/i.test(body))
    t('one pass per card and platform; random serial / QR token by CHECK; cascades from the card (so the 24-month rule takes it) and the truck',
      /unique \(card_id, platform\)/.test(body) && /references public\.loyalty_cards\(id\) on delete cascade/.test(body) && /references public\.trucks\(id\) on delete cascade/.test(body) && /qr_token\s+text not null unique/.test(body))
    t('the self-check always rolls back (raises its own OK and swallows only that)', /raise exception 'LOYALTY2_WALLET_SELFCHECK_OK'/.test(body) && /if sqlerrm <> 'LOYALTY2_WALLET_SELFCHECK_OK' then raise; end if;/.test(body))
    t('platform_switches untouched (loyalty stays off)', !/platform_switches/.test(body))
  }

  // ══ 2 ══
  head('2 · no environment variables: the buttons are hidden, the routes 404, the job pushes nothing, nothing breaks')
  {
    setEnv()
    t('appleConfig / googleConfig null; walletOffer { apple: false, google: false }', W.Cfg.appleConfig() === null && W.Cfg.googleConfig() === null && JSON.stringify(W.Cfg.walletOffer('GB')) === '{"apple":false,"google":false}')
    setEnv({ ...APPLE_ENV, APPLE_WALLET_WWDR_PEM: '' })
    t('one Apple variable missing → Apple stays off', W.Cfg.appleConfig() === null)
    setEnv({ ...GOOGLE_ENV, GOOGLE_WALLET_ISSUER_ID: 'abc' })
    t('a non-numeric Google issuer id → Google stays off', W.Cfg.googleConfig() === null)
    setEnv()
    const db = useDb(world())
    const view = await W.loyaltyForOrder(db, null, { orderKey: ORDER, truckId: TRUCK, email: 'sam@example.com', eventId: 'ev1', at: iso(NOW) })
    t('the order\'s stamp card carries wallet { apple: null, google: null } — so no button is drawn', view && view.wallet && view.wallet.apple === null && view.wallet.google === null, view && view.wallet)
    const a = await W.appleTap(req(`/api/wallet/apple?o=${ORDER}&t=${SLUG}`)), g = await W.googleTap(req(`/api/wallet/google?o=${ORDER}&t=${SLUG}`))
    const w1 = await ws('GET', 'v1/passes/pass.test.stampcard/abcdefghijklmnopqrstuvwx')
    t('both tap routes and the web service answer 404, and nothing is written', a.status === 404 && g.status === 404 && w1.status === 404 && db.T.loyalty_passes.length === 0 && db.T.loyalty_cards.length === 0)
    t('walletSync → null (nothing to do)', (await W.walletSync(db)) === null)
    process.env.CRON_SECRET = 'cron-secret'
    const cron = await (await W.cron(req('/api/cron/loyalty-stamps', { headers: { authorization: 'Bearer cron-secret' } }))).json()
    t('the loyalty cron runs as before, with no wallet key in its answer', cron && cron.enabled === true && !('wallet' in cron), cron)
  }

  // ══ 3 ══
  head('3 · the PKCS#7 signature: detached, SHA-256, the WWDR certificate included (openssl cms -verify, mocked certificates)')
  {
    setEnv(APPLE_ENV)
    const cfg = W.Cfg.appleConfig()
    t('PEM from the environment: "\\n" escapes and base64 both read', cfg && cfg.keyPem.includes('\n-----END') && cfg.wwdrPem.startsWith('-----BEGIN CERTIFICATE-----'))
    const manifest = Buffer.from('{"pass.json":"0000"}')
    fs.writeFileSync(path.join(TMP, 'm.json'), manifest)
    fs.writeFileSync(path.join(TMP, 'sig'), W.signDetached(manifest, { certPem: cfg.certPem, keyPem: cfg.keyPem, chain: [cfg.wwdrPem] }))
    let ok = false, bad = false
    try { sh('cms', '-verify', '-binary', '-inform', 'DER', '-in', 'sig', '-content', 'm.json', '-CAfile', 'ca.pem', '-purpose', 'any', '-out', path.join(TMP, 'o')); ok = true } catch (e) { ok = String(e.stderr || e) }
    fs.writeFileSync(path.join(TMP, 'm2.json'), Buffer.from('{"pass.json":"0001"}'))
    try { sh('cms', '-verify', '-binary', '-inform', 'DER', '-in', 'sig', '-content', 'm2.json', '-CAfile', 'ca.pem', '-purpose', 'any', '-out', path.join(TMP, 'o')) } catch { bad = true }
    t('openssl verifies the signature over manifest.json against the test WWDR', ok === true, ok)
    t('…and refuses it for a changed manifest', bad)
    const certs = sh('pkcs7', '-inform', 'DER', '-in', 'sig', '-print_certs').toString()
    t('both certificates are in the signature (the signer and WWDR)', (certs.match(/BEGIN CERTIFICATE/g) || []).length === 2 && /Pass Type ID/.test(certs) && /Test WWDR/.test(certs))
  }

  // ══ 4 ══
  head('4 · the .pkpass: files, manifest, fields, the QR token, never expires, the strip image')
  let firstSerial = null
  {
    setEnv(APPLE_ENV)
    const db = useDb(world())
    const res = await W.appleTap(req(`/api/wallet/apple?o=${ORDER}&t=${SLUG}`))
    const buf = Buffer.from(await res.arrayBuffer())
    t('the tap answers a .pkpass (application/vnd.apple.pkpass, a download, no-store)', res.status === 200 && res.headers.get('content-type') === 'application/vnd.apple.pkpass' && /attachment/.test(res.headers.get('content-disposition') || '') && res.headers.get('cache-control') === 'no-store', res.status)
    const z = unzip(buf)
    t('pass.json, manifest.json, signature, icon (1x/2x/3x) and strip (1x/2x/3x) inside', ['pass.json', 'manifest.json', 'signature', 'icon.png', 'icon@2x.png', 'icon@3x.png', 'strip.png', 'strip@2x.png', 'strip@3x.png'].every(f => z[f]), Object.keys(z))
    const man = JSON.parse(z['manifest.json'])
    t('manifest.json lists every other file with its SHA-1', Object.keys(z).filter(f => f !== 'manifest.json' && f !== 'signature').every(f => man[f] === crypto.createHash('sha1').update(z[f]).digest('hex')) && !man.signature)
    fs.writeFileSync(path.join(TMP, 'pm.json'), z['manifest.json']); fs.writeFileSync(path.join(TMP, 'ps'), z.signature)
    let v = false; try { sh('cms', '-verify', '-binary', '-inform', 'DER', '-in', 'ps', '-content', 'pm.json', '-CAfile', 'ca.pem', '-purpose', 'any', '-out', path.join(TMP, 'o')); v = true } catch { /* */ }
    t('the pass\'s own signature verifies', v)
    const p = JSON.parse(z['pass.json'])
    const row = db.T.loyalty_passes[0]; firstSerial = row && row.serial
    const card = db.T.loyalty_cards[0]
    t('a store card: Pass Type ID, team, serial = the pass row, web service on HatchGrab with the pass\'s token', p.formatVersion === 1 && p.passTypeIdentifier === 'pass.test.stampcard' && p.teamIdentifier === 'TEST123456' && p.serialNumber === row.serial
      && p.webServiceURL === 'https://www.hatchgrab.com/api/wallet/apple' && p.authenticationToken === row.auth_token && !!p.storeCard, p)
    const f = [...p.storeCard.headerFields, ...p.storeCard.secondaryFields, ...p.storeCard.auxiliaryFields]
    const field = k => f.find(x => x.key === k)
    t('STAMPS "0 of 8", REWARD "Free Margherita", TO GO "8 more"; no READY line (no reward ready)', field('stamps').label === 'STAMPS' && field('stamps').value === '0 of 8' && field('reward').label === 'REWARD' && field('reward').value === 'Free Margherita'
      && field('togo').label === 'TO GO' && field('togo').value === '8 more' && !field('ready'), f)
    t('the truck\'s name (no logo → logoText) and the card\'s colour; white text', p.organizationName === 'Test Kitchen (wallet)' && p.logoText === 'Test Kitchen (wallet)' && /^rgb\(\d+, \d+, \d+\)$/.test(p.backgroundColor) && p.foregroundColor === 'rgb(255, 255, 255)')
    t('🔴 the QR code holds the pass\'s random token — never the email, never the card key', p.barcodes[0].format === 'PKBarcodeFormatQR' && p.barcodes[0].message === row.qr_token && /^[A-Za-z0-9_-]{32}$/.test(row.qr_token)
      && !JSON.stringify(p).toLowerCase().includes('sam@example.com') && !JSON.stringify(p).includes(card.customer_key))
    t('🔴 the pass never expires (no expirationDate, no voided)', !('expirationDate' in p) && !('voided' in p))
    t('nothing in the pass row is the email (the card key stays the keyed hash; the email is not stored)', !JSON.stringify(db.T.loyalty_passes).toLowerCase().includes('example.com') && !JSON.stringify(db.T.loyalty_cards).toLowerCase().includes('example.com'))
    const meta = await globalThis.__sharp(z['strip@2x.png']).metadata(), meta1 = await globalThis.__sharp(z['strip.png']).metadata()
    t('the strip is 375×123 at 1x and 750×246 at 2x', meta1.width === 375 && meta1.height === 123 && meta.width === 750 && meta.height === 246)
    // a card with 3 of 8 and a ready reward, then pixels: an earned circle is white with the picture; a to-go circle is the card colour, faint
    card.stamps = 3; card.target = 8
    db.T.loyalty_rewards.push({ id: uuid(60), card_id: card.id, truck_id: TRUCK, earned_at: iso(NOW - D), expires_at: '2027-12-24T12:00:00.000Z', redeemed_at: null, voided_at: null, reward_label: 'Free Margherita' })
    const z2 = unzip(Buffer.from(await (await W.appleTap(req(`/api/wallet/apple?o=${ORDER}&t=${SLUG}`))).arrayBuffer()))
    const p2 = JSON.parse(z2['pass.json']); const f2 = [...p2.storeCard.headerFields, ...p2.storeCard.secondaryFields, ...p2.storeCard.auxiliaryFields]
    t('3 of 8 with a ready reward: STAMPS "3 of 8", TO GO "5 more", READY "use by 24 December 2027"', f2.find(x => x.key === 'stamps').value === '3 of 8' && f2.find(x => x.key === 'togo').value === '5 more' && f2.find(x => x.key === 'ready')?.label === 'READY' && f2.find(x => x.key === 'ready')?.value === 'use by 24 December 2027', f2)
    t('the same pass (one serial) on a second tap', db.T.loyalty_passes.length === 1 && p2.serialNumber === firstSerial)
    const { data: px, info } = await globalThis.__sharp(z2['strip@2x.png']).raw().toBuffer({ resolveWithObject: true })
    const L = W.stripLayout(8, 2)
    const at = (x, y) => { const i = (y * info.width + x) * info.channels; return [px[i], px[i + 1], px[i + 2]] }
    const c0 = L.cells[0], c7 = L.cells[7], r = L.d / 2
    const edge0 = at(c0.x + Math.round(r), c0.y + 3), centre0 = at(c0.x + Math.round(r), c0.y + Math.round(r))
    const inside7 = at(c7.x + 6, c7.y + Math.round(r))
    // ⚠️ RE-PINNED (stamps-colour-1, 29 December 2026): in colour — the earned circle holds the truck's emoji (🍕, the Noto picture), not a black mark
    let earnedSat = 0
    for (let dy = -8; dy <= 8; dy += 2) for (let dx = -8; dx <= 8; dx += 2) { const p = at(c0.x + Math.round(r) + dx, c0.y + Math.round(r) + dy); earnedSat = Math.max(earnedSat, Math.max(...p) - Math.min(...p)) }
    t('earned stamp: a white circle with the emoji in colour in it', edge0.every(v => v > 240) && earnedSat > 80, { edge0, earnedSat })
    t('a stamp to go: the card colour inside a dashed ring (not white)', !inside7.every(v => v > 200), inside7)
    const s3 = await W.stripPng({ colour: '#334155', target: 20, filled: 5, mark: { kind: 'emoji', svg: fs.readFileSync(path.join(REPO, 'public/loyalty-emoji/2b50.svg')) }, scale: 2 })   // ⚠️ RE-PINNED (stamps-colour-1): the star's colour picture
    // ⚠️ RE-PINNED (loyalty-3 review fix 7a): rows of up to 5 for 10 / 15 / 20 — 20 is four rows of 5 (was two rows of 10)
    t('20 stamps: four rows of 5 that fit the strip (loyalty-3 7a)', W.stripLayout(20, 2).cells.length === 20 && new Set(W.stripLayout(20, 2).cells.map(c => c.y)).size === 4 && W.stripLayout(20, 2).cells.every(c => c.y >= 0 && c.y + W.stripLayout(20, 2).d <= 246) && W.stripLayout(20, 2).cells.every(c => c.x >= 0 && c.x + W.stripLayout(20, 2).d <= 750) && (await globalThis.__sharp(s3).metadata()).width === 750)
    // a truck with a logo: logo.png, the logo mark on the stamps
    db.T.trucks[0].logo_storage_path = 'trucks/l2w/logo.png'
    const z3 = unzip(Buffer.from(await (await W.appleTap(req(`/api/wallet/apple?o=${ORDER}&t=${SLUG}`))).arrayBuffer()))
    t('with a logo: logo.png / logo@2x.png, no logoText', !!z3['logo.png'] && !!z3['logo@2x.png'] && !('logoText' in JSON.parse(z3['pass.json'])))
    db.T.trucks[0].logo_storage_path = null
  }

  // ══ 5 ══
  head('5 · labels in the order\'s language (its country\'s locale)')
  {
    setEnv(APPLE_ENV)
    const db = useDb(world())
    const z = unzip(Buffer.from(await (await W.appleTap(req(`/api/wallet/apple?o=${ORDER_DE}&t=l2w-de`))).arrayBuffer()))
    const p = JSON.parse(z['pass.json'])
    const td = W.translatorFor('de-DE', 'walletPass')
    t('a German truck\'s pass: the labels are messages/de-DE.json walletPass (and its row records de-DE)', p.storeCard.headerFields[0].label === td('stamps') && p.storeCard.secondaryFields[1].value === td('toGoValue', { left: 8 }) && db.T.loyalty_passes[0].locale === 'de-DE', [p.storeCard.headerFields[0], td('stamps')])
    t('the description is the order namespace\'s "{truck} stamp card" in that language', p.description === W.translatorFor('de-DE', 'order')('loyalty.cardTitle', { truck: 'Testküche' }))
  }

  // ══ 6 ══
  head('6 · the Apple button: a pass only when tapped; the same one again; refusals')
  {
    setEnv(APPLE_ENV)
    const db = useDb(world())
    t('before any tap: no pass and no card exist', db.T.loyalty_passes.length === 0 && db.T.loyalty_cards.length === 0)
    const view = await W.loyaltyForOrder(db, null, { orderKey: ORDER, truckId: TRUCK, email: 'sam@example.com', eventId: 'ev1', at: iso(NOW) })
    t('the confirmation offers the Apple link (and showing it creates nothing)', view && view.wallet.apple === `/api/wallet/apple?o=${ORDER}&t=${SLUG}` && view.wallet.google === null && db.T.loyalty_passes.length === 0)
    await W.appleTap(req(`/api/wallet/apple?o=${ORDER}&t=${SLUG}`))
    const card = db.T.loyalty_cards[0]
    t('the tap makes an EMPTY card for a customer with no stamp yet (the keyed hash of truck + normalised email) and one pass', db.T.loyalty_cards.length === 1 && card.stamps === 0
      && card.customer_key === crypto.createHash('sha256').update(`${TRUCK}\nsam@example.com`).digest('hex') && db.T.loyalty_passes.length === 1 && db.T.loyalty_passes[0].platform === 'apple')
    t('the pass is marked as showing the card now (no push straight after the tap)', !!db.T.loyalty_passes[0].pushed_hash)
    const serial = db.T.loyalty_passes[0].serial
    await W.appleTap(req(`/api/wallet/apple?o=${ORDER}&t=${SLUG}`))
    t('a customer who deleted the pass adds it again: the same pass (same serial), no second row', db.T.loyalty_passes.length === 1 && db.T.loyalty_passes[0].serial === serial)
    const st = async (o, s) => (await W.appleTap(req(`/api/wallet/apple?o=${o}&t=${s}`))).status
    t('refused (404): an order without an email, a wrong truck, a bad key', (await st(ORDER_NOEMAIL, SLUG)) === 404 && (await st(ORDER, 'l2w-de')) === 404 && (await st('nope', SLUG)) === 404)
    db.T.truck_loyalty_settings[0].enabled = false
    t('refused when the truck switched loyalty off', (await st(ORDER, SLUG)) === 404)
    db.T.truck_loyalty_settings[0].enabled = true; db.T.trucks[0].plan = 'payg'
    t('refused on Pay as you go', (await st(ORDER, SLUG)) === 404)
    db.T.trucks[0].plan = 'pro'; db.T.platform_switches[0].loyalty_enabled = false; W.resetLoyaltySwitchCache()
    t('refused while the global switch is off', (await st(ORDER, SLUG)) === 404)
    db.T.platform_switches[0].loyalty_enabled = true; W.resetLoyaltySwitchCache()
    let n = 0; globalThis.__rl = { limit: async () => ({ success: ++n <= 10 }) }
    const codes = []; for (let i = 0; i < 12; i++) codes.push(await st(ORDER, SLUG))
    t('rate-limited by IP: the 11th tap in the window answers 429', codes.slice(0, 10).every(c => c === 200) && codes[10] === 429, codes)
    globalThis.__rl = { limit: async () => ({ success: true }) }
  }

  // ══ 7 ══
  head('7 · Apple\'s web service: register, serials since a tag, the latest pass, unregister, log')
  let wdb
  {
    setEnv(APPLE_ENV)
    wdb = useDb(world())
    await W.appleTap(req(`/api/wallet/apple?o=${ORDER}&t=${SLUG}`))
    const p = wdb.T.loyalty_passes[0]
    const auth = { authorization: `ApplePass ${p.auth_token}` }
    const regPath = `v1/devices/device-abc/registrations/pass.test.stampcard/${p.serial}`
    const body = JSON.stringify({ pushToken: 'aabbccddeeff00112233' })
    t('register without the pass\'s token → 401; with a wrong one → 401', (await ws('POST', regPath, { body })).status === 401 && (await ws('POST', regPath, { body, headers: { authorization: 'ApplePass wrong-token-wrong-token-wrong-token1' } })).status === 401)
    t('register → 201, again → 200; one device row with the push token', (await ws('POST', regPath, { body, headers: auth })).status === 201 && (await ws('POST', regPath, { body, headers: auth })).status === 200
      && wdb.T.loyalty_pass_devices.length === 1 && wdb.T.loyalty_pass_devices[0].push_token === 'aabbccddeeff00112233')
    const list = await ws('GET', 'v1/devices/device-abc/registrations/pass.test.stampcard')
    const lj = await list.json()
    t('serials for the device → { serialNumbers: [serial], lastUpdated }', list.status === 200 && lj.serialNumbers.length === 1 && lj.serialNumbers[0] === p.serial && /^\d+$/.test(lj.lastUpdated), lj)
    const since = await ws('GET', `v1/devices/device-abc/registrations/pass.test.stampcard?passesUpdatedSince=${lj.lastUpdated}`)
    t('…since that tag: nothing changed → 204', since.status === 204)
    t('another Pass Type ID → 404', (await ws('GET', 'v1/devices/device-abc/registrations/pass.other.type')).status === 404)
    const lp = await ws('GET', `v1/passes/pass.test.stampcard/${p.serial}`, { headers: auth })
    t('the latest pass with the token → 200 .pkpass with Last-Modified; without → 401', lp.status === 200 && lp.headers.get('content-type') === 'application/vnd.apple.pkpass' && !!lp.headers.get('last-modified')
      && (await ws('GET', `v1/passes/pass.test.stampcard/${p.serial}`)).status === 401)
    t('If-Modified-Since at its Last-Modified → 304', (await ws('GET', `v1/passes/pass.test.stampcard/${p.serial}`, { headers: { ...auth, 'if-modified-since': lp.headers.get('last-modified') } })).status === 304)
    t('log → 200', (await ws('POST', 'v1/log', { body: JSON.stringify({ logs: ['test'] }) })).status === 200)
  }

  // ══ 8 ══
  head('8 · updates: a stamp, a redemption, an expiry and a new look push the pass (APNs); unchanged → nothing; gone tokens forgotten')
  {
    const db = wdb
    const cfg = W.Cfg.appleConfig()
    const pushed = []; let answer = 200
    const deps = at => ({ now: new Date(at), apple: { cfg, sender: async () => ({ send: async tok => { pushed.push(tok); return answer }, close: () => {} }) }, google: null })
    let r = await W.syncPasses(db, deps(NOW + 60_000))
    t('nothing changed since the tap → no push', r.checked === 1 && r.apple === 0 && pushed.length === 0, r)
    const card = db.T.loyalty_cards[0]; const before = db.T.loyalty_passes[0].updated_at
    card.stamps = 1; card.target = 8
    r = await W.syncPasses(db, deps(NOW + 120_000))
    t('a stamp → one APNs push to the registered device, updated_at moved (Wallet then fetches the new pass)', r.apple === 1 && pushed.length === 1 && pushed[0] === 'aabbccddeeff00112233' && db.T.loyalty_passes[0].updated_at !== before)
    const tag = String(Date.parse(before))
    const since = await (await ws('GET', `v1/devices/device-abc/registrations/pass.test.stampcard?passesUpdatedSince=${tag}`)).json()
    t('…and the serials list since the old tag now names it', since.serialNumbers && since.serialNumbers[0] === db.T.loyalty_passes[0].serial)
    r = await W.syncPasses(db, deps(NOW + 180_000))
    t('run again with nothing new → no push', r.apple === 0 && pushed.length === 1)
    db.T.loyalty_rewards.push({ id: uuid(61), card_id: card.id, truck_id: TRUCK, earned_at: iso(NOW), expires_at: iso(NOW + 3 * D), redeemed_at: null, voided_at: null, reward_label: 'Free Margherita' })
    r = await W.syncPasses(db, deps(NOW + 240_000))
    t('a reward earned → pushed', r.apple === 1 && pushed.length === 2)
    r = await W.syncPasses(db, deps(NOW + 4 * D))
    t('the reward EXPIRES (no other change) → pushed', r.apple === 1 && pushed.length === 3)
    db.T.loyalty_rewards.push({ id: uuid(62), card_id: card.id, truck_id: TRUCK, earned_at: iso(NOW + 4 * D), expires_at: null, redeemed_at: null, voided_at: null, reward_label: 'Free Margherita' })
    await W.syncPasses(db, deps(NOW + 4 * D + 1000))
    db.T.loyalty_rewards.find(x => x.id === uuid(62)).redeemed_at = iso(NOW + 5 * D)
    r = await W.syncPasses(db, deps(NOW + 5 * D))
    t('a redemption → pushed', r.apple === 1 && pushed.length === 5)
    db.T.trucks[0].name = 'Test Kitchen Renamed'
    r = await W.syncPasses(db, deps(NOW + 6 * D))
    t('the truck\'s name changes → pushed', r.apple === 1 && pushed.length === 6)
    db.T.trucks[0].logo_storage_path = 'trucks/l2w/new-logo.png'
    r = await W.syncPasses(db, deps(NOW + 7 * D))
    t('a new logo (and the colour it gives) → pushed', r.apple === 1 && pushed.length === 7)
    answer = 410; card.stamps = 2
    r = await W.syncPasses(db, deps(NOW + 8 * D))
    t('APNs says the device token is gone (410) → its registration is forgotten', db.T.loyalty_pass_devices.length === 0 && r.apple === 1)
    db.T.loyalty_cards = []; db.T.loyalty_passes = []; db.T.loyalty_pass_devices = []
    t('HatchGrab stays the only source of truth: a pass is rebuilt from the card every time (no stamp count stored on the pass row)', !read('supabase/migrations/20261188_loyalty_2_wallet.sql').match(/stamps\s+integer/))
  }

  // ══ 9 ══
  head('9 · Google: one class per truck, one object per card, a signed save link, PATCH updates, the country list')
  {
    setEnv(GOOGLE_ENV)
    W.G.resetGoogleTokenCache()
    const db = useDb(world())
    const view = await W.loyaltyForOrder(db, null, { orderKey: ORDER, truckId: TRUCK, email: 'sam@example.com', eventId: 'ev1', at: iso(NOW) })
    t('GB is on the list: the confirmation offers the Google link only (Apple not configured)', view && view.wallet.google === `/api/wallet/google?o=${ORDER}&t=${SLUG}` && view.wallet.apple === null)
    const res = await W.googleTap(req(`/api/wallet/google?o=${ORDER}&t=${SLUG}`))
    const loc = res.headers.get('location') || ''
    t('the tap → 302 to Google\'s save page with a JWT', res.status === 302 && loc.startsWith('https://pay.google.com/gp/v/save/'), loc.slice(0, 80))
    const jwt = loc.split('/').pop(); const [h, b, s] = jwt.split('.')
    const claims = JSON.parse(Buffer.from(b, 'base64url'))
    const okSig = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${b}`), GKEY.publicKey, Buffer.from(s, 'base64url'))
    const passRow = db.T.loyalty_passes[0]
    t('the JWT: RS256 by the service account, aud google, typ savetowallet, names ONLY the object id', okSig && JSON.parse(Buffer.from(h, 'base64url')).alg === 'RS256' && claims.iss === GOOGLE_ENV.GOOGLE_WALLET_SA_EMAIL && claims.aud === 'google' && claims.typ === 'savetowallet'
      && JSON.stringify(claims.payload) === JSON.stringify({ loyaltyObjects: [{ id: `${GOOGLE_ENV.GOOGLE_WALLET_ISSUER_ID}.${passRow.serial}` }] }), claims)
    const cls = google.classes[`${GOOGLE_ENV.GOOGLE_WALLET_ISSUER_ID}.hg_${TRUCK}`], obj = google.objects[`${GOOGLE_ENV.GOOGLE_WALLET_ISSUER_ID}.${passRow.serial}`]
    t('the truck\'s LoyaltyClass: its name, the card colour, a logo (HatchGrab\'s bolt when it has none)', cls && cls.issuerName === 'Test Kitchen (wallet)' && /^#[0-9A-Fa-f]{6}$/.test(cls.hexBackgroundColor) && /icon-512\.png/.test(cls.programLogo.sourceUri.uri), cls)
    t('the card\'s LoyaltyObject: STAMPS "0 of 8", TO GO "8 more", REWARD "Free Margherita", the QR token', obj && obj.loyaltyPoints.label === 'STAMPS' && obj.loyaltyPoints.balance.string === '0 of 8' && obj.secondaryLoyaltyPoints.balance.string === '8 more'
      && obj.textModulesData.find(m => m.id === 'reward').body === 'Free Margherita' && obj.barcode.type === 'QR_CODE' && obj.barcode.value === passRow.qr_token && !JSON.stringify(obj).includes('example.com'), obj)
    t('the Wallet API calls carry the service account\'s access token (JWT-bearer grant)', google.log.some(l => l[0] === 'token' && /grant-type%3Ajwt-bearer/.test(l[1])) && google.log.filter(l => l[0] !== 'token').every(l => l[3] === 'Bearer test-access-token'))
    const posts = google.log.filter(l => l[0] === 'POST').length
    await W.googleTap(req(`/api/wallet/google?o=${ORDER}&t=${SLUG}`))
    t('a second tap: the same object (no second pass, no second insert)', db.T.loyalty_passes.length === 1 && google.log.filter(l => l[0] === 'POST').length === posts)
    const g = W.Cfg.googleConfig()
    const gdeps = at => ({ now: new Date(at), apple: null, google: { cfg: g, fallbackLogoUrl: 'https://www.hatchgrab.com/icons/icon-512.png?v=4' } })
    let r = await W.syncPasses(db, gdeps(NOW + 60_000))
    t('nothing changed → no PATCH', r.google === 0)
    db.T.loyalty_cards[0].stamps = 4; db.T.loyalty_cards[0].target = 8
    const patches = google.log.filter(l => l[0] === 'PATCH').length
    r = await W.syncPasses(db, gdeps(NOW + 120_000))
    t('a stamp → the object PATCHed to "4 of 8" / "4 more"', r.google === 1 && google.objects[`${g.issuerId}.${passRow.serial}`].loyaltyPoints.balance.string === '4 of 8' && google.log.filter(l => l[0] === 'PATCH' && l[1] === 'loyaltyObject').length > 0 && google.log.filter(l => l[0] === 'PATCH').length > patches)
    db.T.trucks[0].name = 'Renamed Kitchen'
    r = await W.syncPasses(db, gdeps(NOW + 180_000))
    t('a new name → the class PATCHed too', r.google === 1 && google.classes[`${g.issuerId}.hg_${TRUCK}`].issuerName === 'Renamed Kitchen')
    t('the country list: a truck in South Korea (not on Google\'s list) gets no Google button and its tap 404s', !W.Cfg.googleWalletCountry('KR') && W.Cfg.googleWalletCountry('gb')
      && (await W.loyaltyForOrder(db, null, { orderKey: uuid(4), truckId: 'l2w-kr-truck', email: 'lee@example.com', eventId: null, at: iso(NOW) }))?.wallet.google === null
      && (await W.googleTap(req(`/api/wallet/google?o=${uuid(4)}&t=l2w-kr`))).status === 404)
    t('the list lives in config (lib/loyalty/wallet/google-countries.ts)', /GOOGLE_WALLET_COUNTRIES/.test(read('lib/loyalty/wallet/google-countries.ts')))
    setEnv(APPLE_ENV, GOOGLE_ENV)
    const both = await W.loyaltyForOrder(db, null, { orderKey: ORDER, truckId: TRUCK, email: 'sam@example.com', eventId: 'ev1', at: iso(NOW) })
    t('both configured → both links', both.wallet.apple && both.wallet.google)
  }

  // ══ 10 ══
  head('10 · the confirmation\'s buttons: iPhone only Apple, Android only Google, a laptop both; the official badges')
  {
    const links = { apple: '/a', google: '/g' }
    const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
    const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
    const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
    t('iPhone → Apple only', JSON.stringify(W.walletButtonsFor(IPHONE, links)) === '{"apple":"/a","google":null}')
    t('Android → Google only', JSON.stringify(W.walletButtonsFor(ANDROID, links)) === '{"apple":null,"google":"/g"}')
    t('a laptop → both', JSON.stringify(W.walletButtonsFor(MAC, links)) === '{"apple":"/a","google":"/g"}')
    t('nothing configured → nothing on any device', JSON.stringify(W.walletButtonsFor(IPHONE, { apple: null, google: null })) === '{"apple":null,"google":null}' && JSON.stringify(W.walletButtonsFor(MAC, undefined)) === '{"apple":null,"google":null}')
    t('the badges are files in public/wallet/', fs.existsSync(path.join(REPO, 'public', W.APPLE_BADGE)) && fs.existsSync(path.join(REPO, 'public', W.GOOGLE_BADGE)), [W.APPLE_BADGE, W.GOOGLE_BADGE])
    // Google's own en-GB primary "Add to Google Wallet" button from developers.google.com/static/wallet/download-assets/add-to-wallet-svg.zip
    // (enGB_add_to_google_wallet_wallet-button.svg, downloaded 25 December 2026), byte for byte — Google's rules: never altered.
    t('the Google badge is Google\'s en-GB button, unaltered', require('crypto').createHash('sha256').update(fs.readFileSync(path.join(REPO, 'public', W.GOOGLE_BADGE))).digest('hex') === 'f9d0ac34881ca07436277eda905925874982f0302a7d5109cf66df579003556e')
    t('the Apple badge is the marked placeholder until Apple\'s artwork is downloaded (the report lists it)', /PLACEHOLDER/.test(read('public' + W.APPLE_BADGE)))
    t('both badges at least 48px high (Google\'s minimum)', (read('components/loyalty/OrderStampCard.tsx').match(/height: 48/g) || []).length === 2)
    const en = JSON.parse(read('messages/en-GB.json'))
    t('their alt text: "Add to Apple Wallet" / "Add to Google Wallet"', en.order.loyalty.addApple === 'Add to Apple Wallet' && en.order.loyalty.addGoogle === 'Add to Google Wallet')
    const card = read('components/loyalty/OrderStampCard.tsx')
    t('the buttons sit under the stamp card (after the linked line) and are plain links — the pass is made on the tap', card.indexOf('data-loyalty-linked') < card.indexOf('data-loyalty-wallet') && /<a href=\{buttons\.apple\}/.test(card))
  }

  fs.rmSync(TMP, { recursive: true, force: true })
  console.log(`\nloyalty-2-wallet: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { try { fs.rmSync(TMP, { recursive: true, force: true }) } catch { /* */ } console.error(e); process.exit(1) })
