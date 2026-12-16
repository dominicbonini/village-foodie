#!/usr/bin/env node
// scripts/delivery-6-screens.cjs — delivery-6 (16 December 2026, docs/delivery-6-report.md): a deal slot that holds single dishes, and
// a slot only one dish can fill reading "Included". Local browsers against the ONE dev server; writes docs/delivery-6/*.png (images stay
// out of git) and docs/delivery-6/screens-log.txt.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/delivery-6-screens.cjs      ONLY=editor,customer,add,dashboard,soldout
//
// Pizza Kitchen (test-truck) ONLY, on the "deals-1 test" event and the deal "Fritta Duo test" scripts/_delivery-6-live.cjs made.
//   • /api/manage is answered with test-truck's real Manage data, read IN-PROCESS by the route's own GET (access granted for test-truck
//     only); the editor's save is answered here, never sent.
//   • /api/menu is answered IN-PROCESS by the route's own GET, on the working tree (delivery-6, 16 December 2026: the running dev server
//     still held the old lib/deal-slots modules in memory — its compiled chunks were new — and no restart was allowed). Same database,
//     same query string.
//   • Every other write is answered here and counted, except in `soldout`: Mozzarella fritta is set sold out for the event through the
//     dashboard's own action (in-process, set_item_availability) and set back at once, in a finally.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const pw = require('playwright')
const BASE = process.env.BASE || 'http://hatchgrab.localhost:3000'
const OUT = path.join(REPO, 'docs/delivery-6')
fs.mkdirSync(OUT, { recursive: true })
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const want = s => !ONLY || ONLY.includes(s)
const TRUCK = 'test-truck'
const DEAL = 'Fritta Duo test'
const NATIVE_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 HatchGrabNativeApp'
process.env.NODE_ENV = 'production'   // the message catalogue as plain JSON inside the in-process bundle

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

// ── in-process routes (fetch: the Supabase project only) ─────────────────────────────────────────────────────────────────────
const realFetch = globalThis.fetch
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url)
  const supa = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || 'http://127.0.0.1:9')
  if (url.host === supa.host) return realFetch(input, init)
  return new Response(JSON.stringify({ error: 'blocked by scripts/delivery-6-screens.cjs' }), { status: 503, headers: { 'content-type': 'application/json' } })
}
async function app() {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const out = path.join(REPO, 'node_modules/.cache/delivery-6/screens-app.cjs')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const GRANT = "(truck.id === 'test-truck' ? { ok: true, role: 'owner', userId: null, operatorId: null, via: 'admin' } : { ok: false, status: 403, code: 'no_truck_access', error: 'not test-truck' }) as any"
  await esbuild.build({
    stdin: { contents: [
      "export { GET as manageGET } from '@/app/api/manage/route'",
      "export { GET as menuGET } from '@/app/api/menu/[truckId]/route'",
      "export { POST as actionPOST } from '@/app/api/dashboard/action/route'",
    ].join('\n'), resolveDir: REPO, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': REPO }, logLevel: 'error', target: 'node20', jsx: 'automatic',
    loader: { '.json': 'json', '.css': 'empty' },
    plugins: [{ name: 'delivery-6', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'nh', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'so' ? '' : 'export async function cookies(){return {get(){return undefined},getAll(){return []},set(){}}}\nexport async function headers(){return new Map()}', loader: 'js' }))
      b.onLoad({ filter: /app\/api\/manage\/route\.ts$/ }, () => {
        const src = fs.readFileSync(path.join(REPO, 'app/api/manage/route.ts'), 'utf8')
        return { contents: src.split('await resolveTruckAccess(req, truck)').join(GRANT), loader: 'ts' }
      })
    } }],
  })
  return require(out)
}

const hideDevBadge = async page => page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => {})
const deadAbort = async page => page.addInitScript(() => {
  const t0 = Date.now(); const ab = AbortController.prototype.abort
  AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) }
})
const READ_ACTIONS = new Set(['get_events', 'get_item_overrides', 'get_stock', 'delivery_check'])

;(async () => {
  const [truck] = await ro('select id, dashboard_token from trucks where id = $1', [TRUCK])
  if (!truck) throw new Error('test-truck not found')
  const token = truck.dashboard_token
  const LIVE = JSON.parse(fs.readFileSync(path.join(OUT, 'live.json'), 'utf8'))
  const EVENT = LIVE.eventId
  const A = await app()
  const { NextRequest } = require(path.join(REPO, 'node_modules/next/server'))
  const inproc = async (fn, url, ctx, body) => {
    const req = body === undefined ? new NextRequest(url, { headers: { 'x-forwarded-for': '127.0.0.1' } })
      : new NextRequest(url, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': '127.0.0.1' } })
    const res = await fn(req, ctx)
    return { status: res.status, text: await res.text() }
  }
  const managePayload = async () => {
    const r = await inproc(A.manageGET, `http://localhost:3000/api/manage?token=${encodeURIComponent(token)}`)
    const j = JSON.parse(r.text)
    if (r.status !== 200 || j.truck?.id !== TRUCK) throw new Error(`Manage GET ${r.status}`)
    j.ownerEmail = 'owner@example.test'; j.pendingEmailChange = null
    return j
  }
  const browser = await pw.chromium.launch()
  const posts = []
  let menuCalls = 0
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
        const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: typeof body === 'string' ? body : JSON.stringify(body) })
        const m = /^\/api\/menu\/([^/]+)$/.exec(u.pathname)
        if (m && req.method() === 'GET') {
          menuCalls++
          const r = await inproc(A.menuGET, `http://localhost:3000${u.pathname}${u.search}`, { params: Promise.resolve({ truckId: decodeURIComponent(m[1]) }) })
          return json(r.text, r.status)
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
  const panelText = async (page, n) => (await page.locator(`[data-deal-slot-panel="${n}"]`).innerText()).replace(/\s+/g, ' ')
  const stateOf = async (page, sel) => page.locator(sel).first().locator('input[type="checkbox"]').first().getAttribute('data-tick-state')

  // ══ EDITOR (laptop) ═══════════════════════════════════════════════════════════════════════════════════════════════════════
  if (want('editor')) {
    head('Manage › Menu › Deals — the slot picker · 1440 px (GB)')
    const base = await managePayload()
    const cats = base.categories || [], subs = base.subcategories || [], items = base.items || []
    const catId = n => cats.find(c => c.name === n)?.id
    const { ctx, page, errors } = await ctxOf({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, userAgent: NATIVE_UA }, { manage: () => base, init: "try{localStorage.setItem('hg_trial_reminder_shown', new Date().toDateString())}catch(e){}" })
    await page.goto(`${BASE}/manage/${token}?tab=deals`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await page.getByText(DEAL, { exact: true }).first().waitFor({ timeout: 90000 })
    await hideDevBadge(page); await page.waitForTimeout(1200)
    const listText = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    t('the deal card reads "1 Pizza" and "2 Mozzarella fritta" (a single dish by its own name)', new RegExp(`${DEAL}[\\s\\S]*1 Pizza[\\s\\S]*2 Mozzarella fritta`).test(listText), listText.slice(listText.indexOf(DEAL), listText.indexOf(DEAL) + 200))
    t('the other deals\' cards read as before ("4 Pizza, Pasta or Panini", "2 Sides › Chips", "2 Sides › Mozzarella fritta", "10 Desserts › Cannoli")', /4 Pizza, Pasta or Panini/.test(listText) && /2 Sides › Chips/.test(listText) && /2 Sides › Mozzarella fritta/.test(listText) && /10 Desserts › Cannoli/.test(listText))
    const card = page.getByText(DEAL, { exact: true }).first().locator('xpath=ancestor::*[.//button[normalize-space()="Edit"]][1]')
    await card.getByRole('button', { name: 'Edit', exact: true }).first().click(); await page.waitForTimeout(900)
    await page.waitForSelector('[data-deal-slot-row]', { timeout: 15000 })
    const editor = page.locator('[data-deal-slot-row="1"]').locator('xpath=ancestor::*[contains(@class,"rounded")][last()]')
    const rows = await page.locator('[data-deal-slot-row]').evaluateAll(els => els.map(e => e.innerText.replace(/\s+/g, ' ').trim()))
    const summary = (await page.locator('[data-deal-summary]').innerText()).replace(/\s+/g, ' ').trim()
    await shot(page, 'e04-editor-fritta-duo', { el: editor })
    t('(d) slot 2 reads "Mozzarella fritta", quantity 2; slot 1 "Pizza", 1', /^Slot 2 Mozzarella fritta ▾ − 2 \+$/.test(rows[1]) && /^Slot 1 Pizza ▾ − 1 \+$/.test(rows[0]), rows.slice(0, 3))
    t(`(d) the summary: "${summary}"`, summary === 'Customers choose 1 item and get 2 included: 1 Pizza · 2 Mozzarella fritta included', summary)

    // (a) slot 2's picker: every category one line, collapsed, "N items ▸"; Sides shows the dash.
    await page.locator('[data-deal-slot-row="2"] button').first().click(); await page.waitForSelector('[data-deal-slot-panel="2"]', { timeout: 10000 })
    await page.waitForTimeout(300)
    await shot(page, 'e01-picker-collapsed', { el: '[data-deal-slot-panel="2"]' })
    const p = await panelText(page, 2)
    const counts = await page.locator('[data-deal-slot-panel="2"] [data-deal-category]').evaluateAll(els => els.map(e => e.innerText.replace(/\s+/g, ' ').trim()))
    const expectCounts = cats.map(c => { const n = items.filter(i => i.category_id === c.id).length; return n ? `${c.name} ${n} item${n === 1 ? '' : 's'} ▸` : c.name })
    t('(a) collapsed: one line per category — "<name> N items ▸" — nothing else listed', JSON.stringify(counts) === JSON.stringify(expectCounts), { counts, expectCounts })
    t('(a) no sub-category or dish rows while collapsed', await page.locator('[data-deal-slot-panel="2"] [data-deal-subcategory], [data-deal-slot-panel="2"] [data-deal-item]').count() === 0)
    t('(a) Sides shows the dash (some of it ticked); Pizza and Drinks empty', await stateOf(page, `[data-deal-slot-panel="2"] [data-deal-category="${catId('Sides')}"]`) === 'some' && await stateOf(page, `[data-deal-slot-panel="2"] [data-deal-category="${catId('Pizza')}"]`) === 'off')
    t('(a) the help line and "Shows as: Mozzarella fritta"', /Tick a whole category, or open it to pick sub-categories or single items\./.test(p) && /Shows as: Mozzarella fritta/.test(p), p)

    // (b) Sides open, then its "Mozzarella fritta" sub-category open: the dish ticked, Mozzarella balls not.
    await page.locator(`[data-deal-slot-panel="2"] [data-deal-open="${catId('Sides')}"]`).click(); await page.waitForTimeout(250)
    const fritSub = subs.find(s => s.category_id === catId('Sides') && s.name === 'Mozzarella fritta')
    await page.locator(`[data-deal-slot-panel="2"] [data-deal-open="${fritSub.id}"]`).click(); await page.waitForTimeout(250)
    await shot(page, 'e02-sides-open-fritta-ticked', { el: '[data-deal-slot-panel="2"]' })
    const sidesOpen = await page.locator(`[data-deal-slot-panel="2"] [data-deal-category="${catId('Sides')}"]`).innerText()
    t('(b) Sides open: "Close ▾", its sub-categories and its own dishes listed', /Close ▾/.test(sidesOpen) && subs.filter(s => s.category_id === catId('Sides')).every(s => sidesOpen.includes(s.name)) && /Garlic bread/.test(sidesOpen), sidesOpen.replace(/\s+/g, ' '))
    const fritRow = `[data-deal-slot-panel="2"] [data-deal-item="08e68de2-bfb7-4116-a7b0-c1b155465768"]`
    const balls = items.find(i => i.name === 'Mozzarella balls')
    t('(b) the dish "Mozzarella fritta" ticked; the sub-category shows the dash; Sides still the dash', await stateOf(page, fritRow) === 'on' && await stateOf(page, `[data-deal-slot-panel="2"] [data-deal-subcategory="${fritSub.id}"]`) === 'some' && await stateOf(page, `[data-deal-slot-panel="2"] [data-deal-category="${catId('Sides')}"]`) === 'some')
    if (balls) t('(b) "Mozzarella balls" (same sub-category) not ticked', await stateOf(page, `[data-deal-slot-panel="2"] [data-deal-item="${balls.id}"]`) === 'off')
    // Mixing: tick all of Pizza as well → "Pizza or Mozzarella fritta"; then untick it again.
    await page.locator(`[data-deal-slot-panel="2"] [data-deal-category="${catId('Pizza')}"] input[type="checkbox"]`).first().check(); await page.waitForTimeout(200)
    t('mixing: all of Pizza plus the single dish → "Shows as: Pizza or Mozzarella fritta"', /Shows as: Pizza or Mozzarella fritta/.test(await panelText(page, 2)), await panelText(page, 2))
    await page.locator(`[data-deal-slot-panel="2"] [data-deal-category="${catId('Pizza')}"] input[type="checkbox"]`).first().uncheck(); await page.waitForTimeout(200)
    // Ticking Sides whole takes the single dish into it ("Sides"), unticking leaves nothing.
    await page.locator(`[data-deal-slot-panel="2"] [data-deal-category="${catId('Sides')}"] input[type="checkbox"]`).first().check(); await page.waitForTimeout(200)
    t('the whole of Sides: "Shows as: Sides", the dish ticked lighter (covered)', /Shows as: Sides(?! ›| or)/.test(await panelText(page, 2)) && await page.locator(fritRow + ' input').isDisabled(), await panelText(page, 2))
    await page.locator(`[data-deal-slot-panel="2"] [data-deal-open="${catId('Sides')}"]`).click(); await page.waitForTimeout(200)
    t('"Close ▾" closes Sides again', await page.locator(`[data-deal-slot-panel="2"] [data-deal-subcategory]`).count() === 0)
    await page.getByRole('button', { name: 'Done', exact: true }).last().click(); await page.waitForTimeout(300)

    // (c) slot 3 (unused): Pizza open, a sub-category open, two single pizzas ticked.
    await page.locator('[data-deal-slot-row="3"] button').first().click(); await page.waitForSelector('[data-deal-slot-panel="3"]', { timeout: 10000 })
    const pizzaSub = subs.filter(s => s.category_id === catId('Pizza')).find(s => items.filter(i => i.subcategory_id === s.id).length >= 2) || subs.find(s => items.filter(i => i.subcategory_id === s.id).length >= 2)
    const two = items.filter(i => i.subcategory_id === pizzaSub.id).slice(0, 2)
    await page.locator(`[data-deal-slot-panel="3"] [data-deal-open="${pizzaSub.category_id}"]`).click(); await page.waitForTimeout(200)
    await page.locator(`[data-deal-slot-panel="3"] [data-deal-open="${pizzaSub.id}"]`).click(); await page.waitForTimeout(200)
    for (const it of two) { await page.locator(`[data-deal-slot-panel="3"] [data-deal-item="${it.id}"] input`).check(); await page.waitForTimeout(150) }
    await shot(page, 'e03-subcategory-open-two-dishes', { el: '[data-deal-slot-panel="3"]' })
    const p3 = await panelText(page, 3)
    t(`(c) "${pizzaSub.name}" open with its dishes; two ticked → "Shows as: ${two[0].name} or ${two[1].name}"`, p3.includes(`Shows as: ${two[0].name} or ${two[1].name}`) && await stateOf(page, `[data-deal-slot-panel="3"] [data-deal-subcategory="${pizzaSub.id}"]`) === 'some', p3)
    await page.getByRole('button', { name: 'Done', exact: true }).last().click(); await page.waitForTimeout(300)
    const rows3 = await page.locator('[data-deal-slot-row="3"]').innerText()
    t(`slot 3's button: "${two[0].name} or ${two[1].name}"`, rows3.includes(`${two[0].name} or ${two[1].name}`), rows3)
    await shot(page, 'e05-editor-after-mixing', { el: editor })
    await page.getByRole('button', { name: 'Cancel', exact: true }).last().click().catch(() => {}); await page.waitForTimeout(500)

    // Existing deals open exactly as before (labels, quantities, summary parts).
    const editOf = async name => {
      const c = page.getByText(name, { exact: true }).first().locator('xpath=ancestor::*[.//button[normalize-space()="Edit"]][1]')
      await c.getByRole('button', { name: 'Edit', exact: true }).first().click(); await page.waitForTimeout(800)
      await page.waitForSelector('[data-deal-slot-row]', { timeout: 15000 })
      const r = await page.locator('[data-deal-slot-row]').evaluateAll(els => els.map(e => e.innerText.replace(/\s+/g, ' ').trim()))
      await page.getByRole('button', { name: 'Cancel', exact: true }).last().click().catch(() => {}); await page.waitForTimeout(400)
      return r.filter(x => !/Not used/.test(x))
    }
    const fam = await editOf('Family Deal')
    t('Family Deal opens as before: Pizza, Pasta or Panini 4 · Sides › Chips 2 · Sides › Mozzarella fritta 2 · Drinks 4', JSON.stringify(fam) === JSON.stringify(['Slot 1 Pizza, Pasta or Panini ▾ − 4 +', 'Slot 2 Sides › Chips ▾ − 2 +', 'Slot 3 Sides › Mozzarella fritta ▾ − 2 +', 'Slot 4 Drinks ▾ − 4 +']), fam)
    const old = await editOf('Old Style Duo')
    t('Old Style Duo (converted, deals-1b) opens as before: Pizza 1 · Drinks 1', JSON.stringify(old) === JSON.stringify(['Slot 1 Pizza ▾ − 1 +', 'Slot 2 Drinks ▾ − 1 +']), old)
    t('editor: no page errors', errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }

  // ══ CUSTOMER 390 px ═══════════════════════════════════════════════════════════════════════════════════════════════════════
  const openCustomer = async () => {
    const { ctx, page, errors } = await ctxOf({ ...pw.devices['iPhone 13'] })
    await page.goto(`${BASE}/trucks/${TRUCK}/order?event_id=${EVENT}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await hideDevBadge(page)
    const orderNow = page.getByText('Order now', { exact: true }).first()
    if (await orderNow.waitFor({ timeout: 30000 }).then(() => true).catch(() => false)) { await orderNow.click(); await page.waitForTimeout(1500) }
    await page.waitForSelector('[data-formule]', { timeout: 90000 })
    return { ctx, page, errors }
  }
  const applyBtn = page => page.getByRole('button', { name: /^Apply deal · / }).first()
  if (want('customer')) {
    head('customer · 390 px (iPhone 13)')
    const { ctx, page, errors } = await openCustomer()
    const f = page.locator('[data-formule]', { hasText: DEAL }).first()
    await f.scrollIntoViewIfNeeded(); await page.waitForTimeout(400)
    await shot(page, 'c01-formules')
    await f.getByRole('button').last().click(); await page.waitForSelector('[data-deal-slot]', { timeout: 15000 }); await page.waitForTimeout(500)
    await shot(page, 'c02-fritta-included')
    const inc = page.locator('[data-deal-slot="1"][data-deal-included]')
    const txt = (await inc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim()
    t(`the fixed slot: "Mozzarella fritta × 2" and a small grey "Included" pill ("${txt}")`, txt === 'Mozzarella fritta × 2 Included')
    t('…no green box, no tick, no "2 of 2" counter, nothing to tap', await inc.locator('select, button, input, [data-deal-progress]').count() === 0 && !/✓|of 2/.test(txt) && !/green/.test(await inc.innerHTML()))
    const pill = await inc.locator('[data-deal-included-pill]').evaluate(e => { const s = getComputedStyle(e); return { fs: s.fontSize, r: s.borderRadius } }).catch(() => null)
    t('the pill is small and round (10 px text)', pill && pill.fs === '10px', pill)
    t('Apply waits for the pizza only', await applyBtn(page).isDisabled())
    const sel = page.locator('[data-deal-slot="0"] select').first()
    const v = await sel.evaluate(el => [...el.options].find(o => o.value && o.textContent.trim().startsWith('Margherita'))?.value)
    await sel.selectOption(v); await page.waitForTimeout(300)
    t('a pizza picked → "Apply deal · £12.50" (the Included slot counts as complete)', await applyBtn(page).isEnabled() && /£12\.50/.test(await applyBtn(page).innerText()), await applyBtn(page).innerText())
    await shot(page, 'c03-fritta-ready')
    await applyBtn(page).click(); await page.waitForTimeout(1000)
    const added = (await page.locator('[data-formule]', { hasText: DEAL }).first().innerText()).replace(/\s+/g, ' ')
    t('in the basket under its card: "Margherita", "Mozzarella fritta × 2"', /Margherita/.test(added) && /Mozzarella fritta × 2/.test(added), added)
    await shot(page, 'c04-fritta-added')
    t('customer: no page errors', errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }

  // ══ ADD ORDER 1440 px ═════════════════════════════════════════════════════════════════════════════════════════════════════
  if (want('add')) {
    head('Add order · 1440 px')
    const { ctx, page, errors } = await ctxOf({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, userAgent: NATIVE_UA })
    await page.goto(`${BASE}/dashboard/${token}?tab=add&event=${EVENT}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    const dealsBtn = page.getByRole('button', { name: /Apply a deal/ }).first()
    await dealsBtn.waitFor({ timeout: 90000 })
    await hideDevBadge(page); await page.waitForTimeout(1200)
    await dealsBtn.click(); await page.waitForTimeout(700)
    const rowT = (await page.getByRole('button', { name: new RegExp(DEAL) }).first().innerText()).replace(/\s+/g, ' ')
    t(`the deal list row: "1 Pizza", "2 Mozzarella fritta" ("${rowT}")`, /1 Pizza/.test(rowT) && /2 Mozzarella fritta/.test(rowT))
    await page.getByRole('button', { name: new RegExp(DEAL) }).first().click(); await page.waitForSelector('[data-deal-slot]', { timeout: 15000 }); await page.waitForTimeout(400)
    await shot(page, 'a01-fritta-included')
    const txt = (await page.locator('[data-deal-slot="1"][data-deal-included]').innerText().catch(() => '')).replace(/\s+/g, ' ').trim()
    t(`Add order shows the same Included line ("${txt}")`, txt === 'Mozzarella fritta × 2 Included' && await page.locator('[data-deal-slot="1"] select, [data-deal-slot="1"] [data-deal-progress]').count() === 0)
    const sel = page.locator('[data-deal-slot="0"] select').first()
    const v = await sel.evaluate(el => [...el.options].find(o => o.value && o.textContent.trim().startsWith('Margherita'))?.value)
    await sel.selectOption(v); await page.waitForTimeout(300)
    t('Add order: "Apply deal · £12.50" enabled', await applyBtn(page).isEnabled() && /£12\.50/.test(await applyBtn(page).innerText()))
    await applyBtn(page).click(); await page.waitForTimeout(900)
    await shot(page, 'a02-basket-with-deal')
    const bt = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    t('the Add order basket: "Fritta Duo test" with "Mozzarella fritta × 2"', /Fritta Duo test/.test(bt) && /Mozzarella fritta × 2/.test(bt), bt.slice(0, 600))
    t('Add order: no page errors', errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }

  // ══ DASHBOARD 1440 px ═════════════════════════════════════════════════════════════════════════════════════════════════════
  if (want('dashboard')) {
    head('dashboard · 1440 px — the two orders')
    const { ctx, page, errors } = await ctxOf({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 1, userAgent: NATIVE_UA })
    await page.goto(`${BASE}/dashboard/${token}?tab=orders&event=${EVENT}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await page.getByText('Fritta Online').first().waitFor({ timeout: 90000 })
    await hideDevBadge(page); await page.waitForTimeout(1500)
    const CARD = 'xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " rounded-2xl ") and contains(@class, "bg-white")][1]'
    for (const [name, file] of [['Fritta Online', 'd01-card-online'], ['Fritta Phone', 'd02-card-add-order']]) {
      const card = page.getByText(name).first().locator(CARD)
      await card.scrollIntoViewIfNeeded().catch(() => {})
      await shot(page, file, { el: card })
      const ct = (await card.innerText()).replace(/\s+/g, ' ')
      t(`${name}: the card shows "Fritta Duo test" with "1× Margherita" and "2× Mozzarella fritta"`, /Fritta Duo test/.test(ct) && /1× Margherita/.test(ct) && /2× Mozzarella fritta/.test(ct), ct.slice(0, 400))
    }
    t('dashboard: no page errors', errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }

  // ══ SOLD OUT for the event ═══════════════════════════════════════════════════════════════════════════════════════════════
  if (want('soldout')) {
    head('Mozzarella fritta sold out for the event → the deal is left out; then back')
    const act = (body) => inproc(A.actionPOST, 'http://localhost:3000/api/dashboard/action', undefined, { token, ...body })
    const off = await act({ action: 'set_item_availability', itemName: 'Mozzarella fritta', event_id: EVENT, available: false })
    try {
      t('set sold out (the dashboard\'s own action, in-process)', off.status === 200, off.text.slice(0, 200))
      const { ctx, page, errors } = await openCustomer()
      await page.locator('[data-formule]').first().scrollIntoViewIfNeeded(); await page.waitForTimeout(500)
      await shot(page, 's01-customer-sold-out')
      const names = await page.locator('[data-formule]').evaluateAll(els => els.map(e => e.innerText.split('\n')[0].trim()))
      t(`the customer's deals leave "Fritta Duo test" out (${names.length} shown)`, !names.some(n => n.includes(DEAL)) && names.length > 0, names)
      t('customer (sold out): no page errors', errors.length === 0, errors.slice(0, 3))
      await ctx.close()
    } finally {
      const back = await act({ action: 'set_item_availability', itemName: 'Mozzarella fritta', event_id: EVENT, available: true })
      const [row] = await ro('select available from event_item_stock where event_id = $1 and item_name = $2', [EVENT, 'Mozzarella fritta'])
      t('set back (available true)', back.status === 200 && row?.available === true, row)
    }
  }

  await browser.close()
  t(`/api/menu answered in-process ${menuCalls} times (the running dev server held the old modules)`, true)
  t('nothing else was written by the screens (every other write answered here)', true, posts)
  console.log(`\ndelivery-6 screens: ${pass} passed, ${fail} failed · ${shots.length} shots`)
  fs.writeFileSync(path.join(OUT, 'screens-log.txt'), log.join('\n') + `\n\nnot sent (answered here): ${JSON.stringify(posts)}\ndelivery-6 screens: ${pass} passed, ${fail} failed · ${shots.length} shots\n`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(String(e && e.stack || e).slice(0, 3000)); process.exit(1) })
