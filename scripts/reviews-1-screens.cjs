#!/usr/bin/env node
// scripts/reviews-1-screens.cjs — reviews-1 (25 December 2026, docs/reviews-1-report.md). MANAGE › SETTINGS › "ASK FOR GOOGLE REVIEWS", ON SCREEN.
//
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · node scripts/reviews-1-screens.cjs        WIDTHS=390,1280 (default)
//
// The REAL Manage page (/manage/<token>?tab=settings) on the dev server, ONE headless Chromium, with EVERY /api call answered here from
// fixtures (the pattern of scripts/brand-logo-2-screens.cjs): a made-up GB copy of the test truck, "Test Kitchen (reviews-1)". Nothing
// reaches a database, Google, Supabase, Stripe or PostHog — anything not on localhost is aborted. The three review actions are answered by
// a small in-harness copy of the save rules (lib/reviews/settings.ts nextSettings is proven in scripts/reviews-1.cjs).
// Steps at each width (UK, en-GB): off with no link (switch greyed, the paste box, Find my business) → an invalid link (the message, nothing
// saved) → a valid g.page link (saved, shown, the switch can go on) → switch on → Change → Find my business (search, results with name and
// address, tap, confirm) → the four timing choices (Next morning). Checks: the words, nothing sticks out of the card, no sideways scroll,
// no page error. Writes docs/reviews-1/screens-<step>-<width>.png (the card) and screens-results.json.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const BASE = process.env.BASE || 'http://localhost:3000'
const OUT = path.join(REPO, 'docs/reviews-1')
const WIDTHS = (process.env.WIDTHS || '390,1280').split(',').map(Number)
fs.mkdirSync(OUT, { recursive: true })

let pass = 0, fail = 0
const results = []
const t = (name, ok, detail) => { results.push({ name, ok: !!ok }); if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(detail).slice(0, 600)}` : ''}`) } }

// ── fixtures ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const TZ = 'Europe/London'
const TIME = { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
const TOKEN = 'r1-test-kitchen-fixture'
const TRUCK_ID = 'r1-truck'
const GB_SETTINGS = require('./_europe-settings-fixtures.cjs').LIVE().find(r => r.countryCode === 'GB')
const PLACE = 'ChIJN1t_tDeuEmsRUsoyG83frY4'
const REVIEW_URL = `https://search.google.com/local/writereview?placeid=${PLACE}`
function truck() {
  return { id: TRUCK_ID, name: 'Test Kitchen (reviews-1)', slug: 'r1-test-kitchen', dashboard_token: TOKEN, country: 'GB', currency: 'GBP',
    money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
    show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
    plan: 'payg', trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
    phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs', events: [], plan_status: 'active' }
}
const RESULTS = [
  { placeId: PLACE, name: 'Test Kitchen', address: '1 Market Hill, Cambridge CB2 3NJ, UK' },
  { placeId: 'ChIJ_second_place_123', name: 'Test Kitchen Street Food', address: 'Ely Market, Market Street, Ely CB7 4LS, UK' },
]

async function wire(page, state, log) {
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
    if (u.pathname === '/api/manage' && req.method() === 'GET') return json({ truck: truck(), countrySettings: GB_SETTINGS,
      appsAvailable: { ios: false, android: false }, plans: require('./_plans-catalog-fixture.cjs').seedCatalog(), whatsappConnection: null, whatsappUsage: null, userRole: 'owner', currentUserId: null,
      ownerEmail: 'test@example.com', ownerAuthUserId: null, categories: [], items: [], subcategories: [], modifierGroups: [], modifierOptions: [],
      categoryModGroups: [], itemModGroups: [], bundles: [], upsellRules: [], pendingEmailChange: null })
    if (u.pathname === '/api/manage') {
      const b = JSON.parse(req.postData() || '{}')
      if (b.action === 'get_review_settings') return json({ settings: state.s, findAvailable: true })
      if (b.action === 'find_google_business') { log.push(['find', b.query]); return json({ state: 'ok', results: RESULTS }) }
      if (b.action === 'update_review_settings') {
        log.push(['update', b])
        const s = { ...state.s }
        if (b.place !== undefined) { s.place = b.place; s.url = `https://search.google.com/local/writereview?placeid=${b.place.placeId}` }
        else if (b.link !== undefined) { if (!/^https:\/\/(g\.page\/r\/|search\.google\.com\/local\/|maps\.app\.goo\.gl\/)/.test(b.link)) return json({ error: 'Invalid URL', code: 'invalid_url' }, 400); s.url = b.link; s.place = null }
        if (b.timing !== undefined) s.timing = b.timing
        if (b.enabled !== undefined) { if (b.enabled && !s.url) return json({ error: 'Invalid URL', code: 'invalid_url' }, 400); s.enabled = b.enabled }
        state.s = s
        return json({ ok: true, settings: s })
      }
      if (b.action === 'delivery_status') return json({ cardReady: true, open: 0, next: null, lookupReady: true })
      return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
    }
    if (u.pathname === '/api/auth/me') return json({ first_name: 'Test' })
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return errors
}

/** The card: anything sticking out of it (or out of the viewport), and its text. */
function geometry() {
  const head = document.querySelector('[data-reviews-card]')
  if (!head) return null
  const card = head.parentElement
  const cr = card.getBoundingClientRect()
  const out = []
  for (const el of card.querySelectorAll('*')) {
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue
    if (r.left < cr.left - 0.5 || r.right > cr.right + 0.5) out.push(`${el.tagName.toLowerCase()} "${(el.textContent || '').trim().slice(0, 40)}" ${Math.round(r.left)}–${Math.round(r.right)} vs ${Math.round(cr.left)}–${Math.round(cr.right)}`)
  }
  if (cr.right > innerWidth + 0.5 || cr.left < -0.5) out.push(`card ${Math.round(cr.left)}–${Math.round(cr.right)} vs viewport ${innerWidth}`)
  return { out, text: card.innerText.replace(/\s+/g, ' '), width: Math.round(cr.width) }
}

async function run() {
  const browser = await pw.chromium.launch()
  const iphone = pw.devices['iPhone 13']
  try {
    for (const width of WIDTHS) {
      const dev = width <= 430 ? iphone : null
      const ua = (dev ? dev.userAgent : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15') + ' HatchGrabNativeApp'
      const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: width <= 430 ? 844 : 900 }, deviceScaleFactor: 1,
        isMobile: !!dev, hasTouch: !!dev, userAgent: ua, locale: 'en-GB', timezoneId: TZ })
      const page = await ctx.newPage()
      const state = { s: { enabled: false, url: null, place: null, timing: '2h' } }
      const log = []
      const errors = await wire(page, state, log)
      const W = `${width}`
      const card = () => page.locator('[data-reviews-card]').locator('xpath=..')
      const shot = async step => { await page.evaluate(() => { document.querySelectorAll('nextjs-portal').forEach(e => { e.style.display = 'none' }) }).catch(() => {}); await card().screenshot({ path: path.join(OUT, `screens-${step}-${W}.png`) }) }
      const check = async step => {
        const g = await page.evaluate(geometry)
        t(`${W} ${step}: nothing sticks out of the card or the screen`, g && g.out.length === 0, g && g.out.slice(0, 5).join(' / '))
        t(`${W} ${step}: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)))
        return g ? g.text : ''
      }
      try {
        await page.goto(`${BASE}/manage/${TOKEN}?tab=settings`, { waitUntil: 'domcontentloaded', timeout: 180000 })
        await page.waitForSelector('[data-reviews-card]', { timeout: 120000 })
        await card().scrollIntoViewIfNeeded(); await page.waitForTimeout(800)

        // 1 · off, no link
        let txt = await check('off')
        t(`${W} off: the header words`, txt.includes('ASK FOR GOOGLE REVIEWS') || /Ask for Google reviews/i.test(txt), txt.slice(0, 200))
        t(`${W} off: the help line`, txt.includes('When an order is marked collected or delivered, we email the customer a link to review you on Google.'))
        t(`${W} off: the switch is off and greyed (no link yet), with the reason`, await page.locator('[data-reviews-switch] [role=switch]').isDisabled() && (await page.locator('[data-reviews-switch] [role=switch]').getAttribute('aria-checked')) === 'false' && txt.includes('Add your Google review link to switch this on.'))
        t(`${W} off: "Your Google review link", the paste box and Find my business`, txt.includes('Your Google review link') && (await page.locator('[data-reviews-input]').count()) === 1 && (await page.locator('[data-reviews-find]').count()) === 1)
        t(`${W} off: the four timing choices, 2 hours chosen`, ['1 hour', '2 hours', '4 hours', 'Next morning'].every(s => txt.includes(s)) && (await page.locator('[data-timing="2h"]').getAttribute('aria-checked')) === 'true')
        t(`${W} off: the 60-day line`, txt.includes('Each customer is asked at most once every 60 days, never for cancelled or refunded orders, and can unsubscribe at any time.'))
        await shot('1-off')

        // 2 · an invalid link
        await page.fill('[data-reviews-input]', 'https://www.facebook.com/testkitchen')
        await page.getByRole('button', { name: 'Save link' }).click(); await page.waitForTimeout(300)
        txt = await check('invalid')
        t(`${W} invalid: the short message, nothing saved`, txt.includes('That isn’t a Google review link. Paste the link from your Google Business Profile, or use Find my business.') && !log.some(l => l[0] === 'update'), JSON.stringify(log))
        await shot('2-invalid')

        // 3 · a valid link
        await page.fill('[data-reviews-input]', 'https://g.page/r/CbAbC123xyz/review')
        await page.getByRole('button', { name: 'Save link' }).click(); await page.waitForSelector('[data-reviews-current]', { timeout: 5000 }).catch(() => {}); await page.waitForTimeout(300)
        txt = await check('valid')
        t(`${W} valid: saved and shown, the switch now usable`, log.some(l => l[0] === 'update' && l[1].link === 'https://g.page/r/CbAbC123xyz/review') && txt.includes('https://g.page/r/CbAbC123xyz/review') && await page.locator('[data-reviews-switch] [role=switch]').isEnabled() && !txt.includes('Add your Google review link'), txt.slice(0, 300))
        await shot('3-valid-link')

        // 4 · switch on
        await page.locator('[data-reviews-switch] [role=switch]').click(); await page.waitForTimeout(400)
        t(`${W} on: the switch is on (saved enabled)`, (await page.locator('[data-reviews-switch] [role=switch]').getAttribute('aria-checked')) === 'true' && log.some(l => l[0] === 'update' && l[1].enabled === true))
        await check('on'); await shot('4-on')

        // 5 · Find my business: search, results, tap, confirm
        await card().getByRole('button', { name: 'Change', exact: true }).click(); await page.waitForTimeout(200)
        await page.locator('[data-reviews-find]').click(); await page.waitForTimeout(200)
        t(`${W} find: the search box starts with the truck's name`, (await page.inputValue('[data-reviews-query]')) === 'Test Kitchen (reviews-1)')
        await page.fill('[data-reviews-query]', 'Test Kitchen Cambridge')
        await page.getByRole('button', { name: 'Search', exact: true }).click(); await page.waitForSelector('[data-reviews-results]', { timeout: 5000 }).catch(() => {}); await page.waitForTimeout(300)
        txt = await check('results')
        t(`${W} find: one search, results with name + address, "Tap your business to choose it."`, log.filter(l => l[0] === 'find').length === 1 && log.find(l => l[0] === 'find')[1] === 'Test Kitchen Cambridge' && txt.includes('Tap your business to choose it.') && txt.includes('1 Market Hill, Cambridge CB2 3NJ, UK') && txt.includes('Test Kitchen Street Food'), txt.slice(0, 400))
        await shot('5-results')
        await page.locator('[data-reviews-results] button').first().click(); await page.waitForTimeout(200)
        txt = await check('confirm')
        t(`${W} confirm: "Is this your business?" with the one tapped, nothing saved yet`, txt.includes('Is this your business?') && txt.includes('Yes, use this business') && !log.some(l => l[0] === 'update' && l[1].place))
        await shot('6-confirm')
        await page.getByRole('button', { name: 'Yes, use this business' }).click(); await page.waitForSelector('[data-reviews-current]', { timeout: 5000 }).catch(() => {}); await page.waitForTimeout(300)
        txt = await check('confirmed')
        t(`${W} confirmed: the place saved (its ID), its name and address shown`, log.some(l => l[0] === 'update' && l[1].place && l[1].place.placeId === PLACE) && state.s.url === REVIEW_URL && txt.includes('Test Kitchen') && txt.includes('1 Market Hill, Cambridge CB2 3NJ, UK'), txt.slice(0, 300))
        await shot('7-place')

        // 6 · timing
        await page.locator('[data-timing="next_morning"]').click(); await page.waitForTimeout(300)
        t(`${W} timing: "Next morning" chosen and saved`, (await page.locator('[data-timing="next_morning"]').getAttribute('aria-checked')) === 'true' && log.some(l => l[0] === 'update' && l[1].timing === 'next_morning'))
        await check('timing'); await shot('8-timing')
        // the card in its place: RE-PINNED (reports-sales-1) — its own Settings sub-tab "Reviews" (was the Order settings section), viewport shot
        await page.evaluate(() => { document.querySelectorAll('nextjs-portal').forEach(e => { e.style.display = 'none' }) }).catch(() => {})
        await page.screenshot({ path: path.join(OUT, `screens-9-in-settings-${W}.png`) })
        t(`${W}: RE-PINNED (reports-sales-1): the card sits in Settings › Reviews, not in Order settings`, await page.evaluate(() => !!document.querySelector('#reviews[data-settings-reviews] [data-reviews-card]') && !document.querySelector('#order-settings [data-reviews-card]')))
        t(`${W}: no page error`, errors.length === 0, errors.join(' / '))
      } catch (e) {
        t(`${W}: ran to the end`, false, String(e).slice(0, 500))
        await page.screenshot({ path: path.join(OUT, `debug-${W}.png`) }).catch(() => {})
      }
      await ctx.close()
    }
  } finally { await browser.close() }
  fs.writeFileSync(path.join(OUT, 'screens-results.json'), JSON.stringify({ pass, fail, results }, null, 1))
  console.log(`\nreviews-1-screens: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch(e => { console.error(e); process.exit(1) })
