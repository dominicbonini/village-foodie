#!/usr/bin/env node
// scripts/loyalty-rewards-1-screens.cjs — loyalty-rewards-1 (29 December 2026, docs/loyalty-rewards-1-report.md). A FREE ITEM REWARD THAT
// COVERS CATEGORIES AND ITEMS, ON SCREEN (GB, en-GB only, laptop 1280 and phone 390).
//
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · node scripts/loyalty-rewards-1-screens.cjs        SIZES=1280,390 (default)   ONLY=settings,checkout,addorder,kitchen
//
// ONE headless Chromium, closed at the end. Nothing is written anywhere: anything not on localhost is aborted, and every POST is answered
// here (never sent).
//   • SETTINGS — Manage › Settings › Loyalty with /api/manage answered from fixtures (the loyalty-2-screens pattern): a made-up GB truck with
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
const kit = require('./_render-kit.cjs')({ cacheTag: 'loyalty-rewards-1-screens' })
const BASE = process.env.BASE || 'http://localhost:3000'
const OUT = path.join(REPO, 'docs/loyalty-rewards-1')
const SIZES = (process.env.SIZES || '1280,390').split(',')
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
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

// ══ SETTINGS ══════════════════════════════════════════════════════════════════════════════════════════════════════════════
const TOKEN_M = 'lr1-test-kitchen-fixture'
const GB_SETTINGS = require('./_europe-settings-fixtures.cjs').LIVE().find(r => r.countryCode === 'GB')
const mTruck = () => ({ id: 'lr1-truck', name: 'Test Kitchen (loyalty-rewards-1)', slug: 'lr1-test-kitchen', dashboard_token: TOKEN_M, country: 'GB', currency: 'GBP',
  money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
  show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
  plan: 'pro', trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
  phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs', events: [], plan_status: 'active' })
const CATS = [{ id: 'c-pizza', name: 'Pizza' }, { id: 'c-pasta', name: 'Pasta' }, { id: 'c-sides', name: 'Sides' }]
const ITEMS = [['i-marg', 'Margherita', 10, 'c-pizza'], ['i-pep', 'Pepperoni', 12, 'c-pizza'], ['i-nduja', 'Nduja & Honey', 12.5, 'c-pizza'], ['i-carb', 'Carbonara', 9.5, 'c-pasta'], ['i-las', 'Lasagne', 10, 'c-pasta'], ['i-gb', 'Garlic bread', 3.5, 'c-sides']]
  .map(([id, name, price, categoryId]) => ({ id, name, price, categoryId, visible: true }))
const LOOK = { truckName: 'Test Kitchen (loyalty-rewards-1)', colour: '#0F2440', stamp: { kind: 'emoji', emoji: '🍕', src: '/loyalty-emoji/1f355.svg' } }   // ⚠️ RE-PINNED (stamps-colour-1)
const mPage = settings => ({ available: true, planAllows: true, items: ITEMS, categories: CATS, look: LOOK, logoStamp: null, emoji: { emoji: '🍕', src: '/loyalty-emoji/1f355.svg' },
  settings: { enabled: true, stampsRequired: 8, rewardType: 'free_item', rewardMenuItemId: null, rewardCategoryIds: [], rewardItemIds: [], rewardCapMinor: null, rewardAmountMinor: null,
    rewardLabel: null, rewardExpiry: '12m', stampStyle: 'pizza', ...settings } })
async function wireManage(page, state, log) {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    if (!local(u)) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/manage' && req.method() === 'GET') return json({ truck: mTruck(), countrySettings: GB_SETTINGS, appsAvailable: { ios: false, android: false },
      plans: require('./_plans-catalog-fixture.cjs').seedCatalog(), whatsappConnection: null, whatsappUsage: null, userRole: 'owner', currentUserId: null, ownerEmail: 'test@example.com',
      ownerAuthUserId: null, categories: [], items: [], subcategories: [], modifierGroups: [], modifierOptions: [], categoryModGroups: [], itemModGroups: [], bundles: [], upsellRules: [], pendingEmailChange: null })
    if (u.pathname === '/api/manage') {
      const b = JSON.parse(req.postData() || '{}')
      if (b.action === 'get_loyalty_settings') return json(state.page)
      if (b.action === 'update_loyalty_settings') { log.push(b); const { action, token, ...rest } = b; void action; void token; state.page.settings = { ...state.page.settings, ...rest }; return json({ ok: true, settings: state.page.settings, look: LOOK }) }
      if (b.action === 'get_review_settings') return json({ settings: { enabled: false, url: null, place: null, timing: '2h' }, findAvailable: false })
      if (b.action === 'delivery_status') return json({ cardReady: true, open: 0, next: null, lookupReady: true })
      return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
    }
    if (u.pathname === '/api/auth/me') return json({ first_name: 'Test' })
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return errors
}
async function openSettings(page) {
  await page.goto(`${BASE}/manage/${TOKEN_M}?tab=settings`, { waitUntil: 'domcontentloaded', timeout: 240000 })
  await page.waitForSelector('[data-loyalty-header]', { timeout: 90000 })
  await page.locator('#loyalty').scrollIntoViewIfNeeded(); await page.waitForTimeout(900)
}
async function settings(browser, size) {
  const W = size
  // A · Pizza whole, Pasta part-ticked (Carbonara), no cap
  {
    const { ctx, page } = await newPage(browser, size, true)
    const log = []; const state = { page: mPage({ rewardCategoryIds: ['c-pizza'], rewardItemIds: ['i-carb'], rewardLabel: 'A free pizza or Carbonara' }) }
    const errors = await wireManage(page, state, log)
    try {
      await openSettings(page)
      const txt = await txtOf(page, '#loyalty')
      t(`${W} settings: "Which items count?" lists Pizza / Pasta / Sides with tick boxes`, txt.includes('Which items count?') && (await page.locator('[data-loyalty-cat]').count()) === 3)
      t(`${W} Pizza ticked whole (✓, aria-checked true); Sides not`, (await page.locator('[data-loyalty-cat="c-pizza"]').getAttribute('data-state')) === 'on' && (await page.locator('[data-loyalty-cat="c-pizza"] [data-loyalty-cat-tick]').getAttribute('aria-checked')) === 'true' && (await page.locator('[data-loyalty-cat="c-sides"]').getAttribute('data-state')) === 'off')
      t(`${W} Pasta part-ticked: a dash, aria-checked "mixed", "1 of 2"`, (await page.locator('[data-loyalty-cat="c-pasta"]').getAttribute('data-state')) === 'part' && (await page.locator('[data-loyalty-cat="c-pasta"] [data-loyalty-cat-tick]').getAttribute('aria-checked')) === 'mixed'
        && (await txtOf(page, '[data-loyalty-cat="c-pasta"] [data-loyalty-cat-count]')) === '1 of 2' && (await txtOf(page, '[data-loyalty-cat="c-pasta"] [data-loyalty-cat-tick] span')) === '–')
      await page.locator('[data-loyalty-cat="c-pasta"] [data-loyalty-choose]').click(); await page.waitForTimeout(300)
      t(`${W} "Choose items ›" opens Pasta: Carbonara ticked, Lasagne not, with prices`, (await page.locator('[data-loyalty-item="i-carb"]').getAttribute('aria-checked')) === 'true' && (await page.locator('[data-loyalty-item="i-las"]').getAttribute('aria-checked')) === 'false' && (await txtOf(page, '[data-loyalty-item="i-las"]')).includes('£10.00'))
      t(`${W} "Worth up to (optional)" £ box and "Empty = any price. Extras and toppings are charged as normal."`, txt.includes('Worth up to (optional)') && txt.includes('Empty = any price. Extras and toppings are charged as normal.') && (await page.locator('[data-loyalty-cap-input]').count()) === 1)
      t(`${W} "Customers see": "A free pizza or Carbonara"`, txt.includes('Customers see') && (await page.inputValue('[data-loyalty-label]')) === 'A free pizza or Carbonara')
      t(`${W} settings: no sideways scroll`, await noSideways(page))
      await shot(page, '1-settings-category-and-part', size, '#loyalty')
      // tick Sides: the words follow (still ours)
      await page.locator('[data-loyalty-cat="c-sides"] [data-loyalty-cat-tick]').click(); await page.waitForTimeout(500)
      const last = log.at(-1) || {}
      t(`${W} ticking Sides saves it and the words follow: "A free pizza, Carbonara or sides"`, (last.rewardCategoryIds || []).includes('c-sides') && last.rewardLabel === 'A free pizza, Carbonara or sides' && (await page.inputValue('[data-loyalty-label]')) === 'A free pizza, Carbonara or sides', last)
      // a cap
      await page.locator('[data-loyalty-cap-input]').fill('10'); await page.locator('[data-loyalty-cap-input]').blur(); await page.waitForTimeout(500)
      t(`${W} "Worth up to" £10 → rewardCapMinor 1000 saved`, log.at(-1)?.rewardCapMinor === 1000, log.at(-1))
      // unticking one item of a whole category: the category becomes its other items
      await page.locator('[data-loyalty-cat="c-pizza"] [data-loyalty-choose]').click(); await page.waitForTimeout(300)
      await page.locator('[data-loyalty-item="i-nduja"]').click(); await page.waitForTimeout(500)
      t(`${W} unticking Nduja in a whole Pizza: Pizza → "2 of 3" (Margherita, Pepperoni ticked one by one)`, (await page.locator('[data-loyalty-cat="c-pizza"]').getAttribute('data-state')) === 'part' && (await txtOf(page, '[data-loyalty-cat="c-pizza"] [data-loyalty-cat-count]')) === '2 of 3'
        && !(log.at(-1).rewardCategoryIds || []).includes('c-pizza') && ['i-marg', 'i-pep'].every(x => (log.at(-1).rewardItemIds || []).includes(x)), log.at(-1))
      await shot(page, '2-settings-after-changes', size, '#loyalty')
      t(`${W} settings A: no page error`, errors.length === 0, errors.join(' / '))
    } catch (e) { t(`${W} settings A: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-settings-${W}.png`) }).catch(() => {}) }
    await ctx.close()
  }
  // B · nothing ticked: the hint, and loyalty can't be switched on
  {
    const { ctx, page } = await newPage(browser, size, true)
    const log = []; const state = { page: mPage({ enabled: false, rewardLabel: null }) }
    const errors = await wireManage(page, state, log)
    try {
      await openSettings(page)
      t(`${W} nothing ticked: "Tick at least one category or item."`, (await txtOf(page, '[data-loyalty-need-items]')) === 'Tick at least one category or item.')
      await page.locator('[data-loyalty-switch] [role=switch]').click({ force: true }).catch(() => {}); await page.waitForTimeout(500)
      t(`${W} …the switch is greyed out and saves nothing (loyalty can't be switched on)`, await page.locator('[data-loyalty-switch] [role=switch]').isDisabled() && !log.some(l => l.enabled === true), log)
      await shot(page, '3-settings-nothing-ticked', size, '#loyalty')
      t(`${W} settings B: no page error`, errors.length === 0, errors.join(' / '))
    } catch (e) { t(`${W} settings B: ran to the end`, false, String(e).slice(0, 500)) }
    await ctx.close()
  }
}

// ══ CUSTOMER CHECKOUT ═════════════════════════════════════════════════════════════════════════════════════════════════════
const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())
const [yy, mm, dd] = today.split('-')
const EVENT = { id: '00000000-0000-4000-8000-00000000a401', date: `${dd}/${mm}/${yy}`, date_iso: today, date_friendly: 'Today', start_time: '00:00', end_time: '23:59', venue_name: 'Screens Market', village: 'Cambridge', postcode: 'CB2 3NJ', notes: '', status: 'open', collection_interval_mins: 5 }
const OFFER = { type: 'free_item', label: 'A free pizza', covered: ['Margherita', 'Pepperoni', 'Marinara', 'Genovese'], single: null, capMinor: null, amountMinor: null, fallback: false }
async function checkoutPage(browser, size, dishes) {
  const { ctx, page } = await newPage(browser, size, false)
  const errors = []; const posts = []; const asks = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    if (!local(u)) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/events') return json({ truck_slug: 'test-truck', truck_name: 'Pizza Kitchen', events: [EVENT], next_event: null, time: TIME })
    if (u.pathname.startsWith('/api/menu/') && req.method() === 'GET') { const r = await route.fetch(); const d = await r.json(); if (d && d.truck) d.truck.loyalty_on = true; else if (d) d.loyalty_on = true; return json(d, r.status()) }
    if (u.pathname === '/api/orders/loyalty-reward') { const b = JSON.parse(req.postData() || '{}'); asks.push(b); return json({ reward: b.email === 'sam@example.com' ? OFFER : null }) }
    if (u.pathname === '/api/delivery/check') return route.continue()
    if (req.method() !== 'GET') { posts.push(u.pathname); return json({ error: 'not sent (loyalty-rewards-1-screens)' }, 503) }
    return route.continue()
  })
  await page.goto(`${BASE}/trucks/test-truck/order?event_id=${EVENT.id}`, { waitUntil: 'domcontentloaded', timeout: 240000 })
  await page.getByText('Garlic bread', { exact: true }).first().waitFor({ timeout: 180000 })
  for (const d of dishes) {
    const row = page.locator(':is(div,li,article)').filter({ has: page.getByText(d, { exact: true }) }).filter({ has: page.getByRole('button', { name: /Add/ }) }).last()
    await row.scrollIntoViewIfNeeded(); await row.getByRole('button', { name: /Add/ }).first().click(); await page.waitForTimeout(700)
  }
  await page.getByRole('button', { name: /Review & order/ }).click(); await page.waitForTimeout(1200)
  await page.locator('input[type=email]').first().fill('sam@example.com')
  await page.waitForSelector('[data-loyalty-box] > div', { timeout: 10000 }).catch(() => {})
  await page.waitForTimeout(500)
  return { ctx, page, errors, posts, asks }
}
/** The row's headline: one line (its height no more than one line of text). */
const oneLine = (page, sel) => page.evaluate(s => { const p = document.querySelector(`${s} p`); if (!p) return null; const lh = parseFloat(getComputedStyle(p).lineHeight) || 20; return p.getBoundingClientRect().height <= lh * 1.2 }, sel)
async function checkout(browser, size) {
  const W = size
  // A · nothing that counts in the basket
  {
    const { ctx, page, errors, posts } = await checkoutPage(browser, size, ['Garlic bread'])
    try {
      t(`${W} nothing counts: "🎁 A free pizza: add one to use it", no Use button`, (await txtOf(page, '[data-loyalty-add] p')) === '🎁 A free pizza: add one to use it' && (await page.locator('[data-loyalty-use]').count()) === 0, await txtOf(page, '[data-loyalty-box]'))
      t(`${W} …the row's words on one line`, await oneLine(page, '[data-loyalty-add]'))
      await page.locator('[data-loyalty-box]').scrollIntoViewIfNeeded(); await shot(page, '4-checkout-add-one', size, '[data-loyalty-box]')
      await shot(page, '4b-checkout-add-one-page', size)
      t(`${W} checkout A: nothing posted, no page error, no sideways scroll`, posts.length === 0 && errors.length === 0 && await noSideways(page), [posts, errors])
    } catch (e) { t(`${W} checkout A: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-checkout-a-${W}.png`) }).catch(() => {}) }
    await ctx.close()
  }
  // B · ready → Use → used (the dearest counted item free) → Undo
  {
    const { ctx, page, errors, posts } = await checkoutPage(browser, size, ['Garlic bread', 'Margherita', 'Pepperoni'])
    try {
      const readyH = await page.locator('[data-loyalty-box]').evaluate(e => e.getBoundingClientRect().height).catch(() => 0)
      t(`${W} ready: "🎁 A free pizza is ready" with an orange "Use it"`, (await txtOf(page, '[data-loyalty-ready] p')) === '🎁 A free pizza is ready' && (await txtOf(page, '[data-loyalty-use]')) === 'Use it', await txtOf(page, '[data-loyalty-box]'))
      t(`${W} …one line`, await oneLine(page, '[data-loyalty-ready]'))
      await page.locator('[data-loyalty-box]').scrollIntoViewIfNeeded(); await shot(page, '5-checkout-ready', size, '[data-loyalty-box]')
      await page.locator('[data-loyalty-use]').click(); await page.waitForTimeout(700)
      const body = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ')
      t(`${W} used: "Free: Pepperoni" (the dearer pizza) with "Undo", on one line`, (await txtOf(page, '[data-loyalty-added] p')) === 'Free: Pepperoni' && (await txtOf(page, '[data-loyalty-remove]')) === 'Undo' && await oneLine(page, '[data-loyalty-added]'))
      const fl = await txtOf(page, '[data-loyalty-line]')
      t(`${W} …the order: "Pepperoni (loyalty reward)", £12.00 crossed out and "Free"`, fl.includes('Pepperoni (loyalty reward)') && fl.includes('£12.00') && fl.includes('Free') && await page.locator('[data-loyalty-line] s').count() === 1, fl)
      t(`${W} …the total: Garlic bread £3.50 + Margherita £10.00 = £13.50`, /£13\.50/.test(body), body.slice(-600))
      const usedH = await page.locator('[data-loyalty-box]').evaluate(e => e.getBoundingClientRect().height)
      t(`${W} …the row is no taller than the ready row (the page still fits as before)`, usedH <= readyH + 1, { readyH, usedH })
      await shot(page, '6-checkout-used', size)
      await page.locator('[data-loyalty-box]').scrollIntoViewIfNeeded(); await shot(page, '6b-checkout-used-row', size, '[data-loyalty-box]')
      await page.locator('[data-loyalty-remove]').click(); await page.waitForTimeout(500)
      t(`${W} Undo: the free line is gone; "Use it" again`, (await page.locator('[data-loyalty-line]').count()) === 0 && (await page.locator('[data-loyalty-use]').count()) === 1)
      t(`${W} checkout B: nothing posted, no page error, no sideways scroll`, posts.length === 0 && errors.length === 0 && await noSideways(page), [posts, errors])
    } catch (e) { t(`${W} checkout B: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-checkout-b-${W}.png`) }).catch(() => {}) }
    await ctx.close()
  }
}

// ══ + ADD ORDER AND THE KITCHEN ═══════════════════════════════════════════════════════════════════════════════════════════
const fmtD = (d, o) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o }).format(d)
const now = new Date()
const ymdOf = d => fmtD(d, { year: 'numeric', month: '2-digit', day: '2-digit' }).split('/').reverse().join('-')
const hmOf = d => fmtD(d, { hour: '2-digit', minute: '2-digit', hour12: false })
const plus = mins => new Date(now.getTime() + mins * 60_000)
const TODAY = ymdOf(now)
const TRUCK_ID = 'lr1-dash-truck'
const TOKEN = 'lr1-dash-fixture'
const START = ymdOf(plus(-30)) === TODAY ? hmOf(plus(-30)) : '00:05'
const END = ymdOf(plus(300)) === TODAY ? hmOf(plus(300)) : '23:55'
const EV = { id: 'ev-lr1', truck_id: TRUCK_ID, event_date: TODAY, venue_name: 'Market Square', venue_address: null, address: null, town: 'Royston', postcode: 'SG8 7AA',
  start_time: `${START}:00`, end_time: `${END}:00`, status: 'open', auto_open: false, auto_close: false, opened_at: plus(-30).toISOString(), closed_at: null,
  confirmed_at: plus(-1440).toISOString(), customer_note: null, notes: null, source: null, van_id: 'van-1', collection_interval_mins: 5, paused_until: null,
  extra_wait_mins: 0, order_ready_override: null, is_private: false, private_name: null, event_type_id: null, overlap_dismissed_at: null }
const dashTruck = () => ({ id: TRUCK_ID, name: 'Test Kitchen (loyalty-rewards-1)', slug: 'lr1-dash', dashboard_token: TOKEN, country: 'GB', currency: 'GBP',
  money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
  show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
  plan: 'pro', trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
  phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs', delivery_available: false,
  loyalty_panel: { on: true, target: 8, rewardType: 'free_item', rewardLabel: 'A free pizza' } })
const MENU_ITEMS = [['Margherita', 9.5, 'Pizza'], ['Pepperoni', 11, 'Pizza'], ['Nduja & Honey', 12.5, 'Pizza'], ['Garlic Bread', 4.5, 'Sides'], ['Dough Balls', 5, 'Sides'], ['San Pellegrino', 2.5, 'Drinks']]
  .map(([name, price, category], i) => ({ id: `item-${i}`, name, description: '', price, category, available: true, stock_remaining: null, allergens: [], dietary: [], spiciness: null, modifierGroups: [] }))
const MENU = { truck: { id: TRUCK_ID, name: 'Test Kitchen (loyalty-rewards-1)', money: { currency: 'GBP', locale: 'en-GB' }, time: TIME },
  menu: { categories: ['Pizza', 'Sides', 'Drinks'].map((n, i) => ({ id: `cat-${i}`, name: n, prep_secs: 0, batch_size: null, allowNotes: false, modifierGroups: [], subcategories: [] })), items: MENU_ITEMS, upsell_rules: [], bundles: [] } }
const ORDER = (n, key, name, items, status) => ({ id: n, order_key: key, customer_name: name, customer_phone: null, customer_email: null, slot: hmOf(plus(10 + n * 5)), event_date: TODAY, event_id: EV.id,
  van_id: 'van-1', status, currency: 'GBP', country: 'GB', items, deals: [], total: items.reduce((a, i) => a + i.unit_price * i.quantity, 0), total_minor: Math.round(items.reduce((a, i) => a + i.unit_price * i.quantity, 0) * 100),
  notes: null, paid_at: null, collected_at: null, created_at: plus(-10).toISOString(), placed_at: plus(-10).toISOString(), payment_status: null, amount_paid: null, buzzer_number: null })
// the free unit as the server now records it: its own line, loyalty: true, loyalty_value = the saving (extras or the part above a cap still charged)
const FREE = (name, unit, saving, mods = []) => ({ name, quantity: 1, unit_price: unit, modifiers: mods, loyalty: true, loyalty_reward_id: '00000000-0000-4000-8000-0000000000e1', loyalty_ref: 'checkout-lr1', loyalty_label: 'A free pizza', loyalty_value: saving })
const ORDERS = [
  ORDER(51, 'ok-lr1-51', 'Ben', [{ name: 'Margherita', quantity: 1, unit_price: 9.5 }, FREE('Pepperoni', 0, 11)], 'confirmed'),
  ORDER(52, 'ok-lr1-52', 'Cara', [{ name: 'Garlic Bread', quantity: 1, unit_price: 4.5 }, FREE('Nduja & Honey', 2.5, 10)], 'confirmed'),
]
const LOOKUP = {
  'ready@example.com': { state: 'found', cardId: '00000000-0000-4000-8000-0000000000a1', stamps: 0, target: 8, alreadyThisVisit: false,
    ready: { rewardId: '00000000-0000-4000-8000-0000000000e1', label: 'A free pizza', type: 'free_item', covered: ['Margherita', 'Pepperoni', 'Nduja & Honey'], single: null, capMinor: 1000, amountMinor: null, fallback: false } },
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
async function addOrderWith(page, dishes) {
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
  await page.locator('details:visible input[inputmode=email]').first().fill('ready@example.com')
  await page.waitForSelector('[data-loyalty-line]:visible', { timeout: 6000 }).catch(() => {}); await page.waitForTimeout(600)
}
async function addorder(browser, size) {
  const W = size
  const lineTxt = page => txtOf(page, '[data-loyalty-line]:visible')
  const state = page => page.locator('[data-loyalty-line]:visible').first().getAttribute('data-loyalty-line').catch(() => null)
  {
    const { ctx, page } = await newPage(browser, size, true)
    const { errors } = await wireDash(page)
    try {
      await goDash(page); await addOrderWith(page, ['Garlic Bread'])
      t(`${W} + Add order, nothing that counts: "🎁 A free pizza: add one to use it", no Use`, (await state(page)) === 'add' && (await lineTxt(page)) === '🎁 A free pizza: add one to use it' && (await page.locator('[data-loyalty-line-use]:visible').count()) === 0, await lineTxt(page))
      await shot(page, '7-addorder-add-one', size, 'details[open]')
      t(`${W} add A: no page error`, errors.length === 0, errors.join(' / '))
    } catch (e) { t(`${W} add A: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-add-a-${W}.png`) }).catch(() => {}) }
    await ctx.close()
  }
  {
    const { ctx, page } = await newPage(browser, size, true)
    const { errors } = await wireDash(page)
    try {
      await goDash(page); await addOrderWith(page, ['Garlic Bread', 'Margherita', 'Nduja & Honey'])
      t(`${W} + Add order, ready: "🎁 A free pizza ready" with "Use it"`, (await state(page)) === 'ready' && (await lineTxt(page)).startsWith('🎁 A free pizza ready') && (await txtOf(page, '[data-loyalty-line-use]:visible')) === 'Use it', await lineTxt(page))
      await shot(page, '8-addorder-ready', size, 'details[open]')
      await page.locator('[data-loyalty-line-use]:visible').click(); await page.waitForTimeout(600)
      t(`${W} Use: the £10 cap on the dearest pizza — "✓ £10.00 off: Nduja & Honey" with "Undo"`, (await state(page)) === 'added' && (await lineTxt(page)).startsWith('✓ £10.00 off: Nduja & Honey') && (await txtOf(page, '[data-loyalty-line-undo]:visible')) === 'Undo', await lineTxt(page))
      const note = await txtOf(page, '[data-basket-loyalty]:visible')
      t(`${W} …under Nduja & Honey in the basket: LOYALTY, "1 ×", £12.50 crossed out, £2.50 left to pay`, note.includes('LOYALTY') && note.includes('1 ×') && note.includes('£12.50') && note.includes('£2.50'), note)
      const body = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ')
      t(`${W} …the total: 4.50 + 9.50 + 12.50 − 10 = £16.50`, /£16\.50/.test(body), body.slice(0, 400))
      await shot(page, '9-addorder-used', size)
      t(`${W} add B: no page error, no sideways scroll`, errors.length === 0 && await noSideways(page), errors.join(' / '))
    } catch (e) { t(`${W} add B: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-add-b-${W}.png`) }).catch(() => {}) }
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
    t(`${W} kitchen: both free lines carry the LOYALTY badge (Pepperoni free; Nduja & Honey capped)`, (body.match(/LOYALTY/g) || []).length >= 2 && body.includes('Pepperoni') && body.includes('Nduja & Honey'), body.slice(0, 400))
    await shot(page, '10-kitchen-cards', size)
    t(`${W} kitchen: no page error`, errors.length === 0, errors.join(' / '))
  } catch (e) { t(`${W} kitchen: ran to the end`, false, String(e).slice(0, 500)) }
  await ctx.close()
  if (size !== '1280') return
  // the printed ticket (80 mm): the free line reads "1x Pepperoni (LOYALTY)"
  const lines = T.buildTicketLines({ id: '51', customer_name: 'Ben', items: ORDERS[0].items, total: ORDERS[0].total, deals: [], money: { currency: 'GBP', locale: 'en-GB' }, locale: 'en-GB' }, { paper_width: 80 })
  const lines2 = T.buildTicketLines({ id: '52', customer_name: 'Cara', items: ORDERS[1].items, total: ORDERS[1].total, deals: [], money: { currency: 'GBP', locale: 'en-GB' }, locale: 'en-GB' }, { paper_width: 80 })
  const text = lines.map(l => l.text ?? '').join('\n'), text2 = lines2.map(l => l.text ?? '').join('\n')
  t('the printed ticket: "1x Pepperoni (LOYALTY)" and "1x Nduja & Honey (LOYALTY)"; the paid lines plain; totals £9.50 / £7.00', /£9\.50\s*$/m.test(text.split('TOTAL')[1] || '') && /£7\.00/.test(text2.split('TOTAL')[1] || '') && /1x Pepperoni \(LOYALTY\)/.test(text) && /1x Margherita(?! \()/.test(text) && /1x Nduja & Honey \(LOYALTY\)/.test(text2), text + '\n' + text2)
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const render = ls => ls.map(l => l.divider ? '<hr>' : `<div style="text-align:${l.align === 'center' ? 'center' : 'left'};font-weight:${l.bold ? 700 : 400};font-size:${l.size === 'large' ? 22 : 15}px;${l.invert ? 'background:#000;color:#fff;' : ''}white-space:pre">${esc(l.text ?? ' ')}</div>`).join('')
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#e5e7eb;padding:24px;display:flex;gap:24px;font-family:ui-monospace,Menlo,monospace">${[lines, lines2].map(ls => `<div class="ticket" style="background:#fff;width:470px;padding:16px;box-shadow:0 1px 3px #0003">${render(ls)}</div>`).join('')}</body>`
  const ctx2 = await browser.newContext({ viewport: { width: 1050, height: 700 } }); const p2 = await ctx2.newPage()
  await p2.route('**/*', r => r.abort()); await p2.setContent(html); await p2.screenshot({ path: path.join(OUT, '11-printed-ticket-80mm.png'), fullPage: true })
  await ctx2.close()
}

async function run() {
  const T = want('kitchen') ? await kit.bundle('lr1-ticket', "export { buildTicketLines } from '@/lib/printing/ticket'\nimport '@/lib/i18n/catalog/ticket'", { define: { 'process.env.NODE_ENV': '"production"' } }) : null
  const browser = await pw.chromium.launch()
  try {
    for (const size of SIZES) {
      head(`SIZE ${size}`)
      if (want('settings')) await settings(browser, size)
      if (want('checkout')) await checkout(browser, size)
      if (want('addorder')) await addorder(browser, size)
      if (want('kitchen')) await kitchen(browser, size, T)
    }
  } finally { await browser.close() }
  console.log(`\nloyalty-rewards-1-screens: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch(e => { console.error(e); process.exit(1) })
