#!/usr/bin/env node
// scripts/loyalty-rewards-2-screens.cjs — loyalty-rewards-2 (29 December 2026, docs/loyalty-rewards-2-report.md). MONEY OFF AT THE TRUCK,
// ON SCREEN (GB, en-GB only, laptop 1280 and phone 390): + Add order using a money-off reward ("£3 off") and the money-off fallback ("A free
// dessert" with no dessert on the menu → £6.50 off), and the kitchen card and printed ticket of the order it makes.
//
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · node scripts/loyalty-rewards-2-screens.cjs        SIZES=1280,390 (default)   ONLY=addorder,kitchen
//
// ONE headless Chromium, closed at the end. Nothing is written anywhere: anything not on localhost is aborted, and every POST is answered
// here (never sent).
//   (loyalty-rewards-1-screens' + Add order fixtures, reused: /dashboard/<token> with EVERY /api call answered here.)
//   • SETTINGS (loyalty-rewards-1, not repeated here) — Manage › Settings › Loyalty with /api/manage answered from fixtures (the loyalty-2-screens pattern): a made-up GB truck with
//     Pizza ticked whole and Pasta part-ticked ("1 of 2", its items open), the cap, "Customers see"; ticking a category fills the words in;
//     nothing ticked → "Tick at least one category or item." and loyalty can't be switched on.
//   • CHECKOUT — test-truck's real order page and menu (Pizza Kitchen — never a live truck) on ONE made-up event; the menu answer gets
//     loyalty_on and the reward lookup is answered here ("A free pizza"); the three states: nothing counts / ready / used.
//   • + ADD ORDER — /dashboard/<token> with EVERY /api call answered from fixtures (the loyalty-3-screens pattern): "add one", ready, and
//     used with a £10 cap ("✓ £10.00 off: Nduja & Honey").
//   • KITCHEN — the Orders tab's cards with a free line (LOYALTY badge) and the printed ticket's text ("(LOYALTY)").
// Writes docs/loyalty-rewards-1/<step>-<size>.png (images stay out of git).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const kit = require('./_render-kit.cjs')({ cacheTag: 'loyalty-rewards-2-screens' })
const BASE = process.env.BASE || 'http://localhost:3000'
const OUT = path.join(REPO, 'docs/loyalty-rewards-2')
const SIZES = (process.env.SIZES || '1280,390').split(',')
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const J = JSON.stringify
const want = s => !ONLY || ONLY.includes(s)
fs.mkdirSync(OUT, { recursive: true })

let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)

const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const SIZE = { 1280: { width: 1280, height: 800 }, 390: { width: 390, height: 844, phone: true } }
const TZ = 'Europe/London'
const TIME = { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
async function newPage(browser, size, native) {
  const S = SIZE[size]
  const ua = (S.phone ? pw.devices['iPhone 13'].userAgent : MAC_UA) + (native ? ' HatchGrabNativeApp' : '')
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: S.width, height: S.height }, deviceScaleFactor: S.phone ? 2 : 1, isMobile: !!S.phone, hasTouch: !!S.phone, userAgent: ua, locale: 'en-GB', timezoneId: TZ })
  const page = await ctx.newPage()
  await page.addInitScript(() => {
    const t0 = Date.now(); const ab = AbortController.prototype.abort
    AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) }
    try { localStorage.setItem('hg_trial_reminder_shown', new Date().toDateString()) } catch { /* private */ }
  })
  return { ctx, page }
}
const hidePortal = page => page.evaluate(() => { document.querySelectorAll('nextjs-portal').forEach(e => { e.style.display = 'none' }) }).catch(() => {})
const shot = async (page, name, size, sel) => { await hidePortal(page); const p = path.join(OUT, `${name}-${size}.png`); if (sel) await page.locator(sel).first().screenshot({ path: p }).catch(() => page.screenshot({ path: p })); else await page.screenshot({ path: p }) }
const txtOf = async (page, sel) => ((await page.locator(sel).first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim()
const noSideways = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)
const local = u => u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1'

// ══ + ADD ORDER AND THE KITCHEN ═══════════════════════════════════════════════════════════════════════════════════════════
const fmtD = (d, o) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o }).format(d)
const now = new Date()
const ymdOf = d => fmtD(d, { year: 'numeric', month: '2-digit', day: '2-digit' }).split('/').reverse().join('-')
const hmOf = d => fmtD(d, { hour: '2-digit', minute: '2-digit', hour12: false })
const plus = mins => new Date(now.getTime() + mins * 60_000)
const TODAY = ymdOf(now)
const TRUCK_ID = 'lr2-dash-truck'
const TOKEN = 'lr2-dash-fixture'
const START = ymdOf(plus(-30)) === TODAY ? hmOf(plus(-30)) : '00:05'
const END = ymdOf(plus(300)) === TODAY ? hmOf(plus(300)) : '23:55'
const EV = { id: 'ev-lr2', truck_id: TRUCK_ID, event_date: TODAY, venue_name: 'Market Square', venue_address: null, address: null, town: 'Royston', postcode: 'SG8 7AA',
  start_time: `${START}:00`, end_time: `${END}:00`, status: 'open', auto_open: false, auto_close: false, opened_at: plus(-30).toISOString(), closed_at: null,
  confirmed_at: plus(-1440).toISOString(), customer_note: null, notes: null, source: null, van_id: 'van-1', collection_interval_mins: 5, paused_until: null,
  extra_wait_mins: 0, order_ready_override: null, is_private: false, private_name: null, event_type_id: null, overlap_dismissed_at: null }
const dashTruck = () => ({ id: TRUCK_ID, name: 'Test Kitchen (loyalty-rewards-2)', slug: 'lr2-dash', dashboard_token: TOKEN, country: 'GB', currency: 'GBP',
  money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
  show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
  plan: 'pro', trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
  phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs', delivery_available: false,
  loyalty_panel: { on: true, target: 8, rewardType: 'free_item', rewardLabel: 'A free pizza' } })
const MENU_ITEMS = [['Margherita', 9.5, 'Pizza'], ['Pepperoni', 11, 'Pizza'], ['Nduja & Honey', 12.5, 'Pizza'], ['Garlic Bread', 4.5, 'Sides'], ['Dough Balls', 5, 'Sides'], ['San Pellegrino', 2.5, 'Drinks']]
  .map(([name, price, category], i) => ({ id: `item-${i}`, name, description: '', price, category, available: true, stock_remaining: null, allergens: [], dietary: [], spiciness: null, modifierGroups: [] }))
const MENU = { truck: { id: TRUCK_ID, name: 'Test Kitchen (loyalty-rewards-2)', money: { currency: 'GBP', locale: 'en-GB' }, time: TIME },
  menu: { categories: ['Pizza', 'Sides', 'Drinks'].map((n, i) => ({ id: `cat-${i}`, name: n, prep_secs: 0, batch_size: null, allowNotes: false, modifierGroups: [], subcategories: [] })), items: MENU_ITEMS, upsell_rules: [], bundles: [] } }
const ORDER = (n, key, name, items, status) => ({ id: n, order_key: key, customer_name: name, customer_phone: null, customer_email: null, slot: hmOf(plus(10 + n * 5)), event_date: TODAY, event_id: EV.id,
  van_id: 'van-1', status, currency: 'GBP', country: 'GB', items, deals: [], total: items.reduce((a, i) => a + i.unit_price * i.quantity, 0), total_minor: Math.round(items.reduce((a, i) => a + i.unit_price * i.quantity, 0) * 100),
  notes: null, paid_at: null, collected_at: null, created_at: plus(-10).toISOString(), placed_at: plus(-10).toISOString(), payment_status: null, amount_paid: null, buzzer_number: null })
// loyalty-rewards-2: the two walk-ups as the server now stores them (scripts/loyalty-rewards-2.cjs B1/B3 prove the figures): money off is a
// fixed discount — discount_code LOYALTY:<reward>:dash-<order key>, discount_amt, the lower total — exactly as an online money-off order.
const OFF = (n, key, name, items, offMajor) => {
  const o = ORDER(n, key, name, items, 'confirmed'); const sub = o.total
  return { ...o, customer_email: `${name.toLowerCase()}@example.com`, subtotal: sub, discount_amt: offMajor, discount_code: `LOYALTY:00000000-0000-4000-8000-0000000000e${n % 10}:dash-${key}`,
    total: Math.round((sub - offMajor) * 100) / 100, total_minor: Math.round((sub - offMajor) * 100) }
}
const ORDERS = [
  OFF(53, 'a0000000-0000-4000-8000-000000000053', 'Dana', [{ name: 'Margherita', quantity: 1, unit_price: 9.5 }, { name: 'Garlic Bread', quantity: 1, unit_price: 4.5 }], 3),
  OFF(54, 'a0000000-0000-4000-8000-000000000054', 'Eli', [{ name: 'Pepperoni', quantity: 1, unit_price: 11 }, { name: 'Dough Balls', quantity: 1, unit_price: 5 }], 6.5),
]
const LOOKUP = {
  'money@example.com': { state: 'found', cardId: '00000000-0000-4000-8000-0000000000a2', stamps: 0, target: 8, alreadyThisVisit: false,
    ready: { rewardId: '00000000-0000-4000-8000-0000000000e3', label: '£3 off', type: 'amount_off', covered: [], single: null, capMinor: null, amountMinor: 300, fallback: false } },
  'dessert@example.com': { state: 'found', cardId: '00000000-0000-4000-8000-0000000000a3', stamps: 0, target: 8, alreadyThisVisit: false,
    ready: { rewardId: '00000000-0000-4000-8000-0000000000e4', label: 'A free dessert', type: 'amount_off', covered: [], single: null, capMinor: null, amountMinor: 650, fallback: true } },
  'big@example.com': { state: 'found', cardId: '00000000-0000-4000-8000-0000000000a4', stamps: 0, target: 8, alreadyThisVisit: false,
    ready: { rewardId: '00000000-0000-4000-8000-0000000000e5', label: '£20 off', type: 'amount_off', covered: [], single: null, capMinor: null, amountMinor: 2000, fallback: false } },
}
async function wireDash(page) {
  const errors = []; const calls = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    if (!local(u)) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/dashboard') return json({ truck: dashTruck(), orders: ORDERS, slots: [], payments: {}, heldAuthorisations: [], paymentFailures: [], effectiveOrderReady: false,
      vanOrderReadyDefault: false, vanShowCookingStep: false, catConfigs: {}, activeVanCount: 1, vanBuzzerCount: null, requiresPin: false, userRole: 'owner', offlinePauseEventId: EV.id, eventType: null })
    if (u.pathname === '/api/events/manage') return json({ events: [EV], order_counts: { [EV.id]: ORDERS.length } })
    if (u.pathname === '/api/events/affected-orders') return json({ orders: [] })
    if (u.pathname === '/api/event-types') return json({ ok: true, types: [] })
    if (u.pathname.startsWith('/api/menu/')) return json(MENU)
    if (u.pathname.startsWith('/api/slots/')) return json({ slots: [], queueByCat: {}, catConfigs: {}, tz: TZ, queryDate: EV.event_date, capacityInputs: null })
    if (u.pathname === '/api/dashboard/action') {
      const b = JSON.parse(req.postData() || '{}'); calls.push(b)
      if (b.action === 'loyalty_lookup') return json({ ok: true, enabled: true, answer: LOOKUP[b.email] ?? { state: 'new' } })
      if (b.action === 'manual') return json({ success: true, ok: true, order: { ...ORDERS[0], order_key: b.manualOrder?.order_key ?? ORDERS[0].order_key } })
      return json({ ok: true })
    }
    if (u.pathname === '/api/manage') return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
    if (u.pathname === '/api/auth/me') return json({ error: 'signed out' }, 401)
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return { errors, calls }
}
const goDash = async page => { await page.goto(`${BASE}/dashboard/${TOKEN}?tab=orders`, { waitUntil: 'domcontentloaded', timeout: 180000 }); await page.waitForSelector('#dashboard-event-bar', { timeout: 120000 }); await page.waitForTimeout(2500) }
/** + Add order with these dishes, the contact section open. */
async function addOrderWith(page, dishes, email = 'money@example.com') {
  await page.locator('button', { hasText: /^\+ Add order|Add order$/ }).first().click(); await page.waitForTimeout(900)
  for (const d of dishes) {
    const rowOf = () => page.locator('div.py-2:visible', { has: page.locator('p', { hasText: new RegExp(`^${d.replace(/[&]/g, '.')}$`) }) }).first()
    const tile = () => page.locator('button:visible', { hasText: d }).first()
    if (!(await rowOf().count()) && !(await tile().count())) {
      const cat = MENU_ITEMS.find(i => i.name === d).category
      await page.locator('button:visible', { hasText: new RegExp(`^${cat}$`, 'i') }).first().click(); await page.waitForTimeout(300)
    }
    // phone: a row with the name and its own "+" button; laptop: the dish's tile
    if (await rowOf().count()) await rowOf().locator('button').last().click()
    else await tile().click()
    await page.waitForTimeout(250)
  }
  if (!(await page.locator('details:visible').filter({ has: page.locator('summary') }).count())) {
    const opener = page.locator('button:visible:enabled', { hasText: /View order|Review order|Checkout|items? ·|Basket|Continue/i }).first()
    if (await opener.count()) { await opener.click(); await page.waitForTimeout(700) }
  }
  const det = page.locator('details:visible').first()
  if (!(await det.evaluate(el => el.open))) { await det.locator('summary').click(); await page.waitForTimeout(400) }
  await page.locator('details:visible input[inputmode=email]').first().fill(email)
  await page.waitForSelector('[data-loyalty-line]:visible', { timeout: 6000 }).catch(() => {}); await page.waitForTimeout(600)
}
async function addorder(browser, size) {
  const W = size
  const lineTxt = page => txtOf(page, '[data-loyalty-line]:visible')
  const state = page => page.locator('[data-loyalty-line]:visible').first().getAttribute('data-loyalty-line').catch(() => null)
  const bodyTxt = async page => (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ')
  {
    const { ctx, page } = await newPage(browser, size, true)
    const { errors, calls } = await wireDash(page)
    try {
      await goDash(page); await addOrderWith(page, ['Margherita', 'Garlic Bread'])
      t(`${W} money off, ready: "🎁 £3 off ready" with "Use it" (was: no Use for money off)`, (await state(page)) === 'ready' && (await lineTxt(page)).startsWith('🎁 £3 off ready') && (await txtOf(page, '[data-loyalty-line-use]:visible')) === 'Use it', await lineTxt(page))
      await shot(page, '1-addorder-money-off-ready', size, 'details[open]')
      await page.locator('[data-loyalty-line-use]:visible').click(); await page.waitForTimeout(600)
      t(`${W} Use: "✓ £3 off added" with "Undo"`, (await state(page)) === 'added' && (await lineTxt(page)).startsWith('✓ £3 off added') && (await txtOf(page, '[data-loyalty-line-undo]:visible')) === 'Undo', await lineTxt(page))
      const off = await txtOf(page, '[data-loyalty-off]:visible')
      t(`${W} …above Total: "£3 off (loyalty reward) -£3.00"; Total 9.50 + 4.50 − 3 = £11.00`, /£3 off \(loyalty reward\)/.test(off) && /-£3\.00/.test(off) && /Total £11\.00/.test(await bodyTxt(page)), { off, body: (await bodyTxt(page)).slice(0, 300) })
      await shot(page, '2-addorder-money-off-used', size)
      const cash = page.locator('button:visible:enabled', { hasText: /Cash/ }).first()
      if (await cash.count()) {
        await cash.click(); await page.waitForTimeout(1200)
        const sent = calls.find(c => c.action === 'manual')
        t(`${W} …placing it sends { use: true, amountMinor: 300 } (the server works it out again)`, sent && J(sent.manualOrder?.loyaltyReward) === J({ use: true, amountMinor: 300 }), sent?.manualOrder?.loyaltyReward ?? 'no manual call')
      } else t(`${W} …a Cash button to place it`, false, 'no Cash button')
      t(`${W} money off: no page error, no sideways scroll`, errors.length === 0 && await noSideways(page), errors.join(' / '))
    } catch (e) { t(`${W} money off: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-money-${W}.png`) }).catch(() => {}) }
    await ctx.close()
  }
  {
    const { ctx, page } = await newPage(browser, size, true)
    const { errors } = await wireDash(page)
    try {
      await goDash(page); await addOrderWith(page, ['Pepperoni', 'Dough Balls'], 'dessert@example.com')
      t(`${W} the fallback, ready: "🎁 A free dessert ready" with "Use it"`, (await state(page)) === 'ready' && (await lineTxt(page)).startsWith('🎁 A free dessert ready'), await lineTxt(page))
      await page.locator('[data-loyalty-line-use]:visible').click(); await page.waitForTimeout(600)
      t(`${W} Use: "✓ £6.50 off: A free dessert"; Total 11 + 5 − 6.50 = £9.50`, (await lineTxt(page)).startsWith('✓ £6.50 off: A free dessert') && /Total £9\.50/.test(await bodyTxt(page)), await lineTxt(page))
      await shot(page, '3-addorder-fallback-used', size)
      t(`${W} fallback: no page error`, errors.length === 0, errors.join(' / '))
    } catch (e) { t(`${W} fallback: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-fallback-${W}.png`) }).catch(() => {}) }
    await ctx.close()
  }
  if (size === '1280') {
    const { ctx, page } = await newPage(browser, size, true)
    const { errors } = await wireDash(page)
    try {
      await goDash(page); await addOrderWith(page, ['San Pellegrino'], 'big@example.com')
      await page.locator('[data-loyalty-line-use]:visible').click(); await page.waitForTimeout(600)
      const off = await txtOf(page, '[data-loyalty-off]:visible')
      t(`${W} £20 off a £2.50 drink: only £2.50 comes off, Total £0.00`, /-£2\.50/.test(off) && /Total £0\.00/.test(await bodyTxt(page)), off)
      await shot(page, '4-addorder-capped-at-food', size)
      t(`${W} capped: no page error`, errors.length === 0, errors.join(' / '))
    } catch (e) { t(`${W} capped: ran to the end`, false, String(e).slice(0, 500)) }
    await ctx.close()
  }
}
async function kitchen(browser, size, T) {
  const W = size
  const { ctx, page } = await newPage(browser, size, true)
  const { errors } = await wireDash(page)
  try {
    await goDash(page)
    const body = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ')
    t(`${W} kitchen: both walk-ups show their lower totals (£11.00, £9.50), as an online money-off order does`, body.includes('£11.00') && body.includes('£9.50') && body.includes('Dana') && body.includes('Eli'), body.slice(0, 500))
    await shot(page, '5-kitchen-cards', size)
    t(`${W} kitchen: no page error`, errors.length === 0, errors.join(' / '))
  } catch (e) { t(`${W} kitchen: ran to the end`, false, String(e).slice(0, 500)) }
  await ctx.close()
  if (size !== '1280') return
  const tk = o => T.buildTicketLines({ id: String(o.id), customer_name: o.customer_name, items: o.items, total: o.total, deals: [], money: { currency: 'GBP', locale: 'en-GB' }, locale: 'en-GB' }, { paper_width: 80 })
  const lines = tk(ORDERS[0]), lines2 = tk(ORDERS[1])
  const text = lines.map(l => l.text ?? '').join('\n'), text2 = lines2.map(l => l.text ?? '').join('\n')
  t('the printed ticket: the dishes as ordered and the lower totals (£11.00, £9.50) — the same as an online money-off order', /£11\.00/.test(text.split('TOTAL')[1] || '') && /£9\.50/.test(text2.split('TOTAL')[1] || '') && /1x Margherita/.test(text) && /1x Garlic Bread/.test(text), text + '\n' + text2)
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const render = ls => ls.map(l => l.divider ? '<hr>' : `<div style="text-align:${l.align === 'center' ? 'center' : 'left'};font-weight:${l.bold ? 700 : 400};font-size:${l.size === 'large' ? 22 : 15}px;${l.invert ? 'background:#000;color:#fff;' : ''}white-space:pre">${esc(l.text ?? ' ')}</div>`).join('')
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#e5e7eb;padding:24px;display:flex;gap:24px;font-family:ui-monospace,Menlo,monospace">${[lines, lines2].map(ls => `<div class="ticket" style="background:#fff;width:470px;padding:16px;box-shadow:0 1px 3px #0003">${render(ls)}</div>`).join('')}</body>`
  const ctx2 = await browser.newContext({ viewport: { width: 1050, height: 700 } }); const p2 = await ctx2.newPage()
  await p2.route('**/*', r => r.abort()); await p2.setContent(html); await p2.screenshot({ path: path.join(OUT, '6-printed-ticket-80mm.png'), fullPage: true })
  await ctx2.close()
}

async function run() {
  const T = want('kitchen') ? await kit.bundle('lr2-ticket', "export { buildTicketLines } from '@/lib/printing/ticket'\nimport '@/lib/i18n/catalog/ticket'", { define: { 'process.env.NODE_ENV': '"production"' } }) : null
  const browser = await pw.chromium.launch()
  try {
    for (const size of SIZES) {
      head(`SIZE ${size}`)
      if (want('addorder')) await addorder(browser, size)
      if (want('kitchen')) await kitchen(browser, size, T)
    }
  } finally { await browser.close() }
  console.log(`\nloyalty-rewards-2-screens: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch(e => { console.error(e); process.exit(1) })
