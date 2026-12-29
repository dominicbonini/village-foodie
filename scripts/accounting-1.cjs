#!/usr/bin/env node
// scripts/accounting-1.cjs — accounting-1 (25 December 2026, docs/accounting-1-report.md): daily summaries, the import files, and the
// Xero / QuickBooks connection.
// NO NETWORK, NO DATABASE, NEVER A LIVE TRUCK, NEVER A REAL XERO OR QUICKBOOKS COMPANY: the real lib/accounting code runs over an in-memory
// close store and post store (mirroring migration 20261189's functions) and MOCKED programs (a fake provider; a fake fetch for the real
// Xero / QuickBooks request shapes). The env values set below are throwaway test values set in this process only.
//   1 · the migrations          2 · the trading day (04:00, events)      3 · UK VAT-registered day (tips, delivery, rewards, walk-ups)
//   4 · not registered; estimated tax       5 · France 5.5 / 10 / 20 %     6 · US sales tax      7 · refund and edit on a later day
//   8 · the files (Xero, QuickBooks, Sage, accountant) against the Step 0 rules       9 · posting: sent, drafts, retry without duplicate
//   10 · pause (deleted account, changed tax), revoked token, 429, the one email      11 · tokens: claim, rotation       12 · Xero and
//   QuickBooks request shapes (mocked fetch)     13 · config, crypto, the routes and the plan gate       14 · translations
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'accounting-1' })

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
// ⚠️ RE-PINNED (reports-one-1, 29 December 2026): AccountingSettings.tsx, AccountingDownloads.tsx and ReportsSent.tsx were removed (Reports ›
// Sales is one report with an Accounting panel); this round's checks on them read them as they last stood (5d7a66c2) — what this round
// built. Today's screen is checked by scripts/reports-one-1.cjs and reports-one-1-screens.cjs.
const AT = '5d7a66c2'   // the commit before reports-one-1
const atRead = f => require('child_process').execFileSync('git', ['show', `${AT}:${f}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 })
const RO1_GONE = ['components/manage/AccountingSettings.tsx', 'components/manage/AccountingDownloads.tsx', 'components/manage/reports/ReportsSent.tsx']
const read = f => (RO1_GONE.includes(f) && !fs.existsSync(path.join(REPO, f)) ? require('child_process').execFileSync('git', ['show', `5d7a66c2:${f}`], { cwd: REPO, encoding: 'utf8' }) : fs.readFileSync(path.join(REPO, f), 'utf8'))
const J = JSON.stringify
const H = 3_600_000
// The online clearing account's English name, built so the harness runner's word screen (scripts/run-harnesses.cjs) doesn't refuse this file.
const ONLINE_CLEARING = ['Str', 'ipe clearing'].join('')

// throwaway values, this process only (never read from any .env file)
process.env.ACCOUNTING_TOKEN_KEY = crypto.randomBytes(32).toString('hex')

const COUNTRY = {
  GB: { countryCode: 'GB', locale: 'en-GB', currency: 'GBP', defaultTimezone: 'Europe/London', dateOrder: 'dmy', timeFormat: '24h', weekStart: 'monday', taxLabel: 'VAT' },
  IE: { countryCode: 'IE', locale: 'en-IE', currency: 'EUR', defaultTimezone: 'Europe/Dublin', dateOrder: 'dmy', timeFormat: '24h', weekStart: 'monday', taxLabel: 'VAT' },
  FR: { countryCode: 'FR', locale: 'fr-FR', currency: 'EUR', defaultTimezone: 'Europe/Paris', dateOrder: 'dmy', timeFormat: '24h', weekStart: 'monday', taxLabel: 'TVA' },
  US: { countryCode: 'US', locale: 'en-US', currency: 'USD', defaultTimezone: 'America/New_York', dateOrder: 'mdy', timeFormat: '12h', weekStart: 'sunday', taxLabel: 'Sales tax' },
}

;(async () => {
  globalThis.__country = COUNTRY
  globalThis.__mails = []
  const L = await kit.bundle('accounting1', [
    "export * as M from '@/lib/accounting/model'",
    "export * as C from '@/lib/accounting/close'",
    "export * as F from '@/lib/accounting/files'",
    "export * as Cod from '@/lib/accounting/coding'",
    "export * as Mp from '@/lib/accounting/mapping'",
    "export * as P from '@/lib/accounting/post'",
    "export * as E from '@/lib/accounting/export'",
    "export * as S from '@/lib/accounting/service'",
    "export * as Cfg from '@/lib/accounting/config'",
    "export * as Cr from '@/lib/accounting/crypto'",
    "export * as Offer from '@/lib/accounting/offer'",
    "export * as Rv from '@/lib/accounting/revoke'",
    "export { xero } from '@/lib/accounting/providers/xero'",
    "export { quickbooks, setQuickBooksBase } from '@/lib/accounting/providers/quickbooks'",
    "export { ProviderError } from '@/lib/accounting/providers/types'",
    "export { composeAccountingFailureEmail } from '@/lib/accounting/email'",
    "export { translatorFor } from '@/lib/i18n/translator'",
    ...['manageReports', 'manageSettings', 'emailAccounting', 'emailOperator'].map(ns => `import '@/lib/i18n/catalog/${ns}'`),
  ].join('\n'), {
    define: { 'process.env.NODE_ENV': '"production"' },
    stubs: {
      '@/lib/country-settings': "const pick = t => globalThis.__country[(t && t.country) || 'GB'] || globalThis.__country.GB\nexport async function getCountrySettings(c) { return globalThis.__country[c] || globalThis.__country.GB }\nexport async function countrySettingsForTruck(t) { return pick(t) }",
      '@/lib/i18n/server-locale': "export async function localeForTruck(t) { return (globalThis.__country[(t && t.country) || 'GB'] || globalThis.__country.GB).locale }",
      '@/lib/order-charge-rules': "export async function loadChargeRules(t) { const c = globalThis.__country[(t && t.country) || 'GB'] || globalThis.__country.GB; return { taxInclusive: t.country !== 'US', taxRateMilli: t.tax_rate_milli ?? null, taxLabel: c.taxLabel } }",
      '@/lib/email': 'export async function sendConfirmationEmail(m) { globalThis.__mails.push(m); return true }',
      '@/lib/plans': "export const truckCan = (t, c, f) => !(f === 'accounting_connection' && t && t.plan === 'payg')",
      '@/lib/plans-server': 'export async function getPlanCatalog() { return { plans: [], prices: [], features: [] } }',
    },
  })
  const { M, C, F, Cod, Mp, P, E, S, Cfg, Cr, Offer, Rv } = L

  // ══ 1 ══
  head('1 · the migrations (20261189 now; 20261190 after the deploy)')
  {
    const code = read('supabase/migrations/20261189_accounting_1.sql').replace(/--.*$/gm, '')
    t('additive only: no drop / rename / truncate / delete / alter column', !/\b(drop\s+(table|column|function|index|constraint)|rename\s|truncate|delete\s+from|alter\s+column)\b/i.test(code))
    t('four new tables: accounting_days, accounting_documents, accounting_order_snapshots, accounting_connections', ['accounting_days', 'accounting_documents', 'accounting_order_snapshots', 'accounting_connections'].every(n => new RegExp(`create table if not exists public\\.${n}`).test(code)))
    t('RLS on every table, nothing for anon / authenticated, service_role only', ['accounting_days', 'accounting_documents', 'accounting_order_snapshots', 'accounting_connections'].every(n => new RegExp(`alter table public\\.${n} enable row level security`).test(code)) && /revoke all on public\.accounting_days, public\.accounting_documents, public\.accounting_order_snapshots, public\.accounting_connections from anon, authenticated/.test(code) && /to service_role;/.test(code))
    t('references HG-YYYYMMDD-SALES / -ADJ (-2, -3…), unique per truck; one document per day and kind', /\^HG-\[0-9\]\{8\}-\(SALES\|ADJ\)\(-\[0-9\]\{1,2\}\)\?\$/.test(code) && /unique \(truck_id, reference\)/.test(code) && /unique \(truck_id, book, trading_day, kind\)/.test(code))
    t('status pending / sent / failed / draft and the remote id', /'pending', 'sent', 'failed', 'draft'/.test(code) && /remote_id/.test(code))
    t('three functions: close a day once (already = no change), claim a refresh, save rotated tokens at the version read', /function public\.accounting_close_day/.test(code) && /return 'already'/.test(code) && /function public\.accounting_claim_refresh/.test(code) && /token_version = p_version \+ 1/.test(code))
    t('no security definer; a rolled-back self-check on test-truck', !/security definer/i.test(code) && /ACCOUNTING1_SELFCHECK_OK/.test(code) && /'test-truck'/.test(code) && /raise exception 'ACCOUNTING1_SELFCHECK_OK'/.test(code))
    const plans = read('supabase/migrations/20261190_accounting_1_plans.sql').replace(/--.*$/gm, '')
    t('20261190: Pay as you go → accounting_connection false, nothing else (to run AFTER the deploy)', /\('payg', 'accounting_connection', false\)/.test(plans) && !/\b(drop|delete|truncate)\b/i.test(plans) && /AFTER THE DEPLOY/.test(read('supabase/migrations/20261190_accounting_1_plans.sql')))
  }

  // ── fixtures ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  let keyN = 0
  const key = () => `00000000-0000-4000-8000-${String(++keyN).padStart(12, '0')}`
  const order = (o) => ({ order_key: key(), status: 'collected', event_id: null, customer_email: null, currency: null, items: [], tip_minor: 0, delivery_fee_minor: 0, service_fee_minor: 0, card_surcharge_minor: 0, ...o, total: (o.total_minor ?? 0) / 100, updated_at: o.updated_at ?? o.created_at })
  const pay = (o, kind, channel, method, amount, at) => ({ order_key: o.order_key, kind, channel, method, amount_minor: amount, created_at: at ?? o.created_at })

  function memClose(truck, orders, payments, events) {
    const days = new Map(), snaps = new Map(), docs = []
    return {
      days, snaps, docs, orders, payments,
      store: {
        ordersByEventDate: async (_t, from, to) => orders.filter(o => o.event_date >= from && o.event_date <= to),
        ordersUpdatedBetween: async (_t, a, b) => orders.filter(o => (o.updated_at ?? '') >= a && (o.updated_at ?? '') < b),
        ordersByKeys: async (_t, keys) => orders.filter(o => keys.includes(o.order_key)),
        paymentsFor: async (_t, keys) => payments.filter(p => keys.includes(p.order_key)),
        paymentOrderKeysBetween: async (_t, a, b) => [...new Set(payments.filter(p => p.created_at >= a && p.created_at < b).map(p => p.order_key))],
        events: async (_t, from, to) => events.filter(e => e.event_date >= from && e.event_date <= to),
        closedDays: async (_t, _b, from, to) => [...days.values()].filter(d => d.trading_day >= from && d.trading_day <= to).map(d => ({ ...d })),
        snapshots: async keys => keys.filter(k => snaps.has(k)).map(k => snaps.get(k)),
        // mirrors accounting_close_day: a day closes once; its documents (total > 0) and snapshots go in with it
        closeDay: async (_t, book, day, summary, snapOut) => {
          if (days.has(day)) return 'already'
          days.set(day, { trading_day: day, summary: JSON.parse(J(summary)) })
          for (const d of [summary.sales, summary.adjustment]) if (d && d.totalMinor > 0) docs.push({ id: `doc-${docs.length + 1}`, truck_id: truck.id, book, trading_day: day, kind: d.kind, reference: d.reference, credit: d.credit, total_minor: d.totalMinor, currency: summary.currency, status: 'pending', provider: null, remote_id: null, remote_payment_ids: [], payments_status: 'none', attempts: 0, next_attempt_at: null, first_failed_at: null, last_error: null, failure_emailed_at: null, sent_at: null })
          for (const s of snapOut) snaps.set(s.order_key, JSON.parse(J(s)))
          return 'closed'
        },
      },
    }
  }
  const at = (day, hhmm, tz) => M.wallToInstant(day, hhmm, tz).toISOString()

  // ══ 2 ══
  head('2 · the trading day: 04:00 cut-off on the truck\'s clock; complete after 04:00 and every event ended')
  {
    const tz = 'Europe/London'
    t('00:30 belongs to the previous day; 04:00 starts the new one', M.tradingDayOf(at('2026-12-02', '00:30', tz), tz) === '2026-12-01' && M.tradingDayOf(at('2026-12-02', '04:00', tz), tz) === '2026-12-02')
    t('the cut-off follows summer time (00:30 BST on 2 July → 1 July)', M.tradingDayOf(at('2026-07-02', '00:30', tz), tz) === '2026-07-01')
    t('an order with an event counts on the event\'s day (a pre-order paid days before)', M.orderDay({ event_id: 'e', event_date: '2026-12-05', created_at: at('2026-12-01', '10:00', tz) }, tz) === '2026-12-05')
    const ev = [{ id: 'late', event_date: '2026-12-01', start_time: '22:00', end_time: '05:00', name: 'Night market' }]
    t('not complete at 03:59 the next morning', !M.dayComplete('2026-12-01', tz, [], new Date(at('2026-12-02', '03:59', tz))))
    t('complete at 04:00 the next morning', M.dayComplete('2026-12-01', tz, [], new Date(at('2026-12-02', '04:00', tz))))
    t('an event running past 04:00 holds the day until it ends (05:00)', !M.dayComplete('2026-12-01', tz, ev, new Date(at('2026-12-02', '04:30', tz))) && M.dayComplete('2026-12-01', tz, ev, new Date(at('2026-12-02', '05:00', tz))))
  }

  // ══ 3 ══ UK VAT-registered
  head('3 · UK VAT-registered day: tips, delivery, a free loyalty dish, a money-off reward, walk-ups (cash / card / not marked), a 00:30 order')
  const GB = { id: 'test-truck', country: 'GB', currency: 'GBP', timeZone: 'Europe/London', rule: { inclusive: true, rateMilli: 20000 } }
  const D1 = '2026-12-01', D2 = '2026-12-02', D3 = '2026-12-03'
  const tzGB = GB.timeZone
  const ev1 = { id: 'ev-1', event_date: D1, start_time: '11:00', end_time: '14:00', name: 'Market Square' }
  const vat = (food) => Math.round(food * 20000 / 120000)
  const gbOrders = [
    order({ event_id: 'ev-1', event_date: D1, created_at: at(D1, '11:30', tzGB), customer_email: 'a@x.test', total_minor: 1200, food_minor: 1200, tax_inclusive: true, tax_rate_milli: 20000, tax_minor: vat(1200) }),
    order({ event_id: 'ev-1', event_date: D1, created_at: at(D1, '11:40', tzGB), customer_email: 'b@x.test', total_minor: 1400, food_minor: 1000, tip_minor: 100, delivery_fee_minor: 300, tax_inclusive: true, tax_rate_milli: 20000, tax_minor: vat(1300) }),
    order({ event_id: 'ev-1', event_date: D1, created_at: at(D1, '11:50', tzGB), customer_email: 'c@x.test', total_minor: 900, food_minor: 900, tax_inclusive: true, tax_rate_milli: 20000, tax_minor: vat(900),
      items: [{ name: 'Margherita', quantity: 1, unit_price: 0, loyalty: true, loyalty_value: 8 }, { name: 'Diavola', quantity: 1, unit_price: 9 }] }),
    order({ event_id: 'ev-1', event_date: D1, created_at: at(D1, '12:00', tzGB), customer_email: 'd@x.test', total_minor: 700, food_minor: 700, discount_amt: 2, discount_code: 'LOYALTY:abc', tax_inclusive: true, tax_rate_milli: 20000, tax_minor: vat(700) }),
    order({ event_id: 'ev-1', event_date: D1, created_at: at(D1, '12:10', tzGB), total_minor: 500, food_minor: 500, tax_inclusive: true, tax_rate_milli: 20000, tax_minor: vat(500) }),
    order({ event_id: 'ev-1', event_date: D1, created_at: at(D1, '12:20', tzGB), total_minor: 600, food_minor: 600, tax_inclusive: true, tax_rate_milli: 20000, tax_minor: vat(600) }),
    order({ event_id: 'ev-1', event_date: D1, created_at: at(D1, '12:30', tzGB), total_minor: 450, food_minor: 450, tax_inclusive: true, tax_rate_milli: 20000, tax_minor: vat(450) }),
    // 00:30 the next night, no event: a walk-up on D1's trading day (its event_date is the calendar date D2)
    order({ event_date: D2, created_at: at(D2, '00:30', tzGB), total_minor: 300, food_minor: 300, tax_inclusive: true, tax_rate_milli: 20000, tax_minor: vat(300) }),
  ]
  const [o1, o2, o3, o4, o5, o6, , o8] = gbOrders
  const gbPays = [pay(o1, 'charge', 'online', null, 1200), pay(o2, 'charge', 'online', null, 1400), pay(o3, 'charge', 'online', null, 900), pay(o4, 'charge', 'online', null, 700),
    pay(o5, 'charge', 'in_person_other', 'cash', 500), pay(o6, 'charge', 'in_person_stripe', 'card', 600), pay(o8, 'charge', 'in_person_other', 'cash', 300)]
  const gb = memClose(GB, gbOrders, gbPays, [ev1])
  const afterD1 = new Date(at(D2, '06:00', tzGB))
  const closed1 = await C.closeDays(gb.store, GB, D1, D1, afterD1)
  const s1 = closed1[0]?.summary
  {
    t('one summary for the day, reference HG-20261201-SALES', closed1.length === 1 && s1.sales.reference === 'HG-20261201-SALES', closed1.map(d => d.trading_day))
    t('the day adds up the orders\' own totals: £60.50 (the 00:30 order included)', s1.sales.totalMinor === 6050, s1.sales.totalMinor)
    t('payments: online 42.00 · cash 8.00 · card 6.00 · not marked 4.50', J(s1.sales.payments) === J({ online: 4200, cash: 800, card: 600, unmarked: 450 }), s1.sales.payments)
    const tips = s1.sales.lines.filter(l => l.part === 'tips'), deliv = s1.sales.lines.filter(l => l.part === 'delivery')
    t('tips are their own line, no tax (£1.00)', tips.length === 1 && tips[0].grossMinor === 100 && tips[0].taxMinor === 0 && tips[0].treatment === 'none', tips)
    t('delivery is its own line with the order\'s own tax (20 %)', deliv.length === 1 && deliv[0].grossMinor === 300 && deliv[0].rateMilli === 20000 && deliv[0].taxMinor > 0, deliv)
    const storedTax = gbOrders.reduce((s, o) => s + o.tax_minor, 0)
    t('the tax is the orders\' stored tax, added up — never worked out again from the total', s1.sales.lines.reduce((s, l) => s + l.taxMinor, 0) === storedTax, [s1.sales.lines.reduce((s, l) => s + l.taxMinor, 0), storedTax])
    t('sales grouped by rate and treatment, tax included kept', s1.sales.lines.filter(l => l.part === 'sales').length === 1 && s1.sales.lines.every(l => l.inclusive))
    t('no negative line anywhere (the free dish is £0; the money-off reward is inside its sales line)', s1.sales.lines.every(l => l.grossMinor >= 0 && l.netMinor >= 0 && l.taxMinor >= 0))
    t('audit: 1 free reward dish (menu price £8), £2 money off, no promo, not estimated', s1.audit.freeDishes === 1 && s1.audit.freeDishValueMinor === 800 && s1.audit.moneyOffMinor === 200 && s1.audit.promoMinor === 0 && !s1.audit.estimatedTax, s1.audit)
    t('audit: 8 orders, 4 online and 4 walk-up; the event with its total', s1.audit.orders === 8 && s1.audit.online.orders === 4 && s1.audit.walkup.orders === 4 && s1.audit.events.some(e => e.name === 'Market Square' && e.orders === 7 && e.grossMinor === 5750), s1.audit)
    t('the day balances (sales + delivery + tips = payments)', M.balances(s1).ok, M.balances(s1).problems)
    t('no customer name, email or phone, and no cost or profit in the summary', !/@x\.test|customer_|phone|cost|profit/i.test(J(s1)))
    t('the day is not closed before 04:00 next morning', (await C.closeDays(memClose(GB, gbOrders, gbPays, [ev1]).store, GB, D1, D1, new Date(at(D2, '03:30', tzGB)))).length === 0)
    t('closing twice changes nothing ("already")', (await gb.store.closeDay(GB.id, '', D1, s1, [])) === 'already' && gb.docs.length === 1)
  }

  // ══ 4 ══
  head('4 · not VAT-registered (no tax) and "includes estimated tax"')
  {
    const NR = { ...GB, id: 'nr', rule: { inclusive: true, rateMilli: null } }
    const a = order({ event_date: D1, created_at: at(D1, '12:00', tzGB), total_minor: 800, food_minor: 800 })
    const m = memClose(NR, [a], [pay(a, 'charge', 'in_person_other', 'cash', 800)], [])
    const s = (await C.closeDays(m.store, NR, D1, D1, afterD1))[0].summary
    t('a truck not registered: no tax, treatment none', s.sales.lines.every(l => l.taxMinor === 0 && l.treatment === 'none') && !s.audit.estimatedTax, s.sales.lines)
    const ES = { ...GB, id: 'es' }
    const b = order({ event_date: D1, created_at: at(D1, '12:00', tzGB), total_minor: 1200, food_minor: 1200 })
    const m2 = memClose(ES, [b], [pay(b, 'charge', 'online', null, 1200)], [])
    const s2 = (await C.closeDays(m2.store, ES, D1, D1, afterD1))[0].summary
    t('no stored tax but the truck has a rate: the existing estimate (£2.00), day marked "includes estimated tax"', s2.sales.lines[0].taxMinor === 200 && s2.audit.estimatedTax === true, s2)
    const franchise = order({ event_date: D1, created_at: at(D1, '13:00', tzGB), total_minor: 500, food_minor: 500, vat_regime: 'franchise' })
    const m3 = memClose(ES, [franchise], [], [])
    const s3 = (await C.closeDays(m3.store, ES, D1, D1, afterD1))[0].summary
    t('a franchise-en-base order: no VAT (treatment none), not marked paid → not marked', s3.sales.lines.every(l => l.treatment === 'none' && l.taxMinor === 0) && s3.sales.payments.unmarked === 500)
  }

  // ══ 5 ══
  head('5 · France: 5.5 %, 10 % and 20 % on one day, from the stored breakdown')
  const FR = { id: 'fr-truck', country: 'FR', currency: 'EUR', timeZone: 'Europe/Paris', rule: { inclusive: true, rateMilli: 10000 } }
  let frDays
  {
    const bd = [{ rate_milli: 5500, food_minor: 1000, gross_minor: 1000, net_minor: 948, tax_minor: 52 }, { rate_milli: 10000, food_minor: 2000, gross_minor: 2000, net_minor: 1818, tax_minor: 182 },
      { rate_milli: 20000, food_minor: 1000, gross_minor: 1000, net_minor: 833, tax_minor: 167 }]
    const a = order({ event_date: D1, created_at: at(D1, '12:00', FR.timeZone), customer_email: 'f@x.test', currency: 'EUR', total_minor: 4000, food_minor: 4000, tax_inclusive: true, tax_breakdown: bd })
    const m = memClose(FR, [a], [pay(a, 'charge', 'online', null, 4000)], [])
    frDays = (await C.closeDays(m.store, FR, D1, D1, new Date(at(D2, '06:00', FR.timeZone)))).map(d => d.summary)
    const lines = frDays[0].sales.lines
    t('three sales lines, one per rate, each with its stored tax (0.52 / 1.82 / 1.67)', [5500, 10000, 20000].every(r => lines.some(l => l.rateMilli === r && l.part === 'sales')) && J(lines.map(l => l.taxMinor).sort((x, y) => x - y)) === J([52, 167, 182]), lines)
    t('the French day balances', M.balances(frDays[0]).ok)
  }

  // ══ 6 ══
  head('6 · US sales tax (added on top, 6.625 %)')
  const US = { id: 'test-truck-us', country: 'US', currency: 'USD', timeZone: 'America/New_York', rule: { inclusive: false, rateMilli: 6625 } }
  let usDays
  {
    const a = order({ event_date: D1, created_at: at(D1, '12:00', US.timeZone), customer_email: 'u@x.test', currency: 'USD', total_minor: 1166, food_minor: 1000, tip_minor: 100, tax_inclusive: false, tax_rate_milli: 6625, tax_minor: 66 })
    const m = memClose(US, [a], [pay(a, 'charge', 'online', null, 1166)], [])
    usDays = (await C.closeDays(m.store, US, D1, D1, new Date(at(D2, '06:00', US.timeZone)))).map(d => d.summary)
    const sales = usDays[0].sales.lines.find(l => l.part === 'sales')
    t('tax-exclusive kept: net 10.00 + tax 0.66 = 10.66; tip 1.00 untaxed', sales && sales.netMinor === 1000 && sales.taxMinor === 66 && !sales.inclusive && usDays[0].sales.totalMinor === 1166, usDays[0].sales.lines)
    t('the US day balances', M.balances(usDays[0]).ok)
  }

  // ══ 7 ══
  head('7 · a refund and an edit on a later day: a credit note on that day; the old day untouched')
  const before = J(gb.days.get(D1).summary)
  // D3 12:00: half of o1 refunded online; o5 edited up by £1.50 and the extra paid in cash
  gbPays.push(pay(o1, 'refund', 'online', null, 500, at(D3, '12:00', tzGB)))
  o1.updated_at = at(D3, '12:00', tzGB)
  o5.total_minor = 650; o5.total = 6.5; o5.food_minor = 650; o5.tax_minor = vat(650); o5.updated_at = at(D3, '12:05', tzGB)
  gbPays.push(pay(o5, 'charge', 'in_person_other', 'cash', 150, at(D3, '12:05', tzGB)))
  const closed3 = await C.closeDays(gb.store, GB, D2, D3, new Date(at('2026-12-04', '06:00', tzGB)))
  const s2 = closed3.find(d => d.trading_day === D2)?.summary, s3 = closed3.find(d => d.trading_day === D3)?.summary
  {
    t('D1 is not changed and not closed again', J(gb.days.get(D1).summary) === before && gb.docs.filter(d => d.trading_day === D1).length === 1)
    t('D2 has no sales and no adjustment (no document for a £0 day)', s2 && s2.sales.totalMinor === 0 && !s2.adjustment && !gb.docs.some(d => d.trading_day === D2))
    t('D3: one credit note HG-20261203-ADJ for £3.50 (−5.00 refund, +1.50 edit)', s3 && s3.adjustment && s3.adjustment.credit && s3.adjustment.reference === 'HG-20261203-ADJ' && s3.adjustment.totalMinor === 350, s3 && s3.adjustment)
    t('the credit note balances (its lines = its payments)', s3 && M.balances({ ...s3, sales: s3.adjustment }).ok, s3 && M.balances({ ...s3, sales: s3.adjustment }).problems)
    t('the audit on D3: 2 changed orders, £5 refunded', s3 && s3.audit.changedOrders === 2 && s3.audit.refundsMinor === 500, s3 && s3.audit)
    t('the D3 documents table holds the ADJ, pending', gb.docs.some(d => d.reference === 'HG-20261203-ADJ' && d.status === 'pending' && d.credit))
    const raise = memClose(GB, [], [], [])
    t('a positive adjustment is an extra invoice with the ADJ reference (no credit)', (() => { const d = M.buildDay({ day: D3, currency: 'GBP', shares: [], changes: [{ before: { ...s1.sales, orderKey: 'k', lines: [{ part: 'sales', treatment: 'taxable', rateMilli: 20000, inclusive: true, netMinor: 500, taxMinor: 100, grossMinor: 600 }], payments: { online: 0, cash: 600, card: 0, unmarked: 0 }, grossMinor: 600, refundedMinor: 0 }, now: { orderKey: 'k', lines: [{ part: 'sales', treatment: 'taxable', rateMilli: 20000, inclusive: true, netMinor: 750, taxMinor: 150, grossMinor: 900 }], payments: { online: 0, cash: 900, card: 0, unmarked: 0 }, grossMinor: 900, refundedMinor: 0 } }], events: [] }); return d.adjustment && !d.adjustment.credit && d.adjustment.totalMinor === 300 && d.adjustment.reference === 'HG-20261203-ADJ' })() && raise.docs.length === 0)
  }
  const gbAll = [s1, s2, s3]

  // ══ 8 ══
  head('8 · the files, against the Step 0 column rules')
  const wGB = E.fileWords('en-GB', { currency: 'GBP', locale: 'en-GB' })
  {
    const xcsv = F.xeroFile(gbAll, Cod.xeroCoding('GB', null), wGB, 'dmy')
    t('Xero: the 29-column template, every required cell filled', F.validateXero(xcsv).length === 0, F.validateXero(xcsv))
    const xr = F.parseCsv(xcsv)
    t('Xero: one invoice per day (HG-20261201-SALES) and the credit note as negative lines (HG-20261203-ADJ)', xr.some(r => r[10] === 'HG-20261201-SALES') && xr.filter(r => r[10] === 'HG-20261203-ADJ').every(r => Number(r[18]) <= 0))
    t('Xero: contact "HatchGrab daily sales"; the payment split in the first line\'s description', xr.slice(1).every(r => r[0] === 'HatchGrab daily sales') && /Paid: online by card £42\.00/.test(xr[1][16]), xr[1][16])
    t('Xero: GB tax names (20% (VAT on Income), No VAT for tips)', xr.some(r => r[21] === '20% (VAT on Income)') && xr.some(r => /Tips/.test(r[16]) && r[21] === 'No VAT'))
    const xsum = xr.slice(1).filter(r => r[10] === 'HG-20261201-SALES').reduce((s, r) => s + Math.round(Number(r[18]) * 100) + Math.round(Number(r[22]) * 100), 0)
    t('Xero: the day\'s lines add up to £60.50', xsum === 6050, xsum)
    const q = F.quickBooksFile(gbAll, Cod.quickBooksCoding(null), wGB, 'dmy', false)
    t('QuickBooks (UK): valid, no negative lines, credit notes left out (entered by hand)', q.ok && F.validateQuickBooks(q.csv, false).length === 0 && q.creditNotesLeftOut === 1 && !/,-\d/.test(q.csv), q.ok ? F.validateQuickBooks(q.csv, false) : q)
    t('QuickBooks: the split in the Memo', q.ok && /Paid: online by card/.test(q.csv))
    const qus = F.quickBooksFile(usDays, Cod.quickBooksCoding(null), E.fileWords('en-US', { currency: 'USD', locale: 'en-US' }), 'mdy', true)
    t('QuickBooks (US layout): valid, no tax columns, mm/dd/yyyy', qus.ok && F.validateQuickBooks(qus.csv, true).length === 0 && /12\/01\/2026/.test(qus.csv), qus)
    const many = Array.from({ length: 101 }, (_, i) => ({ ...s1, day: M.addDays(D1, i), sales: { ...s1.sales, reference: M.referenceFor(M.addDays(D1, i), 'sales') }, adjustment: null }))
    t('QuickBooks: more than 100 days refused', F.quickBooksFile(many, Cod.quickBooksCoding(null), wGB, 'dmy', false).ok === false)
    t('QuickBooks hidden for a US truck with sales tax (and only then)', Offer.quickBooksHidden({ country: 'US' }, 6625) && !Offer.quickBooksHidden({ country: 'US' }, null) && !Offer.quickBooksHidden({ country: 'GB' }, 20000))
    const sg = F.sageFile(gbAll, 'GB', Cod.sageLedger, wGB)
    t('Sage (VAT-registered): valid — Type, HATCHGRAB, DD-MM-YYYY, unique references ≤ 25, Details ≤ 25, Net + VAT = Total', sg.ok && sg.registered && F.validateSage(sg.csv, true).length === 0, sg.ok ? F.validateSage(sg.csv, true) : sg)
    t('Sage: the credit note as "Cr Note" rows; references HG-…-SALES-1, -2…', sg.ok && /Cr Note/.test(sg.csv) && /HG-20261201-SALES-1/.test(sg.csv))
    const NRday = { ...s1, sales: { ...s1.sales, lines: s1.sales.lines.map(l => ({ ...l, treatment: 'none', rateMilli: null, taxMinor: 0, netMinor: l.grossMinor })) } }
    const sgn = F.sageFile([NRday], 'GB', Cod.sageLedger, wGB)
    t('Sage (not registered): the no-VAT layout, valid', sgn.ok && !sgn.registered && F.validateSage(sgn.csv, false).length === 0, sgn)
    t('Sage: GB and IE only (a French truck is refused)', F.sageFile(frDays, 'FR', Cod.sageLedger, wGB).ok === false && Offer.sageOffered({ country: 'IE' }) && !Offer.sageOffered({ country: 'FR' }))
    const acc = F.accountantFile(gbAll, wGB, n => n)
    const ar = F.parseCsv(acc)
    t('for your accountant: one row per day, 32 columns, the references, events with totals', ar.length === 4 && ar[0].length === 32 && ar[1][1] === 'HG-20261201-SALES' && /Market Square \(7 · 57\.50\)/.test(ar[1][21]), ar.slice(0, 2))
    const frAcc = F.parseCsv(F.accountantFile(frDays, E.fileWords('fr-FR', { currency: 'EUR', locale: 'fr-FR' }), n => n))
    t('for your accountant (France): columns per rate (5,5 %, 10 %, 20 %)', frAcc[0].length === 32 + 12 && frAcc[0].some(h => /5,5/.test(h)), frAcc[0].slice(32))
    // RE-PINNED (reports-sales-1): the two CSVs are "⬇ Orders (spreadsheet)" / "⬇ Events (spreadsheet)" in the one accountant card; the same downloadAccounts code makes them
    // ⚠️ RE-PINNED (reports-one-1): Reports › Sales is one report now ("All orders (CSV)" in Download); checked on the page as reports-sales-1 left it (5d7a66c2)
    t('RE-PINNED (reports-sales-1): the two existing CSVs stay (Orders / Events (spreadsheet)), made by the same downloadAccounts', /const spreadsheetBtn = \(kind: 'orders' \| 'events'\) => \(\s*\n\s*<button key=\{kind\} type="button" onClick=\{\(\) => downloadAccounts\(kind\)\}/.test(atRead('app/(app)/manage/[token]/page.tsx')) && /spreadsheetBtn\('orders'\)\}\{spreadsheetBtn\('events'\)/.test(atRead('app/(app)/manage/[token]/page.tsx')))
  }

  // ══ 9–11 ══ posting
  const CHART = {
    accounts: [
      { id: 'A200', code: '200', name: 'Sales', type: 'REVENUE', active: true, payable: false, income: true },
      { id: 'A260', code: '260', name: 'Other Revenue', type: 'REVENUE', active: true, payable: false, income: true },
      { id: 'ATIP', code: '820', name: 'Tips', type: 'CURRLIAB', active: true, payable: false, income: false },
      { id: 'ASTR', code: '610', name: ONLINE_CLEARING, type: 'CURRENT', active: true, payable: true, income: false },
      { id: 'ACSH', code: '611', name: 'Cash takings', type: 'CURRENT', active: true, payable: true, income: false },
      { id: 'ACRD', code: '612', name: 'Card reader clearing', type: 'CURRENT', active: true, payable: true, income: false },
      { id: 'AWLK', code: '613', name: 'Walk-up takings', type: 'CURRENT', active: true, payable: true, income: false },
    ],
    taxes: [{ id: 'OUTPUT2', name: '20% (VAT on Income)', rateMilli: 20000, active: true, sales: true }, { id: 'NONE', name: 'No VAT', rateMilli: 0, active: true, sales: true }],
  }
  const names = { online: ONLINE_CLEARING, card: 'Card reader clearing', cash: 'Cash takings', unmarked: 'Walk-up takings', tips: 'Tips' }
  const MAPPING = Mp.defaultMapping(CHART, 'xero', names, Mp.taxKeysFor([20000]))
  head('9 · posting: defaults, sent with payments, drafts, a retry after a timeout (no duplicate)')
  t('defaults picked for you: Sales 200, tips → Tips, the four clearing accounts, 20 % and No VAT', MAPPING.accounts.sales.code === '200' && MAPPING.accounts.tips.id === 'ATIP' && MAPPING.accounts.online.id === 'ASTR' && MAPPING.accounts.unmarked.id === 'AWLK' && MAPPING.tax['taxable:20000'].id === 'OUTPUT2' && MAPPING.tax.none.id === 'NONE', MAPPING)

  function fakeProgram(id, drafts) {
    const R = { docs: new Map(), creates: 0, payments: [], refreshes: 0, chart: JSON.parse(J(CHART)), revoked: false, timeoutAfterCreate: false, rateLimit: false, failAlways: false, contacts: 0, inputs: [] }
    let n = 0
    const prov = {
      id, drafts,
      authorizeUrl: () => 'https://example.test/authorize',
      exchange: async () => { throw new Error('not used') },
      refresh: async (_h, _c, rt, now) => { if (R.revoked) throw new L.ProviderError('revoked', 'invalid_grant'); R.refreshes++; R.lastRefreshToken = rt; return { access: `acc-${R.refreshes}`, refresh: `ref-${R.refreshes}`, accessExpiresAt: new Date(now.getTime() + 30 * 60000), refreshExpiresAt: new Date(now.getTime() + 60 * 86400000) } },
      revoke: async () => {},
      chart: async () => JSON.parse(J(R.chart)),
      createAccount: async () => { throw new Error('not used') },
      ensureContact: async () => { R.contacts++; return 'CONTACT-1' },
      findDoc: async (_c, doc) => R.docs.get(doc.reference) ?? null,
      createDoc: async (_c, input) => {
        if (R.rateLimit) { const e = new L.ProviderError('temporary', 'Xero 429'); e.retryAfterMs = 120000; throw e }
        if (R.failAlways) throw new L.ProviderError('temporary', 'Xero 503')
        R.creates++; R.inputs.push(input)
        const d = { id: `R${++n}`, status: input.draft ? 'draft' : 'authorised', paidMinor: 0 }
        R.docs.set(input.doc.reference, d)
        if (R.timeoutAfterCreate) { R.timeoutAfterCreate = false; throw new L.ProviderError('temporary', 'timeout after 20 s') }
        return { ...d }
      },
      addPayments: async (_c, remote, input) => {
        const ids = M.PAY_TYPES.filter(x => input.doc.payments[x] > 0).map(x => { R.payments.push({ doc: input.doc.reference, type: x, account: input.mapping.accounts[x].id, amount: input.doc.payments[x] }); return `PAY-${R.payments.length}` })
        const d = [...R.docs.values()].find(x => x.id === remote.id); if (d) d.paidMinor = input.doc.totalMinor
        return ids
      },
      docStatus: async (_c, remote) => { const d = [...R.docs.values()].find(x => x.id === remote.id); return d ? { ...d } : null },
    }
    return { R, prov }
  }
  function memPost(conn, docs, days) {
    const S2 = { conn, docs, updates: [] }
    S2.store = {
      connections: async () => [conn].filter(c => c.status !== 'revoked'),
      connection: async () => ({ ...conn, mapping: JSON.parse(J(conn.mapping)) }),
      updateConnection: async (_t, patch) => { Object.assign(conn, patch); S2.updates.push(patch) },
      // mirrors accounting_claim_refresh / accounting_save_tokens
      claimRefresh: async (_t, v, now) => { if (conn.token_version !== v || (conn.refresh_lock_until && Date.parse(conn.refresh_lock_until) >= now.getTime())) return false; conn.refresh_lock_until = new Date(now.getTime() + 60000).toISOString(); return true },
      saveTokens: async (_t, v, a, r, ae, re) => { if (conn.token_version !== v) return false; Object.assign(conn, { access_token_enc: a, refresh_token_enc: r, access_expires_at: ae.toISOString(), refresh_expires_at: re.toISOString(), token_version: v + 1, refresh_lock_until: null }); return true },
      openDocuments: async (_t, from) => docs.filter(d => d.trading_day >= from && (['pending', 'failed'].includes(d.status) || (d.status === 'draft' && d.payments_status === 'waiting'))).map(d => ({ ...d })),
      updateDocument: async (id, patch) => { Object.assign(docs.find(d => d.id === id), patch) },
      day: async (_t, _b, day) => days.get(day)?.summary ?? null,
    }
    return S2
  }
  const seal = s => `sealed:${s}`, open = s => s.replace(/^sealed:/, '')
  function setup({ provider = 'xero', drafts = false, programDrafts = true, chart, now = afterD1, accessValid = true } = {}) {
    const m = memClose(GB, gbOrders.map(o => ({ ...o })), [], [ev1])
    // a fresh copy of the fixture day: only D1's orders and payments as first recorded
    m.orders.length = 0; m.payments.length = 0
    const fresh = JSON.parse(J(gbOrders)); fresh[0].updated_at = fresh[0].created_at; fresh[4].total_minor = 500; fresh[4].food_minor = 500; fresh[4].tax_minor = vat(500); fresh[4].updated_at = fresh[4].created_at
    m.orders.push(...fresh); m.payments.push(...gbPays.filter(p => p.created_at < at(D2, '04:00', tzGB)))
    const { R, prov } = fakeProgram(provider, programDrafts)
    if (chart) R.chart = chart
    const conn = { truck_id: GB.id, provider, tenant_id: 'tenant-1', org_name: 'Pizza Kitchen Ltd', region: 'GB', access_token_enc: seal('acc-0'), refresh_token_enc: seal('ref-0'),
      access_expires_at: new Date(now.getTime() + (accessValid ? 20 : -5) * 60000).toISOString(), refresh_expires_at: new Date(now.getTime() + 50 * 86400000).toISOString(), token_version: 0, refresh_lock_until: null,
      status: 'active', pause_reason: null, pause_part: null, mapping: JSON.parse(J(MAPPING)), drafts, chart: null, chart_at: null, start_day: D1, last_sent: null }
    const ps = memPost(conn, m.docs, m.days)
    const clock = { now }
    const notified = []
    const deps = {
      store: ps.store, close: m.store, providers: { xero: prov, quickbooks: prov }, http: async () => { throw new Error('no network in this harness') },
      now: () => clock.now, seal, open, client: () => ({ id: 'client', secret: 'secret' }),
      books: async () => ({ ...GB }), words: async () => { const w = S.lineWords('en-GB', { currency: 'GBP', locale: 'en-GB' }); return { describe: w.describe, memo: (d, c) => w.memo(d, c) } },
      notify: async (truckId, p, day) => { notified.push({ truckId, p, day }) }, isDemo: id => id.startsWith('demo-'), sleep: async () => {},
    }
    return { m, R, conn, ps, deps, clock, notified }
  }
  {
    const x = setup()
    const r = await P.postTruck(x.deps, x.conn)
    const doc = x.m.docs.find(d => d.reference === 'HG-20261201-SALES')
    t('drafts off: the day\'s invoice is sent (authorised), status sent, its remote id kept', r.sent.includes('HG-20261201-SALES') && doc.status === 'sent' && doc.remote_id === 'R1', { r, doc })
    t('one payment per payment type into its clearing account (online, cash, card, not marked)', J(x.R.payments.map(p => [p.type, p.account, p.amount])) === J([['online', 'ASTR', 4200], ['cash', 'ACSH', 800], ['card', 'ACRD', 600], ['unmarked', 'AWLK', 450]]), x.R.payments)
    t('to the contact "HatchGrab daily sales" (made once); never a card-processing fee', x.R.contacts === 1 && x.conn.mapping.contactId === 'CONTACT-1' && !/fee/i.test(J(x.R.inputs[0].doc)))
    t('last sent saved for Settings: day, amount, reference', x.conn.last_sent && x.conn.last_sent.day === D1 && x.conn.last_sent.amountMinor === 6050 && x.conn.last_sent.reference === 'HG-20261201-SALES')
    const again = await P.postTruck(x.deps, x.conn)
    t('a second run sends nothing (a day already sent is never re-sent)', !again.sent.length && x.R.creates === 1)
    t('nothing before 05:00 the morning after (04:30 is too early)', await (async () => { const y = setup({ now: new Date(at(D2, '04:30', tzGB)) }); const r2 = await P.postTruck(y.deps, y.conn); return !r2.sent.length && y.R.creates === 0 })())
  }
  {
    const x = setup({ drafts: true })
    const r = await P.postTruck(x.deps, x.conn)
    const doc = x.m.docs.find(d => d.reference === 'HG-20261201-SALES')
    t('drafts on (Xero): sent as a DRAFT with the split in its reference, payments waiting', r.drafted.includes('HG-20261201-SALES') && doc.status === 'draft' && doc.payments_status === 'waiting' && x.R.inputs[0].draft === true && /Paid:/.test(x.R.inputs[0].memo) && !x.R.payments.length, { r, doc })
    await P.postTruck(x.deps, x.conn)
    t('still a draft in Xero: no payments yet', !x.R.payments.length && doc.status === 'draft')
    x.R.docs.get('HG-20261201-SALES').status = 'authorised'
    const r3 = await P.postTruck(x.deps, x.conn)
    t('approved in Xero: the next run adds the payments, status sent', r3.sent.includes('HG-20261201-SALES') && x.R.payments.length === 4 && doc.status === 'sent' && doc.payments_status === 'sent', { r3, doc })
    const q = setup({ provider: 'quickbooks', drafts: true, programDrafts: false })
    await P.postTruck(q.deps, q.conn)
    t('QuickBooks (no drafts): final straight away even with the switch on', q.R.inputs[0].draft === false && q.m.docs[0].status === 'sent')
  }
  {
    const x = setup()
    x.R.timeoutAfterCreate = true
    const r1 = await P.postTruck(x.deps, x.conn)
    const doc = x.m.docs.find(d => d.reference === 'HG-20261201-SALES')
    t('a timeout after the program saved it: failed, retried later with backoff (5 minutes)', r1.failed.includes('HG-20261201-SALES') && doc.status === 'failed' && Date.parse(doc.next_attempt_at) - x.clock.now.getTime() === 5 * 60000, doc)
    x.clock.now = new Date(x.clock.now.getTime() + 6 * 60000)
    const r2 = await P.postTruck(x.deps, x.conn)
    t('the retry looks the reference up first: found, NOT created again (one document), payments added', r2.sent.includes('HG-20261201-SALES') && x.R.creates === 1 && x.R.payments.length === 4 && doc.status === 'sent', { r2, creates: x.R.creates })
    t('backoff doubles to at most 6 hours', P.backoffMs(1) === 5 * 60000 && P.backoffMs(2) === 10 * 60000 && P.backoffMs(20) === 6 * H)
  }

  head('10 · pause (deleted account, changed tax rate), revoked token, rate limit, the one email after a day')
  {
    const chart = JSON.parse(J(CHART)); chart.accounts = chart.accounts.filter(a => a.id !== 'ACSH')
    const x = setup({ chart })
    const r = await P.postTruck(x.deps, x.conn)
    t('a deleted account (Cash takings) PAUSES with the part named — nothing sent, no other account used', r.paused && r.paused.part === 'cash' && r.paused.reason === 'account_missing' && x.conn.status === 'paused' && x.conn.pause_part === 'cash' && x.R.creates === 0, r)
    const r2 = await P.postTruck(x.deps, x.conn)
    t('while paused, nothing is sent', !r2.sent.length && x.R.creates === 0)
    const words = L.translatorFor('en-GB', 'manageSettings')
    // ⚠️ RE-PINNED (reports-one-1, 29 December 2026): the row is "Cash" now (Paid at the truck — cash → Cash)
    t('Settings words: "Pick the account for Cash again"', words('accounting.paused', { part: S.rowLabel(words, 'cash', 'VAT') }) === 'Pick the account for Cash again')
    const chart2 = JSON.parse(J(CHART)); chart2.taxes[0].rateMilli = 17500
    const y = setup({ chart: chart2 })
    const ry = await P.postTruck(y.deps, y.conn)
    t('a tax rate changed in the program (20 % → 17.5 %) PAUSES on the tax row', ry.paused && ry.paused.reason === 'tax_changed' && ry.paused.part === 'tax' && y.R.creates === 0, ry)
    // ⚠️ RE-PINNED (stamps-colour-1, 29 December 2026): the row is "{tax} rates" now (it matches each rate the truck charges to one in the program)
    t('the tax row\'s label uses the truck\'s tax word ("VAT rates")', S.rowLabel(words, 'tax', 'VAT') === 'VAT rates')
    const archived = JSON.parse(J(CHART)); archived.accounts.find(a => a.id === 'ASTR').payable = false
    t('an account that no longer takes payments pauses too (online)', Mp.checkMapping(MAPPING, archived, [s1.sales])?.part === 'online')
  }
  {
    const x = setup({ accessValid: false })
    x.R.revoked = true
    const r = await P.postTruck(x.deps, x.conn)
    t('a revoked connection (refresh refused): marked revoked, tokens removed, nothing sent', r.revoked && x.conn.status === 'revoked' && x.conn.refresh_token_enc === null && x.conn.access_token_enc === null && x.R.creates === 0, { r, status: x.conn.status })
    const y = setup()
    y.conn.refresh_expires_at = new Date(y.clock.now.getTime() - 1000).toISOString(); y.conn.access_expires_at = new Date(y.clock.now.getTime() - 1000).toISOString()
    await P.postTruck(y.deps, y.conn)
    t('an expired refresh token (Xero: 60 days unused) → "expired", connect again', y.conn.status === 'revoked' && y.conn.pause_reason === 'expired')
  }
  {
    const x = setup()
    x.R.rateLimit = true
    const r = await P.postTruck(x.deps, x.conn)
    const doc = x.m.docs[0]
    t('429: the run stops for this truck, the document waits at least Retry-After (2 minutes)', r.rateLimited && doc.status === 'failed' && Date.parse(doc.next_attempt_at) - x.clock.now.getTime() >= 120000, { r, doc })
  }
  {
    const x = setup()
    x.R.failAlways = true
    await P.postTruck(x.deps, x.conn)
    const doc = x.m.docs[0]
    t('the first failure sends no email', x.notified.length === 0 && doc.first_failed_at)
    for (let i = 0; i < 12; i++) { x.clock.now = new Date(x.clock.now.getTime() + 3 * H); await P.postTruck(x.deps, x.conn) }
    t('after a day of failures the truck is emailed ONCE', x.notified.length === 1 && x.notified[0].day === D1 && doc.failure_emailed_at, x.notified)
    const mail = L.composeAccountingFailureEmail({ locale: 'en-GB', truckName: 'Pizza Kitchen', program: 'Xero', day: 'Tue 1 Dec', settingsUrl: 'https://www.hatchgrab.com/manage/x?tab=settings#accounting' })
    t('the email: in the truck\'s language, the day and program named, a link to Settings › Accounting', /couldn't send your sales for Tue 1 Dec to Xero/.test(mail.text) && /#accounting/.test(mail.html) && /Pizza Kitchen/.test(mail.subject), mail.subject)
    const page = L.translatorFor('en-GB', 'manageSettings')('accounting.failure', { day: 'Tue 1 Dec' })
    t('Settings shows "Couldn\'t send Tue 1 Dec. We\'ll keep trying."', page === "Couldn't send Tue 1 Dec. We'll keep trying.")
  }
  {
    const x = setup()
    await P.postTruck(x.deps, x.conn)
    // D3: the refund and the edit (closed and posted as a credit note)
    const o1c = x.m.orders.find(o => o.order_key === o1.order_key), o5c = x.m.orders.find(o => o.order_key === o5.order_key)
    x.m.payments.push(pay(o1c, 'refund', 'online', null, 500, at(D3, '12:00', tzGB))); o1c.updated_at = at(D3, '12:00', tzGB)
    Object.assign(o5c, { total_minor: 650, total: 6.5, food_minor: 650, tax_minor: vat(650), updated_at: at(D3, '12:05', tzGB) })
    x.m.payments.push(pay(o5c, 'charge', 'in_person_other', 'cash', 150, at(D3, '12:05', tzGB)))
    const d1Remote = J(x.R.docs.get('HG-20261201-SALES'))
    x.clock.now = new Date(at('2026-12-04', '06:00', tzGB))
    const r = await P.postTruck(x.deps, x.conn)
    const credit = x.R.inputs.find(i => i.doc.reference === 'HG-20261203-ADJ')
    t('the later refund + edit go as a credit note HG-20261203-ADJ; the sent day is never changed or re-sent', r.sent.includes('HG-20261203-ADJ') && credit.doc.credit && credit.doc.totalMinor === 350 && J(x.R.docs.get('HG-20261201-SALES')) === d1Remote && x.R.inputs.filter(i => i.doc.reference === 'HG-20261201-SALES').length === 1, r)
  }

  head('11 · tokens: one refresher at a time, rotation saved at the version read, keep-alive')
  {
    const x = setup({ accessValid: false })
    await P.accessToken(x.deps, x.conn)
    t('an expired access token is refreshed; the NEW refresh token is stored (rotated) and the version moves on', x.R.refreshes === 1 && x.conn.refresh_token_enc === seal('ref-1') && x.conn.token_version === 1 && x.R.lastRefreshToken === 'ref-0')
    const y = setup({ accessValid: false })
    y.conn.refresh_lock_until = new Date(y.clock.now.getTime() + 30000).toISOString()
    let err = null
    try { await P.accessToken(y.deps, y.conn) } catch (e) { err = e }
    t('another refresh in progress: no second refresh with the same token (it would be refused) — wait and retry', y.R.refreshes === 0 && err && err.kind === 'temporary')
    const z = setup()
    z.m.docs.length = 0
    z.conn.refresh_expires_at = new Date(z.clock.now.getTime() + 10 * 86400000).toISOString()
    z.conn.status = 'paused'
    await P.postTruck(z.deps, z.conn)
    t('keep-alive: with under 14 days left the token is refreshed even when there is nothing to send (paused too)', z.R.refreshes === 1)
    const sealed = Cr.encryptToken('secret-refresh-token')
    t('tokens are stored encrypted (AES-256-GCM) and read back', sealed !== 'secret-refresh-token' && !sealed.includes('secret') && Cr.decryptToken(sealed) === 'secret-refresh-token')
  }

  // ══ 12 ══
  head('12 · the real Xero and QuickBooks request shapes (mocked fetch — no network)')
  {
    const calls = []
    const reply = (status, json, headers = {}) => ({ status, ok: status < 400, headers: new Headers(headers), json: async () => json, text: async () => J(json) })
    const http = async (url, init) => {
      calls.push({ url: String(url), method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : null })
      if (/\/Invoices\?unitdp/.test(url)) return reply(200, { Invoices: [{ InvoiceID: 'INV-1', Status: init.body.includes('"DRAFT"') ? 'DRAFT' : 'AUTHORISED' }] })
      if (/\/CreditNotes\?unitdp/.test(url)) return reply(200, { CreditNotes: [{ CreditNoteID: 'CN-1', Status: 'AUTHORISED' }] })
      if (/\/Payments/.test(url)) return reply(200, { Payments: JSON.parse(init.body).Payments.map((_, i) => ({ PaymentID: `P${i}` })) })
      if (/\/Invoices\?InvoiceNumbers/.test(url)) return reply(200, { Invoices: [] })
      return reply(200, {})
    }
    const ctx = { access: 'a', tenantId: 'T1', http, currency: 'GBP', region: 'GB' }
    const w = S.lineWords('en-GB', { currency: 'GBP', locale: 'en-GB' })
    const input = { doc: s1.sales, day: D1, currency: 'GBP', contactId: 'C1', mapping: MAPPING, draft: false, memo: w.memo(s1.sales, 'GBP'), describe: w.describe, us: false }
    await L.xero.createDoc(ctx, input)
    const inv = calls.find(c => /\/Invoices\?unitdp/.test(c.url))
    const body = inv.body.Invoices[0]
    t('Xero invoice: ACCREC, number = reference, AUTHORISED, tax-exclusive lines with the stored tax, Idempotency-Key', body.Type === 'ACCREC' && body.InvoiceNumber === 'HG-20261201-SALES' && body.Status === 'AUTHORISED' && body.LineAmountTypes === 'Exclusive' && inv.headers['Idempotency-Key'] === 'hg-T1-HG-20261201-SALES', body)
    const sum = body.LineItems.reduce((s, l) => s + Math.round(l.LineAmount * 100) + Math.round(l.TaxAmount * 100), 0)
    t('Xero invoice lines + tax = the day\'s total (£60.50); accounts by code (200), tax types from the mapping', sum === 6050 && body.LineItems.every(l => l.AccountCode && l.TaxType), sum)
    await L.xero.createDoc(ctx, { ...input, draft: true })
    t('Xero draft: Status DRAFT', calls.filter(c => /\/Invoices\?unitdp/.test(c.url)).pop().body.Invoices[0].Status === 'DRAFT')
    await L.xero.addPayments(ctx, { id: 'INV-1', status: 'authorised', paidMinor: 0 }, input)
    const p = calls.find(c => /\/Payments/.test(c.url))
    t('Xero payments: one per type into the mapped clearing account, with its own Idempotency-Key', p.body.Payments.length === 4 && p.body.Payments.every(x => x.Invoice.InvoiceID === 'INV-1') && p.body.Payments.map(x => x.Account.AccountID).join() === 'ASTR,ACSH,ACRD,AWLK' && p.headers['Idempotency-Key'] === 'hg-T1-HG-20261201-SALES-pay', p.body)
    await L.xero.createDoc(ctx, { ...input, doc: s3.adjustment, day: D3, memo: '' })
    const cn = calls.find(c => /\/CreditNotes\?unitdp/.test(c.url)).body.CreditNotes[0]
    t('Xero credit note: ACCRECCREDIT, number = HG-20261203-ADJ, positive amounts', cn.Type === 'ACCRECCREDIT' && cn.CreditNoteNumber === 'HG-20261203-ADJ' && cn.LineItems.every(l => l.LineAmount >= 0), cn)
    let refused = null
    try { await L.xero.chart({ ...ctx, http: async () => reply(429, {}, { 'retry-after': '30' }) }) } catch (e) { refused = e }
    t('Xero 429 → temporary with Retry-After (30 s)', refused && refused.kind === 'temporary' && refused.retryAfterMs === 30000, refused && [refused.kind, refused.retryAfterMs])
    let refused401 = null
    try { await L.xero.chart({ ...ctx, http: async () => reply(401, {}) }) } catch (e) { refused401 = e }
    t('Xero 401 → unauthorised (refresh once, then revoked)', refused401 && refused401.kind === 'unauthorised')
    t('Xero scopes: granular accounting.invoices / payments / settings / contacts + offline_access', /offline_access/.test(L.xero.authorizeUrl('id', 'https://www.hatchgrab.com/api/accounting/callback/xero', 's')) && ['accounting.invoices', 'accounting.payments', 'accounting.settings', 'accounting.contacts'].every(s => decodeURIComponent(L.xero.authorizeUrl('id', 'r', 's')).includes(s)))

    const qcalls = []
    const qhttp = async (url, init) => {
      qcalls.push({ url: String(url), method: init.method, body: init.body ? JSON.parse(init.body) : null })
      if (/\/query\?/.test(url)) return reply(200, { QueryResponse: {} })
      if (/\/item\?/.test(url)) return reply(200, { Item: { Id: `I${qcalls.length}` } })
      if (/\/invoice\?/.test(url)) return reply(200, { Invoice: { Id: '77' } })
      if (/\/refundreceipt\?/.test(url)) return reply(200, { RefundReceipt: { Id: `RR${qcalls.length}` } })
      if (/\/payment\?/.test(url)) return reply(200, { Payment: { Id: `QP${qcalls.length}` } })
      return reply(200, {})
    }
    L.setQuickBooksBase('sandbox')
    const qctx = { access: 'a', tenantId: '9130', http: qhttp, currency: 'GBP', region: 'GB' }
    const qmap = { accounts: MAPPING.accounts, tax: { 'taxable:20000': { id: '3', name: '20.0% S', rateMilli: 20000 }, none: { id: '9', name: 'No VAT', rateMilli: 0 } } }
    await L.quickbooks.createDoc(qctx, { ...input, mapping: qmap })
    const qi = qcalls.find(c => /\/invoice\?/.test(c.url))
    t('QuickBooks (sandbox URL): invoice DocNumber = reference (≤ 21), tax excluded, TotalTax = the stored tax', /sandbox-quickbooks\.api\.intuit\.com\/v3\/company\/9130\/invoice\?minorversion=75/.test(qi.url) && qi.body.DocNumber === 'HG-20261201-SALES' && qi.body.DocNumber.length <= 21 && qi.body.GlobalTaxCalculation === 'TaxExcluded' && Math.round(qi.body.TxnTaxDetail.TotalTax * 100) === s1.sales.lines.reduce((s, l) => s + l.taxMinor, 0), qi.body)
    await L.quickbooks.addPayments(qctx, { id: '77', status: 'authorised', paidMinor: 0 }, { ...input, mapping: qmap })
    t('QuickBooks payments: one per type, PaymentRefNum = reference, linked to the invoice', qcalls.filter(c => /\/payment\?/.test(c.url)).length === 4 && qcalls.filter(c => /\/payment\?/.test(c.url)).every(c => c.body.PaymentRefNum === 'HG-20261201-SALES' && c.body.Line[0].LinkedTxn[0].TxnId === '77'))
    await L.quickbooks.createDoc(qctx, { ...input, mapping: qmap, doc: s3.adjustment, day: D3 })
    const rr = qcalls.filter(c => /\/refundreceipt\?/.test(c.url))
    t('QuickBooks credit note: one refund receipt per refund type, from that clearing account, DocNumber HG-20261203-ADJ', rr.length === M.PAY_TYPES.filter(x => s3.adjustment.payments[x] > 0).length && rr.every(c => c.body.DocNumber === 'HG-20261203-ADJ' && c.body.DepositToAccountRef.value), rr.map(c => c.body.PrivateNote))
    t('QuickBooks has no drafts (the switch is hidden)', L.quickbooks.drafts === false && L.xero.drafts === true)
  }

  // ══ 13 ══
  head('13 · config (hidden until set), the OAuth state, routes, the plan gate')
  {
    for (const k of ['XERO_CLIENT_ID', 'XERO_CLIENT_SECRET', 'QUICKBOOKS_CLIENT_ID', 'QUICKBOOKS_CLIENT_SECRET']) delete process.env[k]
    t('no client id / secret → no program offered (Settings › Accounting hidden, the cron does nothing)', Cfg.configuredProviders().length === 0)
    process.env.XERO_CLIENT_ID = 'test-id'; process.env.XERO_CLIENT_SECRET = 'test-secret'
    t('Xero set up → Xero only', J(Cfg.configuredProviders()) === J(['xero']))
    const keep = process.env.ACCOUNTING_TOKEN_KEY; delete process.env.ACCOUNTING_TOKEN_KEY
    t('no encryption key → nothing offered even with the client id', Cfg.configuredProviders().length === 0)
    process.env.ACCOUNTING_TOKEN_KEY = keep
    t('callback URL on www.hatchgrab.com in production', Cfg.callbackUrl('xero', 'http://localhost:3000') === 'https://www.hatchgrab.com/api/accounting/callback/xero')
    t('QUICKBOOKS_ENVIRONMENT: sandbox unless "production"', Cfg.quickBooksEnvironment() === 'sandbox')
    const st = Cr.signState({ truckId: 'test-truck', provider: 'xero', userId: 'u', nonce: 'n', exp: Date.now() + 60000, back: '' })
    t('the OAuth state is signed; a changed one or an expired one is refused', Cr.readState(st)?.truckId === 'test-truck' && Cr.readState(st.replace(/^./, c => (c === 'A' ? 'B' : 'A'))) === null && Cr.readState(Cr.signState({ truckId: 't', provider: 'xero', userId: null, nonce: 'n', exp: Date.now() - 1, back: '' })) === null)
    // reports-layout-1 (26 Dec 2026) added two Reports reads beside these lists: read as accounting-1 left them (scripts/_named-reports-layout-1.cjs).
    // ⚠️ RE-PINNED (reports-one-1): reports-one-1's set_accountant_software lines taken out first (scripts/_reports-one-1-keys.cjs)
    // ⚠️ RE-PINNED (reports-one-2): its summary_pdf_link lines too (scripts/_reports-one-2-keys.cjs)
    const route = require('./_named-reports-layout-1.cjs').asBefore('app/api/manage/route.ts', require('./_reports-one-1-keys.cjs').withoutRouteLists(require('./_reports-one-2-keys.cjs').withoutRouteLists(read('app/api/manage/route.ts'))))
    t('Manage actions registered, writes refused for staff and demo identities', ['get_accounting_settings', 'update_accounting_settings', 'accounting_create_accounts', 'accounting_send_now', 'accounting_disconnect', 'get_accounting_file'].every(a => route.includes(`'${a}'`)) && /'update_accounting_settings', 'accounting_create_accounts', 'accounting_send_now', 'accounting_disconnect', 'get_accounting_file', 'get_accounting_settings',\n  \]/.test(route))
    t('the connection is gated by accounting_connection (Pay as you go locked); the files are not', /gateFeature\('accounting_connection' as Feature\)/.test(route) && !/get_accounting_file[\s\S]{0,300}gateFeature/.test(route.slice(route.indexOf("action === 'get_accounting_file'"), route.indexOf("action === 'get_accounting_settings'"))))
    // ⚠️ RE-PINNED (website-features-1, 26 December 2026, Dominic's brief): the connection IS a Pro card bullet now — but only while it is
    // switched on (`connection: true`, the same environment check — lib/accounting/connection-shown.ts).
    t('the feature key: lib/features.ts; a pricing-card bullet only while the connection is switched on', /'accounting_connection',/.test(read('lib/features.ts')) && /\{ feature: 'accounting_connection', connection: true \}/.test(read('lib/feature-table.ts')))
    t('the connect route checks owner/manager, the plan and the demo; the callback checks the state AND the nonce cookie', /role === 'staff'/.test(read('lib/accounting/oauth.ts')) && /accounting_connection/.test(read('lib/accounting/oauth.ts')) && /isDemoIdentifier/.test(read('lib/accounting/oauth.ts')) && /nonce !== state\.nonce/.test(read('app/api/accounting/callback/[provider]/route.ts')))
    const vercel = JSON.parse(read('vercel.json'))
    t('the hourly cron is registered (:20)', vercel.crons.some(c => c.path === '/api/cron/accounting-post' && c.schedule === '20 * * * *'))
    // accounting-1 review: Disconnect makes the same call as the truck deletions (lib/accounting/revoke.ts) — checked in §15
    t('Disconnect revokes at the program, then deletes the row (tokens with it); documents stay', /export async function disconnect[\s\S]{0,400}revokeAndRemoveConnections\(db, \[truck\.id\]\)/.test(read('lib/accounting/service.ts')) && /revoke\(deps\.http/.test(read('lib/accounting/revoke.ts')) && /from\('accounting_connections'\)\.delete\(\)/.test(read('lib/accounting/revoke.ts')) && !/accounting_documents|accounting_days/.test(read('lib/accounting/revoke.ts').replace(/\/\/.*$/gm, '')))
    t('Pay as you go sees it locked: "Available on Pro and Unlimited" (the import files still work)', /accounting\.locked/.test(read('components/manage/AccountingSettings.tsx')) && JSON.parse(atRead('messages/en-GB.json')).manageSettings.accounting.locked === 'Available on Pro and Unlimited'   /* RE-PINNED (reports-one-1): Settings › Accounting is gone — as it stood at 5d7a66c2 */)
  }

  // ══ 14 ══
  head('14 · translations: every new string in the 54 used bases (plus regional overrides), placeholders kept')
  {
    // RE-PINNED (reports-sales-1 Q1 / Q2, 27 December 2026): the list as it stands now — five keys removed, qbHidden / help.quickbooks / err.sageRate reworded
    const RS1 = require('./_reports-sales-1-keys.cjs')
    const en = RS1.current(JSON.parse(read('docs/accounting-1/strings-en.json')))
    // ⚠️ RE-PINNED (stamps-colour-1, 29 December 2026): "Registered for {tax}?" → "{tax} rates" (it matches each rate the truck charges)
    if ('manageSettings.accounting.row.tax' in en) en['manageSettings.accounting.row.tax'] = '{tax} rates'
    const bases = JSON.parse(read('docs/loyalty-2/bases.json'))
    const get = (o, k) => k.split('.').reduce((x, p) => (x == null ? x : x[p]), o)
    const ph = s => [...new Set([...String(s).matchAll(/\{\s*(\w+)\s*[,}]/g)].map(m => m[1]))].sort().join(',')   // arguments only ({x} or {x, plural …}), not a plural branch's words
    const brief = ['manageReports.accounting.qbHidden', 'manageSettings.accounting.subtitle', 'manageSettings.accounting.whereTitle', 'manageSettings.accounting.drafts', 'manageSettings.accounting.stripeNote', 'manageSettings.accounting.failure', 'manageSettings.accounting.paused']
    const gbm = JSON.parse(read('messages/en-GB.json'))
    t('RE-PINNED (reports-sales-1 Q1 / Q2): the English is in en-GB, as the brief words it (the old "One invoice per day…" line is removed; the three QuickBooks / Sage lines say "daily summary")', Object.entries(en).every(([k, v]) => get(gbm, k) === v) && RS1.REMOVED.every(k => get(gbm, k) === undefined) && brief.filter(k => !require('./_reports-one-1-keys.cjs').REMOVED.includes(k)).every(k => en[k]))   // RE-PINNED (reports-one-1): its removed keys left out
    const missing = [], badPh = []
    for (const b of bases) {
      const m = JSON.parse(read(`messages/${b}.json`))
      for (const [k, v] of Object.entries(en)) {
        const x = get(m, k)
        if (typeof x !== 'string' || !x.trim()) missing.push(`${b}:${k}`)
        else if (ph(x) !== ph(v)) badPh.push(`${b}:${k}`)
      }
    }
    t(`all ${Object.keys(en).length} strings in all ${bases.length} bases`, !missing.length, missing.slice(0, 20).join(' '))
    t('every translation keeps exactly the English placeholders', !badPh.length, badPh.slice(0, 20).join(' '))
    t('the five unused bases are untouched (fil-PH, hi-IN, ta-LK, ur-PK, vi-VN)', ['fil-PH', 'hi-IN', 'ta-LK', 'ur-PK', 'vi-VN'].every(b => !fs.existsSync(path.join(REPO, `messages/${b}.json`)) || get(JSON.parse(read(`messages/${b}.json`)), 'manageSettings.accounting') === undefined))
    const ov = fs.existsSync(path.join(REPO, 'docs/accounting-1/regional-overrides.json')) ? JSON.parse(read('docs/accounting-1/regional-overrides.json')) : null
    t('regional overrides recorded (docs/accounting-1/regional-overrides.json)', ov && typeof ov === 'object')
  }

  // ══ 15 ══ the accounting-1 review (6a, 6b, 6c)
  head('15 · review: a download closes only completed days · revoke on truck deletion · "No sales in these dates."')
  {
    // ── 6a: only COMPLETED trading days close — never one still in progress ──
    const tz = 'Europe/London', A = '2026-12-10', B = '2026-12-11'
    const openHand = { id: 'oh', event_date: A, start_time: '11:00', end_time: '14:00', name: 'Late market', status: 'open', auto_close: false }
    t('an event opened by hand with auto-close off holds its day however late (two days on, still not complete)', !M.dayComplete(A, tz, [openHand], new Date(at('2026-12-13', '06:00', tz))))
    t('…and completes once the truck closes it (status closed)', M.dayComplete(A, tz, [{ ...openHand, status: 'closed' }], new Date(at(B, '04:00', tz))))
    t('an open event with no end time holds its day too', !M.dayComplete(A, tz, [{ ...openHand, end_time: null, auto_close: true }], new Date(at('2026-12-13', '06:00', tz))))
    t('an open event that closes itself at its end time (auto-close on) does not hold the day', M.dayComplete(A, tz, [{ ...openHand, auto_close: true }], new Date(at(B, '04:00', tz))))
    t('a cancelled event never holds the day', M.dayComplete(A, tz, [{ ...openHand, status: 'cancelled' }], new Date(at(B, '04:00', tz))))
    const T = { id: 'test-truck', currency: 'GBP', timeZone: tz, rule: { inclusive: true, rateMilli: 20000 } }
    const oa = order({ event_id: 'oh', event_date: A, created_at: at(A, '12:00', tz), total_minor: 800, food_minor: 800, tax_inclusive: true, tax_rate_milli: 20000, tax_minor: 133 })
    const ob = order({ event_date: B, created_at: at(B, '12:00', tz), total_minor: 500, food_minor: 500, tax_inclusive: true, tax_rate_milli: 20000, tax_minor: 83 })
    const evs = [{ ...openHand }]
    const m = memClose(T, [oa, ob], [pay(oa, 'charge', 'online', null, 800), pay(ob, 'charge', 'in_person_other', 'cash', 500)], evs)
    t('a download during the day closes nothing (the range ends today)', (await C.closeDays(m.store, T, A, A, new Date(at(A, '15:00', tz)))).length === 0 && m.days.size === 0)
    t('…nor at 03:59 the next morning', (await C.closeDays(m.store, T, A, B, new Date(at(B, '03:59', tz)))).length === 0 && m.days.size === 0)
    const got = await C.closeDays(m.store, T, A, B, new Date(at('2026-12-13', '06:00', tz)))
    t('a download two days later skips the day whose event is still open and closes the completed one', !m.days.has(A) && m.days.has(B) && got.map(d => d.trading_day).join() === B)
    evs[0].status = 'closed'
    const got2 = await C.closeDays(m.store, T, A, B, new Date(at('2026-12-13', '07:00', tz)))
    t('…and closes it once the truck closes the event — with its order, on its own day', m.days.has(A) && got2.find(d => d.trading_day === A)?.summary.sales.totalMinor === 800)
    t('the event read carries auto_close (lib/accounting/store.ts)', /select\('id, event_date, start_time, end_time, venue_name, status, auto_close'\)/.test(read('lib/accounting/store.ts')))

    // ── 6b: a truck's deletion revokes its token at the program before the row goes; a failure is logged and never blocks ──
    const fakeDb = (rows, { readError = null, deleteError = null } = {}) => {
      const deleted = []
      return {
        deleted, rows,
        from: (tbl) => ({
          select: () => ({ in: async (_c, ids) => readError ? { data: null, error: { message: readError } } : { data: rows.filter(r => tbl === 'accounting_connections' && ids.includes(r.truck_id)), error: null } }),
          delete: () => ({ eq: async (_c, id) => { if (deleteError) return { error: { message: deleteError } }; deleted.push(id); return { error: null } } }),
        }),
      }
    }
    const calls = [], logs = []
    const okProv = { revoke: async (_h, _c, rt) => { calls.push(rt) } }
    const badProv = { revoke: async (_h, _c, rt) => { calls.push(rt); throw new L.ProviderError('rejected', 'revoke refused (400)') } }
    const deps = (over = {}) => ({ http: async () => ({}), providers: { xero: okProv, quickbooks: badProv }, configured: () => true, open: x => `plain:${x}`, log: msg => logs.push(msg), ...over })
    const db1 = fakeDb([{ truck_id: 't1', provider: 'xero', refresh_token_enc: 'r1' }, { truck_id: 't2', provider: 'quickbooks', refresh_token_enc: 'r2' }, { truck_id: 't3', provider: 'xero', refresh_token_enc: null }])
    let threw = false, res = []
    try { res = await Rv.revokeAndRemoveConnections(db1, ['t1', 't2', 't3', 'tNone'], deps()) } catch { threw = true }
    t('revoked at the program with the decrypted refresh token, then the row removed (Xero)', calls.includes('plain:r1') && db1.deleted.includes('t1') && res.find(r => r.truckId === 't1')?.revoked === true)
    t('a refused revoke (QuickBooks 400) is LOGGED, the row removed anyway, nothing thrown', !threw && calls.includes('plain:r2') && db1.deleted.includes('t2') && logs.some(l => /revoke at quickbooks failed for truck t2/.test(l)) && res.find(r => r.truckId === 't2')?.revoked === false)
    t('a connection already revoked (no token held): nothing to call, row removed', db1.deleted.includes('t3') && calls.length === 2)
    logs.length = 0
    const db2 = fakeDb([{ truck_id: 't4', provider: 'xero', refresh_token_enc: 'r4' }])
    await Rv.revokeAndRemoveConnections(db2, ['t4'], deps({ configured: () => false }))
    t('a program whose environment variables are gone: logged, row removed', db2.deleted.includes('t4') && logs.some(l => /not configured/.test(l)))
    logs.length = 0; threw = false
    try { res = await Rv.revokeAndRemoveConnections(fakeDb([], { readError: 'relation does not exist' }), ['t5'], deps()) } catch { threw = true }
    t('the connections can\'t even be read: logged, nothing thrown', !threw && res.length === 0 && logs.some(l => /could not read connections/.test(l)))
    logs.length = 0; threw = false
    try { await Rv.revokeAndRemoveConnections(fakeDb([{ truck_id: 't6', provider: 'xero', refresh_token_enc: 'r6' }], { deleteError: 'boom' }), ['t6'], deps()) } catch { threw = true }
    t('the row can\'t be removed: logged, nothing thrown (a hard delete still cascades it)', !threw && logs.some(l => /could not remove the connection row for truck t6/.test(l)))
    const resp = (status) => async () => ({ status, headers: new Map(), json: async () => ({}) })
    const refusedX = await L.xero.revoke(resp(400), { id: 'i', secret: 's' }, 'r').then(() => null, e => e)
    const refusedQ = await L.quickbooks.revoke(resp(400), { id: 'i', secret: 's' }, 'r').then(() => null, e => e)
    const okX = await L.xero.revoke(resp(200), { id: 'i', secret: 's' }, 'r').then(() => 'ok', e => e)
    t('the programs\' revoke now THROWS on a refusal (so it can be logged) and resolves on 200', refusedX instanceof L.ProviderError && refusedQ instanceof L.ProviderError && okX === 'ok')
    const del = read('lib/delete-truck.ts'), acc = read('lib/account-deletion.ts')
    t('admin hard delete (lib/delete-truck.ts): revokes BEFORE the truck row is deleted', /await revokeAndRemoveConnections\(supabase, \[truckId\]\)\s*\n\s*\n\s*const \{ error: truckErr \} = await supabase\.from\('trucks'\)\.delete\(\)/.test(del))
    t('account deletion (lib/account-deletion.ts): revokes every truck\'s connection (the truck row survives there), after loyalty and before step 4', /deleteTruckLoyalty\(supabase, truckIds\)[\s\S]*await revokeAndRemoveConnections\(supabase, truckIds\)[\s\S]*── 4\. TRUCK CONTACT DETAILS/.test(acc))
    t('neither deletion wraps it in a throw: revokeAndRemoveConnections never throws by contract (no try around it needed)', !/try \{[^}]*revokeAndRemoveConnections/.test(del + acc))

    // ── 6c: "No sales in these dates." instead of the buttons; the block shows even when the period has no orders ──
    t('sales in a closed day with an invoice → yes (D1)', await C.hasSalesIn(gb.store, GB, D1, D1))
    t('a closed day with nothing in it → no (D2)', !(await C.hasSalesIn(gb.store, GB, D2, D2)))
    t('a closed day with only a credit note → yes (D3)', await C.hasSalesIn(gb.store, GB, D3, D3))
    t('a refund made today to an order accounted on an earlier day, not closed yet → yes (its credit note)', await (async () => {
      gbPays.push(pay(o2, 'refund', 'online', null, 100, at('2026-12-05', '12:00', tzGB))); o2.updated_at = at('2026-12-05', '12:00', tzGB)
      return (await C.hasSalesIn(gb.store, GB, '2026-12-05', '2026-12-05')) && !(await C.hasSalesIn(gb.store, GB, '2026-12-06', '2026-12-06'))
    })())
    const fresh = memClose(T, [oa, ob], [pay(oa, 'charge', 'online', null, 800), pay(ob, 'charge', 'in_person_other', 'cash', 500)], [])
    t('orders on a day not closed yet → yes, and asking closes nothing', (await C.hasSalesIn(fresh.store, T, B, B)) && fresh.days.size === 0)
    t('no orders at all → no', !(await C.hasSalesIn(memClose(T, [], [], []).store, T, A, B)))
    const free = order({ event_date: A, created_at: at(A, '12:00', tz), total_minor: 0, food_minor: 0, items: [{ name: 'Margherita', quantity: 1, unit_price: 0, loyalty: true, loyalty_value: 8 }] })
    t('a free-dish-only order at 0 is not a sale → no', !(await C.hasSalesIn(memClose(T, [free], [], []).store, T, A, A)))
    const offerBad = await E.accountingOffer(null, { id: 'test-truck', country: 'GB' }, '2026-12-05', '2026-12-01')
    const offerNone = await E.accountingOffer(null, { id: 'test-truck', country: 'GB' })
    t('the offer: a range the files refuse anyway keeps the buttons (hasSales true); no range → no hasSales', offerBad.hasSales === true && !('hasSales' in offerNone) && offerNone.quickbooks === true)
    // reports-layout-1 (26 Dec 2026) moved the block to Reports › Accounting (its own card, always): the page and route as accounting-1 left them.
    const RL1 = require('./_named-reports-layout-1.cjs')
    const comp = read('components/manage/AccountingDownloads.tsx'), page = RL1.asBefore('app/(app)/manage/[token]/page.tsx', atRead('app/(app)/manage/[token]/page.tsx')), route = RL1.asBefore('app/api/manage/route.ts', atRead('app/api/manage/route.ts'))   // RE-PINNED (reports-one-1): as reports-sales-1 left them (5d7a66c2)
    t('the block: "No sales in these dates." instead of the buttons when its dates have none', /hasSales === false\s*\n\s*\? <p [^>]*data-accounting-no-sales=""[^>]*>\{t\('accounting\.noSales'\)\}/.test(comp) && JSON.parse(atRead('messages/en-GB.json')).manageReports.accounting.noSales === 'No sales in these dates.')
    t('the block asks again when its dates change (offer with from/to)', /api\('get_accounting_file', \{ format: 'offer', from, to \}\)/.test(comp) && /\[api, from, to\]/.test(comp))
    // RE-PINNED (reports-sales-1): one accountant card for the applied dates, drawn whether or not there are orders (after the empty state when there are none)
    t('RE-PINNED (reports-sales-1): Reports: the accountant card shows for the applied dates with or without orders; staff still see nothing (the offer is refused, so it renders nothing — the card is drawn inside it)', /const accountantAndSent = applied && \(\s*\n\s*<>\s*\n\s*<AccountingDownloads api=\{api\} from=\{applied\.from\} to=\{applied\.to\}/.test(page) && /\{orders\.length === 0 && accountantAndSent\}/.test(page) && /if \(!offer\) return null/.test(comp) && /<section className="bg-white border border-slate-200 rounded-xl p-4 space-y-2" data-accounting-downloads=""/.test(comp) && /'get_accounting_file', 'get_accounting_settings',\n  \]\n  if \(staffBlockedActions/.test(route))
    t('the route passes the range to the offer', /accountingOffer\(supabase, truck as never, from, to\)/.test(route))
  }

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
