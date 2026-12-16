#!/usr/bin/env node
// scripts/_delivery-7-live.cjs — delivery-7 (16 December 2026, docs/delivery-7-report.md): THE PHONE-ORDER DELIVERY CHARGE AND AN
// EDITED CHARGE IN ADD ORDER, live, on Pizza Kitchen (test-truck) ONLY. 🔴 It refuses any other truck.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_delivery-7-live.cjs
//
// HOW IT WRITES: only through the app's own route handlers, run IN-PROCESS against the real database (as _delivery-6-live):
//   • /api/manage (POST): `resolveTruckAccess(req, truck)` is replaced in the bundled copy by "owner, for test-truck only; refused for any
//     other truck" — Settings › Delivery's own save (update_truck).
//   • /api/dashboard/action (Add order's "manual"), /api/orders/submit (the checkout), /api/dashboard (GET), /api/slots: unchanged,
//     except that test-truck's pay-at-truck delivery (lib/delivery/test-pay-at-truck.ts, testing only) is given the dev server's
//     environment in the bundled copy, as _delivery-5-live does. The file on disk is not changed.
// NOTHING LEAVES THE MACHINE BUT DATABASE CALLS and postcodes.io: emails are captured here, never sent.
//
// What it leaves on test-truck: the orders it places on "delivery test (Dominic)" (named "Seven …", cancelled at the end through the
// app's own cancel), and the phone-order charge switched back OFF (NULL) — whatever it was before is restored.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const TRUCK = 'test-truck'
const EVENT = process.env.EVENT || 'a30fe5b2-74c4-486d-a1d6-295a289f1bec'   // "delivery test (Dominic)", CO9 4PT
const OUT = path.join(REPO, 'docs/delivery-7')
fs.mkdirSync(OUT, { recursive: true })
process.env.NODE_ENV = 'production'   // the message catalogue as plain JSON (no dev-time disk reading inside a bundle)
const STAMP = new Date().toISOString().slice(11, 16).replace(':', '')
const PC = 'CO9 4RU'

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

const outbound = []
const realFetch = globalThis.fetch
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url)
  const supa = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || 'http://127.0.0.1:9')
  if (url.host === supa.host || url.host === 'api.postcodes.io') return realFetch(input, init)
  let body = null; try { body = init.body ? JSON.parse(String(init.body)) : null } catch { body = String(init.body).slice(0, 200) }
  outbound.push({ host: url.host, path: url.pathname, body })
  if (url.host === 'api.brevo.com') return new Response(JSON.stringify({ messageId: `<delivery-7-captured-${outbound.length}>` }), { status: 201, headers: { 'content-type': 'application/json' } })
  return new Response(JSON.stringify({ error: 'blocked by scripts/_delivery-7-live.cjs' }), { status: 503, headers: { 'content-type': 'application/json' } })
}

async function app() {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const out = path.join(REPO, 'node_modules/.cache/delivery-7/live-app.cjs')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const GRANT = "(truck.id === 'test-truck' ? { ok: true, role: 'owner', userId: null, operatorId: null, via: 'admin' } : { ok: false, status: 403, code: 'no_truck_access', error: 'not test-truck' }) as any"
  await esbuild.build({
    stdin: { contents: [
      "export { POST as managePOST } from '@/app/api/manage/route'",
      "export { POST as submitPOST } from '@/app/api/orders/submit/route'",
      "export { POST as actionPOST } from '@/app/api/dashboard/action/route'",
      "export { GET as dashboardGET } from '@/app/api/dashboard/route'",
      "export { GET as slotsGET } from '@/app/api/slots/[truckId]/route'",
      "export { buildTicketLines } from '@/lib/printing/ticket'",
      "export { mapOrderToTicket } from '@/lib/printing/mapOrderToTicket'",
    ].join('\n'), resolveDir: REPO, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': REPO }, logLevel: 'error', target: 'node20', jsx: 'automatic',
    loader: { '.json': 'json', '.css': 'empty' },
    plugins: [{ name: 'delivery-7', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'nh', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'so' ? '' : 'export async function cookies(){return {get(){return undefined},getAll(){return []},set(){}}}\nexport async function headers(){return new Map()}', loader: 'js' }))
      b.onLoad({ filter: /app\/api\/manage\/route\.ts$/ }, () => {
        const src = fs.readFileSync(path.join(REPO, 'app/api/manage/route.ts'), 'utf8')
        const n = src.split('await resolveTruckAccess(req, truck)').length - 1
        if (n !== 2) throw new Error(`expected the GET and POST access lines in app/api/manage/route.ts, found ${n}`)
        return { contents: src.split('await resolveTruckAccess(req, truck)').join(GRANT), loader: 'ts' }
      })
      b.onLoad({ filter: /lib\/delivery\/test-pay-at-truck\.ts$/ }, a => {
        const src = fs.readFileSync(a.path, 'utf8'); const FROM = 'env: Env = process.env as Env'
        if (src.split(FROM).length !== 2) throw new Error('lib/delivery/test-pay-at-truck.ts changed — update scripts/_delivery-7-live.cjs')
        return { contents: src.replace(FROM, "env: Env = { NODE_ENV: 'development' } as Env"), loader: 'ts' }
      })
    } }],
  })
  return require(out)
}

const item = (name, price, qty = 1) => ({ name, quantity: qty, unit_price: price, modifiers: [], cartKey: `${name}-${qty}` })
const sumOf = items => Math.round(items.reduce((s, i) => s + i.unit_price * i.quantity, 0) * 100) / 100
const london = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, mins: Number(p.hour) * 60 + Number(p.minute) }
}

;(async () => {
  const [truck] = await ro('select id, dashboard_token, delivery_on, delivery_fee_minor, delivery_free_from_minor, delivery_min_order_minor, delivery_phone_fee_minor from trucks where id = $1', [TRUCK])
  if (!truck || truck.id !== TRUCK) throw new Error('test-truck not found — refusing')
  const [ev] = await ro('select id, truck_id, status, event_date, start_time, end_time, postcode from truck_events where id = $1', [EVENT])
  if (!ev || ev.truck_id !== TRUCK) throw new Error('the event is not test-truck\'s — refusing')
  const token = truck.dashboard_token
  const startPhoneFee = truck.delivery_phone_fee_minor
  const now = london()
  const A = await app()
  const { NextRequest } = require(path.join(REPO, 'node_modules/next/server'))
  const call = async (fn, url, body, ctx) => {
    const req = new NextRequest(url, body === undefined ? { headers: { 'x-forwarded-for': '127.0.0.1' } } : { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': '127.0.0.1', 'user-agent': 'delivery-7-live' } })
    const res = await fn(req, ctx)
    let j = null; try { j = await res.json() } catch { j = null }
    return { status: res.status, body: j }
  }
  const manage = (action, extra = {}) => call(A.managePOST, 'http://localhost:3000/api/manage', { token, action, ...extra })
  const act = (action, extra = {}) => call(A.actionPOST, 'http://localhost:3000/api/dashboard/action', { token, action, ...extra })
  const submit = body => call(A.submitPOST, 'http://localhost:3000/api/orders/submit', { truckId: TRUCK, ...body })
  const orderRow = async name => (await ro(`select order_key, id, customer_name, source, order_type, status, total, total_minor, food_minor, delivery_fee_minor, delivery_fee_edited
    from orders where truck_id = $1 and event_id = $2 and customer_name = $3 order by created_at desc limit 1`, [TRUCK, EVENT, name]))[0]

  head('0 · test-truck only; the live trading trucks stay delivery off')
  note(`event "delivery test (Dominic)" ${String(ev.event_date).slice(0, 15)} ${ev.start_time}–${ev.end_time} (${ev.status}) at ${ev.postcode}; now ${now.date} ${String(Math.floor(now.mins / 60)).padStart(2, '0')}:${String(now.mins % 60).padStart(2, '0')}`)
  note(`test-truck: delivery ${truck.delivery_on}, charge ${truck.delivery_fee_minor}, free from ${truck.delivery_free_from_minor}, minimum ${truck.delivery_min_order_minor}, phone-order charge at start ${startPhoneFee}`)
  const liveTrucks = await ro("select slug, delivery_on, delivery_phone_fee_minor from trucks where slug in ('pizzeria-gusto', 'pizza-pasta-mondo-on-tour')")
  t('Pizzeria Gusto and Pizza Pasta Mondo On Tour: delivery_on false, no phone-order charge', liveTrucks.length === 2 && liveTrucks.every(r => r.delivery_on === false && r.delivery_phone_fee_minor == null), liveTrucks)

  head('1 · Settings › Delivery: the phone-order charge (update_truck, the card\'s own save)')
  for (const bad of [-1, 1.5, 'abc', 100000001]) {
    const r = await manage('update_truck', { data: { delivery_phone_fee_minor: bad } })
    t(`refused: ${JSON.stringify(bad)} → 400 "Check this value."`, r.status === 400 && r.body?.field === 'delivery_phone_fee_minor', r)
  }
  const on0 = await manage('update_truck', { data: { delivery_phone_fee_minor: 0 } })
  const [s0] = await ro('select delivery_phone_fee_minor from trucks where id = $1', [TRUCK])
  t('switch on → saved 0 (free for phone orders)', on0.status === 200 && s0.delivery_phone_fee_minor === 0, [on0, s0])

  head('2 · phone delivery orders (Add order → /api/dashboard/action "manual")')
  const addr = (extra = {}) => ({ street: '4 Mill Lane', flat: null, town: 'Ridgewell', postcode: PC, note: null, deliverAnyway: false, ...extra })
  const food = [item('Margherita', 10), item('Coca-cola', 1.5)]   // £11.50 — under free-from (£25)
  const manual = (name, delivery, email = null) => act('manual', { manualOrder: {
    order_key: undefined, provisional_id: null, buzzerNumber: null, customerName: name, customerPhone: '07700 900771', customerEmail: email,
    slot: null, items: food, deals: [], discountAmt: 0, dealSavings: 0, total: sumOf(food), subtotal: sumOf(food), notes: null,
    event_id: EVENT, event_date: now.date, override: true, capacityAcknowledged: true, confirmUnresolvedTotal: null, paymentTaken: false, paymentMethod: null,
    orderType: 'delivery', delivery, deliveryWindowAck: true,
  } })
  const nFree = `Seven Phone Free ${STAMP}`
  const pFree = await manual(nFree, addr())
  const rFree = await orderRow(nFree)
  t('phone order with the phone-order charge at 0: placed (200); stored charge 0, not edited, source manual, total = food £11.50',
    pFree.status === 200 && rFree && rFree.delivery_fee_minor === 0 && rFree.delivery_fee_edited === false && rFree.source === 'manual' && Number(rFree.total_minor) === 1150, [pFree.status, pFree.body?.error, rFree])

  for (const [label, fee] of [['a negative charge', -50], ['a fraction of a penny', 12.5], ['a typo (£100,000.00)', 10000000], ['a word', 'free']]) {
    const nm = `Seven Phone Tamper ${STAMP}`
    const r = await manual(nm, addr({ feeMinor: fee }))
    t(`staff path refuses ${label} (${JSON.stringify(fee)}) → 400 invalid`, r.status === 400 && r.body?.code === 'invalid', r)
  }
  t('no order stored for any refused charge', !(await orderRow(`Seven Phone Tamper ${STAMP}`)))

  const nEd = `Seven Phone Three-fifty ${STAMP}`
  outbound.length = 0
  const pEd = await manual(nEd, addr({ feeMinor: 350 }), 'delivery-7-phone@example.test')
  const rEd = await orderRow(nEd)
  t('phone order with the charge edited to £3.50: placed (200); stored 350, edited, total = £15.00',
    pEd.status === 200 && rEd && rEd.delivery_fee_minor === 350 && rEd.delivery_fee_edited === true && Number(rEd.total_minor) === 1500, [pEd.status, pEd.body?.error, rEd])
  const mailEd = outbound.find(o => o.host === 'api.brevo.com' && (o.body?.to || []).some(x => x.email === 'delivery-7-phone@example.test'))
  fs.writeFileSync(path.join(OUT, 'email-phone-edited.html'), mailEd?.body?.htmlContent || '(none captured)')
  const html = mailEd?.body?.htmlContent || ''
  t('email (rendered in-process, captured, never sent): the delivery line reads £3.50 and the total £15.00; no word "edited"', /£3\.50/.test(html) && /£15\.00/.test(html) && !/edited/i.test(html),
    { subject: mailEd?.body?.subject, delivery: html.match(/Delivery[^£]{0,200}£[\d.]+/)?.[0] })

  head('3 · the dashboard and the ticket read the edited charge')
  const dash = await call(A.dashboardGET, `http://localhost:3000/api/dashboard?token=${encodeURIComponent(token)}&event_id=${EVENT}`)
  const all = dash.body ? [...(dash.body.activeOrders || []), ...(dash.body.orders || []), ...(dash.body.doneToday || [])] : []
  const dEd = all.find(o => o.customer_name === nEd), dFree = all.find(o => o.customer_name === nFree)
  t('/api/dashboard: the edited order carries delivery_fee_minor 350 and delivery_fee_edited true; the free one 0', dEd?.delivery_fee_minor === 350 && dEd?.delivery_fee_edited === true && dFree?.delivery_fee_minor === 0, { status: dash.status, dEd: dEd && { fee: dEd.delivery_fee_minor, edited: dEd.delivery_fee_edited, total: dEd.total }, dFree: dFree && dFree.delivery_fee_minor })
  const ticket = order => { const tk = A.mapOrderToTicket({ order, truck: dash.body.truck, event: (dash.body.events || []).find(e => e.id === EVENT) || null, ledgerRows: dash.body.payments?.[order.order_key] ?? [], printedLabel: '17:00' }); return A.buildTicketLines(tk, { paper_width: 80 }).map(l => l.text || '').filter(Boolean) }
  const tEd = dEd ? ticket(dEd) : null, tFree = dFree ? ticket(dFree) : null
  fs.writeFileSync(path.join(OUT, 'ticket-phone-edited.txt'), (tEd || ['(not found)']).join('\n') + '\n')
  fs.writeFileSync(path.join(OUT, 'ticket-phone-free.txt'), (tFree || ['(not found)']).join('\n') + '\n')
  t('ticket text (80 mm): the edited order prints a delivery line of 3.50 and a total of 15.00; no word "edited"', !!tEd && tEd.some(l => /deliver/i.test(l) && /3\.50/.test(l)) && tEd.some(l => /total/i.test(l) && /15\.00/.test(l)) && !tEd.some(l => /edited/i.test(l)), tEd)

  head('4 · online delivery (the checkout → /api/orders/submit) never uses the phone-order charge')
  const slotsRes = await call(A.slotsGET, `http://localhost:3000/api/slots/${TRUCK}?event_id=${EVENT}`, undefined, { params: Promise.resolve({ truckId: TRUCK }) })
  const dw = slotsRes.body?.deliveryWindows
  const minsOf = s => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m }
  const win = m => { const x = Math.floor((m + (dw?.mins ?? 20)) / 30) * 30; return `${String(Math.floor(x / 60) % 24).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}` }
  const used = {}
  const pick = () => {
    for (const s of (slotsRes.body?.slots || [])) {
      const time = s.collection_time || s.time; if (!time || s.available === false || s.full) continue
      if (minsOf(time) < now.mins + 20) continue
      const k = win(minsOf(time)); const c = (dw?.counts?.[k] ?? 0) + (used[k] ?? 0)
      if (dw?.maxPer30 == null || c < dw.maxPer30) { used[k] = (used[k] ?? 0) + 1; return time }
    }
    return null
  }
  const onlineFood = [item('Margherita', 10), item('Nutella Pizza', 8)]   // £18 — over the £15 minimum, under free-from
  const online = (name, extra = {}, deliveryExtra = {}) => submit({ customerName: name, customerEmail: 'delivery-7@example.test', customerPhone: '07700 900772', slot: pick(), eventDate: now.date, eventId: EVENT,
    items: onlineFood, deals: [], discountCode: null, discountAmt: 0, subtotal: sumOf(onlineFood), total: sumOf(onlineFood), notes: null,
    orderType: 'delivery', delivery: { street: '4 Mill Lane', flat: null, town: 'Ridgewell', postcode: PC, note: null, ...deliveryExtra }, ...extra })
  const nOn = `Seven Online ${STAMP}`
  const oOn = await online(nOn)
  const rOn = await orderRow(nOn)
  t('online delivery order: placed; the normal £2.00 charge (phone-order charge 0 is not used), not edited, total £20.00',
    oOn.status === 200 && rOn && rOn.delivery_fee_minor === 200 && rOn.delivery_fee_edited === false && Number(rOn.total_minor) === 2000 && rOn.source !== 'manual', [oOn.status, oOn.body?.error, rOn])
  const nTam = `Seven Online Tamper ${STAMP}`
  const oTam = await online(nTam, { deliveryFeeMinor: 0, delivery_fee_minor: 0, delivery_fee_edited: true, feeMinor: 0 }, { feeMinor: 0, fee: 0 })
  const rTam = await orderRow(nTam)
  t('a checkout request sending its own charge (feeMinor 0 in delivery and at the top, delivery_fee_edited true) is IGNORED: £2.00, not edited',
    (oTam.status === 200 && rTam && rTam.delivery_fee_minor === 200 && rTam.delivery_fee_edited === false) || (oTam.status >= 400 && !rTam), [oTam.status, oTam.body?.error, rTam])

  head('5 · the phone-order charge switched back OFF (NULL = phone orders charged as online)')
  const off = await manage('update_truck', { data: { delivery_phone_fee_minor: startPhoneFee ?? null } })
  const [s1] = await ro('select delivery_phone_fee_minor from trucks where id = $1', [TRUCK])
  t(`restored to ${startPhoneFee == null ? 'NULL (off)' : startPhoneFee}`, off.status === 200 && s1.delivery_phone_fee_minor === (startPhoneFee ?? null), [off, s1])

  head('6 · the test orders cancelled through the app (kept, not deleted)')
  const mine = await ro("select order_key, customer_name, status from orders where truck_id = $1 and event_id = $2 and customer_name like $3 and status not in ('cancelled','rejected')", [TRUCK, EVENT, `Seven % ${STAMP}`])
  for (const o of mine) await act('cancel', { order_key: o.order_key })
  const left = await ro("select count(*)::int n from orders where truck_id = $1 and event_id = $2 and customer_name like $3 and status not in ('cancelled','rejected')", [TRUCK, EVENT, `Seven % ${STAMP}`])
  t(`${mine.length} order(s) cancelled, none left open`, left[0].n === 0, left)

  fs.writeFileSync(path.join(OUT, 'live.json'), JSON.stringify({ stamp: STAMP, event: EVENT, orders: { free: rFree?.order_key, edited: rEd?.order_key, online: rOn?.order_key, tamper: rTam?.order_key }, phoneFeeLeft: s1.delivery_phone_fee_minor }, null, 1) + '\n')
  console.log(`\ndelivery-7 live: ${pass} passed, ${fail} failed`)
  fs.writeFileSync(path.join(OUT, 'live-log.txt'), log.join('\n') + `\n\noutbound answered here (never sent): ${JSON.stringify(outbound.map(o => o.host))}\ndelivery-7 live: ${pass} passed, ${fail} failed\n`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(String(e && e.stack || e).slice(0, 3000)); process.exit(1) })
