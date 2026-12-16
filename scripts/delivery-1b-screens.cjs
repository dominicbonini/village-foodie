#!/usr/bin/env node
// scripts/delivery-1b-screens.cjs — delivery-1b (15 December 2026, docs/delivery-1b-report.md): the delivery screens, BY HAND (it needs
// local browsers and the ONE dev server). Writes docs/delivery-1b/*.png (images stay out of git) and docs/delivery-1b/screens-log.txt.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/delivery-1b-screens.cjs      ONLY=customer,manage,dashboard,kds,docs
//
// Pizza Kitchen (test-truck) ONLY, on the event scripts/_delivery-1-live.cjs made (docs/delivery-1/live-event.json). Nothing is written:
// every POST that would change something is answered here, never sent (the screens are looked at, not used).
//   • CUSTOMER (390 px, iPhone): the real order page. test-truck has no card payments, so — as the brief allows for the customer
//     screens ONLY — /api/menu/test-truck is passed through with `card_payments_ready: true` and `delivery: { mins: 20 }`, and
//     /api/delivery/check is answered from test-truck's own terms (3 mi, £2, free from £25, min £15, 20 min) with a fixed result
//     per postcode. The confirmation reads the real delivery order; "after Out for delivery" only changes its status in the reply.
//   • OPERATOR (1440 px; the kitchen column 240 px): the real dashboard, kitchen screen and Manage with the native app's marker
//     (HatchGrabNativeApp), which is how proxy.ts lets a page through to authenticate its own data calls. The dashboard's data is
//     test-truck's real data (the live run's orders). Manage's GET needs a signed-in owner, so its reply is test-truck's real Manage
//     data read in-process (the route's own GET, access granted for test-truck only — read-only, no writes in that handler), with
//     the owner's email replaced by owner@example.test.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const pw = require('playwright')

const BASE = process.env.BASE || 'http://hatchgrab.localhost:3000'
const OUT = path.join(REPO, 'docs/delivery-1b')
fs.mkdirSync(OUT, { recursive: true })
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const want = s => !ONLY || ONLY.includes(s)
const TRUCK = 'test-truck'
const EV = JSON.parse(fs.readFileSync(path.join(REPO, 'docs/delivery-1/live-event.json'), 'utf8'))
const TERMS = { feeMinor: 200, freeFromMinor: 2500, minOrderMinor: 1500, mins: 20, maxPer30: 2 }
const POSTCODES = {
  CO94PY: { result: 'inside', postcode: 'CO9 4PY', town: 'Ridgewell' },
  CB21TN: { result: 'outside', postcode: 'CB2 1TN', town: null },
  ZZ999ZZ: { result: 'not_found', postcode: 'ZZ99 9ZZ', town: null },
  CO92AA: { result: 'unavailable', postcode: 'CO9 2AA', town: null },   // "lookup down"
}
const NATIVE_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 HatchGrabNativeApp'

let pass = 0, fail = 0
const log = []
const t = (label, ok, detail) => { const l = ok ? `  ✓ ${label}` : `  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600)}` : ''}`; if (ok) pass++; else fail++; console.log(l); log.push(l) }
const head = s => { const l = `\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`; console.log(l); log.push(l) }
const shots = []
async function shot(page, name, opts = {}) {
  const file = path.join(OUT, `${name}.png`)
  await page.evaluate(() => { document.querySelectorAll('nextjs-portal').forEach(e => { e.style.display = 'none' }) }).catch(() => {})
  if (opts.el) await (typeof opts.el === 'string' ? page.locator(opts.el).first() : opts.el).screenshot({ path: file })
  else await page.screenshot({ path: file, fullPage: !!opts.full })
  shots.push(name)
}

async function ro(sql, params = []) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { await c.query('begin read only'); return (await c.query(sql, params)).rows } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.query('rollback').catch(() => {}); await c.end() }
}

// ── Manage's GET for test-truck, in-process (read-only) ───────────────────────────────────────────────────────────────────
async function managePayload(token) {
  const esbuild = require('esbuild')
  const route = path.join(REPO, 'app/api/manage/route.ts')
  const out = path.join(REPO, 'node_modules/.cache/delivery-1b/manage-get.cjs')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const FROM = "  const access = await resolveTruckAccess(req, truck)\n  if (!access.ok) return NextResponse.json(manageErrorBody(await localeForTruck(truck), access.code), { status: access.status })\n  // 🔴 demo-kitchen-2"
  await esbuild.build({ stdin: { contents: "export { GET } from '@/app/api/manage/route'", resolveDir: REPO, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': REPO }, logLevel: 'error', target: 'node20', jsx: 'automatic',
    loader: { '.json': 'json', '.css': 'empty' },
    plugins: [{ name: 'd1b', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'nh', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'so' ? '' : 'export async function cookies(){return {get(){return undefined},getAll(){return []},set(){}}}\nexport async function headers(){return new Map()}', loader: 'js' }))
      b.onLoad({ filter: /app\/api\/manage\/route\.ts$/ }, () => {
        const src = fs.readFileSync(route, 'utf8')
        if (!src.includes(FROM)) throw new Error('the GET access line moved — update scripts/delivery-1b-screens.cjs')
        // GET only (the line is the GET's; the POST has its own). Access is granted for test-truck and nothing else.
        return { contents: src.replace(FROM, FROM.replace('await resolveTruckAccess(req, truck)', "(truck.id === 'test-truck' ? { ok: true, role: 'owner', userId: null, operatorId: null, via: 'admin' } : { ok: false, status: 403, code: 'no_truck_access' }) as any")), loader: 'ts' }
      })
    } }],
  })
  const { GET } = require(out)
  const { NextRequest } = require(path.join(REPO, 'node_modules/next/server'))
  const res = await GET(new NextRequest(`http://localhost:3000/api/manage?token=${encodeURIComponent(token)}`))
  const j = await res.json()
  if (res.status !== 200 || j.truck?.id !== TRUCK) throw new Error(`Manage GET ${res.status}`)
  j.ownerEmail = 'owner@example.test'; j.pendingEmailChange = null
  return j
}

// The dev server's "N" badge (Next's dev overlay) is not part of the app: hidden in every shot.
const hideDevBadge = async page => page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => {})
const deadAbort = async page => page.addInitScript(() => {
  // DEV-ONLY (React StrictMode double mount): let the first read finish, as event-once-1-screens does.
  const t0 = Date.now(); const ab = AbortController.prototype.abort
  AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) }
})

;(async () => {
  const [truck] = await ro('select id, dashboard_token from trucks where id = $1', [TRUCK])
  if (!truck) throw new Error('test-truck not found')
  const token = truck.dashboard_token
  const browser = await pw.chromium.launch()
  const iphone = pw.devices['iPhone 13']

  // ══ CUSTOMER ══════════════════════════════════════════════════════════════════════════════════════════════════════════
  if (want('customer')) {
    head('customer · 390 px')
    const state = { delivery: 'offered', confirmStatus: null }
    const ctx = await browser.newContext({ ...iphone, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
    const page = await ctx.newPage()
    const errors = []; page.on('pageerror', e => errors.push(e.message))
    const calls = []; page.on('response', r => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) calls.push(`${r.status()} ${u.pathname}`) })
    await page.route('**/*', async route => {
      const req = route.request(); const u = new URL(req.url())
      const local = u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1'
      if (!local) return route.abort()
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
      if (u.pathname === `/api/menu/${TRUCK}`) {
        const r = await route.fetch(); const j = await r.json()
        j.truck.card_payments_ready = true; j.truck.delivery = { mins: 20 }
        return json(j)
      }
      if (u.pathname === '/api/delivery/check') {
        const b = JSON.parse(req.postData() || '{}')
        if (state.delivery === 'event_off') return json({ status: 'event_off', ...TERMS })
        if (!b.postcode) return json({ status: 'offered', ...TERMS })
        const k = String(b.postcode).toUpperCase().replace(/[^A-Z0-9]/g, '')
        return json({ status: 'offered', ...TERMS, ...(POSTCODES[k] || { result: 'not_found', postcode: b.postcode, town: null }) })
      }
      if (state.confirmStatus && u.pathname.startsWith('/api/orders/') && req.method() === 'GET') {
        const r = await route.fetch(); const j = await r.json()
        if (j.order) j.order.status = state.confirmStatus; else j.status = state.confirmStatus
        return json(j)
      }
      if (req.method() !== 'GET' && u.pathname.startsWith('/api/orders')) return json({ error: 'not sent (screens)' }, 400)
      return route.continue()
    })
    const url = `${BASE}/trucks/${TRUCK}/order?event_id=${EV.eventId}`
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await hideDevBadge(page)
    // test-truck has three open "delivery-1 test" events today (the live run's re-runs); the chooser lists the one asked for.
    const orderNow = page.getByText('Order now', { exact: true }).first()
    if (await orderNow.waitFor({ timeout: 30000 }).then(() => true).catch(() => false)) { await orderNow.click(); await page.waitForTimeout(1500) }
    await page.waitForSelector('[data-delivery-choice]', { timeout: 60000 }).catch(async e => { await page.screenshot({ path: path.join(OUT, 'debug-customer.png') }); console.log('  · debug: no delivery button; errors', errors.slice(0, 3), 'menu/check calls', calls.slice(-6)); throw e })
    await page.waitForTimeout(1500)
    await shot(page, 'c01-menu-pickup-or-delivery')
    t('the menu shows the orange "Pickup / or delivery ▾" button', /Pickup\s*or delivery ▾/.test(await page.locator('[data-delivery-choice]').innerText()), await page.locator('[data-delivery-choice]').innerText())
    const openSheet = async () => { await page.locator('[data-delivery-choice]').first().click(); await page.waitForTimeout(600) }
    const check = async pc => {
      await page.locator('[data-delivery-mode="delivery"]').click()
      const input = page.locator('input[autocomplete="postal-code"]'); await input.fill(pc)
      await page.locator('form:has(input[autocomplete="postal-code"]) button[type="submit"]').click()
      await page.waitForSelector('[data-delivery-result]', { timeout: 15000 }); await page.waitForTimeout(400)
    }
    await openSheet()
    for (const [pc, name] of [['CO9 4PY', 'c02-sheet-inside'], ['CB2 1TN', 'c03-sheet-outside'], ['ZZ99 9ZZ', 'c04-sheet-not-found'], ['CO9 2AA', 'c05-sheet-lookup-down']]) {
      await check(pc); await shot(page, name)
      t(`sheet: ${name.slice(10)}`, (await page.locator('[data-delivery-result]').count()) > 0)
    }
    // Choose delivery (inside) and close: the button reads "Delivery / CO9 4PY ▾".
    await check('CO9 4PY')
    await page.getByRole('button', { name: /^Done$/ }).click(); await page.waitForTimeout(800)
    await shot(page, 'c07-button-delivery-chosen')
    t('after choosing: "Delivery / CO9 4PY ▾"', /Delivery\s*CO9 4PY ▾/.test(await page.locator('[data-delivery-choice]').innerText()), await page.locator('[data-delivery-choice]').innerText())
    // The basket bar: below the £15 minimum, then below free-from (£25).
    const addItem = async name => {
      const card = page.getByText(name, { exact: true }).first().locator('xpath=ancestor::*[.//button[normalize-space()="Add"]][1]')
      await card.getByRole('button', { name: 'Add', exact: true }).first().click(); await page.waitForTimeout(700)
      // an item with options opens its sheet: add it as it comes
      const confirmAdd = page.getByRole('button', { name: /^Add (to (order|basket)|·|—|\d|£)/ })
      if (await confirmAdd.count()) { await confirmAdd.first().click().catch(() => {}); await page.waitForTimeout(700) }
    }
    await addItem('Buscaiola')
    await page.waitForSelector('[data-delivery-min]', { timeout: 15000 }).catch(() => {})
    await shot(page, 'c08-bar-below-minimum')
    t('basket £13: "Add £2.00 more for delivery"', /Add £2\.00 more for delivery/.test(await page.locator('[data-delivery-min]').innerText().catch(() => '')), await page.locator('[data-delivery-min]').innerText().catch(() => '(none)'))
    await addItem('Marinara')
    await page.waitForSelector('[data-delivery-free]', { timeout: 15000 }).catch(() => {})
    await shot(page, 'c09-bar-below-free-from')
    const freeLine = await page.locator('[data-delivery-free]').innerText().catch(() => '(none)')
    t(`basket above the minimum, below £25: "${freeLine}"`, /Add £\d+\.\d\d more for free delivery/.test(freeLine), freeLine)
    // Checkout as a delivery.
    await page.getByRole('button', { name: /Review & order/ }).first().click(); await page.waitForTimeout(2000)
    await shot(page, 'c10a-checkout-delivery-top')
    // The checkout is a sheet: scroll it to show the address form and the Pay button.
    await page.evaluate(() => { const els = [...document.querySelectorAll('*')].filter(e => { const cs = getComputedStyle(e); return /(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 20 }); const el = els[els.length - 1]; if (el) el.scrollTop = el.scrollHeight })
    await page.waitForTimeout(500)
    await shot(page, 'c10b-checkout-delivery-address-pay')
    const body10 = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    t('delivery checkout: the address, the delivery time, the £2.00 line and "Pay"', /delivery address/i.test(body10) && /delivery time/i.test(body10) && /Delivery £2\.00/.test(body10) && /Pay £22\.00/.test(body10), body10.slice(-700))
    // Pickup with delivery offered: the "Switch to delivery" line.
    await page.goBack().catch(() => {}); await page.waitForTimeout(1200)
    if (!(await page.locator('[data-delivery-choice]').count())) { await page.goto(url, { waitUntil: 'domcontentloaded' }); const on = page.getByText('Order now', { exact: true }).first(); if (await on.waitFor({ timeout: 20000 }).then(() => true).catch(() => false)) await on.click(); await page.waitForSelector('[data-delivery-choice]', { timeout: 60000 }) }
    await openSheet(); await page.locator('[data-delivery-mode="pickup"]').click(); await page.getByRole('button', { name: /^Done$/ }).click(); await page.waitForTimeout(600)
    if (!(await page.getByRole('button', { name: /Review & order/ }).first().isEnabled().catch(() => false))) await addItem('Buscaiola')
    await page.getByRole('button', { name: /Review & order/ }).first().click(); await page.waitForTimeout(2000)
    await page.waitForSelector('[data-checkout-pickup]', { timeout: 15000 }).catch(() => {})
    await page.locator('[data-checkout-pickup]').scrollIntoViewIfNeeded().catch(() => {}); await shot(page, 'c11-checkout-pickup-switch-to-delivery')
    t('pickup checkout: "Pickup · Switch to delivery"', /Switch to delivery/.test(await page.locator('[data-checkout-pickup]').innerText().catch(() => '')))
    // Delivery off for the event: the sheet says "No delivery today."
    state.delivery = 'event_off'
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    { const on = page.getByText('Order now', { exact: true }).first(); if (await on.waitFor({ timeout: 20000 }).then(() => true).catch(() => false)) await on.click() }
    await page.waitForSelector('[data-delivery-choice]', { timeout: 60000 }); await page.waitForTimeout(800)
    await openSheet()
    await shot(page, 'c06-sheet-delivery-off')
    t('delivery off: "No delivery today." and the Delivery choice greyed', (await page.locator('[data-delivery-off]').count()) > 0 && await page.locator('[data-delivery-mode="delivery"]').isDisabled())
    state.delivery = 'offered'
    console.log('  · page errors:', errors.slice(0, 3))
    await ctx.close()

    // The confirmation page of a real delivery order (the live run's "Small Order", £10 + £2), before and after Out for delivery.
    const [conf] = await ro("select order_key from orders where truck_id = $1 and event_id = $2 and customer_name = 'Delivery Three' and status not in ('cancelled','rejected') order by created_at desc limit 1", [TRUCK, EV.eventId])
    const ctx2 = await browser.newContext({ ...iphone, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
    const p2 = await ctx2.newPage()
    await p2.route('**/*', async route => {
      const req = route.request(); const u = new URL(req.url())
      if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
      if (u.pathname === `/api/orders/${conf.order_key}` && req.method() === 'GET') {
        // Online delivery is card-only, so the order is shown as the customer would see one: paid by card (a phone order is not).
        const r = await route.fetch(); const j = await r.json()
        const o = j.order && typeof j.order === 'object' ? j.order : j
        o.payment_status = 'paid'; o.status = state.confirmStatus || 'confirmed'
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(j) })
      }
      return route.continue()
    })
    const curl = `${BASE}/trucks/${TRUCK}/order?confirm=${conf.order_key}`
    await p2.goto(curl, { waitUntil: 'domcontentloaded', timeout: 180000 }); await p2.waitForTimeout(5000)
    await shot(p2, 'c12-confirmation-before-out', { full: true })
    const b12 = await p2.locator('body').innerText()
    t('confirmation: "Around HH:MM" and DELIVERING TO with the address', /Around \d\d:\d\d/.test(b12) && /DELIVERING TO/.test(b12), b12.slice(0, 600))
    state.confirmStatus = 'collected'
    await p2.goto(curl, { waitUntil: 'domcontentloaded', timeout: 180000 }); await p2.waitForTimeout(5000)
    await shot(p2, 'c13-confirmation-out-for-delivery', { full: true })
    const b13 = await p2.locator('body').innerText()
    t('after Out for delivery: "Order confirmed!" and "On its way" (never "will confirm shortly")', /On its way/.test(b13) && /Order confirmed!/.test(b13) && !/will confirm your order shortly/.test(b13), b13.slice(0, 600))
    t('1c · out for delivery: the line under the heading reads "Your order is on its way!" (the email\'s words and "!" — deals-1b), not "ready soon"', /Order confirmed!\s*Your order is on its way!/.test(b13) && !/ready soon/.test(b13), b13.slice(0, 300))
    t('1c · before it is out, the line is unchanged ("Thanks! We’ve received your order and it’ll be ready soon." / "will confirm")', !/Your order is on its way[.!]/.test(b12), b12.slice(0, 300))
    state.confirmStatus = null
    await ctx2.close()
  }

  // ══ OPERATOR ══════════════════════════════════════════════════════════════════════════════════════════════════════════
  const READ_ACTIONS = new Set(['delivery_check', 'get_events', 'get_item_overrides', 'get_stock'])
  const opContext = async (width, height, extra = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, userAgent: NATIVE_UA, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
    const page = await ctx.newPage()
    const errors = []; page.on('pageerror', e => errors.push(e.message))
    page.on('dialog', d => { extra.dialogs?.push(d.message()); d.dismiss().catch(() => {}) })
    await deadAbort(page)
    if (extra.init) await page.addInitScript(extra.init)
    await page.route('**/*', async route => { try { await opRoute(route) } catch { /* the page closed mid-request */ } })
    async function opRoute(route) {
      const req = route.request(); const u = new URL(req.url())
      if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
      if (u.pathname === '/api/dashboard' && req.method() === 'GET') {
        const r = await route.fetch(); const j = await r.json()
        if (!j.userRole) j.userRole = 'owner'
        if (extra.patchDash) extra.patchDash(j)
        return json(j)
      }
      if (u.pathname.startsWith('/api/slots/') && extra.fullWindow) {
        const r = await route.fetch(); const j = await r.json()
        if (j.deliveryWindows) j.deliveryWindows.counts = { ...(j.deliveryWindows.counts || {}), [extra.fullWindow]: 2 }
        return json(j)
      }
      if (u.pathname === '/api/dashboard/action' && req.method() === 'POST') {
        const b = JSON.parse(req.postData() || '{}')
        if (READ_ACTIONS.has(b.action)) return route.continue()
        return json({ success: true, screens: 'not sent' })
      }
      if (u.pathname === '/api/manage' && extra.manage) {
        if (req.method() === 'GET') return json(extra.manage())
        const b = JSON.parse(req.postData() || '{}')
        if (b.action === 'delivery_status') return json(extra.status())
        return json({ ok: true, success: true, screens: 'not sent' })
      }
      if (req.method() !== 'GET' && u.pathname.startsWith('/api/')) return json({ success: true, screens: 'not sent' })
      return route.continue()
    }
    return { ctx, page, errors }
  }
  const evQ = `event=${EV.eventId}`
  const stripColour = async (page, state) => page.locator(`[data-delivery-strip="${state}"]`).first().evaluate(e => getComputedStyle(e).backgroundColor).catch(() => null)

  if (want('dashboard')) {
    head('dashboard · 1440 px (test-truck\'s live-run orders)')
    // delivery-1c: for the toast shots, "Small Order" is shown READY with its card held (as a card order) in the dashboard reply only
    // (nothing is written), so its card offers "Out for delivery".
    const patchDash = j => { for (const k of ['activeOrders', 'orders', 'doneToday']) for (const o of (Array.isArray(j[k]) ? j[k] : [])) if (o.customer_name === 'Small Order' && o.status !== 'cancelled') { o.status = 'ready'; j.heldAuthorisations = [...(j.heldAuthorisations || []), o.order_key] } }
    const { ctx, page, errors } = await opContext(1440, 1000, { patchDash })
    await page.goto(`${BASE}/dashboard/${token}?tab=orders&${evQ}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await page.waitForSelector('[data-delivery-strip]', { timeout: 90000 }).catch(async e => { await page.screenshot({ path: path.join(OUT, 'debug-dashboard.png') }); console.log('  · debug', errors.slice(0, 3)); throw e })
    await page.waitForTimeout(2500)
    await shot(page, 'd01-dashboard-delivery-cards', { full: true })
    const states = await page.locator('[data-delivery-strip]').evaluateAll(els => els.map(e => e.getAttribute('data-delivery-strip') + ' | ' + e.innerText.replace(/\s+/g, ' ')))
    log.push('  · strips: ' + states.join(' ;; '))
    t('cards: an indigo strip (#4338CA) on the delivery cards', (await stripColour(page, states.find(x => !x.startsWith('late'))?.split(' |')[0] || 'normal')) === 'rgb(67, 56, 202)', states)
    t('the late one is red (#DC2626)', (await stripColour(page, 'late')) === 'rgb(220, 38, 38)', states)
    t('"outside area" and "not checked" strips', states.some(x => /outside area/.test(x)) && states.some(x => /not checked/.test(x)), states)
    for (const st of ['late']) { const el = page.locator(`[data-delivery-strip="${st}"]`).first().locator('xpath=ancestor::*[@data-order-key or @data-order-card][1]'); if (await el.count()) await shot(page, `d02-card-${st}`, { el }) }
    for (const [who, name] of [['Delivery Three', 'd05-dashboard-cooking-delivery'], ['Exactly TwentyFive', 'd06-dashboard-ready-delivery']]) {
      const el = page.getByText(who, { exact: true }).first()
      if (await el.count()) { await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(600); await shot(page, name) }
      t(`${who}: on the dashboard (${name.includes('cooking') ? 'cooking' : 'ready'})`, (await el.count()) > 0)
    }
    // delivery-1c: does every dashboard strip fit — the time never cut, the distance shown or dropped whole, an override wrapped not cut?
    const fit = async () => page.locator('[data-delivery-strip-text]').evaluateAll(els => els.map(e => {
      const main = e.children[0], dist = e.querySelector('[data-delivery-distance]'), ovr = e.querySelector('[data-delivery-override]')
      const box = e.getBoundingClientRect(), vis = el => { if (!el) return null; const r = el.getBoundingClientRect(); return r.top < box.bottom - 1 && r.right <= box.right + 1 }
      return { text: e.innerText.replace(/\s+/g, ' '), mainCut: main.scrollWidth > main.clientWidth + 1 || main.getBoundingClientRect().right > box.right + 1, dist: dist ? vis(dist) : null, override: ovr ? vis(ovr) : null, width: Math.round(box.width) }
    }))
    const fitReport = {}
    for (const [w, h] of [[1440, 1000], [1024, 1366], [820, 1180]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(900)
      fitReport[w] = await fit()
      if (w !== 1440) await shot(page, `d01-dashboard-delivery-cards-${w}`, { full: true })
    }
    log.push('  · strip fit: ' + JSON.stringify(fitReport))
    fs.writeFileSync(path.join(OUT, 'strip-fit.json'), JSON.stringify(fitReport, null, 2))
    t('1c · dashboard strips at 1440, 1024 and 820 px: the time is never cut and an override is always shown (wrapped if need be)', Object.values(fitReport).every(list => list.length > 0 && list.every(x => !x.mainCut && x.override !== false)), fitReport)
    t('1c · …and at 1440 px every distance fits on the line (none dropped)', fitReport[1440].every(x => x.dist !== false), fitReport[1440])
    await page.setViewportSize({ width: 1440, height: 1000 }); await page.waitForTimeout(900)
    await page.locator('[data-delivery-strip]').first().scrollIntoViewIfNeeded()
    await page.locator('[data-delivery-strip]').first().click(); await page.waitForTimeout(800)
    await shot(page, 'd03-strip-panel-open')
    // delivery-1c: the staff toasts on a delivery order — "Order #n out for delivery", then Undo → "Undone — not out for delivery".
    // (The POSTs are answered here, never sent.)
    const outBtn = page.locator('button').filter({ hasText: /out for delivery$/i }).first()
    if (await outBtn.count()) {
      await outBtn.scrollIntoViewIfNeeded(); await outBtn.click(); await page.waitForTimeout(700)
      const toast1 = await page.getByText(/out for delivery/i).filter({ hasNotText: /&/ }).allInnerTexts().catch(() => [])
      await shot(page, 'd07-toast-out-for-delivery')
      const undo = page.getByRole('button', { name: /Undo/ }).first()
      t('1c · toast: "Order #n out for delivery" (not "collected")', toast1.some(x => /^Order #\S+ (paid and )?out for delivery/.test(x.trim())) && !(await page.getByText(/ collected$/).count()), toast1)
      if (await undo.count()) { await undo.click(); await page.waitForTimeout(700) }
      const toast2 = await page.getByText('Undone — not out for delivery').count()
      await shot(page, 'd08-toast-undone-not-out')
      t('1c · Undo toast: "Undone — not out for delivery"', toast2 > 0 && !(await page.getByText('Undone — order not collected').count()))
    } else t('1c · a ready delivery card with "Out for delivery" to press', false)
    // Settings › the per-event switch.
    await page.goto(`${BASE}/dashboard/${token}?tab=settings&${evQ}`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-dashboard-delivery]', { timeout: 60000 }).catch(() => {})
    await page.locator('[data-dashboard-delivery]').scrollIntoViewIfNeeded().catch(() => {}); await page.waitForTimeout(800)
    await shot(page, 'd04-dashboard-settings-delivery')
    t('dashboard › Settings shows the per-event Delivery switch', (await page.locator('[data-dashboard-delivery]').count()) > 0)
    console.log('  · page errors:', errors.slice(0, 3))
    await ctx.close()
  }

  if (want('add')) {
    head('Add order · 1440 px')
    // A FUTURE half-hour is made "full" in the slots reply only (no order is placed), to show the warning.
    const now = new Date(); const lm = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23' }).format(now)) * 60 + Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', minute: '2-digit' }).format(now))
    const fullStart = Math.ceil((lm + 45) / 30) * 30
    const hh = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
    const dialogs = []
    const { ctx, page, errors } = await opContext(1440, 1000, { fullWindow: hh(fullStart), dialogs })
    await page.goto(`${BASE}/dashboard/${token}?tab=add&${evQ}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await page.waitForSelector('[data-delivery-switch]', { timeout: 90000 }).catch(async e => { await page.screenshot({ path: path.join(OUT, 'debug-add.png') }); console.log('  · debug', errors.slice(0, 3)); throw e })
    await page.waitForTimeout(2000)
    await shot(page, 'a01-add-order-pickup')
    // ⚠️ RE-PINNED (delivery-5, 16 Dec 2026): Delivery opens the "Delivery details" panel OVER THE MENU, so the item is added first; the
    // name, phone, postcode, address and note are typed in the panel (its boxes are named hg-search-…), and Done closes it to the summary
    // card under the switch. The approved order is unchanged: in the panel name → phone → postcode + Check → result → street → flat +
    // town → note; in the right-hand panel the card → Delivery line → time → "+ Add email / notes" → the pinned buttons.
    // an item, so the totals show
    const item = page.getByRole('button', { name: /Marinara/ }).first()
    if (await item.count()) { await item.click(); await page.waitForTimeout(600) }
    await page.locator('[data-delivery-switch] button').nth(1).click(); await page.waitForTimeout(600)
    const box = page.locator('[data-delivery-panel] [data-delivery-address]')
    const nm = k => box.locator(`[name="hg-search-${k}"]`)
    await nm('name').fill('Sam Test')
    await nm('phone').fill('07700 900123')
    const pc = nm('postcode')
    await pc.fill('CO9 4PY'); await box.getByRole('button', { name: /Check/ }).first().click()
    await page.waitForSelector('[data-delivery-result]', { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(600)
    await shot(page, 'a02-add-order-delivery-checked')
    const ys = await page.evaluate(() => {
      const y = el => (el ? Math.round(el.getBoundingClientRect().top) : null)
      const p = document.querySelector('[data-delivery-panel]')
      const n = k => p?.querySelector(`[name="hg-search-${k}"]`)
      return { name: y(n('name')), phone: y(n('phone')), postcode: y(n('postcode')), result: y(p?.querySelector('[data-delivery-result]')), street: y(n('line1')), flat: y(n('line2')), town: y(n('town')), note: y(n('note')) }
    })
    log.push('  · Add order panel field tops: ' + JSON.stringify(ys))
    // ⚠️ RE-PINNED (delivery-7, 16 Dec 2026): the Address group first, then the Customer group (name and phone side by side).
    const order = ['postcode', 'result', 'street', 'flat', 'town', 'note', 'name']
    t('1c · Add order › Delivery: postcode + Check → result → street → flat → town → driver note → name and phone (the details panel, delivery-7)', order.every(k => ys[k] != null) && order.every((k, i) => i === 0 || ys[order[i - 1]] < ys[k]) && ys.phone != null && ys.phone >= ys.name, ys)
    t('Add order › Delivery: postcode checked, "in area" with the distance', /in area|inside|✓/i.test(await page.locator('[data-delivery-result]').first().innerText().catch(() => '')), await page.locator('[data-delivery-result]').first().innerText().catch(() => '(none)'))
    await pc.fill('CB2 1TN'); await box.getByRole('button', { name: /Check/ }).first().click()
    await page.waitForSelector('[data-delivery-result="outside"]', { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(400)
    const anyway = box.getByText(/Deliver anyway/).first(); if (await anyway.count()) { await anyway.click(); await page.waitForTimeout(400) }
    await shot(page, 'a03-add-order-outside-deliver-anyway')
    t('outside the area: the distance against the radius, and "Deliver anyway"', (await page.locator('[data-delivery-result="outside"]').count()) > 0 && /Deliver anyway/.test(await page.locator('[data-delivery-result="outside"]').innerText().catch(() => '')))
    // the full half-hour: greyed "· Full" in the list, and the warning on placing
    await pc.fill('CO9 4PY'); await box.getByRole('button', { name: /Check/ }).first().click(); await page.waitForTimeout(1500)
    await nm('line1').fill('12 High Street').catch(() => {})
    const town = nm('town'); if (!(await town.inputValue().catch(() => ''))) await town.fill('Ridgewell').catch(() => {})
    await page.locator('[data-delivery-panel-done]').click(); await page.waitForTimeout(500)
    const rs = await page.evaluate(() => {
      const y = el => (el ? Math.round(el.getBoundingClientRect().top) : null)
      const r = document.querySelector('[data-add-order-scroller]')
      return { card: y(r?.querySelector('[data-delivery-card]')), fee: y(r?.querySelector('[data-delivery-fee]')), times: y(r?.querySelector('[data-delivery-times]')), contact: y(r?.querySelector('details')), buttons: y(document.querySelector('[data-add-order-buttons]')) }
    })
    log.push('  · Add order right-hand tops: ' + JSON.stringify(rs))
    const rorder = ['card', 'fee', 'times', 'contact', 'buttons']
    t('1c · the right-hand panel: summary card → Delivery line → time → "+ Add email / notes" → the pinned buttons (delivery-5)', rorder.every(k => rs[k] != null) && rorder.every((k, i) => i === 0 || rs[rorder[i - 1]] < rs[k]), rs)
    const sel = page.locator('select[data-delivery-times]')
    const opts = await sel.locator('option').evaluateAll(os => os.map(o => ({ v: o.value, t: o.textContent })))
    const fullOpt = opts.find(o => /Full/.test(o.t || ''))
    log.push('  · time options: ' + opts.map(o => o.t).join(' | '))
    t('the dropdown marks the full half-hour "· Full" and it can still be chosen (not disabled)', !!fullOpt && !(await sel.locator(`option[value="${fullOpt?.v}"]`).isDisabled()), opts.map(o => o.t))
    if (fullOpt) {
      await sel.selectOption(fullOpt.v); await page.waitForTimeout(500)
      await page.getByRole('button', { name: /^(Place|Add) order|Place order/ }).last().click().catch(() => {})
      await page.waitForTimeout(1200)
      await shot(page, 'a04-add-order-full-half-hour-warning')
      const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
      t('placing into the full half-hour warns first: "Delivery half-hour full at …" with "Place it anyway"', /Delivery half-hour full at/.test(body) && /Place it anyway/.test(body), body.slice(0, 400))
    }
    console.log('  · page errors:', errors.slice(0, 3), 'dialogs', dialogs)
    await ctx.close()
  }

  if (want('kds')) {
    head('kitchen · the 240 px column, Full and Cook')
    for (const mode of ['window', 'cook']) {
      const { ctx, page, errors } = await opContext(1280, 1000, { init: `try{localStorage.setItem('hg_kds_cardmode_${token}','${mode}');localStorage.setItem('hg_kds_layout_${token}','grid')}catch(e){}` })
      await page.goto(`${BASE}/dashboard/${token}/kds?event_id=${EV.eventId}&date=${EV.date}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
      await page.waitForSelector('[data-delivery-strip]', { timeout: 90000 }).catch(async e => { await page.screenshot({ path: path.join(OUT, `debug-kds-${mode}.png`) }); console.log('  · debug', errors.slice(0, 3)); throw e })
      await page.waitForTimeout(2500)
      const cardOf = st => page.locator(`[data-delivery-strip="${st}"]`).first().locator('xpath=ancestor::*[contains(@class,"rounded")][last()]')
      const w = await page.locator('[data-delivery-strip]').first().evaluate(e => e.getBoundingClientRect().width)
      log.push(`  · ${mode}: strip width ${Math.round(w)} px`)
      await shot(page, `k0${mode === 'window' ? 1 : 2}-kitchen-${mode === 'window' ? 'full' : 'cook'}`)
      const late = await page.locator('[data-delivery-strip="late"]').count()
      t(`kitchen ${mode === 'window' ? 'Full' : 'Cook'}: delivery strips, a late one in red`, late > 0 && (await stripColour(page, 'late')) === 'rgb(220, 38, 38)')
      await ctx.close()
    }
  }

  if (want('manage')) {
    head('Manage › Settings › Delivery and Schedule › Edit event · 1440 px')
    const base = await managePayload(token)
    let truckPatch = {}, status = { cardReady: false, open: 9, next: { venue: 'delivery-1 test', town: 'Ridgewell' } }
    // The once-a-day trial reminder (hg_trial_reminder_shown) is marked seen, so it does not cover the card.
    const { ctx, page, errors } = await opContext(1440, 1000, { manage: () => ({ ...base, truck: { ...base.truck, ...truckPatch } }), status: () => status,
      init: "try{localStorage.setItem('hg_trial_reminder_shown', new Date().toDateString())}catch(e){}" })
    const goSettings = async () => {
      await page.goto(`${BASE}/manage/${token}?tab=settings`, { waitUntil: 'domcontentloaded', timeout: 180000 })
      await page.waitForSelector('[data-delivery-settings]', { timeout: 90000 }).catch(async e => { await page.screenshot({ path: path.join(OUT, 'debug-manage.png') }); console.log('  · debug', errors.slice(0, 3)); throw e })
      await page.locator('[data-delivery-settings]').scrollIntoViewIfNeeded(); await page.waitForTimeout(1200)
    }
    const card = () => page.locator('[data-delivery-settings]').locator('xpath=..')
    status = { ...status, cardReady: true }; await goSettings(); await shot(page, 'm01-manage-delivery-on', { el: card() })
    t('Settings › Delivery (on): the seven settings', (await page.locator('[data-delivery-field]').count()) >= 5)
    status = { ...status, cardReady: false }; await goSettings(); await shot(page, 'm02-manage-delivery-card-not-ready', { el: card() })
    t('card payments not ready: the warning', (await page.locator('[data-delivery-card-warning]').count()) > 0)
    truckPatch = { delivery_on: false }; status = { ...status, cardReady: true }; await goSettings(); await shot(page, 'm03-manage-delivery-off', { el: card() })
    truckPatch = {}
    // Schedule › Edit event: the event's Delivery switch.
    await page.goto(`${BASE}/manage/${token}?tab=schedule`, { waitUntil: 'domcontentloaded', timeout: 180000 }); await page.waitForTimeout(4000)
    const evRow = page.getByText('delivery-1 test').first()
    if (await evRow.count()) { await evRow.click().catch(() => {}); await page.waitForTimeout(1200) }
    const edit = page.getByRole('button', { name: /^(✏️?\s*)?Edit/ }).first()
    if (!(await page.locator('[data-event-delivery]').count()) && await edit.count()) { await edit.click().catch(() => {}); await page.waitForTimeout(1500) }
    await page.locator('[data-event-delivery]').scrollIntoViewIfNeeded().catch(() => {})
    await shot(page, 'm04-schedule-edit-event-delivery-switch')
    t('Schedule › Edit event: the Delivery switch', (await page.locator('[data-event-delivery]').count()) > 0)
    console.log('  · page errors:', errors.slice(0, 3))
    await ctx.close()
  }

  if (want('docs')) {
    head('the printed ticket and the three emails (rendered by scripts/delivery-1.cjs to test addresses; never sent)')
    const D1 = path.join(REPO, 'docs/delivery-1')
    for (const f of ['ticket-delivery.txt', 'ticket-pickup.txt']) fs.copyFileSync(path.join(D1, f), path.join(OUT, f))
    const tk = fs.readFileSync(path.join(OUT, 'ticket-delivery.txt'), 'utf8')
    t('the ticket names the delivery, the address and the driver note', /DELIVERY/.test(tk) && /High Street|CO9/.test(tk), tk.slice(0, 300))
    const ctx = await browser.newContext({ viewport: { width: 640, height: 900 }, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    await page.route('**/*', r => (r.request().url().startsWith('file:') ? r.continue() : r.abort()))
    for (const [f, name] of [['email-confirmation.html', 'e01-email-confirmation'], ['email-on-its-way.html', 'e02-email-on-its-way'], ['email-operator-new-order.html', 'e03-email-operator-new-order']]) {
      const html = fs.readFileSync(path.join(D1, f), 'utf8')
      t(`${f}: addressed to test addresses only (no real recipient is in the file)`, !/@(?!example\.(test|com))[a-z0-9-]+\.[a-z]/i.test(html.replace(/hatchgrab\.com/g, '')), (html.match(/[\w.+-]+@[\w.-]+/g) || []).slice(0, 5))
      await page.goto('file://' + path.join(D1, f)); await page.waitForTimeout(300)
      await shot(page, name, { full: true })
    }
    await ctx.close()
  }

  await browser.close()
  fs.writeFileSync(path.join(OUT, 'screens-log.txt'), log.join('\n') + `\n\nshots: ${shots.join(', ')}\n${pass}/${pass + fail}\n`)
  console.log(`\n${fail ? '🔴' : '✅'} delivery-1b screens: ${pass}/${pass + fail} · ${shots.length} shots`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
