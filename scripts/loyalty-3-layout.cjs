#!/usr/bin/env node
// scripts/loyalty-3-layout.cjs — loyalty-3 (26 December 2026, docs/loyalty-3-report.md). STEP 0 AND THE END: + Add order and the Orders
// screen, ON THE REAL DASHBOARD, before and after the build, at 1024, 1280, 1512, iPad landscape, iPad portrait and 390.
//
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · node scripts/loyalty-3-layout.cjs before     (or: after)          SIZES=1024,1280,1512,ipad-l,ipad-p,390 (default)
//       website-features-1: `after` serves capacity slots (the closed picker's checks, item 8a); `NO_SLOTS=1 … after` serves none, as `before`
//       did, and is the run whose delivery column is compared with `before`.
//
// /dashboard/<token> on the dev server, ONE headless Chromium, EVERY /api call answered here from fixtures (the forecast-ui-1-screens
// pattern): a made-up GB copy of the test truck, "Test Kitchen (loyalty-3)", with an open market, three orders (one with a free loyalty
// dish) and a six-dish menu. Nothing reaches a database or any other service — anything not on localhost is aborted.
// Shots (docs/loyalty-3/<phase>-<shot>-<size>.png, the viewport as the operator sees it):
//   orders · add-pickup-empty · add-pickup-6 · add-pickup-6-contact · add-delivery-empty · add-delivery-6 · add-delivery-6-contact
// Measures (docs/loyalty-3/<phase>-measures.json): the header, tab row and event bar heights; the tab row's overflow; Add order's right-hand
// column from "Total" to the bottom of the closed contact section; and, BEFORE only, a PROBE — a "Loyalty" link put into the right-hand link
// row (a copy of "Kitchen screen" with its words changed) to see whether the row would still fit or grow.
// `after` also compares with `before`: with the contact section closed, + Add order and Orders must not gain any height.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const BASE = process.env.BASE || 'http://localhost:3000'
const OUT = path.join(REPO, 'docs/loyalty-3')
const PHASE = process.argv[2] === 'after' ? 'after' : 'before'
const SIZES = (process.env.SIZES || '1024,1280,1512,ipad-l,ipad-p,390').split(',')
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
fs.mkdirSync(OUT, { recursive: true })

let pass = 0, fail = 0
const fails = []
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; fails.push(name); console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600)}` : ''}`) } }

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
    // AFTER: Pro with loyalty on, so the Loyalty link (and, in a sheet, the ? menu item) are really there
    ...(PHASE === 'after' ? { loyalty_panel: { on: true, target: 8, rewardType: 'free_item', rewardLabel: 'Free Margherita' } } : {}) }
}
// website-features-1 item 8a (AFTER only): capacity slots, so + Add order draws the capacity picker (the one whose closed box now shows only
// the time) — every 5 minutes from about 15 minutes ahead for 2 hours, the last one an after-closing (grace) time. No capacity inputs, so
// every dot is green: the grace time is the one that carries the (amber) warning triangle.
const SLOTS = (() => {
  if (PHASE !== 'after' || process.env.NO_SLOTS) return []   // NO_SLOTS=1: the before fixture (no capacity slots), for the height comparison
  const first = Math.ceil((now.getTime() + 15 * 60_000) / 300_000) * 300_000
  const out = []
  for (let i = 0; i <= 24; i++) {
    const d = new Date(first + i * 300_000); if (ymdOf(d) !== TODAY) break
    const hm = hmOf(d); out.push({ collection_time: hm, production_slot: hm, current_orders: 0, max_orders: 10, available: true, is_past: false, too_soon: false, is_grace: i === 24 })
  }
  return out
})()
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

async function wire(page) {
  const errors = []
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
    if (u.pathname.startsWith('/api/slots/')) return json({ slots: SLOTS, queueByCat: {}, catConfigs: {}, tz: TZ, queryDate: EV.event_date, capacityInputs: null })
    if (u.pathname === '/api/dashboard/action') {
      const b = JSON.parse(req.postData() || '{}')
      if (b.action === 'loyalty_lookup' || b.action === 'loyalty_panel_list') return json({ ok: true, enabled: false })
      return json({ ok: true })
    }
    if (u.pathname === '/api/manage') return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
    if (u.pathname === '/api/auth/me') return json({ error: 'signed out' }, 401)
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return errors
}

/** The header, tab row and event bar; the tab row's overflow; the link row's right edge. */
function measureChrome() {
  const bar = document.getElementById('dashboard-event-bar')
  const tabRow = bar ? bar.previousElementSibling : null
  const header = tabRow ? tabRow.previousElementSibling : null
  const scroller = tabRow ? tabRow.firstElementChild : null
  const r = el => (el ? Math.round(el.getBoundingClientRect().height) : null)
  return { header: r(header), tabRow: r(tabRow), eventBar: r(bar), tabOverflow: scroller ? scroller.scrollWidth - scroller.clientWidth : null,
    firstCardTop: (() => { const c = [...document.querySelectorAll('main *')].find(e => /Ann|Ben|Cara/.test(e.textContent || '') && e.children.length === 0); return c ? Math.round(c.getBoundingClientRect().top) : null })() }
}
/** + Add order's right-hand column: from the "Total" row (or, empty, the name box / delivery card) to the bottom of the closed contact section. */
function measureAdd() {
  const det = [...document.querySelectorAll('details')].find(d => d.getClientRects().length && d.querySelector('summary') && /contact|email/i.test(d.querySelector('summary').textContent || ''))
  if (!det) return null
  const col = det.parentElement
  const first = col.firstElementChild
  const top = first.getBoundingClientRect().top
  return { column: Math.round(det.getBoundingClientRect().bottom - top), contactOpen: det.open, nameAndTime: (() => {
    const name = col.querySelector('input[type=text]:not([inputmode])'); const sel = col.querySelector('select')
    if (!name || !sel) return null
    const a = name.getBoundingClientRect(), b = sel.getBoundingClientRect()
    // loyalty-3 5a: do the longest slot labels still read fully in the closed picker? (text width vs the select's width less pl-3 + pr-9)
    const cs = getComputedStyle(sel); const ctx = document.createElement('canvas').getContext('2d'); ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
    const room = Math.round(b.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight))
    const labels = ['⚡ ASAP', '⚡ ASAP — 18:45', '\u2007 18:30 🟢', '× 18:30 🟠❗ Pizza 3/4 · Not enough time', '\u2007 18:30 🟡 Pizza 3/4', '× 18:30 🟢 Not enough time', '⚠️ 21:05 · After closing', '⚡ ASAP — over capacity (no slot fits)']
    const fit = labels.map(l => ({ l, w: Math.round(ctx.measureText(l).width) })).map(o => ({ ...o, fits: o.w <= room }))
    // website-features-1 item 8a: the closed box shows only the time (the span over the select) — its words, and whether they are cut
    const over = col.querySelector('[data-slot-closed]'); const words = over ? over.querySelector('.truncate') : null
    const closed = over ? { text: words.textContent, warn: over.getAttribute('data-slot-closed'), cut: words.scrollWidth > words.clientWidth + 1, selectColor: cs.color } : null
    return { sameRow: Math.abs(a.top - b.top) < 2, nameW: Math.round(a.width), timeW: Math.round(b.width), room, cut: fit.filter(o => !o.fits).map(o => `${o.l} (${o.w}px)`), closed }
  })() }
}
/** BEFORE only: a "Loyalty" link in the link row — a copy of Kitchen screen with its words changed, put before it. */
function probeLoyaltyLink() {
  const btn = [...document.querySelectorAll('button')].find(b => /Kitchen screen/.test(b.textContent || '') && b.closest('.ml-auto'))
  if (!btn) return { present: false }
  const bar = document.getElementById('dashboard-event-bar'); const tabRow = bar.previousElementSibling; const scroller = tabRow.firstElementChild
  const before = { h: Math.round(tabRow.getBoundingClientRect().height), overflow: scroller.scrollWidth - scroller.clientWidth }
  const c = btn.cloneNode(true); c.firstChild.textContent = 'Loyalty'; c.setAttribute('data-probe', ''); btn.parentElement.insertBefore(c, btn)
  const after = { h: Math.round(tabRow.getBoundingClientRect().height), overflow: scroller.scrollWidth - scroller.clientWidth }
  c.remove()
  return { present: true, before, after }
}

async function addSix(page) {
  for (const it of MENU_ITEMS) {
    let b = page.locator('button:visible', { hasText: it.name }).first()
    if (!(await b.count()) || !(await b.isVisible())) {
      const tab = page.locator('button:visible', { hasText: new RegExp(`^${it.category}$`, 'i') }).first()
      if (await tab.count()) { await tab.click(); await page.waitForTimeout(250) }
      b = page.locator('button:visible', { hasText: it.name }).first()
    }
    // Phone: the row is a div with the name and a separate "+" button
    const row = page.locator('div.py-2:visible', { has: page.locator('p', { hasText: new RegExp(`^${it.name.replace(/[&]/g, '.')}$`) }) }).first()
    if (await row.count()) { await row.locator('button[title]').first().click(); await page.waitForTimeout(150); continue }
    if (await b.count() && await b.isVisible()) { await b.click(); await page.waitForTimeout(150) }
  }
  if (process.env.DEBUG) await page.screenshot({ path: path.join(OUT, `debug-after-six-${Date.now()}.png`) })
}
async function openAdd(page) {
  await page.locator('button', { hasText: /^\+ Add order|Add order$/ }).first().click()
  await page.waitForTimeout(800)
}
/** On a phone the basket and the details may sit in a sheet: open it if there is a "View order" / basket bar. */
async function revealDetails(page) {
  const det = page.locator('details:visible').filter({ has: page.locator('summary') })
  if (await det.count() && await det.first().isVisible()) return
  const opener = page.locator('button:visible:enabled', { hasText: /View order|Review order|Checkout|items? ·|Basket|Continue/i }).first()
  if (await opener.count()) { await opener.click(); await page.waitForTimeout(600) }
  else if (process.env.DEBUG) await page.screenshot({ path: path.join(OUT, `debug-${Date.now()}.png`) })
}

async function run() {
  const browser = await pw.chromium.launch()
  const measures = {}
  try {
    for (const size of SIZES) {
      const S = SIZE[size]
      const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: S.width, height: S.height }, deviceScaleFactor: 1,
        isMobile: !!(S.phone || S.touch), hasTouch: !!(S.phone || S.touch), userAgent: S.phone ? pw.devices['iPhone 13'].userAgent + ' HatchGrabNativeApp' : S.ua, locale: 'en-GB', timezoneId: TZ })
      const m = measures[size] = {}
      const shot = async name => { await page.evaluate(() => { document.querySelectorAll('nextjs-portal').forEach(e => { e.style.display = 'none' }) }).catch(() => {}); await page.screenshot({ path: path.join(OUT, `${PHASE}-${name}-${size}.png`) }) }
      const page = await ctx.newPage()
      const errors = await wire(page)
      const go = async () => { await page.goto(`${BASE}/dashboard/${TOKEN}?tab=orders`, { waitUntil: 'domcontentloaded', timeout: 180000 }); await page.waitForSelector('#dashboard-event-bar', { timeout: 120000 }); await page.waitForTimeout(2500) }
      const want = k => !ONLY || ONLY.includes(k)
      try {
        await go()
        if (want('orders')) {
          m.orders = await page.evaluate(measureChrome)
          if (PHASE === 'after') m.orders.loyaltyLink = await page.evaluate(() => { const l = document.querySelector('[data-loyalty-link]'); return l && l.getClientRects().length ? 'shown' : 'hidden' })
          if (PHASE === 'before') m.probe = await page.evaluate(probeLoyaltyLink)
          await shot('orders')
        }
        for (const mode of ['pickup', 'delivery']) {
          if (!want(`add-${mode}`)) continue
          await go(); await openAdd(page)
          let preAdded = false
          if (mode === 'delivery' && !(await page.locator('[data-delivery-switch]:visible').count())) {
            // Phone: the switch lives in the Confirm order sheet, which opens only with items in the basket
            await addSix(page); await revealDetails(page); preAdded = true
          }
          if (mode === 'delivery') {
            const d = page.locator('[data-delivery-switch]:visible button', { hasText: 'Delivery' })
            if (!(await d.count())) { m[`add-${mode}`] = { missing: 'no delivery switch' }; continue }
            await d.click(); await page.waitForTimeout(500)
            const done = page.locator('[data-delivery-panel-done]'); if (await done.count() && await done.isVisible()) { await done.click(); await page.waitForTimeout(400) }
            if (process.env.DEBUG) await page.screenshot({ path: path.join(OUT, `debug-delivery-${size}.png`) })
          }
          await revealDetails(page)
          if (!preAdded) {
            m[`add-${mode}-empty`] = await page.evaluate(measureAdd)
            await shot(`add-${mode}-empty`)
            await addSix(page)
          } else m[`add-${mode}-empty`] = { phone: 'sheet opens only with items' }
          if (mode === 'delivery') { const done = page.locator('[data-delivery-panel-done]'); if (await done.count() && await done.isVisible()) { await done.click(); await page.waitForTimeout(300) } }
          await revealDetails(page)
          m[`add-${mode}-6`] = await page.evaluate(measureAdd)
          await shot(`add-${mode}-6`)
          // website-features-1 item 8a: pick the after-closing time (warning) and an ordinary time (none) and read the closed box each time
          const picker = page.locator('[data-slot-picker] select:visible')
          if (PHASE === 'after' && mode === 'pickup' && SLOTS.length > 2 && await picker.count()) {
            const grace = SLOTS[SLOTS.length - 1].collection_time, plain = SLOTS[2].collection_time
            await picker.selectOption(grace); await page.waitForTimeout(300)
            m['add-pickup-6-grace'] = await page.evaluate(measureAdd)
            await shot('add-pickup-6-grace')
            await picker.selectOption(plain); await page.waitForTimeout(300)
            m['add-pickup-6-plain'] = await page.evaluate(measureAdd)
            m.slotsPicked = { grace, plain }
          }
          const sum = page.locator('details:visible > summary').first()
          if (await sum.count()) { await sum.scrollIntoViewIfNeeded(); await sum.click(); await page.waitForTimeout(400) }
          m[`add-${mode}-6-contact`] = await page.evaluate(measureAdd)
          await shot(`add-${mode}-6-contact`)
        }
        if (PHASE === 'after') {
          // loyalty-3 5a: one row from a 400px panel, stacked below it — read from the pickup measures
          // website-features-1 item 8b: the threshold is now 390px (Dominic: the 1024 and 1512 laptop widths get the one row)
          const nt = (m['add-pickup-6'] || {}).nameAndTime
          if (nt) {
            const panelWide = nt.sameRow ? nt.nameW + nt.timeW + 8 : nt.nameW
            t(`${size}: pickup name + time ${panelWide >= 390 ? 'share one row (time ~170px)' : 'stay stacked (panel under 390px)'}`,
              panelWide >= 390 ? (nt.sameRow && Math.abs(nt.timeW - 170) <= 2) : !nt.sameRow, nt)
            if (['1024', '1512'].includes(size)) t(`${size}: website-features-1 8b — the laptop width gets the one-row layout`, nt.sameRow, nt)
            // item 8a: the closed picker shows only the time ("⚡ 18:45" / "⚡ ASAP" for ASAP), never cut, the select's own text transparent
            const c = nt.closed
            if (SLOTS.length) t(`${size}: website-features-1 8a — the closed picker shows only the time ("${c && c.text}"), not cut`,
              !!c && /^(⚡ )?(\d{1,2}[:.]\d{2}|ASAP)( ?[AP]M)?$/i.test(c.text) && !c.cut && /rgba\(0, 0, 0, 0\)|transparent/.test(c.selectColor), c)
            const g = ((m['add-pickup-6-grace'] || {}).nameAndTime || {}).closed, pl = ((m['add-pickup-6-plain'] || {}).nameAndTime || {}).closed
            if (SLOTS.length) t(`${size}: website-features-1 8a — an after-closing time shows "${m.slotsPicked && m.slotsPicked.grace}" and the warning triangle`,
              !!g && m.slotsPicked && g.text === m.slotsPicked.grace && g.warn === 'amber' && !g.cut, g)
            if (SLOTS.length) t(`${size}: website-features-1 8a — an ordinary time shows "${m.slotsPicked && m.slotsPicked.plain}" with no triangle`,
              !!pl && m.slotsPicked && pl.text === m.slotsPicked.plain && pl.warn === 'ok', pl)
          }
        }
        t(`${size}: no page error`, errors.length === 0, errors.join(' / '))
        t(`${size}: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)))
      } catch (e) { t(`${size}: loaded`, false, e.message) }
      await page.close(); await ctx.close()
    }
  } finally { await browser.close() }
  fs.writeFileSync(path.join(OUT, `${PHASE}-measures.json`), JSON.stringify(measures, null, 1) + '\n')
  if (PHASE === 'after' && fs.existsSync(path.join(OUT, 'before-measures.json'))) {
    const B = JSON.parse(fs.readFileSync(path.join(OUT, 'before-measures.json'), 'utf8'))
    for (const size of SIZES) {
      const b = B[size] || {}, a = measures[size] || {}
      if (b.orders && a.orders) t(`${size}: Orders — header, tab row and event bar no taller`, a.orders.header <= b.orders.header && a.orders.tabRow <= b.orders.tabRow && a.orders.eventBar <= b.orders.eventBar, { before: b.orders, after: a.orders })
      for (const k of ['add-pickup-empty', 'add-pickup-6', 'add-delivery-empty', 'add-delivery-6']) {
        // website-features-1: the delivery column is compared only on the before fixture (NO_SLOTS=1) — with capacity slots a delivery
        // shows its ready line, which the before run (no slots) never had
        if (SLOTS.length && k.startsWith('add-delivery')) continue
        if (b[k] && a[k] && b[k].column != null && a[k].column != null) t(`${size}: ${k} (contact closed) no taller (${b[k].column} → ${a[k].column})`, a[k].column <= b[k].column, { before: b[k], after: a[k] })
      }
    }
  }
  console.log(JSON.stringify(measures, null, 1).slice(0, 4000))
}

;(async () => {
  await run()
  console.log(`\nloyalty-3-layout (${PHASE}): ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})()
