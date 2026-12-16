#!/usr/bin/env node
// scripts/_delivery-5-live.cjs — delivery-5 (16 December 2026, docs/delivery-5-report.md): ONE ONLINE AND ONE PHONE DELIVERY ORDER, live
// on localhost, on Pizza Kitchen (test-truck) ONLY — each with a house NAME in line 1 and a flat in line 2 — and the address checked on
// the dashboard strip, the printed ticket's text and the customer confirmation email. 🔴 It refuses any other truck.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_delivery-5-live.cjs
//
// HOW: the REAL screens on the running dev server (the customer's checkout at 390 px; the dashboard's Add order at 1440 px) fill
// and send the order exactly as a person would. The ONE request that places each order (POST /api/orders/submit; the dashboard's
// action 'manual') is taken from the browser and handled by the SAME route, run IN-PROCESS against the real database, and its
// answer handed back to the page — so the order is real, and every email the route sends is CAPTURED, never sent: `fetch` here
// reaches the Supabase project only (deals-1-live's method). Everything else the pages ask goes to the dev server as usual.
// The orders stay on test-truck's event "delivery test (Dominic)" (a30fe5b2…) so they can be looked at; the report lists them.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const pw = require('playwright')
const TRUCK = 'test-truck'
const EVENT = process.env.EVENT || 'a30fe5b2-74c4-486d-a1d6-295a289f1bec'
const BASE = process.env.BASE || 'http://hatchgrab.localhost:3000'
const OUT = path.join(REPO, 'docs/delivery-5')
fs.mkdirSync(OUT, { recursive: true })
process.env.NODE_ENV = 'production'   // the message catalogue as plain JSON (no dev-time disk reading inside a bundle)
// …but test-truck's pay-at-truck delivery (lib/delivery/test-pay-at-truck.ts) exists only OUTSIDE production — as on the running dev
// server. So in the BUNDLED COPY only, that one helper is given the dev server's environment (NODE_ENV development, no VERCEL_ENV);
// its truck list (test-truck, nothing else) is untouched. The file on disk is not changed.
const NATIVE_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 HatchGrabNativeApp'
// REUSE_STAMP=HHMM: place nothing — re-check the pair an earlier run placed (its emails were checked by that run).
const REUSE = process.env.REUSE_STAMP || null
const STAMP = REUSE || new Date().toISOString().slice(11, 16).replace(':', '')
const ONLINE = { name: `Online Five ${STAMP}`, email: 'delivery-5@example.test', phone: '07700 900551', line1: 'Ivy House, 4 Mill Lane', line2: 'Flat 3, Mill Court', pc: 'CO9 4RU' }
const PHONE = { name: `Phone Five ${STAMP}`, email: 'delivery-5-phone@example.test', phone: '07700 900552', line1: 'Rose Cottage, 12 High Street', line2: 'Flat 2, The Old Bakery', pc: 'CO9 4RU', note: 'Side gate' }

let pass = 0, fail = 0
const log = []
const t = (label, ok, detail) => { const l = ok ? `  ✓ ${label}` : `  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900)}` : ''}`; if (ok) pass++; else fail++; console.log(l); log.push(l) }
const head = s => { const l = `\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`; console.log(l); log.push(l) }
const note = s => { const l = `  · ${s}`; console.log(l); log.push(l) }
async function ro(sql, params = []) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { await c.query('begin read only'); return (await c.query(sql, params)).rows } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.query('rollback').catch(() => {}); await c.end() }
}

// ── fetch: the Supabase project only; everything else answered here and recorded (emails captured, never sent) ─────────────────
const outbound = []
const realFetch = globalThis.fetch
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url)
  const supa = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || 'http://127.0.0.1:9')
  if (url.host === supa.host) return realFetch(input, init)
  let body = null; try { body = init.body ? JSON.parse(String(init.body)) : null } catch { body = String(init.body).slice(0, 200) }
  outbound.push({ host: url.host, path: url.pathname, body })
  if (url.host === 'api.brevo.com') return new Response(JSON.stringify({ messageId: `<delivery-5-captured-${outbound.length}>` }), { status: 201, headers: { 'content-type': 'application/json' } })
  if (url.host === 'api.postcodes.io') return realFetch(input, init)   // the address lookup the routes re-check with (public, no key)
  return new Response(JSON.stringify({ error: 'blocked by scripts/_delivery-5-live.cjs' }), { status: 503, headers: { 'content-type': 'application/json' } })
}

async function app() {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const out = path.join(REPO, 'node_modules/.cache/delivery-5/live-app.cjs')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  await esbuild.build({
    stdin: { contents: [
      "export { POST as submitPOST } from '@/app/api/orders/submit/route'",
      "export { POST as actionPOST } from '@/app/api/dashboard/action/route'",
      "export { buildTicketLines } from '@/lib/printing/ticket'",
      "export { mapOrderToTicket } from '@/lib/printing/mapOrderToTicket'",
    ].join('\n'), resolveDir: REPO, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': REPO }, logLevel: 'error', target: 'node20', jsx: 'automatic',
    loader: { '.json': 'json', '.css': 'empty' },
    plugins: [{ name: 'delivery-5', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'nh', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'so' ? '' : 'export async function cookies(){return {get(){return undefined},getAll(){return []},set(){}}}\nexport async function headers(){return new Map()}', loader: 'js' }))
      b.onLoad({ filter: /lib\/delivery\/test-pay-at-truck\.ts$/ }, a => {
        const src = fs.readFileSync(a.path, 'utf8'); const FROM = 'env: Env = process.env as Env'
        if (src.split(FROM).length !== 2) throw new Error('lib/delivery/test-pay-at-truck.ts changed — update scripts/_delivery-5-live.cjs')
        return { contents: src.replace(FROM, "env: Env = { NODE_ENV: 'development' } as Env"), loader: 'ts' }
      })
    } }],
  })
  return require(out)
}

;(async () => {
  const [truck] = await ro('select id, dashboard_token from trucks where id = $1', [TRUCK])
  if (!truck || truck.id !== TRUCK) throw new Error('test-truck not found — refusing')
  const [ev] = await ro('select id, truck_id, status, event_date from truck_events where id = $1', [EVENT])
  if (!ev || ev.truck_id !== TRUCK) throw new Error('the event is not test-truck\'s — refusing')
  const token = truck.dashboard_token
  const A = await app()
  const { NextRequest } = require(path.join(REPO, 'node_modules/next/server'))
  const inProcess = async (fn, url, raw, ua) => {
    const req = new NextRequest(url, { method: 'POST', body: raw, headers: { 'content-type': 'application/json', 'x-forwarded-for': '127.0.0.1', 'user-agent': ua } })
    const res = await fn(req)
    return { status: res.status, text: await res.text() }
  }
  const browser = await pw.chromium.launch()
  const placed = {}

  // ══ 1 · ONLINE: the customer's checkout ═════════════════════════════════════════════════════════════════════════════════
  if (!REUSE) head('1 · online delivery order — the real checkout (390 px), placed through /api/orders/submit in-process')
  if (!REUSE) {
    const ctx = await browser.newContext({ ...pw.devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
    const page = await ctx.newPage()
    const errors = []; page.on('pageerror', e => errors.push(e.message))
    await page.route('**/*', async route => {
      try {
        const req = route.request(); const u = new URL(req.url())
        if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
        if (u.pathname === '/api/orders/submit' && req.method() === 'POST') {
          placed.onlineBody = JSON.parse(req.postData() || '{}')
          if (placed.onlineBody.truckId !== TRUCK) return route.fulfill({ status: 400, body: '{"error":"not test-truck"}' })
          const r = await inProcess(A.submitPOST, 'http://localhost:3000/api/orders/submit', req.postData(), 'delivery-5-live')
          placed.online = r
          return route.fulfill({ status: r.status, contentType: 'application/json', body: r.text })
        }
        return route.continue()
      } catch (e) { note(`route: ${e.message}`) }
    })
    await page.goto(`${BASE}/trucks/${TRUCK}/order?event_id=${EVENT}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    const orderNow = page.getByText('Order now', { exact: true }).first()
    if (await orderNow.waitFor({ timeout: 30000 }).then(() => true).catch(() => false)) { await orderNow.click(); await page.waitForTimeout(1500) }
    await page.waitForSelector('[data-delivery-choice]', { timeout: 60000 }); await page.waitForTimeout(1200)
    await page.locator('[data-delivery-choice]').first().click(); await page.waitForTimeout(600)
    await page.locator('[data-delivery-mode="delivery"]').click()
    await page.locator('input[autocomplete="postal-code"]').fill(ONLINE.pc)
    await page.locator('form:has(input[autocomplete="postal-code"]) button[type="submit"]').click()
    await page.waitForSelector('[data-delivery-result]', { timeout: 30000 }); await page.waitForTimeout(400)
    await page.getByRole('button', { name: /^Done$/ }).click(); await page.waitForTimeout(800)
    for (const name of ['Buscaiola', 'Marinara']) {
      const card = page.getByText(name, { exact: true }).first().locator('xpath=ancestor::*[.//button[normalize-space()="Add"]][1]')
      await card.getByRole('button', { name: 'Add', exact: true }).first().click(); await page.waitForTimeout(700)
      const confirmAdd = page.getByRole('button', { name: /^Add (to (order|basket)|·|—|\d|£)/ })
      if (await confirmAdd.count()) { await confirmAdd.first().click().catch(() => {}); await page.waitForTimeout(700) }
    }
    await page.getByRole('button', { name: /Review & order/ }).first().click(); await page.waitForTimeout(2000)
    const Aform = page.locator('[data-delivery-address]').first()
    await Aform.locator('input[autocomplete="address-line1"]').fill(ONLINE.line1)
    await Aform.locator('input[autocomplete="address-line2"]').fill(ONLINE.line2)
    await page.locator('input[autocomplete="name"]').fill(ONLINE.name)
    await page.locator('input[autocomplete="email"]').fill(ONLINE.email)
    await page.locator('input[autocomplete="tel"]').fill(ONLINE.phone)
    await page.waitForTimeout(500)
    await page.screenshot({ path: path.join(OUT, 'live-1-online-checkout.png') })
    // the place button: pay at the truck on test-truck (delivery-4, localhost only) — "Place order"
    const btn = page.getByRole('button', { name: /^(Place order|Pay)/ }).last()
    await btn.scrollIntoViewIfNeeded(); await btn.click()
    await page.waitForFunction(() => /Order (confirmed|received|placed)|Thanks/i.test(document.body.innerText), null, { timeout: 60000 }).catch(() => {})
    await page.waitForTimeout(2500)
    await page.screenshot({ path: path.join(OUT, 'live-2-online-confirmation.png'), fullPage: true })
    const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    t('online: placed (200), sent by the checkout with line 1 and line 2', placed.online?.status === 200 && placed.onlineBody?.delivery?.street === ONLINE.line1 && placed.onlineBody?.delivery?.flat === ONLINE.line2, { status: placed.online?.status, sent: placed.onlineBody?.delivery, answer: placed.online?.text?.slice(0, 300) })
    t('online (pay at the truck, the in-memory confirmation): the DELIVERY box from the first render, never the collection box (Part D1)', /DELIVERING TO/i.test(body) && body.includes(ONLINE.line1) && !/Collection time|Preferred collection|Ready at|See you/i.test(body), body.slice(0, 700))
    note(`page errors: ${errors.slice(0, 3).join(' | ') || 'none'}`)
    await ctx.close()
  }

  // ══ 2 · PHONE: the dashboard's Add order ════════════════════════════════════════════════════════════════════════════════
  if (!REUSE) head('2 · phone delivery order — the real Add order panel (1440 px), placed through the action route in-process')
  if (!REUSE) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, userAgent: NATIVE_UA, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
    const page = await ctx.newPage()
    const errors = []; page.on('pageerror', e => errors.push(e.message))
    page.on('dialog', d => { d.accept().catch(() => {}) })
    await page.addInitScript(() => { const t0 = Date.now(); const ab = AbortController.prototype.abort; AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) } })
    await page.route('**/*', async route => {
      try {
        const req = route.request(); const u = new URL(req.url())
        if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
        if (u.pathname === '/api/dashboard' && req.method() === 'GET') {
          const r = await route.fetch(); const j = await r.json()
          if (!j.userRole) j.userRole = 'owner'   // the screens harnesses' patch: the native-app marker reads as staff with no role
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(j) })
        }
        if (u.pathname === '/api/dashboard/action' && req.method() === 'POST') {
          const b = JSON.parse(req.postData() || '{}')
          if (b.action === 'manual') {
            placed.phoneBody = b
            if (b.token !== token) return route.fulfill({ status: 400, body: '{"error":"not test-truck"}' })
            const r = await inProcess(A.actionPOST, 'http://localhost:3000/api/dashboard/action', req.postData(), 'delivery-5-live')
            placed.phone = r
            return route.fulfill({ status: r.status, contentType: 'application/json', body: r.text })
          }
        }
        return route.continue()
      } catch (e) { note(`route: ${e.message}`) }
    })
    await page.goto(`${BASE}/dashboard/${token}?tab=add&event=${EVENT}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await page.waitForSelector('[data-delivery-switch]', { timeout: 90000 }); await page.waitForTimeout(2000)
    const split = page.locator('.hidden.md\\:flex').first()
    for (const [cat, name] of [['Pizza', 'Margherita'], ['Drinks', 'Coca-cola']]) {
      await split.getByRole('button', { name: new RegExp(`^${cat}$`, 'i') }).first().click(); await page.waitForTimeout(300)
      await split.getByRole('button', { name: new RegExp(`^${name} £`) }).first().click(); await page.waitForTimeout(400)
    }
    await page.locator('[data-delivery-switch] button').nth(1).click(); await page.waitForTimeout(600)
    const P = page.locator('[data-delivery-panel]')
    await P.locator('input[name="hg-search-name"]').fill(PHONE.name)
    await P.locator('input[name="hg-search-phone"]').fill(PHONE.phone)
    await P.locator('input[name="hg-search-postcode"]').fill(PHONE.pc)
    await P.getByRole('button', { name: /^Check$/ }).click()
    await page.waitForSelector('[data-delivery-panel] [data-delivery-result="inside"]', { timeout: 30000 })
    await P.locator('input[name="hg-search-line1"]').fill(PHONE.line1)
    await P.locator('input[name="hg-search-line2"]').fill(PHONE.line2)
    await P.locator('input[name="hg-search-note"]').fill(PHONE.note)
    await P.locator('[data-delivery-panel-done]').click(); await page.waitForTimeout(300)
    await page.locator('[data-add-order-scroller] details summary').first().click(); await page.waitForTimeout(200)
    await page.locator('[data-add-order-scroller] input[name="hg-search-email"]').fill(PHONE.email)
    await page.screenshot({ path: path.join(OUT, 'live-3-phone-before-place.png') })
    await page.locator('[data-add-order-buttons] button').first().click()   // "Place order" (unpaid) — or the single take-payment button
    for (let i = 0; i < 40 && !placed.phone; i++) await page.waitForTimeout(500)
    await page.waitForTimeout(1500)
    const pb = placed.phoneBody?.manualOrder ?? placed.phoneBody ?? {}
    t('phone: placed (200), sent by Add order with line 1 and line 2', placed.phone?.status === 200 && pb.delivery?.street === PHONE.line1 && pb.delivery?.flat === PHONE.line2, { status: placed.phone?.status, sent: pb.delivery, answer: placed.phone?.text?.slice(0, 300) })
    note(`page errors: ${errors.slice(0, 3).join(' | ') || 'none'}`)
    await ctx.close()
  }

  // ══ 3 · WHAT WAS STORED ════════════════════════════════════════════════════════════════════════════════════════════════
  head('3 · stored, the dashboard strip, the ticket text, the emails')
  const rows = await ro(`select id, order_key, customer_name, source, order_type, delivery_address, delivery_note, status, payment_status
    from orders where truck_id = $1 and event_id = $2 and customer_name = any($3) order by created_at`, [TRUCK, EVENT, [ONLINE.name, PHONE.name]])
  const on = rows.find(r => r.customer_name === ONLINE.name), ph = rows.find(r => r.customer_name === PHONE.name)
  t('stored: both orders are delivery orders with street = line 1 and flat = line 2', on && ph && on.order_type === 'delivery' && ph.order_type === 'delivery'
    && on.delivery_address?.street === ONLINE.line1 && on.delivery_address?.flat === ONLINE.line2 && ph.delivery_address?.street === PHONE.line1 && ph.delivery_address?.flat === PHONE.line2, rows)
  log.push('  · stored: ' + JSON.stringify(rows.map(r => ({ id: r.id, name: r.customer_name, source: r.source, address: r.delivery_address, note: r.delivery_note, status: r.status }))))

  // the dashboard (the real page on the dev server): the strip on each card, and /api/dashboard's order objects for the ticket
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, userAgent: NATIVE_UA, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
  const page = await ctx.newPage()
  await page.addInitScript(() => { const t0 = Date.now(); const ab = AbortController.prototype.abort; AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) } })
  let dash = null
  page.on('response', async r => { try { if (new URL(r.url()).pathname === '/api/dashboard' && r.request().method() === 'GET') dash = await r.json() } catch { /* */ } })
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
    if (req.method() !== 'GET' && u.pathname.startsWith('/api/') && !(u.pathname === '/api/dashboard/action' && /"action":"(get_events|get_item_overrides|get_stock)"/.test(req.postData() || ''))) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' })
    return route.continue()
  })
  await page.goto(`${BASE}/dashboard/${token}?tab=orders&event=${EVENT}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForSelector('[data-delivery-strip]', { timeout: 90000 }).catch(() => {})
  await page.waitForTimeout(2500)
  // The strip is collapsed ("DELIVERY · ~14:45 · 1.9 mi ›"); a tap opens the card's panel with DELIVER TO and the address lines.
  const lineOrder = (s, o) => !!s && s.indexOf(o.line1) >= 0 && s.indexOf(o.line2) > s.indexOf(o.line1)
  const opened = {}
  for (const [o, n] of [[ONLINE, 'live-4-dashboard-online'], [PHONE, 'live-5-dashboard-phone']]) {
    const card = page.getByText(o.name, { exact: false }).first().locator('xpath=ancestor::*[.//*[@data-delivery-strip]][1]')
    await card.scrollIntoViewIfNeeded().catch(() => {})
    await card.locator('[data-delivery-strip]').first().click().catch(e => note(`strip click: ${e.message}`)); await page.waitForTimeout(600)
    opened[o.name] = (await card.innerText().catch(() => '')).replace(/\s*\n\s*/g, ' | ')
    await card.screenshot({ path: path.join(OUT, `${n}.png`) }).catch(() => {})
  }
  t('dashboard: the strip opens DELIVER TO with line 1, then line 2 on its own line (both orders)', [ONLINE, PHONE].every(o => /DELIVER TO/i.test(opened[o.name]) && lineOrder(opened[o.name], o) && opened[o.name].includes(`${o.line1} | ${o.line2}`)), opened)
  // the ticket — the dashboard's own order objects through the one mapper and the one renderer (80 mm)
  const allOrders = dash ? [...(dash.activeOrders || []), ...(dash.orders || []), ...(dash.doneToday || [])] : []
  const ticketOf = name => {
    const order = allOrders.find(o => o.customer_name === name)
    if (!order) return null
    const event = (dash.events || []).find(e => e.id === EVENT) || null
    const tk = A.mapOrderToTicket({ order, truck: dash.truck, event, ledgerRows: dash.payments?.[order.order_key] ?? [], printedLabel: '14:00' })
    return A.buildTicketLines(tk, { paper_width: 80 }).map(l => l.text || '').filter(Boolean)
  }
  const tOn = ticketOf(ONLINE.name), tPh = ticketOf(PHONE.name)
  fs.writeFileSync(path.join(OUT, 'live-ticket-online.txt'), (tOn || ['(not found)']).join('\n') + '\n')
  fs.writeFileSync(path.join(OUT, 'live-ticket-phone.txt'), (tPh || ['(not found)']).join('\n') + '\n')
  const ticketOk = (lines, o) => { if (!lines) return false; const i1 = lines.findIndex(l => l.includes(o.line1)), i2 = lines.findIndex(l => l.includes(o.line2)); return i1 >= 0 && i2 > i1 }
  t('ticket text: line 1 printed, line 2 on the line after it (both orders)', ticketOk(tOn, ONLINE) && ticketOk(tPh, PHONE), { online: tOn, phone: tPh })
  await ctx.close()

  // the customer confirmation emails, captured from the routes (never sent)
  if (!REUSE) {
  const mails = outbound.filter(o => o.host === 'api.brevo.com')
  const mailTo = addr => mails.find(m => (m.body?.to || []).some(x => x.email === addr))
  const mOn = mailTo(ONLINE.email), mPh = mailTo(PHONE.email)
  for (const [m, f] of [[mOn, 'live-email-online.html'], [mPh, 'live-email-phone.html']]) fs.writeFileSync(path.join(OUT, f), m?.body?.htmlContent || '(none captured)')
  const oneLine = o => `${o.line1}, ${o.line2}, `
  t('emails (captured, never sent): each confirmation shows "line 1, line 2, town, postcode"', !!mOn && !!mPh && mOn.body.htmlContent.includes(oneLine(ONLINE)) && mPh.body.htmlContent.includes(oneLine(PHONE)),
    { online: mOn?.body?.htmlContent?.match(/Ivy House[^<]{0,120}/)?.[0], phone: mPh?.body?.htmlContent?.match(/Rose Cottage[^<]{0,120}/)?.[0], captured: mails.map(m => m.body?.subject) })
  log.push('  · outbound (answered here): ' + JSON.stringify(outbound.map(o => `${o.host}${o.path}`)))
  const ectx = await browser.newContext({ viewport: { width: 640, height: 900 }, deviceScaleFactor: 2 }); const ep = await ectx.newPage()
  for (const f of ['live-email-online', 'live-email-phone']) { await ep.goto('file://' + path.join(OUT, f + '.html')); await ep.waitForTimeout(400); await ep.screenshot({ path: path.join(OUT, f + '.png'), fullPage: true }) }
  await ectx.close()
  } else note(`REUSE_STAMP=${REUSE}: nothing placed; the emails were checked by the run that placed these orders`)

  // the kitchen screen with the two orders
  const kctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, userAgent: NATIVE_UA, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
  const kp = await kctx.newPage()
  await kp.addInitScript(() => { const t0 = Date.now(); const ab = AbortController.prototype.abort; AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) } })
  await kp.route('**/*', async route => { const req = route.request(); const u = new URL(req.url()); if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort(); if (req.method() !== 'GET' && u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }); return route.continue() })
  await kp.goto(`${BASE}/dashboard/${token}/kds?event_id=${EVENT}&date=${ev.event_date instanceof Date ? ev.event_date.toISOString().slice(0, 10) : String(ev.event_date).slice(0, 10)}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await kp.waitForTimeout(6000)
  await kp.screenshot({ path: path.join(OUT, 'live-6-kitchen-screen.png') })
  const kbody = (await kp.locator('body').innerText()).replace(/\s+/g, ' ')
  t('kitchen screen: both new orders are on it', kbody.includes(ONLINE.name) && kbody.includes(PHONE.name), kbody.slice(0, 400))
  await kctx.close()

  await browser.close()
  fs.writeFileSync(path.join(OUT, 'live-log.txt'), log.join('\n') + `\n\n${pass} passed, ${fail} failed\n`)
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error('🔴', e.stack || e.message); process.exit(2) })
