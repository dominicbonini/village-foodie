#!/usr/bin/env node
// scripts/delivery-5-screens.cjs — delivery-5 (16 December 2026, docs/delivery-5-report.md): Add order's "Delivery details" panel,
// the pinned buttons, the UK address fields and autofill, BY HAND (it needs local browsers and the ONE dev server). Writes
// docs/delivery-5/*.png (images stay out of git) and docs/delivery-5/screens-log.txt.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/delivery-5-screens.cjs      ONLY=laptop,ipad,portrait,customer,autofill,kds
//
// Pizza Kitchen (test-truck) ONLY, on Dominic's test event "delivery test (Dominic)" (a30fe5b2…, 16 Dec 2026). Nothing is written:
// the dashboard's read actions (delivery_check, get_events…) go to the server; every other POST is answered here and COUNTED —
// the "Place order with a detail missing" check asserts that none was even attempted. The customer's checkout reads the real
// /api/menu and /api/delivery/check (test-truck's pay-at-truck delivery, localhost only); its order POST is refused here.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const pw = require('playwright')

const BASE = process.env.BASE || 'http://hatchgrab.localhost:3000'
const OUT = path.join(REPO, 'docs/delivery-5')
fs.mkdirSync(OUT, { recursive: true })
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const want = s => !ONLY || ONLY.includes(s)
const TRUCK = 'test-truck'
const EVENT = process.env.EVENT || 'a30fe5b2-74c4-486d-a1d6-295a289f1bec'
const INSIDE = 'CO9 4RU'    // Ridgewell — inside the 3 mi area (postcodes.io, through the dashboard's own check)
const OUTSIDE = 'CB2 1TN'   // Cambridge — outside
const NATIVE_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 HatchGrabNativeApp'

let pass = 0, fail = 0
const log = []
const t = (label, ok, detail) => { const l = ok ? `  ✓ ${label}` : `  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600)}` : ''}`; if (ok) pass++; else fail++; console.log(l); log.push(l) }
const head = s => { const l = `\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`; console.log(l); log.push(l) }
const note = s => { const l = `  · ${s}`; console.log(l); log.push(l) }
async function shot(page, name, opts = {}) {
  const file = path.join(OUT, `${name}.png`)
  await page.evaluate(() => { document.querySelectorAll('nextjs-portal').forEach(e => { e.style.display = 'none' }) }).catch(() => {})
  await page.screenshot({ path: file, fullPage: !!opts.full })
}
async function ro(sql, params = []) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { await c.query('begin read only'); return (await c.query(sql, params)).rows } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.query('rollback').catch(() => {}); await c.end() }
}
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

  // ══ OPERATOR: Add order ═══════════════════════════════════════════════════════════════════════════════════════════════
  const READ_ACTIONS = new Set(['delivery_check', 'get_events', 'get_item_overrides', 'get_stock'])
  const opContext = async (b, width, height) => {
    const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1, userAgent: NATIVE_UA, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
    const page = await ctx.newPage()
    const errors = []; page.on('pageerror', e => errors.push(e.message))
    const writes = []
    page.on('dialog', d => { d.dismiss().catch(() => {}) })
    await deadAbort(page)
    await page.route('**/*', async route => {
      try {
        const req = route.request(); const u = new URL(req.url())
        if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
        const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
        if (u.pathname === '/api/dashboard' && req.method() === 'GET') {
          const r = await route.fetch(); const j = await r.json()
          if (!j.userRole) j.userRole = 'owner'
          return json(j)
        }
        if (u.pathname === '/api/dashboard/action' && req.method() === 'POST') {
          const body = JSON.parse(req.postData() || '{}')
          if (READ_ACTIONS.has(body.action)) return route.continue()
          writes.push(body.action || '?')
          return json({ success: true, screens: 'not sent' })
        }
        if (req.method() !== 'GET' && u.pathname.startsWith('/api/')) { if (/^\/api\/(orders|dashboard)/.test(u.pathname)) writes.push(u.pathname); return json({ success: true, screens: 'not sent' }) }   // heartbeat/ping/event-types: background, not an order
        return route.continue()
      } catch { /* the page closed mid-request */ }
    })
    return { ctx, page, errors, writes }
  }
  const addItem = async (page, name) => {
    // test-truck's Add order uses category tabs: open the tab that holds the item.
    const split = page.locator('.hidden.md\\:flex').first()
    const btn = split.getByRole('button', { name: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' [£€]') }).first()
    if (!(await btn.isVisible().catch(() => false))) {
      for (const cat of ['PIZZA', 'DESSERTS', 'DRINKS', 'PASTA', 'PANINI', 'SIDES']) {
        await split.getByRole('button', { name: new RegExp('^' + cat + '$', 'i') }).first().click().catch(() => {}); await page.waitForTimeout(250)
        if (await btn.isVisible().catch(() => false)) break
      }
    }
    await btn.click()
    await page.waitForTimeout(350)
    // an item with options opens its sheet: add it as it comes
    const confirm = page.getByRole('button', { name: /^(Add to order|Add —|Add ·|Add £|Add)\b/ }).filter({ hasNotText: /Add order/ })
    const dlg = page.locator('[role="dialog"]').filter({ hasText: /Add/ })
    if (await dlg.count()) { const btn = dlg.last().getByRole('button', { name: /^Add/ }).last(); if (await btn.count()) { await btn.click().catch(() => {}); await page.waitForTimeout(350) } }
    void confirm
  }
  const panel = page => page.locator('[data-delivery-panel]')
  const visibleInViewport = async (page, sel) => page.locator(sel).first().evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight + 0.5 && r.height > 0 }).catch(() => false)

  async function addOrderRun(tag, width, height) {
    head(`Add order · ${tag} (${width}×${height})`)
    const { ctx, page, errors, writes } = await opContext(browser, width, height)
    await page.goto(`${BASE}/dashboard/${token}?tab=add&event=${EVENT}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await page.waitForSelector('[data-delivery-switch]', { timeout: 90000 }).catch(async e => { await page.screenshot({ path: path.join(OUT, `debug-${tag}.png`) }); note(`debug ${errors.slice(0, 3)}`); throw e })
    await page.waitForTimeout(2000)
    for (const n of ['Margherita', 'Coca-cola', 'Chips']) await addItem(page, n)
    await page.waitForTimeout(500)
    // (a) pickup
    await shot(page, `${tag}-a-pickup`)
    const pickName = await page.locator('[data-add-order-scroller] input[name="hg-search-name"]').count()
    t(`${tag} (a) pickup: name box in the right-hand panel, no delivery card, buttons visible`, pickName >= 1 && (await page.locator('[data-delivery-card]').count()) === 0 && await visibleInViewport(page, '[data-add-order-buttons] button'))
    // (b) Delivery tapped
    await page.locator('[data-delivery-switch] button').nth(1).click(); await page.waitForTimeout(700)
    await shot(page, `${tag}-b-panel-open`)
    const mode = await panel(page).first().getAttribute('data-delivery-panel').catch(() => null)
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('name'))
    // delivery-7: the panel starts with the Address group, so the cursor starts in Postcode (was the name box)
    t(`${tag} (b) Delivery opens the panel over the menu ("overlay"), the cursor in Postcode (delivery-7)`, mode === 'overlay' && focused === 'hg-search-postcode', { mode, focused })
    const geo = await page.evaluate(() => {
      const p = document.querySelector('[data-delivery-panel] [role="dialog"]')?.getBoundingClientRect()
      const right = document.querySelector('[data-add-order-scroller]')?.getBoundingClientRect()
      return { panelRight: p && Math.round(p.right), rightLeft: right && Math.round(right.left) }
    })
    t(`${tag} (b) the panel sits over the menu column; the basket column stays clear`, geo.panelRight != null && geo.panelRight <= geo.rightLeft, geo)
    const basketVisible = await page.locator('[data-add-order-scroller]').innerText()
    t(`${tag} (b) the basket stays visible beside the panel`, /Margherita/.test(basketVisible) && /Coca-cola/.test(basketVisible))
    // fill the details
    const P = page.locator('[data-delivery-panel]')
    await P.locator('input[name="hg-search-name"]').fill('Rose Bonini')
    await P.locator('input[name="hg-search-phone"]').fill('07700 900456')
    await P.locator('input[name="hg-search-postcode"]').fill(INSIDE)
    await P.getByRole('button', { name: /^Check$/ }).click()
    await page.waitForSelector('[data-delivery-panel] [data-delivery-result]', { timeout: 30000 }).catch(() => {})
    await page.waitForTimeout(500)
    await P.locator('input[name="hg-search-line1"]').fill('Rose Cottage, 12 High Street')
    await P.locator('input[name="hg-search-line2"]').fill('Flat 2, The Old Bakery')
    await P.locator('input[name="hg-search-note"]').fill('Side gate')
    await shot(page, `${tag}-b2-panel-filled`)
    // delivery-7: Address (postcode, line 1, line 2, town, note) then Customer (name and phone side by side, stacked when narrow)
    const order = await P.evaluate(el => ['postcode', 'line1', 'line2', 'town', 'note', 'name', 'phone'].map(k => { const e = el.querySelector(`[name="hg-search-${k}"]`); if (!e) return null; const r = e.getBoundingClientRect(); return { k, top: Math.round(r.top), w: Math.round(r.width) } }))
    const okOrder = order.every(Boolean) && order.slice(0, 6).every((o, i) => i === 0 || order[i - 1].top < o.top) && order[6].top >= order[5].top
    const full = order.filter(o => ['line1', 'line2', 'town'].includes(o?.k)).map(o => o.w)
    t(`${tag} panel order (delivery-7): postcode, line 1, line 2, town, note, then name and phone — line 1/2/town full width`, okOrder && full.length === 3 && Math.max(...full) - Math.min(...full) <= 1, order)
    const ph = await P.evaluate(el => ['line1', 'line2', 'town'].map(k => el.querySelector(`[name="hg-search-${k}"]`)?.getAttribute('placeholder')))
    t(`${tag} GB labels: "House name or number, and street *", "Flat, building or more — optional", "Town or village *"`, ph[0] === 'House name or number, and street *' && ph[1] === 'Flat, building or more — optional' && ph[2] === 'Town or village *', ph)
    const town = await P.locator('input[name="hg-search-town"]').inputValue()
    t(`${tag} the town is prefilled from the postcode`, town.trim().length > 0, town)
    await P.locator('[data-delivery-panel-done]').click(); await page.waitForTimeout(500)
    // (c) the summary card
    await shot(page, `${tag}-c-summary`)
    const card = await page.locator('[data-delivery-card="details"]').first().innerText().catch(() => '')
    t(`${tag} (c) the card: DELIVERY + Change, name · phone, the address on one line, "✓ In your area"`, /DELIVERY/.test(card) && /Change/.test(card) && /Rose Bonini · 07700 900456/.test(card) && /Rose Cottage, 12 High Street, Flat 2, The Old Bakery, .+, CO9 4RU/.test(card) && /✓ In your area · [\d.]+ mi/.test(card), card)
    t(`${tag} (c) the panel is closed, the basket and the pinned buttons are visible`, (await panel(page).count()) === 0 && await visibleInViewport(page, '[data-add-order-buttons] button') && /Margherita/.test(await page.locator('[data-add-order-scroller]').innerText()))
    const tag8 = await page.locator('[data-delivery-card="details"] span').first().evaluate(e => getComputedStyle(e).backgroundColor).catch(() => '')
    note(`(c) DELIVERY tag colour: ${tag8}`)
    // (d) Place order with line 1 empty
    await page.locator('[data-delivery-card="details"]').first().click(); await page.waitForTimeout(500)
    await P.locator('input[name="hg-search-line1"]').fill('')
    await P.locator('[data-delivery-panel-close]').click(); await page.waitForTimeout(400)
    const missing = await page.locator('[data-delivery-missing]').first().innerText().catch(() => '')
    t(`${tag} (d) with line 1 empty the card says "Details missing" (delivery-7)`, missing === 'Details missing', missing)
    const w0 = writes.length
    await page.locator('[data-add-order-buttons] button').last().click(); await page.waitForTimeout(800)
    await shot(page, `${tag}-d-missing-line1`)
    const f2 = await page.evaluate(() => document.activeElement?.getAttribute('name'))
    const needed = await page.locator('[data-delivery-needed]').first().getAttribute('data-delivery-needed').catch(() => null)
    const neededText = await page.locator('[data-delivery-needed]').first().innerText().catch(() => '')
    const border = await page.locator('[data-delivery-panel] input[name="hg-search-line1"]').evaluate(e => e.className).catch(() => '')
    t(`${tag} (d) the press places nothing, reopens the panel focused on line 1, red, "Required" under it (delivery-7)`, writes.length === w0 && (await panel(page).count()) === 1 && f2 === 'hg-search-line1' && needed === 'street' && neededText === 'Required' && /border-red-400/.test(border), { writes: writes.slice(w0), f2, needed, neededText })
    await P.locator('input[name="hg-search-line1"]').fill('Rose Cottage, 12 High Street')
    t(`${tag} (d) typed back in: the "Required" line goes`, (await page.locator('[data-delivery-needed]').count()) === 0)
    // closing keeps what was typed: dim tap
    if (mode === 'overlay') { await page.locator('[data-delivery-panel-dim]').click({ position: { x: 10, y: 10 } }); await page.waitForTimeout(300) }
    t(`${tag} tapping the dim closes the panel`, (await panel(page).count()) === 0)
    // (e) outside + Deliver anyway
    await page.locator('[data-delivery-card="details"]').first().click(); await page.waitForTimeout(400)
    await P.locator('input[name="hg-search-postcode"]').fill(OUTSIDE)
    await P.getByRole('button', { name: /^Check$/ }).click()
    await page.waitForSelector('[data-delivery-panel] [data-delivery-result="outside"]', { timeout: 30000 }).catch(() => {})
    await P.getByLabel('Deliver anyway').check(); await page.waitForTimeout(300)
    await shot(page, `${tag}-e1-outside-panel`)
    await P.locator('[data-delivery-panel-done]').click(); await page.waitForTimeout(400)
    await shot(page, `${tag}-e2-outside-summary`)
    const card2 = await page.locator('[data-delivery-card="details"]').first().innerText().catch(() => '')
    t(`${tag} (e) outside: "… – outside your 3 mi area · Delivering anyway" on the card`, /outside your 3 mi area · Delivering anyway/.test(card2) && (await page.locator('[data-delivery-missing]').count()) === 0, card2)
    // pickup keeps the details
    await page.locator('[data-delivery-switch] button').nth(0).click(); await page.waitForTimeout(300)
    t(`${tag} Pickup hides the delivery card`, (await page.locator('[data-delivery-card]').count()) === 0)
    await page.locator('[data-delivery-switch] button').nth(1).click(); await page.waitForTimeout(500)
    const kept = await P.locator('input[name="hg-search-line2"]').inputValue().catch(() => '')
    t(`${tag} back to Delivery: everything typed is still there`, kept === 'Flat 2, The Old Bakery', kept)
    await P.locator('[data-delivery-panel-done]').click(); await page.waitForTimeout(300)
    // (f) a long basket
    for (const n of ['Fanta', 'Sprite', 'Cannoli', 'Tiramisu', 'Garlic bread', 'Mozzarella fritta', 'Marinara', 'Pepperoni', 'Lasagne', 'Carbonara', 'Nutella Pizza']) await addItem(page, n)
    await page.waitForTimeout(600)
    const lines = await page.locator('[data-add-order-scroller]').evaluate(e => e.innerText.split('\n').length)
    const sc = await page.locator('[data-add-order-scroller]').evaluate(e => ({ sh: e.scrollHeight, ch: e.clientHeight }))
    await shot(page, `${tag}-f1-long-basket-top`)
    await page.locator('[data-add-order-scroller]').evaluate(e => { e.scrollTop = e.scrollHeight }); await page.waitForTimeout(300)
    await shot(page, `${tag}-f2-long-basket-scrolled`)
    const shadow = await page.locator('[data-add-order-buttons]').evaluate(e => e.className)
    t(`${tag} (f) 14 lines: the panel scrolls, the buttons stay pinned and visible, with their shadow`, sc.sh > sc.ch && await visibleInViewport(page, '[data-add-order-buttons] button') && /shadow/.test(shadow), { ...sc, lines })
    note(`page errors: ${errors.slice(0, 3).join(' | ') || 'none'}; writes answered here: ${writes.join(', ') || 'none'}`)
    await ctx.close()
  }
  if (want('laptop')) await addOrderRun('laptop', 1440, 900)
  if (want('ipad')) await addOrderRun('ipad-landscape', 1180, 820)

  if (want('portrait')) {
    head('Add order · iPad portrait (820×1180)')
    const { ctx, page, errors } = await opContext(browser, 820, 1180)
    await page.goto(`${BASE}/dashboard/${token}?tab=add&event=${EVENT}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await page.waitForSelector('[data-delivery-switch]', { timeout: 90000 })
    await page.waitForTimeout(2000)
    for (const n of ['Margherita', 'Coca-cola']) await addItem(page, n)
    await shot(page, 'portrait-a-pickup')
    await page.locator('[data-delivery-switch] button').nth(1).click(); await page.waitForTimeout(700)
    await shot(page, 'portrait-g-sheet')
    const mode = await page.locator('[data-delivery-panel]').first().getAttribute('data-delivery-panel').catch(() => null)
    const box = await page.locator('[data-delivery-panel]').first().boundingBox().catch(() => null)
    const done = await visibleInViewport(page, '[data-delivery-panel-done]')
    t('(g) iPad portrait: the panel is a full-screen sheet with Done at the bottom', mode === 'sheet' && box && box.width >= 819 && box.height >= 1179 && done, { mode, box })
    await page.locator('[data-delivery-panel-done]').click(); await page.waitForTimeout(400)
    await shot(page, 'portrait-g2-after-done')
    t('(g) Done closes it to the dashed "Delivery details…" card', /Delivery details…/.test(await page.locator('[data-delivery-card="empty"]').first().innerText().catch(() => '')))
    note(`page errors: ${errors.slice(0, 3).join(' | ') || 'none'}`)
    await ctx.close()
  }

  if (want('phone')) {
    // Not in the brief's list, but the bottom sheet changed too: its buttons are pinned, and Delivery opens the full-screen sheet.
    head('Add order · phone (390×844): the bottom sheet')
    const { ctx, page, errors } = await opContext(browser, 390, 844)
    await page.goto(`${BASE}/dashboard/${token}?tab=add&event=${EVENT}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await page.waitForSelector('text=Review order', { timeout: 90000 }); await page.waitForTimeout(2000)
    for (const n of ['Margherita', 'Pepperoni', 'Marinara', 'Buscaiola', 'Campagnola', 'Genovese']) {
      // the phone list: each dish is a row with its own "+" button
      const b = page.locator('.md\\:hidden').getByText(n, { exact: true }).first().locator('xpath=ancestor::*[.//button][1]').getByRole('button', { name: '+' }).first()
      if (await b.isVisible().catch(() => false)) { await b.click(); await page.waitForTimeout(250) }
    }
    await page.getByRole('button', { name: /Review order/ }).click(); await page.waitForTimeout(600)
    const sheetBtns = page.locator('.md\\:hidden.fixed.inset-0 button').filter({ hasText: /Place order|Take payment|Cash|Card/ })
    await shot(page, 'phone-a-sheet-pickup')
    t('phone sheet: the payment buttons are on screen', await sheetBtns.first().evaluate(e => { const r = e.getBoundingClientRect(); return r.bottom <= window.innerHeight + 0.5 && r.top >= 0 }).catch(() => false))
    await page.locator('.md\\:hidden.fixed.inset-0 [data-delivery-switch] button').nth(1).click(); await page.waitForTimeout(700)
    await shot(page, 'phone-b-details-sheet')
    t('phone: Delivery opens the details as a full-screen sheet over the order sheet', (await page.locator('[data-delivery-panel="sheet"]').count()) === 1 && await visibleInViewport(page, '[data-delivery-panel-done]'))
    await page.locator('[data-delivery-panel-done]').click(); await page.waitForTimeout(400)
    await shot(page, 'phone-c-sheet-delivery')
    t('phone: back on the order sheet, the dashed "Delivery details…" card and the buttons', (await page.locator('.md\\:hidden.fixed.inset-0 [data-delivery-card="empty"]').count()) === 1)
    note(`page errors: ${errors.slice(0, 3).join(' | ') || 'none'}`)
    await ctx.close()
  }

  // ══ CUSTOMER: checkout at 390 px, GB, Delivery ═════════════════════════════════════════════════════════════════════════
  const checkout = async (b, tag) => {
    const iphone = pw.devices['iPhone 13']
    const ctx = await b.newContext({ ...(tag === 'webkit' ? pw.devices['iPhone 13'] : iphone), locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
    const page = await ctx.newPage()
    const errors = []; page.on('pageerror', e => errors.push(e.message))
    await page.route('**/*', async route => {
      try {
        const req = route.request(); const u = new URL(req.url())
        if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
        if (req.method() !== 'GET' && u.pathname.startsWith('/api/orders')) return route.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"not sent (screens)"}' })
        return route.continue()
      } catch { /* closed */ }
    })
    await page.goto(`${BASE}/trucks/${TRUCK}/order?event_id=${EVENT}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    const orderNow = page.getByText('Order now', { exact: true }).first()
    if (await orderNow.waitFor({ timeout: 30000 }).then(() => true).catch(() => false)) { await orderNow.click(); await page.waitForTimeout(1500) }
    await page.waitForSelector('[data-delivery-choice]', { timeout: 60000 })
    await page.waitForTimeout(1200)
    await page.locator('[data-delivery-choice]').first().click(); await page.waitForTimeout(600)
    await page.locator('[data-delivery-mode="delivery"]').click()
    await page.locator('input[autocomplete="postal-code"]').fill(INSIDE)
    await page.locator('form:has(input[autocomplete="postal-code"]) button[type="submit"]').click()
    await page.waitForSelector('[data-delivery-result]', { timeout: 30000 }); await page.waitForTimeout(400)
    await page.getByRole('button', { name: /^Done$/ }).click(); await page.waitForTimeout(800)
    const addItem = async name => {
      const card = page.getByText(name, { exact: true }).first().locator('xpath=ancestor::*[.//button[normalize-space()="Add"]][1]')
      await card.getByRole('button', { name: 'Add', exact: true }).first().click(); await page.waitForTimeout(700)
      const confirmAdd = page.getByRole('button', { name: /^Add (to (order|basket)|·|—|\d|£)/ })
      if (await confirmAdd.count()) { await confirmAdd.first().click().catch(() => {}); await page.waitForTimeout(700) }
    }
    await addItem('Buscaiola'); await addItem('Marinara')
    await page.getByRole('button', { name: /Review & order/ }).first().click(); await page.waitForTimeout(2000)
    await page.locator('[data-delivery-address]').first().scrollIntoViewIfNeeded(); await page.waitForTimeout(400)
    return { ctx, page, errors }
  }
  if (want('customer')) {
    head('customer checkout · 390 px · GB · Delivery')
    const { ctx, page, errors } = await checkout(browser, 'chromium')
    const A = page.locator('[data-delivery-address]').first()
    await A.evaluate(e => e.scrollIntoView({ block: 'start' })); await page.waitForTimeout(300)
    await shot(page, 'customer-a-address-empty')
    const labels = await A.locator('label').evaluateAll(ls => ls.map(l => l.innerText.replace(/\s+/g, ' ').replace(/\s*—\s*/g, ' — ').trim()))
    t('checkout labels: "House name or number, and street*", "Flat, building or more — optional", "Town or village*"', labels[0] === 'House name or number, and street*' && labels[1] === 'Flat, building or more — optional' && labels[2] === 'Town or village*', labels)
    const boxes = await A.evaluate(el => ['address-line1', 'address-line2', 'address-level2'].map(a => { const r = el.querySelector(`input[autocomplete="${a}"]`)?.getBoundingClientRect(); return r ? { a, top: Math.round(r.top), w: Math.round(r.width) } : null }))
    t('checkout: line 1, line 2, town — in that order, each full width on its own line', boxes.every(Boolean) && boxes[0].top < boxes[1].top && boxes[1].top < boxes[2].top && boxes[0].w === boxes[1].w && boxes[1].w === boxes[2].w, boxes)
    await A.locator('input[autocomplete="address-line1"]').fill('Rose Cottage, 12 High Street')
    await A.locator('input[autocomplete="address-line2"]').fill('Flat 2, The Old Bakery')
    await page.waitForTimeout(300)
    await shot(page, 'customer-b-address-filled')
    const town = await A.locator('input[autocomplete="address-level2"]').inputValue()
    t('checkout: the town is prefilled from the checked postcode', town.trim().length > 0, town)
    note(`page errors: ${errors.slice(0, 3).join(' | ') || 'none'}`)
    await ctx.close()
  }

  // ══ AUTOFILL, in WebKit ═══════════════════════════════════════════════════════════════════════════════════════════════
  if (want('autofill')) {
    head('autofill · WebKit')
    const wk = await pw.webkit.launch()
    {
      const { ctx, page } = await checkout(wk, 'webkit')
      const ac = await page.evaluate(() => {
        const get = sel => document.querySelector(sel)
        const det = [...document.querySelectorAll('input')].filter(i => i.offsetParent)
        const by = (pred) => det.find(pred)
        return {
          name: get('input[autocomplete="name"]')?.getAttribute('type') === 'text' ? 'name' : null,
          email: by(i => i.type === 'email')?.getAttribute('autocomplete') ?? null,
          tel: by(i => i.type === 'tel')?.getAttribute('autocomplete') ?? null,
          line1: !!get('input[autocomplete="address-line1"]'), line2: !!get('input[autocomplete="address-line2"]'), town: !!get('input[autocomplete="address-level2"]'),
        }
      })
      await shot(page, 'autofill-checkout-webkit')
      t('WebKit checkout: name → name, email → email, phone → tel, line 1/2 → address-line1/2, town → address-level2', ac.name === 'name' && ac.email === 'email' && ac.tel === 'tel' && ac.line1 && ac.line2 && ac.town, ac)
      await ctx.close()
    }
    {
      const ctx = await wk.newContext({ viewport: { width: 1180, height: 820 }, userAgent: NATIVE_UA, locale: 'en-GB', timezoneId: 'Europe/London' })
      const page = await ctx.newPage()
      await deadAbort(page)
      await page.route('**/*', async route => {
        try {
          const req = route.request(); const u = new URL(req.url())
          if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
          if (u.pathname === '/api/dashboard/action' && req.method() === 'POST') { const b = JSON.parse(req.postData() || '{}'); if (!READ_ACTIONS.has(b.action)) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }) }
          else if (req.method() !== 'GET' && u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' })
          return route.continue()
        } catch { /* closed */ }
      })
      await page.goto(`${BASE}/dashboard/${token}?tab=add&event=${EVENT}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
      await page.waitForSelector('[data-delivery-switch]', { timeout: 90000 }); await page.waitForTimeout(2000)
      await page.locator('[data-delivery-switch] button').nth(1).click(); await page.waitForTimeout(700)
      await page.locator('[data-delivery-panel] input[name="hg-search-postcode"]').fill(INSIDE)
      await page.locator('[data-delivery-panel]').getByRole('button', { name: /^Check$/ }).click()
      await page.waitForSelector('[data-delivery-panel] [data-delivery-result]', { timeout: 30000 }).catch(() => {})
      await page.waitForTimeout(300)
      const f = await page.evaluate(() => [...document.querySelectorAll('[data-delivery-panel] input:not([type="checkbox"]), [data-add-order-scroller] input, [data-add-order-scroller] textarea')]
        .map(e => ({ name: e.getAttribute('name'), type: e.getAttribute('type'), ac: e.getAttribute('autocomplete'), value: e.value, ph: e.getAttribute('placeholder') })))
      await shot(page, 'autofill-add-order-webkit')
      const bad = f.filter(x => x.ac !== 'off' || !/search/.test(x.name || '') || x.type === 'tel' || x.type === 'email')
      const filled = f.filter(x => x.value !== '' && !['hg-search-town', 'hg-search-postcode'].includes(x.name))
      t(`WebKit Add order: ${f.length} boxes (name, phone, postcode, line 1/2, town, note, email, notes) — autocomplete="off", a "search" name, no tel/email type`, f.length >= 7 && bad.length === 0, bad.length ? bad : f.map(x => x.name))
      t('WebKit Add order: no box was filled by the browser (only the postcode typed here and the town its check fills)', filled.length === 0, filled)
      log.push('  · Add order boxes: ' + JSON.stringify(f.map(x => `${x.name}|${x.type}|${x.ac}`)))
      await ctx.close()
    }
    await wk.close()
    note('Playwright WebKit has no Safari AutoFill (no saved contact card): the proof is the attributes Safari reads. Dominic to confirm on a real iPad.')
  }

  fs.writeFileSync(path.join(OUT, 'screens-log.txt'), log.join('\n') + `\n\n${pass} passed, ${fail} failed\n`)
  console.log(`\n${pass} passed, ${fail} failed`)
  await browser.close()
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error('🔴', e.message); process.exit(2) })
