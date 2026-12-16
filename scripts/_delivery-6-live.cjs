#!/usr/bin/env node
// scripts/_delivery-6-live.cjs — delivery-6 (16 December 2026, docs/delivery-6-report.md): A DEAL SLOT THAT HOLDS SINGLE DISHES, live,
// on Pizza Kitchen (test-truck) ONLY. 🔴 It refuses any other truck.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_delivery-6-live.cjs
//
// HOW IT WRITES: only through the app's own route handlers, run IN-PROCESS against the real database, as scripts/_deals-1-live.cjs —
//   • /api/manage (POST): `resolveTruckAccess(req, truck)` is replaced in the bundled copy by "owner, for test-truck only; refused for any
//     other truck". Everything else runs as written (the deal editor's upsert_bundle, Schedule's update_event_deal).
//   • /api/orders/submit, /api/dashboard/action, /api/menu/[truckId], /api/slots/[truckId]: unchanged.
// NOTHING LEAVES THE MACHINE BUT DATABASE CALLS: `fetch` is wrapped so that only the Supabase project is reached; every other request
// (Brevo email, WhatsApp, Stripe, push) is answered here and recorded — never sent.
//
// What it makes on test-truck (kept, so the screens can be looked at; a re-run reuses it by name):
//   the deal "Fritta Duo test" — 1 Pizza (the whole category) + 2 × Mozzarella fritta (a SINGLE DISH, item-level choice) — switched on
//   for the "deals-1 test" event (docs/deals-1/live-event.json), and two orders on it: "Fritta Online" (the customer route) and
//   "Fritta Phone" (Add order). Mozzarella fritta is set sold out for that event and set back (the dashboard's own toggle,
//   set_item_availability) — its event_item_stock row stays, available = true. "Mozzarella balls" (Dominic's) is only read.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const TRUCK = 'test-truck'
const OUT = path.join(REPO, 'docs/delivery-6')
fs.mkdirSync(OUT, { recursive: true })
process.env.NODE_ENV = 'production'   // the message catalogue as plain JSON (no dev-time disk reading inside a bundle)
const DEAL = 'Fritta Duo test'
const FRITTA_ID = '08e68de2-bfb7-4116-a7b0-c1b155465768'   // test-truck's "Mozzarella fritta" (Sides › Mozzarella fritta)

let pass = 0, fail = 0
const log = []
const t = (label, ok, detail) => { const l = ok ? `  ✓ ${label}` : `  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1200)}` : ''}`; if (ok) pass++; else fail++; console.log(l); log.push(l) }
const head = s => { const l = `\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`; console.log(l); log.push(l) }
const note = s => { console.log('  · ' + s); log.push('  · ' + s) }

async function ro(sql, params = []) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { await c.query('begin read only'); return (await c.query(sql, params)).rows } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.query('rollback').catch(() => {}); await c.end() }
}

// ── fetch: the Supabase project only; everything else answered here and recorded ──────────────────────────────────────────────
const outbound = []
const realFetch = globalThis.fetch
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url)
  const supa = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || 'http://127.0.0.1:9')
  if (url.host === supa.host) return realFetch(input, init)
  let body = null; try { body = init.body ? JSON.parse(String(init.body)) : null } catch { body = String(init.body).slice(0, 200) }
  outbound.push({ host: url.host, path: url.pathname, body })
  if (url.host === 'api.brevo.com') return new Response(JSON.stringify({ messageId: `<delivery-6-captured-${outbound.length}>` }), { status: 201, headers: { 'content-type': 'application/json' } })
  return new Response(JSON.stringify({ error: 'blocked by scripts/_delivery-6-live.cjs' }), { status: 503, headers: { 'content-type': 'application/json' } })
}

async function app() {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const out = path.join(REPO, 'node_modules/.cache/delivery-6/live-app.cjs')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const GRANT = "(truck.id === 'test-truck' ? { ok: true, role: 'owner', userId: null, operatorId: null, via: 'admin' } : { ok: false, status: 403, code: 'no_truck_access', error: 'not test-truck' }) as any"
  await esbuild.build({
    stdin: { contents: [
      "export { POST as managePOST } from '@/app/api/manage/route'",
      "export { POST as submitPOST } from '@/app/api/orders/submit/route'",
      "export { POST as actionPOST } from '@/app/api/dashboard/action/route'",
      "export { GET as menuGET } from '@/app/api/menu/[truckId]/route'",
      "export { GET as slotsGET } from '@/app/api/slots/[truckId]/route'",
      "export { calculateDealOriginalPrice } from '@/lib/order-calculations'",
      "export { groupDealPicks } from '@/lib/deal-slots'",
    ].join('\n'), resolveDir: REPO, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': REPO }, logLevel: 'error', target: 'node20', jsx: 'automatic',
    loader: { '.json': 'json', '.css': 'empty' },
    plugins: [{ name: 'delivery-6', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'nh', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'so' ? '' : 'export async function cookies(){return {get(){return undefined},getAll(){return []},set(){}}}\nexport async function headers(){return new Map()}', loader: 'js' }))
      b.onLoad({ filter: /app\/api\/manage\/route\.ts$/ }, () => {
        const src = fs.readFileSync(path.join(REPO, 'app/api/manage/route.ts'), 'utf8')
        const n = src.split('await resolveTruckAccess(req, truck)').length - 1
        if (n !== 2) throw new Error(`expected the GET and POST access lines in app/api/manage/route.ts, found ${n}`)
        return { contents: src.split('await resolveTruckAccess(req, truck)').join(GRANT), loader: 'ts' }
      })
    } }],
  })
  return require(out)
}

const money = n => Math.round(n * 100) / 100
// jsonb keeps its own key order ("item_id" before "category_id"): compare stored choices by value.
const norm = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(y => [y, x[y]])) : x))
const london = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, mins: Number(p.hour) * 60 + Number(p.minute) }
}

;(async () => {
  const [truck] = await ro('select id, slug, dashboard_token from trucks where id = $1', [TRUCK])
  if (!truck || truck.id !== TRUCK) throw new Error('test-truck not found — refusing')
  const token = truck.dashboard_token
  const EV = JSON.parse(fs.readFileSync(path.join(REPO, 'docs/deals-1/live-event.json'), 'utf8'))
  const [ev] = await ro('select id, truck_id, event_date, status, start_time, end_time from truck_events where id = $1', [EV.eventId])
  if (!ev || ev.truck_id !== TRUCK) throw new Error('the deals-1 test event is not test-truck\'s — refusing')
  const now = london()
  note(`event "deals-1 test" ${ev.event_date} ${ev.start_time}–${ev.end_time} (${ev.status}); now ${now.date} ${String(Math.floor(now.mins / 60)).padStart(2, '0')}:${String(now.mins % 60).padStart(2, '0')}`)
  const eventId = ev.id
  const A = await app()
  const { NextRequest } = require(path.join(REPO, 'node_modules/next/server'))
  const call = async (fn, url, body, ctx) => {
    const req = new NextRequest(url, body === undefined ? { headers: { 'x-forwarded-for': '127.0.0.1' } } : { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': '127.0.0.1', 'user-agent': 'delivery-6-live' } })
    const res = await fn(req, ctx)
    let j = null; try { j = await res.json() } catch { j = null }
    return { status: res.status, body: j }
  }
  const manage = (action, extra = {}) => call(A.managePOST, 'http://localhost:3000/api/manage', { token, action, ...extra })
  const act = (action, extra = {}) => call(A.actionPOST, 'http://localhost:3000/api/dashboard/action', { token, action, ...extra })
  const submit = body => call(A.submitPOST, 'http://localhost:3000/api/orders/submit', { truckId: TRUCK, ...body })
  const menuOf = (eventIdQ, dashboard = false) => call(A.menuGET, `http://localhost:3000/api/menu/${TRUCK}?event_id=${eventIdQ}${dashboard ? '&dashboard=1' : ''}`, undefined, { params: Promise.resolve({ truckId: TRUCK }) })

  // ══ 0 · THE DEAL, THROUGH THE EDITOR'S OWN SAVE ═══════════════════════════════════════════════════════════════════════════
  head('0 · "Fritta Duo test" saved through /api/manage upsert_bundle (the deal editor\'s save)')
  const [pizza] = await ro("select id, slug from menu_categories where truck_id = $1 and is_active and lower(name) = 'pizza'", [TRUCK])
  const [fritta] = await ro('select id, name, category_id, subcategory_id, is_active, price from menu_items_db where id = $1 and truck_id = $2', [FRITTA_ID, TRUCK])
  const [sides] = await ro('select id, slug from menu_categories where id = $1', [fritta?.category_id])
  t('test-truck has the Pizza category and the dish "Mozzarella fritta" (Sides › Mozzarella fritta)', !!pizza && fritta?.name === 'Mozzarella fritta' && fritta.is_active && !!fritta.subcategory_id && !!sides, fritta)
  const [balls] = await ro("select id, name, subcategory_id from menu_items_db where truck_id = $1 and name = 'Mozzarella balls' and is_active", [TRUCK])
  note(`"Mozzarella balls" (Dominic's) sits in the same sub-category: ${balls ? (balls.subcategory_id === fritta.subcategory_id ? 'yes' : 'no') : 'not on the menu'} — read only`)
  const [have] = await ro('select id from bundles_db where truck_id = $1 and name = $2', [TRUCK, DEAL])
  const base = { name: DEAL, description: '1 pizza + 2 Mozzarella fritta', bundle_price: 12.5, original_price: null, is_available: true, apply_to_new_events: false,
    slot_1_category: null, slot_2_category: null, slot_3_category: null, slot_4_category: null, slot_5_category: null, slot_6_category: null }
  // First a save with things the server must clean up: a dish of no truck, a dish beside its own whole sub-category, a request that
  // names the dish under the wrong category (the server takes the category and sub-category from the dish itself).
  const junk = await manage('upsert_bundle', { ...(have ? { id: have.id } : {}), ...base,
    slot_1_choices: [{ category_id: pizza.id }], slot_1_qty: 1,
    slot_2_choices: [{ category_id: pizza.id, item_id: FRITTA_ID }], slot_2_qty: 2,
    slot_3_choices: [{ category_id: sides.id, item_id: '00000000-0000-4000-8000-000000000000' }], slot_3_qty: 3,
    slot_4_choices: [{ category_id: sides.id, subcategory_id: fritta.subcategory_id }, { category_id: sides.id, item_id: FRITTA_ID }], slot_4_qty: 1,
    slot_5_choices: [], slot_6_choices: [] })
  const id = junk.body?.bundle?.id || have?.id
  t('saved (200)', junk.status === 200 && !!id, junk)
  const [j1] = await ro('select slot_2_choices, slot_2_category, slot_3_choices, slot_3_category, slot_4_choices from bundles_db where id = $1', [id])
  t('the dish is stored with ITS OWN category and sub-category, whatever the request said: {category_id: Sides, subcategory_id: Mozzarella fritta, item_id}', norm(j1.slot_2_choices) === norm([{ category_id: sides.id, subcategory_id: fritta.subcategory_id, item_id: FRITTA_ID }]) && j1.slot_2_category === sides.slug, j1)
  t('a dish of no truck is dropped: slot 3 "Not used" (choices, category null)', j1.slot_3_choices === null && j1.slot_3_category === null, j1)
  t('a dish ticked beside its own whole sub-category adds nothing: slot 4 keeps the sub-category only', norm(j1.slot_4_choices) === norm([{ category_id: sides.id, subcategory_id: fritta.subcategory_id }]), j1.slot_4_choices)
  // The real save (what the editor sends for 1 Pizza + 2 × Mozzarella fritta).
  const saved = await manage('upsert_bundle', { id, ...base,
    slot_1_choices: [{ category_id: pizza.id }], slot_1_qty: 1,
    slot_2_choices: [{ category_id: sides.id, subcategory_id: fritta.subcategory_id, item_id: FRITTA_ID }], slot_2_qty: 2,
    slot_3_choices: [], slot_3_qty: 1, slot_4_choices: [], slot_4_qty: 1, slot_5_choices: [], slot_6_choices: [] })
  const [row] = await ro('select * from bundles_db where id = $1', [id])
  t('stored: slot 1 = [{Pizza}] × 1 (slot_1_category "pizza"), slot 2 = [{Sides, Mozzarella fritta, item}] × 2 (slot_2_category = Sides\' slug), slots 3–6 unused',
    saved.status === 200 && norm(row.slot_1_choices) === norm([{ category_id: pizza.id }]) && row.slot_1_category === pizza.slug && row.slot_1_qty === 1
    && norm(row.slot_2_choices) === norm([{ category_id: sides.id, subcategory_id: fritta.subcategory_id, item_id: FRITTA_ID }]) && row.slot_2_category === sides.slug && row.slot_2_qty === 2
    && [3, 4, 5, 6].every(n => row[`slot_${n}_category`] === null && row[`slot_${n}_choices`] === null), { 1: [row.slot_1_category, row.slot_1_qty, row.slot_1_choices], 2: [row.slot_2_category, row.slot_2_qty, row.slot_2_choices], 3: [row.slot_3_category, row.slot_3_choices] })
  const on = await manage('update_event_deal', { eventId, bundleId: id, active: true })
  t('switched on for the "deals-1 test" event (Schedule\'s update_event_deal)', on.status === 200, on)

  // ══ 1 · WHAT THE PAGES GET ═════════════════════════════════════════════════════════════════════════════════════════════════
  head('1 · /api/menu — the customer page and Add order')
  const menu = await menuOf(eventId)
  const dmenu = await menuOf(eventId, true)
  const fd = (menu.body?.menu?.bundles || []).find(b => b.name === DEAL)
  t('customer menu: the deal arrives with deal_slots [1 × Pizza] [2 × the dish "Mozzarella fritta" (item_id)]', JSON.stringify(fd?.deal_slots) === JSON.stringify([{ qty: 1, choices: [{ category: 'Pizza', category_id: pizza.id }] }, { qty: 2, choices: [{ category: 'Sides', category_id: sides.id, item_id: FRITTA_ID, item: 'Mozzarella fritta' }] }]), fd?.deal_slots)
  t('Add order menu (dashboard=1): the same deal_slots', JSON.stringify((dmenu.body?.menu?.bundles || []).find(b => b.name === DEAL)?.deal_slots) === JSON.stringify(fd?.deal_slots))
  const items = menu.body?.menu?.items || []
  const fits = items.filter(i => i.category_id === sides.id && i.name === 'Mozzarella fritta')
  t('exactly one dish on the customer menu fills slot 2 (the picker shows it as Included)', fits.length === 1, items.filter(i => i.subcategory_id === fritta.subcategory_id).map(i => i.name))
  const margherita = items.find(i => i.name === 'Margherita')
  const picks = { 0: 'Margherita', 1: 'Mozzarella fritta', '1.01': 'Mozzarella fritta' }
  const orig = A.calculateDealOriginalPrice(picks, items)
  t(`the auto "Original price" (blank) is the picks' prices: Margherita ${margherita?.price} + 2 × Mozzarella fritta ${Number(fritta.price)} = ${orig}`, money(orig) === money(Number(margherita?.price) + 2 * Number(fritta.price)), orig)

  // ══ 2 · ORDERS ═════════════════════════════════════════════════════════════════════════════════════════════════════════════
  head('2 · orders: online (/api/orders/submit) and Add order (dashboard "manual")')
  const slotsRes = await call(A.slotsGET, `http://localhost:3000/api/slots/${TRUCK}?event_id=${eventId}`, undefined, { params: Promise.resolve({ truckId: TRUCK }) })
  const openSlots = (slotsRes.body?.slots || []).filter(s => s.available !== false && !s.full).map(s => s.collection_time || s.time).filter(Boolean)
  const slot = openSlots[Math.min(3, openSlots.length - 1)] || null
  note(`slots served: ${openSlots.length} open; using ${slot}`)
  const deal = { name: DEAL, price: 12.5, slots: picks, slotModifiers: {}, slotNotes: {} }
  const order = (name, deals) => ({ customerName: name, customerEmail: 'delivery-6@example.test', customerPhone: null, slot, eventDate: now.date, eventId, items: [], deals, discountCode: null, discountAmt: 0, subtotal: money(deals.reduce((s, d) => s + d.price, 0)), total: money(deals.reduce((s, d) => s + d.price, 0)), notes: null })
  const before = (await ro('select count(*)::int n from orders where truck_id = $1 and event_id = $2', [TRUCK, eventId]))[0].n
  const tamper = await submit(order('Fritta Tamper', [{ ...deal, slots: { ...picks, '1.01': 'Garlic bread' } }]))
  t('refused online: Garlic bread in the Mozzarella fritta slot — 400 deal_pick_invalid', tamper.status === 400 && tamper.body?.code === 'deal_pick_invalid' && /Fritta Duo test/.test(tamper.body?.error || ''), tamper.body)
  const tamperB = await submit(order('Fritta Tamper Balls', [{ ...deal, slots: { ...picks, 1: 'Mozzarella balls' } }]))
  t('refused online: "Mozzarella balls" (same sub-category, not the chosen dish) — 400 deal_pick_invalid', tamperB.status === 400 && tamperB.body?.code === 'deal_pick_invalid', tamperB.body)
  t('nothing stored for either', (await ro('select count(*)::int n from orders where truck_id = $1 and event_id = $2', [TRUCK, eventId]))[0].n === before)
  outbound.length = 0
  const o1 = await submit(order('Fritta Online', [deal]))
  const key1 = o1.body?.orderKey || o1.body?.order_key
  t('placed online (200)', o1.status === 200 && !!key1, o1)
  const [r1] = await ro('select id, deals, total, status from orders where order_key = $1', [key1])
  t('stored with the right picks: {"0": "Margherita", "1": "Mozzarella fritta", "1.01": "Mozzarella fritta"}, £12.50', r1 && JSON.stringify(r1.deals[0].slots) === JSON.stringify(picks) && Number(r1.total) === 12.5, r1)
  const mail = outbound.filter(o => o.host === 'api.brevo.com').find(m => m.body?.to?.[0]?.email === 'delivery-6@example.test')
  t('the confirmation (captured, never sent) lists "Fritta Duo test: Margherita, 2× Mozzarella fritta"', !!mail && mail.body.htmlContent.includes('Fritta Duo test: Margherita, 2× Mozzarella fritta'), mail ? mail.body.htmlContent.match(/Fritta Duo test[^<]{0,120}/)?.[0] : outbound.map(o => o.host))
  if (mail) fs.writeFileSync(path.join(OUT, 'email-fritta-online.html'), mail.body.htmlContent)
  const manual = (name, deals) => act('manual', { manualOrder: {
    order_key: undefined, provisional_id: null, buzzerNumber: null, customerName: name, customerPhone: null, customerEmail: null, slot, items: [], deals,
    discountAmt: 0, dealSavings: 0, total: money(deals.reduce((s, d) => s + d.price, 0)), subtotal: money(deals.reduce((s, d) => s + d.price, 0)), notes: null,
    event_id: eventId, event_date: now.date, override: true, capacityAcknowledged: true, confirmUnresolvedTotal: null, paymentTaken: false, paymentMethod: null,
  } })
  const mBad = await manual('Fritta Phone Tamper', [{ ...deal, slots: { ...picks, 1: 'Garlic bread' } }])
  t('refused from Add order: Garlic bread in the fritta slot — 400 deal_pick_invalid', mBad.status === 400 && mBad.body?.code === 'deal_pick_invalid', mBad.body)
  const m1 = await manual('Fritta Phone', [deal])
  t('placed from Add order (200)', m1.status === 200 && m1.body?.ok !== false, m1)
  const rows = await ro("select customer_name, deals, status from orders where truck_id = $1 and event_id = $2 and customer_name in ('Fritta Online','Fritta Phone') order by created_at desc", [TRUCK, eventId])
  const latest = n => rows.find(r => r.customer_name === n)
  t('both on the event with the same picks (the dashboard reads them from here)', ['Fritta Online', 'Fritta Phone'].every(n => latest(n) && JSON.stringify(latest(n).deals[0].slots) === JSON.stringify(picks)), rows.map(r => [r.customer_name, r.status, r.deals?.[0]?.slots]))
  t('no order for any refused basket', (await ro("select count(*)::int n from orders where truck_id = $1 and customer_name like 'Fritta%Tamper%'", [TRUCK]))[0].n === 0)

  // ══ 3 · SOLD OUT FOR THE EVENT ═════════════════════════════════════════════════════════════════════════════════════════════
  head('3 · Mozzarella fritta sold out for the event (the dashboard toggle), then back')
  const [prevRow] = await ro('select available, stock_count from event_item_stock where event_id = $1 and item_name = $2', [eventId, 'Mozzarella fritta'])
  note(`event_item_stock before: ${prevRow ? JSON.stringify(prevRow) : 'no row'}`)
  const off = await act('set_item_availability', { itemName: 'Mozzarella fritta', event_id: eventId, available: false })
  t('set sold out (set_item_availability, available false)', off.status === 200, off)
  const mOff = await menuOf(eventId), dOff = await menuOf(eventId, true)
  const names = m => (m.body?.menu?.bundles || []).map(b => b.name)
  t('customer menu: "Fritta Duo test" left out (the existing unavailable-deal pattern)', !names(mOff).includes(DEAL), names(mOff))
  t('Add order menu: left out too', !names(dOff).includes(DEAL), names(dOff))
  t('the dish itself shows sold out (available false)', (mOff.body?.menu?.items || []).find(i => i.name === 'Mozzarella fritta')?.available === false)
  const famStill = names(mOff).includes('Family Deal')
  note(`Family Deal (its slot is the whole sub-category, "Mozzarella balls" still in stock): ${famStill ? 'still offered' : 'left out'}`)
  const offOrder = await submit(order('Fritta While Sold Out', [deal]))
  t('an order on it while sold out is refused (nothing stored)', offOrder.status >= 400 && (await ro("select count(*)::int n from orders where truck_id = $1 and customer_name = 'Fritta While Sold Out'", [TRUCK]))[0].n === 0, [offOrder.status, offOrder.body?.code || offOrder.body?.error])
  fs.writeFileSync(path.join(OUT, 'sold-out-state.json'), JSON.stringify({ at: new Date().toISOString(), eventId, soldOut: true }) + '\n')
  // The screens may look at the sold-out page now (SOLD_OUT_HOLD_MS); then back.
  const hold = Number(process.env.SOLD_OUT_HOLD_MS || 0)
  if (hold > 0) { note(`holding sold out ${hold} ms for the screens`); await new Promise(r => setTimeout(r, hold)) }
  const back = await act('set_item_availability', { itemName: 'Mozzarella fritta', event_id: eventId, available: true })
  t('set back (available true)', back.status === 200, back)
  const mOn = await menuOf(eventId)
  t('"Fritta Duo test" offered again', names(mOn).includes(DEAL), names(mOn))
  const [nowRow] = await ro('select available, stock_count from event_item_stock where event_id = $1 and item_name = $2', [eventId, 'Mozzarella fritta'])
  t('event_item_stock: available true again', nowRow?.available === true, nowRow)
  fs.writeFileSync(path.join(OUT, 'sold-out-state.json'), JSON.stringify({ at: new Date().toISOString(), eventId, soldOut: false }) + '\n')

  // ══ 4 · A DELETED CHOSEN DISH HIDES THE DEAL (checked without deleting anything: a resolver run on the stored row) ══════════
  head('4 · a deleted chosen dish hides the deal (as a deleted category does, deals-1b)')
  const esb = require(path.join(REPO, 'node_modules/esbuild'))
  const pure = path.join(REPO, 'node_modules/.cache/delivery-6/resolve.cjs')
  await esb.build({ stdin: { contents: "export * from '@/lib/deal-slots-resolve'", resolveDir: REPO, loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: pure, alias: { '@': REPO }, logLevel: 'error' })
  const R = require(pure)
  const cats = await ro('select id, name, slug, is_active from menu_categories where truck_id = $1', [TRUCK])
  const subs = await ro('select id, category_id, name, is_active from menu_subcategories where truck_id = $1', [TRUCK])
  const all = await ro('select id, name, category_id, subcategory_id, is_active, is_available, stock_count from menu_items_db where truck_id = $1', [TRUCK])
  const live = R.resolveDealSlots(row, cats, subs, all)
  t('as stored, nothing is gone and the deal can be filled', live.every(s => !s.gone) && R.unavailableSlot(live, all.filter(i => i.is_active)) === null)
  const gone = R.resolveDealSlots(row, cats, subs, all.map(i => (i.id === FRITTA_ID ? { ...i, is_active: false } : i)))
  t('with the dish deleted (is_active false — simulated, nothing written): slot 2 is gone, named "Mozzarella fritta" → the deal is left out', !!gone[1].gone && R.warningName(gone[1]) === 'Mozzarella fritta' && R.unavailableSlot(gone, all)?.reason === 'gone', gone[1])
  t('…and an order naming it is refused ("gone")', R.checkDealPicks([deal], [{ ...row, name: DEAL }], cats, subs, all.filter(i => i.id !== FRITTA_ID))?.reason === 'gone')

  fs.writeFileSync(path.join(OUT, 'live.json'), JSON.stringify({ eventId, date: now.date, dealId: id, orders: { online: key1 } }, null, 1) + '\n')
  console.log(`\ndelivery-6 live: ${pass} passed, ${fail} failed`)
  fs.writeFileSync(path.join(OUT, 'live-log.txt'), log.join('\n') + `\n\noutbound answered here (never sent): ${JSON.stringify(outbound.map(o => o.host))}\ndelivery-6 live: ${pass} passed, ${fail} failed\n`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(String(e && e.stack || e).slice(0, 3000)); process.exit(1) })
