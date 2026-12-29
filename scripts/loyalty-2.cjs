#!/usr/bin/env node
// scripts/loyalty-2.cjs — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): stamp cards, stage 1 (the card, checkout, kitchen).
// NO NETWORK, NO DATABASE, NEVER A LIVE TRUCK: the real lib/loyalty code, its Supabase store, the checkout lookup route and the cron
// route run over an in-memory Supabase whose loyalty RPCs MIRROR migrations 20261073 (loyalty-1) and 20261186 (loyalty-2) statement for
// statement (the real functions were proved against the live schema by 20261186's own rolled-back self-check, 25 December 2026).
//   1 · the migrations            2 · plans: Pro and Unlimited; downgrade     3 · earning (collected / delivered, email, total, refunds)
//   4 · one stamp per event       5 · identity: email only, the keyed hash     6 · threshold, carry-over, lowered and raised targets
//   7 · reward expiry             8 · refunds, cancellations, the reward given back                9 · checkout: use it, promo clash,
//   hidden / deleted dish, claims  10 · the delete block    11 · switch off, global switch          12 · retention (24 months)
//   13 · the lookup route: rate limit, ready reward only      14 · the stamp mark (logo → one black mark; fallbacks; icons)
//   15 · kitchen: badge, printed ticket, emails                16 · settings, words, Manage actions, Pay as you go locked
//   17 · the reward-ready email (words, no links, 21:00–08:00 hold)  18 · translations
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'loyalty-2' })
const L3 = require('./_loyalty-3-rpc.cjs')

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const J = JSON.stringify
const D = 86_400_000
const iso = ms => new Date(ms).toISOString()
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const addMonths = (at, m) => { const d = new Date(at); d.setUTCMonth(d.getUTCMonth() + m); return d.toISOString() }

// ── an in-memory Supabase: tables, every call recorded, the loyalty RPCs as the migrations define them ────────────────────────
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
const TRUCK = 'loyalty2-fixture-truck', PAYG = 'loyalty2-payg-truck', DEMO = 'demo-loyalty2'
const NOW = Date.parse('2026-12-25T12:00:00Z')
const ON_AT = iso(NOW - 3 * D)   // within the job's 7-day look-back
const DISH = uuid(900), DISH2 = uuid(901), DISH3 = uuid(902)
const settingsRow = (truck, more = {}) => ({ truck_id: truck, enabled: true, enabled_at: ON_AT, stamps_required: 3, reward_type: 'free_item', reward_menu_item_id: DISH,
  reward_amount_minor: null, reward_label: 'Free Margherita', reward_expires_days: null, reward_expiry: '12m', stamp_style: null, updated_at: ON_AT, updated_by: 'fixture', ...more })
let seq = 0
const order = (email, minsAfterOn, more = {}) => ({ order_key: uuid(++seq), id: seq, truck_id: TRUCK, status: 'collected', collected_at: iso(Date.parse(ON_AT) + minsAfterOn * 60_000),
  customer_email: email, total: 9.5, payment_status: 'paid', event_id: `ev${seq}`, order_type: 'collection', delivery_due_at: null, source: 'web', country: 'GB', ...more })
const menu = () => [
  { id: DISH, truck_id: TRUCK, name: 'Margherita', price: 9, is_available: true, is_active: true },
  { id: DISH2, truck_id: TRUCK, name: 'Garlic bread', price: 4.5, is_available: true, is_active: true },
  { id: DISH3, truck_id: TRUCK, name: 'Calzone', price: 12, is_available: true, is_active: true },
]
function world({ orders = [], settings = [settingsRow(TRUCK)], payments = [], trucks, global = true, extra = {} } = {}) {
  return fakeDb({
    platform_switches: [{ id: true, loyalty_enabled: global }],
    trucks: trucks ?? [{ id: TRUCK, name: 'Forno Test', plan: 'pro', active: true, country: 'GB', timezone: 'Europe/London', currency: 'GBP', contact_email: 'owner@fixture.invalid', cuisine_type: 'Pizza' },
      { id: PAYG, name: 'Payg Test', plan: 'payg', active: true, country: 'GB', timezone: 'Europe/London', currency: 'GBP' },
      { id: DEMO, name: 'Demo', plan: 'pro', active: true, country: 'GB', timezone: 'Europe/London', currency: 'GBP' }],
    truck_loyalty_settings: settings, orders, order_payments: payments, menu_items_db: menu(), ...extra,
  })
}
const charge = (o, minor = 950) => ({ order_key: o.order_key, kind: 'charge', amount_minor: minor, state: 'succeeded', livemode: true })
const refund = (o, minor) => ({ order_key: o.order_key, kind: 'refund', amount_minor: minor, state: 'succeeded', livemode: true })

;(async () => {
  kit.setNow(iso(NOW))
  globalThis.__sharp = require(require.resolve('sharp', { paths: [REPO] }))
  let lookups = 0
  globalThis.__rl = { limit: async () => ({ success: ++lookups <= 10 }) }
  const L = await kit.bundle('loyalty2', [
    "export * as M from '@/lib/loyalty/model'",
    "export { runLoyaltyStamps } from '@/lib/loyalty/run'",
    "export { readyReward, cardForOrder, writeSettings, claimReward } from '@/lib/loyalty/service'",
    "export { supabaseLoyaltyStore } from '@/lib/loyalty/store'",
    "export { purgeOldLoyalty, cardCutoffOf } from '@/lib/loyalty/retention'",
    "export { resolveCheckoutReward, finaliseRedemption, rewardOnOrder, isLoyaltyCode, finishFreeLine } from '@/lib/loyalty/checkout'",
    "export { loyaltySwitchOn, resetLoyaltySwitchCache, localOverrideOn } from '@/lib/loyalty/gate'",
    "export { rewardReadyEmail } from '@/lib/loyalty/email'",
    "export * as Mark from '@/lib/loyalty/mark'",
    "export * as E from '@/lib/loyalty/stamp-emoji'",   // ⚠️ RE-PINNED (stamps-colour-1): lib/loyalty/icons.ts is gone (the stamps are colour emoji)
    "export { progressKind } from '@/lib/loyalty/words'",
    "export { emailHash as reviewsEmailHash } from '@/lib/reviews/model'",
    "export { isDemoIdentifier } from '@/lib/demo'",
    "export { POST as lookupRoute } from '@/app/api/orders/loyalty-reward/route'",
    "export { buildTicketLines } from '@/lib/printing/ticket'",
    "export { renderOrderLinesHtml } from '@/lib/email'",
    "export { translatorFor } from '@/lib/i18n/translator'",
    ...['order', 'orderCard', 'manageSettings', 'ticket', 'errorsManage', 'emailCustomer'].map(ns => `import '@/lib/i18n/catalog/${ns}'`),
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
  const { M } = L
  const store = db => L.supabaseLoyaltyStore(db)
  const deps = { now: () => new Date(NOW), isDemo: L.isDemoIdentifier }
  const job = (db, more = {}) => L.runLoyaltyStamps(store(db), { ...deps, ...more })
  const keyOf = (email, truck = TRUCK) => M.emailHash(truck, M.normaliseEmail(email))
  // loyalty-3: the service reads a card by its keys (email and/or phone) — an email-only card here
  const EK = (email, truck = TRUCK) => ({ emailKey: keyOf(email, truck), phoneKey: null })
  const cardOf = (db, email, truck = TRUCK) => db.T.loyalty_cards.find(c => c.truck_id === truck && c.customer_key === keyOf(email, truck))
  const rewardsOf = (db, email) => { const c = cardOf(db, email); return c ? db.T.loyalty_rewards.filter(r => r.card_id === c.id) : [] }
  const useDb = db => { globalThis.__harnessDb = db; L.resetLoyaltySwitchCache(); return db }

  // ══ 1 ══
  head('1 · the migrations (20261186 run; 20261187 after the deploy)')
  {
    const SQL = read('supabase/migrations/20261186_loyalty_2.sql'), code = SQL.replace(/--.*$/gm, '')
    const ownChecks = ['truck_loyalty_settings_reward_expiry_chk', 'truck_loyalty_settings_stamp_style_chk', 'loyalty_cards_target_chk', 'loyalty_stamps_visit_key_chk', 'loyalty_rewards_terms_chk']
    const drops = [...code.matchAll(/drop constraint if exists (\w+)/g)].map(m => m[1])
    t('additive only: no drop / rename / truncate / delete, no column type change (its own new CHECKs are re-created idempotently)', !/\b(drop\s+(table|column|function|index)|rename\s|truncate|delete\s+from|alter\s+column)\b/i.test(code) && drops.every(d => ownChecks.includes(d)), drops)
    t('loyalty-1\'s three functions are not redefined (the live code keeps working)', !/function public\.loyalty_(apply_stamp|reverse_stamp|redeem_reward)\(/.test(code))
    t('settings: reward_expiry 3m | 6m | 12m | none, default 12m; stamp_style null, logo or one of the ten icons', /reward_expiry text not null default '12m'/.test(code) && /'3m', '6m', '12m', 'none'/.test(code) && ['pizza', 'burger', 'coffee', 'taco', 'icecream', 'noodles', 'cake', 'star', 'heart', 'flame'].every(i => code.includes(`'${i}'`)))
    t('one stamp per visit: visit_key (e:<event> | d:<date>) and a partial unique index over standing stamps', /loyalty_stamps_one_per_visit_uq/.test(code) && /where reversed_at is null and visit_key is not null/.test(code))
    t('rewards keep their terms (type, dish, amount, value, words), a claim, a restore marker and the email queue', ['reward_type', 'reward_menu_item_id', 'reward_item_name', 'reward_amount_minor', 'reward_value_minor', 'reward_label', 'claimed_at', 'claim_ref', 'restored_at', 'notify_due_at', 'notified_at', 'notify_attempts', 'notify_status'].every(c => code.includes(c)))
    t('the five new functions: security invoker, revoked from public/anon/authenticated, service_role only', ['loyalty_apply_stamp_2', 'loyalty_claim_reward', 'loyalty_release_claim', 'loyalty_redeem_reward_2', 'loyalty_restore_reward'].every(f => new RegExp(`revoke all on function public\\.${f}\\(`).test(code) && new RegExp(`grant execute on function public\\.${f}\\([^)]*\\) to service_role;`).test(code)) && !/security definer/i.test(code))
    t('platform_switches untouched (loyalty stays off); a rolled-back self-check on test-truck', !/platform_switches/.test(code) && /LOYALTY2_SELFCHECK_OK/.test(code) && /'test-truck'/.test(code))
    const P = read('supabase/migrations/20261187_loyalty_2_plans.sql').replace(/--.*$/gm, '')
    t('20261187: Pay as you go → loyalty false (insert … on conflict), nothing else', /\('payg',\s*'loyalty',\s*false\)/.test(P) && /on conflict/i.test(P) && !/\b(drop|delete|truncate)\b/i.test(P))
  }

  // ══ 2 ══
  head('2 · plans: Pro and Unlimited only; a downgrade keeps earned rewards')
  {
    seq = 0
    const o1 = order('pat@example.com', 10, { truck_id: PAYG })
    const db = world({ orders: [o1], settings: [settingsRow(PAYG)] })
    const r = await job(db)
    t('Pay as you go: no stamp, counted as skipped (plan)', r.stamped === 0 && r.skipped.plan === 1 && !db.T.loyalty_stamps.length, r)
    t('lib/features.ts has the key and 20261187 switches it off for payg', /'loyalty'/.test(read('lib/features.ts')))
    // a downgraded truck with an earned reward: still ready at checkout
    db.T.loyalty_cards.push({ id: uuid(70), truck_id: PAYG, customer_key: keyOf('pat@example.com', PAYG), stamps: 0, lifetime_stamps: 3, target: 3 })
    db.T.loyalty_rewards.push({ id: uuid(71), card_id: uuid(70), truck_id: PAYG, earned_at: ON_AT, expires_at: null, redeemed_at: null, voided_at: null, reward_type: 'free_item', reward_menu_item_id: DISH, reward_item_name: 'Margherita', reward_value_minor: 900, reward_label: 'Free Margherita' })
    const ready = await L.readyReward(store(db), PAYG, EK('pat@example.com', PAYG), new Date(NOW))
    t('downgraded: the reward already earned can still be used', ready?.rewardId === uuid(71), ready)
  }

  // ══ 3 ══
  head('3 · earning: collected or delivered, with an email, above zero, not refunded')
  {
    seq = 0
    const os = {
      web: order('alice@example.com', 10), zero: order('zed@example.com', 20, { total: 0 }), walkNo: order(null, 30, { source: 'manual' }),
      walkYes: order('walk@example.com', 40, { source: 'manual' }), refunded: order('rita@example.com', 50, { payment_status: 'refunded' }),
      before: order('early@example.com', -60), notYet: order('nora@example.com', 70, { status: 'ready', collected_at: null }),
      delivFuture: order('dee@example.com', 80, { order_type: 'delivery', delivery_due_at: iso(NOW + 60 * 60_000) }),
      delivDone: order('dan@example.com', 90, { order_type: 'delivery', delivery_due_at: iso(NOW - 60 * 60_000) }),
    }
    const db = world({ orders: Object.values(os), payments: [charge(os.web), charge(os.walkYes), charge(os.refunded), refund(os.refunded, 950)] })
    const r = await job(db)
    const has = e => !!cardOf(db, e)
    t('a collected web order with an email earns one stamp', cardOf(db, 'alice@example.com')?.stamps === 1)
    t('total zero: none', !has('zed@example.com'))
    t('walk-up without an email: none (no new step at the hatch)', db.T.loyalty_stamps.every(s => s.order_key !== os.walkNo.order_key))
    t('walk-up where staff entered an email: a stamp', has('walk@example.com'))
    t('a refunded order: none', !has('rita@example.com'))
    t('before the switch-on: none; not yet collected: none', !has('early@example.com') && !has('nora@example.com'))
    t('delivery: counted once delivered (out for delivery + the due time passed), not before', has('dan@example.com') && !has('dee@example.com'), r)
  }

  // ══ 4 ══
  head('4 · at most one stamp per customer per scheduled event (keyed on the event id); no event → per truck-local day')
  {
    seq = 0
    const a = order('ev@example.com', 10, { event_id: 'E1' }), b = order('ev@example.com', 20, { event_id: 'E1' }), c = order('ev@example.com', 30, { event_id: 'E2' })
    const d1 = order('day@example.com', 40, { event_id: null }), d2 = order('day@example.com', 50, { event_id: null })
    const db = world({ orders: [a, b, c, d1, d2] })
    const r = await job(db)
    t('two orders at the same event → one stamp ("same visit"); another event → a second', cardOf(db, 'ev@example.com')?.stamps === 2 && r.sameVisit === 2, r)
    t('keyed on the event id ("e:E1"), not the venue or name', db.T.loyalty_stamps.some(s => s.visit_key === 'e:E1') && db.T.loyalty_stamps.some(s => s.visit_key === 'e:E2'))
    t('no event id: one stamp per customer per truck per calendar day ("d:YYYY-MM-DD", the truck\'s zone)', cardOf(db, 'day@example.com')?.stamps === 1 && db.T.loyalty_stamps.some(s => s.visit_key === 'd:2026-12-22'), db.T.loyalty_stamps.map(s => s.visit_key))
    t('visitKeyOf: the local date in the truck\'s zone (23:30 UTC in Sydney is the next day)', M.visitKeyOf(null, '2026-12-15T23:30:00Z', 'Australia/Sydney') === 'd:2026-12-16' && M.visitKeyOf('E9', '2026-12-15T23:30:00Z', 'Europe/London') === 'e:E9')
    const again = await job(db)
    t('running again stamps nothing new', again.stamped === 0, again)
  }

  // ══ 5 ══
  head('5 · identity: email only — the card key is the keyed hash of (truck + normalised email); no email stored')
  {
    seq = 0
    const db = world({ orders: [order(' Alice@Example.COM ', 10)] })
    await job(db)
    const c = db.T.loyalty_cards[0]
    t('one card, keyed by the same salted hash reviews use (truck + normalised email)', c?.customer_key === L.reviewsEmailHash(TRUCK, 'alice@example.com') && /^[0-9a-f]{64}$/.test(c.customer_key))
    t('no loyalty row holds an email address', !JSON.stringify([db.T.loyalty_cards, db.T.loyalty_stamps, db.T.loyalty_rewards]).includes('@'))
    t('another truck\'s key for the same email is different', keyOf('alice@example.com', 'other-truck') !== c.customer_key)
  }

  // ══ 6 ══
  head('6 · the reward at the threshold; extra stamps carry over; the terms at the time; lowered and raised targets')
  {
    seq = 0
    const os = [1, 2, 3, 4].map(i => order('carl@example.com', i * 10))
    const db = world({ orders: os })
    await job(db)
    const card = cardOf(db, 'carl@example.com'), rw = rewardsOf(db, 'carl@example.com')
    t('3 needed, 4 stamps → one reward and 1 carried over', rw.length === 1 && card.stamps === 1, { card, n: rw.length })
    // ⚠️ RE-PINNED (loyalty-rewards-1, 29 December 2026, docs/loyalty-rewards-1-report.md): the old one-dish setting is read as a list of
    // one, so the reward copies reward_item_ids [dish] (reward_menu_item_id stays empty); the name (one dish covered), the highest price, the words
    t('the reward keeps its terms: free Margherita, the dish as a list of one + name, its price then (900), the words', rw[0].reward_type === 'free_item' && rw[0].reward_menu_item_id === null && J(rw[0].reward_item_ids) === J([DISH]) && J(rw[0].reward_category_ids) === J([]) && rw[0].reward_cap_minor === null && rw[0].reward_item_name === 'Margherita' && rw[0].reward_value_minor === 900 && rw[0].reward_label === 'Free Margherita', rw[0])
    // lowered: card at 2 of target 4, setting now 2 → the next stamp gives the reward
    const db2 = world({ orders: [order('low@example.com', 10), order('low@example.com', 20)], settings: [settingsRow(TRUCK, { stamps_required: 4 })] })
    await job(db2)
    t('target 4: two stamps, no reward yet', cardOf(db2, 'low@example.com').stamps === 2 && !rewardsOf(db2, 'low@example.com').length)
    db2.T.truck_loyalty_settings[0].stamps_required = 2
    db2.T.orders.push(order('low@example.com', 30))
    await job(db2)
    t('lowered to 2 with 2 already: the reward comes with the next stamp (not before it)', rewardsOf(db2, 'low@example.com').length === 1 && cardOf(db2, 'low@example.com').stamps === 1 && cardOf(db2, 'low@example.com').target === 2)
    // raised: target 3 card with 2 stamps, setting raised to 6 → the current card keeps 3
    const db3 = world({ orders: [order('hi@example.com', 10), order('hi@example.com', 20)] })
    await job(db3)
    db3.T.truck_loyalty_settings[0].stamps_required = 6
    db3.T.orders.push(order('hi@example.com', 30))
    await job(db3)
    t('raised to 6: the current card keeps its old target (3) and earns at 3', rewardsOf(db3, 'hi@example.com').length === 1)
    t('…and the next card uses the new target (6)', cardOf(db3, 'hi@example.com').target === 6 && cardOf(db3, 'hi@example.com').stamps === 0)
    const p = M.progressOf(2, 3, 6)
    t('progress shown: the card\'s own target (2 of 3 → 1 more)', p.target === 3 && p.left === 1 && p.stamps === 2, p)
  }

  // ══ 7 ══
  head('7 · reward expiry: 3, 6 or 12 months or no expiry (default 12); the use-by date on each reward')
  {
    for (const [e, m] of [['3m', 3], ['6m', 6], ['12m', 12], ['none', null]]) {
      seq = 0
      const db = world({ orders: [1, 2, 3].map(i => order('exp@example.com', i * 10)), settings: [settingsRow(TRUCK, { reward_expiry: e })] })
      await job(db)
      const r = rewardsOf(db, 'exp@example.com')[0]
      t(`expiry ${e}: ${m ? `use by ${m} months after earning` : 'expires_at null'}`, r && (m ? r.expires_at === addMonths(iso(NOW), m) : r.expires_at === null), r?.expires_at)
    }
    t('the default is 12 months (a missing value reads as 12m)', M.expiryOf(undefined) === '12m' && M.DEFAULT_EXPIRY === '12m')
    seq = 0
    const db = world()
    db.T.loyalty_cards.push({ id: uuid(80), truck_id: TRUCK, customer_key: keyOf('old@example.com'), stamps: 0, lifetime_stamps: 3, target: 3 })
    db.T.loyalty_rewards.push({ id: uuid(81), card_id: uuid(80), truck_id: TRUCK, earned_at: iso(NOW - 200 * D), expires_at: iso(NOW - D), redeemed_at: null, voided_at: null, reward_type: 'free_item', reward_menu_item_id: DISH, reward_label: 'Free Margherita', reward_value_minor: 900 })
    t('an expired reward is not offered at checkout', (await L.readyReward(store(db), TRUCK, EK('old@example.com', TRUCK), new Date(NOW))) === null)
    db.T.loyalty_rewards[0].expires_at = null
    t('a no-expiry reward is', (await L.readyReward(store(db), TRUCK, EK('old@example.com', TRUCK), new Date(NOW)))?.rewardId === uuid(81))
  }

  // ══ 8 ══
  head('8 · refunds: a full refund or cancellation takes the stamp back and gives a used reward back; partial changes nothing')
  {
    seq = 0
    const os = [1, 2, 3].map(i => order('ref@example.com', i * 10))
    const db = world({ orders: os, payments: os.map(o => charge(o)) })
    await job(db)
    t('three stamps → a reward', rewardsOf(db, 'ref@example.com').length === 1)
    db.T.order_payments.push(refund(os[0], 300))
    let r = await job(db)
    t('a partial refund: nothing changes', r.reversed === 0 && rewardsOf(db, 'ref@example.com')[0].voided_at === null, r)
    db.T.order_payments.push(refund(os[2], 950)); db.T.orders.find(o => o.order_key === os[2].order_key).payment_status = 'refunded'
    r = await job(db)
    t('a full refund of the order that completed the card: its stamp is taken back, the unused reward voided, the card back to 2', r.reversed === 1 && r.voided === 1 && cardOf(db, 'ref@example.com').stamps === 2, r)
    db.T.order_payments.push(refund(os[0], 650)); db.T.orders.find(o => o.order_key === os[0].order_key).payment_status = 'refunded'
    r = await job(db)
    t('a cancelled or fully refunded order\'s stamp goes (2 → 1)', r.reversed === 1 && cardOf(db, 'ref@example.com').stamps === 1, r)
    // a reward redeemed on an order that is then cancelled / fully refunded
    seq = 100
    const used = order('use@example.com', 200)
    const db2 = world({ orders: [used], payments: [charge(used)] })
    db2.T.loyalty_cards.push({ id: uuid(90), truck_id: TRUCK, customer_key: keyOf('use@example.com'), stamps: 0, lifetime_stamps: 3, target: 3 })
    db2.T.loyalty_rewards.push({ id: uuid(91), card_id: uuid(90), truck_id: TRUCK, earned_at: ON_AT, expires_at: null, redeemed_at: iso(NOW - D), redeemed_order_key: used.order_key, voided_at: null, reward_type: 'free_item', reward_label: 'Free Margherita' })
    db2.T.order_payments.push(refund(used, 200))
    r = await job(db2)
    t('partial refund of the order that used the reward: not given back', r.restored === 0 && db2.T.loyalty_rewards[0].redeemed_at !== null, r)
    db2.T.order_payments.push(refund(used, 750)); db2.T.orders[0].payment_status = 'refunded'
    r = await job(db2)
    t('full refund of that order: the reward is given back (ready again)', r.restored === 1 && db2.T.loyalty_rewards[0].redeemed_at === null && !!db2.T.loyalty_rewards[0].restored_at, r)
    t('…and offered at checkout again', (await L.readyReward(store(db2), TRUCK, EK('use@example.com', TRUCK), new Date(NOW)))?.rewardId === uuid(91))
    db2.T.loyalty_rewards[0].redeemed_at = iso(NOW - D); db2.T.loyalty_rewards[0].redeemed_order_key = used.order_key
    db2.T.orders[0].payment_status = 'paid'; db2.T.orders[0].status = 'cancelled'; db2.T.order_payments = []
    r = await job(db2)
    t('a cancelled order gives its reward back too', r.restored === 1, r)
  }

  // ══ 9 ══
  head('9 · checkout: use it, one offer per order, hidden / deleted dish, sold out, claims, redemption')
  {
    const req = { headers: { get: () => null } }
    const seedReady = (db, email, more = {}) => {
      db.T.loyalty_cards.push({ id: uuid(60), truck_id: TRUCK, customer_key: keyOf(email), stamps: 0, lifetime_stamps: 3, target: 3 })
      db.T.loyalty_rewards.push({ id: uuid(61), card_id: uuid(60), truck_id: TRUCK, earned_at: ON_AT, expires_at: addMonths(iso(NOW), 6), redeemed_at: null, redeemed_order_key: null, voided_at: null,
        reward_type: 'free_item', reward_menu_item_id: DISH, reward_item_name: 'Margherita', reward_amount_minor: null, reward_value_minor: 900, reward_label: 'Free Margherita', claimed_at: null, claim_ref: null, ...more })
    }
    const ask = (db, o = {}) => L.resolveCheckoutReward({ db, req, truck: { id: TRUCK, currency: 'GBP' }, email: 'cora@example.com', discountCode: null, request: { use: true, ref: 'checkout-aaaa1', ...o.request }, now: new Date(NOW), ...o })
    let db = useDb(world()); seedReady(db, 'cora@example.com')
    let r = await ask(db)
    // ⚠️ RE-PINNED (loyalty-rewards-1): the reward no longer adds its own line — it gives a PLAN (the dishes it covers, the cap, the one dish
    // Use adds), and the free unit is split from the priced basket (finishFreeLine; scripts/loyalty-rewards-1.cjs tests the picking)
    t('a free item: a plan covering Margherita (the one dish, no cap), no discount; claimed for this checkout', r.ok && J([...(r.reward.freeItem?.covered ?? [])]) === J(['Margherita']) && r.reward.freeItem.single === 'Margherita' && r.reward.freeItem.capMinor === null && !r.reward.discount && db.T.loyalty_rewards[0].claim_ref === 'checkout-aaaa1', r)
    const calc9 = { itemsTotal: 9, dealsTotal: 0, dealSavings: 0, subtotal: 9, discountAmt: 0, total: 9 }
    const freeLine = L.finishFreeLine({ items: [{ name: 'Margherita', quantity: 1, unit_price: 9 }], calculation: calc9 }, { key: '0', name: 'Margherita', itemMinor: 900, savingMinor: 900, capped: false }, r.reward, 'GBP').items[0]
    t('…the priced line marked as the reward: Margherita at 0, loyalty: true, the words, loyalty_value 9', freeLine.unit_price === 0 && freeLine.loyalty === true && freeLine.loyalty_label === 'Free Margherita' && freeLine.loyalty_value === 9 && freeLine.loyalty_reward_id === uuid(61), freeLine)
    t('…the same checkout asking again reuses its own claim', (await ask(db)).ok)
    t('another checkout meanwhile: refused (one reward per order, never twice)', (await ask(db, { request: { use: true, ref: 'checkout-bbbb2' } })).code === 'loyalty_reward_unavailable')
    t('with a promo code: "Rewards can\'t be used with a promo code." (loyalty_promo_clash)', (await ask(db, { discountCode: 'SUMMER10' })).code === 'loyalty_promo_clash')
    t('no request: nothing (an ordinary order)', (await L.resolveCheckoutReward({ db, req, truck: { id: TRUCK }, email: 'x@example.com', discountCode: null, request: null })).reward === null)
    t('demo truck: refused', (await L.resolveCheckoutReward({ db, req, truck: { id: DEMO }, email: 'cora@example.com', discountCode: null, request: { use: true, ref: 'checkout-aaaa1' }, now: new Date(NOW) })).ok === false)
    // redemption after the order exists
    db.T.orders.push(order('cora@example.com', 500, { order_key: uuid(600) }))
    const fin = await L.finaliseRedemption(db, uuid(600), [freeLine], null)
    t('after the order is placed: redeemed against it; a second run says already_redeemed_here (idempotent)', fin === 'redeemed' && (await L.finaliseRedemption(db, uuid(600), [freeLine], null)) === 'already_redeemed_here' && !!cardOf(db, 'cora@example.com').last_redeemed_at)
    t('…and it is no longer offered', (await L.readyReward(store(db), TRUCK, EK('cora@example.com', TRUCK), new Date(NOW))) === null)
    // ⚠️ RE-PINNED (loyalty-rewards-1): nothing it covers left on the menu (hidden or deleted) → money off up to the highest price it
    // copied (£9) — never a swap for a dish the customer names; the browser's `dish` is ignored
    db = useDb(world()); seedReady(db, 'cora@example.com'); db.T.menu_items_db.find(m => m.id === DISH).is_available = false
    r = await ask(db, { request: { use: true, ref: 'checkout-cccc3', dish: 'Garlic bread' } })
    t('the reward dish hidden from the menu: money off up to its price then (£9), not a dish the customer names', r.ok && !r.reward.freeItem && r.reward.discount?.type === 'fixed' && r.reward.discount.value === 9 && r.reward.discountCode === `LOYALTY:${uuid(61)}:checkout-cccc3`, r)
    db = useDb(world()); seedReady(db, 'cora@example.com'); db.T.menu_items_db.find(m => m.id === DISH).is_available = false
    r = await ask(db, { request: { use: true, ref: 'checkout-dddd4', dish: 'Calzone' } })
    t('…naming a dearer dish (Calzone £12) changes nothing: still £9 off', r.ok && r.reward.discount?.value === 9 && !r.reward.freeItem, r)
    db = useDb(world()); seedReady(db, 'cora@example.com'); db.T.menu_items_db = db.T.menu_items_db.filter(m => m.id !== DISH)
    t('the dish deleted outright: the same rule (£9 off)', (await ask(db, { request: { use: true, ref: 'checkout-eeee5', dish: 'Garlic bread' } })).reward?.discount?.value === 9)
    db = useDb(world()); seedReady(db, 'cora@example.com')
    r = await ask(db, { request: { use: true, ref: 'checkout-ffff6', dish: 'Garlic bread' } })
    t('the dish still on the menu: another dish can\'t be swapped in (the plan still covers Margherita only)', r.ok && J([...(r.reward.freeItem?.covered ?? [])]) === J(['Margherita']), r)
    db = useDb(world()); seedReady(db, 'cora@example.com'); db.T.menu_items_db.find(m => m.id === DISH).is_available = false
    // ⚠️ RE-PINNED (loyalty-rewards-2, 29 December 2026): + Add order takes money off too now — the `freeItemOnly` refusal is gone
    t('+ Add order\'s call (no freeItemOnly any more) gives the money-off fallback like the checkout (£9)', (await ask(db, { request: { use: true, ref: 'checkout-gggg7' } })).reward?.discount?.value === 9)
    // money off
    db = useDb(world()); seedReady(db, 'cora@example.com', { reward_type: 'amount_off', reward_menu_item_id: null, reward_item_name: null, reward_amount_minor: 300, reward_value_minor: null, reward_label: '£3 off' })
    r = await ask(db)
    t('money off: a fixed £3 discount and an order marker LOYALTY:<reward>:<ref>; no free line', r.ok && !r.reward.freeLine && r.reward.discount?.type === 'fixed' && r.reward.discount.value === 3 && r.reward.discountCode === `LOYALTY:${uuid(61)}:checkout-aaaa1` && L.isLoyaltyCode(r.reward.discountCode), r)
    t('rewardOnOrder reads either form back', J(L.rewardOnOrder([], r.reward.discountCode)) === J({ rewardId: uuid(61), ref: 'checkout-aaaa1' }))
    // sold out is a client message: check the page has it, with the brief's words
    const page = read('app/(app)/trucks/[slug]/order/page.tsx')
    t('the checkout box: shown only with a ready reward; "Use it"; sold out → "{dish} is sold out…"; promo clash; removing gives it back', /\(loyaltyOffer \|\| loyaltyMsg\) && loyaltyBox\(\)/.test(page) && /loyalty\.useIt/.test(page) && /loyalty\.soldOut/.test(page) && /loyalty\.promoClash/.test(page) && /function removeLoyalty\(\)/.test(page))
    // ⚠️ RE-PINNED (loyalty-rewards-1): no dish in the intent — the server picks the free item from the basket
    t('submit sends only the intent ({ use, ref }); the free line is never priced by the browser', /loyaltyReward: \{ use: true, ref: loyaltyRef\.current \}/.test(page) && /LOYALTY_LINE_FIELDS/.test(read('app/api/orders/submit/route.ts')))
    t('a card can\'t be charged nothing: a wholly free card order is refused and the claim released', /appliedReward && payByCard === true && serverTotalMinor <= 0/.test(read('app/api/orders/submit/route.ts')))
    t('the card path redeems when the paid draft is promoted', /finaliseRedemption\(supabase, orderKey, draft\.items, draft\.discount_code\)/.test(read('lib/payments/promote-draft.ts')))
  }

  // ══ 10 ══
  head('10 · deleting a reward dish (blocked until loyalty-rewards-1; now allowed)')
  {
    const db = world()
    // ⚠️ RE-PINNED (loyalty-rewards-2, 29 December 2026): openRewardsForItem is GONE (the brief's tidy-up — nothing called it after the
    // delete block went in loyalty-rewards-1), and so are the errorsManage.loyalty_reward_dish words.
    void db
    t('openRewardsForItem is gone from the service and the store', !/openRewardsForItem/.test(read('lib/loyalty/service.ts')) && !/openRewardsForItem/.test(read('lib/loyalty/store.ts')))
    t('errorsManage.loyalty_reward_dish is gone (en-GB)', !('loyalty_reward_dish' in (JSON.parse(read('messages/en-GB.json')).errorsManage || {})))
    // ⚠️ RE-PINNED (loyalty-rewards-1, 29 December 2026): the delete block is GONE — an earned reward never stops working (nothing it
    // covers left → money off up to the highest price it copied, §9), so a dish can be deleted like any other.
    const route = read('app/api/manage/route.ts')
    t('delete_item and bulk_delete_items no longer refuse for a reward (no loyaltyRewardsHolding, no loyalty_reward_dish)', !/loyaltyRewardsHolding/.test(route) && !/refuse\('loyalty_reward_dish'/.test(route))
  }

  // ══ 11 ══
  head('11 · switching off pauses it (no new stamps; earned rewards still work); the global switch')
  {
    seq = 0
    const db = world({ orders: [order('off@example.com', 10)], settings: [settingsRow(TRUCK, { enabled: false })] })
    let r = await job(db)
    t('the truck\'s switch off: no new stamps', r.stamped === 0 && !db.T.loyalty_stamps.length, r)
    db.T.loyalty_cards.push({ id: uuid(50), truck_id: TRUCK, customer_key: keyOf('off@example.com'), stamps: 0, lifetime_stamps: 3, target: 3 })
    db.T.loyalty_rewards.push({ id: uuid(51), card_id: uuid(50), truck_id: TRUCK, earned_at: ON_AT, expires_at: null, redeemed_at: null, voided_at: null, reward_type: 'free_item', reward_menu_item_id: DISH, reward_label: 'Free Margherita', reward_value_minor: 900 })
    t('…earned rewards still work', (await L.readyReward(store(db), TRUCK, EK('off@example.com', TRUCK), new Date(NOW)))?.rewardId === uuid(51))
    const off = world({ orders: [order('g@example.com', 10)], global: false })
    r = await job(off)
    t('the global switch off: one read of platform_switches and nothing else', r.enabled === false && off.calls.length === 1 && off.calls[0].table === 'platform_switches', off.calls)
    useDb(off)
    t('the gate: off globally → off (no cookie in production)', (await L.loyaltySwitchOn(off, { headers: { get: () => 'hg-loyalty-local=on' } })) === false)
    t('the local override: development only, cookie hg-loyalty-local=on', /process\.env\.NODE_ENV === 'development'/.test(read('lib/loyalty/gate.ts')) && /hg-loyalty-local/.test(read('lib/loyalty/gate.ts')))
  }

  // ══ 12 ══
  head('12 · retention: a card with no stamp or redemption for 24 months goes, with its unused rewards; stamps at 12 months')
  {
    const cutoff = iso(NOW - 365 * D)
    const old = iso(NOW - 800 * D), mid = iso(NOW - 500 * D), recent = iso(NOW - 30 * D)
    const db = world()
    db.T.loyalty_cards.push(
      { id: 'idle', truck_id: TRUCK, customer_key: 'a', last_stamp_at: old, last_redeemed_at: null, created_at: old },
      { id: 'redeemedLately', truck_id: TRUCK, customer_key: 'b', last_stamp_at: old, last_redeemed_at: recent, created_at: old },
      { id: 'stampedMid', truck_id: TRUCK, customer_key: 'c', last_stamp_at: mid, last_redeemed_at: null, created_at: old })
    db.T.loyalty_rewards.push({ id: 'unused', card_id: 'idle', truck_id: TRUCK, earned_at: old, expires_at: null, redeemed_at: null, voided_at: null })
    const res = await L.purgeOldLoyalty(db, cutoff, 100, 1000, [])
    t('the 24-month idle card goes (with its unused no-expiry reward)', !db.T.loyalty_cards.some(c => c.id === 'idle') && !db.T.loyalty_rewards.some(r => r.id === 'unused'), res)
    t('a card redeemed lately stays; a card stamped 16 months ago stays', db.T.loyalty_cards.some(c => c.id === 'redeemedLately') && db.T.loyalty_cards.some(c => c.id === 'stampedMid'))
    t('cardCutoffOf: 24 months before now', L.cardCutoffOf(cutoff).slice(0, 7) === iso(NOW - 730 * D).slice(0, 7))
  }

  // ══ 13 ══
  head('13 · the checkout lookup: rate-limited (10 per IP per 10 minutes, then silently nothing); only a READY reward')
  {
    const db = useDb(world())
    db.T.loyalty_cards.push({ id: uuid(40), truck_id: TRUCK, customer_key: keyOf('look@example.com'), stamps: 2, lifetime_stamps: 2, target: 3 })
    const call = async (email, ip = '203.0.113.7') => {
      const req = new Request('http://localhost/api/orders/loyalty-reward', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: J({ truckId: TRUCK, email, ref: 'checkout-look1' }) })
      req.cookies = { get: () => undefined }
      return (await L.lookupRoute(req)).json()
    }
    lookups = 0
    const withCard = await call('look@example.com'), noCard = await call('nobody@example.com')
    t('a card with stamps but no reward and no card at all give the same answer ({ reward: null }) — no count, no "card exists"', J(withCard) === J({ reward: null }) && J(noCard) === J({ reward: null }), { withCard, noCard })
    db.T.loyalty_rewards.push({ id: uuid(41), card_id: uuid(40), truck_id: TRUCK, earned_at: ON_AT, expires_at: null, redeemed_at: null, voided_at: null, reward_type: 'free_item', reward_menu_item_id: DISH, reward_item_name: 'Margherita', reward_value_minor: 900, reward_label: 'Free Margherita' })
    const ready = await call('look@example.com')
    // ⚠️ RE-PINNED (loyalty-rewards-1): the reward's words and the dishes it covers (one here, so `single`), its cap — never stamps
    t('a ready reward: its words and the dishes it covers only (type, label, covered, single, cap)', ready.reward?.label === 'Free Margherita' && J(ready.reward.covered) === J(['Margherita']) && ready.reward.single === 'Margherita' && ready.reward.fallback === false && !('stamps' in ready.reward) && !J(ready).includes('stamps'), ready)
    for (let i = 0; i < 7; i++) await call('look@example.com')
    const limited = await call('look@example.com')
    t('the 11th lookup from one IP in the window: silently nothing', J(limited) === J({ reward: null }) && lookups === 11, { lookups, limited })
    const src = read('app/api/orders/loyalty-reward/route.ts')
    t('POST only, no-store, no GET (no public card lookup by URL)', /export async function POST/.test(src) && !/export async function GET/.test(src) && /no-store/.test(src))
  }

  // ══ 14 ══
  // ⚠️ RE-PINNED (stamps-colour-1, 29 December 2026, docs/stamps-colour-1-report.md): the "one black mark" is gone — the logo is drawn in full
  // colour, cropped to a circle (a wide logo fitted inside it), so there is no ink / width check and no fallback; the food icons became the
  // truck's emoji. Checked in full by scripts/stamps-colour-1.cjs; here only what loyalty-2 relied on: the card colour, a 404 route.
  head('14 · the logo stamp: the logo in colour in a circle (stamps-colour-1); the card colour from the logo')
  {
    const sharp = globalThis.__sharp
    const svg = s => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300">${s}</svg>`)).png().toBuffer()
    const good = await L.Mark.logoToStamp(await svg('<rect width="300" height="300" fill="#fff"/><circle cx="150" cy="150" r="90" fill="#c2410c"/><rect x="120" y="60" width="60" height="180" fill="#fff"/>'))
    const meta = good.png ? await sharp(good.png).metadata() : {}
    t('a logo → ok, a 256 px circle PNG with an alpha channel', good.ok && meta.width === 256 && meta.height === 256 && meta.hasAlpha === true, meta)
    t('…and the card\'s colour comes from the logo, dark enough for white text', /^#[0-9a-f]{6}$/i.test(good.colour || '') && L.Mark.contrastWithWhite(...[1, 3, 5].map(i => parseInt(good.colour.slice(i, i + 2), 16))) >= 4.5, good.colour)
    t('no logo → the truck\'s emoji (its cuisine\'s, else 🍕); a chosen star / heart / flame wins', L.E.resolveStampStyle(null, false, L.E.truckEmojiOf({ cuisine_type: 'Coffee' })).emoji === '☕' && L.E.truckEmojiOf({ cuisine_type: 'Gourmet' }) === '🍕' && L.E.resolveStampStyle('heart', true, '🍕').emoji === '❤️')
    t('the logo stamp route: 404 without a usable logo, long cache only on the versioned URL', /status: 404/.test(read('app/api/loyalty/stamp/[truckId]/route.ts')) && /immutable/.test(read('app/api/loyalty/stamp/[truckId]/route.ts')))
  }

  // ══ 15 ══
  head('15 · kitchen: an ordinary line with a LOYALTY badge; "(LOYALTY)" on the printed ticket; "(stamp card reward)" for the customer')
  {
    const lines = L.buildTicketLines({ id: '7', customer_name: 'Sam', items: [{ name: 'Margherita', quantity: 1, unit_price: 9 }, { name: 'Margherita', quantity: 1, unit_price: 0, loyalty: true }], deals: [], money: { currency: 'GBP', locale: 'en-GB' }, locale: 'en-GB' }, { paper_width: 80 })
    const text = lines.map(l => l.text ?? '').join('\n')
    if (process.env.L2_DEBUG) console.log(JSON.stringify(lines, null, 1))
    t('the printed ticket: "1x Margherita (LOYALTY)" on the reward line, the paid one plain', /1x Margherita \(LOYALTY\)/.test(text) && /1x Margherita(?! \()/.test(text) && /loyalty: true/.test(read('lib/printing/mapOrderToTicket.ts')), text)
    const card = read('components/dashboard/OrderCard.tsx')
    t('the kitchen card (cook and full views): the line as usual plus a small LOYALTY badge — never a discount line', (card.match(/<LoyaltyBadge label=\{t\('loyaltyBadge'\)\} \/>/g) || []).length === 2 && L.translatorFor('en-GB', 'orderCard')('loyaltyBadge') === 'LOYALTY')
    const tc = L.translatorFor('en-GB', 'emailCustomer')
    // loyalty-3: renamed "{dish} (loyalty reward)" and the placeholder is {dish}
    t('the customer email names it "Margherita (loyalty reward)" at £0 (loyalty-3 rename)', tc('loyaltyLine', { dish: 'Margherita' }) === 'Margherita (loyalty reward)' && /i\.loyalty === true \? \{ \.\.\.i, name: t\('loyaltyLine', \{ dish: i\.name \}\)/.test(read('lib/email.ts')))
    const html = L.renderOrderLinesHtml([{ name: tc('loyaltyLine', { dish: 'Margherita' }), quantity: 1, unit_price: 0 }], [], { currency: 'GBP', locale: 'en-GB' })
    t('…rendered as its own line at £0.00', html.includes('1× Margherita (loyalty reward)') && html.includes('£0.00'), html.slice(0, 300))
    const page = read('app/(app)/trucks/[slug]/order/page.tsx')
    t('the confirmation screen: the same words at 0 (in-memory and by its link)', (page.match(/tOrder\('loyalty\.rewardLine', \{ dish:/g) || []).length >= 3)
  }

  // ══ 16 ══
  head('16 · settings, words and the Manage screen (Pay as you go locked)')
  {
    const base = null
    const ok = M.nextSettings(TRUCK, base, { enabled: true, stampsRequired: 8, rewardType: 'free_item', rewardMenuItemId: DISH, rewardLabel: 'Free Margherita', rewardExpiry: '6m', stampStyle: 'coffee' }, iso(NOW), () => true)
    // ⚠️ RE-PINNED (stamps-colour-1): an old food icon ("coffee") is saved as "emoji" — only the five new values are written
    t('a full stamp card saves (8 stamps, free item, 6 months, coffee → "emoji")', ok.ok && ok.value.rewardExpiry === '6m' && ok.value.stampStyle === 'emoji' && ok.value.enabledAt === iso(NOW), ok)
    const bad = M.nextSettings(TRUCK, base, { stampsRequired: 21, rewardExpiry: '2y', stampStyle: 'unicorn' }, iso(NOW), () => true)
    t('out of range / unknown values are refused by name', !bad.ok && ['stamps_required', 'reward_expiry', 'stamp_style'].every(p => bad.problems.includes(p)), bad)
    t('can\'t switch on without a reward or its words', M.nextSettings(TRUCK, base, { enabled: true }, iso(NOW), () => true).problems?.includes('enabled_without_reward') && M.nextSettings(TRUCK, base, { enabled: true, rewardType: 'amount_off', rewardAmountMinor: 300 }, iso(NOW), () => true).problems?.includes('reward_label'))
    t('the card\'s sentence: "free {dish}" when the words still name the dish, else "Reward: {reward}"', L.progressKind({ type: 'free_item', label: 'Free Margherita', dish: 'Margherita', amountText: null }) === 'free' && L.progressKind({ type: 'free_item', label: 'Any pizza', dish: 'Margherita', amountText: null }) === 'other' && L.progressKind({ type: 'amount_off', label: '£3 off', dish: null, amountText: '£3' }) === 'money')
    const to = L.translatorFor('en-GB', 'order')
    t('the confirmation words: "3 stamps · 5 more for a free Margherita", "1 stamp per visit", the two earn lines, "linked"', to('loyalty.progressFree', { n: 3, left: 5, dish: 'Margherita' }) === '3 stamps · 5 more for a free Margherita' && to('loyalty.progressFree', { n: 1, left: 7, dish: 'Margherita' }).startsWith('1 stamp ·')
      && to('loyalty.perVisit') === '1 stamp per visit' && to('loyalty.willEarn') === 'You’ll earn 1 stamp when you collect this order.' && to('loyalty.alreadyEarned') === 'You’ve already got a stamp for this visit.' && to('loyalty.linked') === 'Your loyalty card is linked to your email or phone number. No account needed.')
    t('the checkout box words', to('loyalty.boxTitle', { reward: 'Free Margherita' }) === 'You have a reward: Free Margherita' && to('loyalty.boxFrom', { truck: 'Forno' }) === 'From your Forno loyalty card' && to('loyalty.useIt') === 'Use it' && to('loyalty.soldOut', { dish: 'Margherita' }) === 'Margherita is sold out. Your reward is saved for next time.' && to('loyalty.promoClash') === 'Rewards can’t be used with a promo code.')
    const ts = L.translatorFor('en-GB', 'manageSettings')
    t('the settings words: title, badge, subtitle, stamps help, customer text, lasts, stamps show, preview note, locked (⚠️ RE-PINNED stamps-colour-1: the logo fallback line is gone)', ts('loyalty.title') === 'Loyalty card' && ts('loyalty.badge') === 'Pro and Unlimited' && ts('loyalty.subtitle') === 'One stamp per visit. Customers collect them with their email or phone number.'
      && ts('loyalty.stampsHelp') === 'If you change this, customers part-way through keep their current target.' && ts('loyalty.customerText') === 'What customers see (filled in for you)' && ts('loyalty.locked') === 'Available on Pro and Unlimited'
      && ts('loyalty.previewNote') === 'Stamps count from the day you switch it on. Cancelled or refunded orders don’t count. Switching it off stops new stamps; rewards already earned can still be used.'
      && ts('loyalty.yourEmoji') === 'Your emoji' && ts('loyalty.previewFree', { left: 3, dish: 'Margherita' }) === '3 more for a free Margherita')
    const comp = read('components/manage/LoyaltySettings.tsx'), route = read('app/api/manage/route.ts'), page = read('app/(app)/manage/[token]/page.tsx')
    t('Pay as you go: the card shows locked ("Available on Pro and Unlimited", switch disabled); saving is refused by the plan gate', /if \(locked\) \{/.test(comp) && /loyalty\.locked/.test(comp) && /action === 'update_loyalty_settings'[\s\S]{0,120}gateFeature\('loyalty' as Feature\)/.test(route))
    // accounting-1 (25 December 2026) added its actions after these; the route is read as it was before (scripts/_named-accounting-1.cjs).
    // ⚠️ RE-PINNED (reports-one-1, 29 December 2026): reports-one-1 added set_accountant_software after the loyalty actions in the three
    // lists — taken out here, as accounting-1's own lines are, so the check still reads the lists' loyalty-2 shape.
    // ⚠️ RE-PINNED (reports-one-2, 29 December 2026): reports-one-2's summary_pdf_link lines likewise (scripts/_reports-one-2-keys.cjs).
    const routeL2 = require('./_named-accounting-1.cjs').asBefore('app/api/manage/route.ts', require('./_reports-one-1-keys.cjs').withoutRouteLists(require('./_reports-one-2-keys.cjs').withoutRouteLists(route)))
    t('staff and demo identities can\'t change it; both actions are on the tab\'s list', /'update_loyalty_settings',\n  \]\n  if \(staffBlockedActions/.test(routeL2) && /'update_loyalty_settings',\n  \]\n  if \(demoBlockedActions/.test(routeL2) && /'get_loyalty_settings', 'update_loyalty_settings',\n\]\)/.test(routeL2))
    t('Settings › Loyalty: a jump-bar entry and section, shown only while loyalty is available', /\{ id: 'loyalty', label: 'Loyalty' \}/.test(page) && /sec\.id !== 'loyalty' \|\| loyaltyShown/.test(page) && /<LoyaltySettings api=\{api\} showToast=\{showToast\} onAvailable=\{setLoyaltyShown\} \/>/.test(page))
    // ⚠️ RE-PINNED (stamps-colour-1): in colour — earned = the picture on white; to go = the same picture greyscale at 28% in a dashed circle
    t('the preview: earned = the picture on white; to go = the picture greyscale at 28% in a dashed circle', /faded=\{!on\}/.test(read('components/loyalty/StampCard.tsx')) && /grayscale\(1\) opacity\(0\.28\)/.test(read('components/loyalty/StampCard.tsx')) && /dashed/.test(read('components/loyalty/StampCard.tsx')))
    t('the landing page is untouched by loyalty-2', !/loyalty/i.test(read('components/public/landing/landing-page.tsx')))
  }

  // ══ 17 ══
  head('17 · the reward-ready email: words, the order\'s language, no links but the privacy footer, held 21:00–08:00')
  {
    const m = L.rewardReadyEmail({ locale: 'en-GB', truckName: 'Forno Test', reward: 'Free Margherita', expiresAt: '2027-06-25T12:00:00Z', timeZone: 'Europe/London' })
    t('subject "Your reward from Forno Test is ready"', m.subject === 'Your reward from Forno Test is ready', m.subject)
    t('body "You\'ve earned: Free Margherita. It\'s ready next time you order with this email." + "Use by 25 June 2027."', m.text.includes('You’ve earned: Free Margherita. It’s ready next time you order with this email.') && /Use by [^\n]*2027\./.test(m.text), m.text)
    const links = (m.html.match(/<a\s[^>]*href="([^"]+)"/g) || [])
    t('the only link is the privacy policy (Q2 = A)', links.length === 1 && /privacy/i.test(links[0]), links)
    const n = L.rewardReadyEmail({ locale: 'en-GB', truckName: 'Forno Test', reward: '£3 off', expiresAt: null, timeZone: 'Europe/London' })
    t('no expiry: the "Use by" line is left out', !/Use by/.test(n.text) && !/Use by/.test(n.html))
    // the job: a reward earned at 22:00 London is held to 08:00; one at noon goes now
    seq = 0
    const sent = []
    const db = world({ orders: [1, 2, 3].map(i => order('mail@example.com', i * 10)) })
    const night = Date.parse('2026-12-25T22:00:00Z')
    kit.setNow(iso(night))
    let r = await job(db, { now: () => new Date(night), send: async x => { sent.push(x); return { sent: true } } })
    const rw = rewardsOf(db, 'mail@example.com')[0]
    t('earned at 22:00 → due 08:00 next morning, nothing sent at night', r.rewards === 1 && sent.length === 0 && rw.notify_due_at === '2026-12-26T08:00:00.000Z', { r, due: rw?.notify_due_at })
    const morning = Date.parse('2026-12-26T08:05:00Z')
    kit.setNow(iso(morning))
    r = await job(db, { now: () => new Date(morning), send: async x => { sent.push(x); return { sent: true } } })
    t('08:05 → sent once, to the earning order\'s email, in its language (en-GB), marked sent', sent.length === 1 && sent[0].to === 'mail@example.com' && sent[0].locale === 'en-GB' && rw.notify_status === undefined ? true : rewardsOf(db, 'mail@example.com')[0].notify_status === 'sent', { sent, status: rewardsOf(db, 'mail@example.com')[0].notify_status })
    r = await job(db, { now: () => new Date(morning), send: async x => { sent.push(x); return { sent: true } } })
    t('never twice', sent.length === 1)
    kit.setNow(iso(NOW))
    t('the cron route passes the sender (rewardReadyEmail + sendRewardReadyEmail)', /isDemo: isDemoIdentifier, send \}/.test(read('app/api/cron/loyalty-stamps/route.ts')))
  }

  // ══ 18 ══
  head('18 · translations: every new string in all 54 used bases; the 5 unused bases untouched')
  {
    // ⚠️ RE-PINNED (loyalty-rewards-2, 29 December 2026): errorsManage.loyalty_reward_dish was removed on purpose (the brief's tidy-up —
    // nothing sent it after loyalty-rewards-1 removed the menu's delete block), so it is left out of the strings and the overrides checked here.
    // ⚠️ RE-PINNED (stamps-colour-1, 29 December 2026): the seven food icons' names, "More" and the logo fallback line were removed with the
    // food icons and the black mark (five choices now: Your logo · Your emoji · Star · Heart · Flame).
    const GONE = new Set(['errorsManage.loyalty_reward_dish', 'manageSettings.loyalty.moreIcons', 'manageSettings.loyalty.logoFallback',
      ...['pizza', 'burger', 'coffee', 'taco', 'icecream', 'noodles', 'cake'].map(k => `manageSettings.loyalty.icon.${k}`)])
    const src = Object.fromEntries(Object.entries(JSON.parse(read('docs/loyalty-2/strings-en.json'))).filter(([k]) => !GONE.has(k)))
    // ⚠️ RE-PINNED (loyalty-3, 26 December 2026): 15 of these keys were reworded by loyalty-3 ("loyalty card", "{dish} (loyalty reward)")
    // — their English, and so their placeholders, are now docs/loyalty-3/strings-en.json's, and loyalty-3 re-translated them (its own §8
    // holds them); the loyalty-2 regional words for those keys are superseded.
    const L3S = JSON.parse(read('docs/loyalty-3/strings-en.json'))
    const UNUSED = ['fil-PH', 'hi-IN', 'ta-LK', 'ur-PK', 'vi-VN']
    const BASES = JSON.parse(read('docs/loyalty-2/bases.json'))
    const get = (d, p) => p.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), d)
    const missing = []
    for (const L2 of BASES) { const d = JSON.parse(read(`messages/${L2}.json`)); for (const k of Object.keys(src)) if (typeof get(d, k) !== 'string') missing.push(`${L2}:${k}`) }
    t(`all ${Object.keys(src).length} new strings in every one of the ${BASES.length} used bases`, BASES.length === 54 && !missing.length, missing.slice(0, 12))
    const english = []
    for (const L2 of BASES.filter(b => !b.startsWith('en-'))) { const d = JSON.parse(read(`messages/${L2}.json`)); for (const k of ['manageSettings.loyalty.subtitle', 'order.loyalty.linked', 'emailLoyalty.body']) if (get(d, k) === src[k]) english.push(`${L2}:${k}`) }
    t('no base left in English on three sample sentences', !english.length, english)
    const unusedTouched = UNUSED.filter(u => { try { return /loyalty/.test(JSON.stringify(JSON.parse(read(`messages/${u}.json`)).order ?? {})) } catch { return false } })
    t('the five unused bases (fil-PH, hi-IN, ta-LK, ur-PK, vi-VN) carry none of them', !unusedTouched.length, unusedTouched)
    // every translation parses as ICU and uses exactly the English placeholders (a plural's own # aside)
    const { parse } = require(path.join(__dirname, '..', 'node_modules/@formatjs/icu-messageformat-parser'))
    const argsOf = (msg) => { const out = new Set(); const walk = (els) => { for (const e of els) { if (e.value !== undefined && e.type !== 0 && e.type !== 7) out.add(e.value); if (e.options) for (const o of Object.values(e.options)) walk(o.value); if (e.children) walk(e.children) } }; walk(parse(msg)); return [...out].sort().join(',') }
    const badArgs = []
    const regional = JSON.parse(read('docs/loyalty-2/regional-overrides.json'))
    const files = [...BASES, ...Object.keys(regional).flatMap(r => { const [lang, ...rest] = r.split('-'); return rest.join('-').split('/').map(c => `${lang}-${c}`) })]
    for (const L2 of files) { const d = JSON.parse(read(`messages/${L2}.json`)); for (const k of Object.keys(src)) { const v = get(d, k); if (typeof v !== 'string') continue
      try { const en = L3S[k] ?? src[k]; if (argsOf(v) !== argsOf(en)) badArgs.push(`${L2}:${k} {${argsOf(v)}} ≠ {${argsOf(en)}}`) } catch (e) { badArgs.push(`${L2}:${k} does not parse`) } } }
    t('every translation (bases and regional files) parses and uses exactly the English placeholders', !badArgs.length, badArgs.slice(0, 12))
    // the regional overrides recorded in docs/loyalty-2/regional-overrides.json are the words in messages/<regional>.json
    const regMiss = []
    for (const [r, keys] of Object.entries(regional)) { const [lang, ...rest] = r.split('-'); for (const c of rest.join('-').split('/')) { const d = JSON.parse(read(`messages/${lang}-${c}.json`)); for (const [k, v] of Object.entries(keys)) if (!(k in L3S) && !GONE.has(k) && get(d, k) !== v) regMiss.push(`${lang}-${c}:${k}`) } }
    t(`the regional overrides are in place (${Object.keys(regional).join(', ')})`, !regMiss.length, regMiss.slice(0, 12))
  }

  console.log(`\nloyalty-2: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
