#!/usr/bin/env node
// scripts/forecast-ui-1-screens.cjs — forecast-ui-1 (24 December 2026, docs/forecast-ui-1-report.md). THE "NEXT MARKET" PANEL, ON SCREEN.
//
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · node scripts/forecast-ui-1-screens.cjs        WIDTHS=390,1280 (default)  ONLY_SCEN=forecast,details,newpitch,staff,planoff,live
//
// The REAL dashboard (/dashboard/<token>?tab=orders) on the dev server, ONE headless Chromium, with EVERY /api call answered here from
// fixtures (the pattern of scripts/event-once-1-screens.cjs): a made-up GB copy of the test truck and ONE market. Nothing reaches a
// database, Supabase, Stripe or PostHog — anything not on localhost is aborted. No real truck is opened (never Pizzeria Gusto or any
// trading truck). The get_market_outlook answer is shaped exactly like lib/forecast/outlook.ts's OutlookMarket (model 2).
// Scenarios:
//   forecast — owner, Pro, the market tomorrow, a forecast from 6 markets at the same place ("Good history"), a dish that ran out last time,
//              notes from last time, weather → the full panel;
//   details  — the same, "Show details" pressed;
//   newpitch — owner, fewer than 3 comparable markets and none at this place → "First market here", "No forecast yet", "Ordered so far";
//   staff    — a staff login (the server withholds the forecast: forecast null) → the prep, weather and notes only;
//   planoff  — a plan without forecasting (payg; forecast null) → the same as staff, no upsell;
//   live     — the market is open (service) → the panel is NOT rendered and get_market_outlook is never asked.
// Checks at each width: the panel's words; nothing sticks out of the panel; nothing covers its key parts (elementFromPoint); no sideways
// scroll; no page error. Writes docs/forecast-ui-1/screens-<scenario>-<width>.png (the viewport) and …-panel.png (the whole panel) and screens-results.json.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const BASE = process.env.BASE || 'http://localhost:3000'
const OUT = path.join(REPO, 'docs/forecast-ui-1')
const WIDTHS = (process.env.WIDTHS || '390,1280').split(',').map(Number)
fs.mkdirSync(OUT, { recursive: true })

let pass = 0, fail = 0
const fails = []
const t = (name, ok, detail) => { if (ok) pass++; else { fail++; fails.push(name); console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(detail).slice(0, 500)}` : ''}`) } }

// ── fixtures ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const TZ = 'Europe/London'
const fmt = (d, o) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o }).format(d)
const now = new Date()
const ymdOf = d => fmt(d, { year: 'numeric', month: '2-digit', day: '2-digit' }).split('/').reverse().join('-')
const hmOf = d => fmt(d, { hour: '2-digit', minute: '2-digit', hour12: false })
const plus = mins => new Date(now.getTime() + mins * 60_000)
const TODAY = ymdOf(now)
const TOMORROW = ymdOf(plus(1440))
const daysAgo = n => ymdOf(plus(-n * 1440))
const TIME = { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
const TRUCK_ID = 'fu1-truck'
const VENUE = 'Market Square'

const SCEN = {
  forecast: { status: 'confirmed', date: TOMORROW, s: '17:00', e: '21:00', role: 'owner', plan: 'pro', outlook: 'full' },
  details: { status: 'confirmed', date: TOMORROW, s: '17:00', e: '21:00', role: 'owner', plan: 'pro', outlook: 'full', details: true },
  newpitch: { status: 'confirmed', date: TOMORROW, s: '17:00', e: '21:00', role: 'owner', plan: 'pro', outlook: 'new', venue: 'Fair Field' },
  staff: { status: 'confirmed', date: TOMORROW, s: '17:00', e: '21:00', role: 'staff', plan: 'pro', outlook: 'prep' },
  planoff: { status: 'confirmed', date: TOMORROW, s: '17:00', e: '21:00', role: 'owner', plan: 'payg', outlook: 'prep' },
  live: (() => { const s = hmOf(plus(-30)), e = ymdOf(plus(180)) === TODAY ? hmOf(plus(180)) : '23:55'; return { status: 'open', date: TODAY, s: ymdOf(plus(-30)) === TODAY ? s : '00:05', e, role: 'owner', plan: 'pro', outlook: 'full', opened_at: plus(-30).toISOString() } })(),
}
const SCENARIOS = (process.env.ONLY_SCEN || Object.keys(SCEN).join(',')).split(',')

function eventRow(sc) {
  return {
    id: 'ev-1', truck_id: TRUCK_ID, event_date: sc.date, venue_name: sc.venue || VENUE, venue_address: null, address: null,
    town: 'Royston', postcode: 'SG8 7AA', start_time: `${sc.s}:00`, end_time: `${sc.e}:00`, status: sc.status, auto_open: false, auto_close: false,
    opened_at: sc.opened_at || null, closed_at: null, confirmed_at: plus(-1440).toISOString(), customer_note: null, notes: null, source: null,
    van_id: 'van-1', collection_interval_mins: 5, paused_until: null, extra_wait_mins: 0, order_ready_override: null,
    is_private: false, private_name: null, event_type_id: null, overlap_dismissed_at: null,
  }
}
function dashTruck(token, sc) {
  return { id: TRUCK_ID, name: 'Test Kitchen (forecast-ui-1)', slug: 'fu1-test-kitchen', dashboard_token: token, country: 'GB', currency: 'GBP',
    money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
    show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
    plan: sc.plan, trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
    phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs' }
}
const MENU_ITEMS = [['Margherita', 9.5, 'Pizza'], ['Pepperoni', 11, 'Pizza'], ['Nduja & Honey', 12.5, 'Pizza'], ['Garlic Bread', 4.5, 'Sides'], ['San Pellegrino', 2.5, 'Drinks']]
  .map(([name, price, category], i) => ({ id: `item-${i}`, name, description: '', price, category, available: true, stock_remaining: null, allergens: [], dietary: [], spiciness: null, modifierGroups: [] }))
const MENU = { truck: { id: TRUCK_ID, name: 'Test Kitchen (forecast-ui-1)', money: { currency: 'GBP', locale: 'en-GB' }, time: TIME },
  menu: { categories: ['Pizza', 'Sides', 'Drinks'].map((n, i) => ({ id: `cat-${i}`, name: n, prep_secs: 0, batch_size: null, allowNotes: false, modifierGroups: [], subcategories: [] })), items: MENU_ITEMS, upsell_rules: [], bundles: [] } }

const prepDish = (dish, total) => ({ dish, total, ahead: total, atMarket: 0, combos: [{ options: [], count: total }], options: {} })
const PREP = (() => {
  const dishes = [prepDish('Margherita', 9), prepDish('Pepperoni', 6), prepDish('Nduja & Honey', 4), prepDish('Garlic Bread', 5)]
  const part = { orders: 14, units: 24, slots: [{ slot: null, units: 24, dishes }], dishes, options: {} }
  return { ...part, counts: { counted: 14, pending: 0, asap: 14, ahead: 14, atMarket: 0 }, pending: { orders: 0, units: 0, slots: [], dishes: [], options: {} }, notes: null }
})()
const WEATHER = { credit: 'Weather data from MET Norway (CC BY 4.0)', readings: [{ kind: 'evening_before', status: 'ok', tempMinC: 9.2, tempMaxC: 13.6, precipMm: 1.4, symbol: 'lightrain_day', fetchedAt: plus(-60).toISOString() }] }
const note = (id, body) => ({ id, body, createdAt: plus(-7 * 1440).toISOString() })
const compared = [7, 14, 21, 28, 35, 42].map((d, i) => ({ id: `past-${i}`, date: daysAgo(d), venue: VENUE, kind: 'regular', orders: [84, 77, 92, 71, 88, 80][i], weight: Math.round(0.92 ** i * 100) / 100 }))
function forecast2(kind) {
  if (kind === 'new') return { model: 'v2', status: 'not_enough_history', kind: 'one_off', level: null, historyLabel: null, hoursBefore: 26, orders: { aheadNow: 14, expected: null, low: null, high: null, spread: null },
    units: null, usuallyAheadShare: null, compared: [], leftOut: [], soldOut: [], notRaised: { temporary: 0, notOffered: 0, paused: 0 }, atThisPlace: 0, dishes: [] }
  return { model: 'v2', status: 'ok', kind: 'regular', level: 'kind_place', historyLabel: 'good', hoursBefore: 26,
    orders: { aheadNow: 14, expected: 82, low: 70, high: 95, spread: 12 }, units: { aheadNow: 24, expected: 148, low: 126, high: 170, spread: 22 }, usuallyAheadShare: 0.18,
    compared, leftOut: [{ id: 'past-x', date: daysAgo(49), venue: VENUE, reason: 'closed_early' }],
    soldOut: [{ id: 'past-0', date: daysAgo(7), dish: 'Nduja & Honey', how: 'sold_out', lostUnits: 6 }], notRaised: { temporary: 1, notOffered: 0, paused: 0 }, atThisPlace: 6,
    dishes: [
      { key: 'item-0', dish: 'Margherita', aheadNow: 9, expected: 48, low: 41, high: 56, soldOutRaised: false, ranOutLastTime: false },
      { key: 'item-1', dish: 'Pepperoni', aheadNow: 6, expected: 36, low: 30, high: 43, soldOutRaised: false, ranOutLastTime: false },
      { key: 'item-2', dish: 'Nduja & Honey', aheadNow: 4, expected: 27, low: 22, high: 33, soldOutRaised: true, ranOutLastTime: true },
      { key: 'item-3', dish: 'Garlic Bread', aheadNow: 5, expected: 29, low: 24, high: 35, soldOutRaised: false, ranOutLastTime: false },
    ] }
}
function outlook(sc) {
  const full = sc.outlook !== 'prep'
  return { ok: true, withheld: full ? [] : ['forecast'], forecastOff: sc.plan === 'payg', markets: [{
    event: { id: 'ev-1', date: sc.date, start: sc.s, end: sc.e, status: sc.status, venue: sc.venue || VENUE, isPrivate: false, place: (sc.venue || VENUE).toLowerCase() },
    prep: PREP,
    forecast: full ? forecast2(sc.outlook) : null,
    weather: WEATHER,
    notes: [],
    holiday: { name: null, known: true },
    lastTime: sc.outlook === 'new' ? null : { eventId: 'past-0', date: daysAgo(7), venue: VENUE, notes: [note('n-1', 'Busy from 18:00 — two people on the oven. Nduja ran out at 19:40.')] },
    accuracy: full && sc.outlook === 'full' ? [{ eventId: 'past-0', date: daysAgo(7), venue: VENUE, kind: 'regular', low: 68, high: 92, actual: 84 }, { eventId: 'past-1', date: daysAgo(14), venue: VENUE, kind: 'regular', low: 70, high: 96, actual: 77 }] : null,
  }] }
}

async function wire(page, sc, token, asked) {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  // DEV-ONLY SHIM (React StrictMode), as in event-once-1-screens: let the dashboard's first read finish.
  await page.addInitScript(() => {
    const t0 = Date.now(); const ab = AbortController.prototype.abort
    AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) }
  })
  const ev = eventRow(sc)
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    const local = u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1'
    if (!local) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/dashboard') {
      return json({ truck: dashTruck(token, sc), orders: [], slots: [], payments: {}, heldAuthorisations: [], paymentFailures: [], effectiveOrderReady: false,
        vanOrderReadyDefault: false, vanShowCookingStep: false, catConfigs: {}, activeVanCount: 1, vanBuzzerCount: null, requiresPin: false, userRole: sc.role,
        offlinePauseEventId: ev.id, eventType: null })
    }
    if (u.pathname === '/api/events/manage') return json({ events: [ev], order_counts: { [ev.id]: 0 } })
    if (u.pathname === '/api/events/affected-orders') return json({ orders: [] })
    if (u.pathname === '/api/event-types') return json({ ok: true, types: [] })
    if (u.pathname.startsWith('/api/menu/')) return json(MENU)
    if (u.pathname.startsWith('/api/slots/')) return json({ slots: [], queueByCat: {}, catConfigs: {}, tz: TZ, queryDate: ev.event_date, capacityInputs: null })
    if (u.pathname === '/api/manage') {
      const body = JSON.parse(req.postData() || '{}')
      if (body.action === 'get_market_outlook') { asked.n++; return json(outlook(sc)) }
      return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
    }
    if (u.pathname === '/api/auth/me') return json({ error: 'signed out' }, 401)
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return errors
}

/** Geometry of the panel: anything sticking out of it, and whether its key parts are covered by something else. */
function geometry() {
  const p = document.querySelector('section[data-next-market]')
  if (!p) return null
  const pr = p.getBoundingClientRect()
  const out = []
  for (const el of p.querySelectorAll('*')) {
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue
    if (r.left < pr.left - 0.5 || r.right > pr.right + 0.5) out.push(`${el.tagName.toLowerCase()} "${(el.textContent || '').trim().slice(0, 40)}" ${Math.round(r.left)}–${Math.round(r.right)} vs ${Math.round(pr.left)}–${Math.round(pr.right)}`)
    if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible' && el.children.length === 0) out.push(`text overflow: ${el.tagName.toLowerCase()} "${(el.textContent || '').trim().slice(0, 40)}"`)
  }
  const covered = []
  for (const sel of ['[data-next-market-expect]', '[data-next-market-label]', '[data-next-market-first]', '[data-next-market-dishes] li', '[data-next-market-ordered] li', '[data-next-market-add-note]', 'h2']) {
    for (const el of p.querySelectorAll(sel)) {
      el.scrollIntoView({ block: 'center' })
      const r = el.getBoundingClientRect(); if (r.width < 1) continue
      for (const [x, y] of [[r.left + 2, r.top + r.height / 2], [r.right - 2, r.top + r.height / 2], [r.left + r.width / 2, r.top + r.height / 2]]) {
        const hit = document.elementFromPoint(x, y)
        if (!hit || !(el === hit || el.contains(hit) || hit.contains(el))) { covered.push(`${sel} at ${Math.round(x)},${Math.round(y)} → ${hit ? hit.tagName.toLowerCase() + '.' + String(hit.className).slice(0, 60) : 'nothing'}`); break }
      }
    }
  }
  // back to the top: the dashboard scrolls inside its own container, so reset every scrolled ancestor, not just the window
  for (let el = p.parentElement; el; el = el.parentElement) el.scrollTop = 0
  window.scrollTo(0, 0)
  return { out, covered, text: p.innerText, width: Math.round(pr.width), left: Math.round(pr.left) }
}

async function run() {
  const browser = await pw.chromium.launch()
  const iphone = pw.devices['iPhone 13']
  try {
    for (const scName of SCENARIOS) {
      const sc = SCEN[scName]
      const token = 'fu1-test-kitchen-fixture'
      for (const width of WIDTHS) {
        const dev = width <= 430 ? iphone : null
        const ua = (dev ? dev.userAgent : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15') + ' HatchGrabNativeApp'
        const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: width <= 430 ? 844 : 900 }, deviceScaleFactor: 1,
          isMobile: !!dev, hasTouch: !!dev, userAgent: ua, locale: 'en-GB', timezoneId: TZ })
        const page = await ctx.newPage()
        const asked = { n: 0 }
        const errors = await wire(page, sc, token, asked)
        const id = `${scName} ${width}`
        try {
          await page.goto(`${BASE}/dashboard/${token}?tab=orders`, { waitUntil: 'domcontentloaded', timeout: 120000 })
          await page.waitForSelector('#dashboard-event-bar', { timeout: 60000 })
          if (scName === 'live') {
            await page.waitForTimeout(3500)
            t(`${id}: live market — no Next market panel`, (await page.locator('[data-next-market]').count()) === 0)
            t(`${id}: live market — get_market_outlook never asked`, asked.n === 0, `asked ${asked.n}×`)
          } else {
            await page.waitForSelector('section[data-next-market]', { timeout: 30000 })
            if (sc.details) { await page.getByRole('button', { name: 'Show details' }).click(); await page.waitForTimeout(400) }
            await page.waitForTimeout(600)
            const g = await page.evaluate(geometry)
            const txt = g ? g.text.replace(/\s+/g, ' ') : ''
            t(`${id}: nothing sticks out of the panel`, g && g.out.length === 0, g && g.out.slice(0, 6).join(' / '))
            t(`${id}: nothing covers the panel's parts`, g && g.covered.length === 0, g && g.covered.slice(0, 6).join(' / '))
            // Q1 = B (Dominic, 25 Dec 2026): the event bar shows the market's venue, date and time; the panel never repeats them (the event-once
            // rule). "Next market" and the weather stay. The venue may still appear in the based-on line ("…at Market Square…") and past
            // markets' rows in Show details, never as the panel's heading.
            const head = await page.evaluate(() => { const p = document.querySelector('section[data-next-market]'); const h = p.firstElementChild; return { h2: p.querySelectorAll('h2').length, head: h ? h.innerText.replace(/\s+/g, ' ') : '' } })
            const ownDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${sc.date}T12:00:00Z`)).replace('Sept', 'Sep')
            t(`${id}: Q1 B — no venue heading, no market date or time in the panel`, head.h2 === 0 && !txt.includes(`${sc.s}–${sc.e}`) && !txt.includes(ownDate) && !head.head.includes(sc.venue || VENUE), JSON.stringify(head) + ' / ' + ownDate)
            t(`${id}: Q1 B — "Next market" label and the weather in the header`, /^NEXT MARKET/i.test(head.head) && /9–14°C · 1\.4 mm rain/.test(head.head), head.head)
            if (sc.outlook === 'new' || sc.outlook === 'prep') t(`${id}: Q1 B — the venue appears nowhere in this panel`, !txt.includes(sc.venue || VENUE), txt.slice(0, 300))
            t(`${id}: weather shown with the MET credit`, /9–14°C/.test(txt) && /1\.4 mm rain/.test(txt) && /Weather data from MET Norway \(CC BY 4\.0\)/.test(txt), txt.slice(0, 300))
            t(`${id}: notes from last time + "+ Add a note"`, /Notes from last time/i.test(txt) && (sc.outlook === 'new' ? /No notes/i.test(txt) || /Add a note/.test(txt) : /Nduja ran out at 19:40/.test(txt)) && /\+ Add a note/.test(txt), txt.slice(0, 400))
            if (sc.outlook === 'full') {
              t(`${id}: "Expect 70–95 orders"`, /Expect 70–95 orders/.test(txt), txt.slice(0, 300))
              t(`${id}: based on previous markets at Market Square`, txt.includes('Based on your previous markets at Market Square and the orders received so far.'), txt.slice(0, 400))
              t(`${id}: "Good history" label`, /Good history/.test(txt))
              t(`${id}: "Orders so far" 14`, /Orders so far\s*14/.test(txt), txt.slice(0, 400))
              t(`${id}: expected sales by dish with "{n} ordered" and ranges`, /Expected sales by dish/i.test(txt) && /Margherita\s*9 ordered\s*41–56/.test(txt) && /Garlic Bread\s*5 ordered\s*24–35/.test(txt), txt.slice(0, 600))
              t(`${id}: "ran out last time" on Nduja only`, (await page.locator('[data-next-market-ran-out]').count()) === 1 && /Nduja & Honey\s*4 ordered\s*Ran out last time/i.test(txt), txt.slice(0, 600))
              t(`${id}: "Show details"/"Hide details"`, sc.details ? /Hide details/.test(txt) : /Show details/.test(txt))
              if (sc.details) {
                t(`${id}: details — markets compared (6)`, /Markets compared \(6\)/.test(txt) && /84 orders/.test(txt), txt.slice(-900))
                t(`${id}: details — recent forecast vs actual`, /Forecast 68–92 · actual 84/.test(txt), txt.slice(-900))
                t(`${id}: details — sell-out adjustment`, /Nduja & Honey ran out \([^)]+\): \+6 added/.test(txt), txt.slice(-900))
                t(`${id}: details — left out and why`, /closed early/i.test(txt), txt.slice(-900))
              }
            }
            if (sc.outlook === 'new') {
              t(`${id}: "First market here"`, /First market here/.test(txt))
              t(`${id}: "No forecast yet" + the sentence`, /No forecast yet/.test(txt) && txt.includes('We need a few markets here first. Your forecast starts after your third market at this pitch.'), txt.slice(0, 400))
              t(`${id}: "Ordered so far" list`, /Ordered so far/i.test(txt) && /Margherita\s*9/.test(txt) && /Garlic Bread\s*5/.test(txt), txt.slice(0, 500))
              t(`${id}: no number, no label`, !/Expect /.test(txt) && !/history|Early estimate/i.test(txt))
            }
            if (sc.outlook === 'prep') {
              t(`${id}: prep only — "Ordered so far" per dish`, /Ordered so far/i.test(txt) && /Pepperoni\s*6/.test(txt), txt.slice(0, 500))
              t(`${id}: prep only — no forecast number, no label, no "No forecast yet"`, !/Expect /.test(txt) && !/Good history|Some history|Early estimate|No forecast yet|First market here/.test(txt), txt)
              t(`${id}: prep only — no upsell wording`, !/upgrade|Pro plan|Unlimited|unlock|subscribe/i.test(txt), txt)
              t(`${id}: prep only — no Show details`, !/Show details/.test(txt))
            }
          }
          t(`${id}: no page error`, errors.length === 0, errors.join(' / '))
          t(`${id}: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)))
          await page.screenshot({ path: path.join(OUT, `screens-${scName}-${width}.png`) })   // the viewport, as the operator sees it
          // the whole panel (the dashboard scrolls inside its own container, so a full-page shot is only the viewport)
          if (sc.details) {   // the details, scrolled to their end inside the dashboard's scroller (a viewport shot: nothing hidden)
            await page.evaluate(() => document.querySelector('[data-next-market-details]').scrollIntoView({ block: 'end' }))
            await page.waitForTimeout(300)
            await page.screenshot({ path: path.join(OUT, `screens-${scName}-${width}-end.png`) })
            await page.evaluate(() => window.scrollTo(0, 0))
          }
          if (scName !== 'live') await page.locator('section[data-next-market]').screenshot({ path: path.join(OUT, `screens-${scName}-${width}-panel.png`) })
        } catch (e) { t(`${id}: loaded`, false, e.message) }
        await page.close(); await ctx.close()
      }
    }
  } finally { await browser.close() }
}

;(async () => {
  await run()
  console.log(`\nforecast-ui-1-screens: ${pass} passed, ${fail} failed`)
  fs.writeFileSync(path.join(OUT, 'screens-results.json'), JSON.stringify({ pass, fail, fails }, null, 1))
  process.exit(fail ? 1 : 0)
})()
