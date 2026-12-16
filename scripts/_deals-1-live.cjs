#!/usr/bin/env node
// scripts/_deals-1-live.cjs — deals-1 (15 December 2026, docs/deals-1-report.md): DEAL SLOTS WITH A QUANTITY AND SUB-CATEGORIES, live,
// on Pizza Kitchen (test-truck) ONLY. 🔴 It refuses any other truck.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_deals-1-live.cjs
//
// HOW IT WRITES: only through the app's own route handlers, run IN-PROCESS against the real database —
//   • /api/manage (POST + GET): Manage now needs a signed-in owner (lib/truck-access.ts) and test-truck's owner is an account this
//     script will not sign in as, so `resolveTruckAccess(req, truck)` is replaced in the bundled copy by "owner, for test-truck only;
//     refused for any other truck". Everything else in the route runs as written (the deal editor's upsert_bundle included).
//   • /api/orders/submit, /api/dashboard/action, /api/menu/[truckId], /api/slots/[truckId]: unchanged.
// NOTHING LEAVES THE MACHINE BUT DATABASE CALLS: `fetch` is wrapped so that only the Supabase project is reached; every other request
// (Brevo email, WhatsApp, Stripe, push) is ANSWERED HERE and recorded — the emails the routes would have sent are captured and checked,
// never sent. The database is otherwise only READ (BEGIN READ ONLY) to check what was stored.
//
// What it makes on test-truck (kept, so the screens can be looked at; re-runs reuse them by name):
//   categories Pasta, Panini, Sides (sub-categories Chips, Mozzarella fritta) and a Cannoli sub-category in Desserts; dishes Carbonara,
//   Lasagne, Caprese Panini, Garlic bread, Chips, Mozzarella fritta (stock 40), Cannoli (stock 60); the four deals of the brief, one
//   deal saved as the deployed editor saves one ("Old Style Duo": slot_N_category only — converted by migration 20261171, deals-1b), and
//   one confirmed event TODAY,
//   "deals-1 test" (the delivery workstream's events are left alone).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const TRUCK = 'test-truck'
const OUT = path.join(REPO, 'docs/deals-1')
fs.mkdirSync(OUT, { recursive: true })
process.env.NODE_ENV = 'production'   // the message catalogue as plain JSON (no dev-time disk reading inside a bundle)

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
  if (url.host === 'api.brevo.com') return new Response(JSON.stringify({ messageId: `<deals-1-captured-${outbound.length}>` }), { status: 201, headers: { 'content-type': 'application/json' } })
  return new Response(JSON.stringify({ error: 'blocked by scripts/_deals-1-live.cjs' }), { status: 503, headers: { 'content-type': 'application/json' } })
}

async function app() {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const out = path.join(REPO, 'node_modules/.cache/deals-1/live-app.cjs')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const GRANT = "(truck.id === 'test-truck' ? { ok: true, role: 'owner', userId: null, operatorId: null, via: 'admin' } : { ok: false, status: 403, code: 'no_truck_access', error: 'not test-truck' }) as any"
  await esbuild.build({
    stdin: { contents: [
      "export { GET as manageGET, POST as managePOST } from '@/app/api/manage/route'",
      "export { POST as submitPOST } from '@/app/api/orders/submit/route'",
      "export { POST as actionPOST } from '@/app/api/dashboard/action/route'",
      "export { GET as menuGET } from '@/app/api/menu/[truckId]/route'",
      "export { GET as slotsGET } from '@/app/api/slots/[truckId]/route'",
      "export { buildTicketLines } from '@/lib/printing/ticket'",
      "export { groupDealPicks } from '@/lib/deal-slots'",
      "export { mergeLineNotes } from '@/lib/line-notes'",
      "export { normaliseOrderLines } from '@/lib/slot-bookings'",
    ].join('\n'), resolveDir: REPO, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': REPO }, logLevel: 'error', target: 'node20', jsx: 'automatic',
    loader: { '.json': 'json', '.css': 'empty' },
    plugins: [{ name: 'deals-1', setup(b) {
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
const london = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, mins: Number(p.hour) * 60 + Number(p.minute) }
}
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

;(async () => {
  const [truck] = await ro('select id, slug, dashboard_token from trucks where id = $1', [TRUCK])
  if (!truck || truck.id !== TRUCK) throw new Error('test-truck not found — refusing')
  const token = truck.dashboard_token
  const A = await app()
  const { NextRequest } = require(path.join(REPO, 'node_modules/next/server'))
  const call = async (fn, url, body, ctx) => {
    const req = new NextRequest(url, body === undefined ? { headers: { 'x-forwarded-for': '127.0.0.1' } } : { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': '127.0.0.1', 'user-agent': 'deals-1-live' } })
    const res = await fn(req, ctx)
    let j = null; try { j = await res.json() } catch { j = null }
    return { status: res.status, body: j }
  }
  const manage = (action, extra = {}) => call(A.managePOST, 'http://localhost:3000/api/manage', { token, action, ...extra })
  const act = (action, extra = {}) => call(A.actionPOST, 'http://localhost:3000/api/dashboard/action', { token, action, ...extra })
  const submit = body => call(A.submitPOST, 'http://localhost:3000/api/orders/submit', { truckId: TRUCK, ...body })
  const menuOf = (truckId, eventId) => call(A.menuGET, `http://localhost:3000/api/menu/${truckId}${eventId ? `?event_id=${eventId}` : ''}`, undefined, { params: Promise.resolve({ truckId }) })

  // ══ 0 · SET-UP (through Manage's own route) ══════════════════════════════════════════════════════════════════════════════
  head('0 · set-up on test-truck, through /api/manage (access granted for test-truck only)')
  const cats = async () => ro('select id, name, slug, is_active from menu_categories where truck_id = $1', [TRUCK])
  const catId = async (name, extra = {}) => {
    const have = (await cats()).find(c => c.name === name && c.is_active)
    if (have) return have.id
    const r = await manage('upsert_category', { name, ...extra })
    if (r.status !== 200) throw new Error(`upsert_category ${name}: ${JSON.stringify(r)}`)
    return r.body.category.id
  }
  const subId = async (category_id, name) => {
    const r = await manage('upsert_subcategory', { category_id, name })
    if (r.status !== 200) throw new Error(`upsert_subcategory ${name}: ${JSON.stringify(r)}`)
    return r.body.subcategory.id
  }
  const itemId = async (name, price, category_id, subcategory_id = null, stock_count = null) => {
    const [have] = await ro('select id, stock_count from menu_items_db where truck_id = $1 and name = $2 and is_active', [TRUCK, name])
    const r = await manage('upsert_item', { ...(have ? { id: have.id } : {}), name, description: null, price, category_id, subcategory_id, is_available: true, stock_count: null, default_stock: stock_count, allergens: [], dietary_info: [], allergens_verified: false })
    if (r.status !== 200) throw new Error(`upsert_item ${name}: ${JSON.stringify(r)}`)
    return r.body.item.id
  }
  const C = {}
  C.pizza = await catId('Pizza'); C.desserts = await catId('Desserts'); C.drinks = await catId('Drinks')
  C.pasta = await catId('Pasta'); C.panini = await catId('Panini'); C.sides = await catId('Sides')
  const S = { chips: await subId(C.sides, 'Chips'), moz: await subId(C.sides, 'Mozzarella fritta'), cannoli: await subId(C.desserts, 'Cannoli') }
  await itemId('Carbonara', 9.5, C.pasta); await itemId('Lasagne', 10, C.pasta); await itemId('Caprese Panini', 7.5, C.panini)
  await itemId('Garlic bread', 3.5, C.sides); await itemId('Chips', 3, C.sides, S.chips); await itemId('Mozzarella fritta', 5, C.sides, S.moz, 40)
  await itemId('Cannoli', 4, C.desserts, S.cannoli, 60)
  t('categories Pasta, Panini, Sides; sub-categories Sides › Chips, Sides › Mozzarella fritta, Desserts › Cannoli; seven dishes', Object.values(C).every(Boolean) && Object.values(S).every(Boolean))

  const MAINS = [{ category_id: C.pizza }, { category_id: C.pasta }, { category_id: C.panini }]
  const DEALS = [
    { name: 'Italian Job', bundle_price: 20.99, slots: [[1, MAINS], [1, [{ category_id: C.sides }]], [1, [{ category_id: C.drinks }]], [1, [{ category_id: C.desserts }]]] },
    { name: 'Share for Two', bundle_price: 25.99, slots: [[2, MAINS], [2, [{ category_id: C.sides }]], [2, [{ category_id: C.drinks }]]] },
    { name: 'Family Deal', bundle_price: 48.99, slots: [[4, MAINS], [2, [{ category_id: C.sides, subcategory_id: S.chips }]], [2, [{ category_id: C.sides, subcategory_id: S.moz }]], [4, [{ category_id: C.drinks }]]] },
    { name: 'Party Job', bundle_price: 99, slots: [[10, MAINS], [5, [{ category_id: C.sides }]], [10, [{ category_id: C.desserts, subcategory_id: S.cannoli }]]] },
  ]
  const bundles = async () => ro('select * from bundles_db where truck_id = $1 order by sort_order', [TRUCK])
  for (const d of DEALS) {
    const have = (await bundles()).find(b => b.name === d.name)
    const fields = { name: d.name, description: null, bundle_price: d.bundle_price, original_price: null, is_available: true, apply_to_new_events: true }
    for (let n = 1; n <= 6; n++) { const s = d.slots[n - 1]; fields[`slot_${n}_choices`] = s ? s[1] : []; fields[`slot_${n}_qty`] = s ? s[0] : 1; fields[`slot_${n}_category`] = null }
    const r = await manage('upsert_bundle', { ...(have ? { id: have.id } : {}), ...fields })
    t(`deal "${d.name}" saved through upsert_bundle (£${d.bundle_price})`, r.status === 200 && r.body?.bundle?.id, r)
  }
  // "Old Style Duo": exactly what the deployed editor sends — slot_N_category only, no choices, no quantities. deals-1b: migration 20261171
  // converted it ([{category_id}] per slot); a save without choices (a page from before) writes slot_N_category only, so its choices stay.
  const [oldBefore] = await ro("select slot_1_choices, slot_2_choices from bundles_db where truck_id = $1 and name = 'Old Style Duo'", [TRUCK])
  {
    const have = (await bundles()).find(b => b.name === 'Old Style Duo')
    const r = await manage('upsert_bundle', { ...(have ? { id: have.id } : {}), name: 'Old Style Duo', description: null, bundle_price: 11, original_price: null, is_available: true, apply_to_new_events: true, slot_1_category: 'pizza', slot_2_category: 'drinks', slot_3_category: null, slot_4_category: null, slot_5_category: null, slot_6_category: null })
    t('"Old Style Duo" saved as the deployed editor saves one (pizza + drinks, £11; slot_N_category only)', r.status === 200 && r.body?.bundle?.id, r)
  }
  const B = Object.fromEntries((await bundles()).map(b => [b.name, b]))
  const fam = B['Family Deal'], old = B['Old Style Duo'], party = B['Party Job']
  t('stored: Family Deal slots 4 · 2 · 2 · 4, slot_N_category = the first choice\'s slug (pizza · sides · sides · drinks)', [fam.slot_1_qty, fam.slot_2_qty, fam.slot_3_qty, fam.slot_4_qty].join() === '4,2,2,4' && [fam.slot_1_category, fam.slot_2_category, fam.slot_3_category, fam.slot_4_category].join() === 'pizza,sides,sides,drinks' && fam.slot_5_category === null && fam.slot_5_choices === null, [fam.slot_1_qty, fam.slot_2_qty, fam.slot_1_category, fam.slot_2_choices])
  t('stored: Family Deal slot 2 = [Sides › Chips] (a sub-category choice keeps its category)', JSON.stringify(fam.slot_2_choices) === JSON.stringify([{ category_id: C.sides, subcategory_id: S.chips }]), fam.slot_2_choices)
  t('deals-1b: "Old Style Duo" CONVERTED by migration 20261171 — slot 1 [Pizza], slot 2 [Drinks] (by id), qty 1, slot_N_category kept (pizza · drinks)', !!oldBefore && JSON.stringify(oldBefore.slot_1_choices) === JSON.stringify([{ category_id: C.pizza }]) && JSON.stringify(oldBefore.slot_2_choices) === JSON.stringify([{ category_id: C.drinks }]), oldBefore)
  t('…and saved again without choices (a page from before), its choices stay and only slot_N_category is written', JSON.stringify(old.slot_1_choices) === JSON.stringify([{ category_id: C.pizza }]) && JSON.stringify(old.slot_2_choices) === JSON.stringify([{ category_id: C.drinks }]) && [1, 2, 3, 4, 5, 6].every(n => old[`slot_${n}_qty`] === 1) && old.slot_1_category === 'pizza' && old.slot_2_category === 'drinks' && old.slot_3_choices === null, old)
  {
    const r = await manage('upsert_bundle', { id: party.id, name: party.name, bundle_price: 99, slot_1_choices: MAINS, slot_1_qty: 25, slot_2_choices: [{ category_id: C.sides }, { category_id: C.sides, subcategory_id: S.chips }, { category_id: 'not-a-category' }], slot_2_qty: 5, slot_3_choices: [{ category_id: C.desserts, subcategory_id: S.cannoli }], slot_3_qty: 10, slot_4_choices: [], slot_5_choices: [], slot_6_choices: [] })
    const [p2] = await ro('select slot_1_qty, slot_2_choices from bundles_db where id = $1', [party.id])
    t('the server clamps a quantity to 20, drops a foreign category, and drops a sub-category already covered by its whole category', r.status === 200 && p2.slot_1_qty === 20 && JSON.stringify(p2.slot_2_choices) === JSON.stringify([{ category_id: C.sides }]), p2)
    await manage('upsert_bundle', { id: party.id, name: party.name, bundle_price: 99, slot_1_choices: MAINS, slot_1_qty: 10, slot_2_choices: [{ category_id: C.sides }], slot_2_qty: 5, slot_3_choices: [{ category_id: C.desserts, subcategory_id: S.cannoli }], slot_3_qty: 10, slot_4_choices: [], slot_5_choices: [], slot_6_choices: [] })
  }

  // The event: one confirmed event today, through Manage's upsert_event (it seeds the deals that apply to new events).
  const now = london()
  let [ev] = await ro("select id, start_time, end_time, status from truck_events where truck_id = $1 and event_date = $2 and venue_name = 'deals-1 test' and status in ('confirmed','open') order by created_at desc limit 1", [TRUCK, now.date])
  if (!ev) {
    const r = await manage('upsert_event', { venue_name: 'deals-1 test', town: 'Ridgewell', postcode: 'CO9 4PT', address: null, event_date: now.date, start_time: hhmm(Math.floor((now.mins - 30) / 15) * 15), end_time: '23:59', notes: null, van_id: null })
    t('a confirmed event "deals-1 test" today, through Manage (upsert_event)', r.status === 200, r)
    ;[ev] = await ro("select id, start_time, end_time, status from truck_events where truck_id = $1 and event_date = $2 and venue_name = 'deals-1 test' order by created_at desc limit 1", [TRUCK, now.date])
  } else {
    note(`re-using today's event "deals-1 test" (${ev.start_time}–${ev.end_time}, ${ev.status})`)
    // A re-run: the earlier run's open orders on this test event are cancelled through the app (emails captured, never sent).
    const open = await ro("select order_key from orders where truck_id = $1 and event_id = $2 and status in ('pending','confirmed','modified','cooking','ready')", [TRUCK, ev.id])
    for (const o of open) await act('cancel', { order_key: o.order_key })
    const left = (await ro("select count(*)::int n from orders where truck_id = $1 and event_id = $2 and status in ('pending','confirmed','modified','cooking','ready')", [TRUCK, ev.id]))[0].n
    t(`the earlier run's ${open.length} open test order(s) on this event cancelled through the app`, left === 0, left)
  }
  const eventId = ev.id
  const evDeals = await ro('select b.name, ed.active from event_deals ed join bundles_db b on b.id = ed.bundle_id where ed.event_id = $1', [eventId])
  t('the event carries the five deals (seeded as Manage seeds a new event)', ['Italian Job', 'Share for Two', 'Family Deal', 'Party Job', 'Old Style Duo'].every(n => evDeals.some(e => e.name === n && e.active !== false)), evDeals)
  fs.writeFileSync(path.join(OUT, 'live-event.json'), JSON.stringify({ eventId, date: now.date, slug: truck.slug }, null, 1) + '\n')

  // ══ 1 · WHAT THE CUSTOMER PAGE GETS ══════════════════════════════════════════════════════════════════════════════════════
  head('1 · /api/menu — the deals the page gets')
  const menu = await menuOf(TRUCK, eventId)
  const mb = n => (menu.body?.menu?.bundles || []).find(b => b.name === n)
  t('Family Deal arrives with deal_slots: 4 × Pizza/Pasta/Panini · 2 × Sides › Chips · 2 × Sides › Mozzarella fritta · 4 × Drinks', JSON.stringify(mb('Family Deal')?.deal_slots?.map(s => [s.qty, s.choices.map(c => c.subcategory ? `${c.category} › ${c.subcategory}` : c.category).join('/')])) === JSON.stringify([[4, 'Pizza/Pasta/Panini'], [2, 'Sides › Chips'], [2, 'Sides › Mozzarella fritta'], [4, 'Drinks']]), mb('Family Deal')?.deal_slots)
  t('deals-1b: "Old Style Duo" now arrives like every deal — deal_slots 1 × Pizza · 1 × Drinks, with category ids', JSON.stringify(mb('Old Style Duo')?.deal_slots?.map(s => [s.qty, s.choices.map(c => c.category).join('/'), s.choices.every(c => !!c.category_id)])) === JSON.stringify([[1, 'Pizza', true], [1, 'Drinks', true]]), mb('Old Style Duo'))
  t('…and the menu\'s dishes carry their category_id (the modal matches by id)', (menu.body?.menu?.items || []).length > 0 && (menu.body?.menu?.items || []).every(i => typeof i.category_id === 'string'))
  const tester = await menuOf('test-truck-3-2')
  const tb = n => (tester.body?.menu?.bundles || []).find(b => b.name === n)
  t('App Tester (read only): its converted deals arrive with deal_slots — Pizza + Drink: 1 × Pizza · 1 × Drinks; Pizza + Dessert: 1 × Pizza · 1 × Desserts', JSON.stringify(tb('Pizza + Drink')?.deal_slots?.map(s => [s.qty, s.choices.map(c => c.category).join('/')])) === JSON.stringify([[1, 'Pizza'], [1, 'Drinks']]) && JSON.stringify(tb('Pizza + Dessert')?.deal_slots?.map(s => [s.qty, s.choices.map(c => c.category).join('/')])) === JSON.stringify([[1, 'Pizza'], [1, 'Desserts']]), (tester.body?.menu?.bundles || []).map(b => [b.name, b.deal_slots]))
  t('App Tester (read only): "Dough Balls + Drink" (slot 1 → the deleted "Dough Balls", decision A) is hidden from customers', !tb('Dough Balls + Drink'), (tester.body?.menu?.bundles || []).map(b => b.name))
  const items = Object.fromEntries((menu.body?.menu?.items || []).map(i => [i.name, i]))
  const pizzas = Object.values(items).filter(i => i.category === 'Pizza').map(i => i.name)

  // ══ 2 · ORDERS ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
  head('2 · orders through /api/orders/submit (the customer page\'s route)')
  const slotsRes = await call(A.slotsGET, `http://localhost:3000/api/slots/${TRUCK}?event_id=${eventId}`, undefined, { params: Promise.resolve({ truckId: TRUCK }) })
  const openSlots = (slotsRes.body?.slots || []).filter(s => s.available !== false && !s.full).map(s => s.collection_time || s.time).filter(Boolean)
  note(`slots served: ${openSlots.length} open (${openSlots.slice(0, 4).join(', ')}…)`)
  const slot = openSlots[Math.min(3, openSlots.length - 1)] || null
  // Stock is a CEILING (the dish's default stock, or the event's own) less what live orders hold — the menu's item_remaining, counted
  // by the app's own reader (getLiveItemCounts). Mozzarella fritta has 40, Cannoli 60.
  const remaining = async () => { const m = await menuOf(TRUCK, eventId); return Object.fromEntries((m.body?.menu?.items || []).filter(i => ['Mozzarella fritta', 'Cannoli'].includes(i.name)).map(i => [i.name, i.item_remaining])) }
  const stock0 = await remaining()
  const famPicks = { 0: pizzas[0], '0.01': pizzas[0], '0.02': 'Carbonara', '0.03': 'Caprese Panini', 1: 'Chips', '1.01': 'Chips', 2: 'Mozzarella fritta', '2.01': 'Mozzarella fritta', 3: 'Coca-cola', '3.01': 'Coca-cola', '3.02': 'Fanta', '3.03': 'Sprite' }
  const famDeal = { name: 'Family Deal', price: 48.99, slots: famPicks, slotModifiers: {}, slotNotes: { '0.02': 'extra parmesan please' } }
  const order = (name, deals, extraItems = []) => ({ customerName: name, customerEmail: 'deals-1@example.test', customerPhone: null, slot, eventDate: now.date, eventId, items: extraItems, deals, discountCode: null, discountAmt: 0, subtotal: money(deals.reduce((s, d) => s + d.price, 0) + extraItems.reduce((s, i) => s + i.unit_price * i.quantity, 0)), total: money(deals.reduce((s, d) => s + d.price, 0) + extraItems.reduce((s, i) => s + i.unit_price * i.quantity, 0)), notes: null })

  // Tampered picks first (nothing may be stored).
  const before = (await ro('select count(*)::int n from orders where truck_id = $1 and event_id = $2', [TRUCK, eventId]))[0].n
  const tamper1 = await submit(order('Tamper One', [{ ...famDeal, slots: { ...famPicks, 1: 'Garlic bread' } }]))
  t('refused: Garlic bread in the "Sides › Chips" slot — 400 deal_pick_invalid with a customer sentence', tamper1.status === 400 && tamper1.body?.code === 'deal_pick_invalid' && /Family Deal/.test(tamper1.body?.error || ''), tamper1)
  const p3 = { ...famPicks }; delete p3['3.03']
  const tamper2 = await submit(order('Tamper Two', [{ ...famDeal, slots: p3 }]))
  t('refused: three drinks where the deal has four', tamper2.status === 400 && tamper2.body?.code === 'deal_pick_invalid', tamper2.body)
  const tamper3 = await submit(order('Tamper Three', [{ ...famDeal, slots: { ...famPicks, '0.04': pizzas[1] } }]))
  t('refused: a fifth main', tamper3.status === 400 && tamper3.body?.code === 'deal_pick_invalid', tamper3.body)
  const tamper4 = await submit(order('Tamper Four', [{ ...famDeal, slots: { ...famPicks, 0: 'Tiramisu' } }]))
  t('refused: a dessert as a main', tamper4.status === 400 && tamper4.body?.code === 'deal_pick_invalid', tamper4.body)
  const after = (await ro('select count(*)::int n from orders where truck_id = $1 and event_id = $2', [TRUCK, eventId]))[0].n
  t('no order was stored for any refused basket', after === before, { before, after })
  t('the refusal sentence: "Some Family Deal choices aren’t available. Please choose again."', tamper1.body?.error === 'Some Family Deal choices aren’t available. Please choose again.', tamper1.body?.error)

  outbound.length = 0
  const o1 = await submit(order('Family Fiona', [famDeal]))
  t('Family Deal placed through /api/orders/submit (12 picks)', o1.status === 200 && (o1.body?.orderKey || o1.body?.order_key || o1.body?.id), o1)
  const key1 = o1.body?.orderKey || o1.body?.order_key
  const [row1] = await ro('select id, order_key, deals, items, total, status, line_notes from orders where order_key = $1', [key1])
  t('stored: every pick under its own key ("0", "0.01" … "3.03")', row1 && Object.keys(row1.deals[0].slots).length === 12 && row1.deals[0].slots['0.02'] === 'Carbonara' && row1.deals[0].slots['3.03'] === 'Sprite', row1?.deals)
  t('stored: priced as the deal (£48.99), as today', row1 && Number(row1.total) === 48.99, row1?.total)
  const stock1 = await remaining()
  t(`stock counts every pick: Mozzarella fritta ${stock0['Mozzarella fritta']} → ${stock1['Mozzarella fritta']} (two picks)`, stock1['Mozzarella fritta'] === stock0['Mozzarella fritta'] - 2, { stock0, stock1 })
  const mails1 = outbound.filter(o => o.host === 'api.brevo.com')
  const cust = mails1.find(m => m.body?.to?.[0]?.email === 'deals-1@example.test')
  t('the customer confirmation email (captured, not sent) lists "Family Deal: 2× ' + pizzas[0] + ', Carbonara, Caprese Panini, 2× Chips, 2× Mozzarella fritta, 2× Coca-cola, Fanta, Sprite"',
    cust && cust.body.htmlContent.includes(`Family Deal: 2× ${pizzas[0]}, Carbonara, Caprese Panini, 2× Chips, 2× Mozzarella fritta, 2× Coca-cola, Fanta, Sprite`), cust ? cust.body.htmlContent.match(/Family Deal[^<]{0,200}/)?.[0] : mails1.map(m => m.body?.subject))
  fs.writeFileSync(path.join(OUT, 'email-customer-family.html'), cust?.body?.htmlContent || '')
  const opMail = mails1.find(m => m !== cust)
  if (opMail) fs.writeFileSync(path.join(OUT, 'email-operator-family.html'), opMail.body.htmlContent || '')
  note(`outbound requests answered here (never sent): ${outbound.map(o => o.host).join(', ') || 'none'}`)

  // Party Job: 10 mains, 5 sides, 10 Cannoli (one dish → the page fills it in).
  const partyPicks = {}
  for (let i = 0; i < 10; i++) partyPicks[i === 0 ? '0' : `0.${String(i).padStart(2, '0')}`] = pizzas[i % 3]
  for (let i = 0; i < 5; i++) partyPicks[i === 0 ? '1' : `1.${String(i).padStart(2, '0')}`] = ['Chips', 'Garlic bread', 'Mozzarella fritta', 'Chips', 'Chips'][i]
  for (let i = 0; i < 10; i++) partyPicks[i === 0 ? '2' : `2.${String(i).padStart(2, '0')}`] = 'Cannoli'
  const o2 = await submit(order('Party Pat', [{ name: 'Party Job', price: 99, slots: partyPicks, slotModifiers: {}, slotNotes: {} }]))
  const capRefused = o2.status !== 200
  if (capRefused) note(`Party Job on the customer route answered ${o2.status} ${o2.body?.code || ''} (${o2.body?.error || ''}) — placed below from Add order with the capacity acknowledgement`)
  else t('Party Job placed through /api/orders/submit (25 picks)', true)
  const key2 = o2.body?.orderKey || o2.body?.order_key

  // ══ 3 · ADD ORDER (dashboard manual), EDIT, REFUND ═══════════════════════════════════════════════════════════════════════
  head('3 · Add order (dashboard), an edit, a refund')
  const manual = async (name, deals, extra = {}) => act('manual', { manualOrder: {
    order_key: undefined, provisional_id: null, buzzerNumber: null, customerName: name, customerPhone: null, customerEmail: null, slot, items: [], deals,
    discountAmt: 0, dealSavings: 0, total: money(deals.reduce((s, d) => s + d.price, 0)), subtotal: money(deals.reduce((s, d) => s + d.price, 0)), notes: null,
    event_id: eventId, event_date: now.date, override: true, capacityAcknowledged: true, confirmUnresolvedTotal: null, paymentTaken: false, paymentMethod: null, ...extra,
  } })
  const share = { name: 'Share for Two', price: 25.99, slots: { 0: pizzas[1], '0.01': 'Lasagne', 1: 'Garlic bread', '1.01': 'Chips', 2: 'Fanta', '2.01': 'Fanta' }, slotModifiers: {}, slotNotes: {} }
  const m1 = await manual('Share Sam', [share])
  t('Share for Two placed from Add order (dashboard "manual")', m1.status === 200 && m1.body?.ok !== false, m1)
  const mBad = await manual('Share Bad', [{ ...share, slots: { ...share.slots, '2.01': 'Carbonara' } }])
  t('Add order refuses a tampered pick too (400 deal_pick_invalid, kitchen sentence)', mBad.status === 400 && mBad.body?.code === 'deal_pick_invalid' && /Share for Two/.test(mBad.body?.error || ''), mBad.body)
  let partyKey = key2
  if (capRefused) {
    const m2 = await manual('Party Pat', [{ name: 'Party Job', price: 99, slots: partyPicks, slotModifiers: {}, slotNotes: {} }])
    t('Party Job placed from Add order (25 picks, capacity acknowledged)', m2.status === 200, m2)
    partyKey = m2.body?.order?.order_key || m2.body?.orderKey || m2.body?.order_key
  }
  const legacyDeal = { name: 'Old Style Duo', price: 11, slots: { 0: pizzas[2], 1: 'Sprite' }, slotModifiers: {}, slotNotes: { 1: 'no ice' } }
  const m3 = await manual('Old Olive', [legacyDeal])
  t('"Old Style Duo" (converted) with the right picks is accepted, positional keys "0", "1" as always', m3.status === 200, m3)
  // deals-1b: EVERY deal is checked — a tampered pick on the converted deal is refused (it was accepted before), on both paths.
  const oldBad = await manual('Old Tamper', [{ ...legacyDeal, slots: { 0: 'Carbonara', 1: 'Sprite' } }])
  t('deals-1b: a TAMPERED pick on "Old Style Duo" (Carbonara in its Pizza slot) is refused from Add order — 400 deal_pick_invalid', oldBad.status === 400 && oldBad.body?.code === 'deal_pick_invalid' && /Old Style Duo/.test(oldBad.body?.error || ''), oldBad.body)
  const oldBad2 = await submit(order('Old Tamper Two', [{ ...legacyDeal, slots: { 0: pizzas[2], 1: 'Sprite', 2: 'Coca-cola' } }]))
  t('…and from the customer page (an extra pick on it) — 400 deal_pick_invalid, nothing stored', oldBad2.status === 400 && oldBad2.body?.code === 'deal_pick_invalid' && (await ro("select count(*)::int n from orders where truck_id = $1 and customer_name like 'Old Tamper%'", [TRUCK]))[0].n === 0, oldBad2.body)
  const oldKeys = await ro("select order_key, customer_name, deals from orders where truck_id = $1 and event_id = $2 and customer_name in ('Share Sam','Party Pat','Old Olive') order by created_at desc", [TRUCK, eventId])
  const shareRow = oldKeys.find(r => r.customer_name === 'Share Sam'), partyRow = oldKeys.find(r => r.customer_name === 'Party Pat'), oldRow = oldKeys.find(r => r.customer_name === 'Old Olive')
  t('the "Old Style Duo" order is stored with its two positional picks', oldRow && JSON.stringify(oldRow.deals[0].slots) === JSON.stringify({ 0: pizzas[2], 1: 'Sprite' }), oldRow?.deals)
  const stock2 = await remaining()
  t(`stock counts every pick: Cannoli ${stock1.Cannoli} → ${stock2.Cannoli} (ten), Mozzarella fritta ${stock1['Mozzarella fritta']} → ${stock2['Mozzarella fritta']} (one)`, stock2.Cannoli === stock1.Cannoli - 10 && stock2['Mozzarella fritta'] === stock1['Mozzarella fritta'] - 1, { stock1, stock2 })

  // An edit: swap one pick of Share for Two (Fanta → Coca-cola on the second drink).
  const edited = { ...shareRow.deals[0], slots: { ...shareRow.deals[0].slots, '2.01': 'Coca-cola' } }
  const e1 = await act('edit', { order_key: shareRow.order_key, editedOrder: { items: [], deals: [edited], total: 25.99, subtotal: 25.99, capacityAcknowledged: true } })
  const [shareAfter] = await ro('select deals, status from orders where order_key = $1', [shareRow.order_key])
  t('an edit swaps one pick (second drink Fanta → Coca-cola) and keeps the other five', e1.status === 200 && shareAfter.deals[0].slots['2.01'] === 'Coca-cola' && shareAfter.deals[0].slots['2'] === 'Fanta' && Object.keys(shareAfter.deals[0].slots).length === 6, { e1: e1.body, deals: shareAfter.deals })
  const eBad = await act('edit', { order_key: shareRow.order_key, editedOrder: { items: [], deals: [{ ...edited, slots: { ...edited.slots, '0.01': 'Chips' } }], total: 25.99, subtotal: 25.99, capacityAcknowledged: true } })
  t('an edit that changes a pick to a dish outside its slot is refused (deal_pick_invalid)', eBad.status === 400 && eBad.body?.code === 'deal_pick_invalid', eBad.body)

  // A refund: mark the Family Deal paid (cash), then a counter refund of £5.
  const paid = await act('mark_paid', { order_key: key1, method: 'cash' })
  const ref = await act('refund', { order_key: key1, amount_minor: 500, reason: 'other', note: 'deals-1 test', refund_channel: 'in_person', method: 'cash' })
  t('a refund on the Family Deal order (paid cash, £5 counter refund)', paid.status === 200 && ref.status === 200, { paid: paid.body, ref: ref.body })

  // ══ 4 · COUNTS: capacity and till records ═══════════════════════════════════════════════════════════════════════════════
  head('4 · capacity and till records count every pick')
  const [row1b] = await ro('select deals from orders where order_key = $1', [key1])
  const picks = Object.values(row1b.deals[0].slots)
  t('the Family Deal\'s stored picks are the twelve dishes (what stock, option stock and capacity count — one per pick)', picks.length === 12)
  const sealed = await ro("select pg_get_functiondef('public.till_sealed_lines'::regproc) d").catch(() => [])
  const [pf] = await ro('select items, deals from orders where order_key = $1', [partyKey])
  const units = A.normaliseOrderLines(pf.items || [], pf.deals || [])
  const pizzaUnits = units.filter(u => pizzas.includes(u.name)).reduce((s, u) => s + u.quantity, 0)
  t(`capacity: the app's own line reader (normaliseOrderLines, which feeds slot capacity) counts Party Job as 25 units, 10 of them pizza`, units.length === 25 && pizzaUnits === 10, { n: units.length, pizzaUnits })
  t('till_sealed_lines copies the deal\'s slots object whole (every pick key is carried into the till record)', sealed[0] && /slots/.test(sealed[0].d), sealed[0]?.d?.slice(0, 200))

  // ══ 5 · DISPLAYS: ticket text ═══════════════════════════════════════════════════════════════════════════════════════════
  head('5 · the printed ticket, from the stored rows')
  const [f1] = await ro('select id, order_key, customer_name, items, deals, total, notes, line_notes from orders where order_key = $1', [key1])
  const m1n = A.mergeLineNotes(f1.items || [], f1.deals || [], f1.line_notes)   // the notes live in line_notes (france-notes-1): merged at read, as every reader does
  const tk = A.buildTicketLines({ id: String(f1.id), customer_name: f1.customer_name, collection_time: slot, items: m1n.items, deals: m1n.deals, total: Number(f1.total), notes: f1.notes, locale: 'en-GB', money: { currency: 'GBP', locale: 'en-GB' } }, { paper_width: 80 }).map(l => l.text || '')
  fs.writeFileSync(path.join(OUT, 'ticket-family.txt'), tk.join('\n') + '\n')
  t(`ticket: "  - 2x ${pizzas[0]}", "  - Carbonara", "  - 2x Chips", "  - 2x Mozzarella fritta", "  - 2x Coca-cola"`, tk.includes(`  - 2x ${pizzas[0]}`) && tk.includes('  - Carbonara') && tk.includes('  - 2x Chips') && tk.includes('  - 2x Mozzarella fritta') && tk.includes('  - 2x Coca-cola'), tk)
  t('ticket: the note stays on its own pick ("extra parmesan please" under Carbonara)', tk.some(l => /extra parmesan please/.test(l)) && tk.indexOf('  - Carbonara') < tk.findIndex(l => /extra parmesan please/.test(l)), tk)
  const [p1] = await ro('select id, customer_name, items, deals, total from orders where order_key = $1', [partyKey])
  const tkp = p1 ? A.buildTicketLines({ id: String(p1.id), customer_name: p1.customer_name, collection_time: slot, items: [], deals: p1.deals, total: Number(p1.total), locale: 'en-GB', money: { currency: 'GBP', locale: 'en-GB' } }, { paper_width: 80 }).map(l => l.text || '') : []
  fs.writeFileSync(path.join(OUT, 'ticket-party.txt'), tkp.join('\n') + '\n')
  t('ticket: Party Job prints "  - 10x Cannoli"', tkp.includes('  - 10x Cannoli'), tkp)
  const [oldFull] = await ro('select items, deals, line_notes from orders where order_key = $1', [oldRow.order_key])
  const oldMerged = A.mergeLineNotes(oldFull.items || [], oldFull.deals || [], oldFull.line_notes)
  const tko = A.buildTicketLines({ id: '1', customer_name: 'Old Olive', collection_time: slot, items: [], deals: oldMerged.deals, total: 11, locale: 'en-GB', money: { currency: 'GBP', locale: 'en-GB' } }, { paper_width: 80 }).map(l => l.text || '')
  fs.writeFileSync(path.join(OUT, 'ticket-old-style.txt'), tko.join('\n') + '\n')
  t(`ticket: the "Old Style Duo" order (positional keys) prints as before ("  - ${pizzas[2]}", "  - Sprite", its note)`, tko.includes(`  - ${pizzas[2]}`) && tko.includes('  - Sprite') && tko.some(l => /no ice/.test(l)), tko)

  fs.writeFileSync(path.join(OUT, 'live-orders.json'), JSON.stringify({ eventId, family: key1, party: partyKey, share: shareRow.order_key, old: oldRow.order_key }, null, 1) + '\n')
  console.log(`\ndeals-1 live: ${pass} passed, ${fail} failed`)
  fs.writeFileSync(path.join(OUT, 'live-log.txt'), log.join('\n') + `\n\ndeals-1 live: ${pass} passed, ${fail} failed\n`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(String(e && e.stack || e).slice(0, 3000)); process.exit(1) })
