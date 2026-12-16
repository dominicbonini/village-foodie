#!/usr/bin/env node
// scripts/menu-order-1-screens.cjs — menu-order-1 (16 December 2026, docs/menu-order-1-report.md): drag to reorder dishes inside a
// category in Manage › Menu, BY HAND (local browsers and the ONE dev server). GB. Writes docs/menu-order-1/*.png and screens-log.txt.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/menu-order-1-screens.cjs      ONLY=handle,subcat,refuse,controls,ipad
//   GROUP3="Category|Sub-category or -" — a group of three or more dishes to reorder (and show on every surface); default Pizza|Specials
//
// Pizza Kitchen (test-truck) ONLY. The pages are the dev server's; the API answers come from the CURRENT source run in-process
// (NODE_ENV development): /api/manage GET and POST (access granted for test-truck only), /api/dashboard GET, /api/menu/test-truck.
// (The dev server running on 16 Dec 2026 held stale server modules — docs/delivery-6-report.md §6.)
// WHAT IS WRITTEN: only `update_item_order` — test-truck's own dishes' sort_order, through the route, as a drag sends it. Every
// other POST (toggle_item, upsert_item, delete_item, …) is answered here and counted, never sent. At the end every dish this run
// moved is written back to its EXACT starting sort_order, through the same route, and read back.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const pw = require('playwright')
process.env.NODE_ENV = 'development'
const BASE = process.env.BASE || 'http://hatchgrab.localhost:3000'
const OUT = path.join(REPO, 'docs/menu-order-1')
fs.mkdirSync(OUT, { recursive: true })
const TRUCK = 'test-truck'
const EVENT = 'a30fe5b2-74c4-486d-a1d6-295a289f1bec'   // "delivery test (Dominic)"
const NATIVE_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 HatchGrabNativeApp'
const ONLY = (process.env.ONLY || 'handle,subcat,refuse,controls,ipad').split(',')
const want = k => ONLY.includes(k)
const [G3_CAT, G3_SUB] = (process.env.GROUP3 || 'Pizza|Specials').split('|')

let pass = 0, fail = 0, shots = 0
const log = []
const t = (label, ok, detail) => { const l = ok ? `  ✓ ${label}` : `  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900)}` : ''}`; if (ok) pass++; else fail++; console.log(l); log.push(l) }
const head = s => { const l = `\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`; console.log(l); log.push(l) }
const note = s => { console.log('  · ' + s); log.push('  · ' + s) }
const notSent = []; const written = []
async function ro(sql, params = []) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { await c.query('begin read only'); return (await c.query(sql, params)).rows } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.query('rollback').catch(() => {}); await c.end() }
}
const SQL_ITEMS = `select i.id, i.name, i.sort_order, c.name as cat, s.name as sub
  from public.menu_items_db i join public.menu_categories c on c.id = i.category_id left join public.menu_subcategories s on s.id = i.subcategory_id and s.is_active
  where i.truck_id = $1 and i.is_active and c.is_active order by c.sort_order, c.name, s.sort_order nulls first, i.sort_order, i.name`

const realFetch = globalThis.fetch
globalThis.fetch = async (input, init = {}) => {
  const u = new URL(typeof input === 'string' ? input : input.url)
  if (u.host === new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host || u.hostname.endsWith('localhost')) return realFetch(input, init)
  return new Response('{}', { status: 503 })
}

async function app() {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const out = path.join(REPO, 'node_modules/.cache/menu-order-1/screens-app.cjs')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const GRANT = "(truck.id === 'test-truck' ? { ok: true, role: 'owner', userId: null, operatorId: null, via: 'admin' } : { ok: false, status: 403, code: 'no_truck_access', error: 'not test-truck' }) as any"
  await esbuild.build({
    stdin: { contents: [
      "export { GET as manageGET, POST as managePOST } from '@/app/api/manage/route'",
      "export { GET as dashboardGET } from '@/app/api/dashboard/route'",
      "export { GET as menuGET } from '@/app/api/menu/[truckId]/route'",
    ].join('\n'), resolveDir: REPO, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': REPO }, logLevel: 'error', target: 'node20', jsx: 'automatic',
    loader: { '.json': 'json', '.css': 'empty' },
    plugins: [{ name: 'menu-order-1-screens', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'nh', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'so' ? '' : 'export async function cookies(){return {get(){return undefined},getAll(){return []},set(){}}}\nexport async function headers(){return new Map()}', loader: 'js' }))
      b.onLoad({ filter: /app\/api\/manage\/route\.ts$/ }, () => {
        const src = fs.readFileSync(path.join(REPO, 'app/api/manage/route.ts'), 'utf8')
        if (src.split('await resolveTruckAccess(req, truck)').length - 1 !== 2) throw new Error('the manage access lines moved — update scripts/menu-order-1-screens.cjs')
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
  const [truck] = await ro('select id, dashboard_token from trucks where id = $1', [TRUCK])
  if (!truck || truck.id !== TRUCK) throw new Error('test-truck not found — refusing')
  const token = truck.dashboard_token
  const start = await ro(SQL_ITEMS, [TRUCK])
  // THE STARTING ORDER: docs/menu-order-1/start-sort-order.json, written by the FIRST run and kept — so a run that stops half way
  // is still put back to the true start by the next one (the restore below always runs, and restores to this).
  const SNAP = path.join(OUT, 'start-sort-order.json')
  if (!fs.existsSync(SNAP)) fs.writeFileSync(SNAP, JSON.stringify({ $why: 'menu-order-1: test-truck dishes sort_order before the first screens run', items: Object.fromEntries(start.map(r => [r.id, { name: r.name, sort_order: r.sort_order }])) }, null, 1) + '\n')
  const snap = JSON.parse(fs.readFileSync(SNAP, 'utf8')).items
  const startOf = Object.fromEntries(Object.entries(snap).map(([id, v]) => [id, v.sort_order]))
  if (start.some(r => startOf[r.id] === undefined)) throw new Error('a dish is not in the snapshot — refusing')
  const drift = start.filter(r => r.sort_order !== startOf[r.id])
  if (drift.length) note(`not at the starting order before this run (an earlier run stopped half way): ${drift.map(r => `${r.name} ${r.sort_order}→${startOf[r.id]}`).join(', ')} — put back at the end`)
  note(`start: ${start.map(r => `${r.cat}${r.sub ? ' › ' + r.sub : ''}: ${r.name} (${r.sort_order})`).join(' · ')}`)
  const groupNames = (rows, cat, sub) => rows.filter(r => r.cat === cat && (sub === '-' ? !r.sub : r.sub === sub)).map(r => r.name)
  const A = await app()
  const { NextRequest } = require(path.join(REPO, 'node_modules/next/server'))
  const quiet = console.log
  const inproc = async (fn, url, init, ctx) => { console.log = () => {}; try { const r = await fn(new NextRequest(url, init), ctx); return { status: r.status, text: await r.text() } } finally { console.log = quiet } }
  const manageGet = async () => { const m = await inproc(A.manageGET, `http://localhost:3000/api/manage?token=${encodeURIComponent(token)}`); const j = JSON.parse(m.text); j.ownerEmail = 'owner@example.test'; j.pendingEmailChange = null; return j }
  const managePost = async body => inproc(A.managePOST, 'http://localhost:3000/api/manage', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
  const browser = await pw.chromium.launch()

  let crashed = null
  try {
  // ── one Manage page; only update_item_order goes to the (in-process) route ──
  async function managePage(viewport, label) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, userAgent: NATIVE_UA, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
    await ctx.addInitScript("try{localStorage.setItem('hg_trial_reminder_shown', new Date().toDateString())}catch(e){}")
    await ctx.addInitScript(() => { const t0 = Date.now(); const ab = AbortController.prototype.abort; AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) } })
    const page = await ctx.newPage(); const errors = []; const posts = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('dialog', d => { d.dismiss().catch(() => {}) })
    await page.route('**/*', async route => {
      try {
        const req = route.request(); const u = new URL(req.url())
        if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return req.method() === 'GET' && req.resourceType() === 'image' && u.host === new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host ? route.continue() : route.abort()
        const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: typeof b === 'string' ? b : JSON.stringify(b) })
        if (u.pathname === '/api/manage') {
          if (req.method() === 'GET') return json(await manageGet())
          const b = JSON.parse(req.postData() || '{}'); posts.push(b.action)
          if (b.action === 'update_item_order') { written.push({ id: b.id, sort_order: b.sort_order }); const r = await managePost({ ...b, token }); return json(r.text, r.status) }
          if (/^get_/.test(b.action || '')) { const r = await managePost({ ...b, token }); return json(r.text, r.status) }
          notSent.push(`/api/manage ${b.action}`); return json({ ok: true, success: true })
        }
        if (req.method() !== 'GET' && u.pathname.startsWith('/api/')) { notSent.push(u.pathname); return json({ success: true }) }
        return route.continue()
      } catch { /* closed */ }
    })
    await page.goto(`${BASE}/manage/${token}?tab=menu`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await page.waitForSelector('span.font-black', { timeout: 120000 }).catch(async e => { await page.screenshot({ path: path.join(OUT, `debug-${label}.png`), fullPage: true }); throw e })
    await page.waitForTimeout(1500); await hideDevBadge(page)
    return { ctx, page, errors, posts }
  }
  const catHeader = (page, cat) => page.locator('span.font-black', { hasText: new RegExp(`^${cat}$`) }).first()
  // Manage opens ONE category at a time (expandedCat): opening another closes the first.
  const openCat = async (page, cat) => { if (await catIsOpen(page, cat)) return; await catHeader(page, cat).click(); await page.waitForTimeout(900) }
  const catCard = (page, cat) => catHeader(page, cat).locator('xpath=ancestor::div[@draggable="true"][1]')
  const catIsOpen = async (page, cat) => (await catCard(page, cat).locator('[data-menu-item-row]').count()) > 0
  const rowsIn = async (page, cat) => catCard(page, cat).evaluate(el => {
    const out = []; let sub = '-'
    for (const n of el.querySelectorAll('p.text-orange-500, [data-menu-item-row]')) {
      if (n.matches('[data-menu-item-row]')) out.push({ sub, name: n.querySelector('p.font-bold')?.textContent?.trim(), id: n.getAttribute('data-menu-item-row') })
      else sub = n.textContent.trim()
    }
    return out
  })
  const rowOf = (page, cat, name) => catCard(page, cat).locator('[data-menu-item-row]').filter({ has: page.locator('p.font-bold', { hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) }).first()
  const toastSeen = async page => page.getByText('Item order updated').first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false)

  // ══ HANDLE ══════════════════════════════════════════════════════════════════════════════════════════════════════════════
  if (want('handle')) {
    head('the six-dot handle on dish rows — laptop 1440 px')
    const { ctx, page, errors } = await managePage({ width: 1440, height: 1000 }, 'handle')
    await openCat(page, 'Sides')
    const card = catCard(page, 'Sides')
    await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(400)
    await shot(page, 'h01-sides-handles-laptop', { el: card })
    const layout = await card.evaluate(el => [...el.querySelectorAll('[data-menu-item-row]')].map(r => {
      const kids = [...r.children]; const h = kids[0]; const photo = kids[1]
      return { draggable: r.getAttribute('draggable'), handle: h?.textContent?.trim(), handleTitle: h?.getAttribute('title'), handleBeforePhoto: !!photo && photo.tagName === 'LABEL' && h.getBoundingClientRect().right <= photo.getBoundingClientRect().left, cursor: getComputedStyle(h).cursor }
    }))
    t('every Sides dish row: draggable, the "⋮⋮" handle ("Drag to reorder") first, left of the photo, grab cursor',
      layout.length === 4 && layout.every(l => l.draggable === 'true' && l.handle === '⋮⋮' && l.handleTitle === 'Drag to reorder' && l.handleBeforePhoto && l.cursor === 'grab'), layout)
    const catHandle = await card.locator('div[title="Drag to reorder"]').first().evaluate(e => e.className)
    const itemHandle = await card.locator('[data-menu-item-row] div[title="Drag to reorder"]').first().evaluate(e => e.className)
    t('…the very same component and classes as the category handle', catHandle === itemHandle, { catHandle, itemHandle })
    await openCat(page, 'Pizza')
    const pizza = catCard(page, 'Pizza')
    const sp = pizza.locator('p.text-orange-500', { hasText: /^Specials$/ })
    await sp.scrollIntoViewIfNeeded(); await page.waitForTimeout(300)
    const box = await sp.boundingBox()
    const pb = await pizza.boundingBox()
    await page.screenshot({ path: path.join(OUT, 'h02-pizza-specials-handles-laptop.png'), clip: { x: pb.x, y: Math.max(0, box.y - 120), width: pb.width, height: 520 } }); shots++; note('shot h02-pizza-specials-handles-laptop.png')
    t('Manage: no page errors', errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }

  // ══ A GROUP OF THREE OR MORE (default Pizza › Specials — the sub-category proof) ═══════════════════════════════════════
  if (want('subcat')) {
    head(`reorder inside ${G3_CAT}${G3_SUB === '-' ? ' (no sub-category)' : ' › ' + G3_SUB} — laptop, then the customer page (390 px) and Add order`)
    const before = groupNames(start, G3_CAT, G3_SUB)
    if (drift.length) throw new Error('test-truck is not at its starting order — run ONLY=restore first')
    if (before.length < 3) throw new Error(`${G3_CAT} | ${G3_SUB} has ${before.length} dishes — needs three or more`)
    const { ctx, page, errors, posts } = await managePage({ width: 1440, height: 1000 }, 'subcat')
    await openCat(page, G3_CAT)
    const last = before[before.length - 1]
    // drag the LAST dish onto the FIRST: "drop on a row → that row's place"
    await rowOf(page, G3_CAT, last).scrollIntoViewIfNeeded()
    await rowOf(page, G3_CAT, last).dragTo(rowOf(page, G3_CAT, before[0]))
    const toast = await toastSeen(page)
    await page.waitForTimeout(1500)
    const want3 = [last, ...before.slice(0, -1)]
    const ord = (await rowsIn(page, G3_CAT)).filter(r => r.sub === (G3_SUB === '-' ? '-' : G3_SUB)).map(r => r.name)
    t(`drop: "${last}" moves to the top; the toast "Item order updated" (its own; categories keep "Category order updated")`, toast && JSON.stringify(ord) === JSON.stringify(want3), { toast, ord })
    const sent = written.slice(-before.length)
    t(`saved: update_item_order for the ${before.length} dishes of that group only, sort_order 1, 2, 3 …`, sent.length === before.length && sent.every((w, i) => w.sort_order === i + 1) && posts.filter(p => p === 'update_item_order').length === before.length, sent)
    const db = await ro(SQL_ITEMS, [TRUCK])
    t('the database: that group reads 1, 2, 3 … in the new order; no other dish changed', JSON.stringify(groupNames(db, G3_CAT, G3_SUB)) === JSON.stringify(want3)
      && db.filter(r => !(r.cat === G3_CAT && (G3_SUB === '-' ? !r.sub : r.sub === G3_SUB))).every(r => r.sort_order === startOf[r.id]), groupNames(db, G3_CAT, G3_SUB))
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('span.font-black', { timeout: 120000 }); await page.waitForTimeout(1500)
    await openCat(page, G3_CAT)
    const ordR = (await rowsIn(page, G3_CAT)).filter(r => r.sub === (G3_SUB === '-' ? '-' : G3_SUB)).map(r => r.name)
    const tgt = G3_SUB === '-' ? rowOf(page, G3_CAT, want3[0]) : catCard(page, G3_CAT).locator('p.text-orange-500', { hasText: new RegExp(`^${G3_SUB}$`) })
    await tgt.scrollIntoViewIfNeeded(); await page.waitForTimeout(300)
    { const b = await tgt.boundingBox(); const cb = await catCard(page, G3_CAT).boundingBox(); await page.screenshot({ path: path.join(OUT, 's01-manage-after-reload.png'), clip: { x: cb.x, y: Math.max(0, b.y - 40), width: cb.width, height: 420 } }); shots++; note('shot s01-manage-after-reload.png') }
    t('Manage after a reload: the new order', JSON.stringify(ordR) === JSON.stringify(want3), ordR)
    t('Manage: no page errors; no other menu write (every other /api/manage POST answered here — none)', errors.length === 0 && !notSent.some(x => x.startsWith('/api/manage ')), { errors: errors.slice(0, 3), manage: notSent.filter(x => x.startsWith('/api/manage ')) })
    await ctx.close()

    // the customer order page, 390 px — /api/menu (current code)
    {
      const ctx = await browser.newContext({ ...pw.devices['iPhone 13'], viewport: { width: 390, height: 844 }, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
      const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message))
      await page.route('**/*', async route => {
        try {
          const req = route.request(); const u = new URL(req.url())
          if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return req.method() === 'GET' && req.resourceType() === 'image' && u.host === new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host ? route.continue() : route.abort()
          if (req.method() === 'POST' && /^\/api\/orders/.test(u.pathname)) { notSent.push(u.pathname); return route.fulfill({ status: 400, body: '{"error":"screens"}' }) }
          if (u.pathname === `/api/menu/${TRUCK}` && req.method() === 'GET') { const r = await inproc(A.menuGET, `http://localhost:3000${u.pathname}${u.search}`, undefined, { params: Promise.resolve({ truckId: TRUCK }) }); return route.fulfill({ status: r.status, contentType: 'application/json', body: r.text }) }
          return route.continue()
        } catch { /* closed */ }
      })
      await page.goto(`${BASE}/trucks/${TRUCK}/order?event_id=${EVENT}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
      const orderNow = page.getByText('Order now', { exact: true }).first()
      if (await orderNow.waitFor({ timeout: 20000 }).then(() => true).catch(() => false)) { await orderNow.click(); await page.waitForTimeout(1500) }
      const first = page.getByText(want3[0], { exact: true }).first()
      await first.waitFor({ timeout: 90000 })
      await hideDevBadge(page)
      const tops = await page.evaluate(names => names.map(n => { const el = [...document.querySelectorAll('h3, h4, p, span, div')].find(e => e.children.length === 0 && e.textContent.trim() === n); return el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null }), want3)
      if (G3_SUB !== '-') { const h = page.getByText(G3_SUB, { exact: true }).first(); await h.scrollIntoViewIfNeeded().catch(() => {}) } else await first.scrollIntoViewIfNeeded()
      await page.evaluate(() => window.scrollBy(0, -120)); await page.waitForTimeout(500)
      await shot(page, 's02-customer-390')
      t(`customer order page (390 px): ${want3.join(' → ')}`, tops.every(Boolean) && tops.every((y, i) => i === 0 || tops[i - 1] < y), { tops, want3 })
      // the deal picker: a deal whose slot takes this category — the dish dropdown lists the dishes in the menu's order
      await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300)
      const chip = page.getByRole('button', { name: /^Meal deals$/i }).first()
      if (await chip.count()) { await chip.click(); await page.waitForTimeout(800) }
      await page.getByText(process.env.DEAL || 'Italian Job', { exact: true }).first().click(); await page.waitForTimeout(1200)
      const choose = page.getByRole('button', { name: /^(Choose|Select|Pick|Add)( deal| this deal)?$/i }).first()
      if (!(await page.locator('select').count()) && await choose.count()) { await choose.click(); await page.waitForTimeout(1200) }
      const pick = await page.evaluate(names => {
        const sel = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.textContent.trim().startsWith(names[0])))
        return sel ? [...sel.options].map(o => o.textContent.trim()) : null
      }, want3)
      const at = pick ? want3.map(n => pick.findIndex(o => o.startsWith(n))) : []
      note(`deal picker options: ${pick ? pick.join(' | ') : 'no picker found'}`)
      if (pick) { const sel = page.locator('select').filter({ hasText: want3[0] }).first(); await sel.scrollIntoViewIfNeeded().catch(() => {}); await shot(page, 's04-customer-deal-picker-390') }
      t(`the deal picker (customer, ${process.env.DEAL || 'Italian Job'}): ${want3.join(' → ')} in its dish list, in the menu's order`, !!pick && at.every(i => i >= 0) && at.every((v, i) => i === 0 || at[i - 1] < v), { at })
      t('customer: no page errors', errors.length === 0, errors.slice(0, 3))
      await ctx.close()
    }

    // Add order — both layouts (trucks.add_order_layout 'tabs' | 'scroll', shown in this browser only)
    for (const layout of ['tabs', 'scroll']) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, userAgent: NATIVE_UA, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
      await ctx.addInitScript("try{localStorage.setItem('hg_trial_reminder_shown', new Date().toDateString())}catch(e){}")
      await ctx.addInitScript(() => { const t0 = Date.now(); const ab = AbortController.prototype.abort; AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) } })
      const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message))
      await page.route('**/*', async route => {
        try {
          const req = route.request(); const u = new URL(req.url())
          if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return req.method() === 'GET' && req.resourceType() === 'image' && u.host === new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host ? route.continue() : route.abort()
          const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: typeof b === 'string' ? b : JSON.stringify(b) })
          if (u.pathname === '/api/dashboard' && req.method() === 'GET') { const r = await inproc(A.dashboardGET, `http://localhost:3000${u.pathname}${u.search}`); const j = JSON.parse(r.text); if (!j.userRole) j.userRole = 'owner'; if (j.truck) j.truck.add_order_layout = layout; return json(j, r.status) }
          if (u.pathname.startsWith('/api/menu/') && req.method() === 'GET') { const r = await inproc(A.menuGET, `http://localhost:3000${u.pathname}${u.search}`, undefined, { params: Promise.resolve({ truckId: TRUCK }) }); return json(r.text, r.status) }
          if (u.pathname === '/api/dashboard/action' && req.method() === 'POST') { const b = JSON.parse(req.postData() || '{}'); if (/^(get_|list_)/.test(b.action || '')) return route.continue(); notSent.push(`action ${b.action}`); return json({ success: true }) }
          if (req.method() !== 'GET' && u.pathname.startsWith('/api/')) { notSent.push(u.pathname); return json({ success: true }) }
          return route.continue()
        } catch { /* closed */ }
      })
      await page.goto(`${BASE}/dashboard/${token}?tab=add&event=${EVENT}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
      await page.waitForSelector('[data-add-order-scroller]', { timeout: 120000 }); await page.waitForTimeout(2500); await hideDevBadge(page)
      const split = page.locator('.hidden.md\\:flex').first()
      if (layout === 'tabs') { await split.getByRole('button', { name: new RegExp(`^${G3_CAT}$`, 'i') }).first().click(); await page.waitForTimeout(500) }
      const btn = n => split.getByRole('button', { name: new RegExp(`^${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} `) }).first()
      await btn(want3[0]).scrollIntoViewIfNeeded(); await page.waitForTimeout(300)
      const pos = []; for (const n of want3) { const b = await btn(n).boundingBox(); pos.push(b ? [Math.round(b.y), Math.round(b.x)] : null) }
      const inOrder = pos.every(Boolean) && pos.every((p, i) => i === 0 || pos[i - 1][0] < p[0] || (pos[i - 1][0] === p[0] && pos[i - 1][1] < p[1]))
      const b0 = await btn(want3[0]).boundingBox()
      await page.screenshot({ path: path.join(OUT, `s03-addorder-${layout}.png`), clip: { x: 0, y: Math.max(0, b0.y - 160), width: 1440, height: 520 } }); shots++; note(`shot s03-addorder-${layout}.png`)
      t(`Add order (${layout}): ${want3.join(' → ')} (reading order)`, inOrder, pos)
      // the whole category, flat: dishes with no sub-category first, then each sub-category, each in its own order
      const flat = await split.evaluate((el, names) => { const bs = [...el.querySelectorAll('button')].map(b => b.textContent.trim()); return names.map(n => bs.findIndex(t => t.startsWith(n + ' ') || t.startsWith(n + '£'))) }, want3)
      t(`Add order (${layout}): every dish found once`, flat.every(i => i >= 0), flat)
      t(`Add order (${layout}): no page errors`, errors.length === 0, errors.slice(0, 3))
      await ctx.close()
    }
  }

  // ══ DROPS THAT DO NOTHING ═══════════════════════════════════════════════════════════════════════════════════════════════
  if (want('refuse')) {
    head('a drop outside the dish\'s own group does nothing')
    // a TALL window: Playwright scrolls the page mid-drag when the target is off screen, and Chromium then starts the drag on whatever
    // row is under the pointer AFTER the scroll (a category) — not something a person can do. With both ends on screen, it can't.
    const { ctx, page, errors, posts } = await managePage({ width: 1440, height: 2200 }, 'refuse')
    await openCat(page, 'Sides')
    const s0 = await rowsIn(page, 'Sides')
    const n0 = posts.filter(p => p === 'update_item_order').length
    const cats0 = await page.locator('span.font-black.text-slate-900').allInnerTexts()
    // Manage shows one category open at a time, so "another category" is its row (header) — Drinks, then Pizza
    const drops = [['Garlic bread', () => catHeader(page, 'Drinks'), 'the Drinks category row'], ['Mozzarella balls', () => catHeader(page, 'Pizza'), 'the Pizza category row'],
      // another group of the SAME category: Garlic bread (no sub-category) → Chips › Chips; Mozzarella balls → Garlic bread
      ['Garlic bread', () => rowOf(page, 'Sides', 'Chips'), 'Chips (another group)'], ['Mozzarella balls', () => rowOf(page, 'Sides', 'Garlic bread'), 'Garlic bread (another group)']]
    const perDrop = []
    for (const [src, tgt, label] of drops) {
      const p0 = posts.length
      const vis = async l => { const b = await l.boundingBox(); return !!b && b.y >= 0 && b.y + b.height <= 2200 }
      if (!(await vis(tgt())) || !(await vis(rowOf(page, 'Sides', src)))) note(`${src} → ${label}: not both on screen`)
      await rowOf(page, 'Sides', src).dragTo(tgt()); await page.waitForTimeout(1200)
      perDrop.push(`${src} → ${label}: ${posts.slice(p0).join(',') || 'nothing sent'}`)
    }
    note(perDrop.join(' | '))
    await shot(page, 'r01-after-refused-drops', { el: catCard(page, 'Sides') })
    const n1 = posts.filter(p => p === 'update_item_order').length
    const toastN = (await page.getByText('Item order updated').count()) + (await page.getByText('Category order updated').count()), catOrderSent = notSent.some(x => /update_category_order/.test(x))
    t('four drops (onto the Drinks and Pizza category rows; onto another group\'s dish, twice): nothing saved, no toast',
      n1 === n0 && !toastN && !catOrderSent, { n0, n1, toastN, catOrderSent, perDrop })
    t('…Sides and the category order exactly as before', JSON.stringify(await rowsIn(page, 'Sides')) === JSON.stringify(s0) && JSON.stringify(await page.locator('span.font-black.text-slate-900').allInnerTexts()) === JSON.stringify(cats0), { s0, s1: await rowsIn(page, 'Sides') })
    // mid-drag, by hand-made drag events: where the orange line may show
    const line = await page.evaluate(() => {
      const byName = n => [...document.querySelectorAll('[data-menu-item-row]')].find(r => r.querySelector('p.font-bold')?.textContent.trim() === n)
      const header = n => [...document.querySelectorAll('span.font-black')].find(e => e.textContent.trim() === n)?.closest('[draggable="true"]')
      const src = byName('Mozzarella fritta'), own = byName('Mozzarella balls'), other = byName('Chips'), drinks = header('Drinks')
      const dt = new DataTransfer()
      src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }))
      const over = el => { const ev = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }); el.dispatchEvent(ev); const r = { line: el.style.borderTop, accepted: ev.defaultPrevented }; el.style.borderTop = ''; return r }
      const r = { srcLifted: src.style.border, catLifted: src.parentElement.closest('[draggable="true"]')?.style.border || '', own: over(own), otherGroup: over(other), drinksRow: over(drinks) }
      src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }))
      return r
    })
    t('mid-drag: the dish lifts (dashed orange), its category does not; the orange line and a drop only on its own group (Mozzarella balls) — not on Chips (another group), not on the Drinks row',
      /dashed/.test(line.srcLifted) && !line.catLifted && /solid/.test(line.own.line) && line.own.accepted && !line.otherGroup.line && !line.otherGroup.accepted && !line.drinksRow.line && !line.drinksRow.accepted, line)
    // a CATEGORY still drags as before, even dropped on an open category's dish (the POST is answered here — categories not saved)
    await catHeader(page, 'Drinks').dragTo(rowOf(page, 'Sides', 'Garlic bread')); await page.waitForTimeout(1200)
    const catToast = await page.getByText('Category order updated').first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false)
    const itemToastN = await page.getByText('Item order updated').count()
    t('a CATEGORY dropped onto an open category\'s dish still reorders the categories, as before (update_category_order — answered here, not saved), with "Category order updated", not the dish toast', notSent.some(x => /update_category_order/.test(x)) && catToast && !itemToastN, { notSent, catToast, itemToastN })
    await shot(page, 'r02-category-toast')
    t('Manage: no page errors', errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }

  // ══ THE ROW'S OTHER CONTROLS ════════════════════════════════════════════════════════════════════════════════════════════
  if (want('controls')) {
    head('the row\'s other controls still work, and a drag does not trigger them')
    const { ctx, page, errors, posts } = await managePage({ width: 1440, height: 1000 }, 'controls')
    await openCat(page, 'Sides')
    const row = rowOf(page, 'Sides', 'Mozzarella fritta')
    const p0 = posts.length
    // a drag that starts ON the Available switch and drops on its neighbour (same group)
    await row.locator('button[role="switch"]').first().dragTo(rowOf(page, 'Sides', 'Mozzarella balls')).catch(() => {})
    await page.waitForTimeout(1500)
    const afterDrag = posts.slice(p0)
    t('a drag from the row (started on its Available switch) is a move, not a toggle: no toggle_item', !afterDrag.includes('toggle_item'), afterDrag)
    if (afterDrag.includes('update_item_order')) note('the drag moved Mozzarella fritta below Mozzarella balls (restored at the end)')
    await page.waitForTimeout(800)
    const row2 = rowOf(page, 'Sides', 'Chips')
    const p1 = posts.length
    await row2.locator('button[role="switch"]').first().click(); await page.waitForTimeout(800)
    t('tapping Available sends toggle_item (answered here — not saved)', posts.slice(p1).includes('toggle_item'), posts.slice(p1))
    await row2.getByRole('button', { name: '✏️' }).click(); await page.waitForTimeout(1000)
    const editOpen = await page.locator('input[value="Chips"]').count()
    await shot(page, 'c01-edit-opens')
    t('✏️ opens the item editor (Chips)', editOpen > 0, editOpen)
    // close the editor by its × (top right of the sheet); nothing was changed, and any save would be answered here anyway
    const sheet = page.locator('input[value="Chips"]').locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]')
    await sheet.locator('button').first().click().catch(() => {}); await page.waitForTimeout(600)
    if (await page.locator('input[value="Chips"]').count()) { await page.mouse.click(30, 500); await page.waitForTimeout(600) }
    t('the editor closes again', (await page.locator('input[value="Chips"]').count()) === 0)
    await openCat(page, 'Sides')
    await rowOf(page, 'Sides', 'Chips').getByRole('button', { name: '🗑️' }).click(); await page.waitForTimeout(700)
    const delOpen = await page.getByText(/Delete .*Chips|Remove .*Chips/).count()
    t('🗑️ opens the delete question; "Keep" closes it, nothing sent', delOpen > 0, delOpen)
    await page.locator('.fixed.inset-0 button').first().click(); await page.waitForTimeout(500)
    t('no delete_item or upsert_item was sent', !posts.includes('delete_item') && !posts.includes('upsert_item'), posts)
    t('Manage: no page errors', errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }

  // ══ iPad LANDSCAPE ══════════════════════════════════════════════════════════════════════════════════════════════════════
  if (want('ipad')) {
    head('iPad landscape (1180 × 820): the handle, and a drag inside Sides › Mozzarella fritta')
    const { ctx, page, errors } = await managePage({ width: 1180, height: 820 }, 'ipad')
    await openCat(page, 'Sides')
    const card = catCard(page, 'Sides'); await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(300)
    await shot(page, 'i01-sides-handles-ipad', { el: card })
    const g = (await rowsIn(page, 'Sides')).filter(r => r.sub === 'Mozzarella fritta').map(r => r.name)
    await rowOf(page, 'Sides', g[1]).dragTo(rowOf(page, 'Sides', g[0]))
    const toast = await toastSeen(page); await page.waitForTimeout(1500)
    const g2 = (await rowsIn(page, 'Sides')).filter(r => r.sub === 'Mozzarella fritta').map(r => r.name)
    await shot(page, 'i02-sides-after-drag-ipad', { el: card })
    t(`iPad landscape: "${g[1]}" dragged above "${g[0]}" inside Mozzarella fritta; toast; saved`, toast && JSON.stringify(g2) === JSON.stringify([g[1], g[0]]), { g, g2, toast })
    t('iPad: no page errors', errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }

  } catch (e) { crashed = e; console.error('🔴', e.message) }
  await browser.close().catch(() => {})

  // ══ PUT BACK ════════════════════════════════════════════════════════════════════════════════════════════════════════════
  head('put back: every dish this run moved, to its exact starting sort_order (update_item_order, the same route)')
  const now = await ro(SQL_ITEMS, [TRUCK])
  const moved = now.filter(r => r.sort_order !== startOf[r.id]).map(r => r.id)
  for (const id of moved) { const r = await managePost({ action: 'update_item_order', token, id, sort_order: startOf[id] }); if (r.status !== 200) note(`restore ${id}: ${r.status} ${r.text}`) }
  const end = await ro(SQL_ITEMS, [TRUCK])
  t(`restored: all ${end.length} of test-truck's dishes read their starting sort_order (${moved.length} written back)`, end.length === start.length && end.every(r => r.sort_order === startOf[r.id]), end.filter(r => r.sort_order !== startOf[r.id]))
  note(`end: ${end.filter(r => r.cat === 'Sides').map(r => `${r.sub ? r.sub + ' › ' : ''}${r.name} (${r.sort_order})`).join(' · ')}`)
  note(`not sent (answered here): ${notSent.length ? notSent.join(', ') : 'none'}`)
  if (crashed) t(`the run stopped: ${crashed.message.split('\n')[0]}`, false)
  const summary = `menu-order-1 screens: ${pass} passed, ${fail} failed · ${shots} shots`
  console.log(`\n${summary}`); log.push('', summary)
  fs.writeFileSync(path.join(OUT, 'screens-log.txt'), log.join('\n') + '\n')
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error('🔴', e.message); process.exit(2) })
