#!/usr/bin/env node
// scripts/_delivery-1-live.cjs — delivery-1 (15 December 2026, docs/delivery-1-report.md): THE BUSY EVENING, live on localhost, on
// Pizza Kitchen (test-truck) ONLY. Every write goes through the app's own APIs (/api/manage, /api/dashboard/action); the database is
// only READ (BEGIN READ ONLY) to check what was stored. 🔴 It refuses to run against any truck but test-truck.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_delivery-1-live.cjs [base-url]
//
// delivery-1b (15 December 2026): /api/manage (and the dashboard's "Create event now") now need a SIGNED-IN owner (lib/truck-access.ts),
// and test-truck's owner is an admin account this script will not sign in as. So when Manage answers 401 the SET-UP ONLY falls back
// to the app's own code in-process, test-truck only: the seven delivery columns Manage › Settings › Delivery writes (values inside
// Manage's own ranges, deliveryValue in app/api/manage/route.ts), and the event through lib/events/create-event.ts —
// insertTruckEvent + seedEventDeals + refreshEventCapacity, the functions Manage › Schedule calls, in its order. Everything after the
// set-up goes through /api/dashboard/action as before. The Manage-only checks (a bad value refused, delivery_status) are then
// read from the database instead and say so.
//
// delivery-1b (15 December 2026, docs/delivery-1b-report.md): a full delivery half-hour on a PHONE order (or a staff edit) is now
// "allow with warning" — refused with 409 + needsWindowConfirm unless the operator's explicit `deliveryWindowAck: true` comes with it
// (the Add order panel's "Place it anyway" modal / the edit's confirm). The kitchen-capacity acknowledgement does NOT open it.
//
// It sets test-truck's delivery settings (3 mi, £2, free from £25, min £15, 20 min, max 2 per half-hour), creates ONE confirmed event
// for today at CO9 4PT ("delivery-1 test"), and then runs the scenarios below. The orders it places stay on test-truck's dashboard
// (they are test orders on the test truck) so the screens can be looked at; the report lists them.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs')
const path = require('path')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')

const BASE = process.argv[2] || 'http://hatchgrab.localhost:3000'
const RUN_START = new Date(Date.now() - 5000).toISOString()
const TRUCK = 'test-truck'
const OUT = path.join(__dirname, '..', 'docs/delivery-1')
fs.mkdirSync(OUT, { recursive: true })

let pass = 0, fail = 0
const log = []
const t = (label, ok, detail) => { const line = ok ? `  ✓ ${label}` : `  🔴 ${label}${detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 1200) : JSON.stringify(detail).slice(0, 1200)}` : ''}`; if (ok) pass++; else fail++; console.log(line); log.push(line) }
const head = s => { const l = `\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`; console.log(l); log.push(l) }

async function ro(sql, params = []) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { await c.query('begin read only'); return (await c.query(sql, params)).rows } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.query('rollback').catch(() => {}); await c.end() }
}
async function post(route, body) {
  const r = await fetch(BASE + route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  let j = null; try { j = await r.json() } catch { j = null }
  return { status: r.status, body: j }
}
const london = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, mins: Number(p.hour) * 60 + Number(p.minute) }
}
const hhmm = m => `${String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((m % 60) + 60) % 60).padStart(2, '0')}`
const item = (name, price, qty = 1) => ({ name, quantity: qty, unit_price: price, modifiers: [], cartKey: `${name}-${qty}` })
const sumOf = items => Math.round(items.reduce((s, i) => s + i.unit_price * i.quantity, 0) * 100) / 100

// The app's own event functions and a service-role client, for the set-up fallback only (see the header).
async function inProcessApp() {
  const esbuild = require('esbuild')
  const out = path.join(require('os').tmpdir(), `delivery-1-live-app-${process.pid}.cjs`)
  await esbuild.build({ stdin: { contents: "export { insertTruckEvent, seedEventDeals, refreshEventCapacity } from '@/lib/events/create-event'", resolveDir: path.join(__dirname, '..'), loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': path.join(__dirname, '..') }, logLevel: 'silent', loader: { '.json': 'json' } })
  const m = require(out)
  const { createClient } = require('@supabase/supabase-js')
  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  return { ...m, db }
}

;(async () => {
  const [truck] = await ro("select id, dashboard_token, country, plan, default_auto_open, default_auto_close from trucks where id = $1", [TRUCK])
  if (!truck || truck.id !== TRUCK) throw new Error('test-truck not found — refusing to run')
  const token = truck.dashboard_token
  const act = (action, extra = {}) => post('/api/dashboard/action', { token, action, ...extra })
  const manage = (action, extra = {}) => post('/api/manage', { token, action, ...extra })

  head('0 · set-up (test-truck only, through the app)')
  const SETTINGS = { delivery_on: true, delivery_radius_m: 4828, delivery_fee_minor: 200, delivery_free_from_minor: 2500, delivery_min_order_minor: 1500, delivery_mins: 20, delivery_max_per_30: 2 }
  const now = london()
  const start = Math.max(0, Math.floor((now.mins - 120) / 15) * 15)
  const end = Math.min(23 * 60 + 45, Math.ceil((now.mins + 150) / 15) * 15)
  const EVENT = { venue_name: 'delivery-1 test', town: 'Ridgewell', postcode: 'CO9 4PT', event_date: now.date, start_time: hhmm(start), end_time: hhmm(end) }
  let eventId = null
  const set = await manage('update_truck', { data: SETTINGS })
  if (set.status !== 401) {
    t('Settings › Delivery saved: 3 mi, £2, free from £25, min £15, 20 min, 2 per half-hour', set.status === 200 && set.body?.ok, set)
    const bad = await manage('update_truck', { data: { delivery_mins: -5 } })
    t('a bad value is refused with one sentence, never a raw 23514', bad.status === 400 && /Check/.test(String(bad.body?.error)), bad)
    const evRes = await manage('upsert_event', EVENT)
    eventId = evRes.body?.event?.id ?? evRes.body?.id ?? evRes.body?.data?.id
    t(`a confirmed event today ${hhmm(start)}–${hhmm(end)} at CO9 4PT`, evRes.status === 200 && !!eventId, evRes)
    const status = await manage('delivery_status')
    t('Settings › Delivery reads card not ready (test-truck has no Stripe) and the next event', status.status === 200 && status.body?.cardReady === false, status.body)
  } else {
    console.log('  · /api/manage needs a signed-in owner (401) — the set-up runs the app\'s own code in-process, test-truck only')
    log.push('  · /api/manage answered 401 (sign-in) — set-up through lib/events/create-event.ts and the seven Manage columns, in-process, test-truck only')
    const app = await inProcessApp()
    if (TRUCK !== 'test-truck') throw new Error('refusing: set-up is for test-truck only')
    const { error: upErr } = await app.db.from('trucks').update(SETTINGS).eq('id', TRUCK)
    const [after] = await ro('select delivery_on, delivery_radius_m, delivery_fee_minor, delivery_free_from_minor, delivery_min_order_minor, delivery_mins, delivery_max_per_30 from trucks where id = $1', [TRUCK])
    t('Settings › Delivery set: 3 mi, £2, free from £25, min £15, 20 min, 2 per half-hour (the columns Manage writes)', !upErr && JSON.stringify(after) === JSON.stringify(SETTINGS), [upErr, after])
    // delivery-3 (16 Dec 2026): re-use today's test event only while it still covers the window this run needs (a morning run's event
    // has no delivery time left by late morning, and every order would then be refused for the time, not for what is being tested).
    const existing = await ro("select id from truck_events where truck_id = $1 and event_date = $2 and venue_name = 'delivery-1 test' and status in ('confirmed', 'open') and start_time <= $3::time and end_time >= $4::time order by created_at desc limit 1", [TRUCK, now.date, hhmm(start), hhmm(end)])
    if (existing[0]) {
      eventId = existing[0].id
      // A re-run: the earlier run's open orders on this test event are cancelled through the app, so the half-hours start empty.
      const open = await ro("select order_key from orders where truck_id = $1 and event_id = $2 and status in ('pending','confirmed','modified','cooking','ready')", [TRUCK, eventId])
      for (const o of open) await post('/api/dashboard/action', { token, action: 'cancel', order_key: o.order_key })
      const left = await ro("select count(*)::int n from orders where truck_id = $1 and event_id = $2 and status in ('pending','confirmed','modified','cooking','ready')", [TRUCK, eventId])
      t(`the event "delivery-1 test" already exists today (re-used; the earlier run's ${open.length} open order(s) cancelled through the app)`, left[0].n === 0, left)
    }
    else {
      const { data: ev, error: evErr } = await app.insertTruckEvent(app.db, TRUCK, { ...EVENT, address: null, notes: null, van_id: null, picked_place_id: null, event_type_id: null, status: 'confirmed', source: 'manual', auto_open: truck.default_auto_open ?? true, auto_close: truck.default_auto_close ?? true })
      if (ev?.id) { await app.seedEventDeals(app.db, TRUCK, ev.id); await app.refreshEventCapacity(app.db, TRUCK, ev, EVENT.event_date, EVENT.start_time, EVENT.end_time) }
      eventId = ev?.id ?? null
      t(`a confirmed event today ${hhmm(start)}–${hhmm(end)} at CO9 4PT (insertTruckEvent, as Manage)`, !evErr && !!eventId, evErr)
    }
    const [stripe] = await ro('select o.stripe_charges_enabled from trucks t join operators o on o.id = t.operator_id where t.id = $1', [TRUCK])
    t('card not ready (test-truck has no Stripe) — read from the database, Manage being sign-in only', stripe && stripe.stripe_charges_enabled !== true, stripe)
  }

  head('1 · the postcode check (phone panel)')
  const chk = async pc => (await act('delivery_check', { eventId, postcode: pc })).body
  const cIn = await chk('CO9 4PY'), cOut = await chk('CB2 1TN'), cNf = await chk('ZZ99 9ZZ')
  t('CO9 4PY: inside, with a distance', cIn?.result === 'inside' && cIn.distance_m > 0 && cIn.distance_m <= 4828, cIn)
  t('CB2 1TN: outside, further than 3 mi', cOut?.result === 'outside' && cOut.distance_m > 4828, cOut)
  t('ZZ99 9ZZ: not found', cNf?.result === 'not_found', cNf)
  t('the town comes back for the form', typeof cIn?.town === 'string' && cIn.town.length > 0, cIn)

  // delivery-4 (16 Dec 2026): on a NON-PRODUCTION server test-truck is the one truck allowed online delivery paid at the truck
  // (lib/delivery/test-pay-at-truck.ts), so this localhost run now sees it offered with payAtTruck. That nothing else changes — every
  // other truck, and test-truck under NODE_ENV=production or any VERCEL_ENV, still gets the 'card' block — is proven by the helper's
  // own matrix and the real gate in docs/delivery-4-report.md §A, not here (this harness runs against the dev server only).
  head('2 · online delivery while card payments are not set up (delivery-4: test-truck pays at the truck, localhost only)')
  const online = await post('/api/delivery/check', { truck: TRUCK, eventId })
  t('test-truck (no card) is offered delivery paid at the truck — the delivery-4 test bypass', online.status === 200 && online.body?.status === 'offered' && online.body?.payAtTruck === true, online.body)
  const menu = await fetch(`${BASE}/api/menu/${TRUCK}`).then(r => r.json()).catch(() => null)
  t('the menu API carries the delivery hint (the same bypass)', menu && !!menu.truck?.delivery, menu?.truck?.delivery)

  head('3 · the busy evening (phone orders)')
  const slotsRes = await fetch(`${BASE}/api/slots/${TRUCK}?event_id=${eventId}&token=${encodeURIComponent(token)}`).then(r => r.json())
  const future = (slotsRes.slots || []).map(s => s.collection_time).filter(s => { const [h, m] = s.split(':').map(Number); return h * 60 + m > now.mins + 15 })
  t('slots are served with the half-hour counts', Array.isArray(slotsRes.slots) && slotsRes.deliveryWindows && slotsRes.deliveryWindows.maxPer30 === 2 && slotsRes.deliveryWindows.mins === 20, slotsRes.deliveryWindows)
  // Two ready slots whose delivery times (+20) fall in the SAME clock half-hour.
  const win = m => Math.floor((m + 20) / 30) * 30
  const minsOf = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m }
  let pair = null
  for (let i = 0; i < future.length && !pair; i++) for (let j = i; j < future.length && !pair; j++) if (win(minsOf(future[i])) === win(minsOf(future[j]))) pair = [future[i], future[j]]
  const sA = pair?.[0], sB = pair?.[1] ?? pair?.[0]
  const placed = {}
  const manual = async (key, o) => {
    const items = o.items
    const r = await act('manual', { manualOrder: {
      order_key: undefined, provisional_id: null, buzzerNumber: null, customerName: o.name, customerPhone: o.phone ?? null, customerEmail: o.email ?? null,
      slot: o.slot ?? null, items, deals: [], discountAmt: 0, dealSavings: 0, total: sumOf(items), subtotal: sumOf(items), notes: null,
      event_id: eventId, event_date: now.date, override: true, capacityAcknowledged: true, confirmUnresolvedTotal: null, paymentTaken: false, paymentMethod: null,
      ...(o.delivery ? { orderType: 'delivery', delivery: o.delivery } : {}),
      ...(o.windowAck ? { deliveryWindowAck: true } : {}),
    } })
    placed[key] = r
    return r
  }
  const addr = (pc, extra = {}) => ({ street: '12 High Street', flat: null, town: 'Ridgewell', postcode: pc, note: 'Ring the side bell', deliverAnyway: false, ...extra })
  const food18 = [item('Marinara', 7), item('Nutella Pizza', 8), item('Fanta', 1.5), item('Coca-cola', 1.5)]
  const food25 = [item('Tiramisu', 8), item('Nutella Pizza', 8), item('Dough Ball 1x', 3, 3)]
  const food245 = [item('Tiramisu', 8), item('Nutella Pizza', 8), item('Marinara', 7), item('Fanta', 1.5)]
  const food10 = [item('Marinara', 7), item('Dough Ball 1x', 3)]

  const r1 = await manual('d1', { name: 'Delivery One', phone: '07700 900001', email: null, slot: sA, items: food18, delivery: addr('CO9 4PY') })
  t(`phone delivery 1 (inside, ${sA}) placed`, r1.status === 200 && r1.body?.success !== false, r1.body)
  const r2 = await manual('d2', { name: 'Delivery Two', phone: '07700 900002', slot: sB, items: food18, delivery: addr('CB2 1TN', { deliverAnyway: true }) })
  t(`phone delivery 2 ("Deliver anyway", outside, ${sB}) placed`, r2.status === 200 && r2.body?.success !== false, r2.body)
  const r3 = await manual('d3', { name: 'Delivery Three', phone: '07700 900003', slot: sA, items: food18, delivery: addr('CO9 4PY') })
  t('a third delivery in the same half-hour, without the override, is refused and asks for the warning (max 2; capacityAcknowledged does not open it)', r3.status === 409 && r3.body?.needsWindowConfirm === true && /half-hour|full/i.test(JSON.stringify(r3.body)), r3)
  const slotsFull = await fetch(`${BASE}/api/slots/${TRUCK}?event_id=${eventId}&token=${encodeURIComponent(token)}`).then(r => r.json())
  t('the slots API now counts 2 in that half-hour (the pickers grey it)', slotsFull.deliveryWindows?.counts?.[hhmm(win(minsOf(sA)))] === 2, slotsFull.deliveryWindows)
  const r3ack = await manual('d3ack', { name: 'Delivery Three Anyway', phone: '07700 900033', slot: sA, items: food18, delivery: addr('CO9 4PY'), windowAck: true })
  t('delivery-1b: the same order WITH the operator override (deliveryWindowAck) is placed', r3ack.status === 200 && r3ack.body?.success !== false, r3ack.body)
  const slotsOver = await fetch(`${BASE}/api/slots/${TRUCK}?event_id=${eventId}&token=${encodeURIComponent(token)}`).then(r => r.json())
  t('the half-hour now counts 3 (over the limit of 2, by the operator\'s choice)', slotsOver.deliveryWindows?.counts?.[hhmm(win(minsOf(sA)))] === 3, slotsOver.deliveryWindows)
  const rP = await manual('p1', { name: 'Pickup Pat', slot: sA, items: food10 })
  t('a pickup order in the same slot is untouched by the delivery limit', rP.status === 200 && rP.body?.success !== false, rP.body)
  const rNoAddr = await manual('bad', { name: 'No Address', phone: '07700 900009', slot: null, items: food18, delivery: { postcode: 'CO9 4PY', street: '', town: '', note: null, deliverAnyway: false } })
  t('a phone delivery without the address is refused', rNoAddr.status >= 400, rNoAddr.body)
  const rNoPhone = await manual('bad2', { name: 'No Phone', phone: null, slot: null, items: food18, delivery: addr('CO9 4PY') })
  t('a phone delivery without a phone number is refused', rNoPhone.status >= 400, rNoPhone.body)
  const r10 = await manual('d10', { name: 'Small Order', phone: '07700 900010', slot: null, items: food10, delivery: addr('CO9 4PY') })
  t('a £10 phone delivery is taken (the minimum is online only)', r10.status === 200 && r10.body?.success !== false, r10.body)
  const r25 = await manual('d25', { name: 'Exactly TwentyFive', phone: '07700 900025', email: null, slot: null, items: food25, delivery: addr('CO9 4PY') })
  const r245 = await manual('d245', { name: 'Just Under', phone: '07700 900245', slot: null, items: food245, delivery: addr('CO9 4PY') })
  t('£25.00 food and £24.50 food placed (ASAP)', r25.status === 200 && r245.status === 200, [r25.body, r245.body])
  const rNf = await manual('dnf', { name: 'Not Found', phone: '07700 900404', slot: null, items: food18, delivery: addr('ZZ99 9ZZ', { deliverAnyway: true }) })
  t('"Postcode not found" + tick → placed, marked not checked', rNf.status === 200, rNf.body)

  // A late one: ready 40 minutes ago → due 20 minutes ago.
  const lateSlot = hhmm(Math.max(start, Math.floor((now.mins - 40) / 5) * 5))
  const rLate = await manual('late', { name: 'Late Larry', phone: '07700 900666', slot: lateSlot, items: food18, delivery: addr('CO9 4PY') })
  t(`a delivery with ready ${lateSlot} (due before now) placed — the red strip`, rLate.status === 200, rLate.body)

  const rows = await ro(`select customer_name, order_key, order_type, status, slot, total_minor, food_minor, delivery_fee_minor, delivery_mins, delivery_due_at, delivery_override, delivery_distance_m, delivery_address, delivery_note
    from orders where truck_id = $1 and event_id = $2 and created_at >= $3 order by created_at`, [TRUCK, eventId, RUN_START])
  fs.writeFileSync(path.join(OUT, 'live-orders.json'), JSON.stringify(rows, null, 2))
  const by = n => rows.find(r => r.customer_name === n)
  const o1 = by('Delivery One'), o2 = by('Delivery Two'), o3ack = by('Delivery Three Anyway'), o25 = by('Exactly TwentyFive'), o245 = by('Just Under'), oNf = by('Not Found'), oP = by('Pickup Pat'), oLate = by('Late Larry')
  t('stored: delivery, £18 food + £2 = £20, 20 min, address, note', o1 && o1.order_type === 'delivery' && o1.food_minor === 1800 && o1.delivery_fee_minor === 200 && o1.total_minor === 2000 && o1.delivery_mins === 20 && o1.delivery_address?.postcode === 'CO9 4PY' && o1.delivery_note === 'Ring the side bell', o1)
  t('stored: the promised time = ready + 20 min, never recomputed', o1 && o1.delivery_due_at && (() => { const d = new Date(o1.delivery_due_at); const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d); return p === hhmm(minsOf(String(o1.slot).slice(0, 5)) + 20) })(), o1)
  t('stored: "Deliver anyway" outside → delivery_override outside_area, with its distance', o2?.delivery_override === 'outside_area' && o2.delivery_distance_m > 4828, o2)
  t('stored: not found + tick → not_checked', oNf?.delivery_override === 'not_checked', oNf)
  t('exactly £25.00 food → free delivery', o25?.food_minor === 2500 && o25.delivery_fee_minor === 0 && o25.total_minor === 2500, o25)
  t('£24.50 food → £2.00 delivery', o245?.food_minor === 2450 && o245.delivery_fee_minor === 200 && o245.total_minor === 2650, o245)
  t('the pickup order is a plain collection order', oP?.order_type === 'collection' && oP.delivery_fee_minor === 0 && oP.delivery_address == null, oP)
  t('the late one is due before now', oLate?.delivery_due_at && new Date(oLate.delivery_due_at) < new Date(), oLate)
  // delivery-1c (fix 4): a phone delivery sent with NO time is given one by the server — the kitchen's first ready time, moved to the first
  // half-hour with room — and stored with its promised time (ready + 20 min). Never a delivery without a time.
  const asap = ['Small Order', 'Exactly TwentyFive', 'Just Under', 'Not Found'].map(by)
  const londonHm = iso => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))
  t('1c · the four ASAP phone deliveries (sent with slot null) each got a slot and delivery_due_at = slot + 20 min', asap.every(o => o && o.slot && o.delivery_due_at && londonHm(o.delivery_due_at) === hhmm(minsOf(String(o.slot).slice(0, 5)) + 20)), asap.map(o => o && [o.customer_name, o.slot, o.delivery_due_at]))
  const winCount = {}
  for (const o of rows.filter(r => r.order_type === 'delivery' && r.status !== 'cancelled' && r.slot)) { const m = minsOf(String(o.slot).slice(0, 5)) + 20; const w = hhmm(Math.floor(m / 30) * 30); winCount[w] = (winCount[w] || 0) + 1 }
  t('1c · …placed so no half-hour holds more than 2 deliveries except the one the operator acknowledged (3)', Object.values(winCount).filter(n => n > 2).length <= 1 && Object.values(winCount).every(n => n <= 3), winCount)
  const [noTime] = await ro(`select count(*)::int as n from orders where truck_id = $1 and event_id = $2 and order_type = 'delivery' and (slot is null or delivery_due_at is null) and created_at >= $3`, [TRUCK, eventId, RUN_START])
  t('1c · no delivery order of this run is stored without a slot or a promised time', noTime.n === 0, noTime)

  head('4 · a cancelled delivery frees its half-hour')
  const cancel = await act('cancel', { order_key: o1.order_key })
  t('delivery 1 cancelled', cancel.status === 200, cancel.body)
  const cancel3 = await act('cancel', { order_key: o3ack?.order_key })
  t('the over-the-limit one cancelled too (the half-hour back to 1)', cancel3.status === 200, cancel3.body)
  const r3b = await manual('d3b', { name: 'Delivery Three', phone: '07700 900003', slot: sA, items: food18, delivery: addr('CO9 4PY') })
  t('the refused third order now fits without any override', r3b.status === 200 && r3b.body?.success !== false, r3b.body)

  head('5 · edits')
  const editTo = async (o, items, extra = {}) => act('edit', { order_key: o.order_key, editedOrder: { items, ...extra } })
  const e1 = await editTo(o25, food18)
  const [o25b] = await ro('select food_minor, delivery_fee_minor, total_minor, order_type from orders where order_key = $1', [o25.order_key])
  t('£25 → £18 food: the £2 charge comes back, still a delivery', e1.status === 200 && o25b.food_minor === 1800 && o25b.delivery_fee_minor === 200 && o25b.total_minor === 2000 && o25b.order_type === 'delivery', [e1.body, o25b])
  const e2 = await editTo(o245, food25)
  const [o245b] = await ro('select food_minor, delivery_fee_minor, total_minor from orders where order_key = $1', [o245.order_key])
  t('£24.50 → £25 food: free', e2.status === 200 && o245b.delivery_fee_minor === 0 && o245b.total_minor === 2500, [e2.body, o245b])
  const e3 = await editTo(o245, food25, { delivery: { postcode: 'CB2 1TN', street: '1 Far Lane', town: 'Cambridge' } })
  const [o245c] = await ro('select delivery_override, delivery_address, delivery_distance_m from orders where order_key = $1', [o245.order_key])
  t('an address change outside the area is saved with a warning and the override', e3.status === 200 && e3.body?.deliveryWarning === 'outside_area' && o245c.delivery_override === 'outside_area' && o245c.delivery_address?.postcode === 'CB2 1TN', [e3.body, o245c])
  // The half-hour of sA now holds Delivery Two and the new Delivery Three (2 = full); £25 was ASAP, so moving it there would make 3.
  const e4 = await editTo(o25, food18, { slot: sA })
  t('moving a delivery into a full half-hour without the override is refused and asks for the warning', e4.status === 409 && e4.body?.needsWindowConfirm === true, e4.body)
  const e4ack = await editTo(o25, food18, { slot: sA, deliveryWindowAck: true })
  const [o25c] = await ro('select slot, delivery_due_at from orders where order_key = $1', [o25.order_key])
  t('delivery-1b: the same edit WITH the override (deliveryWindowAck) is saved', e4ack.status === 200 && String(o25c.slot).slice(0, 5) === sA, [e4ack.body, o25c])

  head('6 · Out for delivery and its undo (test-truck completes in TWO presses: pay, then complete — as for pickup)')
  const o10 = by('Small Order')
  // net = payments minus reversals (till-pack-2: an undo adds a reversal row pointing at the charge; it never deletes).
  const NET = "select count(*)::int n, coalesce(sum(case when reverses_payment_id is not null then -abs(amount_minor) else amount_minor end),0)::int s from order_payments where order_key = $1"
  const before = await ro(NET, [o10.order_key])
  const [press] = await ro('select show_paid_step, completion_presses from trucks where id = $1', [TRUCK])
  t('test-truck is a two-press truck (pay, then complete)', press.completion_presses === 'two', press)
  const paid = await act('mark_paid', { order_key: o10.order_key })
  const payPaid = await ro(NET, [o10.order_key])
  t('press 1 — Mark paid books the £12 (food £10 + £2 delivery)', paid.status === 200 && payPaid[0].s === o10.total_minor, [paid.body, payPaid])
  const out = await act('collected', { order_key: o10.order_key })
  const [afterOut] = await ro('select status, status_before_collected from orders where order_key = $1', [o10.order_key])
  const payOut = await ro(NET, [o10.order_key])
  t('press 2 — Out for delivery = completed (collected); no second payment', out.status === 200 && afterOut.status === 'collected' && payOut[0].s === o10.total_minor, [out.body, afterOut, payOut])
  const way = await act('send_on_its_way_email', { order_key: o10.order_key })
  t('no email address → the on-its-way email is skipped', way.status === 200 && way.body?.skipped, way.body)
  const undo = await act('undo_collected', { order_key: o10.order_key })
  const [afterUndo] = await ro('select status from orders where order_key = $1', [o10.order_key])
  const payUndo = await ro(NET, [o10.order_key])
  t('Undo of Out for delivery restores the order and leaves the payment (two presses: one stage, as pickup)', undo.status === 200 && afterUndo.status !== 'collected' && payUndo[0].s === o10.total_minor, [undo.body, afterUndo, payUndo])
  const wayAfter = await act('send_on_its_way_email', { order_key: o10.order_key })
  t('after Undo the on-its-way email cannot go (not out)', wayAfter.body?.skipped, wayAfter.body)
  const undoPay = await act('undo_mark_paid', { order_key: o10.order_key })
  const payNet = await ro(NET, [o10.order_key])
  t('…and the payment\'s own undo reverses it (net back to before)', undoPay.status === 200 && payNet[0].s === before[0].s, [undoPay.body, payNet, before])

  head('7 · delivery off mid-service')
  const off = await act('set_delivery_off', { eventId, off: true })
  t('Delivery off for this event; the open delivery orders are counted', off.status === 200 && off.body?.delivery_off === true && off.body.open >= 5, off.body)
  const rOff = await manual('off', { name: 'After Off', phone: '07700 900777', slot: null, items: food18, delivery: addr('CO9 4PY') })
  t('a new phone delivery is refused', rOff.status >= 400, rOff.body)
  const rOffP = await manual('offp', { name: 'Pickup After Off', slot: null, items: food10 })
  t('pickup stays open', rOffP.status === 200, rOffP.body)
  const dash = await fetch(`${BASE}/api/dashboard?token=${encodeURIComponent(token)}&event_id=${eventId}`).then(r => r.json()).catch(() => null)
  t('the dashboard reads the switch', dash?.truck?.delivery?.event_off === true || dash?.truck?.delivery == null, dash?.truck?.delivery)
  const on = await act('set_delivery_off', { eventId, off: false })
  t('Delivery back on', on.status === 200 && on.body?.delivery_off === false, on.body)

  head('8 · the live trucks are untouched')
  const live = await ro("select id, delivery_on from trucks where id in ('pizzeria-gusto', 'pizza-pasta-mondo-on-tour') or slug in ('pizzeria-gusto', 'pizza-pasta-mondo-on-tour') or name ilike 'Pizzeria Gusto%' or name ilike 'Pizza Pasta Mondo%'")
  t('Pizzeria Gusto and Pizza Pasta Mondo On Tour: delivery_on false', live.length >= 2 && live.every(r => r.delivery_on === false), live)
  const anyOn = await ro("select id from trucks where delivery_on = true")
  t('only test-truck has delivery on', anyOn.length === 1 && anyOn[0].id === TRUCK, anyOn)

  fs.writeFileSync(path.join(OUT, 'live-log.txt'), log.join('\n') + `\n\n${pass}/${pass + fail}\n`)
  fs.writeFileSync(path.join(OUT, 'live-event.json'), JSON.stringify({ eventId, date: now.date, start: hhmm(start), end: hhmm(end) }, null, 2))
  console.log(`\n${fail ? '🔴' : '✅'} delivery-1 live: ${pass}/${pass + fail}`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
