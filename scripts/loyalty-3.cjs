#!/usr/bin/env node
// scripts/loyalty-3.cjs — loyalty-3 (26 December 2026, docs/loyalty-3-report.md): THE LOGIC — phone numbers as well as email, the
// Loyalty panel's server side, + Add order's line, the rename, the loyalty-2 review fixes and the reports-layout-1 review items.
// NO NETWORK, NO DATABASE, NEVER A LIVE TRUCK: the real lib/loyalty code, its Supabase store and the checkout lookup route run over the
// in-memory Supabase of scripts/loyalty-2.cjs, whose loyalty RPCs mirror migrations 20261186 and (scripts/_loyalty-3-rpc.cjs) 20261191.
//   1 · the migration (additive, RLS, service role only, the backfill)   2 · phone numbers: international format, the keyed hash
//   3 · stamping by email and/or phone (walk-up phone only; phone then email linked; two cards → the email's, not merged, noted once)
//   4 · the checkout lookup by phone; the rate limit shared               5 · + Add order's lookup (new / found / ready / already)
//   6 · the panel: list, filters, search (name, email, phone, an old full email or phone), customer, history, buttons
//   7 · the review fixes: stamp rows, card colour, ready-first confirmation, the edit-order reward line
//   8 · the rename (no "stamp card" in English), the new strings          9 · hidden on Pay as you go / loyalty off; the dashboard wiring
//   10 · reports-layout-1 review: no "Send now" in Settings › Accounting; "Sending soon"
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'loyalty-3' })
const L3 = require('./_loyalty-3-rpc.cjs')

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
// ⚠️ RE-PINNED (reports-one-1, 29 December 2026): AccountingSettings.tsx, AccountingDownloads.tsx and ReportsSent.tsx were removed (Reports ›
// Sales is one report with an Accounting panel); this round's checks on them read them as they last stood (5d7a66c2) — what this round
// built. Today's screen is checked by scripts/reports-one-1.cjs and reports-one-1-screens.cjs.
const RO1_GONE = ['components/manage/AccountingSettings.tsx', 'components/manage/AccountingDownloads.tsx', 'components/manage/reports/ReportsSent.tsx']
const read = f => (RO1_GONE.includes(f) && !fs.existsSync(path.join(REPO, f)) ? require('child_process').execFileSync('git', ['show', `5d7a66c2:${f}`], { cwd: REPO, encoding: 'utf8' }) : fs.readFileSync(path.join(REPO, f), 'utf8'))
const J = JSON.stringify
const D = 86_400_000
const iso = ms => new Date(ms).toISOString()
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const addMonths = (at, m) => { const d = new Date(at); d.setUTCMonth(d.getUTCMonth() + m); return d.toISOString() }

// ── the in-memory Supabase (copied from scripts/loyalty-2.cjs, with 20261191's functions) ───────────────────────────────────────
function fakeDb(seed) {
  const T = {}; for (const [k, v] of Object.entries(seed)) T[k] = v.map(r => ({ ...r }))
  for (const k of ['loyalty_cards', 'loyalty_stamps', 'loyalty_rewards', 'truck_loyalty_settings', 'order_payments']) T[k] ??= []
  const calls = []
  let n = 5000
  const id = () => uuid(++n)
  const cmp = (a, b) => (typeof a === 'number' ? a - Number(b) : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0)
  function from(table) {
    const filters = []; let op = 'select', payload = null, single = null, orders = [], limitN = null, range = null, conflict = null, wantRows = false
    const self = {
      then(res, rej) { return Promise.resolve(run()).then(res, rej) },
      select() { if (op !== 'select') wantRows = true; return self },
      insert(rows) { op = 'insert'; payload = [].concat(rows); return self },
      upsert(rows, o = {}) { op = 'upsert'; payload = [].concat(rows); conflict = o.onConflict; return self },
      update(v) { op = 'update'; payload = v; return self }, delete() { op = 'delete'; return self },
      eq(k, v) { filters.push(r => String(r[k]) === String(v)); return self },
      in(k, vs) { const s = vs.map(String); filters.push(r => s.includes(String(r[k]))); return self },
      is(k, v) { filters.push(r => (r[k] ?? null) === v); return self },
      not(k, o, v) { if (o === 'is') filters.push(r => (r[k] ?? null) !== v); else throw new Error('fakeDb: not ' + o); return self },
      gte(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) >= 0); return self }, gt(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) > 0); return self },
      lt(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) < 0); return self }, lte(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) <= 0); return self },
      // PostgREST's or=(a.is.null,a.lt.X) — the two forms retention uses
      or(expr) {
        const parts = expr.split(',').map(p => { const [k, o, ...v] = p.split('.'); return { k, o, v: v.join('.') } })
        // loyalty-3: also a.not.is.null (orders with an email OR a phone number)
        filters.push(r => parts.some(p => p.o === 'is' ? (r[p.k] ?? null) === null : p.o === 'not' && p.v === 'is.null' ? (r[p.k] ?? null) !== null : p.o === 'lt' ? r[p.k] != null && cmp(r[p.k], p.v) < 0 : false)); return self
      },
      order(k, o = {}) { orders.push({ k, asc: o.ascending !== false }); return self }, limit(x) { limitN = x; return self }, range(a, b) { range = [a, b]; return self },
      maybeSingle() { single = 'maybe'; return self }, single() { single = 'one'; return self },
    }
    const out = list => { const c = list.map(r => ({ ...r })); return single === 'maybe' ? { data: c[0] ?? null, error: null } : single === 'one' ? (c.length === 1 ? { data: c[0], error: null } : { data: null, error: { message: 'not one' } }) : { data: c, error: null } }
    function run() {
      calls.push({ table, op })
      if (table === 'loyalty_card_keys') L3.backfill(T)   // loyalty-3: cards seeded straight into loyalty_cards get their email key, as 20261191's backfill
      const rows = (T[table] ??= [])
      if (op === 'insert') { rows.push(...payload.map(r => ({ ...r }))); return out(payload) }
      if (op === 'upsert') { for (const m of payload) { const i = rows.findIndex(r => r[conflict] === m[conflict]); if (i >= 0) rows[i] = { ...rows[i], ...m }; else rows.push({ ...m }) } return out(payload) }
      let hit = rows.filter(r => filters.every(f => f(r)))
      if (op === 'update') { hit.forEach(r => Object.assign(r, payload)); return out(hit) }
      if (op === 'delete') {
        T[table] = rows.filter(r => !hit.includes(r))
        if (table === 'loyalty_cards') { const gone = new Set(hit.map(r => r.id)); T.loyalty_stamps = T.loyalty_stamps.filter(s => !gone.has(s.card_id)); T.loyalty_rewards = T.loyalty_rewards.filter(r => !gone.has(r.card_id)); L3.cascade(T, [...gone]) }
        if (table === 'loyalty_stamps') { const gone = new Set(hit.map(r => r.id)); T.loyalty_rewards.forEach(r => { if (gone.has(r.earned_from_stamp_id)) r.earned_from_stamp_id = null }) }
        return out(wantRows ? hit : [])
      }
      for (const o of [...orders].reverse()) hit = [...hit].sort((a, b) => cmp(a[o.k] ?? '', b[o.k] ?? '') * (o.asc ? 1 : -1))
      if (range) hit = hit.slice(range[0], range[1] + 1)
      if (limitN != null) hit = hit.slice(0, limitN)
      return out(hit)
    }
    return self
  }
  const expiryAt = (now, e) => e === '3m' ? addMonths(now, 3) : e === '6m' ? addMonths(now, 6) : e === '12m' ? addMonths(now, 12) : null
  const live30 = (r, now) => r.claimed_at && Date.parse(r.claimed_at) > Date.parse(now) - 30 * 60_000
  // ── 20261186's functions, statement for statement (and loyalty-1's reverse, which loyalty-2 still uses) ──
  const RPC = {
    loyalty_apply_stamp_2(a) {
      if (a.p_stamps_required == null || a.p_stamps_required < 2 || a.p_stamps_required > 20) throw new Error('stamps_required must be 2–20')
      if (!/^[0-9a-f]{64}$/.test(a.p_customer_key || '')) throw new Error('bad customer key')
      if (!a.p_visit_key) throw new Error('a visit key is required')
      if (!/^(e:[0-9A-Za-z_-]{1,64}|d:[0-9]{4}-[0-9]{2}-[0-9]{2})$/.test(a.p_visit_key)) throw new Error('check loyalty_stamps_visit_key_chk')
      if (!['3m', '6m', '12m', 'none'].includes(a.p_expiry)) throw new Error('expiry must be 3m, 6m, 12m or none')
      const none = r => [{ out_result: r, out_card_id: null, out_stamps: null, out_target: null, out_reward_id: null }]
      if (!T.orders.some(o => o.order_key === a.p_order_key && o.truck_id === a.p_truck_id)) return none('wrong_truck')
      if (T.loyalty_stamps.some(s => s.order_key === a.p_order_key)) return none('duplicate')
      let card = T.loyalty_cards.find(c => c.truck_id === a.p_truck_id && c.customer_key === a.p_customer_key)
      if (!card) { card = { id: id(), truck_id: a.p_truck_id, customer_key: a.p_customer_key, stamps: 0, lifetime_stamps: 0, target: a.p_stamps_required, created_at: a.p_now, last_stamp_at: null, last_redeemed_at: null }; T.loyalty_cards.push(card) }
      if (T.loyalty_stamps.some(s => s.card_id === card.id && s.visit_key === a.p_visit_key && !s.reversed_at)) return [{ out_result: 'same_visit', out_card_id: card.id, out_stamps: card.stamps, out_target: card.target ?? a.p_stamps_required, out_reward_id: null }]
      const stamp = { id: id(), card_id: card.id, truck_id: a.p_truck_id, order_key: a.p_order_key, stamped_at: a.p_stamped_at, visit_key: a.p_visit_key, reversed_at: null, reversed_reason: null }
      T.loyalty_stamps.push(stamp)
      const need = Math.min(card.target ?? a.p_stamps_required, a.p_stamps_required)
      let stamps = card.stamps + 1, target, rewardId = null
      if (stamps >= need) {
        rewardId = id()
        T.loyalty_rewards.push({ id: rewardId, card_id: card.id, truck_id: a.p_truck_id, earned_at: a.p_now, earned_from_stamp_id: stamp.id, stamps_used: need,
          expires_at: expiryAt(a.p_now, a.p_expiry), redeemed_at: null, redeemed_order_key: null, voided_at: null, voided_reason: null,
          reward_type: a.p_reward_type, reward_menu_item_id: a.p_reward_item, reward_item_name: a.p_reward_item_name, reward_amount_minor: a.p_reward_amount,
          reward_value_minor: a.p_reward_value, reward_label: a.p_reward_label, claimed_at: null, claim_ref: null, restored_at: null,
          notify_due_at: a.p_notify_due, notified_at: null, notify_attempts: 0, notify_status: null })
        stamps -= need; target = a.p_stamps_required
      } else target = card.target ?? a.p_stamps_required
      Object.assign(card, { stamps, lifetime_stamps: card.lifetime_stamps + 1, target, last_stamp_at: [card.last_stamp_at ?? a.p_stamped_at, a.p_stamped_at].sort().pop() })
      return [{ out_result: 'stamped', out_card_id: card.id, out_stamps: stamps, out_target: target, out_reward_id: rewardId }]
    },
    loyalty_reverse_stamp(a) {
      if (!['cancelled', 'refunded'].includes(a.p_reason)) throw new Error('reason must be cancelled or refunded')
      const stamp = T.loyalty_stamps.find(s => s.order_key === a.p_order_key)
      if (!stamp) return [{ out_result: 'no_stamp', out_card_id: null, out_stamps: null, out_voided_reward_id: null }]
      const card = T.loyalty_cards.find(c => c.id === stamp.card_id)
      if (stamp.reversed_at) return [{ out_result: 'already_reversed', out_card_id: card.id, out_stamps: card.stamps, out_voided_reward_id: null }]
      const reward = T.loyalty_rewards.find(r => r.earned_from_stamp_id === stamp.id)
      let stamps, voided = null
      if (reward && !reward.redeemed_at && !reward.voided_at) { Object.assign(reward, { voided_at: a.p_now, voided_reason: 'stamp_reversed' }); stamps = card.stamps + reward.stamps_used - 1; voided = reward.id }
      else stamps = Math.max(card.stamps - 1, 0)
      Object.assign(stamp, { reversed_at: a.p_now, reversed_reason: a.p_reason })
      Object.assign(card, { stamps, lifetime_stamps: Math.max(card.lifetime_stamps - 1, 0) })
      return [{ out_result: 'reversed', out_card_id: card.id, out_stamps: stamps, out_voided_reward_id: voided }]
    },
    loyalty_claim_reward(a) {
      if (!a.p_ref || a.p_ref.length > 80) throw new Error('bad claim ref')
      const r = T.loyalty_rewards.find(x => x.id === a.p_reward_id)
      if (!r) return 'not_found'
      if (r.redeemed_at) return 'already_redeemed'
      if (r.voided_at) return 'voided'
      if (r.expires_at && Date.parse(r.expires_at) <= Date.parse(a.p_now)) return 'expired'
      if (live30(r, a.p_now) && r.claim_ref !== a.p_ref) return 'claimed_elsewhere'
      Object.assign(r, { claimed_at: a.p_now, claim_ref: a.p_ref })
      return 'claimed'
    },
    loyalty_release_claim(a) {
      const r = T.loyalty_rewards.find(x => x.id === a.p_reward_id && x.claim_ref === a.p_ref && !x.redeemed_at)
      if (!r) return 'none'
      Object.assign(r, { claimed_at: null, claim_ref: null }); return 'released'
    },
    loyalty_redeem_reward_2(a) {
      const r = T.loyalty_rewards.find(x => x.id === a.p_reward_id)
      if (!r) return 'not_found'
      if (r.redeemed_at) return r.redeemed_order_key === a.p_order_key ? 'already_redeemed_here' : 'already_redeemed'
      if (r.voided_at) return 'voided'
      if (live30(r, a.p_now) && r.claim_ref !== a.p_ref) return 'claimed_elsewhere'
      if (r.expires_at && Date.parse(r.expires_at) <= Date.parse(a.p_now) && !(r.claim_ref === a.p_ref && r.claimed_at && r.claimed_at < r.expires_at)) return 'expired'
      if (!T.orders.some(o => o.order_key === a.p_order_key && o.truck_id === r.truck_id)) return 'wrong_order'
      if (T.loyalty_rewards.some(x => x.redeemed_order_key === a.p_order_key)) return 'order_used'
      Object.assign(r, { redeemed_at: a.p_now, redeemed_order_key: a.p_order_key, claimed_at: null, claim_ref: null })
      const card = T.loyalty_cards.find(c => c.id === r.card_id); if (card) card.last_redeemed_at = [card.last_redeemed_at ?? a.p_now, a.p_now].sort().pop()
      return 'redeemed'
    },
    loyalty_restore_reward(a) {
      const r = T.loyalty_rewards.find(x => x.redeemed_order_key === a.p_order_key)
      if (!r) return [{ out_result: 'none', out_reward_id: null }]
      Object.assign(r, { redeemed_at: null, redeemed_order_key: null, claimed_at: null, claim_ref: null, restored_at: a.p_now })
      return [{ out_result: 'restored', out_reward_id: r.id }]
    },
  }
  // loyalty-3: 20261191's functions (scripts/_loyalty-3-rpc.cjs) — the store stamps through loyalty_apply_stamp_3 and finds cards by key
  L3.add(RPC, T, id, expiryAt, live30)
  async function rpc(fn, args) {
    calls.push({ table: `rpc:${fn}`, op: 'rpc' })
    try { return { data: RPC[fn](args), error: null } } catch (e) { return { data: null, error: { message: e.message } } }
  }
  return { from, rpc, T, calls }
}


// ── fixtures: a made-up truck (never a live one) ──────────────────────────────────────────────────────────────────────────────
const TRUCK = 'loyalty3-fixture-truck', PAYG = 'loyalty3-payg-truck', DEMO = 'demo-loyalty3'
let NOW = Date.parse('2026-12-26T12:00:00Z')
const ON_AT = iso(NOW - 3 * D)
const DISH = uuid(900), DISH2 = uuid(901)
const settingsRow = (truck, more = {}) => ({ truck_id: truck, enabled: true, enabled_at: ON_AT, stamps_required: 3, reward_type: 'free_item', reward_menu_item_id: DISH,
  reward_amount_minor: null, reward_label: 'Free Margherita', reward_expires_days: null, reward_expiry: '12m', stamp_style: null, updated_at: ON_AT, updated_by: 'fixture', ...more })
let seq = 0
const order = (email, phone, minsAfterOn, more = {}) => ({ order_key: uuid(++seq), id: seq, truck_id: TRUCK, status: 'collected', collected_at: iso(Date.parse(ON_AT) + minsAfterOn * 60_000),
  created_at: iso(Date.parse(ON_AT) + minsAfterOn * 60_000), placed_at: iso(Date.parse(ON_AT) + minsAfterOn * 60_000),
  customer_email: email, customer_phone: phone, customer_name: null, total: 9.5, payment_status: 'paid', event_id: `ev${seq}`, order_type: 'collection', delivery_due_at: null, source: 'web', country: 'GB', ...more })
const menu = () => [
  { id: DISH, truck_id: TRUCK, name: 'Margherita', price: 9, is_available: true, is_active: true },
  { id: DISH2, truck_id: TRUCK, name: 'Garlic bread', price: 4.5, is_available: true, is_active: true },
]
function world({ orders = [], settings = [settingsRow(TRUCK)], global = true, extra = {} } = {}) {
  return fakeDb({
    platform_switches: [{ id: true, loyalty_enabled: global }],
    trucks: [{ id: TRUCK, name: 'Forno Test', plan: 'pro', active: true, country: 'GB', timezone: 'Europe/London', currency: 'GBP', contact_email: 'owner@fixture.invalid', cuisine_type: 'Pizza' },
      { id: PAYG, name: 'Payg Test', plan: 'payg', active: true, country: 'GB', timezone: 'Europe/London', currency: 'GBP' },
      { id: DEMO, name: 'Demo', plan: 'pro', active: true, country: 'GB', timezone: 'Europe/London', currency: 'GBP' }],
    truck_loyalty_settings: settings, orders, order_payments: [], menu_items_db: menu(), truck_events: [{ id: 'ev2', venue_name: 'Market Square' }], ...extra,
  })
}
const TRUCK_ROW = { id: TRUCK, name: 'Forno Test', plan: 'pro', country: 'GB', timezone: 'Europe/London', currency: 'GBP' }

;(async () => {
  kit.setNow(iso(NOW))
  globalThis.__sharp = require(require.resolve('sharp', { paths: [REPO] }))
  const rlKeys = []
  let lookups = 0
  globalThis.__rl = { limit: async k => { rlKeys.push(k); return { success: ++lookups <= 10 } } }
  const L = await kit.bundle('loyalty3', [
    "export * as M from '@/lib/loyalty/model'",
    "export * as C from '@/lib/loyalty/contact'",
    "export * as K from '@/lib/loyalty/keys'",
    "export { stampRowSizes } from '@/lib/loyalty/rows'",
    "export * as Mark from '@/lib/loyalty/mark'",
    "export { runLoyaltyStamps } from '@/lib/loyalty/run'",
    "export { readyReward } from '@/lib/loyalty/service'",
    "export { supabaseLoyaltyStore } from '@/lib/loyalty/store'",
    "export { resolveCheckoutReward } from '@/lib/loyalty/checkout'",
    "export { resetLoyaltySwitchCache } from '@/lib/loyalty/gate'",
    "export * as P from '@/lib/loyalty/panel'",
    "export { emailHash } from '@/lib/reviews/model'",
    "export { isDemoIdentifier } from '@/lib/demo'",
    "export { POST as lookupRoute } from '@/app/api/orders/loyalty-reward/route'",
    "export { translatorFor } from '@/lib/i18n/translator'",
    ...['order', 'dashboard', 'userMenu', 'manageSettings', 'emailCustomer', 'manageReports', 'errorsKitchen'].map(ns => `import '@/lib/i18n/catalog/${ns}'`),
  ].join('\n'), {
    define: { 'process.env.NODE_ENV': '"production"' },
    stubs: {
      sharp: 'module.exports = globalThis.__sharp',
      '@/lib/plans': "export const truckCan = (t, c, f) => !(f === 'loyalty' && t && t.plan === 'payg')",
      '@/lib/plans-server': 'export async function getPlanCatalog() { return { plans: [], prices: [], features: [] } }',
      '@/lib/country-settings': "const cs = () => ({ countryCode: 'GB', locale: 'en-GB', defaultTimezone: 'Europe/London', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday', currency: 'GBP' })\nexport async function getCountrySettings() { return cs() }\nexport async function countrySettingsForTruck() { return cs() }",
      '@/lib/ratelimit': 'export const loyaltyLookupRatelimit = { limit: (k) => globalThis.__rl.limit(k) }',
      '@/lib/auth/admin': 'export async function verifyAdmin() { return false }',
    },
  })
  const { M, C, K, P } = L
  const store = db => L.supabaseLoyaltyStore(db)
  const deps = { now: () => new Date(NOW), isDemo: L.isDemoIdentifier }
  const job = db => L.runLoyaltyStamps(store(db), deps)
  const useDb = db => { globalThis.__harnessDb = db; L.resetLoyaltySwitchCache(); return db }
  const ek = (email, truck = TRUCK) => L.emailHash(truck, M.normaliseEmail(email))
  const pk = (e164, truck = TRUCK) => L.emailHash(truck, e164)
  const keyRows = (db, card) => db.T.loyalty_card_keys.filter(k => k.card_id === card)
  const cardByKey = (db, kind, hash) => { const k = db.T.loyalty_card_keys.find(x => x.kind === kind && x.key_hash === hash); return k ? db.T.loyalty_cards.find(c => c.id === k.card_id) : null }
  const tick = () => { NOW += 61_000; kit.setNow(iso(NOW)) }   // past the panel's one-minute customer cache

  // ══ 1 ══
  head('1 · the migration (20261191, run 26 December 2026): additive, RLS on, service role only')
  {
    const SQL = read('supabase/migrations/20261191_loyalty_3.sql'), code = SQL.replace(/--.*$/gm, '')
    t('additive only: no drop / rename / truncate / delete / alter column', !/\b(drop\s+(table|column|function|index|constraint)|rename\s|truncate|delete\s+from|alter\s+column)\b/i.test(code))
    t('loyalty_card_keys (card_id, truck_id, kind email | phone, key_hash), unique on (truck_id, kind, key_hash)', /create table if not exists public\.loyalty_card_keys/.test(code) && /kind in \('email', 'phone'\)/.test(code) && /unique \(truck_id, kind, key_hash\)/.test(code))
    t('loyalty_card_events: the manual changes, who made them, and the "phone on another card" note', /create table if not exists public\.loyalty_card_events/.test(code) && ['stamp_added', 'stamp_removed', 'reward_used', 'phone_on_other_card'].every(k => code.includes(`'${k}'`)))
    t('RLS on both, revoked from anon / authenticated', /alter table public\.loyalty_card_keys enable row level security/.test(code) && /alter table public\.loyalty_card_events enable row level security/.test(code) && /revoke all on public\.loyalty_card_keys from anon, authenticated/.test(code) && /revoke all on public\.loyalty_card_events from anon, authenticated/.test(code))
    t('every existing card\'s email key is stored there too (the backfill — 0 rows live, the tables were empty)', /insert into public\.loyalty_card_keys \(card_id, truck_id, kind, key_hash\)\s+select c\.id, c\.truck_id, 'email', c\.customer_key from public\.loyalty_cards c/.test(code))
    t('the four functions: security invoker, revoked from public / anon / authenticated, service_role only', ['loyalty_apply_stamp_3', 'loyalty_manual_stamp', 'loyalty_use_reward_now', 'loyalty_card_for_pass_2'].every(f => new RegExp(`revoke all on function public\\.${f}\\(`).test(code) && new RegExp(`grant execute on function public\\.${f}\\([^)]*\\) to service_role;`).test(code)) && !/security definer/i.test(code))
    t('platform_switches untouched (loyalty stays off); a rolled-back self-check on test-truck', !/platform_switches/.test(code) && /LOYALTY3_SELFCHECK_OK/.test(code) && /'test-truck'/.test(code))
  }

  // ══ 2 ══
  head('2 · phone numbers: international format from the truck\'s country, then the same keyed hash as email')
  {
    t('GB: "07700 900123", "+44 7700 900123", "0044 7700 900123" → +447700900123', ['07700 900123', '+44 7700 900123', '0044 7700 900123', ' 07700-900-123 '].every(v => C.loyaltyPhone(v, 'GB') === '+447700900123'), ['07700 900123', '+44 7700 900123', '0044 7700 900123'].map(v => C.loyaltyPhone(v, 'GB')))
    t('US: "(201) 555-0123" → +12015550123; a foreign number written in full keeps its own country', C.loyaltyPhone('(201) 555-0123', 'US') === '+12015550123' && C.loyaltyPhone('+33 6 12 34 56 78', 'GB') === '+33612345678')
    t('not a phone number → null ("12", letters, an email, blank)', ['12', 'abc', 'pia@example.com', '', null].every(v => C.loyaltyPhone(v, 'GB') === null))
    const k = K.keysOf(TRUCK, 'Pia@Example.com ', '07700 900123', 'GB')
    t('keys: email → emailHash(truck, normalised email); phone → emailHash(truck, +447700900123) — 64 hex, never the value', k.emailKey === ek('pia@example.com') && k.phoneKey === pk('+447700900123') && /^[0-9a-f]{64}$/.test(k.phoneKey) && !J(k).includes('7700'))
    t('another truck → other keys (a key is per truck)', K.keysOf('other-truck', null, '07700 900123', 'GB').phoneKey !== k.phoneKey)
    t('the stamp decision uses an order with only a phone number (keys.phoneKey, customerKey = phoneKey)', (() => { const d = M.stampDecision({ orderKey: 'x', truckId: TRUCK, status: 'collected', collectedAt: iso(NOW - D), customerEmail: null, customerPhone: '07700 900123', country: 'GB', total: 9.5, paymentStatus: 'paid', eventId: null, orderType: 'collection', deliveryDueAt: null }, { enabled: true, enabledAt: ON_AT }, () => false, iso(NOW)); return d.stamp === true && d.keys?.phoneKey === pk('+447700900123') && d.customerKey === d.keys.phoneKey })())
  }

  // ══ 3 ══
  head('3 · stamping with an email and/or a phone number')
  {
    seq = 0
    const o1 = order(null, '07700 900111', 10)                       // walk-up, phone only
    const db = useDb(world({ orders: [o1] }))
    let r = await job(db)
    const c1 = cardByKey(db, 'phone', pk('+447700900111'))
    t('a walk-up with only a phone number earns a stamp; the card is found by the phone key', r.stamped === 1 && !!c1 && c1.stamps === 1 && keyRows(db, c1.id).length === 1, r)
    const all = J([db.T.loyalty_cards, db.T.loyalty_card_keys, db.T.loyalty_stamps, db.T.loyalty_rewards, db.T.loyalty_card_events])
    t('🔴 the number is stored nowhere for loyalty (no digits of it, no +44 form)', !all.includes('900111') && !all.includes('+447700'))
    db.T.orders.push(order('pia@example.com', '+44 7700 900111', 60))   // later: phone and email
    r = await job(db)
    t('phone then email on a later order: the same card, the email key attached (2 keys, 2 stamps)', r.stamped === 1 && cardByKey(db, 'email', ek('pia@example.com'))?.id === c1.id && keyRows(db, c1.id).length === 2 && c1.stamps === 2, { r, keys: keyRows(db, c1.id) })
    db.T.orders.push(order('PIA@example.com', null, 120))                 // email only → same card, reward
    r = await job(db)
    t('…and the email alone now finds it (third stamp → the reward)', db.T.loyalty_cards.length === 1 && db.T.loyalty_rewards.length === 1 && db.T.loyalty_rewards[0].card_id === c1.id)
    const due = db.T.loyalty_rewards[0].notify_due_at
    t('a reward earned on an email order is queued for the ready email', !!due)
    // two different cards
    const db2 = useDb(world({ orders: [order('ann@example.com', null, 10), order(null, '07700 900222', 20)] }))
    await job(db2)
    const A = cardByKey(db2, 'email', ek('ann@example.com')), B = cardByKey(db2, 'phone', pk('+447700900222'))
    db2.T.orders.push(order('ann@example.com', '07700 900222', 30))
    r = await job(db2)
    t('email and phone on two different cards: stamped on the EMAIL\'s card, not merged', r.stamped === 1 && A.stamps === 2 && B.stamps === 1 && db2.T.loyalty_cards.length === 2, { A: A.stamps, B: B.stamps })
    t('…the phone stays on its own card (not moved); the email\'s card gets no phone key', cardByKey(db2, 'phone', pk('+447700900222')).id === B.id && keyRows(db2, A.id).map(k => k.kind).join() === 'email')
    t('…noted in the email card\'s history: "Phone number also used on another card"', db2.T.loyalty_card_events.filter(e => e.card_id === A.id && e.kind === 'phone_on_other_card').length === 1)
    db2.T.orders.push(order('ann@example.com', '07700 900222', 40))
    await job(db2)
    t('…noted once, however many orders repeat it', db2.T.loyalty_card_events.filter(e => e.kind === 'phone_on_other_card').length === 1)
    // a phone-only reward: no email to send to
    const db3 = useDb(world({ orders: [order(null, '07700 900333', 10), order(null, '07700 900333', 20), order(null, '07700 900333', 30)] }))
    let sent = 0
    await L.runLoyaltyStamps(store(db3), { ...deps, send: async () => { sent++; return { sent: true } } })
    tick(); await L.runLoyaltyStamps(store(db3), { now: () => new Date(NOW + 13 * 3600_000), isDemo: L.isDemoIdentifier, send: async () => { sent++; return { sent: true } } })
    t('🔴 the reward-ready email goes only to an email address: a phone-only reward is skipped (no text message, no send)', db3.T.loyalty_rewards.length === 1 && sent === 0 && db3.T.loyalty_rewards[0].notify_status === 'skipped', db3.T.loyalty_rewards[0])
    t('no email and no usable phone → no stamp (reason kept as no_email)', M.stampDecision({ orderKey: 'y', truckId: TRUCK, status: 'collected', collectedAt: iso(NOW - D), customerEmail: null, customerPhone: '12', country: 'GB', total: 9.5, paymentStatus: 'paid', eventId: null, orderType: 'collection', deliveryDueAt: null }, { enabled: true, enabledAt: ON_AT }, () => false, iso(NOW)).reason === 'no_email')
  }

  // ══ 4 ══
  head('4 · checkout: found by email OR phone; ready reward only; the rate limit shared')
  {
    seq = 0
    const db = useDb(world({ orders: [order(null, '07700 900444', 10), order(null, '07700 900444', 20), order(null, '07700 900444', 30)] }))
    await job(db)
    const call = async (body, ip = '203.0.113.9') => {
      const req = new Request('http://localhost/api/orders/loyalty-reward', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: J({ truckId: TRUCK, ref: 'checkout-ph001', ...body }) })
      req.cookies = { get: () => undefined }
      return (await L.lookupRoute(req)).json()
    }
    lookups = 0; rlKeys.length = 0
    const byPhone = await call({ phone: '+44 7700 900444' })
    // ⚠️ RE-PINNED (loyalty-rewards-1, 29 December 2026, docs/loyalty-rewards-1-report.md): the reward names the dishes it covers, not one `dish`
    t('the checkout finds a ready reward by phone number alone', byPhone.reward?.label === 'Free Margherita' && J(byPhone.reward.covered) === J(['Margherita']), byPhone)
    const none = await call({ phone: '07700 900555' })
    t('…a number with no card: { reward: null }, the same as a card with no reward (no "card exists")', J(none) === J({ reward: null }))
    for (let i = 0; i < 4; i++) await call({ email: 'x@example.com' })
    for (let i = 0; i < 4; i++) await call({ phone: '07700 900444' })
    const limited = await call({ phone: '07700 900444' })
    t('🔴 phone lookups count toward the same limit as email (one key per IP): the 11th, mixed, is silently nothing', J(limited) === J({ reward: null }) && lookups === 11 && new Set(rlKeys).size === 1, { lookups, keys: [...new Set(rlKeys)] })
    const ask = await L.resolveCheckoutReward({ db, req: null, truck: { id: TRUCK, currency: 'GBP', country: 'GB' }, email: null, phone: '07700 900444', discountCode: null, request: { use: true, ref: 'checkout-ph001' }, now: new Date(NOW) })
    // ⚠️ RE-PINNED (loyalty-rewards-1): the reward gives a plan; the free unit is split from the priced basket (scripts/loyalty-rewards-1.cjs)
    t('placing the order with the phone only: a free-item plan covering "Margherita", claimed', ask.ok && J([...(ask.reward?.freeItem?.covered ?? [])]) === J(['Margherita']) && ask.reward.freeItem.single === 'Margherita', ask)
    const src = read('app/(app)/trucks/[slug]/order/page.tsx')
    const at = src.indexOf("fetch('/api/orders/loyalty-reward'")
    t('the page asks with the email and/or the phone (and only when a full one is typed)', /loyaltyPhone\(/.test(src) && /phone/.test(src.slice(at, at + 600)), src.slice(at, at + 400))
  }

  // ══ 5 ══
  head('5 · + Add order\'s loyalty line: the lookup (never creates anything)')
  {
    seq = 0
    const db = useDb(world({ orders: [order('lee@example.com', null, 10), order('lee@example.com', null, 20, { event_id: 'evX' })] }))
    await job(db)
    const state = await P.loyaltyDashboardState(db, null, TRUCK_ROW)
    const before = db.T.loyalty_cards.length
    const fresh = await P.addOrderLookup(db, TRUCK_ROW, state, { email: 'new@example.com' })
    t('"New loyalty card" — an email with no card; nothing is created by looking', fresh?.state === 'new' && db.T.loyalty_cards.length === before)
    const found = await P.addOrderLookup(db, TRUCK_ROW, state, { email: 'LEE@example.com', eventId: 'evY' })
    t('"Loyalty card found · 2 of 3"', found?.state === 'found' && found.stamps === 2 && found.target === 3 && found.ready === null && found.alreadyThisVisit === false, found)
    const already = await P.addOrderLookup(db, TRUCK_ROW, state, { email: 'lee@example.com', eventId: 'evX' })
    t('"already got a stamp for this visit" (the same event)', already?.alreadyThisVisit === true)
    db.T.orders.push(order('lee@example.com', '07700 900666', 30)); await job(db)
    const ready = await P.addOrderLookup(db, TRUCK_ROW, state, { phone: '07700 900666', eventId: 'evZ' })
    // ⚠️ RE-PINNED (loyalty-rewards-1): the dishes it covers (visible ones; one here → `single`, so Use adds it), no dish/dishVisible
    t('found by the phone just typed: "🎁 Free Margherita ready" covering the dish (visible → Use)', ready?.state === 'found' && ready.ready?.label === 'Free Margherita' && J(ready.ready.covered) === J(['Margherita']) && ready.ready.single === 'Margherita' && ready.ready.fallback === false, ready)
    t('not a full email or number → no line (null)', (await P.addOrderLookup(db, TRUCK_ROW, state, { email: 'lee@', phone: '0770' })) === null)
    const ui = read('components/dashboard/AddOrderPanel.tsx')
    t('the line\'s five states, Use it, Undo, and tapping it opens the panel for that customer', ['new', 'found', 'ready', 'added', 'already'].every(st => ui.includes(`'${st}'`)) && /data-loyalty-line-open/.test(ui) && /data-loyalty-line-use/.test(ui) && /data-loyalty-line-undo/.test(ui) && /onOpenLoyalty\?\.\(/.test(ui))
    t('debounced lookup on typing (named action loyalty_lookup); the line sits inside the closed-by-default contact section', /loyalty_lookup/.test(ui) && /setTimeout\([^)]*?450|450\)/.test(ui))
    const route = read('app/api/dashboard/action/route.ts')
    t('the order carries the reward request; the server decides it (resolveCheckoutReward) and redeems it after the insert (finaliseRedemption)', /loyaltyReward/.test(route) && /resolveCheckoutReward\(/.test(route) && /finaliseRedemption\(/.test(route) && /loyalty_reward_unavailable/.test(route))
  }

  // ══ 6 ══
  head('6 · the Loyalty panel (server side)')
  {
    seq = 0
    const today = iso(NOW - 3600_000)
    const db = useDb(world({ orders: [
      order('ann@example.com', null, 10, { customer_name: 'Ann' }), order('ann@example.com', null, 20, { customer_name: 'Ann' }), order('ann@example.com', null, 30, { customer_name: 'Ann' }),
      order(null, '07700 900777', 40, { customer_name: 'Bob', created_at: today, placed_at: today }),
      order('old@example.com', null, -60 * 24 * 400, { customer_name: 'Olga', created_at: iso(NOW - 400 * D), placed_at: iso(NOW - 400 * D), collected_at: iso(Date.parse(ON_AT) + 50 * 60_000) }),
    ] }))
    await job(db); tick()
    const state = await P.loyaltyDashboardState(db, null, TRUCK_ROW)
    t('shown only with loyalty on and a Pro / Unlimited plan: the state carries the target and the reward', state?.on === true && state.target === 3 && state.rewardLabel === 'Free Margherita')
    const allL = await P.panelList(db, TRUCK_ROW, state, { filter: 'all' })
    t('"All": this truck\'s customers from the last 12 months, matched by key (Olga\'s only order is 13 months old → not listed)', allL.rows.length === 2 && allL.rows.map(r => r.name).sort().join() === 'Ann,Bob', allL.rows)
    const ann = allL.rows.find(r => r.name === 'Ann'), bob = allL.rows.find(r => r.name === 'Bob')
    t('rows: name, email or phone, "{n} of {target}", the ready badge', ann.contact === 'ann@example.com' && ann.ready === true && ann.stamps === 0 && ann.target === 3 && /7700/.test(bob.contact) && bob.stamps === 1 && !bob.ready, { ann, bob })
    t('"Today" (default): only today\'s customers', J((await P.panelList(db, TRUCK_ROW, state, {})).rows.map(r => r.name)) === J(['Bob']))
    t('"Reward ready": only cards with a ready reward', J((await P.panelList(db, TRUCK_ROW, state, { filter: 'ready' })).rows.map(r => r.name)) === J(['Ann']))
    t('search by name, by email, by part of the phone', (await P.panelList(db, TRUCK_ROW, state, { q: 'bo' })).rows[0]?.name === 'Bob' && (await P.panelList(db, TRUCK_ROW, state, { q: 'ann@' })).rows[0]?.name === 'Ann' && (await P.panelList(db, TRUCK_ROW, state, { q: '900777' })).rows[0]?.name === 'Bob')
    const olga = await P.panelList(db, TRUCK_ROW, state, { q: 'old@example.com' })
    t('an old customer\'s FULL email still finds the card (not in the list)', olga.rows.length === 1 && olga.rows[0].contact === 'old@example.com', olga)
    t('…and a full phone number not in the list too', (await P.panelList(db, TRUCK_ROW, state, { q: '+44 7700 900777' })).rows.length === 1 && (await P.panelList(db, TRUCK_ROW, state, { q: '07700 900999' })).rows.length === 0)
    let cu = await P.panelCustomer(db, TRUCK_ROW, state, { cardId: ann.cardId })
    t('a customer: name, contact, orders, the card, the ready reward with its use-by date', cu.name === 'Ann' && cu.contact === 'ann@example.com' && cu.orders === 3 && cu.stamps === 0 && cu.target === 3 && cu.rewards.length === 1 && cu.rewards[0].label === 'Free Margherita' && !!cu.rewards[0].expiresAt && /^#[0-9A-Fa-f]{6}$/.test(cu.look.colour), cu)
    t('history newest first: the reward earned, then the stamps with order numbers', cu.history[0].kind === 'reward_earned' && cu.history.filter(h => h.kind === 'stamp').length === 3 && cu.history.every((h, i, a) => i === 0 || a[i - 1].at >= h.at), cu.history)
    t('a stamp\'s market comes from its event', (await P.panelCustomer(db, TRUCK_ROW, state, { cardId: ann.cardId })).history.some(h => h.kind === 'stamp' && h.order === '2' && h.market === 'Market Square'))
    // buttons
    const rid = cu.rewards[0].id
    t('− Remove stamp at 0: refused ("at_zero"), and the earned reward is untouched', (await P.panelOp(db, TRUCK_ROW, { cardId: ann.cardId, op: 'remove', actor: 'Sam' })) === 'at_zero' && db.T.loyalty_rewards.find(r => r.id === rid).voided_at == null && db.T.loyalty_rewards.find(r => r.id === rid).redeemed_at == null)
    t('+ Add stamp ignores one-per-visit (twice in a row → 2)', (await P.panelOp(db, TRUCK_ROW, { cardId: ann.cardId, op: 'add', actor: 'Sam' })) === 'added' && (await P.panelOp(db, TRUCK_ROW, { cardId: ann.cardId, op: 'add', actor: null })) === 'added' && db.T.loyalty_cards.find(c => c.id === ann.cardId).stamps === 2)
    t('− Remove stamp → 1; never removes an earned reward', (await P.panelOp(db, TRUCK_ROW, { cardId: ann.cardId, op: 'remove', actor: 'Sam' })) === 'removed' && db.T.loyalty_cards.find(c => c.id === ann.cardId).stamps === 1 && db.T.loyalty_rewards.filter(r => !r.voided_at).length === 1)
    t('Use reward now → used; a second time → already_redeemed', (await P.panelOp(db, TRUCK_ROW, { cardId: ann.cardId, op: 'use', rewardId: rid, actor: 'Sam' })) === 'used' && (await P.panelOp(db, TRUCK_ROW, { cardId: ann.cardId, op: 'use', rewardId: rid, actor: 'Sam' })) === 'already_redeemed')
    t('a reward of another card can\'t be used from this one', (await P.panelOp(db, TRUCK_ROW, { cardId: bob.cardId, op: 'use', rewardId: rid, actor: 'Sam' })) === 'not_found')
    await P.panelOp(db, TRUCK_ROW, { cardId: bob.cardId, op: 'add', actor: 'Sam' })
    const r2 = await P.panelOp(db, TRUCK_ROW, { cardId: bob.cardId, op: 'add', actor: 'Sam' })
    t('a manual stamp that completes the card earns the reward — with no ready email queued (no order address)', r2 === 'added' && db.T.loyalty_rewards.some(r => r.card_id === bob.cardId && r.notify_due_at === null && r.earned_from_stamp_id === null))
    cu = await P.panelCustomer(db, TRUCK_ROW, state, { cardId: ann.cardId })
    const kinds = cu.history.map(h => h.kind)
    t('history: manual changes with who made them (staff name; none → "Dashboard" on screen), the reward used by Sam', kinds.includes('stamp_added') && kinds.includes('stamp_removed') && cu.history.some(h => h.kind === 'reward_used' && h.by === 'Sam' && h.manual) && cu.history.some(h => h.kind === 'stamp_added' && h.by === null) && cu.rewards.length === 0, cu.history)
    t('a customer found by a typed full phone number (the line\'s tap)', (await P.panelCustomer(db, TRUCK_ROW, state, { phone: '07700 900777' }))?.cardId === bob.cardId)
    t('another truck\'s card id → null', (await P.panelCustomer(db, { ...TRUCK_ROW, id: 'other-truck' }, state, { cardId: ann.cardId })) === null)
    const ui = read('components/dashboard/LoyaltyPanel.tsx')
    t('the panel: 460px from the right on laptop / iPad, a full-height bottom sheet on a phone, a dimmed screen, ✕', /sm:w-\[460px\]/.test(ui) && /inset-x-0 bottom-0/.test(ui) && /bg-(black|slate-900)\/\d+/.test(ui) && /✕/.test(ui))
    t('…search, the three chips, the footer, back, the three buttons with one-line confirms, Remove disabled at 0, HISTORY', ['data-loyalty-search', 'data-loyalty-chip', 'data-loyalty-footer', 'data-loyalty-back', 'data-loyalty-use', 'data-loyalty-add', 'data-loyalty-remove', 'data-loyalty-confirm', 'data-loyalty-history'].every(a => ui.includes(a)) && /disabled=\{[^}]*stamps\s*(<=|===)\s*0/.test(ui))
  }

  // ══ 7 ══
  head('7 · fixes from the loyalty-2 review')
  {
    const rows = n => L.stampRowSizes(n).join('+')
    t('a · stamp rows: 8 → 4+4; up to 4 a row; 10 / 15 / 20 → rows of 5', rows(8) === '4+4' && rows(4) === '4' && rows(3) === '3' && rows(6) === '3+3' && rows(12) === '4+4+4' && rows(10) === '5+5' && rows(15) === '5+5+5' && rows(20) === '5+5+5+5' && [2, 5, 7, 9, 11, 13, 14, 16, 17, 18, 19].every(n => Math.max(...L.stampRowSizes(n)) <= 4 && L.stampRowSizes(n).reduce((a, b) => a + b, 0) === n), [5, 7, 9, 11, 13, 17].map(rows))
    t('a · …the same rows on the Settings preview / confirmation card (StampCircles) and the Wallet strip', /stampRowSizes\(/.test(read('components/loyalty/StampCard.tsx')) && /stampRowSizes\(/.test(read('lib/loyalty/wallet/strip.ts')))
    const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
    const cw = h => L.Mark.contrastWithWhite(...hex(h))
    const logos = ['#FFD700', '#F26B1D', '#FFFFFF', '#00FF00', '#87CEEB', '#C2410C', '#123456', '#FF69B4', '#999999', '#E5E7EB']
    const out = logos.map(c => L.Mark.readableCardColour(c))
    t('b · card colour from the logo, darkened until white text has ≥ 4.5:1 (ten logo colours, light to dark)', out.every(c => cw(c) >= 4.5), logos.map((c, i) => `${c}→${out[i]} ${cw(out[i]).toFixed(2)}`))
    t('b · an already dark logo colour is kept as it is', L.Mark.readableCardColour('#123456').toUpperCase() === '#123456')
    t('b · no logo → navy #0F2440 (not #C2410C)', L.Mark.readableCardColour(null) === '#0F2440' && L.Mark.DEFAULT_CARD_COLOUR === '#0F2440' && !/C2410C/i.test(read('lib/loyalty/wallet/apple.ts').replace(/\/\/.*$/gm, '')))
    const osc = read('components/loyalty/OrderStampCard.tsx')
    const to = L.translatorFor('en-GB', 'order')
    t('c · confirmation with a ready reward: "Your reward is ready: …" first, then "Next reward: {n} stamps to go" — never "0 stamps · …"', /loyalty\.nextReward/.test(osc) && osc.indexOf('loyalty.nextReward') > osc.indexOf('ready') && to('loyalty.nextReward', { n: 3 }) === 'Next reward: 3 stamps to go' && to('loyalty.nextReward', { n: 1 }) === 'Next reward: 1 stamp to go')
    const route = read('app/api/dashboard/action/route.ts'), page = read('app/(app)/dashboard/[token]/page.tsx')
    t('d · editing an order: the reward line is kept exactly as stored (its price can\'t change) and removing it gives the reward back', /keepRewardLine/.test(route) && /loyalty_restore_reward/.test(route) && /data-edit-reward-line/.test(page) && /data-edit-reward-confirm/.test(page))
    t('d · …the one-line confirm "Remove the free {dish}? The customer gets their reward back."', L.translatorFor('en-GB', 'dashboard')('edit.removeReward', { dish: 'Margherita' }) === 'Remove the free Margherita? The customer gets their reward back.')
    t('e · the live privacy policy and TERMS_VERSION are untouched (the draft is in the report only)', (() => { try { const { execFileSync } = require('child_process'); const d = execFileSync('git', ['diff', '--name-only', 'a7307474', '--', 'content/legal', 'components/legal', 'lib/terms-version.ts', 'lib/legal'], { cwd: REPO }).toString().trim(); return d === '' } catch { return false } })())
  }

  // ══ 8 ══
  head('8 · the rename: "Loyalty card"; "stamp" stays for what customers collect')
  {
    const en = JSON.parse(read('messages/en-GB.json'))
    const flat = (o, p = '', r = {}) => { for (const [k, v] of Object.entries(o)) { if (v && typeof v === 'object') flat(v, p + k + '.', r); else r[p + k] = v } return r }
    const F = flat(en)
    const left = Object.entries(F).filter(([, v]) => typeof v === 'string' && /stamp[ -]?cards?/i.test(v))
    t('🔴 no "stamp card" left in any English string', left.length === 0, left)
    const want = { 'order.loyalty.cardTitle': '{truck} loyalty card', 'order.loyalty.boxFrom': 'From your {truck} loyalty card', 'order.loyalty.rewardLine': '{dish} (loyalty reward)', 'emailCustomer.loyaltyLine': '{dish} (loyalty reward)',
      'manageSettings.sections.loyalty': 'Loyalty', 'manageSettings.loyalty.title': 'Loyalty card', 'dashboard.header.loyalty': 'Loyalty', 'dashboard.loyalty.title': 'Loyalty', 'userMenu.loyalty': 'Loyalty',
      'planPrompt.features.loyalty.name': 'Loyalty cards', 'order.loyalty.perVisit': '1 stamp per visit', 'order.emailNoteLoyalty': 'for your confirmation and loyalty card', 'order.loyalty.readyRow': '🎁 {reward} is ready', 'order.loyalty.added': '✓ {reward} added', 'order.loyalty.free': 'Free' }
    const bad = Object.entries(want).filter(([k, v]) => F[k] !== v)
    t('the brief\'s exact English (customer card, checkout line, reward line, Settings, panel, menu, plan name, "1 stamp per visit", checkout hint/row)', bad.length === 0, bad)
    // ⚠️ RE-PINNED (website-features-1, 26 December 2026): the features page's description is Dominic's new English, which says "stamp" alone.
    t('the features page\'s loyalty description is website-features-1\'s ("One stamp per visit, a reward you choose")', /One stamp per visit, a reward you choose/.test(F['featuresPage.detail.loyalty_stamp_cards']))
    const panelWords = { search: 'Search name, email or phone', today: 'Today', ready: 'Reward ready', all: 'All', footer: 'Can’t find someone? Type their full email or phone number.', back: '‹ All customers', useNow: 'Use reward now', addStamp: '+ Add stamp', removeStamp: '− Remove stamp', hPhoneOther: 'Phone number also used on another card', dashboardActor: 'Dashboard',
      lineNew: '✓ New loyalty card · first stamp when collected', lineFound: '✓ Loyalty card found · {n} of {target} · stamp added when collected', lineReady: '🎁 {reward} ready',   /* ⚠️ RE-PINNED (review-fixes-1, 26 Dec 2026): "Loyalty card found ·" dropped in the ready state, so it fits one line */ lineAdded: '✓ {reward} added', lineAlready: '✓ Loyalty card found · already got a stamp for this visit', useIt: 'Use it', undo: 'Undo',
      onCard: '{n} of {target} on this card', rewardReady: '{reward} · ready · use by {date}', rewardReadyNoDate: '{reward} · ready', progress: '{n} of {target}', readyBadge: 'Reward ready' }
    const badP = Object.entries(panelWords).filter(([k, v]) => F[`dashboard.loyalty.${k}`] !== v)
    t('the panel\'s and the line\'s exact English', badP.length === 0, badP)
    t('the Wallet pass description is the customer card title; the pass file is loyalty-card.pkpass', /description: to\('loyalty\.cardTitle'/.test(read('lib/loyalty/wallet/apple.ts')) && /loyalty-card\.pkpass/.test(read('lib/loyalty/wallet/server.ts')))
    let lit = ''
    try { lit = require('child_process').execFileSync('git', ['grep', '-n', '-i', '-E', '[\'"`][^\'"`]*stamp[ -]card[^\'"`]*[\'"`]', '--', 'app', 'components', 'lib', ':!lib/i18n/glossary'], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch { lit = '' }
    const litLines = lit.split('\n').filter(l => l && !/^\S+:\d+:\s*(\/\/|\*|\/\*)/.test(l) && !/console\.|data-stamp-card/.test(l))
    // lib/i18n/glossary/*.json (the translators' term list, not shown to anyone) still names the concept "Loyalty stamp card" — report open item
    t('no "stamp card" in a hard-coded string in app/, components/ or lib/ (comments and the translators\' glossary aside)', litLines.length === 0, litLines.slice(0, 5))
  }

  // ══ 9 ══
  head('9 · hidden on Pay as you go and when loyalty is off; the dashboard wiring')
  {
    const db = useDb(world())
    t('Pay as you go → no panel, no line (state null)', (await P.loyaltyDashboardState(db, null, { id: PAYG, plan: 'payg', country: 'GB' })) === null)
    t('a demo truck → hidden', (await P.loyaltyDashboardState(db, null, { id: DEMO, plan: 'pro', country: 'GB' })) === null)
    const off = useDb(world({ global: false }))
    t('🔴 the global switch off → hidden, and the only read is the switch', (await P.loyaltyDashboardState(off, null, TRUCK_ROW)) === null && off.calls.every(c => c.table === 'platform_switches'), off.calls)
    const offT = useDb(world({ settings: [settingsRow(TRUCK, { enabled: false })] }))
    t('the truck\'s own switch off → hidden', (await P.loyaltyDashboardState(offT, null, TRUCK_ROW)) === null)
    const route = read('app/api/dashboard/action/route.ts'), dash = read('app/api/dashboard/route.ts'), menuR = read('app/api/menu/[truckId]/route.ts'), page = read('app/(app)/dashboard/[token]/page.tsx'), menu = read('components/dashboard/UserMenu.tsx')
    t('named dashboard actions behind the same gate: the reads on the read list, { enabled: false } when hidden', /'loyalty_lookup', 'loyalty_panel_list', 'loyalty_panel_customer'/.test(route) && /if \(!state\) return NextResponse\.json\(\{ ok: true, enabled: false \}\)/.test(route) && /loyalty_panel_op/.test(route))
    t('the dashboard learns loyalty_panel only when shown; the customer menu learns loyalty_on only when on (never for the dashboard)', /loyalty_panel/.test(dash) && /loyaltyDashboardState/.test(dash) && /loyalty_on: true/.test(menuR) && /isDashboard/.test(menuR.slice(menuR.indexOf('loyaltyOn') - 300, menuR.indexOf('loyaltyOn') + 300)))
    // RE-PINNED (loyalty-polish-1, 27 Dec 2026): the link row's "Loyalty" is gone (the row reads as before loyalty-3); the ? menu has it at every width
    t('no "Loyalty" link in the link row; "Loyalty" in the ? menu at every width, after Order link / QR code / Kitchen screen', !/data-loyalty-link/.test(page) && /data-menu-loyalty/.test(menu) && (() => { const i = menu.indexOf('data-menu-loyalty'); const w = menu.slice(menu.lastIndexOf('<div', i), i); return !/lg:hidden|sm:hidden|md:hidden/.test(w) && menu.indexOf("t('kitchenScreen')") < i })())
    t('every opener gated on loyalty_panel.on', /loyaltyPanelOn\s*=\s*!!truck\?\.loyalty_panel\?\.on/.test(page) && (page.match(/loyaltyPanelOn/g) || []).length >= 3)
    t('the checkout hint "for your confirmation and loyalty card" only when loyalty is on', /truck\?\.loyalty_on \? [^:]*emailNoteLoyalty/.test(read('app/(app)/trucks/[slug]/order/page.tsx')))
  }

  // ══ 10 ══
  head('10 · from the reports-layout-1 review')
  {
    // RE-PINNED (reports-sales-1): Reports › Accounting became "Sent to …" in Reports › Sales (ReportsAccounting.tsx → ReportsSent.tsx)
    const set = read('components/manage/AccountingSettings.tsx'), rep = read('components/manage/reports/ReportsSent.tsx')
    t('b · "Send now" is gone from Settings › Accounting; "See what\'s been sent ›" stays; Reports › Accounting keeps Send now', !/data-accounting-send-now|accounting_send_now|accounting\.sendNow'/.test(set) && /data-accounting-see-sent/.test(set) && /data-accounting-tab-send/.test(rep))
    const hist = read('lib/accounting/history.ts')
    t('c · "Sending soon": complete, not sent, connected (active, on or after its start); blank with no connection', /'sending'/.test(hist) && /goesNext = !!c && c\.status === 'active' && day >= c\.start_day/.test(hist) && /sending: 'accountingTab\.status\.sending'/.test(rep) && JSON.parse(require('child_process').execFileSync('git', ['show', '5d7a66c2:messages/en-GB.json'], { cwd: REPO, encoding: 'utf8' })).manageReports.accountingTab.status.sending === 'Sending soon') // RE-PINNED (reports-one-1): the key was removed with ReportsSent.tsx, so the English is read at 5d7a66c2
    t('a · Pay as you go keeps the prep-only Next market card in Reports › Forecasts (no change)', /forecastOff|prep-only|prepOnly/i.test(read('components/manage/reports/ReportsForecasts.tsx') + read('lib/forecast/week.ts')))
  }

  console.log(`\n${fail ? '🔴' : '✓'} loyalty-3: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
