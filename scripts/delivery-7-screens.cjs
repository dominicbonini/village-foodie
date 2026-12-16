#!/usr/bin/env node
// scripts/delivery-7-screens.cjs — delivery-7 (16 December 2026, docs/delivery-7-report.md): the screens, GB, by hand (local browsers
// and the ONE dev server). Writes docs/delivery-7/*.png and docs/delivery-7/screens-log.txt.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/delivery-7-screens.cjs      ONLY=settings,addorder,checkout
//
// Pizza Kitchen (test-truck) ONLY. NOTHING IS WRITTEN: every POST that would change something is answered here and counted.
// The pages are the dev server's; the API answers they read come from the CURRENT source, run in-process (NODE_ENV development —
// what a freshly started dev server runs): /api/manage (GET, access granted for test-truck only), /api/dashboard (GET),
// /api/dashboard/action (delivery_check only), /api/menu/test-truck, /api/delivery/check. (The dev server running on 16 Dec 2026 held
// stale server modules — docs/delivery-6-report.md §6 — so its own answers would not show this build.)
// The phone-order charge is shown ON at 0.00 by changing the dashboard's answer in the browser only (the database stays NULL).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const pw = require('playwright')
process.env.NODE_ENV = 'development'
const BASE = process.env.BASE || 'http://hatchgrab.localhost:3000'
const OUT = path.join(REPO, 'docs/delivery-7')
fs.mkdirSync(OUT, { recursive: true })
const TRUCK = 'test-truck'
const EVENT = 'a30fe5b2-74c4-486d-a1d6-295a289f1bec'   // "delivery test (Dominic)", CO9 4PT
const NATIVE_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 HatchGrabNativeApp'
const ONLY = (process.env.ONLY || 'settings,addorder,checkout').split(',')
const want = k => ONLY.includes(k)

let pass = 0, fail = 0, shots = 0
const log = []
const t = (label, ok, detail) => { const l = ok ? `  ✓ ${label}` : `  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900)}` : ''}`; if (ok) pass++; else fail++; console.log(l); log.push(l) }
const head = s => { const l = `\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`; console.log(l); log.push(l) }
const note = s => { console.log('  · ' + s); log.push('  · ' + s) }
const notSent = []
async function ro(sql, params = []) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { await c.query('begin read only'); return (await c.query(sql, params)).rows } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.query('rollback').catch(() => {}); await c.end() }
}

const realFetch = globalThis.fetch
globalThis.fetch = async (input, init = {}) => {
  const u = new URL(typeof input === 'string' ? input : input.url)
  if (u.host === new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host || u.host === 'api.postcodes.io' || u.hostname.endsWith('localhost')) return realFetch(input, init)
  return new Response('{}', { status: 503 })
}

async function app() {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const out = path.join(REPO, 'node_modules/.cache/delivery-7/screens-app.cjs')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const GRANT = "(truck.id === 'test-truck' ? { ok: true, role: 'owner', userId: null, operatorId: null, via: 'admin' } : { ok: false, status: 403, code: 'no_truck_access', error: 'not test-truck' }) as any"
  await esbuild.build({
    stdin: { contents: [
      "export { GET as manageGET } from '@/app/api/manage/route'",
      "export { GET as dashboardGET } from '@/app/api/dashboard/route'",
      "export { POST as actionPOST } from '@/app/api/dashboard/action/route'",
      "export { GET as menuGET } from '@/app/api/menu/[truckId]/route'",
      "export { POST as checkPOST } from '@/app/api/delivery/check/route'",
    ].join('\n'), resolveDir: REPO, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': REPO }, logLevel: 'error', target: 'node20', jsx: 'automatic',
    loader: { '.json': 'json', '.css': 'empty' },
    plugins: [{ name: 'delivery-7-screens', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'nh', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'so' ? '' : 'export async function cookies(){return {get(){return undefined},getAll(){return []},set(){}}}\nexport async function headers(){return new Map()}', loader: 'js' }))
      b.onLoad({ filter: /app\/api\/manage\/route\.ts$/ }, () => {
        const src = fs.readFileSync(path.join(REPO, 'app/api/manage/route.ts'), 'utf8')
        if (src.split('await resolveTruckAccess(req, truck)').length - 1 !== 2) throw new Error('the manage access lines moved — update scripts/delivery-7-screens.cjs')
        return { contents: src.split('await resolveTruckAccess(req, truck)').join(GRANT), loader: 'ts' }
      })
    } }],
  })
  return require(out)
}

const hideDevBadge = async page => page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => {})
async function shot(page, name, opts = {}) {
  await hideDevBadge(page)
  const file = path.join(OUT, `${name}.png`)
  if (opts.el) await opts.el.screenshot({ path: file }); else await page.screenshot({ path: file, fullPage: !!opts.full })
  shots++; note(`shot ${name}.png`)
}

;(async () => {
  const [truck] = await ro('select id, dashboard_token, delivery_phone_fee_minor from trucks where id = $1', [TRUCK])
  if (!truck || truck.id !== TRUCK) throw new Error('test-truck not found — refusing')
  const token = truck.dashboard_token
  note(`test-truck's phone-order charge in the database: ${truck.delivery_phone_fee_minor} (not changed by this run)`)
  const A = await app()
  const { NextRequest } = require(path.join(REPO, 'node_modules/next/server'))
  const quiet = console.log
  const inproc = async (fn, url, init, ctx) => { console.log = () => {}; try { const r = await fn(new NextRequest(url, init), ctx); return { status: r.status, text: await r.text() } } finally { console.log = quiet } }
  const browser = await pw.chromium.launch()

  // ══ A · SETTINGS › DELIVERY ══════════════════════════════════════════════════════════════════════════════════════════════
  if (want('settings')) {
    head('A · Manage › Settings › Delivery (1440 px)')
    const m = await inproc(A.manageGET, `http://localhost:3000/api/manage?token=${encodeURIComponent(token)}`)
    const base = JSON.parse(m.text); base.ownerEmail = 'owner@example.test'; base.pendingEmailChange = null
    t('Manage GET (current code): the truck carries delivery_phone_fee_minor (null = off)', m.status === 200 && 'delivery_phone_fee_minor' in (base.truck || {}), m.status)
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, userAgent: NATIVE_UA, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
    await ctx.addInitScript("try{localStorage.setItem('hg_trial_reminder_shown', new Date().toDateString())}catch(e){}")
    await ctx.addInitScript(() => { const t0 = Date.now(); const ab = AbortController.prototype.abort; AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) } })
    const page = await ctx.newPage(); const saved = []; const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
    await page.route('**/*', async route => {
      const req = route.request(); const u = new URL(req.url())
      if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
      const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b) })
      if (u.pathname === '/api/manage') {
        if (req.method() === 'GET') return json(base)
        const b = JSON.parse(req.postData() || '{}')
        if (b.action === 'delivery_status') return json({ cardReady: false, open: 0, next: null, lookupReady: true })
        if (b.action === 'update_truck') saved.push(b.data)
        notSent.push(`/api/manage ${b.action}`); return json({ ok: true, success: true })
      }
      if (req.method() !== 'GET' && u.pathname.startsWith('/api/')) { notSent.push(u.pathname); return json({ success: true }) }
      return route.continue()
    })
    await page.goto(`${BASE}/manage/${token}?tab=settings`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await page.waitForSelector('[data-delivery-settings]', { timeout: 120000 }).catch(async e => { await page.screenshot({ path: path.join(OUT, 'debug-settings.png'), fullPage: true }); note(`debug: ${errors.slice(0, 3).join(' | ')}`); throw e })
    await page.locator('[data-delivery-charge-group]').scrollIntoViewIfNeeded(); await page.waitForTimeout(1500)
    const card = page.locator('[data-delivery-settings]')
    const group = page.locator('[data-delivery-charge-group]')
    const rows0 = (await group.innerText()).split('\n').map(s => s.trim()).filter(Boolean)
    await shot(page, 's01-settings-phone-charge-off', { el: card })
    t('off: the grey panel reads Delivery charge → "Different charge for phone orders?" (For orders you take in Add order.) → Free delivery from; no phone box',
      (await page.locator('[data-delivery-phone-fee="off"]').count()) === 1 && rows0.indexOf('Delivery charge') < rows0.indexOf('Different charge for phone orders?') && rows0.indexOf('Different charge for phone orders?') < rows0.indexOf('Free delivery from')
      && rows0.includes('For orders you take in Add order.') && (await page.locator('[data-delivery-field="delivery_phone_fee_minor"]').count()) === 0, rows0)
    await page.locator('[data-delivery-phone-fee] button[role="switch"], [data-delivery-phone-fee] button').first().click(); await page.waitForTimeout(800)
    await shot(page, 's02-settings-phone-charge-on-0', { el: card })
    const box = page.locator('[data-delivery-field="delivery_phone_fee_minor"]')
    const rows1 = (await group.innerText()).split('\n').map(s => s.trim()).filter(Boolean)
    t('on: "Phone order charge" with a £ box at 0.00 and "Put 0 for free.", between the switch and Free delivery from; saved as 0',
      (await page.locator('[data-delivery-phone-fee="on"]').count()) === 1 && (await box.inputValue()) === '0.00' && rows1.includes('Phone order charge') && rows1.includes('Put 0 for free.')
      && rows1.indexOf('Phone order charge') > rows1.indexOf('Different charge for phone orders?') && rows1.indexOf('Phone order charge') < rows1.indexOf('Free delivery from')
      && saved.some(d => d.delivery_phone_fee_minor === 0), { rows1, saved })
    const indent = await page.evaluate(() => { const q = s => document.querySelector(s)?.getBoundingClientRect().left ?? null; const lab = [...document.querySelectorAll('[data-delivery-phone-fee] p')]; const a = lab.find(p => p.textContent === 'Different charge for phone orders?'), b = lab.find(p => p.textContent === 'Phone order charge'); return a && b ? b.getBoundingClientRect().left - a.getBoundingClientRect().left : null })
    t('the phone order charge sits slightly indented under the switch', indent != null && indent >= 8 && indent <= 24, indent)
    await page.locator('[data-delivery-phone-fee] button').first().click(); await page.waitForTimeout(600)
    t('switching off saves NULL (same as online) and hides the box', saved.some(d => d.delivery_phone_fee_minor === null) && (await box.count()) === 0, saved)
    await ctx.close()
  }

  // ══ B + C · ADD ORDER ═══════════════════════════════════════════════════════════════════════════════════════════════════
  if (want('addorder')) {
    head('B + C · Add order: the delivery charge and the Delivery details panel (1440 px)')
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, userAgent: NATIVE_UA, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
    await ctx.addInitScript(() => { const t0 = Date.now(); const ab = AbortController.prototype.abort; AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) } })
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message))
    page.on('dialog', d => { d.dismiss().catch(() => {}) })
    let manualPosts = 0
    await page.route('**/*', async route => {
      try {
        const req = route.request(); const u = new URL(req.url())
        if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
        const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: typeof b === 'string' ? b : JSON.stringify(b) })
        if (u.pathname === '/api/dashboard' && req.method() === 'GET') {
          const r = await inproc(A.dashboardGET, `http://localhost:3000${u.pathname}${u.search}`)
          const j = JSON.parse(r.text); if (!j.userRole) j.userRole = 'owner'
          if (j.truck) j.truck.delivery_phone_fee_minor = 0   // the phone-order charge ON at 0.00 — in this browser only
          return json(j, r.status)
        }
        if (u.pathname.startsWith('/api/menu/') && req.method() === 'GET') {
          const r = await inproc(A.menuGET, `http://localhost:3000${u.pathname}${u.search}`, undefined, { params: Promise.resolve({ truckId: TRUCK }) })
          return json(r.text, r.status)
        }
        if (u.pathname === '/api/dashboard/action' && req.method() === 'POST') {
          const b = JSON.parse(req.postData() || '{}')
          if (b.action === 'delivery_check') { const r = await inproc(A.actionPOST, 'http://localhost:3000/api/dashboard/action', { method: 'POST', body: req.postData(), headers: { 'content-type': 'application/json' } }); return json(r.text, r.status) }
          if (b.action === 'manual') { manualPosts++; notSent.push('manual'); return json({ error: 'screens: not placed' }, 400) }
          if (/^(get_|list_)/.test(b.action || '')) return route.continue()
          notSent.push(`action ${b.action}`); return json({ success: true })
        }
        if (req.method() !== 'GET' && u.pathname.startsWith('/api/')) { notSent.push(u.pathname); return json({ success: true }) }
        return route.continue()
      } catch { /* page closed */ }
    })
    await page.goto(`${BASE}/dashboard/${token}?tab=add&event=${EVENT}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await page.waitForSelector('[data-delivery-switch]', { timeout: 120000 }); await page.waitForTimeout(2500)
    const split = page.locator('.hidden.md\\:flex').first()
    for (const [cat, name] of [['Pizza', 'Margherita'], ['Drinks', 'Coca-cola']]) {
      await split.getByRole('button', { name: new RegExp(`^${cat}$`, 'i') }).first().click(); await page.waitForTimeout(300)
      await split.getByRole('button', { name: new RegExp(`^${name} £`) }).first().click(); await page.waitForTimeout(400)
    }
    const right = page.locator('[data-add-order-scroller]').first()
    // C · the panel, empty: Delivery opens it, the cursor in Postcode
    await page.locator('[data-delivery-switch] button').nth(1).click(); await page.waitForTimeout(900)
    const P = page.locator('[data-delivery-panel]')
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('name'))
    const order0 = await P.evaluate(el => [...el.querySelectorAll('[data-delivery-group], input')].map(e => e.getAttribute('data-delivery-group') || e.getAttribute('name') || e.getAttribute('placeholder')))
    await shot(page, 'p01-panel-empty', { el: P })
    t('C · opened empty: the cursor starts in Postcode', /postcode/.test(focused || ''), focused)
    t('C · empty: "ADDRESS" heading, Postcode + Check, then a line and "CUSTOMER" with Name and Phone', order0[0] === 'address' && /postcode/.test(order0[1] || '') && order0.indexOf('customer') > 1 && /name/.test(order0[order0.indexOf('customer') + 1] || '') && /phone/.test(order0[order0.indexOf('customer') + 2] || ''), order0)
    const side = await P.evaluate(el => { const n = el.querySelector('input[name="hg-search-name"]').getBoundingClientRect(), p = el.querySelector('input[name="hg-search-phone"]').getBoundingClientRect(); return { sameRow: Math.abs(n.top - p.top) < 2, nameLeft: n.left < p.left } })
    t('C · Name and Phone side by side on one row (laptop)', side.sameRow && side.nameLeft, side)
    // outside the area, then a refused Place order: the card says "Details missing"; the panel marks every missing box
    await P.locator('input[name="hg-search-postcode"]').fill('CB2 1TN')
    await P.getByRole('button', { name: /^Check$/ }).click()
    await page.waitForSelector('[data-delivery-panel] [data-delivery-result="outside"]', { timeout: 30000 })
    await P.locator('[data-delivery-panel-done]').click(); await page.waitForTimeout(400)
    await page.locator('[data-add-order-buttons] button').first().click(); await page.waitForTimeout(900)
    const cardEl = page.locator('[data-delivery-card="details"]')
    if (await P.count()) { await P.locator('[data-delivery-panel-done]').click().catch(() => {}); await page.waitForTimeout(400) }
    const cardText = (await cardEl.innerText().catch(() => '')).replace(/\s+/g, ' ')
    await shot(page, 'c01-card-details-missing', { el: cardEl })
    t('Extra · summary card: ONE red line "Details missing" (no "Needed for delivery")', (await page.locator('[data-delivery-missing]').count()) === 1 && (await page.locator('[data-delivery-missing]').innerText()).trim() === 'Details missing' && !/Needed for delivery|Address needed/.test(cardText), cardText)
    t('Extra · nothing was sent for the refused Place order', manualPosts === 0, manualPosts)
    await cardEl.click(); await page.waitForTimeout(900)
    const focused2 = await page.evaluate(() => document.activeElement?.getAttribute('type') === 'checkbox' ? 'anyway' : document.activeElement?.getAttribute('name'))
    const req = await P.evaluate(el => [...el.querySelectorAll('[data-delivery-needed]')].map(e => `${e.getAttribute('data-delivery-needed')}:${e.tagName === 'INPUT' ? '(outline)' : e.textContent}`))
    const outline = await P.locator('input[type="checkbox"]').evaluate(e => getComputedStyle(e).outlineColor + ' ' + getComputedStyle(e).outlineStyle)
    await shot(page, 'p03-panel-outside-deliver-anyway-required', { el: P })
    t('Extra · tapping the card opens the panel at the first missing detail (the unticked "Deliver anyway")', focused2 === 'anyway', focused2)
    // the postcode check fills the town (CB2 1TN → Newnham), so town is only "Required" when its box is empty
    const townVal = await P.locator('input[name="hg-search-town"]').inputValue()
    const want = ['street', ...(townVal ? [] : ['town']), 'name', 'phone']
    // Tailwind 4 gives red-500 as oklch, which Chrome reports as lab(55.48 75.07 48.85); v3 was rgb(239, 68, 68)
    t('Extra · panel: "Deliver anyway" outlined in red with no words; "Required" under each missing box (street, name, phone; town only when empty)',
      /(rgb\(239, 68, 68\)|lab\(55\.\d+ 75\.\d+ 48\.\d+\)) solid/.test(outline) && req.includes('anyway:(outline)') && want.every(k => req.includes(`${k}:Required`)) && req.length === want.length + 1 && !req.some(r => /Needed/.test(r)), { outline, req, townVal })
    // filled: inside the area
    await P.locator('input[name="hg-search-postcode"]').fill('CO9 4RU')
    await P.getByRole('button', { name: /^Check$/ }).click()
    await page.waitForSelector('[data-delivery-panel] [data-delivery-result="inside"]', { timeout: 30000 })
    await P.locator('input[name="hg-search-line1"]').fill('Ivy House, 4 Mill Lane')
    await P.locator('input[name="hg-search-line2"]').fill('Flat 3, Mill Court')
    // the town box keeps CB2 1TN's "Newnham" (the app prefills the town only when the box is empty — unchanged), so type CO9 4RU's
    await P.locator('input[name="hg-search-town"]').fill('Ridgewell')
    await P.locator('input[name="hg-search-note"]').fill('Side gate')
    await P.locator('input[name="hg-search-name"]').fill('Sam Seven')
    await P.locator('input[name="hg-search-phone"]').fill('07700 900777')
    await page.waitForTimeout(400)
    const order1 = await P.evaluate(el => [...el.querySelectorAll('input')].map(e => e.getAttribute('name')))
    await shot(page, 'p02-panel-filled', { el: P })
    t('C · filled: Postcode, the result, House/street, Flat, Town, Note for the driver — then Name, Phone; nothing marked',
      JSON.stringify(order1.filter(n => n && n.startsWith('hg-search-')).map(n => n.slice(10))) === JSON.stringify(['postcode', 'line1', 'line2', 'town', 'note', 'name', 'phone']) && (await P.locator('[data-delivery-needed]').count()) === 0, order1)
    await P.locator('[data-delivery-panel-done]').click(); await page.waitForTimeout(500)
    // B · the charge: the phone-order charge at 0 → "Delivery · phone order   Free"
    const fee = page.locator('[data-delivery-fee]')
    await fee.scrollIntoViewIfNeeded()
    const feeText = (await fee.innerText()).replace(/\s+/g, ' ').trim()
    const totalRow = async () => (await right.innerText()).match(/Total\s*£[\d.]+/)?.[0]?.replace(/\s+/g, ' ')
    await shot(page, 'f01-addorder-phone-order-free', { el: right })
    t('B · "Delivery · phone order" with "Free" and the pencil; Total £11.50', (await fee.getAttribute('data-delivery-fee')) === 'phone' && /Delivery · phone order Free ✏/.test(feeText) && (await totalRow()) === 'Total £11.50', [feeText, await totalRow()])
    await fee.locator('button[title]').click(); await page.waitForTimeout(400)
    await shot(page, 'f02-addorder-fee-editor-free', { el: fee })
    t('B · the pencil opens the item-price editor, with a one-tap "Free"', (await fee.locator('input[type="number"]').count()) === 1 && (await fee.locator('[data-price-free]').innerText()) === 'Free')
    await fee.locator('input[type="number"]').fill('3.50'); await fee.locator('input[type="number"]').press('Enter'); await page.waitForTimeout(500)
    const feeText2 = (await fee.innerText()).replace(/\s+/g, ' ').trim()
    const btns = (await page.locator('[data-add-order-buttons]').innerText()).replace(/\s+/g, ' ')
    await shot(page, 'f03-addorder-fee-edited', { el: right })
    t('B · edited to £3.50: an "edited" mark, "· phone order" gone; Total £15.00 and the payment button £15.00', (await fee.getAttribute('data-delivery-fee')) === 'edited' && /^Delivery edited £3\.50 ✏$/.test(feeText2) && (await totalRow()) === 'Total £15.00' && /£15\.00/.test(btns), [feeText2, await totalRow(), btns])
    await fee.locator('button[title]').click(); await page.waitForTimeout(300)
    await fee.locator('[data-price-free]').click(); await page.waitForTimeout(400)
    t('B · "Free" in one tap: £0 → "Free", marked edited (the phone-order charge here is also 0, so it reads as the setting again)', /Free/.test((await fee.innerText())), (await fee.innerText()))
    await fee.locator('button[title]').click(); await page.waitForTimeout(300)
    await fee.locator('input[type="number"]').fill('-2'); await fee.locator('input[type="number"]').press('Enter'); await page.waitForTimeout(300)
    t('B · a negative figure is not taken (£0 or more only)', /Free/.test((await fee.innerText())) && (await totalRow()) === 'Total £11.50', [await fee.innerText(), await totalRow()])
    await fee.locator('button[title]').click(); await page.waitForTimeout(300)
    await fee.locator('input[type="number"]').fill('3.50'); await fee.locator('input[type="number"]').press('Enter'); await page.waitForTimeout(300)
    await page.locator('[data-delivery-switch] button').nth(0).click(); await page.waitForTimeout(500)
    t('B · Pickup drops the charge (no Delivery line; Total £11.50)', (await page.locator('[data-delivery-fee]').count()) === 0 && (await totalRow()) === 'Total £11.50', await totalRow())
    await page.locator('[data-delivery-switch] button').nth(1).click(); await page.waitForTimeout(700)
    if (await P.count()) { await P.locator('[data-delivery-panel-done]').click(); await page.waitForTimeout(400) }
    t('B · back to Delivery: starts again from the setting ("phone order", Free, not edited)', (await page.locator('[data-delivery-fee]').getAttribute('data-delivery-fee')) === 'phone', await page.locator('[data-delivery-fee]').innerText())
    note(`page errors: ${errors.slice(0, 3).join(' | ') || 'none'}`)
    await ctx.close()
  }

  // ══ D · THE CUSTOMER CHECKOUT (390 px) ══════════════════════════════════════════════════════════════════════════════════
  if (want('checkout')) {
    head('D · the customer checkout, 390 px: Delivery address → Delivery time → Your details')
    const shotOf = async (mode) => {
      const ctx = await browser.newContext({ ...pw.devices['iPhone 13'], viewport: { width: 390, height: 844 }, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
      const page = await ctx.newPage()
      await page.route('**/*', async route => {
        try {
          const req = route.request(); const u = new URL(req.url())
          if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
          if (req.method() === 'POST' && /^\/api\/orders/.test(u.pathname)) { notSent.push(u.pathname); return route.fulfill({ status: 400, body: '{"error":"screens"}' }) }
          if (u.pathname === `/api/menu/${TRUCK}` && req.method() === 'GET') { const r = await inproc(A.menuGET, `http://localhost:3000${u.pathname}${u.search}`, undefined, { params: Promise.resolve({ truckId: TRUCK }) }); return route.fulfill({ status: r.status, contentType: 'application/json', body: r.text }) }
          if (u.pathname === '/api/delivery/check' && req.method() === 'POST') { const r = await inproc(A.checkPOST, 'http://localhost:3000/api/delivery/check', { method: 'POST', body: req.postData() || '{}', headers: { 'content-type': 'application/json' } }); return route.fulfill({ status: r.status, contentType: 'application/json', body: r.text }) }
          return route.continue()
        } catch { /* closed */ }
      })
      await page.goto(`${BASE}/trucks/${TRUCK}/order?event_id=${EVENT}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
      const orderNow = page.getByText('Order now', { exact: true }).first()
      if (await orderNow.waitFor({ timeout: 20000 }).then(() => true).catch(() => false)) { await orderNow.click(); await page.waitForTimeout(1500) }
      await page.waitForSelector('[data-delivery-choice]', { timeout: 60000 })
      if (mode === 'delivery') {
        await page.locator('[data-delivery-choice]').first().click(); await page.waitForTimeout(600)
        await page.locator('[data-delivery-mode="delivery"]').click()
        await page.locator('input[autocomplete="postal-code"]').fill('CO9 4RU')
        await page.locator('form:has(input[autocomplete="postal-code"]) button[type="submit"]').click()
        await page.waitForSelector('[data-delivery-result]', { timeout: 30000 }); await page.waitForTimeout(400)
        await page.getByRole('button', { name: /^Done$/ }).click(); await page.waitForTimeout(800)
      }
      for (const name of ['Buscaiola', 'Marinara']) {
        const c = page.getByText(name, { exact: true }).first().locator('xpath=ancestor::*[.//button[normalize-space()="Add"]][1]')
        await c.getByRole('button', { name: 'Add', exact: true }).first().click(); await page.waitForTimeout(700)
        const confirmAdd = page.getByRole('button', { name: /^Add (to (order|basket)|·|—|\d|£)/ })
        if (await confirmAdd.count()) { await confirmAdd.first().click().catch(() => {}); await page.waitForTimeout(700) }
      }
      await page.getByRole('button', { name: /Review & order/ }).first().click(); await page.waitForTimeout(2200)
      const titles = await page.evaluate(() => [...document.querySelectorAll('h2, h3, p, span')].filter(e => /^(Delivery address|Delivery time|Collection time|Pickup time|Your details|Pay|Payment)$/i.test(e.textContent.trim()) && e.offsetParent).map(e => ({ t: e.textContent.trim(), y: Math.round(e.getBoundingClientRect().top + window.scrollY) })))
      const seen = []; for (const x of titles.sort((a, b) => a.y - b.y)) if (!seen.includes(x.t)) seen.push(x.t)
      const addr = page.locator('[data-delivery-address]').first()
      if (mode === 'delivery' && await addr.count()) { await addr.scrollIntoViewIfNeeded(); await page.waitForTimeout(400) }
      await shot(page, mode === 'delivery' ? 'k01-checkout-delivery-address-first' : 'k02-checkout-pickup-unchanged')
      await ctx.close()
      return seen
    }
    const dSeq = await shotOf('delivery')
    const iA = dSeq.indexOf('Delivery address'), iT = dSeq.indexOf('Delivery time'), iY = dSeq.indexOf('Your details')
    t('delivery: Delivery address → Delivery time → Your details', iA >= 0 && iA < iT && iT < iY, dSeq)
    const pSeq = await shotOf('pickup')
    const iC = pSeq.findIndex(x => /Collection time|Pickup time/i.test(x)), iY2 = pSeq.indexOf('Your details')
    t('pickup: Collection time → Your details, no Delivery address', iC >= 0 && iC < iY2 && !pSeq.includes('Delivery address'), pSeq)
  }

  await browser.close()
  log.push(`\nnot sent (answered here): ${JSON.stringify(notSent)}`)
  console.log(`\ndelivery-7 screens: ${pass} passed, ${fail} failed · ${shots} shots`)
  fs.writeFileSync(path.join(OUT, 'screens-log.txt'), log.join('\n') + `\ndelivery-7 screens: ${pass} passed, ${fail} failed · ${shots} shots\n`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.log = globalThis.console.log; console.error(String(e && e.stack || e).slice(0, 3000)); process.exit(2) })
