#!/usr/bin/env node
// scripts/loyalty-rewards-3-screens.cjs — loyalty-rewards-3 (29 December 2026, docs/loyalty-rewards-3-report.md). "Loyalty reward −£3.00" ON
// SCREEN, GB, en-GB only:
//   1 · KITCHEN — the Orders tab's cards (laptop 1280, phone 390) and the kitchen screen (KDS, 1280): an online £3-off order, a walk-up with the
//       money-off fallback (£6.50 off) and a free-item order (LOYALTY badge, no reward line).
//   2 · PRINTED TICKET — the real /dev/ticket-preview page (the app's own TicketPreview, the bytes' layout) on its "Loyalty reward" scenario, 58 mm
//       and 80 mm, with its field-by-field mapping check.
//   3 · CONFIRMATION — test-kitchen's order page opened from the order's link (?confirm=<key>), answered here with the order as /api/orders/[id]
//       now sends it (loyaltyRewardOff: 3), laptop 1280 and phone 390.
//   4 · EMAIL — the real formatConfirmationEmail's HTML for that order, in a browser at 640 px.
//
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · node scripts/loyalty-rewards-3-screens.cjs        OUT=<folder> (default docs/loyalty-rewards-3)
//
// ONE headless Chromium, closed at the end. Nothing is written anywhere and nothing reaches a database: anything not on localhost is aborted,
// and every /api call is answered here from fixtures — a made-up copy of the test kitchen, never a live truck.
// The user-agent carries the native app's marker on the dashboard pages (as event-once-1-screens and reports-one-1-screens do: proxy.ts lets a
// made-up token through without a sign-in; no client component reads it).
// Writes <OUT>/lr3-<step>-<size>.png and <OUT>/lr3-screens-results.json.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const BASE = process.env.BASE || 'http://localhost:3000'
const OUT = process.env.OUT || path.join(REPO, 'docs/loyalty-rewards-3')
fs.mkdirSync(OUT, { recursive: true })

let pass = 0, fail = 0
const results = []
const t = (name, ok, detail) => { results.push({ name, ok: !!ok }); if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)

const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const SIZE = { 1280: { width: 1280, height: 800 }, 390: { width: 390, height: 844, phone: true } }
const TZ = 'Europe/London'
const TIME = { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
const GBP = { currency: 'GBP', locale: 'en-GB' }
async function newPage(browser, size, native) {
  const S = SIZE[size]
  const ua = (S.phone ? pw.devices['iPhone 13'].userAgent : MAC_UA) + (native ? ' HatchGrabNativeApp' : '')
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: S.width, height: S.height }, deviceScaleFactor: 2, isMobile: !!S.phone, hasTouch: !!S.phone, userAgent: ua, locale: 'en-GB', timezoneId: TZ })
  const page = await ctx.newPage()
  await page.addInitScript(() => {
    const t0 = Date.now(); const ab = AbortController.prototype.abort
    AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) }
    try { localStorage.setItem('hg_trial_reminder_shown', new Date().toDateString()) } catch { /* private */ }
  })
  return { ctx, page }
}
const hidePortal = page => page.evaluate(() => { document.querySelectorAll('nextjs-portal').forEach(e => { e.style.display = 'none' }) }).catch(() => {})
const shot = async (page, name, sel, full = false) => { await hidePortal(page); const p = path.join(OUT, `${name}.png`); if (sel) await page.locator(sel).first().screenshot({ path: p }); else await page.screenshot({ path: p, fullPage: full }); console.log(`  · ${name}.png`) }
const local = u => u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1'
const noSideways = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)

// ══ fixtures ══
const fmtD = (d, o) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o }).format(d)
const now = new Date()
const ymdOf = d => fmtD(d, { year: 'numeric', month: '2-digit', day: '2-digit' }).split('/').reverse().join('-')
const hmOf = d => fmtD(d, { hour: '2-digit', minute: '2-digit', hour12: false })
const plus = mins => new Date(now.getTime() + mins * 60_000)
const TODAY = ymdOf(now)
const TRUCK_ID = 'lr3-dash-truck'
const TOKEN = 'lr3-dash-fixture'
const START = ymdOf(plus(-30)) === TODAY ? hmOf(plus(-30)) : '00:05'
const END = ymdOf(plus(300)) === TODAY ? hmOf(plus(300)) : '23:55'
const EV = { id: 'ev-lr3', truck_id: TRUCK_ID, event_date: TODAY, venue_name: 'Market Square', venue_address: null, address: null, town: 'Royston', postcode: 'SG8 7AA',
  start_time: `${START}:00`, end_time: `${END}:00`, status: 'open', auto_open: false, auto_close: false, opened_at: plus(-30).toISOString(), closed_at: null,
  confirmed_at: plus(-1440).toISOString(), customer_note: null, notes: null, source: null, van_id: 'van-1', collection_interval_mins: 5, paused_until: null,
  extra_wait_mins: 0, order_ready_override: null, is_private: false, private_name: null, event_type_id: null, overlap_dismissed_at: null }
const dashTruck = () => ({ id: TRUCK_ID, name: 'Test Kitchen (loyalty-rewards-3)', slug: 'lr3-dash', dashboard_token: TOKEN, country: 'GB', currency: 'GBP',
  money: GBP, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
  show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
  plan: 'pro', trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
  phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs', delivery_available: false,
  loyalty_panel: { on: true, target: 8, rewardType: 'amount_off', rewardLabel: '£3 off' } })
const ORDER = (n, key, name, items, extra = {}) => {
  const sub = items.reduce((a, i) => a + i.unit_price * i.quantity, 0)
  const off = Number(extra.discount_amt || 0)
  const total = Math.round((sub - off) * 100) / 100
  return { id: String(n), order_key: key, customer_name: name, customer_phone: null, customer_email: `${name.toLowerCase()}@example.com`, slot: hmOf(plus(10 + (n - 50) * 5)), event_date: TODAY, event_id: EV.id,
    van_id: 'van-1', status: 'confirmed', currency: 'GBP', country: 'GB', items, deals: [], subtotal: sub, total, total_minor: Math.round(total * 100),
    notes: null, paid_at: null, collected_at: null, created_at: plus(-10).toISOString(), placed_at: plus(-10).toISOString(), payment_status: null, amount_paid: null, buzzer_number: null,
    discount_code: null, discount_amt: 0, ...extra }
}
// As the server stores them (scripts/loyalty-rewards-2.cjs B1/B3 prove the figures): money off = discount_code 'LOYALTY:…' + discount_amt + the lower total.
const ORDERS = [
  ORDER(53, 'a0000000-0000-4000-8000-000000000053', 'Dana', [{ name: 'Margherita', quantity: 1, unit_price: 9.5 }, { name: 'Garlic Bread', quantity: 1, unit_price: 4.5 }],
    { discount_code: 'LOYALTY:00000000-0000-4000-8000-0000000000e3:lr3online0053', discount_amt: 3 }),
  ORDER(54, 'a0000000-0000-4000-8000-000000000054', 'Eli', [{ name: 'Pepperoni', quantity: 1, unit_price: 11 }, { name: 'Dough Balls', quantity: 1, unit_price: 5 }],
    { discount_code: 'LOYALTY:00000000-0000-4000-8000-0000000000e4:dash-a0000000-0000-4000-8000-000000000054', discount_amt: 6.5 }),
  // a free item: its line, no code — unchanged ("(LOYALTY)" / the LOYALTY badge)
  ORDER(55, 'a0000000-0000-4000-8000-000000000055', 'Fay', [{ name: 'Pepperoni', quantity: 1, unit_price: 0, loyalty: true, loyalty_label: 'A free pizza' }, { name: 'San Pellegrino', quantity: 1, unit_price: 2.5 }]),
]
async function wireDash(page) {
  const errors = []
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
    if (u.pathname.startsWith('/api/menu/')) return json({ truck: { id: TRUCK_ID, name: 'Test Kitchen (loyalty-rewards-3)', money: GBP, time: TIME }, menu: { categories: [], items: [], upsell_rules: [], bundles: [] } })
    if (u.pathname.startsWith('/api/slots/')) return json({ slots: [], queueByCat: {}, catConfigs: {}, tz: TZ, queryDate: EV.event_date, capacityInputs: null })
    if (u.pathname === '/api/dashboard/action') return json({ ok: true })
    if (u.pathname === '/api/manage') return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
    if (u.pathname === '/api/auth/me') return json({ error: 'signed out' }, 401)
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return errors
}

// The order as /api/orders/[id] now answers it for Dana's £3-off order (the amount only, never the code)
const CONFIRM = { id: '53', status: 'confirmed', customer_name: 'Dana', slot: '12:30', event_date: TODAY, event_start_time: '11:00', event_end_time: '14:00',
  items: ORDERS[0].items, deals: [], total: 11, payment_status: 'unpaid', truck_name: 'Test Kitchen', venue_name: 'Market Square', allow_cancellation: false,
  cancellation_cutoff_mins: 0, customer_email: 'dana@example.com', requested_slot: null, asap_estimate: null, deal_savings: null, truck_logo: null,
  money: GBP, time: TIME, loyaltyRewardOff: 3 }

;(async () => {
  const browser = await pw.chromium.launch()
  try {
    // ══ 1 · KITCHEN ══
    for (const size of [1280, 390]) {
      head(`KITCHEN — Orders cards ${size}`)
      const { ctx, page } = await newPage(browser, size, true)
      const errors = await wireDash(page)
      try {
        await page.goto(`${BASE}/dashboard/${TOKEN}?tab=orders`, { waitUntil: 'domcontentloaded', timeout: 180000 })
        await page.waitForSelector('[data-loyalty-reward-line]', { timeout: 120000 }); await page.waitForTimeout(1500)
        const lines = (await page.locator('[data-loyalty-reward-line] >> visible=true').allInnerTexts()).map(s => s.replace(/\s+/g, ' ').trim())
        t(`${size} the two money-off orders: "Loyalty reward −£3.00" and "Loyalty reward −£6.50"`, lines.includes('Loyalty reward −£3.00') && lines.includes('Loyalty reward −£6.50') && lines.length === 2, lines)
        const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
        t(`${size} …with their lower totals (£11.00, £9.50); the free item keeps its LOYALTY badge, with no reward line`, body.includes('£11.00') && body.includes('£9.50') && /LOYALTY/.test(body), body.slice(0, 300))
        t(`${size} no sideways scroll`, await noSideways(page))
        await shot(page, `lr3-1-kitchen-cards-${size}`)
        t(`${size} no page error`, errors.length === 0, errors)
      } catch (e) { t(`${size} kitchen ran to the end`, false, String(e).slice(0, 400)); await page.screenshot({ path: path.join(OUT, `lr3-debug-kitchen-${size}.png`) }).catch(() => {}) }
      await ctx.close()
    }
    {
      head('KITCHEN — the kitchen screen (KDS) 1280')
      const { ctx, page } = await newPage(browser, 1280, true)
      const errors = await wireDash(page)
      try {
        await page.goto(`${BASE}/dashboard/${TOKEN}/kds`, { waitUntil: 'domcontentloaded', timeout: 180000 })
        await page.waitForSelector('[data-loyalty-reward-line]', { timeout: 120000 }); await page.waitForTimeout(1500)
        const lines = (await page.locator('[data-loyalty-reward-line] >> visible=true').allInnerTexts()).map(s => s.replace(/\s+/g, ' ').trim())
        t('KDS: the same two lines, under the dishes (the total is in the ticket header)', lines.includes('Loyalty reward −£3.00') && lines.includes('Loyalty reward −£6.50'), lines)
        await shot(page, 'lr3-2-kds-1280')
        t('KDS: no page error', errors.length === 0, errors)
      } catch (e) { t('KDS ran to the end', false, String(e).slice(0, 400)); await page.screenshot({ path: path.join(OUT, 'lr3-debug-kds.png') }).catch(() => {}) }
      await ctx.close()
    }

    // ══ 2 · PRINTED TICKET (/dev/ticket-preview) ══
    head('PRINTED TICKET — /dev/ticket-preview, "Loyalty reward" scenario')
    {
      const { ctx, page } = await newPage(browser, 1280, false)
      await page.route('**/*', r => (local(new URL(r.request().url())) ? r.continue() : r.abort()))
      try {
        await page.goto(`${BASE}/dev/ticket-preview`, { waitUntil: 'domcontentloaded', timeout: 180000 })
        await page.waitForSelector('select', { timeout: 120000 }); await page.waitForTimeout(800)
        const selects = page.locator('select')
        await selects.nth(0).selectOption('loyalty')
        for (const paper of [58, 80]) {
          await selects.nth(1).selectOption(String(paper)); await page.waitForTimeout(600)
          const preview = page.locator('h2', { hasText: /^Preview$/ }).locator('..')
          const text = await preview.innerText()
          const rows = text.split('\n').map(s => s.replace(/\u00a0/g, ' '))
          const i = rows.findIndex(s => /^Loyalty reward\s+-£3\.00$/.test(s.trim()))
          t(`${paper} mm: "Loyalty reward … -£3.00" on its own line, just above TOTAL £39.50`, i >= 0 && /^TOTAL\s+£39\.50$/.test((rows[i + 1] || '').trim()), rows.slice(Math.max(0, i - 2), i + 3))
          const mapping = await page.locator('h2', { hasText: /mapping/ }).innerText()
          t(`${paper} mm: the page's own field check — every field matches, the reward row included`, /all match/i.test(mapping) && (await page.locator('td', { hasText: /reward$/ }).count()) >= 1, mapping)
          await hidePortal(page)
          await preview.screenshot({ path: path.join(OUT, `lr3-3-ticket-${paper}mm.png`) }); console.log(`  · lr3-3-ticket-${paper}mm.png`)
        }
      } catch (e) { t('ticket preview ran to the end', false, String(e).slice(0, 400)); await page.screenshot({ path: path.join(OUT, 'lr3-debug-ticket.png') }).catch(() => {}) }
      await ctx.close()
    }

    // ══ 3 · CONFIRMATION ══
    for (const size of [1280, 390]) {
      head(`CONFIRMATION — test-kitchen ?confirm=… ${size}`)
      const { ctx, page } = await newPage(browser, size, false)
      const errors = []; page.on('pageerror', e => errors.push(e.message))
      await page.route('**/*', async route => {
        const u = new URL(route.request().url())
        if (!local(u)) return route.abort()
        if (!u.pathname.startsWith('/api/')) return route.continue()
        const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
        if (u.pathname === `/api/orders/${ORDERS[0].order_key}`) return json(CONFIRM)
        return json({ ok: false, error: 'not in the fixtures' }, 404)
      })
      try {
        await page.goto(`${BASE}/trucks/test-kitchen/order?confirm=${ORDERS[0].order_key}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
        await page.waitForSelector('[data-loyalty-reward-line]', { timeout: 120000 }); await page.waitForTimeout(1200)
        const line = (await page.locator('[data-loyalty-reward-line]').first().innerText()).replace(/\s+/g, ' ').trim()
        t(`${size} "Loyalty reward −£3.00", then Total £11.00`, line === 'Loyalty reward −£3.00' && (await page.locator('[data-loyalty-reward-line] + div').innerText()).replace(/\s+/g, ' ').includes('£11.00'), line)
        t(`${size} no sideways scroll`, await noSideways(page))
        await shot(page, `lr3-4-confirmation-${size}`, null, true)
        t(`${size} no page error`, errors.length === 0, errors)
      } catch (e) { t(`${size} confirmation ran to the end`, false, String(e).slice(0, 400)); await page.screenshot({ path: path.join(OUT, `lr3-debug-confirm-${size}.png`) }).catch(() => {}) }
      await ctx.close()
    }

    // ══ 4 · EMAIL ══
    head('EMAIL — formatConfirmationEmail (the real template)')
    {
      const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
      const res = await esbuild.build({ stdin: { contents: "export { formatConfirmationEmail } from '@/lib/email'", resolveDir: REPO, loader: 'tsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', target: 'node20',
        logLevel: 'silent', alias: { '@': REPO }, external: ['react', 'react-dom', 'next', 'next/*', 'sharp'], define: { 'process.env.NODE_ENV': '"production"' },
        plugins: [{ name: 'lr3s', setup(b) { b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'lr3s' })); b.onLoad({ filter: /.*/, namespace: 'lr3s' }, () => ({ contents: '', loader: 'js' })) } }] })
      const dir = path.join(REPO, 'node_modules/.cache/loyalty-rewards-3'); fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, 'email.cjs'), res.outputFiles[0].text)
      const M = require(path.join(dir, 'email.cjs'))
      const mail = M.formatConfirmationEmail({ orderId: '53', orderKey: ORDERS[0].order_key, truckName: 'Test Kitchen', customerName: 'Dana', slot: '12:30', notes: null, autoAccepted: true,
        phoneCountry: 'GB', money: GBP, time: TIME, venueName: 'Market Square', venueTown: 'Royston', venuePostcode: 'SG8 7AA',
        items: ORDERS[0].items.map(i => ({ ...i, modifiers: [] })), deals: [], discountAmt: 3, discountCode: ORDERS[0].discount_code, total: 11 })
      t('the email: "Loyalty reward" row with −£3.00, above Total £11.00; text "Loyalty reward: −£3.00"', mail.html.indexOf('Loyalty reward') > 0 && mail.html.indexOf('Loyalty reward') < mail.html.indexOf('£11.00') && mail.text.includes('Loyalty reward: −£3.00\nTotal: £11.00'))
      const { ctx, page } = await newPage(browser, 1280, false)
      await page.setViewportSize({ width: 640, height: 900 })
      await page.route('**/*', r => r.abort())
      await page.setContent(mail.html)
      await page.waitForTimeout(300)
      await page.screenshot({ path: path.join(OUT, 'lr3-5-email.png'), fullPage: true }); console.log('  · lr3-5-email.png')
      await ctx.close()
    }
  } finally { await browser.close() }
  fs.writeFileSync(path.join(OUT, 'lr3-screens-results.json'), JSON.stringify({ pass, fail, results }, null, 2) + '\n')
  console.log(`\n${fail ? '✗' : '✓'} loyalty-rewards-3-screens: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error('✗', e); process.exit(1) })
