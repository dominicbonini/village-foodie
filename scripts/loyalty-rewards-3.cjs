#!/usr/bin/env node
// scripts/loyalty-rewards-3.cjs — loyalty-rewards-3 (29 December 2026, docs/loyalty-rewards-3-report.md). Logic only: no browser, no database.
// "Loyalty reward −£3.00" when an order used a MONEY-OFF loyalty reward (loyalty-rewards-2 Q1 = A), on every surface that shows the order:
//   1 · lib/loyalty/reward-line.ts — when the line shows (a 'LOYALTY:' marker and an amount) and when it never does (a promo code, a free item)
//   2 · the printed ticket (one renderer for Bluetooth and wired): just above TOTAL, in the adjustments' style, at 58 mm and 80 mm; a label too
//       long for 58 mm wraps with the amount right-aligned; an order without one prints exactly what it printed; a free item keeps "(LOYALTY)"
//   3 · the kitchen card / KDS, the confirmation page and /api/orders/[id] (source checks — the screens harness shows them)
//   4 · the customer's email (HTML and text) through the real formatConfirmationEmail; every send site passes the stored code
//   5 · the words: the four keys in en-GB and every used base, the same word in each
//   node scripts/loyalty-rewards-3.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const REPO = path.resolve(__dirname, '..')
// ⚠️ NOT _render-kit's bundle: it serves an older pinned en-GB (the language-phase overlay), so this round's words would read as their keys.
// The real messages/*.json, built as production builds them: the bundled message files and the full formatter (a development bundle reads
// messages/*.json from disk precompiled — i18n-dev-reload — which only Next's format-only formatter reads; emails-i18n-1 does the same).
async function bundle(tag, entry) {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const res = await esbuild.build({
    stdin: { contents: entry, resolveDir: REPO, loader: 'tsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', target: 'node20',
    logLevel: 'silent', alias: { '@': REPO }, loader: { '.css': 'empty', '.svg': 'text', '.png': 'empty', '.jpg': 'empty' },
    external: ['react', 'react-dom', 'react/jsx-runtime', 'next', 'next/*', 'puppeteer-core', '@sparticuz/chromium', 'sharp'],
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'lr3-stubs', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'server-only', namespace: 'lr3' }))
      b.onLoad({ filter: /.*/, namespace: 'lr3' }, () => ({ loader: 'js', contents: '' }))
    } }],
  })
  const dir = path.join(REPO, 'node_modules/.cache/loyalty-rewards-3'); fs.mkdirSync(dir, { recursive: true })
  const out = path.join(dir, `${tag}.cjs`); fs.writeFileSync(out, res.outputFiles[0].text)
  return require(out)
}
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const J = JSON.stringify

let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  🔴 ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : J(detail)).slice(0, 900)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)

const GBP = { currency: 'GBP', locale: 'en-GB' }
const TIME = { timeZone: 'Europe/London', locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
const TRUCK = (over = {}) => ({ id: 'test-truck', name: 'Pizza Kitchen', money: GBP, time: TIME, ...over })
// £9.50 + £4.50 of dishes, £3 off → £11.00 (loyalty-rewards-2's walk-up)
const ORDER = (over = {}) => ({ id: '12', order_key: 'k-12', customer_name: 'Sam', customer_phone: null, customer_email: null, slot: '12:30',
  event_date: '2026-12-29', event_id: 'ev-1', van_id: null, status: 'confirmed', currency: 'GBP', country: 'GB', notes: null, deals: [],
  items: [{ name: 'Margherita', quantity: 1, unit_price: 9.5 }, { name: 'Garlic Bread', quantity: 1, unit_price: 4.5 }],
  total: 11, discount_code: 'LOYALTY:00000000-0000-4000-8000-000000000001:dash-k-12', discount_amt: 3, ...over })
const NO_REWARD = { discount_code: null, discount_amt: 0, total: 14 }

;(async () => {
  const B = await bundle('lr3', [
    "export { loyaltyMoneyOff, isLoyaltyCode, LOYALTY_CODE_PREFIX } from '@/lib/loyalty/reward-line'",
    "export { buildTicketLines, renderTicket } from '@/lib/printing/ticket'",
    "export { mapOrderToTicket } from '@/lib/printing/mapOrderToTicket'",
    "export { formatConfirmationEmail } from '@/lib/email'",
    "import '@/lib/i18n/catalog/ticket'",
  ].join('\n'))

  // ══ 1 ══
  head('1 · when the line shows (lib/loyalty/reward-line.ts)')
  {
    const off = B.loyaltyMoneyOff
    t('a money-off reward online or at the truck (LOYALTY:<reward>:<ref>, £3) → 3', off({ discount_code: 'LOYALTY:r-1:abc', discount_amt: 3 }) === 3)
    t('an offline replay (LOYALTY:offline:<ref>) → the amount kept', off({ discount_code: 'LOYALTY:offline:ref-1', discount_amt: 2.5 }) === 2.5)
    t('the amount as the database sends a numeric ("3.00") → 3', off({ discount_code: 'LOYALTY:r-1:abc', discount_amt: '3.00' }) === 3)
    t('a promo code → nothing (it is not a loyalty reward)', off({ discount_code: 'SUMMER10', discount_amt: 3 }) === 0)
    t('no code (a free item, or no reward) → nothing', off({ discount_code: null, discount_amt: 0 }) === 0 && off({ discount_amt: 3 }) === 0 && off(null) === 0)
    t('a marker with nothing taken off → nothing', off({ discount_code: 'LOYALTY:r-1:abc', discount_amt: 0 }) === 0)
    const co = read('lib/loyalty/checkout.ts')
    t('one marker rule: lib/loyalty/checkout.ts re-exports it from reward-line (no second definition)', /import \{ LOYALTY_CODE_PREFIX, isLoyaltyCode \} from '\.\/reward-line'/.test(co) && !/export const LOYALTY_CODE_PREFIX/.test(co) && !/export const isLoyaltyCode/.test(co))
    t('the helper is client-safe (no server-only, no database)', !/server-only|supabase/.test(read('lib/loyalty/reward-line.ts').replace(/\/\/.*$/gm, '')))
  }

  // ══ 2 ══
  head('2 · the printed ticket (Bluetooth and wired share buildTicketLines / renderTicket)')
  const ticket = (order, truck, paper) => B.mapOrderToTicket({ order, truck, event: null, ledgerRows: [], printedLabel: '29 Dec 12:00' })
  const lines = (order, truck, paper) => B.buildTicketLines(ticket(order, truck), { paper_width: paper, show_phone: false }).map(l => l.text ?? (l.divider ? '----' : ''))
  {
    const m = ticket(ORDER(), TRUCK())
    t('the one mapper: reward { label "Loyalty reward", amount 3 }', J(m.reward) === J({ label: 'Loyalty reward', amount: 3 }), m.reward)
    t('…and none for an order without one, a promo code or a free item', ticket(ORDER(NO_REWARD), TRUCK()).reward === undefined
      && ticket(ORDER({ discount_code: 'SUMMER10' }), TRUCK()).reward === undefined
      && ticket(ORDER({ discount_code: null, discount_amt: 0, items: [{ name: 'Pepperoni', quantity: 1, unit_price: 0, loyalty: true }] }), TRUCK()).reward === undefined)
    for (const [paper, width] of [[80, 48], [58, 32]]) {
      const L = lines(ORDER(), TRUCK(), paper)
      const i = L.findIndex(s => s.startsWith('Loyalty reward'))
      const want = 'Loyalty reward' + ' '.repeat(width - 'Loyalty reward'.length - '-£3.00'.length) + '-£3.00'
      t(`${paper} mm: "${want.replace(/ {2,}/, ' … ')}" — the full ${width} columns, amount right-aligned`, L[i] === want, L.slice(Math.max(0, i - 2), i + 2))
      t(`${paper} mm: just above TOTAL £11.00`, i > 0 && /^TOTAL +£11\.00$/.test(L[i + 1]), L.slice(i, i + 2))
      t(`${paper} mm: nothing past the paper's edge, no "?" (an ASCII "-", never "−")`, L.every(s => s.length <= width) && !L[i].includes('?') && !L[i].includes('−'))
      const without = lines(ORDER({ ...NO_REWARD, total: 11 }), TRUCK(), paper)
      t(`${paper} mm: the same order without a reward prints every other line unchanged (only the one line added)`, J(L.filter((_, k) => k !== i)) === J(without), { L, without })
      const bytesWithout = B.renderTicket(ticket(ORDER({ ...NO_REWARD, total: 11 }), TRUCK()), { paper_width: paper, show_phone: false })
      const bytesPromo = B.renderTicket(ticket(ORDER({ discount_code: 'SUMMER10', discount_amt: 3 }), TRUCK()), { paper_width: paper, show_phone: false })
      t(`${paper} mm: a promo-code order's bytes are those of an order with no discount (no line)`, Buffer.from(bytesWithout).equals(Buffer.from(bytesPromo)))
    }
    // a free item keeps its own line and gets no reward line
    const free = lines(ORDER({ discount_code: null, discount_amt: 0, total: 4.5, items: [{ name: 'Pepperoni', quantity: 1, unit_price: 0, loyalty: true }, { name: 'Garlic Bread', quantity: 1, unit_price: 4.5 }] }), TRUCK(), 80)
    t('a free item: "1x Pepperoni (LOYALTY)" as before, no "Loyalty reward" line', free.some(s => /Pepperoni.*\(LOYALTY\)/.test(s)) && !free.some(s => s.startsWith('Loyalty reward')), free)
    // a capped free item: what's left to pay on its own line, no reward line
    const capped = lines(ORDER({ discount_code: null, discount_amt: 0, total: 6.25, items: [{ name: 'Pepperoni', quantity: 1, unit_price: 1.75, loyalty: true }, { name: 'Garlic Bread', quantity: 1, unit_price: 4.5 }] }), TRUCK(), 80)
    t('a capped free item: "(LOYALTY)" with what\'s left to pay (£1.75), no reward line', capped.some(s => /Pepperoni.*\(LOYALTY\).*£1\.75$/.test(s) || /Pepperoni.*\(LOYALTY\)/.test(s)) && capped.some(s => /£1\.75$/.test(s)) && !capped.some(s => s.startsWith('Loyalty reward')), capped)
    // the longest used translation on 58 mm wraps, amount on its last line
    const plL = lines(ORDER(), TRUCK({ time: { ...TIME, locale: 'pl-PL' } }), 58)
    const iPl = plL.findIndex(s => s.startsWith('Nagroda'))
    t('58 mm, Polish ("Nagroda z karty lojalnościowej", 30 letters): wraps, the amount right-aligned on its last line, every line ≤ 32', iPl >= 0 && plL.every(s => s.length <= 32) && /-£3\.00$/.test(plL[iPl + 1]) && !/£/.test(plL[iPl]), plL.slice(iPl, iPl + 3))
    // the truck's currency: yen, no decimals
    const jp = lines(ORDER({ currency: 'JPY', country: 'JP', discount_amt: 300, total: 1100, items: [{ name: 'Ramen', quantity: 1, unit_price: 1400 }] }), TRUCK({ money: { currency: 'JPY', locale: 'ja-JP' }, time: { ...TIME, locale: 'en-GB' } }), 80)
    const jl = jp.find(s => s.startsWith('Loyalty reward')) || ''
    t('the order\'s currency: £3.00 for GBP, 300 yen with no decimals for JPY ("-JPY 300", as the ticket prints yen)', /-JPY 300$/.test(jl) || /-¥300$/.test(jl), jl)
  }

  // ══ 3 ══
  head('3 · the kitchen card / KDS, the confirmation page, /api/orders/[id] (source)')
  {
    const oc = read('components/dashboard/OrderCard.tsx')
    t('OrderCard: the line from loyaltyMoneyOff, hidden in Cook (!hideAmounts), on the dashboard card and the KDS (no cardStyle gate)',
      /const rewardOff = loyaltyMoneyOff\(order\)/.test(oc) && /\{!hideAmounts && rewardOff > 0 && \(/.test(oc) && /data-loyalty-reward-line/.test(oc) && /t\('loyaltyReward'\)/.test(oc) && /−\{amount\(rewardOff\)\}/.test(oc))
    const pg = read('app/(app)/trucks/[slug]/order/page.tsx')
    t('confirmation page: "Loyalty reward −£3.00" above Total, from the frozen checkout (a promo code is not a reward) and from the order link',
      /rewardOff=\{!appliedCode && loyaltyDiscount \? discountAmt : 0\}/.test(pg) && /rewardOff=\{Number\(\(confirmOrder as \{ loyaltyRewardOff\?: unknown \}\)\.loyaltyRewardOff\) \|\| 0\}/.test(pg)
      && /\{rewardOff > 0 && \([\s\S]{0,200}t\('loyalty\.reward'\)[\s\S]{0,200}−\{amount\(rewardOff\)\}[\s\S]{0,200}t\('total'\)/.test(pg))
    const api = read('app/api/orders/[id]/route.ts')
    t('/api/orders/[id]: reads discount_code + discount_amt, answers the AMOUNT only (never the code), and only on such an order',
      /discount_code,\s*\n\s*discount_amt,/.test(api) && /\.\.\.\(loyaltyMoneyOff\(order\) > 0 \? \{ loyaltyRewardOff: loyaltyMoneyOff\(order\) \} : \{\}\)/.test(api) && !/discount_code: order\.discount_code/.test(api))
    const tp = read('app/(app)/dev/ticket-preview/page.tsx')
    t('/dev/ticket-preview: a "Loyalty reward" scenario, and its field check derived from the stored marker, not the helper', /key: 'loyalty'/.test(tp) && /\['reward', /.test(tp) && !/from '@\/lib\/loyalty\/reward-line'/.test(tp))
  }

  // ══ 4 ══
  head('4 · the customer\'s email (formatConfirmationEmail, HTML and text)')
  {
    const base = { orderId: '12', orderKey: 'k-12', truckName: 'Pizza Kitchen', customerName: 'Sam', slot: '12:30', notes: null, autoAccepted: true, phoneCountry: 'GB', money: GBP, time: TIME,
      items: [{ name: 'Margherita', quantity: 1, unit_price: 9.5, modifiers: [] }, { name: 'Garlic Bread', quantity: 1, unit_price: 4.5, modifiers: [] }], deals: [] }
    const m = B.formatConfirmationEmail({ ...base, discountAmt: 3, discountCode: 'LOYALTY:r-1:abc', total: 11 })
    const iR = m.html.indexOf('Loyalty reward'), iT = m.html.indexOf('>Total<')
    t('HTML: a "Loyalty reward" row with "−£3.00", just above Total £11.00', iR > 0 && iT > iR && m.html.slice(iR, iT).includes('−£3.00') && m.html.includes('£11.00'), m.html.slice(Math.max(0, iR - 80), iR + 300))
    t('text: "Loyalty reward: −£3.00" on the line before "Total: £11.00"', m.text.includes('Loyalty reward: −£3.00\nTotal: £11.00'), m.text.slice(0, 500))
    const ready = B.formatConfirmationEmail({ ...base, discountAmt: 3, discountCode: 'LOYALTY:r-1:abc', total: 11, variant: 'ready' })
    t('the ready email carries the same row', ready.html.includes('Loyalty reward') && ready.text.includes('Loyalty reward: −£3.00'))
    const plain = B.formatConfirmationEmail({ ...base, discountAmt: 0, total: 14 })
    const promo = B.formatConfirmationEmail({ ...base, discountAmt: 3, discountCode: 'SUMMER10', total: 11 })
    const legacy = B.formatConfirmationEmail({ ...base, discountAmt: 3, total: 11 })
    t('no reward, a promo code, or a caller that passes no code: no row (as before)', ![plain, promo, legacy].some(x => x.html.includes('Loyalty reward') || x.text.includes('Loyalty reward')))
    const free = B.formatConfirmationEmail({ ...base, items: [{ name: 'Pepperoni', quantity: 1, unit_price: 0, modifiers: [], loyalty: true }], discountAmt: 0, total: 0 })
    t('a free item: "Pepperoni (loyalty reward)" as before, no money row', free.html.includes('Pepperoni (loyalty reward)') && !/Loyalty reward/.test(free.html))
    const src = { action: read('app/api/dashboard/action/route.ts'), submit: read('app/api/orders/submit/route.ts'), promote: read('lib/payments/promote-draft.ts') }
    const calls = Object.values(src).reduce((n, s) => n + (s.match(/formatConfirmationEmail\(\{/g) || []).length, 0)
    const codes = Object.values(src).reduce((n, s) => n + (s.match(/^\s*discountCode: [^\n]+loyalty-rewards-3/gm) || []).length, 0)
    t(`every customer-email send site passes the stored code (${codes} of ${calls})`, calls === 7 && codes === 7, { calls, codes })
    t('the walk-up email passes the walk-up\'s own marker; the time-change email reads discount_code', /discountCode: walkupDiscountCode/.test(src.action) && /notes,discount_amt,discount_code,/.test(src.action))
  }

  // ══ 5 ══
  head('5 · the words')
  {
    const UNUSED = new Set(['fil-PH', 'hi-IN', 'ta-LK', 'ur-PK', 'vi-VN'])
    const files = fs.readdirSync(path.join(REPO, 'messages')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5))
    const bases = files.filter(l => !UNUSED.has(l) && JSON.parse(read(`messages/${l}.json`)).order?.loyalty?.rewardLine)
    const bad = []
    for (const l of bases) {
      const d = JSON.parse(read(`messages/${l}.json`))
      const w = [d.ticket?.loyaltyReward, d.orderCard?.loyaltyReward, d.emailCustomer?.loyaltyReward, d.order?.loyalty?.reward]
      if (w.some(x => typeof x !== 'string' || !x.trim()) || new Set(w).size !== 1) bad.push(`${l}: ${J(w)}`)
    }
    t(`en-GB "Loyalty reward" in ticket, orderCard, emailCustomer and order.loyalty.reward`, (() => { const d = JSON.parse(read('messages/en-GB.json')); return [d.ticket.loyaltyReward, d.orderCard.loyaltyReward, d.emailCustomer.loyaltyReward, d.order.loyalty.reward].every(x => x === 'Loyalty reward') })())
    t(`every used language base (${bases.length}: en-GB + 54) has the four keys, the same word in each`, bases.length === 55 && bad.length === 0, bad)
    const overridden = files.filter(l => !bases.includes(l) && !UNUSED.has(l)).filter(l => { const d = JSON.parse(read(`messages/${l}.json`)); return d.order?.loyalty?.rewardLine || d.emailCustomer?.loyaltyLine })
    t('no regional file overrides the reward wording, so every regional override inherits its base\'s word', overridden.length === 0, overridden)
    t('the five unused bases are left alone', [...UNUSED].every(l => !fs.existsSync(path.join(REPO, `messages/${l}.json`)) || JSON.parse(read(`messages/${l}.json`)).ticket?.loyaltyReward === undefined))
    t('the ticket word is plain ASCII in English, as every ticket word is (the printer gets one byte a letter)', /^[\x20-\x7E]+$/.test(JSON.parse(read('messages/en-GB.json')).ticket.loyaltyReward))
  }

  console.log(`\n${fail ? '🔴' : '✓'} loyalty-rewards-3: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error('🔴', e); process.exit(1) })
