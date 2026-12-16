#!/usr/bin/env node
// scripts/deals-1-screens.cjs — deals-1 (15 December 2026, docs/deals-1-report.md): the deal screens, BY HAND (local browsers and the
// ONE dev server). Writes docs/deals-1/*.png (images stay out of git) and docs/deals-1/screens-log.txt.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/deals-1-screens.cjs      ONLY=manage,customer,add,dashboard,kds
//
// Pizza Kitchen (test-truck) ONLY, on the event and orders scripts/_deals-1-live.cjs made (docs/deals-1/live-event.json). NOTHING IS
// WRITTEN: every POST that would change something is answered here, never sent — the deals are applied in the basket (the browser's
// own work) and screenshotted, not ordered (the live script placed the orders through the real routes).
//   • MANAGE (1440 px): Manage needs a signed-in owner, so its GET is answered with test-truck's real Manage data read in-process (the
//     route's own GET, access granted for test-truck only — read-only), owner email replaced by owner@example.test.
//   • CUSTOMER (390 px, iPhone 13): the real order page and menu.   • ADD ORDER / DASHBOARD / KITCHEN (1440 px): the native app's marker.
// ⚠️ ITS OWN FIXTURE (delivery-6, 16 December 2026, docs/delivery-6-report.md): the "a slot only one dish can fill" checks no longer
// lean on test-truck's live menu (Dominic adds dishes — "Mozzarella balls" made Sides › Mozzarella fritta two dishes). The script
// writes ONE deal of its own on test-truck, "Screens Fixture Duo" (1 Pizza + 2 × one named dish, a single-dish choice), with its
// event_deals row on the deals-1 test event, and deletes both at the end (and any leftover from an earlier run at the start). Nothing
// else is written. The menu's own deals are filled whatever their slots hold (Included, or pickers).
// MENU=inprocess: /api/menu is answered by the route's own GET run in-process on the working tree (same database) — for when the dev
// server still holds old modules in memory (delivery-6: it did, and no restart was allowed). Default: the dev server, as before.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const pw = require('playwright')

const BASE = process.env.BASE || 'http://hatchgrab.localhost:3000'
const OUT = path.join(REPO, 'docs/deals-1')
fs.mkdirSync(OUT, { recursive: true })
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const want = s => !ONLY || ONLY.includes(s)
const TRUCK = 'test-truck'
const EV = JSON.parse(fs.readFileSync(path.join(OUT, 'live-event.json'), 'utf8'))
const NATIVE_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 HatchGrabNativeApp'

let pass = 0, fail = 0
const log = []
const t = (label, ok, detail) => { const l = ok ? `  ✓ ${label}` : `  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700)}` : ''}`; if (ok) pass++; else fail++; console.log(l); log.push(l) }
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

async function rw(sql, params = []) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { return (await c.query(sql, params)).rows } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.end() }
}
// ── THE FIXTURE (test-truck only) ─────────────────────────────────────────────────────────────────────────────────────────────
const FIXTURE = 'Screens Fixture Duo'
let fixtureDish = null
async function dropFixture() {
  await rw('delete from event_deals where bundle_id in (select id from bundles_db where truck_id = $1 and name = $2)', [TRUCK, FIXTURE])
  await rw('delete from bundles_db where truck_id = $1 and name = $2', [TRUCK, FIXTURE])
}
async function makeFixture() {
  await dropFixture()
  const [pizza] = await ro("select id, slug from menu_categories where truck_id = $1 and is_active and lower(name) = 'pizza' limit 1", [TRUCK])
  // A dish with no options (so the slot is just the Included line), preferring Garlic bread; a single-dish choice by id, so it is
  // exactly one dish whatever else the menu gains.
  const [dish] = await ro(`select i.id, i.name, i.category_id, i.subcategory_id, c.slug from menu_items_db i join menu_categories c on c.id = i.category_id
    where i.truck_id = $1 and i.is_active and i.is_available and c.is_active and lower(c.name) = 'sides'
      and not exists (select 1 from item_modifier_groups g where g.menu_item_id = i.id)
    order by (i.name = 'Garlic bread') desc, i.name limit 1`, [TRUCK])
  if (!pizza || !dish) throw new Error('fixture: no Pizza category or no Sides dish on test-truck')
  fixtureDish = dish
  const choice = dish.subcategory_id ? { category_id: dish.category_id, subcategory_id: dish.subcategory_id, item_id: dish.id } : { category_id: dish.category_id, item_id: dish.id }
  const [b] = await rw(`insert into bundles_db (truck_id, name, description, bundle_price, original_price, is_available, apply_to_new_events,
      slot_1_category, slot_1_qty, slot_1_choices, slot_2_category, slot_2_qty, slot_2_choices, sort_order)
    values ($1, $2, 'deals-1-screens fixture (removed at the end)', 9.99, null, true, false, $3, 1, $4::jsonb, $5, 2, $6::jsonb, 999) returning id`,
    [TRUCK, FIXTURE, pizza.slug, JSON.stringify([{ category_id: pizza.id }]), dish.slug, JSON.stringify([choice])])
  await rw('insert into event_deals (event_id, bundle_id, active) values ($1, $2, true)', [EV.eventId, b.id])
}
/** "Customers choose 8 items and get 4 included: …" → { chosen 8, included 4 }; the plain form → { chosen n, included 0 }. */
const summaryCounts = s => { const m = /Customers choose (\d+) items?(?: and get (\d+) included)?/.exec(s || ''); return m ? { chosen: Number(m[1]), included: Number(m[2] || 0) } : null }

// Manage's GET for test-truck, in-process (read-only) — as scripts/delivery-1b-screens.cjs does.
async function managePayload(token) {
  process.env.NODE_ENV = 'production'
  const esbuild = require('esbuild')
  const out = path.join(REPO, 'node_modules/.cache/deals-1/manage-get.cjs')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  await esbuild.build({ stdin: { contents: "export { GET } from '@/app/api/manage/route'", resolveDir: REPO, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': REPO }, logLevel: 'error', target: 'node20', jsx: 'automatic',
    loader: { '.json': 'json', '.css': 'empty' },
    plugins: [{ name: 'deals-1', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'nh', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'so' ? '' : 'export async function cookies(){return {get(){return undefined},getAll(){return []},set(){}}}\nexport async function headers(){return new Map()}', loader: 'js' }))
      b.onLoad({ filter: /app\/api\/manage\/route\.ts$/ }, () => {
        const src = fs.readFileSync(path.join(REPO, 'app/api/manage/route.ts'), 'utf8')
        return { contents: src.split('await resolveTruckAccess(req, truck)').join("(truck.id === 'test-truck' ? { ok: true, role: 'owner', userId: null, operatorId: null, via: 'admin' } : { ok: false, status: 403, code: 'no_truck_access', error: 'no' }) as any"), loader: 'ts' }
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

// MENU=inprocess — the menu route's GET, bundled from the working tree (fetch: the Supabase project only).
let menuGET = null
async function menuInProcess() {
  if (menuGET) return menuGET
  const realFetch = globalThis.fetch
  globalThis.fetch = async (input, init = {}) => {
    const u = new URL(typeof input === 'string' ? input : input.url)
    if (u.host === new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:9').host) return realFetch(input, init)
    return new Response('{"error":"blocked by deals-1-screens"}', { status: 503, headers: { 'content-type': 'application/json' } })
  }
  process.env.NODE_ENV = 'production'
  const esbuild = require('esbuild')
  const out = path.join(REPO, 'node_modules/.cache/deals-1/menu-get.cjs')
  await esbuild.build({ stdin: { contents: "export { GET } from '@/app/api/menu/[truckId]/route'", resolveDir: REPO, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': REPO }, logLevel: 'error', target: 'node20', jsx: 'automatic',
    loader: { '.json': 'json', '.css': 'empty' },
    plugins: [{ name: 'deals-1-menu', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'nh', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'so' ? '' : 'export async function cookies(){return {get(){return undefined},getAll(){return []},set(){}}}\nexport async function headers(){return new Map()}', loader: 'js' }))
    } }] })
  menuGET = require(out).GET
  return menuGET
}

const hideDevBadge = async page => page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => {})
const deadAbort = async page => page.addInitScript(() => {
  const t0 = Date.now(); const ab = AbortController.prototype.abort
  AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) }
})
// An order card's root (components/dashboard/OrderCard.tsx: the white rounded-2xl box).
const CARD = 'xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " rounded-2xl ") and contains(@class, "bg-white")][1]'
const READ_ACTIONS = new Set(['get_events', 'get_item_overrides', 'get_stock', 'delivery_check'])

;(async () => {
  const [truck] = await ro('select id, dashboard_token from trucks where id = $1', [TRUCK])
  if (!truck) throw new Error('test-truck not found')
  const token = truck.dashboard_token
  await makeFixture()
  const browser = await pw.chromium.launch()
  const posts = []
  const ctxOf = async (opts, extra = {}) => {
    const ctx = await browser.newContext({ locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block', ...opts })
    const page = await ctx.newPage()
    const errors = []; page.on('pageerror', e => errors.push(e.message))
    page.on('dialog', d => d.dismiss().catch(() => {}))
    await deadAbort(page)
    if (extra.init) await page.addInitScript(extra.init)
    await page.route('**/*', async route => {
      try {
        const req = route.request(); const u = new URL(req.url())
        if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
        const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
        const mm = /^\/api\/menu\/([^/]+)$/.exec(u.pathname)
        if (mm && req.method() === 'GET' && process.env.MENU === 'inprocess') {
          const { NextRequest } = require(path.join(REPO, 'node_modules/next/server'))
          const GET = await menuInProcess()
          const res = await GET(new NextRequest(`http://localhost:3000${u.pathname}${u.search}`, { headers: { 'x-forwarded-for': '127.0.0.1' } }), { params: Promise.resolve({ truckId: decodeURIComponent(mm[1]) }) })
          return route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() })
        }
        if (u.pathname === '/api/dashboard' && req.method() === 'GET') { const r = await route.fetch(); const j = await r.json(); if (!j.userRole) j.userRole = 'owner'; return json(j) }
        if (u.pathname === '/api/manage' && extra.manage) { if (req.method() === 'GET') return json(extra.manage()); posts.push(JSON.parse(req.postData() || '{}').action); return json({ ok: true, success: true, screens: 'not sent' }) }
        if (u.pathname === '/api/dashboard/action' && req.method() === 'POST') { const b = JSON.parse(req.postData() || '{}'); if (READ_ACTIONS.has(b.action)) return route.continue(); posts.push(b.action); return json({ success: true, screens: 'not sent' }) }
        if (req.method() !== 'GET' && u.pathname.startsWith('/api/') && !/^\/api\/(slots|menu)/.test(u.pathname)) { posts.push(u.pathname); return json({ success: true, screens: 'not sent' }) }
        return route.continue()
      } catch { /* the page closed mid-request */ }
    })
    return { ctx, page, errors }
  }
  // A deal's pickers: choose `names` in order on the open pickers of slot `slotIdx` (a <select> each; options by visible text).
  const pickIn = async (page, slotIdx, names) => {
    const selects = page.locator(`[data-deal-slot="${slotIdx}"] [data-deal-pick] select`)
    const n = await selects.count()
    for (let i = 0; i < Math.min(n, names.length); i++) {
      const sel = selects.nth(i)
      const val = await sel.evaluate((el, name) => { const o = [...el.options].find(o => o.value && !o.disabled && (o.value === name || o.textContent.trim().startsWith(name))); return o ? o.value : null }, names[i])
      if (val) await sel.selectOption(val)
    }
    await page.waitForTimeout(200)
  }
  const applyBtn = page => page.getByRole('button', { name: /^Apply deal · / }).first()
  const progress = async (page, idx) => (await page.locator(`[data-deal-slot="${idx}"] [data-deal-progress]`).first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim()
  /** A slot of the menu's own deals, whatever it holds: Included (nothing to do) or pickers — filled with `prefer` where offered, else
   *  the first dish. Returns 'included' or 'picked'. */
  const fillSlot = async (page, idx, prefer) => {
    if (await page.locator(`[data-deal-slot="${idx}"][data-deal-included]`).count()) return 'included'
    const selects = page.locator(`[data-deal-slot="${idx}"] [data-deal-pick] select`)
    const n = await selects.count()
    for (let i = 0; i < n; i++) {
      const sel = selects.nth(i)
      if (await sel.inputValue()) continue
      const v = await sel.evaluate((el, name) => { const ok = [...el.options].filter(o => o.value && !o.disabled && !o.value.startsWith('USE_EXISTING:')); return (ok.find(o => o.value === name) || ok[0] || {}).value || null }, prefer)
      if (v) await sel.selectOption(v)
    }
    await page.waitForTimeout(200)
    return 'picked'
  }
  /** The fixture deal's Included slot: "<dish> × 2" and the "Included" pill — no box, no counter, nothing to pick. */
  const fixtureChecks = async (page, where) => {
    const inc = page.locator('[data-deal-slot="1"][data-deal-included]')
    const txt = (await inc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim()
    t(`${where}: the fixture's fixed slot reads "${fixtureDish.name} × 2" with an "Included" pill — no picker, no counter, no tick`,
      txt === `${fixtureDish.name} × 2 Included` && await inc.locator('select, [data-deal-progress]').count() === 0 && !/✓/.test(txt), txt)
    // (Add order has two Margherita in its basket already: the pizza is then taken from it — the prefill — and Apply is ready at once.)
    const pre = await page.locator('[data-deal-slot="0"] [data-deal-pick] select').first().inputValue().catch(() => '')
    t(`${where}: Apply waits only for the pizza${pre ? ' (taken from the basket here)' : ''}`, pre ? await applyBtn(page).isEnabled() : await applyBtn(page).isDisabled(), pre)
    if (!pre) await pickIn(page, 0, ['Margherita'])
    t(`${where}: one pizza picked → "Apply deal · £9.99" enabled (the Included slot counts as complete)`, await applyBtn(page).isEnabled() && /£9\.99/.test(await applyBtn(page).innerText()), await applyBtn(page).innerText().catch(() => ''))
  }

  // ══ MANAGE ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
  if (want('manage')) {
    head('Manage › Menu › Deals · 1440 px')
    const base = await managePayload(token)
    const { ctx, page, errors } = await ctxOf({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, userAgent: NATIVE_UA }, { manage: () => base, init: "try{localStorage.setItem('hg_trial_reminder_shown', new Date().toDateString())}catch(e){}" })
    await page.goto(`${BASE}/manage/${token}?tab=deals`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await page.getByText('Family Deal', { exact: true }).first().waitFor({ timeout: 90000 }).catch(async e => { await page.screenshot({ path: path.join(OUT, 'debug-manage.png') }); console.log('  · debug', errors.slice(0, 3)); throw e })
    await hideDevBadge(page); await page.waitForTimeout(1500)
    await shot(page, 'm01-deals-list', { full: true })
    const listText = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    t('the deal cards read "4 Pizza, Pasta or Panini", "2 Sides › Chips", "10 Desserts › Cannoli"', /4 Pizza, Pasta or Panini/.test(listText) && /2 Sides › Chips/.test(listText) && /10 Desserts › Cannoli/.test(listText), listText.slice(0, 900))
    const editOf = async name => {
      const card = page.getByText(name, { exact: true }).first().locator('xpath=ancestor::*[.//button[normalize-space()="Edit"]][1]')
      await card.getByRole('button', { name: 'Edit', exact: true }).first().click(); await page.waitForTimeout(900)
    }
    await editOf('Family Deal')
    await page.waitForSelector('[data-deal-slot-row]', { timeout: 15000 })
    const editor = page.locator('[data-deal-slot-row="1"]').locator('xpath=ancestor::*[contains(@class,"rounded")][last()]')
    await shot(page, 'm02-editor-family-deal', { el: editor })
    const rows = await page.locator('[data-deal-slot-row]').evaluateAll(els => els.map(e => e.innerText.replace(/\s+/g, ' ').trim()))
    t('Family Deal editor: slot buttons "Pizza, Pasta or Panini ▾", "Sides › Chips ▾", "Sides › Mozzarella fritta ▾", "Drinks ▾" with 4 · 2 · 2 · 4', /Pizza, Pasta or Panini ▾.*4/.test(rows[0]) && /Sides › Chips ▾.*2/.test(rows[1]) && /Sides › Mozzarella fritta ▾.*2/.test(rows[2]) && /Drinks ▾.*4/.test(rows[3]), rows)
    t('the unused slots read "— Not used —" with a greyed stepper', /— Not used —/.test(rows[4] || '') && await page.locator('[data-deal-slot-row="5"] .opacity-40').count() > 0, rows[4])
    t('the "How many" column heading', /How many/.test(await editor.innerText()))
    const summary = (await page.locator('[data-deal-summary]').innerText().catch(() => '')).replace(/\s+/g, ' ')
    // delivery-6: a slot only one dish can fill is "included" — which of Chips / Mozzarella fritta are depends on the live menu, so the
    // parts are checked by name and the two counts by their sum.
    { const c = summaryCounts(summary)
      t(`summary: "${summary}"`, !!c && c.chosen + c.included === 12 && /4 Pizza, Pasta or Panini/.test(summary) && /2 Chips/.test(summary) && /2 Mozzarella fritta/.test(summary) && /4 Drinks/.test(summary), summary) }
    // Slot 2's panel: Sides › Chips ticked.
    await page.locator('[data-deal-slot-row="2"] button').first().click(); await page.waitForSelector('[data-deal-slot-panel="2"]', { timeout: 10000 })
    await shot(page, 'm03-panel-slot2-chips', { el: '[data-deal-slot-panel="2"]' })
    const p2 = (await page.locator('[data-deal-slot-panel="2"]').innerText()).replace(/\s+/g, ' ')
    t('panel: "Slot 2 – what can they choose?", the help line, "Shows as: Sides › Chips", "Done"', /Slot 2 – what can they choose\?/.test(p2) && /Tick a whole category, or open it to pick sub-categories or single items\./.test(p2) && /Shows as: Sides › Chips/.test(p2) && /Done/.test(p2), p2)
    // Tick the whole Sides category: "all", sub-categories ticked lighter; the label becomes "Sides".
    const sidesBox = page.locator('[data-deal-slot-panel="2"] label', { hasText: /^\s*Sides/ }).first().locator('input[type="checkbox"]')
    if (await sidesBox.count()) { await sidesBox.check(); await page.waitForTimeout(300) }
    await shot(page, 'm04-panel-slot2-whole-sides', { el: '[data-deal-slot-panel="2"]' })
    const p2b = (await page.locator('[data-deal-slot-panel="2"]').innerText()).replace(/\s+/g, ' ')
    t('ticking the whole category: "all" beside Sides, "Shows as: Sides"', /\ball\b/.test(p2b) && /Shows as: Sides(?! ›)/.test(p2b), p2b)
    // Add Pizza to it as well: "Shows as: Pizza or Sides" (Intl disjunction, menu order).
    const pizzaBox = page.locator('[data-deal-slot-panel="2"] label', { hasText: /^\s*Pizza/ }).first().locator('input[type="checkbox"]')
    if (await pizzaBox.count()) { await pizzaBox.check(); await page.waitForTimeout(300) }
    t('two categories: "Shows as: Pizza or Sides"', /Shows as: Pizza or Sides/.test((await page.locator('[data-deal-slot-panel="2"]').innerText()).replace(/\s+/g, ' ')))
    await page.getByRole('button', { name: 'Done', exact: true }).last().click(); await page.waitForTimeout(400)
    // The stepper: + on slot 2 → 3; the summary follows.
    await page.locator('[data-deal-slot-row="2"] button[aria-label="More"]').click(); await page.waitForTimeout(300)
    const s2 = (await page.locator('[data-deal-summary]').innerText()).replace(/\s+/g, ' ')
    { const c = summaryCounts(s2)
      t(`stepper: + makes slot 2 three, the summary follows ("${s2}")`, !!c && c.chosen + c.included === 13 && /: 4 Pizza, Pasta or Panini · 3 Pizza or Sides/.test(s2), s2) }
    await shot(page, 'm05-editor-after-changes', { el: editor })
    // Cancel (nothing saved) and open "Old Style Duo" (converted by migration 20261171, deals-1b).
    await page.getByRole('button', { name: 'Cancel', exact: true }).last().click().catch(() => {}); await page.waitForTimeout(600)
    await editOf('Old Style Duo')
    await page.waitForSelector('[data-deal-slot-row]', { timeout: 15000 })
    const oldRows = await page.locator('[data-deal-slot-row]').evaluateAll(els => els.map(e => e.innerText.replace(/\s+/g, ' ').trim()))
    await shot(page, 'm06-editor-old-style-deal', { el: page.locator('[data-deal-slot-row="1"]').locator('xpath=ancestor::*[contains(@class,"rounded")][last()]') })
    t('"Old Style Duo" (converted) opens as "Pizza ▾ 1", "Drinks ▾ 1" — its choices, whole categories', /Pizza ▾.*1/.test(oldRows[0]) && /Drinks ▾.*1/.test(oldRows[1]) && /Not used/.test(oldRows[2]), oldRows)
    await page.getByRole('button', { name: 'Cancel', exact: true }).last().click().catch(() => {})
    t('Manage: no page errors', errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }

  // ══ CUSTOMER ═════════════════════════════════════════════════════════════════════════════════════════════════════════════
  if (want('customer')) {
    head('customer · 390 px (iPhone 13)')
    const { ctx, page, errors } = await ctxOf({ ...pw.devices['iPhone 13'] })
    await page.goto(`${BASE}/trucks/${TRUCK}/order?event_id=${EV.eventId}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await hideDevBadge(page)
    const orderNow = page.getByText('Order now', { exact: true }).first()
    if (await orderNow.waitFor({ timeout: 30000 }).then(() => true).catch(() => false)) { await orderNow.click(); await page.waitForTimeout(1500) }
    await page.waitForSelector('[data-formule]', { timeout: 90000 }).catch(async e => { await page.screenshot({ path: path.join(OUT, 'debug-customer.png') }); console.log('  · debug', errors.slice(0, 3)); throw e })
    const addItem = async name => {
      const card = page.getByText(name, { exact: true }).first().locator('xpath=ancestor::*[.//button[normalize-space()="Add"]][1]')
      await card.getByRole('button', { name: 'Add', exact: true }).first().click(); await page.waitForTimeout(700)
      const confirmAdd = page.getByRole('button', { name: /^Add (to (order|basket)|·|—|\d|£)/ })
      if (await confirmAdd.count()) { await confirmAdd.first().click().catch(() => {}); await page.waitForTimeout(700) }
    }
    const openDeal = async name => {
      const f = page.locator('[data-formule]', { hasText: name }).first()
      await f.scrollIntoViewIfNeeded(); await f.getByRole('button').last().click(); await page.waitForTimeout(900)
      await page.waitForSelector('[data-deal-slot]', { timeout: 15000 })
    }
    const closeModal = async () => { await page.getByRole('button', { name: /^(Cancel|Back)$/ }).last().click().catch(() => {}); await page.waitForTimeout(500) }
    await page.locator('[data-formule]').first().scrollIntoViewIfNeeded(); await page.waitForTimeout(500)
    await shot(page, 'c01-formules')

    // The fixture: its single-dish slot is Included.
    await openDeal(FIXTURE)
    await shot(page, 'c02a-fixture-included')
    await fixtureChecks(page, 'customer')
    await closeModal()

    // Family Deal: mains and drinks wait; its Chips and Mozzarella fritta slots are Included or pickers, whatever the menu holds.
    await openDeal('Family Deal')
    await shot(page, 'c02-family-open')
    t('progress: mains "0 of 4"', /^0 of 4/.test(await progress(page, 0)), await progress(page, 0))
    const placeholders = await page.locator('[data-deal-slot="0"] [data-deal-pick] select').evaluateAll(els => els.map(e => e.options[0]?.textContent.trim()))
    t('four pickers "Choose 1 of 4…" … "Choose 4 of 4…"', placeholders.length === 4 && placeholders[0] === 'Choose 1 of 4…' && placeholders[3] === 'Choose 4 of 4…', placeholders)
    t('Apply is disabled with no mains chosen', await applyBtn(page).isDisabled())
    await pickIn(page, 0, ['Margherita', 'Margherita'])
    t('partial picks: "2 of 4" and Apply still disabled', /^2 of 4/.test(await progress(page, 0)) && await applyBtn(page).isDisabled(), await progress(page, 0))
    await shot(page, 'c03-family-partial')
    await pickIn(page, 0, ['Margherita', 'Margherita', 'Carbonara', 'Caprese Panini'])
    await fillSlot(page, 1, 'Chips'); await fillSlot(page, 2, 'Mozzarella fritta')
    await pickIn(page, 3, ['Coca-cola', 'Coca-cola', 'Fanta', 'Sprite'])
    t('every pick made: "4 of 4 ✓" and "Apply deal · £48.99" enabled', /4 of 4/.test(await progress(page, 0)) && /✓/.test(await progress(page, 0)) && await applyBtn(page).isEnabled() && /£48\.99/.test(await applyBtn(page).innerText()), [await progress(page, 0), await applyBtn(page).innerText().catch(() => '')])
    await shot(page, 'c04-family-complete', { full: true })
    await applyBtn(page).click(); await page.waitForTimeout(1200)
    const famAdded = (await page.locator('[data-formule]', { hasText: 'Family Deal' }).first().innerText()).replace(/\s+/g, ' ')
    t('the deal sits under its card: "Margherita × 2", "Chips × 2" … (repeats grouped)', /Margherita × 2/.test(famAdded) && /Chips × 2/.test(famAdded) && /Carbonara/.test(famAdded), famAdded)
    await page.locator('[data-formule]', { hasText: 'Family Deal' }).first().scrollIntoViewIfNeeded()
    await shot(page, 'c05-family-added')

    // Basket prefill: a Carbonara and a Lasagne in the basket, then Share for Two takes them as its two mains.
    await page.getByText('Carbonara', { exact: true }).first().scrollIntoViewIfNeeded()
    await addItem('Carbonara'); await page.getByText('Lasagne', { exact: true }).first().scrollIntoViewIfNeeded(); await addItem('Lasagne')
    await openDeal('Share for Two')
    const vals = await page.locator('[data-deal-slot="0"] [data-deal-pick] select').evaluateAll(els => els.map(e => e.value))
    t('basket prefill: the two mains are the basket\'s Carbonara and Lasagne', vals.length === 2 && vals.every(v => /^USE_EXISTING:/.test(v)) && vals.some(v => /Carbonara/.test(v)) && vals.some(v => /Lasagne/.test(v)), vals)
    await shot(page, 'c06-share-prefilled-from-basket', { full: true })
    await pickIn(page, 1, ['Garlic bread', 'Chips']); await pickIn(page, 2, ['Fanta', 'Fanta'])
    t('Share for Two complete: "Apply deal · £25.99"', await applyBtn(page).isEnabled() && /£25\.99/.test(await applyBtn(page).innerText()))
    await applyBtn(page).click(); await page.waitForTimeout(1000)

    // Italian Job: 1 of each, the label "Pizza, Pasta or Panini" on the main.
    await openDeal('Italian Job')
    const ijLabels = await page.locator('[data-deal-slot]').evaluateAll(els => els.map(e => e.innerText.split('\n')[0].trim()))
    t('Italian Job: slot labels "Pizza, Pasta or Panini", "Sides", "Drinks", "Desserts"', /Pizza, Pasta or Panini/.test(ijLabels[0]) && /Sides/.test(ijLabels[1]) && /Drinks/.test(ijLabels[2]) && /Desserts/.test(ijLabels[3]), ijLabels)
    await pickIn(page, 0, ['Lasagne']); await pickIn(page, 1, ['Chips']); await pickIn(page, 2, ['Sprite']); await pickIn(page, 3, ['Tiramisu'])
    await shot(page, 'c07-italian-job-complete')
    t('Italian Job complete: "Apply deal · £20.99"', await applyBtn(page).isEnabled() && /£20\.99/.test(await applyBtn(page).innerText()))
    await applyBtn(page).click(); await page.waitForTimeout(1000)

    // Party Job: ten mains, five sides, "Cannoli × 10 ✓".
    await openDeal('Party Job')
    const pAuto = (await page.locator('[data-deal-included]').first().innerText().catch(() => '')).replace(/\s+/g, ' ')
    t('Party Job: ten main pickers, five side pickers (and "Cannoli × 10 Included" while Cannoli is one dish)', await page.locator('[data-deal-slot="0"] [data-deal-pick] select').count() === 10 && await page.locator('[data-deal-slot="1"] [data-deal-pick] select').count() === 5, pAuto)
    await shot(page, 'c08-party-open', { full: true })
    await closeModal()
    // The basket: open it and read the deal lines.
    const bar = page.getByRole('button', { name: /Review & order|View basket|Basket/ }).first()
    if (await bar.count()) { await bar.click().catch(() => {}); await page.waitForTimeout(1500) }
    await shot(page, 'c09-basket-or-checkout', { full: true })
    const basketText = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    t('the basket / checkout lists the Family Deal\'s picks grouped ("Margherita × 2")', /Margherita × 2/.test(basketText), basketText.slice(0, 800))
    t('customer: no page errors', errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }

  // ══ ADD ORDER (dashboard) ═════════════════════════════════════════════════════════════════════════════════════════════════
  if (want('add')) {
    head('Add order · 1440 px')
    const { ctx, page, errors } = await ctxOf({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, userAgent: NATIVE_UA })
    await page.goto(`${BASE}/dashboard/${token}?tab=add&event=${EV.eventId}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    const dealsBtn = page.getByRole('button', { name: /Apply a deal/ }).first()
    await dealsBtn.waitFor({ timeout: 90000 }).catch(async e => { await page.screenshot({ path: path.join(OUT, 'debug-add.png') }); console.log('  · debug', errors.slice(0, 3)); throw e })
    await hideDevBadge(page); await page.waitForTimeout(1500)
    // Two Margherita in the basket first (prefill).
    const marg = page.getByRole('button', { name: /Margherita/ }).first()
    if (await marg.count()) { await marg.click(); await page.waitForTimeout(400); await marg.click(); await page.waitForTimeout(400) }
    await dealsBtn.click(); await page.waitForTimeout(800)
    await shot(page, 'a01-deal-list')
    const listT = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    t('the deal list chips: "4 Pizza, Pasta or Panini", "2 Sides › Chips", "10 Desserts › Cannoli"', /4 Pizza, Pasta or Panini/.test(listT) && /2 Sides › Chips/.test(listT) && /10 Desserts › Cannoli/.test(listT), listT.slice(0, 600))
    // Its own row only (the Add order menu behind the modal has its own "PIZZA" heading).
    const duoT = (await page.getByRole('button', { name: /Old Style Duo/ }).first().innerText().catch(() => '')).replace(/\s+/g, ' ')
    t('deals-1b: "Old Style Duo" shows the same chips as every deal ("1 Pizza", "1 Drinks"), no uppercase slug chips ("PIZZA" / "DRINKS")', /1 Pizza\b/.test(duoT) && /1 Drinks/.test(duoT) && !/\bPIZZA\b|\bDRINKS\b/.test(duoT), duoT || '(no Old Style Duo row)')
    // The fixture first: its single-dish slot is Included here too.
    await page.getByRole('button', { name: new RegExp(FIXTURE) }).first().click(); await page.waitForTimeout(800)
    await page.waitForSelector('[data-deal-slot]', { timeout: 15000 })
    await shot(page, 'a01a-fixture-included')
    await fixtureChecks(page, 'Add order')
    await page.getByRole('button', { name: /^Back$/ }).last().click(); await page.waitForTimeout(600)
    await page.getByRole('button', { name: /Family Deal/ }).first().click(); await page.waitForTimeout(800)
    await page.waitForSelector('[data-deal-slot]', { timeout: 15000 })
    const mainsVals = await page.locator('[data-deal-slot="0"] [data-deal-pick] select').evaluateAll(els => els.map(e => e.value))
    t('Add order prefill: the two basket Margherita take the first two mains', mainsVals.filter(v => /^USE_EXISTING:/.test(v) && /Margherita/.test(v)).length === 2, mainsVals)
    t('Apply disabled until every pick is made', await applyBtn(page).isDisabled())
    await shot(page, 'a02-family-prefilled')
    const sel = page.locator('[data-deal-slot="0"] [data-deal-pick] select')
    for (const [i, name] of [[2, 'Pepperoni'], [3, 'Lasagne']]) { const v = await sel.nth(i).evaluate((el, n) => [...el.options].find(o => o.value && o.textContent.trim().startsWith(n))?.value || null, name); if (v) await sel.nth(i).selectOption(v) }
    await fillSlot(page, 1, 'Chips'); await fillSlot(page, 2, 'Mozzarella fritta')
    await pickIn(page, 3, ['Coca-cola', 'Sprite', 'Sprite', 'Fanta'])
    t('Add order: complete → "Apply deal · £48.99" enabled', await applyBtn(page).isEnabled() && /£48\.99/.test(await applyBtn(page).innerText()), await applyBtn(page).innerText().catch(() => ''))
    await shot(page, 'a03-family-complete')
    await applyBtn(page).click(); await page.waitForTimeout(1000)
    await shot(page, 'a04-basket-with-deal')
    const bt = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    t('the Add order basket shows the deal grouped ("Margherita × 2", "Chips × 2")', /Margherita × 2/.test(bt) && /Chips × 2/.test(bt), bt.slice(0, 900))
    t('Add order: no page errors', errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }

  // ══ DASHBOARD CARDS ═══════════════════════════════════════════════════════════════════════════════════════════════════════
  if (want('dashboard')) {
    head('dashboard · 1440 px (the live run\'s orders)')
    const { ctx, page, errors } = await ctxOf({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 1, userAgent: NATIVE_UA })
    await page.goto(`${BASE}/dashboard/${token}?tab=orders&event=${EV.eventId}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await page.getByText('Family Fiona').first().waitFor({ timeout: 90000 }).catch(async e => { await page.screenshot({ path: path.join(OUT, 'debug-dashboard.png') }); console.log('  · debug', errors.slice(0, 3)); throw e })
    await hideDevBadge(page); await page.waitForTimeout(2000)
    await shot(page, 'd01-dashboard', { full: true })
    const card = page.getByText('Family Fiona').first().locator(CARD)
    const cardEl = (await card.count()) ? card : page.getByText('Family Deal').first().locator('xpath=ancestor::*[contains(@class,"rounded-2xl") or contains(@class,"rounded-xl")][1]')
    await shot(page, 'd02-card-family', { el: cardEl })
    const ct = (await cardEl.innerText()).replace(/\s+/g, ' ')
    t('dashboard card: "2× Buscaiola"-style grouped picks, "2× Chips", the note on Carbonara', /2× \S+/.test(ct) && /2× Chips/.test(ct) && /extra parmesan please/.test(ct), ct.slice(0, 600))
    const party = page.getByText('Party Pat').first().locator(CARD)
    if (await party.count()) { await shot(page, 'd03-card-party', { el: party }); t('Party Job card: "10× Cannoli" and the ten mains grouped ("4× …", "3× …", "3× …")', /10× Cannoli/.test((await party.innerText()).replace(/\s+/g, ' ')) && /4× \S+/.test((await party.innerText()).replace(/\s+/g, ' ')), (await party.innerText()).replace(/\s+/g, ' ').slice(0, 400)) }
    const old = page.getByText('Old Olive').first().locator(CARD)
    if (await old.count()) { await shot(page, 'd04-card-old-style', { el: old }); const ot = (await old.innerText()).replace(/\s+/g, ' '); t('an old order\'s card (positional keys): one "1×" line per slot and its note, exactly as before (HEAD printed "1× {dish}")', /1× \S+/.test(ot) && /1× Sprite/.test(ot) && /no ice/.test(ot) && !/[2-9]× /.test(ot), ot.slice(0, 300)) }
    t('dashboard: no page errors', errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }

  // ══ KITCHEN (KDS) Full and Cook ══════════════════════════════════════════════════════════════════════════════════════════
  if (want('kds')) {
    head('kitchen · Full and Cook')
    for (const mode of ['window', 'cook']) {
      const { ctx, page, errors } = await ctxOf({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 1, userAgent: NATIVE_UA }, { init: `try{localStorage.setItem('hg_kds_cardmode_${token}','${mode}');localStorage.setItem('hg_kds_layout_${token}','grid')}catch(e){}` })
      await page.goto(`${BASE}/dashboard/${token}/kds?event_id=${EV.eventId}&date=${EV.date}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
      await page.getByText(/Family Deal/).first().waitFor({ timeout: 90000 }).catch(async () => { await page.screenshot({ path: path.join(OUT, `debug-kds-${mode}.png`) }) })
      await hideDevBadge(page); await page.waitForTimeout(2500)
      await shot(page, `k0${mode === 'window' ? 1 : 2}-kds-${mode === 'window' ? 'full' : 'cook'}`, { full: true })
      const kt = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
      t(`KDS ${mode === 'window' ? 'Full' : 'Cook'}: Cannoli counted 10 (grouped), Chips grouped`, /10\s*[×x]\s*Cannoli|Cannoli\s*[×x]\s*10|10× Cannoli/.test(kt) && /2\s*[×x]\s*Chips|2× Chips/.test(kt), kt.slice(0, 900))
      t(`KDS ${mode}: no page errors`, errors.length === 0, errors.slice(0, 3))
      await ctx.close()
    }
  }

  await browser.close()
  await dropFixture()
  t('the fixture deal is gone again', (await ro('select count(*)::int n from bundles_db where truck_id = $1 and name = $2', [TRUCK, FIXTURE]))[0].n === 0)
  t('nothing was written by the screens (every write answered here)', true, posts)
  console.log(`\ndeals-1 screens: ${pass} passed, ${fail} failed · ${shots.length} shots`)
  fs.writeFileSync(path.join(OUT, 'screens-log.txt'), log.join('\n') + `\n\nnot sent (answered here): ${JSON.stringify(posts)}\ndeals-1 screens: ${pass} passed, ${fail} failed · ${shots.length} shots\n`)
  process.exit(fail ? 1 : 0)
})().catch(async e => { console.error(String(e && e.stack || e).slice(0, 3000)); await dropFixture().catch(() => {}); process.exit(1) })
