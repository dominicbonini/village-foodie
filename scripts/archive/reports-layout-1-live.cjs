#!/usr/bin/env node
// scripts/reports-layout-1-live.cjs — reports-layout-1 (26 December 2026, docs/reports-layout-1-report.md). THE REAL MANAGE PAGE: the
// Reports pills in the URL and the two hand-offs between Reports › Accounting and Settings › Accounting.
//
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · node scripts/reports-layout-1-live.cjs        WIDTHS=390,1280 (default)
//
// /manage/<token> on the dev server, ONE headless Chromium, with EVERY /api call answered here from fixtures (the reviews-1-screens
// pattern): a made-up GB copy of the test truck, "Test Kitchen (reports-layout-1)". Nothing reaches a database or any other service —
// anything not on localhost is aborted. Steps at each width (UK, en-GB):
// RE-PINNED (reports-sales-1): Reports › Accounting is now "Sent to …" in Reports › Sales; both hand-offs land there (no ?section=).
//   ?tab=reports → Sales & profit (no ?section=); the Forecasts pill → ?section=forecasts; a link straight to ?section=accounting opens
//   Reports › Accounting; "Settings ›" → Settings, #accounting, the Accounting section scrolled to below the bar (its tab lit);
//   "See what's been sent ›" → Reports › Accounting again; the waiting line in Settings.
// Writes docs/reports-layout-1/live-<step>-<width>.png and live-results.json.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const BASE = process.env.BASE || 'http://localhost:3000'
const OUT = path.join(REPO, 'docs/reports-layout-1')
const WIDTHS = (process.env.WIDTHS || '390,1280').split(',').map(Number)
fs.mkdirSync(OUT, { recursive: true })

let pass = 0, fail = 0
const results = []
const t = (name, ok, detail) => { results.push({ name, ok: !!ok }); if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600)}` : ''}`) } }

const TZ = 'Europe/London'
const TIME = { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
const TOKEN = 'rl1-test-kitchen-fixture'
const TRUCK_ID = 'rl1-truck'
const GB_SETTINGS = require('./_europe-settings-fixtures.cjs').LIVE().find(r => r.countryCode === 'GB')
function truck() {
  return { id: TRUCK_ID, name: 'Test Kitchen (reports-layout-1)', slug: 'rl1-test-kitchen', dashboard_token: TOKEN, country: 'GB', currency: 'GBP',
    money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
    show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
    plan: 'pro', trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
    phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs', events: [], plan_status: 'active' }
}
const HISTORY = JSON.parse(fs.readFileSync(path.join(OUT, 'history-example.json'), 'utf8'))
const dayLabel = day => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`))
for (const d of HISTORY.days) d.label = dayLabel(d.day)
const SETTINGS_PAGE = { available: true, providers: ['xero', 'quickbooks'], planAllows: true, taxWord: 'VAT',
  waiting: { day: '2026-12-09', label: dayLabel('2026-12-09'), event: 'Night Market' },
  connection: { provider: 'xero', program: 'Xero', orgName: 'Pizza Kitchen Ltd', status: 'active', pauseReason: null, pausePart: null, pausePartLabel: null, drafts: true, draftsAvailable: true,
    lastSent: { at: '8 Dec, 05:04', day: 'Mon 7 Dec', amount: '£9.50', reference: 'HG-20261207-SALES' }, failure: null,
    rows: [{ row: 'sales', picked: 'A200', choices: [{ id: 'A200', label: '200 · Sales' }] }], taxRows: [], creatable: [], chartAt: '2026-12-08T05:04:00Z', stale: false } }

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
    if (u.pathname === '/api/manage' && req.method() === 'GET') return json({ truck: truck(), countrySettings: GB_SETTINGS,
      appsAvailable: { ios: false, android: false }, plans: require('./_plans-catalog-fixture.cjs').seedCatalog(), whatsappConnection: null, whatsappUsage: null, userRole: 'owner', currentUserId: null,
      ownerEmail: 'test@example.com', ownerAuthUserId: null, categories: [], items: [], subcategories: [], modifierGroups: [], modifierOptions: [],
      categoryModGroups: [], itemModGroups: [], bundles: [], upsellRules: [], pendingEmailChange: null })
    if (u.pathname === '/api/manage') {
      const b = JSON.parse(req.postData() || '{}')
      if (b.action === 'get_accounting_history') return json(HISTORY)
      if (b.action === 'get_accounting_settings') return json(SETTINGS_PAGE)
      if (b.action === 'get_accounting_file') return json(b.format === 'offer' ? { quickbooks: true, sage: true, hasSales: true } : { ok: false, reason: 'no_days' })
      if (b.action === 'get_market_outlook') return json({ ok: true, withheld: [], forecastOff: false, markets: [] })
      if (b.action === 'get_forecast_review') return json({ ok: true, markets: [] })
      if (b.action === 'get_report') return json({ ok: true, report: { totalOrders: 0, orders: [], eventsMap: {}, eventsByDate: {}, itemCategories: {}, categoryOrder: [], topItems: [], accounts: { rows: [], currency: 'GBP', taxLabel: 'VAT', taxInclusive: true } } })
      if (b.action === 'delivery_status') return json({ cardReady: true, open: 0, next: null, lookupReady: true })
      if (b.action === 'get_review_settings') return json({ settings: { enabled: false, url: null, place: null, timing: '2h' }, findAvailable: false })
      return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }], events: [] })
    }
    if (u.pathname === '/api/auth/me') return json({ first_name: 'Test' })
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return errors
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
      const errors = await wire(page)
      const W = `${width}`
      const shot = step => page.evaluate(() => { document.querySelectorAll('nextjs-portal').forEach(e => { e.style.display = 'none' }) }).catch(() => {}).then(() => page.screenshot({ path: path.join(OUT, `live-${step}-${W}.png`) }))
      const url = () => new URL(page.url())
      try {
        await page.goto(`${BASE}/manage/${TOKEN}?tab=reports`, { waitUntil: 'domcontentloaded', timeout: 180000 })
        await page.waitForSelector('[data-reports-section="sales"]', { timeout: 180000 }); await page.waitForTimeout(600)
        t(`${W} ?tab=reports opens Sales & profit (selected), no ?section=`, (await page.locator('[data-reports-section="sales"]').getAttribute('aria-selected')) === 'true' && !url().searchParams.has('section'))
        await page.locator('[data-reports-section="forecasts"]').click(); await page.waitForSelector('[data-forecasts]'); await page.waitForTimeout(400)
        t(`${W} the Forecasts pill → ?section=forecasts (the tab stays reports)`, url().searchParams.get('section') === 'forecasts' && url().searchParams.get('tab') === 'reports', page.url())
        await page.goto(`${BASE}/manage/${TOKEN}?section=accounting`, { waitUntil: 'domcontentloaded', timeout: 180000 })
        // RE-PINNED (reports-sales-1, 27 December 2026): the Accounting pill is gone — an old ?section=accounting link opens Reports › Sales at "Sent to …"
        await page.waitForSelector('[data-reports-sent="connected"]', { timeout: 180000 }); await page.waitForTimeout(1200)
        const sentAt = await page.evaluate(() => { const r = document.querySelector('[data-reports-sent="connected"]').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight } })
        t(`${W} RE-PINNED (reports-sales-1): a link to ?section=accounting opens Reports › Sales, "Sent to Xero" in view`, (await page.locator('[data-reports-section="sales"]').getAttribute('aria-selected')) === 'true' && (await page.locator('[data-reports-section]').count()) === 2 && sentAt.top < sentAt.h && sentAt.bottom > 0, sentAt)
        await shot('1-reports-accounting')
        await page.locator('[data-reports-sent="connected"] [data-accounting-tab-settings]').click()
        await page.waitForSelector('[data-accounting-connected]', { timeout: 30000 }); await page.waitForTimeout(1800)
        const pos = await page.evaluate(() => {
          const s = document.getElementById('accounting'); const bar = document.querySelector('[data-settings-tab]')?.closest('[data-subtab-bar]')
          const r = s.getBoundingClientRect(); const b = bar ? bar.getBoundingClientRect() : { bottom: 0 }
          return { top: Math.round(r.top), barBottom: Math.round(b.bottom), h: innerHeight, lit: document.querySelector('[data-settings-tab="accounting"]')?.getAttribute('aria-selected') }
        })
        t(`${W} "Settings ›" → Settings (its bar shown, no ?section=) with #accounting, the Accounting section scrolled to just below the bar, its tab lit`, (await page.locator('[data-settings-tab]').count()) > 0 && !url().searchParams.has('section') && url().hash === '#accounting' && pos.top >= pos.barBottom - 4 && pos.top <= pos.barBottom + 40 && pos.lit === 'true', { url: page.url(), ...pos })
        t(`${W} Settings › Accounting: "Wed 9 Dec is waiting for Night Market to be closed."`, (await page.locator('[data-accounting-waiting]').innerText()) === `${dayLabel('2026-12-09')} is waiting for Night Market to be closed.`)
        await shot('2-settings-accounting')
        await page.locator('[data-accounting-see-sent]').click()
        await page.waitForSelector('[data-reports-sent="connected"]', { timeout: 30000 }); await page.waitForTimeout(1200)
        const seenAt = await page.evaluate(() => { const r = document.querySelector('[data-reports-sent="connected"]').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight } })
        t(`${W} RE-PINNED (reports-sales-1): "See what's been sent ›" → Reports › Sales at "Sent to …" (no ?section=, the #accounting dropped)`, (await page.locator('[data-reports-section="sales"]').getAttribute('aria-selected')) === 'true' && !url().searchParams.has('section') && seenAt.top < seenAt.h && seenAt.bottom > 0 && url().hash === '', page.url())
        t(`${W} no page error`, !errors.length, errors.join(' / '))
      } finally { await ctx.close() }
    }
  } finally { await browser.close() }
  fs.writeFileSync(path.join(OUT, 'live-results.json'), JSON.stringify({ pass, fail, results }, null, 1))
  console.log(`\nreports-layout-1-live: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch(e => { console.error(e); process.exit(1) })
