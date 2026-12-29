#!/usr/bin/env node
// scripts/loyalty-rewards-2.cjs — loyalty-rewards-2 (29 December 2026, docs/loyalty-rewards-2-report.md). Logic only: no browser and no
// real database (an in-memory one), a made-up GB truck ("Pizza Kitchen", id test-truck — never a live truck's rows).
//   A · A FILLED CARD ALWAYS EARNS ITS REWARD (§3.7): the terms a stamp copies when nothing it covers is on the menu (the last known
//       highest price, else the cap, else no price at all), through the store and the stamping job; migration 20261196's text; the SQL
//       wrappers' rule (scripts/_loyalty-3-rpc.cjs mirrors them — the real ones were proved by 20261196's own rolled-back self-check).
//   B · MONEY OFF AT THE TRUCK: + Add order's walk-up through the REAL route (app/api/dashboard/action, action 'manual'): a money-off reward
//       and the money-off fallback, worked out on the server, never more than the food, one reward per order, the marker stored, the reward
//       redeemed; an empty basket refused; the offline replay (kept, capped, nothing redeemed); the edit keeps it; the accounting summary,
//       Reports › Sales' figures and the kitchen ticket read it as they read an online money-off order.
//   C · THE TIDY-UP: openRewardsForItem and errorsManage.loyalty_reward_dish gone.
//   node scripts/loyalty-rewards-2.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'loyalty-rewards-2' })
const { makeFakePg } = require('./_fake-pg.cjs')
const SEEDS = require('./_country-settings-gb.cjs')
const L3 = require('./_loyalty-3-rpc.cjs')
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const J = JSON.stringify

let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  🔴 ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : J(detail)).slice(0, 900)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const snake = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/[A-Z]/g, c => '_' + c.toLowerCase()), v]))
const addMonths = (at, m) => { const d = new Date(at); d.setUTCMonth(d.getUTCMonth() + m); return d.toISOString() }

// ── the in-memory database: makeFakePg's tables, plus the loyalty functions as the migrations define them ──────────────────────
const NOW = '2026-10-09T11:00:00.000Z'
const live30 = (r, now) => r.claimed_at && Date.parse(r.claimed_at) > Date.parse(now) - 30 * 60_000
const expiryAt = (now, e) => e === '3m' ? addMonths(now, 3) : e === '6m' ? addMonths(now, 6) : e === '12m' ? addMonths(now, 12) : null
function loyaltyRpc(T) {
  let n = 7000
  const id = () => U(++n)
  for (const k of ['loyalty_cards', 'loyalty_stamps', 'loyalty_rewards', 'truck_loyalty_settings', 'loyalty_card_keys', 'loyalty_card_events']) T[k] ??= []
  const RPC = {
    // 20261186's claim / release / redeem (scripts/loyalty-2.cjs mirrors them the same way)
    loyalty_claim_reward(a) {
      const r = T.loyalty_rewards.find(x => x.id === a.p_reward_id)
      if (!r) return 'not_found'
      if (r.redeemed_at) return 'already_redeemed'
      if (r.voided_at) return 'voided'
      if (r.expires_at && Date.parse(r.expires_at) <= Date.parse(a.p_now)) return 'expired'
      if (live30(r, a.p_now) && r.claim_ref !== a.p_ref) return 'claimed_elsewhere'
      Object.assign(r, { claimed_at: a.p_now, claim_ref: a.p_ref }); return 'claimed'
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
      if (!T.orders.some(o => o.order_key === a.p_order_key && o.truck_id === r.truck_id)) return 'wrong_order'
      if (T.loyalty_rewards.some(x => x.redeemed_order_key === a.p_order_key)) return 'order_used'
      Object.assign(r, { redeemed_at: a.p_now, redeemed_order_key: a.p_order_key, claimed_at: null, claim_ref: null }); return 'redeemed'
    },
  }
  L3.add(RPC, T, id, expiryAt, () => false)
  return RPC
}

// ── the truck, its menu, a customer's card ────────────────────────────────────────────────────────────────────────────────────
const GB = snake(SEEDS.gbFromSeed())
const TRUCK = { id: 'test-truck', slug: 'test-kitchen', name: 'Pizza Kitchen', active: true, plan: 'pro', country: 'GB', currency: 'GBP', timezone: 'Europe/London',
  auto_accept: true, operator_id: 'op-test', time_selection_enabled: true, contact_email: 'kitchen@example.test', dashboard_token: 'tok-test', dashboard_pin: null, takes_cash: true,
  allow_customer_cancellation: true, cancellation_cutoff_mins: 30 }
const PIZZAS = U(1), DRINKS = U(2), DESSERTS = U(3)
const MENU = () => [
  { id: U(11), truck_id: 'test-truck', name: 'Margherita', price: 9.5, category_id: PIZZAS, category: 'Pizzas', available: true, is_active: true, is_available: true },
  { id: U(12), truck_id: 'test-truck', name: 'Pepperoni', price: 10.75, category_id: PIZZAS, category: 'Pizzas', available: true, is_active: true, is_available: true },
  { id: U(21), truck_id: 'test-truck', name: 'Lemonade', price: 2.4, category_id: DRINKS, category: 'Drinks', available: true, is_active: true, is_available: true },
]
const CARD = U(500), REWARD = U(600), EMAIL = 'ann@example.test'
function tables(over = {}) {
  return {
    trucks: [{ ...TRUCK }], country_settings: [GB], operators: [{ id: 'op-test' }],
    menu_items_db: over.menu ?? MENU(),
    menu_categories: [{ id: PIZZAS, truck_id: 'test-truck', name: 'Pizzas' }, { id: DRINKS, truck_id: 'test-truck', name: 'Drinks' }, { id: DESSERTS, truck_id: 'test-truck', name: 'Desserts' }],
    modifier_groups: [], modifier_options: [], item_modifier_groups: [], bundles_db: [],
    truck_events: [{ id: 'ev1', truck_id: 'test-truck', event_date: '2026-10-09', status: 'confirmed', start_time: '11:00', end_time: '20:00', venue_name: 'The Green', town: 'Testville', postcode: 'AB1 2CD', van_id: null }],
    discount_codes_db: [], orders: (over.orders || []).map(o => JSON.parse(J(o))), order_drafts: [], order_payments: [], booking_locks: [], action_audit_log: [],
    collection_times: [], truck_vans: [], platform_switches: [{ id: true, loyalty_enabled: false }],
    truck_loyalty_settings: over.settings ?? [], loyalty_cards: [], loyalty_card_keys: [], loyalty_rewards: [], loyalty_stamps: [], loyalty_card_events: [],
    ...require('./_lp1c-fixtures.cjs').planTables(),
  }
}
/** A customer's card holding one ready reward (`more` = its terms). */
function withReward(seed, key, more) {
  seed.loyalty_cards.push({ id: CARD, truck_id: 'test-truck', customer_key: key, stamps: 0, lifetime_stamps: 8, target: 8 })
  seed.loyalty_card_keys.push({ id: U(501), card_id: CARD, truck_id: 'test-truck', kind: 'email', key_hash: key })
  seed.loyalty_rewards.push({ id: REWARD, card_id: CARD, truck_id: 'test-truck', earned_at: '2026-10-01T10:00:00.000Z', expires_at: '2027-10-01T10:00:00.000Z', redeemed_at: null, redeemed_order_key: null,
    voided_at: null, claimed_at: null, claim_ref: null, reward_type: 'amount_off', reward_menu_item_id: null, reward_item_name: null, reward_amount_minor: 300, reward_value_minor: null,
    reward_label: '£3 off', reward_category_ids: null, reward_item_ids: null, reward_cap_minor: null, ...more })
  return seed
}

// ── the route bundle (france-notes-1's way: the database at use time, the senders recorded) ──────────────────────────────────────
const STUBS = {
  '@/lib/apns': 'export async function sendOrderPendingPush() {}\nexport function normaliseApnsKey(k) { return k }',
  '@/lib/fcm': 'export async function sendOrderPendingPush() {}',
  '@/lib/payments/authorize': "export async function authorizeDraft() { return { ok: true, clientSecret: 'cs_harness', stripeAccount: 'acct_harness' } }\nexport async function cancelAuthorization() { return { ok: true } }\nexport async function stripeAccountForTruck() { return 'acct_harness' }",
  '@/lib/payments/capture': 'export async function captureOnConfirmation() { return { ok: true, outcome: "nothing_to_capture" } }',
}
const PATCHES = [
  { file: 'lib/email.ts', from: 'export async function sendConfirmationEmail(params: {', to: 'export async function sendConfirmationEmail(params: any) { return true }\nasync function __realSendConfirmationEmail(params: {' },
  { file: 'lib/audit/actor.ts', from: 'const supabaseAuth = await createSupabaseServerClient()', to: 'const supabaseAuth = { auth: { getUser: async () => ({ data: { user: null } }) } }' },
]
const DB_STUB = "export const supabase = new Proxy({}, { get(_, k) { const db = globalThis.__harnessDb; if (db) return db[k]; throw new Error('no database in this harness') } })"
const DBLIB_STUB = "const lazy = new Proxy({}, { get(_, k) { const db = globalThis.__harnessDb; if (db) return db[k]; throw new Error('no database in this harness') } })\nmodule.exports = Object.create(new Proxy({}, { get: (_, k) => (typeof k === 'symbol' ? undefined : () => lazy) }))"
const NAV = "export const useRouter = () => ({ push(){}, replace(){}, refresh(){}, back(){}, prefetch(){} })\nexport const usePathname = () => '/'\nexport const useSearchParams = () => new URLSearchParams('')\nexport const useParams = () => ({})\nexport const notFound = () => { throw new Error('notFound') }\nexport const redirect = () => { throw new Error('redirect') }"
const HEADERS = "export async function cookies() { return { get() { return undefined }, getAll() { return [] }, set() {} } }\nexport async function headers() { return new Map() }"
async function bundle(tag, entry) {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const applied = new Set()
  const res = await esbuild.build({
    stdin: { contents: entry, resolveDir: REPO, loader: 'tsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', target: 'node20',
    logLevel: 'silent', alias: { '@': REPO }, loader: { '.css': 'empty', '.svg': 'text', '.png': 'empty', '.jpg': 'empty' },
    external: ['react', 'react-dom', 'react/jsx-runtime', 'next', 'next/server', 'puppeteer-core', '@sparticuz/chromium', 'sharp'],
    // development: the loyalty dev preview is on for a request on localhost (lib/loyalty/gate.ts devPreviewOn), as on Dominic's laptop
    define: { 'process.env.NODE_ENV': '"development"', 'process.env.NEXT_PUBLIC_PRICING_PUBLISHED': '"true"' },
    plugins: [{ name: 'lr2-stubs', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'server-only', namespace: 'lr2' }))
      b.onResolve({ filter: /(^@\/|\/)lib\/supabase(\.ts)?$/ }, () => ({ path: 'db', namespace: 'lr2' }))
      b.onResolve({ filter: /^@supabase\/supabase-js$/ }, () => ({ path: 'dblib', namespace: 'lr2' }))
      b.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: 'nav', namespace: 'lr2' }))
      b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'headers', namespace: 'lr2' }))
      for (const name of Object.keys(STUBS)) b.onResolve({ filter: new RegExp('^' + esc(name) + '$') }, () => ({ path: 'custom:' + name, namespace: 'lr2' }))
      b.onLoad({ filter: /.*/, namespace: 'lr2' }, a => ({ loader: 'js', contents: a.path.startsWith('custom:') ? STUBS[a.path.slice(7)]
        : a.path === 'db' ? DB_STUB : a.path === 'dblib' ? DBLIB_STUB : a.path === 'nav' ? NAV : a.path === 'headers' ? HEADERS : '' }))
      for (const rel of [...new Set(PATCHES.map(p => p.file))]) {
        b.onLoad({ filter: new RegExp(esc(rel.replace(/\.tsx?$/, '')) + '\\.tsx?$') }, a => {
          let src = fs.readFileSync(a.path, 'utf8')
          for (const p of PATCHES) if (p.file === rel && src.includes(p.from)) { src = src.replace(p.from, p.to); applied.add(p) }
          return { contents: src, loader: a.path.endsWith('x') ? 'tsx' : 'ts' }
        })
      }
    } }],
  })
  for (const p of PATCHES) if (entry.includes('route') && !applied.has(p)) throw new Error(`[loyalty-rewards-2] a patch did not apply: ${p.file}`)
  const dir = path.join(REPO, 'node_modules/.cache/loyalty-rewards-2'); fs.mkdirSync(dir, { recursive: true })
  const out = path.join(dir, `${tag}.cjs`)
  fs.writeFileSync(out, res.outputFiles[0].text)
  process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:9'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'harness-anon'
  process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:9'
  return kit.quiet(() => require(out))
}
const { NextRequest } = require(path.join(REPO, 'node_modules/next/server'))
const post = body => new NextRequest('http://localhost/api/dashboard/action', { method: 'POST', body: J(body), headers: { 'content-type': 'application/json' } })
const json = async res => ({ status: res.status, body: await res.json() })
async function run(O, fn, seed) {
  const db = makeFakePg(seed, { keys: { orders: [['order_key'], ['event_id', 'id']], order_drafts: [['order_key']], production_slot_usage: [['truck_id', 'event_id', 'production_slot']] },
    defaults: { orders: { currency: 'GBP', country: 'GB' } } })
  const RPC = loyaltyRpc(db.tables)
  let counter = 40
  const rpc = async (name, args) => {
    if (/increment_(event_)?order_counter/.test(name)) return { data: ++counter, error: null }
    if (RPC[name]) { try { return { data: RPC[name](args), error: null } } catch (e) { return { data: null, error: { message: e.message } } } }
    return { data: null, error: null }
  }
  globalThis.__harnessDb = { ...db, rpc, auth: { getUser: async () => ({ data: { user: null }, error: null }) } }
  const warns = []
  try {
    O.clearCountrySettingsCache(); O.resetLoyaltySwitchCache()
    const out = await kit.quietAsync(async () => {
      const prev = console.warn
      console.warn = (...a) => { warns.push(a.join(' ')) }   // the route's log lines (kit.quietAsync silences the console itself)
      try { return await fn(db) } finally { console.warn = prev }
    })
    return { out, db, warns }
  } finally { delete globalThis.__harnessDb }
}
const ITEMS = [{ name: 'Pepperoni', quantity: 1, unit_price: 0.01, modifiers: [] }, { name: 'Lemonade', quantity: 1, unit_price: 0.01, modifiers: [] }]   // the browser's prices are ignored
const WALK = (key, more = {}, items = ITEMS) => ({ token: 'tok-test', action: 'manual', manualOrder: { customerName: 'Ann', customerEmail: EMAIL, slot: '13:00', event_date: '2026-10-09', event_id: 'ev1',
  order_key: key, provisional_id: null, items: items.map(i => ({ ...i })), deals: [], loyaltyReward: { use: true }, ...more } })

;(async () => {
  kit.setNow(NOW); kit.setDeviceTz('Europe/London')

  // ══ C (first: plain reads) ══
  head('C · the tidy-up: openRewardsForItem and errorsManage.loyalty_reward_dish are gone')
  {
    const grepAll = (re, dirs) => dirs.flatMap(d => { const out = []; const walk = p => { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const f = path.join(p, e.name); if (e.isDirectory()) walk(f); else if (/\.(ts|tsx)$/.test(e.name) && re.test(fs.readFileSync(f, 'utf8'))) out.push(path.relative(REPO, f)) } }; walk(path.join(REPO, d)); return out })
    t('no code names openRewardsForItem (app, lib, components)', grepAll(/openRewardsForItem/, ['app', 'lib', 'components']).length === 0, grepAll(/openRewardsForItem/, ['app', 'lib', 'components']))
    const files = fs.readdirSync(path.join(REPO, 'messages')).filter(f => f.endsWith('.json'))
    const left = files.filter(f => 'loyalty_reward_dish' in (JSON.parse(read(`messages/${f}`)).errorsManage || {}))
    t(`errorsManage.loyalty_reward_dish removed from every language file (${files.length})`, left.length === 0, left)
    t('…and no code sends it', grepAll(/'loyalty_reward_dish'/, ['app', 'lib', 'components']).length === 0)
  }

  // ══ A1 — the migration ══
  head('A1 · migration 20261196 (run 29 December 2026): additive, guarded, a self-check that always rolls back')
  {
    const sql = read('supabase/migrations/20261196_loyalty_rewards_2.sql')
    const code = sql.replace(/--[^\n]*/g, '')
    t('one new column (if not exists) with a 0…100,000,000 check; no table dropped, no row of a core table changed', /add column if not exists reward_last_value_minor integer/.test(code) && /between 0 and 100000000/.test(code) && !/drop table|drop column/i.test(code) && !/\b(update|delete\s+from)\s+(public\.)?(trucks|orders|menu_items_db|plans)\b/i.test(code.replace(/do \$selfcheck\$[\s\S]*\$selfcheck\$;/, '')))
    t('platform_switches is not touched (loyalty stays off everywhere)', !/platform_switches/.test(code))
    t('the two new wrappers: security invoker, revoked from public / anon / authenticated, calling _4 / _2', ['loyalty_apply_stamp_5', 'loyalty_manual_stamp_3'].every(f => new RegExp(`create or replace function public\\.${f}\\(`).test(code) && new RegExp(`revoke all on function public\\.${f}\\(`).test(code))
      && /from public\.loyalty_apply_stamp_4\(/.test(code) && /from public\.loyalty_manual_stamp_2\(/.test(code) && (code.match(/security invoker/g) || []).length >= 3)
    t('…a free item with no price passed in: the recorded last price, else the cap', (code.match(/if p_reward_type = 'free_item' and v is null then[\s\S]*?reward_last_value_minor into v[\s\S]*?v := coalesce\(v, p_reward_cap\);/g) || []).length === 2)
    t('the menu trigger never fails a menu write (exception when others → a warning) and only re-reads the truck\'s settings', /create trigger loyalty_menu_last_value after insert or delete or update of price, category_id, is_active, is_available, truck_id on public\.menu_items_db/.test(code) && /exception when others then\s+raise warning 'loyalty_menu_last_value/.test(code))
    t('the settings trigger keeps the last price for the same choice and clears it for a new one', /keep the last known price/.test(sql) && /no price known for it yet/.test(sql))
    t('the trigger functions are security definer with a fixed search_path (they write settings whoever edits the menu)', (code.match(/security definer set search_path = public, pg_temp/g) || []).length === 2)
    t('the helper mirrors trucksFor: orderable dishes first, else hidden; LEAST guarded against "nothing" (null stays null)', /max\(price\) filter \(where visible\), max\(price\)/.test(code) && /case when x is null then null else least\(100000000, x\)/.test(code) && /till_minor_digits/.test(code))
    t('the self-check: test-truck only, rolled back, covers an emptied category, the cap and no price at all', /t constant text := 'test-truck'/.test(code) && /LOYALTY_REWARDS2_SELFCHECK_OK/.test(code) && /after emptying/.test(code) && /reward reward_value_minor = 600|reward_value_minor = 600/.test(code) && /reward_value_minor is null/.test(code))
    t('the store and the panel stamp through the new wrappers', /'loyalty_apply_stamp_5'/.test(read('lib/loyalty/store.ts')) && /'loyalty_manual_stamp_3'/.test(read('lib/loyalty/panel.ts')))
  }

  // ══ A2 — the store's terms and the job ══
  const B = await bundle('lr2-route', [
    "export { POST as ActionPOST } from '@/app/api/dashboard/action/route'",
    "export { clearCountrySettingsCache } from '@/lib/country-settings'",
    "export { resetLoyaltySwitchCache } from '@/lib/loyalty/gate'",
    "export { supabaseLoyaltyStore, lastKnownValue } from '@/lib/loyalty/store'",
    "export { runLoyaltyStamps } from '@/lib/loyalty/run'",
    "export { offerFor } from '@/lib/loyalty/offer'",
    "export { keysOf } from '@/lib/loyalty/keys'",
    "export { orderShare } from '@/lib/accounting/model'",
    "export { buildTicketLines } from '@/lib/printing/ticket'",
    "export { mapOrderToTicket } from '@/lib/printing/mapOrderToTicket'",
    "import '@/lib/i18n/catalog/ticket'",
  ].join('\n'))
  const KEY = B.keysOf('test-truck', EMAIL, null, 'GB').emailKey
  const SET = more => ({ truck_id: 'test-truck', enabled: true, enabled_at: '2026-10-01T09:00:00.000Z', stamps_required: 2, reward_type: 'free_item', reward_menu_item_id: null,
    reward_amount_minor: null, reward_category_ids: [DESSERTS], reward_item_ids: [], reward_cap_minor: null, reward_label: 'A free dessert', reward_expires_days: null, reward_expiry: '12m',
    stamp_style: null, reward_last_value_minor: null, ...more })
  head('A2 · the terms a stamp copies: what it covers on the menu, else the last known price, else the cap, else no price')
  {
    const termsWith = async (settings, menu) => (await run(B, async () => B.supabaseLoyaltyStore(globalThis.__harnessDb).loyaltyTruck('test-truck'), tables({ settings: [settings], menu }))).out?.terms
    let tm = await termsWith(SET({ reward_category_ids: [PIZZAS] }), MENU())
    t('something it covers is on the menu: the highest price of it (Pepperoni £10.75) — as before', tm?.type === 'free_item' && tm.valueMinor === 1075, tm)
    tm = await termsWith(SET({ reward_last_value_minor: 650 }), MENU())
    t('the category is EMPTY: still a free item (was: no terms, so no reward), copying the last known price (£6.50)', tm?.type === 'free_item' && tm.valueMinor === 650 && J(tm.categoryIds) === J([DESSERTS]) && tm.label === 'A free dessert', tm)
    tm = await termsWith(SET({ reward_cap_minor: 500 }), MENU())
    t('…never a price known: the cap (£5)', tm?.type === 'free_item' && tm.valueMinor === 500 && tm.capMinor === 500, tm)
    tm = await termsWith(SET({ reward_last_value_minor: 650, reward_cap_minor: 500 }), MENU())
    t('…a known price AND a cap: the known price is copied (£6.50; the cap still limits what comes off when it is used)', tm?.valueMinor === 650 && tm.capMinor === 500, tm)
    tm = await termsWith(SET({}), MENU())
    t('…no price ever and no cap: still a free item, with NO price (never an invented amount)', tm?.type === 'free_item' && tm.valueMinor === null, tm)
    const hidden = MENU().concat([{ id: U(31), truck_id: 'test-truck', name: 'Tiramisu', price: 5.25, category_id: DESSERTS, is_active: true, is_available: false }])
    tm = await termsWith(SET({ reward_last_value_minor: 650 }), hidden)
    t('only a hidden dessert on the menu: its own price (£5.25) — as before', tm?.valueMinor === 525, tm)
    t('lastKnownValue: last → cap → null (a price of £0 is a price)', B.lastKnownValue({ rewardLastValueMinor: 0, rewardCapMinor: 500 }) === 0 && B.lastKnownValue({ rewardLastValueMinor: null, rewardCapMinor: 500 }) === 500 && B.lastKnownValue({ rewardLastValueMinor: null, rewardCapMinor: null }) === null)
  }
  head('A3 · the stamping job fills a card while the category is empty: the reward is earned; what it offers')
  {
    const ord = (n, at) => ({ order_key: U(800 + n), id: String(n), truck_id: 'test-truck', status: 'collected', collected_at: at, customer_email: EMAIL, customer_phone: null, total: 9.5,
      payment_status: 'paid', event_id: `ev${n}`, order_type: 'collection', delivery_due_at: null, created_at: at })
    const job = async settings => run(B, async db => {
      const r = await B.runLoyaltyStamps(B.supabaseLoyaltyStore(globalThis.__harnessDb), { now: () => new Date('2026-10-09T12:00:00.000Z'), isDemo: () => false })
      return { r, rewards: db.tables.loyalty_rewards.map(x => ({ ...x })) }
    }, { ...tables({ settings: [settings], orders: [ord(1, '2026-10-08T12:00:00.000Z'), ord(2, '2026-10-09T10:00:00.000Z')] }), platform_switches: [{ id: true, loyalty_enabled: true }] })
    let x = await job(SET({ reward_last_value_minor: 650 }))
    const rw = x.out.rewards[0]
    t(`two collected orders, no dessert on the menu: two stamps and ONE reward earned (${J(x.out.r && { stamped: x.out.r.stamped, rewards: x.out.r.rewards })})`, x.out.r.stamped === 2 && x.out.r.rewards === 1 && x.out.rewards.length === 1, x.out.r)
    t('…a free item copying the last known price (£6.50), the categories and the words', rw?.reward_type === 'free_item' && rw.reward_value_minor === 650 && J(rw.reward_category_ids) === J([DESSERTS]) && rw.reward_label === 'A free dessert', rw)
    const terms = { type: 'free_item', menuItemId: null, itemName: null, amountMinor: null, valueMinor: rw?.reward_value_minor ?? null, label: 'A free dessert', categoryIds: [DESSERTS], itemIds: [], capMinor: null }
    const dishes = MENU().map(m => ({ id: m.id, name: m.name, categoryId: m.category_id, priceMinor: Math.round(m.price * 100), visible: true }))
    let o = B.offerFor(terms, dishes)
    t('…used while nothing it covers is on the menu: it starts out as the money-off fallback (£6.50 off)', o?.type === 'amount_off' && o.fallback && o.amountMinor === 650, o)
    o = B.offerFor(terms, dishes.concat([{ id: U(32), name: 'Brownie', categoryId: DESSERTS, priceMinor: 450, visible: true }]))
    t('…a dessert back on the menu: a free item again (Brownie)', o?.type === 'free_item' && J(o.covered) === J(['Brownie']), o)
    x = await job(SET({ reward_cap_minor: 500 }))
    t('never a price, a cap of £5: earned, copying the cap', x.out.rewards[0]?.reward_value_minor === 500 && x.out.rewards[0]?.reward_type === 'free_item', x.out.rewards[0])
    x = await job(SET({}))
    const none = x.out.rewards[0]
    t('never a price, no cap: STILL earned (was: nothing), with no price', x.out.r.rewards === 1 && none?.reward_type === 'free_item' && none.reward_value_minor === null, x.out.r)
    const t0 = { ...terms, valueMinor: null }
    t('…the safest outcome: no money off while nothing it covers is on the menu (no invented amount); a free item once one is back',
      B.offerFor(t0, dishes) === null && B.offerFor(t0, dishes.concat([{ id: U(32), name: 'Brownie', categoryId: DESSERTS, priceMinor: 450, visible: true }]))?.type === 'free_item')
    // the SQL wrappers' rule, as the mirror applies it (an older app build passing no price): the settings row's price, else the cap
    const rpcDb = { truck_loyalty_settings: [{ truck_id: 'test-truck', reward_last_value_minor: 700 }], orders: [{ order_key: U(901), truck_id: 'test-truck' }, { order_key: U(902), truck_id: 'test-truck' }] }
    const R = loyaltyRpc(rpcDb)
    const call = (o2, cap) => R.loyalty_apply_stamp_5({ p_truck_id: 'test-truck', p_email_key: 'e'.repeat(64), p_phone_key: null, p_order_key: o2, p_visit_key: `e:v${o2.slice(-1)}`, p_stamped_at: NOW, p_stamps_required: 2, p_expiry: '12m',
      p_reward_type: 'free_item', p_reward_item: null, p_reward_item_name: null, p_reward_amount: null, p_reward_value: null, p_reward_label: 'A free dessert', p_reward_categories: [DESSERTS], p_reward_items: [], p_reward_cap: cap, p_notify_due: null, p_now: NOW })
    call(U(901), 400); const got = call(U(902), 400)[0]
    t('loyalty_apply_stamp_5 (mirror): no price passed in → the recorded £7.00, not the cap', rpcDb.loyalty_rewards.find(r => r.id === got.out_reward_id)?.reward_value_minor === 700)
  }

  // ══ B — the walk-up through the real route ══
  head('B1 · + Add order: a money-off reward, worked out on the server, recorded like a money-off reward online')
  const KEYA = U(901).replace(/^0/, 'a'), KEYB = U(902).replace(/^0/, 'b')
  let rowB1 = null
  {
    const seed = withReward(tables(), KEY, {})
    const r = await run(B, async db => ({ a: await json(await B.ActionPOST(post(WALK(KEYA)))), db }), seed)
    const row = r.db.tables.orders.find(o => o.order_key === KEYA)
    rowB1 = row
    const rw = r.db.tables.loyalty_rewards.find(x => x.id === REWARD)
    t(`placed (${r.out.a.status}): Pepperoni £10.75 + Lemonade £2.40 = £13.15, £3 off → £10.15 (the browser's 1p prices ignored)`, r.out.a.status === 200 && row?.subtotal === 13.15 && row.discount_amt === 3 && row.total === 10.15 && row.total_minor === 1015, row && { subtotal: row.subtotal, discount_amt: row.discount_amt, total: row.total, body: r.out.a.body })
    t('…the marker stored as online: discount_code LOYALTY:<reward>:dash-<order key>', row?.discount_code === `LOYALTY:${REWARD}:dash-${KEYA}`, row?.discount_code)
    t('…the reward redeemed against THIS order (one reward per order); no line marked free', rw?.redeemed_order_key === KEYA && !!rw.redeemed_at && (row?.items || []).every(i => i.loyalty !== true), rw)
    // a second walk-up for the same customer: the reward is gone
    const r2 = await run(B, async () => ({ a: await json(await B.ActionPOST(post(WALK(KEYA)))), b: await json(await B.ActionPOST(post(WALK(KEYB)))) }), seed)
    t(`…asked for again on another order: refused (${r2.out.b.status} loyalty_reward_unavailable)`, r2.out.b.status === 409 && r2.out.b.body.code === 'loyalty_reward_unavailable', r2.out.b)
  }
  head('B2 · never more than the food')
  {
    const seed = withReward(tables(), KEY, { reward_amount_minor: 2000, reward_label: '£20 off' })
    const r = await run(B, async () => json(await B.ActionPOST(post(WALK(KEYA, {}, [{ name: 'Lemonade', quantity: 1, unit_price: 2.4, modifiers: [] }])))), seed)
    const row = r.db.tables.orders.find(o => o.order_key === KEYA)
    t(`£20 off a £2.40 Lemonade (${r.out.status}): £2.40 off, total £0.00 — never below nothing`, r.out.status === 200 && row?.discount_amt === 2.4 && row.total === 0 && row.total_minor === 0, row && { discount_amt: row.discount_amt, total: row.total })
    const e = await run(B, async () => json(await B.ActionPOST(post(WALK(KEYA, {}, [])))), withReward(tables(), KEY, {}))
    t(`an empty basket with a money-off reward (${e.out.status}): refused, the reward not claimed or used`, e.out.status === 409 && e.out.body.code === 'loyalty_reward_unavailable' && !e.db.tables.loyalty_rewards[0].claim_ref && !e.db.tables.loyalty_rewards[0].redeemed_at && !e.db.tables.orders.length, { out: e.out, rw: e.db.tables.loyalty_rewards[0] })
  }
  head('B3 · the money-off fallback: a free item with nothing it covers on the menu')
  {
    const seed = withReward(tables(), KEY, { reward_type: 'free_item', reward_amount_minor: null, reward_value_minor: 650, reward_label: 'A free dessert', reward_category_ids: [DESSERTS], reward_item_ids: [] })
    const r = await run(B, async () => json(await B.ActionPOST(post(WALK(KEYA)))), seed)
    const row = r.db.tables.orders.find(o => o.order_key === KEYA)
    t(`no dessert on the menu (${r.out.status}): £6.50 off (the price it copied) → £6.65, marker stored, reward redeemed`, r.out.status === 200 && row?.discount_amt === 6.5 && row.total === 6.65 && row.discount_code === `LOYALTY:${REWARD}:dash-${KEYA}` && r.db.tables.loyalty_rewards[0].redeemed_order_key === KEYA, row && { d: row.discount_amt, t: row.total, c: row.discount_code })
    const c = await run(B, async () => json(await B.ActionPOST(post(WALK(KEYA)))), withReward(tables(), KEY, { reward_type: 'free_item', reward_amount_minor: null, reward_value_minor: 650, reward_label: 'A free dessert', reward_category_ids: [DESSERTS], reward_item_ids: [], reward_cap_minor: 400 }))
    t('…with a £4 cap: £4 off', c.db.tables.orders[0]?.discount_amt === 4 && c.db.tables.orders[0]?.total === 9.15, c.db.tables.orders[0] && { d: c.db.tables.orders[0].discount_amt, t: c.db.tables.orders[0].total })
    const f = await run(B, async () => json(await B.ActionPOST(post(WALK(KEYA, {}, [{ name: 'Pepperoni', quantity: 1, unit_price: 1, modifiers: [] }])))),
      withReward(tables({ menu: MENU().concat([{ id: U(32), truck_id: 'test-truck', name: 'Brownie', price: 4.5, category_id: DESSERTS, is_active: true, is_available: true }]) }), KEY,
        { reward_type: 'free_item', reward_amount_minor: null, reward_value_minor: 650, reward_label: 'A free dessert', reward_category_ids: [DESSERTS], reward_item_ids: [] }))
    t(`a dessert IS on the menu but not in the basket (${f.out.status}): still a free item — refused here, as before (no money off instead)`, f.out.status === 409 && !f.db.tables.orders.length && !f.db.tables.loyalty_rewards[0].redeemed_at, f.out)
  }
  head('B4 · the offline replay (consistent with loyalty-3\'s free-unit rule)')
  {
    const gone = withReward(tables(), KEY, { redeemed_at: '2026-10-09T10:30:00.000Z', redeemed_order_key: U(999) })
    const live = await run(B, async () => json(await B.ActionPOST(post(WALK(KEYA, { loyaltyReward: { use: true, amountMinor: 300 } })))), gone)
    t(`a LIVE order whose reward was already used elsewhere (${live.out.status}): refused`, live.out.status === 409 && live.out.body.code === 'loyalty_reward_unavailable')
    const rp = await run(B, async () => json(await B.ActionPOST(post({ ...WALK(KEYA, { loyaltyReward: { use: true, amountMinor: 300 } }), placed_offline: true }))), withReward(tables(), KEY, { redeemed_at: '2026-10-09T10:30:00.000Z', redeemed_order_key: U(999) }))
    const row = rp.db.tables.orders.find(o => o.order_key === KEYA)
    t(`…the same order replayed from the offline queue (${rp.out.status}): the money already taken off is kept (£3), marked LOYALTY:offline:…, nothing redeemed, logged`,
      rp.out.status === 200 && row?.discount_amt === 3 && row.total === 10.15 && row.discount_code === `LOYALTY:offline:dash-${KEYA}` && rp.db.tables.loyalty_rewards[0].redeemed_order_key === U(999) && rp.warns.some(w => /the money off kept/.test(w)), { row: row && { d: row.discount_amt, c: row.discount_code }, warns: rp.warns })
    const big = await run(B, async () => json(await B.ActionPOST(post({ ...WALK(KEYA, { loyaltyReward: { use: true, amountMinor: 5000 } }, [{ name: 'Lemonade', quantity: 1, unit_price: 2.4, modifiers: [] }]), placed_offline: true }))), withReward(tables(), KEY, { voided_at: '2026-10-09T10:30:00.000Z' }))
    t('…a replayed amount above the food: never more than the food (£2.40, total £0)', big.db.tables.orders[0]?.discount_amt === 2.4 && big.db.tables.orders[0]?.total === 0, big.db.tables.orders[0] && { d: big.db.tables.orders[0].discount_amt })
    const ok = await run(B, async () => json(await B.ActionPOST(post({ ...WALK(KEYA, { loyaltyReward: { use: true, amountMinor: 300 } }), placed_offline: true }))), withReward(tables(), KEY, {}))
    t('…replayed while the reward is still there: used and redeemed as a live order', ok.db.tables.orders[0]?.discount_code === `LOYALTY:${REWARD}:dash-${KEYA}` && ok.db.tables.loyalty_rewards[0].redeemed_order_key === KEYA)
    const free = await run(B, async () => json(await B.ActionPOST(post({ ...WALK(KEYA, { loyaltyReward: { use: true, item: 'Pepperoni', savingMinor: 1075 } }), placed_offline: true }))), withReward(tables(), KEY, { voided_at: '2026-10-09T10:30:00.000Z' }))
    const fl = (free.db.tables.orders[0]?.items || []).find(i => i.loyalty === true)
    t('…the free-unit replay (loyalty-3) unchanged: the free Pepperoni kept, no discount_code', !!fl && fl.unit_price === 0 && free.db.tables.orders[0].discount_code === null, free.db.tables.orders[0]?.items)
    t('the offline marker never redeems anything (rewardOnOrder reads only a real reward id)', /if \(id && UUID\.test\(id\) && ref\)/.test(read('lib/loyalty/checkout.ts')))
  }
  head('B5 · the edit, the accounting summary, Reports › Sales and the kitchen ticket read it as an online money-off order')
  {
    // the edit keeps a LOYALTY marker's amount as a fixed discount (loyalty-2's rule; now also on a walk-up)
    const base = { ...rowB1, id: '41', status: 'confirmed', payment_status: 'unpaid', amount_paid: 0, created_at: NOW, van_id: null, customer_phone: null, order_type: 'collection', currency: 'GBP', country: 'GB' }
    const ed = await run(B, async () => json(await B.ActionPOST(post({ token: 'tok-test', action: 'edit', order_key: base.order_key, editedOrder: { items: [{ name: 'Pepperoni', quantity: 2, unit_price: 10.75, modifiers: [] }, { name: 'Lemonade', quantity: 1, unit_price: 2.4, modifiers: [] }] } }))), tables({ orders: [base] }))
    const er = ed.db.tables.orders[0]
    t(`an edit to the walk-up (${ed.out.status}): the £3 stays off (2 × £10.75 + £2.40 − £3 = £20.90), the marker kept`, ed.out.status === 200 && er.discount_amt === 3 && er.total === 20.9 && er.discount_code === rowB1.discount_code, er && { d: er.discount_amt, t: er.total, c: er.discount_code, body: ed.out.body })
    // accounting: the same row shape online and at the truck → the same money-off figure
    const share = o => B.orderShare({ order: o, rule: { inclusive: true, rateMilli: 20000 }, timeZone: 'Europe/London', currency: 'GBP', payments: [] })
    const walkShare = share({ ...rowB1, status: 'collected', collected_at: NOW })
    const onlineShare = share({ ...rowB1, status: 'collected', collected_at: NOW, discount_code: `LOYALTY:${REWARD}:checkout-aaaa1` })
    t('the accounting summary: £3 money off (not a promo code), the food £10.15 — the same as the same order placed online', walkShare && walkShare.moneyOffMinor === 300 && walkShare.promoMinor === 0 && walkShare.grossMinor === 1015 && onlineShare && onlineShare.moneyOffMinor === walkShare.moneyOffMinor && onlineShare.grossMinor === walkShare.grossMinor, { walkShare, onlineShare })
    const offShare = share({ ...rowB1, status: 'collected', collected_at: NOW, discount_code: `LOYALTY:offline:dash-${KEYA}` })
    t('…an offline replay\'s money off counts as money off too', offShare?.moneyOffMinor === 300, offShare)
    const mg = read('app/api/manage/route.ts')
    t('Reports › Sales: reads the order\'s total and discount_amt (the same columns for a walk-up and an online order)', /ORDER_COLS = '[^']*total, discount_amt/.test(mg) && /discount: rows\.reduce\(\(s: number, o\) => s \+ \(Number\(o\.discount_amt\) \|\| 0\), 0\)/.test(mg))
    // the kitchen ticket: identical to the same order placed online (no reward line for money off on either; the total is the lower one)
    const tix = o => B.buildTicketLines(B.mapOrderToTicket({ order: o, truck: { ...TRUCK, money: { currency: 'GBP', locale: 'en-GB' } }, event: null, ledgerRows: [], printedLabel: '12:00' }), { paper_width: 80 }).map(l => l.text ?? '').join('\n')
    // (in this bundle a message WITH values reads as its key — the render kit's known limit — so the two are compared as built)
    const a = kit.quiet(() => tix(rowB1)), b = kit.quiet(() => tix({ ...rowB1, discount_code: `LOYALTY:${REWARD}:checkout-aaaa1` }))
    t('the printed kitchen ticket: the same as an online money-off order, the total £10.15', a === b && /£10\.15/.test(a), a)
  }
  head('B6 · + Add order and the page: Use for money off, the line, the total row, the offline hint')
  {
    const p = read('components/dashboard/AddOrderPanel.tsx'), act = read('app/api/dashboard/action/route.ts')
    t('Use it is offered for money off (its own amount or the fallback); used → "✓ {reward} added" / the fallback "✓ {amount} off: {reward}"', /if \(r\.type === 'amount_off'\) \{ if \(\(r\.amountMinor \?\? 0\) > 0\) setLoyaltyUsed/.test(p) && /offReady \? \(offOn \? 'used' : 'ready'\)/.test(p) && /loyalty\.lineCapOff', \{ amount: amount\(manualDiscountAmt\), item: offReady\.label \}/.test(p) && /loyalty\.lineAdded', \{ reward: offReady\.label \}/.test(p))
    t('the total comes down by the same engine (calculateOrderTotal with a fixed discount: never more than the food)', /calculateOrderTotal\([\s\S]{0,600}offDiscount,\s*\)/.test(p))
    t('a total row above Total in the checkout\'s words ("{reward} (loyalty reward)")', /tOrder\('loyalty\.rewardLine', \{ dish: offReady\.label \}\)/.test(p))
    t('the order sends { use, amountMinor } (the amount only matters to an offline replay)', /loyaltyReward: \{ use: true, amountMinor: toMinorUnits\(manualDiscountAmt/.test(p))
    t('the server no longer refuses money off at the truck (no freeItemOnly anywhere)', !/freeItemOnly/.test(act) && !/freeItemOnly/.test(read('lib/loyalty/checkout.ts')))
    t('the Loyalty panel\'s "Use reward now" already takes any reward (loyalty_use_reward_now — no money, so nothing to price)', /useNow/.test(read('components/dashboard/LoyaltyPanel.tsx')) && !/type === 'amount_off'/.test(read('components/dashboard/LoyaltyPanel.tsx')))
  }

  console.log(`\n${fail ? '🔴' : '✓'} loyalty-rewards-2: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
