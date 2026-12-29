#!/usr/bin/env node
// scripts/loyalty-3-screens.cjs — loyalty-3 (26 December 2026, docs/loyalty-3-report.md). THE LOYALTY PANEL, + ADD ORDER'S LOYALTY LINE,
// THE EDIT-ORDER REWARD LINE AND THE CUSTOMER CHECKOUT, ON SCREEN (GB, en-GB only).
//
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · node scripts/loyalty-3-screens.cjs        SIZES=1280,ipad-p,390 (default)   ONLY=panel,line,edit,hidden,checkout
//
// ONE headless Chromium, closed at the end. Nothing is written anywhere: anything not on localhost is aborted.
//   • DASHBOARD — /dashboard/<token> with EVERY /api call answered from fixtures (the loyalty-3-layout pattern): a made-up GB truck,
//     "Test Kitchen (loyalty-3)", on Pro with loyalty on (truck.loyalty_panel) — the panel from the link (laptop), from the ? menu (phone and
//     iPad portrait) and from the line; the list, chips, search, a customer, the three buttons and their confirms, history; the five line
//     states with Use it / Undo; the reward line in Edit order; and the same truck with loyalty hidden (Pay as you go / off).
//   • CHECKOUT — test-truck's real order page and menu (Pizza Kitchen — never a live truck) on ONE made-up event; the menu answer gets
//     loyalty_on; the reward lookup answered here (a ready "Free Margherita" for one email and one phone number); never submitted. Then the
//     confirmation with a ready reward.
// Writes docs/loyalty-3/screens-<step>-<size>.png (images stay out of git).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const BASE = process.env.BASE || 'http://localhost:3000'
const OUT = path.join(REPO, 'docs/loyalty-3')
const SIZES = (process.env.SIZES || '1280,ipad-p,390').split(',')
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const want = s => !ONLY || ONLY.includes(s)
fs.mkdirSync(OUT, { recursive: true })
let LOYALTY_ON = true

let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)

// ── sizes ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const IPAD_UA = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1 HatchGrabNativeApp'
const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 HatchGrabNativeApp'
const SIZE = {
  1024: { width: 1024, height: 768, ua: MAC_UA }, 1280: { width: 1280, height: 800, ua: MAC_UA }, 1512: { width: 1512, height: 982, ua: MAC_UA },
  'ipad-l': { width: 1180, height: 820, ua: IPAD_UA, touch: true }, 'ipad-p': { width: 820, height: 1180, ua: IPAD_UA, touch: true },
  390: { width: 390, height: 844, phone: true },
}

// ── fixtures ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const TZ = 'Europe/London'
const fmt = (d, o) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o }).format(d)
const now = new Date()
const ymdOf = d => fmt(d, { year: 'numeric', month: '2-digit', day: '2-digit' }).split('/').reverse().join('-')
const hmOf = d => fmt(d, { hour: '2-digit', minute: '2-digit', hour12: false })
const plus = mins => new Date(now.getTime() + mins * 60_000)
const TODAY = ymdOf(now)
const TIME = { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
const TRUCK_ID = 'l3-truck'
const TOKEN = 'l3-test-kitchen-fixture'
const START = ymdOf(plus(-30)) === TODAY ? hmOf(plus(-30)) : '00:05'
const END = ymdOf(plus(300)) === TODAY ? hmOf(plus(300)) : '23:55'
const EV = { id: 'ev-l3', truck_id: TRUCK_ID, event_date: TODAY, venue_name: 'Market Square', venue_address: null, address: null, town: 'Royston', postcode: 'SG8 7AA',
  start_time: `${START}:00`, end_time: `${END}:00`, status: 'open', auto_open: false, auto_close: false, opened_at: plus(-30).toISOString(), closed_at: null,
  confirmed_at: plus(-1440).toISOString(), customer_note: null, notes: null, source: null, van_id: 'van-1', collection_interval_mins: 5, paused_until: null,
  extra_wait_mins: 0, order_ready_override: null, is_private: false, private_name: null, event_type_id: null, overlap_dismissed_at: null }
const DELIVERY = { phone: true, online: false, event_id: null, event_off: false, card_ready: true, unit: 'miles', open: 0, format: 'gb', check: 'postcode' }
function dashTruck() {
  return { id: TRUCK_ID, name: 'Test Kitchen (loyalty-3)', slug: 'l3-test-kitchen', dashboard_token: TOKEN, country: 'GB', currency: 'GBP',
    money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
    show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
    plan: 'pro', trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
    phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs',
    delivery_available: true, delivery_radius_m: 8000, delivery_fee_minor: 300, delivery_free_from_minor: null, delivery_min_order_minor: null, delivery_mins: 30,
    delivery_max_per_30: null, delivery_phone_fee_minor: null, delivery: DELIVERY, delivery_display: { unit: 'miles', format: 'gb' },
    ...(LOYALTY_ON ? { loyalty_panel: { on: true, target: 8, rewardType: 'free_item', rewardLabel: 'Free Margherita' } } : {}) }
}
const MENU_ITEMS = [['Margherita', 9.5, 'Pizza'], ['Pepperoni', 11, 'Pizza'], ['Nduja & Honey', 12.5, 'Pizza'], ['Garlic Bread', 4.5, 'Sides'], ['Dough Balls', 5, 'Sides'], ['San Pellegrino', 2.5, 'Drinks']]
  .map(([name, price, category], i) => ({ id: `item-${i}`, name, description: '', price, category, available: true, stock_remaining: null, allergens: [], dietary: [], spiciness: null, modifierGroups: [] }))
const MENU = { truck: { id: TRUCK_ID, name: 'Test Kitchen (loyalty-3)', money: { currency: 'GBP', locale: 'en-GB' }, time: TIME },
  menu: { categories: ['Pizza', 'Sides', 'Drinks'].map((n, i) => ({ id: `cat-${i}`, name: n, prep_secs: 0, batch_size: null, allowNotes: false, modifierGroups: [], subcategories: [] })), items: MENU_ITEMS, upsell_rules: [], bundles: [] } }
const ORDER = (n, key, name, items, status, extra = {}) => ({ id: n, order_key: key, customer_name: name, customer_phone: null, customer_email: null, slot: hmOf(plus(10 + n * 5)), event_date: TODAY, event_id: EV.id,
  van_id: 'van-1', status, currency: 'GBP', country: 'GB', items, deals: [], total: items.reduce((a, i) => a + i.unit_price * i.quantity, 0), total_minor: Math.round(items.reduce((a, i) => a + i.unit_price * i.quantity, 0) * 100),
  notes: null, paid_at: null, collected_at: null, created_at: plus(-10).toISOString(), placed_at: plus(-10).toISOString(), payment_status: null, amount_paid: null, buzzer_number: null, ...extra })
const ORDERS = [
  ORDER(41, 'ok-l3-41', 'Ann', [{ name: 'Margherita', quantity: 2, unit_price: 9.5 }, { name: 'Garlic Bread', quantity: 1, unit_price: 4.5 }], 'confirmed'),
  ORDER(42, 'ok-l3-42', 'Ben', [{ name: 'Pepperoni', quantity: 1, unit_price: 11 }, { name: 'Margherita', quantity: 1, unit_price: 0, loyalty: true }], 'confirmed'),
  ORDER(43, 'ok-l3-43', 'Cara', [{ name: 'Nduja & Honey', quantity: 1, unit_price: 12.5 }, { name: 'San Pellegrino', quantity: 2, unit_price: 2.5 }], 'pending'),
]


// ── the loyalty fixtures ─────────────────────────────────────────────────────────────────────────────────────────────────────
const CARD = { ann: '00000000-0000-4000-8000-0000000000a1', bob: '00000000-0000-4000-8000-0000000000b2', olga: '00000000-0000-4000-8000-0000000000c3' }
const ROWS = [
  { cardId: CARD.ann, name: 'Ann', contact: 'ann@example.com', stamps: 0, target: 8, ready: true, today: true },
  { cardId: CARD.bob, name: 'Bob', contact: '07700 900777', stamps: 3, target: 8, ready: false, today: true },
  { cardId: CARD.olga, name: 'Olga', contact: 'olga@example.com', stamps: 5, target: 8, ready: false, today: false },
]
const LOOK = { colour: '#0F2440', stamp: { kind: 'emoji', emoji: '🍕', src: '/loyalty-emoji/1f355.svg' } }   // ⚠️ RE-PINNED (stamps-colour-1): the colour emoji picture
function customer(id, st) {
  const r = ROWS.find(x => x.cardId === id) || { cardId: id, name: null, contact: 'old@example.com', stamps: 1, target: 8 }
  const ready = id === CARD.ann && !st.used
  return { look: LOOK, cardId: id, name: r.name, contact: r.contact, orders: id === CARD.ann ? 9 : 3, stamps: st.stamps[id] ?? r.stamps, target: 8,
    rewards: ready ? [{ id: '00000000-0000-4000-8000-0000000000e1', label: 'Free Margherita', expiresAt: '2027-12-26T12:00:00.000Z', type: 'free_item' }] : [],
    history: [
      ...st.manual.map(m => ({ kind: m.op === 'add' ? 'stamp_added' : m.op === 'remove' ? 'stamp_removed' : 'reward_used', at: m.at, by: null, label: 'Free Margherita', order: null, manual: true })).reverse(),
      { kind: 'phone_on_other_card', at: '2026-12-25T13:00:00.000Z' },
      { kind: 'reward_earned', at: '2026-12-25T12:30:00.000Z', label: 'Free Margherita' },
      { kind: 'stamp', at: '2026-12-25T12:30:00.000Z', order: '41', market: 'Market Square', reversed: null },
      { kind: 'stamp_added', at: '2026-12-20T12:00:00.000Z', by: 'Sam' },
      { kind: 'stamp', at: '2026-12-18T12:00:00.000Z', order: '17', market: null, reversed: 'refunded' },
    ] }
}
const LOOKUP = {
  'new@example.com': { state: 'new' },
  'found@example.com': { state: 'found', cardId: CARD.bob, stamps: 3, target: 8, alreadyThisVisit: false, ready: null },
  'ready@example.com': { state: 'found', cardId: CARD.ann, stamps: 0, target: 8, alreadyThisVisit: false, ready: { rewardId: '00000000-0000-4000-8000-0000000000e1', label: 'Free Margherita', type: 'free_item', covered: ['Margherita'], single: 'Margherita', capMinor: null, amountMinor: null, fallback: false } },   // ⚠️ RE-PINNED (loyalty-rewards-1): the dishes it covers, not one dish
  'again@example.com': { state: 'found', cardId: CARD.bob, stamps: 4, target: 8, alreadyThisVisit: true, ready: null },
  '07700 900777': { state: 'found', cardId: CARD.bob, stamps: 3, target: 8, alreadyThisVisit: false, ready: null },
}

async function wire(page) {
  const errors = []; const calls = []
  const st = { stamps: {}, manual: [], used: false }
  page.on('pageerror', e => errors.push(e.message))
  await page.addInitScript(() => {
    const t0 = Date.now(); const ab = AbortController.prototype.abort
    AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) }
    try { localStorage.setItem('hg_trial_reminder_shown', new Date().toDateString()) } catch { /* private */ }
  })
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/dashboard') {
      return json({ truck: dashTruck(), orders: ORDERS, slots: [], payments: {}, heldAuthorisations: [], paymentFailures: [], effectiveOrderReady: false,
        vanOrderReadyDefault: false, vanShowCookingStep: false, catConfigs: {}, activeVanCount: 1, vanBuzzerCount: null, requiresPin: false, userRole: 'owner',
        offlinePauseEventId: EV.id, eventType: null })
    }
    if (u.pathname === '/api/events/manage') return json({ events: [EV], order_counts: { [EV.id]: ORDERS.length } })
    if (u.pathname === '/api/events/affected-orders') return json({ orders: [] })
    if (u.pathname === '/api/event-types') return json({ ok: true, types: [] })
    if (u.pathname.startsWith('/api/menu/')) return json(MENU)
    if (u.pathname.startsWith('/api/slots/')) return json({ slots: [], queueByCat: {}, catConfigs: {}, tz: TZ, queryDate: EV.event_date, capacityInputs: null })
    if (u.pathname === '/api/dashboard/action') {
      const b = JSON.parse(req.postData() || '{}'); calls.push(b)
      if (String(b.action).startsWith('loyalty_') && !LOYALTY_ON) return json({ ok: true, enabled: false })
      if (b.action === 'loyalty_lookup') return json({ ok: true, enabled: true, answer: LOOKUP[b.email] ?? (b.phone ? LOOKUP[b.phone.trim()] ?? { state: 'new' } : { state: 'new' }) })
      if (b.action === 'loyalty_panel_list') {
        const q = String(b.q || '').toLowerCase()
        let rows = ROWS.map(r => r.cardId === CARD.ann ? { ...r, ready: !st.used } : r)
        if (q) rows = rows.filter(r => (r.name || '').toLowerCase().includes(q) || (r.contact || '').toLowerCase().includes(q) || (q.replace(/\D/g, '').length >= 3 && (r.contact || '').replace(/\D/g, '').includes(q.replace(/\D/g, '').replace(/^0+/, ''))))
        if (q === 'old@example.com') rows = [{ cardId: '00000000-0000-4000-8000-0000000000d4', name: null, contact: 'old@example.com', stamps: 1, target: 8, ready: false, today: false }]
        else if (!q) rows = rows.filter(r => b.filter === 'all' ? true : b.filter === 'ready' ? r.ready : r.today)
        return json({ ok: true, enabled: true, rows, more: false })
      }
      if (b.action === 'loyalty_panel_customer') {
        const id = b.cardId || (b.phone ? CARD.bob : b.email === 'ready@example.com' ? CARD.ann : null)
        return json({ ok: true, enabled: true, customer: id ? customer(id, st) : null })
      }
      if (b.action === 'loyalty_panel_op') {
        const cur = customer(b.cardId, st)
        let result = 'added'
        if (b.op === 'add') st.stamps[b.cardId] = cur.stamps + 1
        else if (b.op === 'remove') { if (cur.stamps <= 0) result = 'at_zero'; else { st.stamps[b.cardId] = cur.stamps - 1; result = 'removed' } }
        else if (b.op === 'use') { st.used = true; result = 'used' }
        if (result !== 'at_zero') st.manual.push({ op: b.op, at: new Date().toISOString() })
        return json({ ok: true, enabled: true, result, customer: customer(b.cardId, st) })
      }
      return json({ ok: true })
    }
    if (u.pathname === '/api/manage') return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
    if (u.pathname === '/api/auth/me') return json({ error: 'signed out' }, 401)
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return { errors, calls, st }
}

function geometry(sel) {
  const box = document.querySelector(sel)
  if (!box) return null
  const cr = box.getBoundingClientRect()
  const out = []
  for (const el of box.querySelectorAll('*')) {
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue
    if (el.closest('select')) continue
    if (r.left < cr.left - 0.5 || r.right > cr.right + 0.5) out.push(`${el.tagName.toLowerCase()} "${(el.textContent || '').trim().slice(0, 40)}" ${Math.round(r.left)}–${Math.round(r.right)} vs ${Math.round(cr.left)}–${Math.round(cr.right)}`)
  }
  if (cr.right > innerWidth + 0.5 || cr.left < -0.5) out.push(`box ${Math.round(cr.left)}–${Math.round(cr.right)} vs viewport ${innerWidth}`)
  return { out, text: box.innerText.replace(/\s+/g, ' '), width: Math.round(cr.width) }
}
const hidePortal = page => page.evaluate(() => { document.querySelectorAll('nextjs-portal').forEach(e => { e.style.display = 'none' }) }).catch(() => {})

async function newPage(browser, size, customerSide = false) {
  const S = SIZE[size]
  if (customerSide) {   // a customer's ordinary browser (the native-app agent opens the operator app)
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: S.width, height: S.height }, deviceScaleFactor: 1, isMobile: !!S.phone, hasTouch: !!S.phone,
      userAgent: S.phone ? pw.devices['iPhone 13'].userAgent : undefined, locale: 'en-GB', timezoneId: TZ })
    return { ctx, page: await ctx.newPage() }
  }
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: S.width, height: S.height }, deviceScaleFactor: 1,
    isMobile: !!(S.phone || S.touch), hasTouch: !!(S.phone || S.touch), userAgent: S.phone ? pw.devices['iPhone 13'].userAgent + ' HatchGrabNativeApp' : S.ua, locale: 'en-GB', timezoneId: TZ })
  const page = await ctx.newPage()
  return { ctx, page }
}
const shot = async (page, name, size, sel) => { await hidePortal(page); const p = path.join(OUT, `screens-${name}-${size}.png`); if (sel) await page.locator(sel).first().screenshot({ path: p }).catch(() => page.screenshot({ path: p })); else await page.screenshot({ path: p }) }
const go = async page => { await page.goto(`${BASE}/dashboard/${TOKEN}?tab=orders`, { waitUntil: 'domcontentloaded', timeout: 180000 }); await page.waitForSelector('#dashboard-event-bar', { timeout: 120000 }); await page.waitForTimeout(2500) }
const txtOf = async (page, sel) => ((await page.locator(sel).first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim()
const callsOf = (calls, a) => calls.filter(c => c.action === a)
async function openFromMenu(page) {
  const btn = page.locator('button:visible', { hasText: '?' }).last()
  await btn.click(); await page.waitForTimeout(400)
  const item = page.locator('[data-menu-loyalty]:visible')
  if (!(await item.count())) return false
  await item.click(); await page.waitForTimeout(600); return true
}

// ══ THE PANEL ═════════════════════════════════════════════════════════════════════════════════════════════════════════════
async function panel(browser, size) {
  const { ctx, page } = await newPage(browser, size); const W = size
  const { errors, calls } = await wire(page)
  try {
    await go(page)
    // RE-PINNED (loyalty-polish-1, 27 Dec 2026): no "Loyalty" in the link row at any width — the ? menu has it everywhere
    t(`${W} no "Loyalty" link in the row — the ? menu has it`, (await page.locator('[data-loyalty-link]').count()) === 0)
    t(`${W} the ? menu has "Loyalty" and it opens the panel`, await openFromMenu(page))
    await page.waitForSelector('[data-loyalty-panel]', { timeout: 10000 })
    await page.waitForSelector('[data-loyalty-row]', { timeout: 10000 }).catch(() => {})
    await page.waitForTimeout(700)   // the slide-in
    const box = await page.evaluate(() => { const s = document.querySelector('[data-loyalty-panel] > div:last-child') || document.querySelector('[data-loyalty-panel]'); const r = s.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height } })
    t(`${W} ${SIZE[size].phone ? 'a full-height bottom sheet' : 'a 460px panel on the right, full height'} over a dimmed screen`, SIZE[size].phone
      ? box.w >= SIZE[size].width - 1 && box.bottom >= SIZE[size].height - 1 && box.top <= 16
      : Math.abs(box.w - 460) <= 1 && Math.abs(box.right - SIZE[size].width) <= 1 && box.top <= 1 && box.bottom >= SIZE[size].height - 1, box)
    let txt = await txtOf(page, '[data-loyalty-panel]')
    t(`${W} "Loyalty", ✕, "Search name, email or phone", chips Today / Reward ready / All, the footer`, txt.startsWith('Loyalty') && (await page.locator('[data-loyalty-close]').count()) === 1
      && (await page.locator('[data-loyalty-search]').getAttribute('placeholder')) === 'Search name, email or phone'
      && (await page.locator('[data-loyalty-chip]').allInnerTexts()).map(s => s.trim()).join('|') === 'Today|Reward ready|All'
      && (await txtOf(page, '[data-loyalty-footer]')) === 'Can’t find someone? Type their full email or phone number.', txt.slice(0, 300))
    t(`${W} "Today" is the default: Ann and Bob, with "{n} of {target}" and the green "Reward ready" badge on Ann`, callsOf(calls, 'loyalty_panel_list')[0]?.filter === 'today' && (await page.locator('[data-loyalty-row]').count()) === 2
      && txt.includes('ann@example.com') && txt.includes('0 of 8') && txt.includes('3 of 8') && (await page.locator('[data-loyalty-ready-badge]').count()) === 1 && (await txtOf(page, '[data-loyalty-ready-badge]')) === 'Reward ready')
    await shot(page, '1-panel-list', size)
    await page.locator('[data-loyalty-chip]', { hasText: 'All' }).click(); await page.waitForTimeout(600)
    t(`${W} "All": three customers`, (await page.locator('[data-loyalty-row]').count()) === 3 && callsOf(calls, 'loyalty_panel_list').at(-1).filter === 'all')
    await page.locator('[data-loyalty-chip]', { hasText: 'Reward ready' }).click(); await page.waitForTimeout(600)
    t(`${W} "Reward ready": Ann only`, (await page.locator('[data-loyalty-row]').count()) === 1 && (await txtOf(page, '[data-loyalty-row]')).includes('Ann'))
    for (const [q, who] of [['bob', 'Bob'], ['olga@', 'Olga'], ['900777', 'Bob'], ['old@example.com', 'old@example.com']]) {
      await page.locator('[data-loyalty-search]').fill(q); await page.waitForTimeout(900)
      t(`${W} search "${q}" → ${who}${q === 'old@example.com' ? ' (an old full email, not in the list)' : ''}`, callsOf(calls, 'loyalty_panel_list').at(-1).q === q && (await page.locator('[data-loyalty-row]').count()) === 1 && (await txtOf(page, '[data-loyalty-row]')).includes(who))
    }
    await page.locator('[data-loyalty-search]').fill(''); await page.waitForTimeout(800)
    await page.locator('[data-loyalty-chip]', { hasText: 'All' }).click(); await page.waitForTimeout(600)
    await page.locator('[data-loyalty-row]', { hasText: 'Ann' }).click(); await page.waitForSelector('[data-loyalty-oncard]', { timeout: 8000 })
    txt = await txtOf(page, '[data-loyalty-panel]')
    t(`${W} a customer: "‹ All customers", Ann, "ann@example.com · 9 orders", the card, "0 of 8 on this card", "🎁 Free Margherita · ready · use by 26 Dec 2027"`, (await txtOf(page, '[data-loyalty-back]')) === '‹ All customers'
      && (await txtOf(page, '[data-loyalty-name]')) === 'Ann' && (await txtOf(page, '[data-loyalty-meta]')) === 'ann@example.com · 9 orders' && (await txtOf(page, '[data-loyalty-oncard]')) === '0 of 8 on this card'
      && (await page.locator('[data-loyalty-panel] [data-stamp]').count()) === 8 && /Free Margherita · ready · use by .*2027/.test(await txtOf(page, '[data-loyalty-reward]')), txt.slice(0, 400))
    t(`${W} the stamp circles: two rows of 4`, await page.evaluate(() => document.querySelector('[data-loyalty-panel] [data-rows]')?.getAttribute('data-rows')) === '4+4')
    t(`${W} buttons: orange "Use reward now", then "+ Add stamp" and "− Remove stamp"; Remove disabled at 0`, (await txtOf(page, '[data-loyalty-use]')) === 'Use reward now' && (await txtOf(page, '[data-loyalty-add]')) === '+ Add stamp' && (await txtOf(page, '[data-loyalty-remove]')) === '− Remove stamp' && await page.locator('[data-loyalty-remove]').isDisabled()
      && /\bbg-orange-600\b/.test(await page.locator('[data-loyalty-use]').first().getAttribute('class')))
    t(`${W} HISTORY, newest first: phone note, reward earned, stamp with order and market, a manual stamp by Sam, a stamp taken back`, (await page.locator('[data-loyalty-history] li').allInnerTexts()).map(s => s.replace(/\s+/g, ' ')).join(' | ').match(/Phone number also used on another card.*Reward earned · Free Margherita.*Stamp · order #41 · Market Square.*Stamp added · by Sam.*Stamp taken back · order #17 was refunded/) !== null,
      (await page.locator('[data-loyalty-history] li').allInnerTexts()).join(' | '))
    await shot(page, '2-panel-customer', size)
    // Use reward now → confirm → yes
    await page.locator('[data-loyalty-use]').click(); await page.waitForTimeout(200)
    t(`${W} Use reward now: a one-line confirm "Use Free Margherita now?" with Yes / Cancel`, (await txtOf(page, '[data-loyalty-confirm]')).startsWith('Use Free Margherita now?') && (await txtOf(page, '[data-loyalty-confirm]')).includes('Cancel'))
    await shot(page, '3-panel-confirm', size, '[data-loyalty-panel]')
    await page.locator('[data-loyalty-confirm-yes]').click(); await page.waitForTimeout(700)
    t(`${W} …Yes: loyalty_panel_op use, the reward gone, "Reward used · Free Margherita · by Dashboard" at the top of HISTORY`, callsOf(calls, 'loyalty_panel_op').at(-1)?.op === 'use' && (await page.locator('[data-loyalty-reward]').count()) === 0 && (await page.locator('[data-loyalty-use]').count()) === 0
      && (await page.locator('[data-loyalty-history] li').first().innerText()).replace(/\s+/g, ' ').includes('Reward used · Free Margherita · by Dashboard'))
    await page.locator('[data-loyalty-add]').click(); await page.waitForTimeout(200)
    t(`${W} + Add stamp: "Add a stamp to this card?"`, (await txtOf(page, '[data-loyalty-confirm]')).startsWith('Add a stamp to this card?'))
    await page.locator('[data-loyalty-confirm-yes]').click(); await page.waitForTimeout(700)
    t(`${W} …Yes: 1 of 8, "Stamp added · by Dashboard", Remove enabled`, (await txtOf(page, '[data-loyalty-oncard]')) === '1 of 8 on this card' && (await page.locator('[data-loyalty-history] li').first().innerText()).includes('Stamp added · by Dashboard') && !(await page.locator('[data-loyalty-remove]').isDisabled()))
    await page.locator('[data-loyalty-remove]').click(); await page.waitForTimeout(200)
    t(`${W} − Remove stamp: "Remove a stamp from this card?"`, (await txtOf(page, '[data-loyalty-confirm]')).startsWith('Remove a stamp from this card?'))
    await page.locator('[data-loyalty-confirm]').getByText('Cancel').click(); await page.waitForTimeout(200)
    t(`${W} …Cancel: nothing sent`, callsOf(calls, 'loyalty_panel_op').length === 2 && (await page.locator('[data-loyalty-confirm]').count()) === 0)
    await page.locator('[data-loyalty-back]').click(); await page.waitForTimeout(500)
    t(`${W} ‹ All customers: back to the list`, (await page.locator('[data-loyalty-row]').count()) >= 1)
    t(`${W} the Orders screen stays mounted behind it (it keeps updating; the panel only covers it)`, await page.evaluate(() => !!document.getElementById('dashboard-event-bar') && /Ben/.test(document.querySelector('main')?.innerText || document.body.innerText)))
    await page.keyboard.press('Escape'); await page.waitForTimeout(400)
    t(`${W} Escape closes it`, (await page.locator('[data-loyalty-panel]').count()) === 0)
    t(`${W} panel: no page error, no sideways scroll`, errors.length === 0 && !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), errors.join(' / '))
  } catch (e) { t(`${W} panel: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-panel-${W}.png`) }).catch(() => {}) }
  await ctx.close()
}

// ══ + ADD ORDER'S LOYALTY LINE ════════════════════════════════════════════════════════════════════════════════════════════
async function openContact(page) {
  await page.locator('button', { hasText: /^\+ Add order|Add order$/ }).first().click(); await page.waitForTimeout(900)
  const det = page.locator('details:visible').filter({ has: page.locator('summary') })
  if (!(await det.count())) {
    // phone: add a dish and open the sheet
    const row = page.locator('div.py-2:visible', { has: page.locator('p', { hasText: /^Pepperoni$/ }) }).first()
    if (await row.count()) { await row.locator('button[title]').first().click(); await page.waitForTimeout(300) }
    const opener = page.locator('button:visible:enabled', { hasText: /View order|Review order|Checkout|items? ·|Basket|Continue/i }).first()
    if (await opener.count()) { await opener.click(); await page.waitForTimeout(700) }
  } else {
    const b = page.locator('button:visible', { hasText: 'Pepperoni' }).first(); if (await b.count()) { await b.click(); await page.waitForTimeout(300) }
  }
  const d = page.locator('details:visible').first()
  t('the "Email / phone / notes" section starts closed, and no loyalty line shows while it is closed', !(await d.evaluate(el => el.open)) && (await page.locator('[data-loyalty-line]:visible').count()) === 0)
  await d.locator('summary').click(); await page.waitForTimeout(400)
}
async function line(browser, size) {
  const { ctx, page } = await newPage(browser, size); const W = size
  const { errors, calls } = await wire(page)
  try {
    await go(page); await openContact(page)
    const email = page.locator('details:visible input[inputmode=email]').first(), tel = page.locator('details:visible input[inputmode=tel]').first()
    const lineTxt = async () => (await txtOf(page, '[data-loyalty-line]:visible'))
    const state = async () => page.locator('[data-loyalty-line]:visible').first().getAttribute('data-loyalty-line').catch(() => null)
    await email.fill('pia@exam'); await page.waitForTimeout(900)
    t(`${W} half an email → no lookup, no line`, callsOf(calls, 'loyalty_lookup').length === 0 && (await page.locator('[data-loyalty-line]:visible').count()) === 0)
    await email.fill('new@example.com'); await page.waitForSelector('[data-loyalty-line]:visible', { timeout: 5000 }).catch(() => {})
    t(`${W} "✓ New loyalty card · first stamp when collected" — straight away, debounced (one lookup)`, (await lineTxt()) === '✓ New loyalty card · first stamp when collected' && callsOf(calls, 'loyalty_lookup').length === 1, await lineTxt())
    const geo = await page.evaluate(() => { const vis = sel => [...document.querySelectorAll(sel)].find(x => x.getClientRects().length); const l = vis('[data-loyalty-line]'); const e = vis('details[open] input[inputmode=email]'); const p = vis('details[open] input[inputmode=tel]'); if (!l || !e) return null; const r = l.getBoundingClientRect(), re = e.getBoundingClientRect(), rp = p ? p.getBoundingClientRect() : re; return { full: Math.abs(r.width - l.parentElement.getBoundingClientRect().width) <= 2, below: r.top >= Math.max(re.bottom, rp.bottom) - 1 } })
    t(`${W} one full-width line directly under the email and phone fields`, geo && geo.full && geo.below, geo)
    await shot(page, '4-line-new', size, 'details[open]')
    await email.fill('found@example.com'); await page.waitForTimeout(1000)
    t(`${W} "✓ Loyalty card found · 3 of 8 · stamp added when collected"`, (await lineTxt()) === '✓ Loyalty card found · 3 of 8 · stamp added when collected')
    await email.fill('again@example.com'); await page.waitForTimeout(1000)
    t(`${W} "✓ Loyalty card found · already got a stamp for this visit"`, (await lineTxt()) === '✓ Loyalty card found · already got a stamp for this visit')
    await email.fill('ready@example.com'); await page.waitForTimeout(1000)
    // ⚠️ RE-PINNED (review-fixes-1, 26 December 2026): the ready state drops "✓ Loyalty card found ·" so it fits one line at tablet widths
    t(`${W} "🎁 Free Margherita ready" with an orange "Use it"`, (await lineTxt()).startsWith('🎁 Free Margherita ready') && (await txtOf(page, '[data-loyalty-line-use]:visible')) === 'Use it' && /\bbg-orange-600\b/.test(await page.locator('[data-loyalty-line-use]:visible').first().getAttribute('class')))
    await shot(page, '5-line-ready', size, 'details[open]')
    await page.locator('[data-loyalty-line-use]:visible').click(); await page.waitForTimeout(500)
    const body = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ')
    // ⚠️ RE-PINNED (loyalty-rewards-1, 29 December 2026): Use adds the one ticked dish to the basket and marks it free — "✓ Free: Margherita",
    // the LOYALTY badge with its price crossed out and "Free" under the line (docs/loyalty-rewards-1-report.md)
    t(`${W} Use it: Margherita in the basket with the LOYALTY badge, its price crossed out and "Free"; the line reads "✓ Free: Margherita" with "Undo"`, (await state()) === 'added' && (await lineTxt()).startsWith('✓ Free: Margherita') && (await txtOf(page, '[data-loyalty-line-undo]:visible')) === 'Undo'
      && (await page.locator('[data-basket-loyalty]:visible').count()) >= 1 && (await txtOf(page, '[data-basket-loyalty]:visible')).includes('LOYALTY') && /Free/.test(await txtOf(page, '[data-basket-loyalty]:visible')), body.slice(0, 400))
    await shot(page, '6-line-added', size)
    await page.locator('[data-loyalty-line-undo]:visible').click(); await page.waitForTimeout(400)
    t(`${W} Undo: the free dish leaves the basket; "Use it" again`, (await page.locator('[data-basket-loyalty]:visible').count()) === 0 && (await state()) === 'ready')
    await email.fill(''); await tel.fill('07700 900777'); await page.waitForTimeout(1100)
    t(`${W} a phone number alone finds the card`, (await lineTxt()) === '✓ Loyalty card found · 3 of 8 · stamp added when collected' && callsOf(calls, 'loyalty_lookup').at(-1).phone)
    await page.locator('[data-loyalty-line-open]:visible').click(); await page.waitForSelector('[data-loyalty-oncard]', { timeout: 8000 }).catch(() => {})
    t(`${W} tapping the line (not the button) opens the Loyalty panel straight to that customer`, (await page.locator('[data-loyalty-panel]').count()) === 1 && callsOf(calls, 'loyalty_panel_customer').at(-1)?.cardId === CARD.bob && (await txtOf(page, '[data-loyalty-name]')) === 'Bob')
    await page.locator('[data-loyalty-close]').click(); await page.waitForTimeout(400)
    t(`${W} line: no page error`, errors.length === 0, errors.join(' / '))
  } catch (e) { t(`${W} line: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-line-${W}.png`) }).catch(() => {}) }
  await ctx.close()
}

// ══ EDIT ORDER: THE REWARD LINE ═══════════════════════════════════════════════════════════════════════════════════════════
async function edit(browser, size) {
  const { ctx, page } = await newPage(browser, size); const W = size
  const { errors } = await wire(page)
  try {
    await go(page)
    t(`${W} the order card shows the free dish with the LOYALTY badge (no other change)`, (await page.evaluate(() => document.body.innerText)).includes('LOYALTY'))
    // Ben's card (#42, with the free Margherita): its "✏ Edit" ghost button
    const clicked = await page.evaluate(() => {
      const btns = [...document.querySelectorAll('button')].filter(b => /✏\s*Edit/.test(b.textContent || '') && b.getClientRects().length)
      for (const b of btns) { let el = b; for (let i = 0; i < 12 && el; i++) { el = el.parentElement; if (el && /\bBen\b/.test(el.innerText || '') && !/\bAnn\b/.test(el.innerText || '')) { b.click(); return true } } }
      return false
    })
    await page.waitForTimeout(900)
    if (!clicked) await page.screenshot({ path: path.join(OUT, `debug-edit-${W}.png`) })
    const row = page.locator('[data-edit-reward-line]:visible')
    if (!(await row.count())) { t(`${W} edit: the reward line row is shown`, false, 'no [data-edit-reward-line] — could not open Edit order'); await page.screenshot({ path: path.join(OUT, `debug-edit-${W}.png`) }); await ctx.close(); return }
    t(`${W} the reward line: Margherita, LOYALTY, £0.00 — no price box, no +`, (await row.innerText()).includes('Margherita') && (await row.innerText()).includes('LOYALTY') && (await row.locator('input').count()) === 0 && (await row.locator('button', { hasText: '+' }).count()) === 0)
    await row.locator('button').first().click(); await page.waitForTimeout(300)
    t(`${W} −: "Remove the free Margherita? The customer gets their reward back." with Remove / Keep`, (await txtOf(page, '[data-edit-reward-confirm]')).startsWith('Remove the free Margherita? The customer gets their reward back.') && (await txtOf(page, '[data-edit-reward-confirm]')).includes('Keep'))
    await shot(page, '7-edit-reward', size)
    t(`${W} edit: no page error`, errors.length === 0, errors.join(' / '))
  } catch (e) { t(`${W} edit: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-edit-${W}.png`) }).catch(() => {}) }
  await ctx.close()
}

// ══ HIDDEN: PAY AS YOU GO / LOYALTY OFF ═══════════════════════════════════════════════════════════════════════════════════
async function hidden(browser, size) {
  LOYALTY_ON = false
  const { ctx, page } = await newPage(browser, size); const W = size
  const { errors, calls } = await wire(page)
  try {
    await go(page)
    t(`${W} hidden: no "Loyalty" link`, (await page.locator('[data-loyalty-link]').count()) === 0)
    await page.locator('button:visible', { hasText: '?' }).last().click(); await page.waitForTimeout(400)
    t(`${W} hidden: no "Loyalty" in the ? menu`, (await page.locator('[data-menu-loyalty]').count()) === 0)
    await page.keyboard.press('Escape'); await page.mouse.click(5, SIZE[size].height - 5); await page.waitForTimeout(300)
    await openContact(page)
    await page.locator('details:visible input[inputmode=email]').first().fill('ready@example.com'); await page.waitForTimeout(1200)
    t(`${W} hidden: no loyalty line and no lookup`, (await page.locator('[data-loyalty-line]').count()) === 0 && callsOf(calls, 'loyalty_lookup').length === 0)
    t(`${W} hidden: no page error`, errors.length === 0, errors.join(' / '))
  } catch (e) { t(`${W} hidden: ran to the end`, false, String(e).slice(0, 500)) }
  await ctx.close()
  LOYALTY_ON = true
}

// ══ CUSTOMER CHECKOUT ═════════════════════════════════════════════════════════════════════════════════════════════════════
const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())
const [yy, mm, dd] = today.split('-')
const EVENT = { id: '00000000-0000-4000-8000-00000000a301', date: `${dd}/${mm}/${yy}`, date_iso: today, date_friendly: 'Today', start_time: '00:00', end_time: '23:59', venue_name: 'Screens Market', village: 'Cambridge', postcode: 'CB2 3NJ', notes: '', status: 'open', collection_interval_mins: 5 }
// ⚠️ RE-PINNED (loyalty-rewards-1): the lookup's new shape — the dishes it covers, the one dish (Use adds it), the cap
const OFFER = { type: 'free_item', label: 'Free Margherita', covered: ['Margherita'], single: 'Margherita', capMinor: 1000, amountMinor: null, fallback: false }
const ORDER_KEY = 'l3screensorderkey01'
const confirmation = () => ({ id: 41, status: 'confirmed', truck_name: 'Pizza Kitchen', truck_logo: null, slot: '18:30', requested_slot: '18:30', asap_estimate: null,
  items: [{ name: 'Garlic bread', quantity: 1, unit_price: 3.5, modifiers: [] }], deals: [], total: 3.5, charges: null, payment_status: 'unpaid', customer_email: 'sam@example.com',
  money: { currency: 'GBP', locale: 'en-GB' }, time: { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }, order_type: 'collection',
  loyalty: { truckName: 'Pizza Kitchen', colour: '#0F2440', stamp: { kind: 'emoji', emoji: '🍕', src: '/loyalty-emoji/1f355.svg' }, perVisit: true, wallet: { apple: null, google: null },
    card: { stamps: 0, target: 8, left: 8, alreadyThisVisit: true, stampedThisOrder: true, ready: { label: 'Free Margherita', expiresAt: null } },
    reward: { type: 'free_item', label: 'Free Margherita', dish: 'Margherita', amountMinor: null } } })
async function checkout(browser, size) {
  const { ctx, page } = await newPage(browser, size, true); const W = size
  const errors = []; const posts = []; const asks = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/events') return json({ truck_slug: 'test-truck', truck_name: 'Pizza Kitchen', events: [EVENT], next_event: null, time: { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' } })
    if (u.pathname.startsWith('/api/menu/') && req.method() === 'GET') { const r = await route.fetch(); const d = await r.json(); if (d && d.truck) d.truck.loyalty_on = true; else if (d) d.loyalty_on = true; return json(d, r.status()) }
    if (u.pathname === '/api/orders/loyalty-reward') { const b = JSON.parse(req.postData() || '{}'); asks.push(b); return json({ reward: b.email === 'sam@example.com' || (b.phone && b.phone.replace(/\D/g, '').endsWith('7700900444')) ? OFFER : null }) }
    if (u.pathname === `/api/orders/${ORDER_KEY}`) return json(confirmation())
    if (u.pathname === '/api/delivery/check') return route.continue()
    if (req.method() !== 'GET') { posts.push(u.pathname); return json({ error: 'not sent (loyalty-3-screens)' }, 503) }
    return route.continue()
  })
  try {
    await page.goto(`${BASE}/trucks/test-truck/order?event_id=${EVENT.id}`, { waitUntil: 'domcontentloaded', timeout: 240000 })
    await page.getByText('Garlic bread', { exact: true }).first().waitFor({ timeout: 180000 })
    const row = page.locator(':is(div,li,article)').filter({ has: page.getByText('Garlic bread', { exact: true }) }).filter({ has: page.getByRole('button', { name: /Add/ }) }).last()
    await row.scrollIntoViewIfNeeded(); await row.getByRole('button', { name: /Add/ }).first().click(); await page.waitForTimeout(800)
    await page.getByRole('button', { name: /Review & order/ }).click(); await page.waitForTimeout(1200)
    const body0 = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ')
    t(`${W} the email hint reads "for your confirmation and loyalty card" (loyalty on)`, body0.includes('for your confirmation and loyalty card'), body0.slice(0, 600))
    t(`${W} no "Stamp card: … · 1 per visit" line anywhere at checkout`, !/stamp card/i.test(body0) && !/1 per visit/.test(body0))
    const emailBox = page.locator('input[type=email]').first()
    await emailBox.fill('nobody@example.com'); await page.waitForTimeout(1500)
    t(`${W} no ready reward → nothing shown`, (await page.locator('[data-loyalty-ready]').count()) === 0 && asks.length >= 1)
    await emailBox.fill(''); const tel = page.locator('input[type=tel]').first()
    await tel.fill('07700 900444'); await page.waitForSelector('[data-loyalty-ready]', { timeout: 8000 }).catch(() => {})
    t(`${W} found by the phone number: one row "🎁 Free Margherita is ready" with an orange "Use it"`, (await page.locator('[data-loyalty-ready]').count()) === 1 && (await txtOf(page, '[data-loyalty-ready]')).startsWith('🎁 Free Margherita is ready') && asks.at(-1).phone && !asks.at(-1).email
      && /\bbg-orange-600\b/.test(await page.locator('[data-loyalty-use]').first().getAttribute('class')))
    await tel.fill(''); await emailBox.fill('sam@example.com'); await page.waitForSelector('[data-loyalty-ready]', { timeout: 8000 }).catch(() => {})
    const pos = await page.evaluate(() => { const e = document.querySelector('input[type=email]').getBoundingClientRect(), r = document.querySelector('[data-loyalty-ready]').getBoundingClientRect(); return { gap: r.top - e.bottom } })
    t(`${W} …and by email; the row sits directly under the email field`, (await page.locator('[data-loyalty-ready]').count()) === 1 && pos.gap >= 0 && pos.gap < 60, pos)
    await shot(page, '8-checkout-ready', size, '[data-loyalty-box]')
    await page.locator('[data-loyalty-use]').click(); await page.waitForTimeout(600)
    const body = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ')
    // ⚠️ RE-PINNED (loyalty-rewards-1): the used row names the free item — "Free: Margherita"
    t(`${W} Use it: the green row "Free: Margherita" with "Undo"`, (await txtOf(page, '[data-loyalty-added]')).startsWith('Free: Margherita') && (await txtOf(page, '[data-loyalty-remove]')) === 'Undo'
      && /\bbg-green-50\b/.test(await page.locator('[data-loyalty-added]').getAttribute('class')))
    t(`${W} …and in the order summary at the top ("2 ITEMS"): "Margherita (loyalty reward)" priced "Free"`, /\b2 items\b/i.test(body) && (await txtOf(page, '[data-loyalty-line]')).includes('Margherita (loyalty reward)') && (await txtOf(page, '[data-loyalty-line]')).includes('Free'), body.slice(0, 500))
    await shot(page, '9-checkout-added', size)
    await page.locator('[data-loyalty-remove]').click(); await page.waitForTimeout(500)
    t(`${W} Undo: the free line is gone; "Use it" again`, (await page.locator('[data-loyalty-line]').count()) === 0 && (await page.locator('[data-loyalty-use]').count()) === 1)
    t(`${W} checkout: nothing posted but the lookups`, posts.length === 0, posts.join(', '))
    await page.goto(`${BASE}/trucks/test-truck/order?confirm=${ORDER_KEY}`, { waitUntil: 'domcontentloaded', timeout: 240000 })
    await page.waitForSelector('[data-order-loyalty]', { timeout: 120000 }); await page.waitForTimeout(600)
    const c = await txtOf(page, '[data-order-loyalty]')
    t(`${W} confirmation with a ready reward: "Your reward is ready: Free Margherita" first, then "Next reward: 8 stamps to go"; never "0 stamps · …"`, c.includes('Your reward is ready: Free Margherita') && c.includes('Next reward: 8 stamps to go') && c.indexOf('Your reward is ready') < c.indexOf('Next reward') && !/\b0 stamps\b/.test(c), c)
    t(`${W} confirmation: "Pizza Kitchen loyalty card", navy card, circles in two rows of 4`, c.includes('Pizza Kitchen loyalty card') && await page.evaluate(() => getComputedStyle(document.querySelector('[data-order-loyalty] [data-stamp-card]')).backgroundColor) === 'rgb(15, 36, 64)' && await page.evaluate(() => document.querySelector('[data-order-loyalty] [data-rows]')?.getAttribute('data-rows')) === '4+4')
    await shot(page, '10-confirmation-ready', size, '[data-order-loyalty]')
    t(`${W} checkout: no page error`, errors.length === 0, errors.join(' / '))
  } catch (e) { t(`${W} checkout: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-checkout-${W}.png`) }).catch(() => {}) }
  await ctx.close()
}

async function run() {
  const browser = await pw.chromium.launch()
  try {
    for (const size of SIZES) {
      head(`SIZE ${size}`)
      if (want('panel')) await panel(browser, size)
      if (want('line')) await line(browser, size)
      if (want('edit')) await edit(browser, size)
      if (want('hidden')) await hidden(browser, size)
      if (want('checkout') && (size === '1280' || size === '390')) await checkout(browser, size)
    }
  } finally { await browser.close() }
  console.log(`\nloyalty-3-screens: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch(e => { console.error(e); process.exit(1) })
