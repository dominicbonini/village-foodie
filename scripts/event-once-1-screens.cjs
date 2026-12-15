#!/usr/bin/env node
// scripts/event-once-1-screens.cjs — event-once-1 (14 December 2026, docs/event-once-1-report.md).
//
// 🔴 THE RULE (Dominic, 14 December 2026): when the event (venue, date, times) is shown in the EVENT BAR — the strip at the top
// of the dashboard (#dashboard-event-bar) and of the kitchen screen (#kds-event-bar) — it must NEVER also appear anywhere else on
// the same screen. This script FAILS if it does.
//
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · node scripts/event-once-1-screens.cjs                 (LABEL=after by default; LABEL=before only for the before shots)
//       ONLY=chromium|webkit  ONLY_SCEN=live,future  WIDTHS=390,1512  NO_SHOTS=1 (checks only)
//
// The REAL dashboard (/dashboard/<token>?tab=orders|add) and the REAL kitchen screen (/dashboard/<token>/kds) on the dev server,
// with EVERY /api call answered here from fixtures: a made-up GB truck "Test Kitchen (event-once-1)" and ONE event whose status,
// date and privacy each scenario sets. Nothing reaches a database, Supabase, Stripe or PostHog — anything not on localhost is
// aborted. No real truck is opened (never Pizzeria Gusto or any trading truck).
//   • The OPERATOR view uses a made-up token and the native app's user-agent marker (HatchGrabNativeApp), which is how proxy.ts
//     lets a page through to authenticate its own data calls — and those are answered here. The page itself is the web page
//     (Capacitor is absent, so isNativeApp() is false).
//   • The DEMO view uses a `demo-` token, so it is the real demo dashboard (isDemo).
// Scenarios: live (open) · notstarted (confirmed, today) · future (confirmed, +5 days) · finished (closed 3 minutes ago, selected
// by ?event=) · noevent · private (🔒 name, venue must appear NOWHERE) · custom (a custom event type) · mismatch (kitchen screen:
// the server answers with a different event) · demo (the demo dashboard, live).
// Writes docs/event-once-1/<label>-<engine>-<scenario>-<view>-<width>.png (the viewport; the text checks read the whole page).
//
// ── event-once-2 (14 December 2026, docs/event-once-2-report.md) — extended, same rule, plus: ─────────────────────────────────
//   • scenarios `tomorrow` (confirmed, +1 day) and `longvenue` (live, "The Old Rectory Gardens — Great Chishill"); 320 px is now a
//     default width;
//   • the bar's day: from 640 px the date line reads "📅 Today · 14 Dec" / "📅 Tomorrow · 15 Dec" / "📅 Sat 19 Dec"; below 640 px a
//     day that is not today LEADS the one line ("Sat 19 Dec · 📍 …", Dominic's "B — day first"), today's line has no day, and the
//     demo has neither; the day is still never repeated outside the bar;
//   • the Manage event pop-up's heading: a private event's name ("🔒 Sarah & Tom’s wedding — Private event"), never its venue; a
//     public event's heading unchanged (the venue);
//   • the bar's HEIGHT at every width, written to <label>-heights.json; an `after` run compares it with before-heights.json in the
//     same folder when there is one (identical, or it fails).
//   OUT=docs/event-once-2  VIEWS=orders,kds   (LABEL=before measures and shoots only: the new rules are not checked on old code)
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const BASE = process.env.BASE || 'http://localhost:3000'
const LABEL = process.env.LABEL || 'after'
const OUT = process.env.OUT ? path.resolve(REPO, process.env.OUT) : path.join(REPO, 'docs/event-once-1')   // event-once-2: OUT overrides
const ENGINES = (process.env.ONLY || 'chromium,webkit').split(',')
const WIDTHS = (process.env.WIDTHS || '320,390,820,1512').split(',').map(Number)   // event-once-2: + 320
const ONLY_VIEWS = process.env.VIEWS ? process.env.VIEWS.split(',') : null
const NO_SHOTS = !!process.env.NO_SHOTS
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
const TODAY = ymdOf(now)
const plus = mins => new Date(now.getTime() + mins * 60_000)
/** a [start, end] on today's date that does not cross midnight (clamped), as HH:MM */
function win(fromMin, toMin) {
  let s = hmOf(plus(fromMin)), e = hmOf(plus(toMin))
  if (ymdOf(plus(fromMin)) !== TODAY) s = '00:05'
  if (ymdOf(plus(toMin)) !== TODAY || e <= s) e = '23:55'
  return [s, e]
}
const TIME = { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
const TRUCK_ID = 'eo1-truck'
const FUTURE = ymdOf(plus(5 * 1440))
const FUTURE_DAYMONTH = fmt(new Date(`${FUTURE}T12:00:00Z`), { day: 'numeric', month: 'short' }) // e.g. "19 Dec"
// event-once-2: the bar's day label, as the product writes it in en-GB ("Sep", never Intl's "Sept")
const TOMORROW = ymdOf(plus(1440))
const dayMonthOf = ymd => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${ymd}T12:00:00Z`)).replace('Sept', 'Sep')
const barDayLabel = ymd => ymd === TODAY ? `Today · ${dayMonthOf(ymd)}` : ymd === TOMORROW ? `Tomorrow · ${dayMonthOf(ymd)}`
  : new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${ymd}T12:00:00Z`)).replace('Sept', 'Sep')
const heights = {}

const SCEN = {
  live: () => { const [s, e] = win(-30, 180); return { status: 'open', date: TODAY, s, e, opened_at: plus(-30).toISOString() } },
  notstarted: () => { const [s, e] = win(60, 240); return { status: 'confirmed', date: TODAY, s, e } },
  future: () => ({ status: 'confirmed', date: FUTURE, s: '17:00', e: '21:00' }),
  tomorrow: () => ({ status: 'confirmed', date: TOMORROW, s: '17:00', e: '21:00' }),   // event-once-2
  longvenue: () => { const [s, e] = win(-30, 180); return { status: 'open', date: TODAY, s, e, venue: 'The Old Rectory Gardens', town: 'Great Chishill' } },   // event-once-2
  finished: () => { const [s, e] = win(-180, -3); return { status: 'closed', date: TODAY, s, e, closed_at: new Date(Date.now() - 3 * 60_000).toISOString(), select: true } },   // event-once-2: closed_at when the scenario runs, not when the script started — a two-engine run takes over 10 minutes and the banner only shows for 10
  noevent: () => null,
  private: () => { const [s, e] = win(-30, 180); return { status: 'open', date: TODAY, s, e, is_private: true, private_name: 'Sarah & Tom’s wedding', venue: 'Oak Barn', town: 'Little Hadham' } },
  custom: () => { const [s, e] = win(-30, 180); return { status: 'open', date: TODAY, s, e, type: { id: 'type-wed', name: 'Wedding catering' } } },
  mismatch: () => { const [s, e] = win(-30, 180); return { status: 'open', date: TODAY, s, e, mismatch: true } },
  demo: () => { const [s, e] = win(-30, 180); return { status: 'open', date: TODAY, s, e, demo: true } },
  // A5: today has ONLY an unapproved event, and an approved one is on a later date. The dashboard selects NOTHING (rule 1's
  // carve-out, lib/event-default.ts pickDashboardDefaultEvent); the old panel's own cold-start default picked the later event.
  a5: () => ({ status: 'confirmed', date: FUTURE, s: '17:00', e: '21:00', barEmpty: true,
    others: [{ id: 'ev-u', status: 'unconfirmed', date: TODAY, s: '12:00', e: '15:00', venue: 'Fair Field', town: 'Ashwell' }] }),
}
const VIEWS_FOR = { mismatch: ['kds'], demo: ['orders', 'add'], a5: ['orders', 'add'] }
const SCENARIOS = (process.env.ONLY_SCEN || Object.keys(SCEN).join(',')).split(',')

function eventRow(sc) {
  if (!sc) return null
  return {
    id: sc.id || 'ev-1', truck_id: TRUCK_ID, event_date: sc.date, venue_name: sc.venue || 'Market Square', venue_address: null, address: null,
    town: sc.town || 'Royston', postcode: 'SG8 7AA', start_time: `${sc.s}:00`, end_time: `${sc.e}:00`, status: sc.status, auto_open: false, auto_close: false,
    opened_at: sc.opened_at || null, closed_at: sc.closed_at || null, confirmed_at: plus(-1440).toISOString(), customer_note: null, notes: null, source: null,
    van_id: 'van-1', collection_interval_mins: 5, paused_until: null, extra_wait_mins: 0, order_ready_override: null,
    is_private: sc.is_private || false, private_name: sc.private_name || null, event_type_id: sc.type ? sc.type.id : null, overlap_dismissed_at: null,
  }
}
function dashTruck(token) {
  return { id: TRUCK_ID, name: 'Test Kitchen (event-once-1)', slug: 'eo1-test-kitchen', dashboard_token: token, country: 'GB', currency: 'GBP',
    money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
    show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
    plan: 'pro', trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
    phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs' }
}
const MENU_ITEMS = [['Margherita', 9.5, 'Pizza'], ['Pepperoni', 11, 'Pizza'], ['Garlic Bread', 4.5, 'Sides'], ['San Pellegrino', 2.5, 'Drinks']]
  .map(([name, price, category], i) => ({ id: `item-${i}`, name, description: '', price, category, available: true, stock_remaining: null, allergens: [], dietary: [], spiciness: null, modifierGroups: [] }))
const MENU = { truck: { id: TRUCK_ID, name: 'Test Kitchen (event-once-1)', money: { currency: 'GBP', locale: 'en-GB' }, time: TIME },
  menu: { categories: ['Pizza', 'Sides', 'Drinks'].map((n, i) => ({ id: `cat-${i}`, name: n, prep_secs: 0, batch_size: null, allowNotes: false, modifierGroups: [], subcategories: [] })), items: MENU_ITEMS, upsell_rules: [], bundles: [] } }

async function wire(page, sc, token) {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  // ⚠️ DEV-ONLY SHIM (React StrictMode). In development React mounts, unmounts and remounts every component once, so the
  // dashboard's unmount cleanup aborts its FIRST read before it is sent, and the remount's read is then dropped by the in-flight
  // guard (lib/dashboard-read.ts decideRead). A fresh device with no saved truck shows "Can’t take orders on this device right
  // now". Production does not double-mount. Ignoring abort() for the first 1.5 s lets that first read finish, as in production.
  await page.addInitScript(() => {
    const t0 = Date.now(); const ab = AbortController.prototype.abort
    AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) }
  })
  const ev = eventRow(sc)
  const evs = ev ? [ev, ...((sc && sc.others) || []).map(eventRow)] : []
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    const local = u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1'
    if (!local) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/dashboard') {
      const asked = u.searchParams.get('event_id')
      return json({ truck: dashTruck(token), orders: [], slots: [], payments: {}, heldAuthorisations: [], paymentFailures: [], effectiveOrderReady: false,
        vanOrderReadyDefault: false, vanShowCookingStep: false, catConfigs: {}, activeVanCount: 1, vanBuzzerCount: null, requiresPin: false, userRole: 'owner',
        offlinePauseEventId: sc && sc.mismatch && asked ? 'ev-other' : (asked || (ev ? ev.id : null)),
        eventType: sc && sc.type ? { id: sc.type.id, name: sc.type.name, buzzer_prompt: null, takes_cash: null, order_ready: null, collection_interval_mins: null, offline_protection: null, offline_protection_mode: null } : null,
        ...(sc && sc.demo ? { demo: { extraction_source: 'upload', expires_at: null, discovery_truck_id: null, public_ref: null, first_opened_at: null } } : {}) })
    }
    if (u.pathname === '/api/events/manage') return json({ events: evs, order_counts: Object.fromEntries(evs.map(e => [e.id, 0])) })
    if (u.pathname === '/api/events/affected-orders') return json({ orders: [] })
    if (u.pathname === '/api/event-types') {
      const body = JSON.parse(req.postData() || '{}')
      if (body.action === 'load') return json({ ok: true, types: sc && sc.type ? [{ id: sc.type.id, name: sc.type.name, kind: 'custom' }] : [] })
      return json({ ok: false }, 404)
    }
    if (u.pathname.startsWith('/api/menu/')) return json(MENU)
    if (u.pathname.startsWith('/api/slots/')) return json({ slots: [], queueByCat: {}, catConfigs: {}, tz: TZ, queryDate: ev ? ev.event_date : TODAY, capacityInputs: null })
    if (u.pathname === '/api/manage') return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
    if (u.pathname === '/api/auth/me') return json({ error: 'signed out' }, 401)
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return errors
}

// ── what the screen shows, outside the event bar ─────────────────────────────────────────────────────────────────────────
/** Every rendered, visible text on the page (scrolled-away text included — it is still this screen), split into the bar's own
 *  text and the rest. Dialogs are not open in any shot. */
function readScreen(barSel) {
  const bar = document.querySelector(barSel)
  const inBar = [], rest = []
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (w.nextNode()) {
    const n = w.currentNode; const txt = (n.textContent || '').replace(/\s+/g, ' ').trim(); if (!txt) continue
    const el = n.parentElement; if (!el || el.closest('script,style,noscript,template')) continue
    if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue
    const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect()
    if (b.width < 1 || b.height < 1) continue
    ;(bar && bar.contains(el) ? inBar : rest).push(txt)
  }
  return { hasBar: !!bar, bar: inBar.join(' '), rest: rest.join(' | ') }
}
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** The facts of the event that must not be repeated outside the bar. */
function eventFacts(sc) {
  const venue = sc.venue || 'Market Square', town = sc.town || 'Royston'
  const facts = [
    ['venue', new RegExp(esc(venue))], ['town', new RegExp(esc(town))],
    ['time range', new RegExp(`${esc(sc.s)}\\s*[–-]\\s*${esc(sc.e)}`)],
    ['"ended at"', /ended at/i],
  ]
  if (sc.private_name) facts.push(['private name', new RegExp(esc(sc.private_name.split(' ')[0]))])
  if (sc.date !== TODAY) facts.push(['date', new RegExp(`\\b${esc(dayMonthOf(sc.date))}\\b`)])   // event-once-2: any day, not only +5
  return facts
}

async function run(engineName) {
  const engine = pw[engineName]
  const browser = await engine.launch()
  const iphone = pw.devices['iPhone 13'], ipad = pw.devices['iPad Pro 11']
  for (const scName of SCENARIOS) {
    const sc = SCEN[scName]()
    const token = sc && sc.demo ? 'demo-eoonefixture' : 'eo1-test-kitchen-fixture'
    for (const width of WIDTHS) {
      const dev = width <= 430 ? iphone : width <= 1024 ? ipad : null
      const ua = (dev ? dev.userAgent : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15') + (sc && sc.demo ? '' : ' HatchGrabNativeApp')
      const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width, height: width <= 430 ? 844 : width <= 1024 ? 1180 : 945 }, deviceScaleFactor: 1,
        isMobile: engineName === 'chromium' ? !!dev : undefined, hasTouch: !!dev, userAgent: ua, locale: 'en-GB', timezoneId: TZ })
      for (const view of (VIEWS_FOR[scName] || ['orders', 'add', 'kds']).filter(v => !ONLY_VIEWS || ONLY_VIEWS.includes(v))) {
        const page = await ctx.newPage()
        const errors = await wire(page, sc, token)
        const sel = sc && sc.select ? `&event=ev-1` : ''
        const url = view === 'kds'
          ? `${BASE}/dashboard/${token}/kds${sc ? `?event_id=ev-1&date=${sc.date}` : ''}`
          : `${BASE}/dashboard/${token}?tab=${view}${sel}`
        const id = `${LABEL} ${engineName} ${scName} ${view} ${width}`
        try {
          await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 })
          const barSel = view === 'kds' ? '#kds-event-bar' : '#dashboard-event-bar'
          // settle: the bar renders, then the event resolves (or there is none)
          await page.waitForSelector(view === 'kds' ? 'body' : barSel, { timeout: 60000 })
          await page.waitForTimeout(view === 'kds' ? 3500 : 2500)
          const scr = await page.evaluate(readScreen, barSel)
          if (!NO_SHOTS) await page.screenshot({ path: path.join(OUT, `${LABEL}-${engineName}-${scName}-${view}-${width}.png`) })
          // 🔴 THE RULE: the event's facts appear in the bar and nowhere else.
          if (sc) {
            const facts = eventFacts(sc)
            const repeated = facts.filter(([, re]) => re.test(scr.rest)).map(([n]) => n)
            t(`${id}: the event is not repeated outside the bar`, repeated.length === 0, `${repeated.join(', ')} — ${scr.rest.slice(0, 400)}`)
            if (sc.is_private) t(`${id}: a private event's venue appears nowhere, the bar included`, !/Oak Barn|Little Hadham/.test(scr.bar + scr.rest), scr.bar)
            if (sc.barEmpty) t(`${id}: the bar shows no event (A5)`, scr.hasBar && !/Market Square|Fair Field/.test(scr.bar), scr.bar)
            if (!sc.mismatch && !sc.barEmpty) {
              t(`${id}: the bar shows the event`, scr.hasBar && (sc.is_private ? /Sarah/.test(scr.bar) && /Private event/.test(scr.bar) : new RegExp(esc(sc.venue || 'Market Square')).test(scr.bar)), scr.bar || '(no bar)')
              t(`${id}: the bar shows the times`, new RegExp(`${esc(sc.s)}\\s*[–-]\\s*${esc(sc.e)}`).test(scr.bar), scr.bar)
            }
            if (sc.type && view !== 'kds') t(`${id}: the bar shows the custom type`, /Wedding catering/.test(scr.bar), scr.bar)
          }
          if (LABEL === 'after') {
            if ((!sc || sc.barEmpty) && view !== 'kds') t(`${id}: no event → "Select event" box`, (sc && sc.barEmpty && view === 'orders' ? /Approve an event to take orders/ : /No event selected/).test(scr.rest) && /Select event/.test(scr.rest), scr.rest.slice(0, 300))
            if (scName === 'notstarted' && view === 'kds') t(`${id}: Start event button`, /Start event/.test(scr.rest), scr.rest.slice(0, 300))
            if (scName === 'notstarted' && view === 'add' && width >= 640) t(`${id}: Start event + Change event`, /Start event/.test(scr.rest) && /Change event/.test(scr.rest), scr.rest.slice(0, 300))
            if (scName === 'notstarted' && view === 'add' && width >= 640) t(`${id}: today-not-open note`, /not yet open for orders/.test(scr.rest), scr.rest.slice(0, 300))
            if (scName === 'future' && view === 'add' && width >= 640) t(`${id}: future-event note, no date`, /Future event selected/.test(scr.rest), scr.rest.slice(0, 300))
            if (scName === 'finished' && view !== 'add') t(`${id}: "Event finished" banner`, /Event finished/.test(scr.rest), scr.rest.slice(0, 300))
            if (scName === 'finished' && view === 'add' && width >= 640) t(`${id}: Restart event + event-ended note`, /Restart event/.test(scr.rest) && /This event has ended/.test(scr.rest), scr.rest.slice(0, 300))
            if (scName === 'mismatch') t(`${id}: mismatch banner without the venue`, /Orders not loaded for this event/.test(scr.rest), scr.rest.slice(0, 300))
            if (view === 'add' && sc && width < 640) t(`${id}: no phone event line`, (await page.locator('[data-phone-event-line]').count()) === 0)
          }
          // ── event-once-2 ──
          const bm = await page.evaluate(sel => {
            const b = document.querySelector(sel); if (!b) return null
            const day = b.querySelector('[data-bar-phone-day]'); const vis = el => !!el && el.checkVisibility({ checkVisibilityCSS: true }) && el.getBoundingClientRect().width > 0
            const title = day ? day.parentElement : null
            const dateLine = [...b.querySelectorAll('span')].find(x => x.textContent.startsWith('📅') && vis(x))
            return { h: Math.round(b.getBoundingClientRect().height * 100) / 100, phoneDay: vis(day) ? day.textContent : null, phoneDayInDom: !!day,
              dayCut: vis(day) && title ? day.getBoundingClientRect().right > title.getBoundingClientRect().right + 0.5 : null, dateLine: dateLine ? dateLine.textContent : null }
          }, barSel)
          if (bm) heights[`${engineName} ${scName} ${view} ${width}`] = bm.h
          if (bm && sc && !sc.barEmpty && LABEL !== 'before') {
            const label = barDayLabel(sc.date)
            if (sc.demo) t(`${id}: demo — no day on the bar at all (unchanged)`, !bm.phoneDayInDom && !bm.dateLine, JSON.stringify(bm))
            else if (width >= 640) t(`${id}: the date line reads "📅 ${label}" (and no phone day)`, bm.dateLine === `📅 ${label}` && !bm.phoneDay, JSON.stringify(bm))
            else if (sc.date === TODAY) t(`${id}: phone, today — no day on the line (exactly as before)`, !bm.phoneDayInDom && !bm.dateLine, JSON.stringify(bm))
            else {
              t(`${id}: phone, not today — the line starts "${label} · " and the date line stays hidden`, bm.phoneDay === `${label} · ` && !bm.dateLine && scr.bar.startsWith(`${label} ·`), JSON.stringify(bm) + ' / ' + scr.bar)
              if (bm.dayCut) console.log(`  · ${id}: the day itself is cut by the line's width (${label})`)
              if (bm.dayCut !== null) heights[`${engineName} ${scName} ${view} ${width} dayCut`] = bm.dayCut
            }
          }
          // ── event-once-2: the Manage event pop-up's heading ──
          if (LABEL !== 'before' && sc && !sc.demo && !sc.barEmpty && !sc.mismatch && (sc.is_private || scName === 'live') && view !== 'add') {
            const opener = page.locator('button:visible').filter({ hasText: /Manage event/ }).first()
            await opener.click()
            const h3 = page.locator('div.fixed.inset-0 h3').first()
            await h3.waitFor({ timeout: 8000 })
            const pop = await page.evaluate(() => { const d = document.querySelector('div.fixed.inset-0 h3')?.closest('div.fixed.inset-0'); return { head: d.querySelector('h3').innerText, all: d.innerText } })
            if (sc.is_private) t(`${id}: Manage event heading is "🔒 Sarah & Tom’s wedding — Private event", no venue anywhere in it`, pop.head.replace(/\s+/g, ' ').trim() === '🔒 Sarah & Tom’s wedding — Private event' && !/Oak Barn|Little Hadham/.test(pop.all), pop.head + ' / ' + pop.all.slice(0, 200))
            else t(`${id}: Manage event heading unchanged for a public event (the venue)`, pop.head.trim() === 'Market Square — Royston', pop.head)
            if (!NO_SHOTS) await page.screenshot({ path: path.join(OUT, `${LABEL}-${engineName}-${scName}-${view}-manage-event-${width}.png`) })
            // close it with its own × (the non-committing arm), so the next check starts from the bare screen
            await page.locator('div.fixed.inset-0').filter({ has: page.locator('h3') }).locator('button:has-text("×")').first().click()
            await page.locator('div.fixed.inset-0 h3').first().waitFor({ state: 'detached', timeout: 8000 })
          }
          t(`${id}: no page error`, errors.length === 0, errors.join(' / '))
          t(`${id}: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)))
          // B1: on a phone, Manage event ▾ → Change event opens the picker.
          if (LABEL === 'after' && scName === 'live' && view === 'orders' && width < 640) {
            await page.getByRole('button', { name: /Manage event/ }).first().click()
            await page.getByRole('button', { name: /Change event/ }).first().click()
            await page.waitForTimeout(1200)
            const picker = await page.getByText('Select event', { exact: false }).first().isVisible().catch(() => false)
            if (!NO_SHOTS) await page.screenshot({ path: path.join(OUT, `${LABEL}-${engineName}-live-phone-change-event-picker-${width}.png`) })
            t(`${id}: phone Manage event → Change event opens the picker`, picker)
          }
        } catch (e) { t(`${id}: loaded`, false, e.message) }
        await page.close()
      }
      await ctx.close()
    }
  }
  await browser.close()
}

;(async () => {
  for (const e of ENGINES) { console.log(`\n── ${e} (${LABEL})`); await run(e) }
  // event-once-2: the bar's height, before and after — identical at every width, or it fails
  fs.writeFileSync(path.join(OUT, `${LABEL}-heights.json`), JSON.stringify(heights, null, 1))
  const beforeFile = path.join(OUT, 'before-heights.json')
  if (LABEL === 'after' && fs.existsSync(beforeFile)) {
    const before = JSON.parse(fs.readFileSync(beforeFile, 'utf8'))
    for (const [k, h] of Object.entries(heights)) if (!k.endsWith('dayCut') && k in before) t(`bar height ${k}: ${before[k]} → ${h}`, before[k] === h, `${before[k]} → ${h}`)
  }
  console.log(`\n${LABEL}: ${pass} passed, ${fail} failed`)
  fs.writeFileSync(path.join(OUT, `${LABEL}-results.json`), JSON.stringify({ pass, fail, fails }, null, 1))
  process.exit(fail && LABEL === 'after' ? 1 : 0)
})()
