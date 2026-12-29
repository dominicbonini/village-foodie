#!/usr/bin/env node
// scripts/loyalty-2-screens.cjs — loyalty-2 (25 December 2026, docs/loyalty-2-report.md). THE STAMP CARD, ON SCREEN (GB, en-GB only).
//
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · node scripts/loyalty-2-screens.cjs        WIDTHS=390,1280 (default)   ONLY=manage,customer
//
// ONE headless Chromium, closed at the end. Nothing is written anywhere: anything not on localhost is aborted, and every POST is answered
// here (never sent).
//   • MANAGE — the real Manage page (/manage/<token>?tab=settings) with EVERY /api call answered from fixtures (the reviews-1-screens
//     pattern): a made-up GB truck, "Test Kitchen (loyalty-2)". Three states: Pro with a logo (the settings, the preview, + / −, Money
//     off, More ▾, the expiry chips), Pro with a logo that doesn't work small (the fallback line), and Pay as you go (locked).
//   • CUSTOMER — test-truck's real order page and real menu (Pizza Kitchen, the test truck — never a live truck) on ONE made-up event
//     answered here (test-truck has none), the reward lookup answered with a ready "Free Margherita", the order never submitted. Then the
//     confirmation (?confirm=<key>) with /api/orders/<key> answered from a fixture carrying the stamp card. Steps: email typed → the box →
//     Use it (the dish added free, "Margherita (stamp card reward)" at £0.00) → Remove (gone) → the confirmation card (will earn, 5 of 8,
//     "5 stamps · 3 more for a free Margherita", 1 stamp per visit, the linked line) and the same card with a reward ready.
// Checks: the exact English, nothing sticks out of its box or the screen, no sideways scroll, no page error. Writes
// docs/loyalty-2/screens-<step>-<width>.png and screens-results.json (images stay out of git).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const sharp = require(path.join(REPO, 'node_modules/sharp'))
const BASE = process.env.BASE || 'http://localhost:3000'
const OUT = path.join(REPO, 'docs/loyalty-2')
const WIDTHS = (process.env.WIDTHS || '390,1280').split(',').map(Number)
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const want = s => !ONLY || ONLY.includes(s)
fs.mkdirSync(OUT, { recursive: true })

let pass = 0, fail = 0
const results = []
const t = (name, ok, detail) => { results.push({ name, ok: !!ok }); if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(detail).slice(0, 600)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)

// ── fixtures ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const TZ = 'Europe/London'
const TIME = { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
const TOKEN = 'l2-test-kitchen-fixture'
const TRUCK_ID = 'l2-truck'
const GB_SETTINGS = require('./_europe-settings-fixtures.cjs').LIVE().find(r => r.countryCode === 'GB')
// ⚠️ RE-PINNED (loyalty-rewards-1, 29 December 2026): dishes carry their category; the page lists the categories (the scope picker)
const ITEMS = [{ id: 'i-marg', name: 'Margherita', price: 10, visible: true, categoryId: 'c-pizza' }, { id: 'i-pep', name: 'Pepperoni', price: 12, visible: true, categoryId: 'c-pizza' }, { id: 'i-gb', name: 'Garlic bread', price: 3.5, visible: true, categoryId: 'c-sides' }]
const CATEGORIES = [{ id: 'c-pizza', name: 'Pizza' }, { id: 'c-sides', name: 'Sides' }]
const COLOUR = '#B4412A'
function truck(plan) {
  return { id: TRUCK_ID, name: 'Test Kitchen (loyalty-2)', slug: 'l2-test-kitchen', dashboard_token: TOKEN, country: 'GB', currency: 'GBP',
    money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
    show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
    plan, trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
    phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs', events: [], plan_status: 'active' }
}
const SETTINGS = { enabled: true, stampsRequired: 8, rewardType: 'free_item', rewardMenuItemId: null, rewardCategoryIds: [], rewardItemIds: ['i-marg'], rewardCapMinor: null, rewardAmountMinor: null, rewardLabel: 'Free Margherita', rewardExpiry: '12m', stampStyle: 'logo' }
// ⚠️ RE-PINNED (stamps-colour-1, 29 December 2026): the logo stamp route (/api/loyalty/stamp — the logo in colour, in a circle) replaced the mask
const MARK_URL = `/api/loyalty/stamp/${TRUCK_ID}?v=fixture`
const PIZZA = { kind: 'emoji', emoji: '🍕', src: '/loyalty-emoji/1f355.svg' }
function loyaltyPage(kind) {
  // ⚠️ RE-PINNED (stamps-colour-1): "fallback" is now a truck whose logo can't be used — no "Your logo", its emoji instead
  const look = { truckName: 'Test Kitchen (loyalty-2)', colour: COLOUR, stamp: kind === 'fallback' ? PIZZA : { kind: 'logo', url: MARK_URL } }
  return { available: true, planAllows: kind !== 'payg', settings: { ...SETTINGS }, items: ITEMS, categories: CATEGORIES, look, logoStamp: kind === 'fallback' ? null : MARK_URL, emoji: { emoji: PIZZA.emoji, src: PIZZA.src } }
}
/** A made-up truck mark: what lib/loyalty/mark.ts serves — white where the ink is, transparent elsewhere (the CSS mask). */
let markPng = null
async function mark() {
  if (markPng) return markPng
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><circle cx="64" cy="64" r="64" fill="#B4412A"/><path d="M40 88 L64 34 L88 88 Z" fill="#fff"/><circle cx="64" cy="70" r="8" fill="#000"/></svg>`   // stamps-colour-1: a colour logo stamp
  markPng = await sharp(Buffer.from(svg)).png().toBuffer()
  return markPng
}

/** Anything inside `sel` sticking out of it (or out of the viewport), and its text. */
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
function context(browser, width, native = false) {
  const iphone = pw.devices['iPhone 13']
  const dev = width <= 430 ? iphone : null
  return browser.newContext({ serviceWorkers: 'block', viewport: { width, height: width <= 430 ? 844 : 900 }, deviceScaleFactor: 1,
    isMobile: !!dev, hasTouch: !!dev, userAgent: (dev ? dev.userAgent : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15') + (native ? ' HatchGrabNativeApp' : ''), locale: 'en-GB', timezoneId: TZ })
}

// ══ MANAGE ══════════════════════════════════════════════════════════════════════════════════════════════════════════════
async function manage(browser, width, kind) {
  const ctx = await context(browser, width, true)   // Manage: the native app's marker, as reviews-1-screens (the page then skips the web sign-in)
  const page = await ctx.newPage()
  const W = `${width}`
  const state = { page: loyaltyPage(kind) }
  const log = []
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
    if (u.pathname.startsWith('/api/loyalty/stamp/')) return route.fulfill({ status: 200, contentType: 'image/png', body: await mark() })
    if (u.pathname === '/api/manage' && req.method() === 'GET') return json({ truck: truck(kind === 'payg' ? 'payg' : 'pro'), countrySettings: GB_SETTINGS,
      appsAvailable: { ios: false, android: false }, plans: require('./_plans-catalog-fixture.cjs').seedCatalog(), whatsappConnection: null, whatsappUsage: null, userRole: 'owner', currentUserId: null,
      ownerEmail: 'test@example.com', ownerAuthUserId: null, categories: [], items: [], subcategories: [], modifierGroups: [], modifierOptions: [],
      categoryModGroups: [], itemModGroups: [], bundles: [], upsellRules: [], pendingEmailChange: null })
    if (u.pathname === '/api/manage') {
      const b = JSON.parse(req.postData() || '{}')
      if (b.action === 'get_loyalty_settings') return json(state.page)
      if (b.action === 'update_loyalty_settings') {
        log.push(b)
        if (!state.page.planAllows) return json({ error: 'Available on Pro and Unlimited', code: 'feature_locked' }, 403)
        const { action, ...rest } = b; void action
        state.page.settings = { ...state.page.settings, ...rest }
        return json({ ok: true, settings: state.page.settings, look: state.page.look })
      }
      if (b.action === 'get_review_settings') return json({ settings: { enabled: false, url: null, place: null, timing: '2h' }, findAvailable: false })
      if (b.action === 'delivery_status') return json({ cardReady: true, open: 0, next: null, lookupReady: true })
      return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
    }
    if (u.pathname === '/api/auth/me') return json({ first_name: 'Test' })
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  const SEL = '#loyalty'
  const check = async step => {
    const g = await page.evaluate(geometry, SEL)
    t(`${W} ${step}: nothing sticks out of the section or the screen`, g && g.out.length === 0, g && g.out.slice(0, 5).join(' / '))
    t(`${W} ${step}: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)))
    return g ? g.text : ''
  }
  const shot = async step => { await hidePortal(page); await page.locator(SEL).screenshot({ path: path.join(OUT, `screens-${step}-${W}.png`) }) }
  try {
    await page.goto(`${BASE}/manage/${TOKEN}?tab=settings`, { waitUntil: 'domcontentloaded', timeout: 240000 })
    await page.waitForSelector('[data-loyalty-header]', { timeout: 90000 })
    await page.locator(SEL).scrollIntoViewIfNeeded(); await page.waitForTimeout(900)
    let txt = await check(`${kind}`)
    t(`${W} ${kind}: the section is shown, titled "Loyalty", with the jump-bar entry`, await page.locator(`${SEL}:not([hidden])`).count() === 1 && (await page.locator(`${SEL} h2`).innerText()).trim() === 'Loyalty'
      && await page.evaluate(() => [...document.querySelectorAll('a,button')].some(e => e.textContent.trim() === 'Loyalty' && !e.closest('#loyalty'))))
    // the title is the Settings sub-card heading (SUBCARD_HEADING: small capitals by CSS, as "Ask for Google reviews" beside it) — the text is "Loyalty card" (loyalty-3 rename)
    t(`${W} ${kind}: the title text is exactly "Loyalty card"`, await page.evaluate(() => [...document.querySelectorAll('[data-loyalty-header] p')].some(p => p.textContent.trim() === 'Loyalty card')))
    t(`${W} ${kind}: "Loyalty card", the "Pro and Unlimited" badge, the subtitle, a switch`, /Loyalty card/i.test(txt) && txt.includes('Pro and Unlimited') && txt.includes('One stamp per visit. Customers collect them with their email or phone number.') && await page.locator('[data-loyalty-switch] [role=switch]').count() === 1, txt.slice(0, 200))
    if (kind === 'payg') {
      t(`${W} payg: locked — "Available on Pro and Unlimited", the switch off and greyed, no settings`, txt.includes('Available on Pro and Unlimited') && await page.locator('[data-loyalty-switch] [role=switch]').isDisabled()
        && (await page.locator('[data-loyalty-switch] [role=switch]').getAttribute('aria-checked')) === 'false' && await page.locator('[data-loyalty-form]').count() === 0)
      await page.locator('[data-loyalty-switch] [role=switch]').click({ force: true }).catch(() => {}); await page.waitForTimeout(200)
      t(`${W} payg: nothing saved`, log.length === 0, JSON.stringify(log))
      await shot('3-payg-locked')
    } else {
      t(`${W} ${kind}: "Stamps for a reward" − 8 + with the note beside it`, txt.includes('Stamps for a reward') && (await page.locator('[data-loyalty-stamps-value]').innerText()).trim() === '8' && txt.includes('If you change this, customers part-way through keep their current target.'))
      // ⚠️ RE-PINNED (loyalty-rewards-1): the one-dish picker became "Which items count?" — Margherita alone is Pizza part-ticked ("1 of 2")
      t(`${W} ${kind}: "Reward": A free item (chosen) / Money off; "Which items count?" with Pizza part-ticked ("1 of 2"), Sides not`, txt.includes('A free item') && txt.includes('Money off') && (await page.locator('[data-type="free_item"]').getAttribute('aria-checked')) === 'true' && txt.includes('Which items count?')
        && (await page.locator('[data-loyalty-cat="c-pizza"]').getAttribute('data-state')) === 'part' && (await page.locator('[data-loyalty-cat="c-pizza"] [data-loyalty-cat-count]').innerText()).trim() === '1 of 2' && (await page.locator('[data-loyalty-cat="c-sides"]').getAttribute('data-state')) === 'off')
      t(`${W} ${kind}: "Customers see" with "Free Margherita"`, txt.includes('Customers see') && (await page.inputValue('[data-loyalty-label]')) === 'Free Margherita')
      t(`${W} ${kind}: "Reward lasts": 3 months / 6 months / 12 months (chosen) / No expiry`, ['3 months', '6 months', '12 months', 'No expiry'].every(s => txt.includes(s)) && (await page.locator('[data-expiry="12m"]').getAttribute('aria-checked')) === 'true')
      // ⚠️ RE-PINNED (stamps-colour-1): five choices — Your logo (only with a usable logo) · Your emoji · Star · Heart · Flame; no food icons, no More ▾
      t(`${W} ${kind}: "Stamps show": ${kind === 'fallback' ? '' : 'Your logo / '}Your emoji / Star / Heart / Flame`, txt.includes('Stamps show') && (await page.evaluate(() => [...document.querySelectorAll('[data-loyalty-style] [data-style]')].map(b => b.innerText.trim()).join(' / '))) === `${kind === 'fallback' ? '' : 'Your logo / '}Your emoji / Star / Heart / Flame` && await page.locator('[data-style="more"]').count() === 0)
      t(`${W} ${kind}: the preview — "WHAT CUSTOMERS SEE", the card in the truck's colour, 8 circles (5 earned, 3 to go), "3 more for a free Margherita", the note`,
        /WHAT CUSTOMERS SEE/.test(txt.toUpperCase()) && await page.evaluate(c => { const el = document.querySelector('[data-loyalty-preview] [data-stamp-card]'); return !!el && getComputedStyle(el).backgroundColor === c }, 'rgb(180, 65, 42)')
        && (await page.locator('[data-loyalty-preview] [data-stamp="earned"]').count()) === 5 && (await page.locator('[data-loyalty-preview] [data-stamp="empty"]').count()) === 3
        && (await page.locator('[data-loyalty-preview-line]').innerText()).trim() === '3 more for a free Margherita'
        && txt.includes('Stamps count from the day you switch it on. Cancelled or refunded orders don’t count. Switching it off stops new stamps; rewards already earned can still be used.'))
      const looks = await page.evaluate(() => [...document.querySelectorAll('[data-loyalty-preview] [data-stamp]')].map(li => {
        const cs = getComputedStyle(li); const m = li.querySelector('img'); const ms = m ? getComputedStyle(m) : null
        return { kind: li.getAttribute('data-stamp'), bg: cs.backgroundColor, border: cs.borderStyle, src: m && m.getAttribute('src'), filter: ms && ms.filter }
      }))
      const e = looks.find(l => l.kind === 'earned'), x = looks.find(l => l.kind === 'empty')
      // ⚠️ RE-PINNED (stamps-colour-1): in colour — earned = the picture on a white circle; to go = the same picture greyscale at 28% in a dashed circle
      t(`${W} ${kind}: earned = the picture on a white circle; to go = the same picture, greyscale and faint (28%), in a dashed circle`, e && e.bg === 'rgb(255, 255, 255)' && !!e.src && !/grayscale/.test(e.filter || '') && x && x.border === 'dashed' && x.src === e.src && /grayscale\(1\)/.test(x.filter || '') && /opacity\(0\.28\)/.test(x.filter || ''), JSON.stringify([e, x]))
      if (kind === 'logo') {
        t(`${W} logo: the "Your logo" chip carries the mini logo, and the stamps use it`, await page.locator(`[data-style="logo"] img[src="${MARK_URL}"]`).count() === 1 && await page.locator(`[data-loyalty-preview] [data-stamp] img[src="${MARK_URL}"]`).count() === 8)
        t(`${W} logo: no fallback line`, await page.locator('[data-loyalty-logo-fallback]').count() === 0)
        await shot('1-pro-logo')
        // + → 9
        await page.getByRole('button', { name: 'More stamps' }).click(); await page.waitForTimeout(400)
        t(`${W} +: 9 saved, the preview has 9 circles`, log.some(l => l.stampsRequired === 9) && (await page.locator('[data-loyalty-stamps-value]').innerText()).trim() === '9' && (await page.locator('[data-loyalty-preview] [data-stamp]').count()) === 9)
        await page.getByRole('button', { name: 'Fewer stamps' }).click(); await page.waitForTimeout(400)
        // No expiry
        await page.locator('[data-expiry="none"]').click(); await page.waitForTimeout(300)
        t(`${W} No expiry chosen and saved`, log.some(l => l.rewardExpiry === 'none') && (await page.locator('[data-expiry="none"]').getAttribute('aria-checked')) === 'true')
        // ⚠️ RE-PINNED (stamps-colour-1): no More ▾ — Flame is one of the five
        await page.locator('[data-loyalty-style] [data-style="flame"]').click(); await page.waitForTimeout(300)
        txt = await check('more')
        t(`${W} Flame chosen and saved; the stamps show the flame picture`, log.some(l => l.stampStyle === 'flame') && await page.locator('[data-loyalty-preview] [data-stamp] img[src="/loyalty-emoji/1f525.svg"]').count() === 8)
        await shot('2-more-icons')
        // Money off
        await page.locator('[data-type="amount_off"]').click(); await page.waitForTimeout(200)
        await page.locator('[data-loyalty-amount] input').fill('2.50'); await page.locator('[data-loyalty-amount] input').blur(); await page.waitForTimeout(400)
        txt = await check('money')
        t(`${W} Money off: £2.50, the words follow ("£2.50 off"), the preview "3 more for £2.50 off"`, log.some(l => l.rewardType === 'amount_off' && l.rewardAmountMinor === 250 && l.rewardLabel === '£2.50 off') && (await page.locator('[data-loyalty-preview-line]').innerText()).trim() === '3 more for £2.50 off', JSON.stringify(log.slice(-2)))
        await shot('4-money-off')
      } else {
        // ⚠️ RE-PINNED (stamps-colour-1): no fallback line — a logo that can't be used isn't offered; "Your emoji" is chosen and shown
        t(`${W} fallback: no "Your logo", "Your emoji" chosen, the stamps show 🍕`, !txt.includes('Your logo') && (await page.locator('[data-style="emoji"]').getAttribute('aria-checked')) === 'true' && await page.locator('[data-loyalty-preview] [data-stamp] img[src="/loyalty-emoji/1f355.svg"]').count() === 8)
        await shot('5-logo-fallback')
      }
    }
    if (width >= 1024 && kind === 'logo') {
      const side = await page.evaluate(() => { const f = document.querySelector('[data-loyalty-form]').getBoundingClientRect(), p = document.querySelector('[data-loyalty-preview]').getBoundingClientRect(); return p.left >= f.right - 1 && Math.abs(p.top - f.top) < 40 })
      t(`${W}: the preview sits on the right on a laptop`, side)
    }
    if (width < 768 && kind === 'logo') t(`${W}: the preview sits under the settings on a phone`, await page.evaluate(() => document.querySelector('[data-loyalty-preview]').getBoundingClientRect().top > document.querySelector('[data-loyalty-form]').getBoundingClientRect().bottom - 1))
    t(`${W} ${kind}: no page error`, errors.length === 0, errors.join(' / '))
  } catch (e) {
    t(`${W} ${kind}: ran to the end`, false, String(e).slice(0, 500))
    await page.screenshot({ path: path.join(OUT, `debug-${kind}-${W}.png`) }).catch(() => {})
  }
  await ctx.close()
}

// ══ CUSTOMER ════════════════════════════════════════════════════════════════════════════════════════════════════════════
const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())
const [yy, mm, dd] = today.split('-')
const EVENT = { id: '00000000-0000-4000-8000-00000000a201', date: `${dd}/${mm}/${yy}`, date_iso: today, date_friendly: 'Today', start_time: '00:00', end_time: '23:59', venue_name: 'Screens Market', village: 'Cambridge', postcode: 'CB2 3NJ', notes: '', status: 'open', collection_interval_mins: 5 }
// ⚠️ RE-PINNED (loyalty-rewards-1): the lookup's new shape — the dishes it covers, the one dish (Use adds it), the cap
const OFFER = { type: 'free_item', label: 'Free Margherita', covered: ['Margherita'], single: 'Margherita', capMinor: 1000, amountMinor: null, fallback: false }
const ORDER_KEY = 'l2screensorderkey01'
function confirmation(ready) {
  return { id: 41, status: 'confirmed', truck_name: 'Pizza Kitchen', truck_logo: null, slot: '18:30', requested_slot: '18:30', asap_estimate: null,
    items: [{ name: 'Garlic bread', quantity: 1, unit_price: 3.5, modifiers: [] }, ...(ready ? [] : [{ name: 'Margherita', quantity: 1, unit_price: 0, modifiers: [], loyalty: true }])],
    deals: [], total: 3.5, charges: null, payment_status: 'unpaid', customer_email: 'sam@example.com', money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, order_type: 'collection',
    loyalty: { truckName: 'Pizza Kitchen', colour: COLOUR, stamp: PIZZA, perVisit: true,   // ⚠️ RE-PINNED (stamps-colour-1): the emoji picture
      card: ready ? { stamps: 0, target: 8, left: 8, alreadyThisVisit: true, stampedThisOrder: true, ready: { label: 'Free Margherita', expiresAt: '2027-12-25T18:30:00.000Z' } }
        : { stamps: 5, target: 8, left: 3, alreadyThisVisit: false, stampedThisOrder: false, ready: null },
      reward: { type: 'free_item', label: 'Free Margherita', dish: 'Margherita', amountMinor: null } } }
}
async function customer(browser, width) {
  const ctx = await context(browser, width)
  const page = await ctx.newPage()
  const W = `${width}`
  const errors = []; const posts = []; let lookups = 0
  page.on('pageerror', e => errors.push(e.message))
  let ready = false
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/events') return json({ truck_slug: 'test-truck', truck_name: 'Pizza Kitchen', events: [EVENT], next_event: null, time: TIME })
    if (u.pathname === '/api/orders/loyalty-reward') { lookups++; const b = JSON.parse(req.postData() || '{}'); return json({ reward: b.email === 'sam@example.com' ? OFFER : null }) }
    if (u.pathname === `/api/orders/${ORDER_KEY}`) return json(confirmation(ready))
    if (u.pathname === '/api/delivery/check') return route.continue()   // a read (is delivery offered at this event?) — writes nothing
    if (req.method() !== 'GET') { posts.push(u.pathname); return json({ error: 'not sent (loyalty-2-screens)' }, 503) }
    return route.continue()
  })
  const check = async (step, sel) => {
    const g = await page.evaluate(geometry, sel)
    t(`${W} ${step}: nothing sticks out of its box or the screen`, g && g.out.length === 0, g && g.out.slice(0, 5).join(' / '))
    t(`${W} ${step}: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)))
    return g ? g.text : ''
  }
  try {
    await page.goto(`${BASE}/trucks/test-truck/order?event_id=${EVENT.id}`, { waitUntil: 'domcontentloaded', timeout: 240000 })
    await page.getByText('Garlic bread', { exact: true }).first().waitFor({ timeout: 180000 })
    const row = page.locator(':is(div,li,article)').filter({ has: page.getByText('Garlic bread', { exact: true }) }).filter({ has: page.getByRole('button', { name: /Add/ }) }).last()
    await row.scrollIntoViewIfNeeded(); await row.getByRole('button', { name: /Add/ }).first().click(); await page.waitForTimeout(800)
    await page.getByRole('button', { name: /Review & order/ }).click(); await page.waitForTimeout(1200)
    const emailBox = page.locator('input[type=email]').first()
    await emailBox.fill('nobody@example.com'); await page.waitForTimeout(1500)
    t(`${W} no ready reward: nothing at all is shown (and the lookup was asked once)`, await page.locator('[data-loyalty-box]').count() === 0 && lookups >= 1)
    await emailBox.fill('sam@example.com'); await page.waitForSelector('[data-loyalty-box]', { timeout: 8000 }).catch(() => {})
    let txt = await check('box', '[data-loyalty-box]')
    // ⚠️ RE-PINNED (loyalty-3): one row "🎁 {reward} is ready" + Use it (from your … loyalty card)
    t(`${W} box: "🎁 Free Margherita is ready" / "From your Pizza Kitchen loyalty card" / "Use it"`, txt.includes('🎁 Free Margherita is ready') && txt.includes('From your Pizza Kitchen loyalty card') && await page.locator('[data-loyalty-use]').innerText().then(s => s.trim() === 'Use it'), txt)
    await hidePortal(page); await page.locator('[data-loyalty-box]').scrollIntoViewIfNeeded()
    await page.locator('[data-loyalty-box]').screenshot({ path: path.join(OUT, `screens-6-checkout-box-${W}.png`) })
    await page.locator('[data-loyalty-use]').click(); await page.waitForTimeout(600)
    const body = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ')
    // ⚠️ RE-PINNED (loyalty-3): "{dish} (loyalty reward)" priced "Free"; the green "✓ … added" row with Undo
    // ⚠️ RE-PINNED (loyalty-rewards-1): Use adds the one ticked dish; the row reads "Free: Margherita"
    t(`${W} Use it: "Margherita (loyalty reward)" priced "Free" in the order, "Free: Margherita", the total still £3.50`, body.includes('Margherita (loyalty reward)') && (await page.locator('[data-loyalty-line]').innerText()).includes('Free') && body.includes('Free: Margherita') && /£3\.50/.test(body), body.slice(-500))
    t(`${W} Use it: the count includes the free dish ("2 items")`, /\b2 items\b/i.test(body), body.slice(0, 300))
    await hidePortal(page); await page.screenshot({ path: path.join(OUT, `screens-7-checkout-used-${W}.png`) })
    await page.locator('[data-loyalty-remove]').click(); await page.waitForTimeout(500)   // ⚠️ RE-PINNED (loyalty-3): Undo
    t(`${W} Undo: the free line is gone, the box offers "Use it" again`, await page.locator('[data-loyalty-line]').count() === 0 && await page.locator('[data-loyalty-use]').count() === 1)
    t(`${W} checkout: nothing was posted but the lookup`, posts.length === 0, posts.join(', '))
    // the confirmation
    for (const r of [false, true]) {
      ready = r
      await page.goto(`${BASE}/trucks/test-truck/order?confirm=${ORDER_KEY}`, { waitUntil: 'domcontentloaded', timeout: 240000 })
      await page.waitForSelector('[data-order-loyalty]', { timeout: 120000 })
      await page.waitForTimeout(600)
      txt = await check(r ? 'confirmation (ready)' : 'confirmation', '[data-order-loyalty]')
      if (!r) {
        t(`${W} confirmation: "Pizza Kitchen loyalty card", "You’ll earn 1 stamp when you collect this order.", 8 circles (5 earned), "5 stamps · 3 more for a free Margherita", "1 stamp per visit"`,
          txt.includes('Pizza Kitchen loyalty card') && txt.includes('You’ll earn 1 stamp when you collect this order.') && (await page.locator('[data-order-loyalty] [data-stamp="earned"]').count()) === 5 && (await page.locator('[data-order-loyalty] [data-stamp]').count()) === 8
          && txt.includes('5 stamps · 3 more for a free Margherita') && txt.includes('1 stamp per visit') && !txt.includes('Your reward is ready'), txt)
        t(`${W} confirmation: below the card, "Your loyalty card is linked to your email or phone number. No account needed."`, (await page.locator('[data-loyalty-linked]').innerText()).trim() === 'Your loyalty card is linked to your email or phone number. No account needed.')
        const page2 = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ')
        t(`${W} confirmation: the free dish reads "Margherita (loyalty reward)"`, page2.includes('Margherita (loyalty reward)'))
        t(`${W} confirmation: the card is in the truck's colour`, await page.evaluate(() => getComputedStyle(document.querySelector('[data-order-loyalty] [data-stamp-card]')).backgroundColor) === 'rgb(180, 65, 42)')
      } else {
        // ⚠️ RE-PINNED (loyalty-3 7c): the ready line first, then "Next reward: 8 stamps to go" — never "0 stamps · …"
        t(`${W} ready: "Your reward is ready: Free Margherita", then "Next reward: 8 stamps to go", "You’ve already got a stamp for this visit.", no "0 stamps"`, txt.includes('You’ve already got a stamp for this visit.') && txt.includes('Your reward is ready: Free Margherita') && txt.includes('Next reward: 8 stamps to go') && txt.indexOf('Your reward is ready') < txt.indexOf('Next reward') && !txt.includes('0 stamps'), txt)
      }
      await hidePortal(page); await page.locator('[data-order-loyalty]').screenshot({ path: path.join(OUT, `screens-${r ? '9-confirmation-ready' : '8-confirmation'}-${W}.png`) })
    }
    t(`${W} customer: no page error`, errors.length === 0, errors.join(' / '))
  } catch (e) {
    t(`${W} customer: ran to the end`, false, String(e).slice(0, 500))
    await page.screenshot({ path: path.join(OUT, `debug-customer-${W}.png`) }).catch(() => {})
  }
  await ctx.close()
}

async function run() {
  const browser = await pw.chromium.launch()
  try {
    for (const width of WIDTHS) {
      if (want('manage')) { head(`MANAGE ${width}`); for (const kind of ['logo', 'fallback', 'payg']) await manage(browser, width, kind) }
      if (want('customer')) { head(`CUSTOMER ${width}`); await customer(browser, width) }
    }
  } finally { await browser.close() }
  fs.writeFileSync(path.join(OUT, 'screens-results.json'), JSON.stringify({ pass, fail, results }, null, 1))
  console.log(`\nloyalty-2-screens: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch(e => { console.error(e); process.exit(1) })
