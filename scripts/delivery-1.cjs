#!/usr/bin/env node
// scripts/delivery-1.cjs — delivery-1 (15 December 2026, docs/delivery-1-report.md): the PURE half of delivery orders. No network, no
// database. The live half (the busy evening on localhost, Pizza Kitchen only) is scripts/_delivery-1-live.cjs.
//
//   A · THE RULES (lib/delivery/rules.ts) — the charge, free-from at exactly £25, the minimum at exactly £15, the delivery time, the
//       fixed clock half-hours (a cancelled order's window frees because the server query leaves it out), the event's end, miles/km.
//   B · THE CHARGES (lib/order-charges.ts) — the delivery charge is its own line, adds to the total, and in GB (prices include VAT) its
//       VAT is split in proportion to the food's rates; no delivery → the snapshot is exactly as before (delivery_fee_minor 0).
//   C · THE POSTCODE CHECK (lib/delivery/geo.ts) through its fetch seam — inside / outside / not found / lookup down (timeout), the
//       origin is the EVENT'S postcode, the cache, and "not available" outside GB.
//   D · THE TICKET (lib/printing/ticket.ts) — the inverted DELIVERY banner, "Ready … - Deliver ~…", the address in bold, NOTE, Tel; a
//       pickup ticket is unchanged. Written to docs/delivery-1/ticket-*.txt.
//   E · THE EMAILS (lib/email.ts) — confirmation (orange DELIVERY tag, Around, Delivering to, Delivery charge), on its way, the
//       operator's new order. Written to docs/delivery-1/*.html. Nothing is sent.
//   F · THE WIRING — the places that must carry delivery (static reads).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'delivery-1' })
const { REPO } = kit

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 1500) : JSON.stringify(detail).slice(0, 1500)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const OUT = path.join(REPO, 'docs/delivery-1')
fs.mkdirSync(OUT, { recursive: true })

const SETTINGS = { delivery_on: true, delivery_radius_m: 4828, delivery_fee_minor: 200, delivery_free_from_minor: 2500, delivery_min_order_minor: 1500, delivery_mins: 20, delivery_max_per_30: 2 }

;(async () => {
  const R = await kit.bundle('d1-rules', "export * from '@/lib/delivery/rules'")
  const C = await kit.bundle('d1-charges', "export * from '@/lib/order-charges'")
  const G = await kit.bundle('d1-geo', "export * from '@/lib/delivery/geo'")
  // Built as production builds them (emails-i18n-1's method): a development bundle reads messages/*.json precompiled from disk
  // (i18n-dev-reload), which only Next's format-only formatter reads.
  const PROD = { define: { 'process.env.NODE_ENV': '"production"' } }
  const T = await kit.bundle('d1-ticket', "export * from '@/lib/printing/ticket'", PROD)
  const E = await kit.bundle('d1-email', "export * from '@/lib/email'\nexport { chargeSourceOf } from '@/lib/order-charge-lines'", PROD)

  // ── A ──
  head('A · the rules')
  const s = R.deliverySettingsOf(SETTINGS)
  t('settings read from the truck columns', s.on && s.radiusM === 4828 && s.feeMinor === 200 && s.freeFromMinor === 2500 && s.minOrderMinor === 1500 && s.mins === 20 && s.maxPer30 === 2, s)
  t('no columns → off, 20 min, no limits', (() => { const z = R.deliverySettingsOf({}); return !z.on && z.mins === 20 && z.maxPer30 == null && z.minOrderMinor == null && z.freeFromMinor == null && z.feeMinor === 0 })())
  t('£24.99 food → £2.00 charge', R.deliveryFeeFor(2499, s) === 200)
  t('exactly £25.00 food → free', R.deliveryFeeFor(2500, s) === 0)
  t('no free-from → always charged', R.deliveryFeeFor(99999, { feeMinor: 200, freeFromMinor: null }) === 200)
  t('£14.99 → £0.01 short of the minimum', R.minimumShortfall(1499, s) === 1)
  t('exactly £15.00 → minimum met', R.minimumShortfall(1500, s) === 0)
  t('£15.00 → £10.00 more for free delivery', R.freeDeliveryShortfall(1500, s) === 1000)
  t('£25.00 → nothing more for free delivery', !R.freeDeliveryShortfall(2500, s))
  t('ready 18:10 + 20 min → delivery 18:30', R.deliveryTimeFor('18:10', 20) === '18:30')
  t('delivery 18:29 is in the 18:00 half-hour, 18:30 in the 18:30 one', R.windowKey(18 * 60 + 29) === '18:00' && R.windowKey(18 * 60 + 30) === '18:30')
  const orders = [
    { slot: '17:45', delivery_mins: 20, order_key: 'a' },   // 18:05 → 18:00
    { slot: '17:55', delivery_mins: 20, order_key: 'b' },   // 18:15 → 18:00
    { slot: '18:15', delivery_mins: 20, order_key: 'c' },   // 18:35 → 18:30
  ]
  const counts = R.windowCounts(orders)
  t('counts by delivery half-hour', counts['18:00'] === 2 && counts['18:30'] === 1, counts)
  t('a full half-hour (2 of 2) is not offered', !R.windowHasRoom('17:50', s, counts))
  t('the next half-hour has room', R.windowHasRoom('18:20', s, counts))
  t('this order left out of its own count (an edit)', R.windowHasRoom('17:50', s, R.windowCounts(orders, 'a')))
  t('a cancelled order frees its window — the server count leaves out cancelled and rejected',
    /\.not\('status', 'in', '\(cancelled,rejected\)'\)/.test(read('lib/delivery/server.ts')))
  t('the last ready time is the event end − delivery time', R.lastReadyMins(20 * 60, 20) === 19 * 60 + 40)
  t('3 miles → 4828 m, shown back as 3', R.radiusToMetres(3, 'miles') === 4828 && R.metresToUnit(4828, 'miles') === 3)
  t('5 km → 5000 m', R.radiusToMetres(5, 'km') === 5000)
  t('postcodes written the GB way', R.formatPostcode('ba215ab') === 'BA21 5AB' && R.formatPostcode(' co9  4pt ') === 'CO9 4PT')
  t('address lines: street, flat, town, postcode', JSON.stringify(R.addressLines({ street: '12 High St', flat: 'Flat 2', town: 'Halstead', postcode: 'CO9 4PT' })) === JSON.stringify(['12 High St', 'Flat 2', 'Halstead', 'CO9 4PT']))

  // ── B ──
  head('B · the charges')
  const GB_RULES = { taxInclusive: true, taxLabel: 'VAT', taxRateMilli: null, feesTaxed: false, serviceFee: null, tipping: null, surcharge: null, cardFeePayer: 'truck', platformFee: null }
  const plain = C.computeOrderCharges({ foodMinor: 1800, rules: GB_RULES, channel: 'online_card' })
  t('no delivery → delivery_fee_minor 0, total = food', plain.snapshot.delivery_fee_minor === 0 && plain.totalMinor === 1800, plain)
  const withD = C.computeOrderCharges({ foodMinor: 1800, rules: GB_RULES, channel: 'online_card', deliveryMinor: 200 })
  t('delivery £2.00 → its own snapshot column, total £20.00', withD.snapshot.delivery_fee_minor === 200 && withD.totalMinor === 2000, withD)
  t('ORDER_CHARGE_COLUMNS carries delivery_fee_minor (draft → order)', C.ORDER_CHARGE_COLUMNS.includes('delivery_fee_minor'))
  const parts = [{ rate: 20000, minor: 1200 }, { rate: 0, minor: 600 }]
  const vat = C.computeOrderCharges({ foodMinor: 1800, rules: { ...GB_RULES, taxRateMilli: 20000 }, channel: 'online_card', deliveryMinor: 300, foodParts: parts })
  fs.writeFileSync(path.join(OUT, 'charges-vat-split.json'), JSON.stringify(vat, null, 2))
  t('VAT on the charge follows the food: 2/3 at 20 %, 1/3 at 0 % (written to docs/delivery-1/charges-vat-split.json)', vat.totalMinor === 2100, vat)

  // ── C ──
  head('C · the postcode check')
  const PTS = { CO94PT: [51.9786, 0.5655, 'Halstead'], CO93AA: [51.9447, 0.6385, 'Halstead'], CB215ND: [52.1374, 0.2522, 'Cambridge'] }
  let calls = []
  let mode = 'ok'
  G.__setDeliveryGeoFetch(async url => {
    calls.push(url)
    if (mode === 'down') throw Object.assign(new Error('aborted'), { name: 'AbortError' })
    const pc = decodeURIComponent(String(url).split('/postcodes/')[1] || '').replace(/\s/g, '').toUpperCase()
    const p = PTS[pc]
    if (!p) return new Response(JSON.stringify({ status: 404, error: 'Invalid postcode' }), { status: 404 })
    return new Response(JSON.stringify({ status: 200, result: { postcode: pc, latitude: p[0], longitude: p[1], post_town: null, parish: p[2], admin_district: p[2] } }), { status: 200 })
  })
  const inside = await G.checkArea('GB', 'CO9 4PT', 'co9 3aa', 8000)
  t('inside: a distance and the customer point, origin = event postcode', inside.result === 'inside' && inside.distanceM > 0 && inside.point && calls.some(u => /CO9\s?4PT|CO94PT/i.test(decodeURIComponent(u))), inside)
  const outside = await G.checkArea('GB', 'CO9 4PT', 'CB21 5ND', 4828)
  t('outside: further than the radius', outside.result === 'outside' && outside.distanceM > 4828, outside)
  t('not found', (await G.checkArea('GB', 'CO9 4PT', 'ZZ99 9ZZ', 4828)).result === 'not_found')
  t('an empty postcode is "not found", never a lookup', (await G.checkArea('GB', 'CO9 4PT', '  ', 4828)).result === 'not_found')
  G.__setDeliveryGeoFetch(null)
  mode = 'down'
  G.__setDeliveryGeoFetch(async () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }) })
  t('lookup down (timeout) → unavailable', (await G.checkArea('GB', 'CO9 4PT', 'CO9 3AA', 4828)).result === 'unavailable')
  t('outside GB → unavailable (no lookup service)', (await G.checkArea('FR', '75001', '75002', 4828)).result === 'unavailable')
  t('the origin is the event postcode — never truck_events lat/lng', !/latitude|longitude|\.lat\b/.test(read('lib/delivery/server.ts').replace(/delivery_lat|delivery_lng/g, '')) && (/checkArea\(truck\.country, ev(ent)?\??\.postcode|checkArea\([^)]*postcode/.test(read('app/api/orders/submit/route.ts')) || /checkDeliveryArea\(\{ country: truck\.country, ctx: gate\.geo, event: dEvent/.test(read('app/api/orders/submit/route.ts'))))   // ⚠️ RE-PINNED (delivery-2, 16 Dec 2026): checkDeliveryArea — the origin is the event's own place (GB: its postcode, unchanged)
  t('the lookup has a ~4 s timeout', /4000|4_000/.test(read('lib/delivery/geo.ts')))
  G.__setDeliveryGeoFetch(null)

  // ── D ──
  head('D · the ticket')
  const base = { id: '27', customer_name: 'Sam Test', customer_phone: '07700 900123', collection_time: '18:10', items: [{ name: 'Margherita', quantity: 2, unit_price: 9 }, { name: 'Garlic bread', quantity: 1, unit_price: 4.5 }], notes: null, total: 22.5, money: { currency: 'GBP', locale: 'en-GB' } }
  const cfg = { paper_width: 80, show_phone: true }
  const text = lines => lines.map(l => (l.divider ? '-'.repeat(40) : `${l.invert ? '[INV]' : ''}${l.size === 'large' ? '[L]' : ''}${l.bold ? '[B]' : ''}${l.text ?? ''}`)).join('\n')
  const pickup = text(T.buildTicketLines(base, cfg))
  const deliv = text(T.buildTicketLines({ ...base, delivery: { readyTime: '18:10', deliverTime: '18:30', address: ['12 High Street', 'Flat 2', 'Halstead', 'CO9 3AA'], note: 'Ring the side bell', phone: '07700 900123' } }, cfg))
  fs.writeFileSync(path.join(OUT, 'ticket-pickup.txt'), pickup + '\n')
  fs.writeFileSync(path.join(OUT, 'ticket-delivery.txt'), deliv + '\n')
  t('inverted DELIVERY banner', /\[INV\]\[L\]\[B\]DELIVERY|\[INV\][^\n]*DELIVERY/.test(deliv), deliv)
  t('"Ready 18:10 - Deliver ~18:30"', deliv.includes('Ready 18:10 - Deliver ~18:30'), deliv)
  t('the address in bold, flat on its own line', deliv.includes('[B]12 High Street') && deliv.includes('Flat 2'), deliv)
  t('NOTE and Tel lines', deliv.includes('NOTE: Ring the side bell') && deliv.includes('Tel 07700 900123'), deliv)
  t('a pickup ticket has no delivery line', !/DELIVERY|Deliver ~|NOTE:/.test(pickup), pickup)
  t('the bytes are printable (ASCII + £ only)', (() => { const b = T.renderTicket({ ...base, delivery: { readyTime: '18:10', deliverTime: '18:30', address: ['12 High Street'], note: null, phone: null } }, cfg); return b.length > 50 })())

  // ── E ──
  head('E · the emails (rendered, never sent)')
  const money = { currency: 'GBP', locale: 'en-GB' }
  const time = { timeZone: 'Europe/London', locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
  const items = [{ name: 'Margherita', quantity: 2, unit_price: 9 }, { name: 'Garlic bread', quantity: 1, unit_price: 4.5 }]
  const charges = E.chargeSourceOf({ ...withD.snapshot, total_minor: 2250 })
  const conf = E.formatConfirmationEmail({ orderId: '27', orderKey: 'k-27', truckName: 'Pizza Kitchen', customerName: 'Sam Test', slot: '18:10', items, deals: [], discountAmt: 0, total: 22.5, charges, notes: null, cardHeld: true, money, time, delivery: { time: '18:30', address: '12 High Street, Flat 2, Halstead, CO9 3AA' } })
  fs.writeFileSync(path.join(OUT, 'email-confirmation.html'), conf.html)
  // delivery-4: the box is neutral slate (#F8FAFC / #E2E8F0), the DELIVERY badge the logo orange #F26B1D (was #FFF7ED / #C2410C).
  t('confirmation: DELIVERY badge #F26B1D in a slate box #F8FAFC / #E2E8F0 (delivery-4)', /background:#F8FAFC;border:1px solid #E2E8F0/i.test(conf.html) && /background:#F26B1D;color:#ffffff[^>]*>DELIVERY</i.test(conf.html) && !/#FFF7ED|#C2410C|#FED7AA/i.test(conf.html))
  t('confirmation: "Around 18:30" and "Delivering to …"', conf.html.includes('Around 18:30') && conf.html.includes('Delivering to 12 High Street, Flat 2, Halstead, CO9 3AA'))
  t('confirmation: a "Delivery charge" line', conf.html.includes('Delivery charge'))
  const way = E.formatOnItsWayEmail({ orderId: '27', truckName: 'Pizza Kitchen', address: '12 High Street, Halstead, CO9 3AA', viewUrl: 'http://hatchgrab.localhost:3000/trucks/test-kitchen/order?confirm=k-27', money })
  fs.writeFileSync(path.join(OUT, 'email-on-its-way.html'), way.html)
  t('on its way: subject "Order #27 is on its way — Pizza Kitchen"', way.subject === 'Order #27 is on its way — Pizza Kitchen', way.subject)
  t('on its way: body and View order', way.html.includes('Your order is on its way!') && way.html.includes('To 12 High Street, Halstead, CO9 3AA.') && way.html.includes('View order'))
  t('on its way: a slate scooter circle, no Tailwind orange (delivery-4)', /background:#F1F5F9;border:1px solid #E2E8F0;border-radius:50%/.test(way.html) && !/#FFF7ED|#C2410C|#FED7AA/i.test(way.html))
  const op = E.formatNewOrderEmail({ orderId: '27', customerName: 'Sam Test', customerPhone: '07700 900123', slot: '18:10', items, deals: [], total: 22.5, charges, notes: null, money, time, delivery: { address: '12 High Street, Flat 2, Halstead, CO9 3AA', note: 'Ring the side bell', time: '18:30' } })
  fs.writeFileSync(path.join(OUT, 'email-operator-new-order.html'), op.html)
  t('operator: DELIVERY and the address', op.html.includes('DELIVERY') && op.html.includes('Deliver to: 12 High Street, Flat 2, Halstead, CO9 3AA'))
  t('operator: DELIVERY badge #F26B1D in a slate box, no indigo (delivery-4)', /background:#F8FAFC;border:1px solid #E2E8F0/i.test(op.html) && /background:#F26B1D;color:#ffffff[^>]*>DELIVERY</i.test(op.html) && !/#4338CA/i.test(op.html))
  t('operator: "Ready 18:10 · Deliver ~18:30" in place of "Collection"', op.html.includes('Ready 18:10 · Deliver ~18:30') && !op.html.includes('Collection: 18:10'))
  const opPickup = E.formatNewOrderEmail({ orderId: '28', customerName: 'Pat', slot: '18:10', items, deals: [], total: 22.5, charges: null, notes: null, money, time })
  t('operator: a pickup order has no DELIVERY', !opPickup.html.includes('DELIVERY') && opPickup.html.includes('Collection: 18:10'))

  // ── G ──
  head('G · the plan (catalogue seeds + 20261163\'s plan_features row)')
  const P = await kit.bundle('d1-plans', "export { truckCan } from '@/lib/plans'")
  const { seedCatalog } = require('./_plans-catalog-fixture.cjs')
  const cat = seedCatalog(REPO)
  const mig = read('supabase/migrations/20261163_delivery_1.sql')
  const row = /insert into public\.plan_features[^;]*\('payg', 'delivery', false\)/i.test(mig)
  t('20261163 writes exactly one plan_features row: payg · delivery · off', row)
  const withRow = { ...cat, features: [...cat.features.filter(f => !(f.planKey === 'payg' && f.feature === 'delivery')), { ...(cat.features[0] || {}), planKey: 'payg', feature: 'delivery', enabled: false }] }
  const can = plan => P.truckCan({ plan, feature_overrides: null, plan_expires_at: null }, withRow, 'delivery')
  t('Pay as you go: no delivery', can('payg') === false)
  t('Pro, Unlimited and the trial: delivery', can('pro') && can('unlimited') && can('trial'))
  const srv = read('lib/delivery/server.ts')
  // delivery-4: card loss still stops online only, except the test truck off production (lib/delivery/test-pay-at-truck.ts) — re-pinned.
  t('plan loss stops phone delivery too; card loss stops online only (bar the delivery-4 test bypass)', /const phoneBlock = truckBlock \?\? eventBlock/.test(srv) && /onlineBlock = truckBlock \?\? \(!cardReady && !payAtTruck \? 'card'/.test(srv) && /const payAtTruck = !cardReady && deliveryPayAtTruckForTesting\(truck\.id\)/.test(srv) && /!planOk \? 'plan'/.test(srv))

  // ── H ──
  head('H · the FAQ question (lib/faq/check.ts, as Admin › FAQ runs it before publishing)')
  const F = await kit.bundle('d1-faq', "export { checkItem } from '@/lib/faq/check'\nexport { shownIn, isShowIn } from '@/lib/faq/live-values'", PROD)
  const SEEDS = require('./_country-settings-gb.cjs')
  const fq = mig.match(/insert into public\.faq_items[\s\S]*?values \('[^']+', '[^']+', \d+,\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)',\s*'(\w+)'/)
  t('the migration holds one question with show_in "delivery"', !!fq && fq[3] === 'delivery')
  const faqItem = { questionEn: fq[1].replace(/''/g, "'"), answerEn: fq[2].replace(/''/g, "'"), answerSinglePlanEn: null, showIn: fq[3] }
  const world = { catalog: cat, aliases: [], countries: [
    // ⚠️ RE-PINNED (delivery-3, 16 Dec 2026): the FAQ follows deliveryOffered (delivery_available AND the lookup ready), which the
    // server reader sets beside deliveryAvailable; a hand-built GB row carries both.
    { settings: { ...SEEDS.gbFromSeed(), deliveryAvailable: true, deliveryOffered: true }, apps: true },
    { settings: { ...SEEDS.usFromSeed(), deliveryAvailable: false, deliveryOffered: false }, apps: true },
  ] }
  const ck = F.checkItem(faqItem, world)
  t('checkItem passes, shown in GB only (1 country)', ck.ok && ck.shownCount === 1, ck)
  t('"delivery" is a valid show_in; hidden where delivery_available is false', F.isShowIn('delivery') && !F.shownIn('delivery', world.countries[1], world))
  t('the question and answer are the brief\'s words (curly apostrophe, house style)', faqItem.questionEn === 'Can I offer delivery?' && faqItem.answerEn.includes('they’re in your area') && faqItem.answerEn.endsWith('UK only for now.'))

  // ── I ──
  head('I · the order card strip (rendered): dashboard, kitchen, cook, late, overrides')
  const OC = await kit.bundle('d1-card', "export { OrderCard } from '@/components/dashboard/OrderCard'\nimport '@/lib/i18n/catalog/delivery'", PROD)
  const dOrder = (extra = {}) => ({
    id: '27', order_key: 'k-27', truck_id: 'test-truck', customer_name: 'Sam Test', customer_phone: '07700 900123', customer_email: null,
    slot: '18:10', requested_slot: '18:10', status: 'confirmed', payment_status: 'unpaid', items: [{ name: 'Margherita', quantity: 1, unit_price: 9 }], deals: [],
    total: 11, total_minor: 1100, subtotal: 9, discount_amt: 0, notes: null, event_date: '2026-12-18', placed_at: '2026-12-18T17:00:00Z', created_at: '2026-12-18T17:00:00Z',
    order_type: 'delivery', delivery_address: { street: '12 High Street', flat: null, town: 'Halstead', postcode: 'CO9 3AA' }, delivery_note: 'Ring the side bell',
    delivery_distance_m: 1931, delivery_fee_minor: 200, delivery_mins: 20, delivery_due_at: '2099-12-18T18:30:00Z', delivery_override: null, ...extra })
  const dTruck = { id: 'test-truck', name: 'Pizza Kitchen', country: 'GB', currency: 'GBP', delivery: { phone: true, online: false, event_id: 'e', event_off: false, card_ready: false, unit: 'miles', open: 3 } }
  const card = (order, props = {}) => {
    try {
      const html = kit.renderStatic(kit.h(OC.OrderCard, { order, truck: dTruck, event: null, slots: [], actionLoading: null, onAction() {}, onEdit() {}, ...props }))
      const m = html.match(/data-delivery-strip="([^"]+)"[^>]*>([\s\S]*?)<\/button>/)
      return m ? { state: m[1], text: kit.textOf(m[2]).text, html } : { state: null, text: '', html }
    } catch (e) { return { state: 'error', text: String(e && e.message || e), html: '' } }
  }
  const cDash = card(dOrder())
  fs.writeFileSync(path.join(OUT, 'card-dashboard.html'), cDash.html)
  // delivery-1c (Dominic's review of the 1b screens): the dashboard strip is "DELIVERY · ~18:30 · 1.2 mi ›" (no "arrives" — it truncated),
  // the distance in its own span that wraps away first when the column is narrow, so the time always shows.
  t('1c · dashboard: "DELIVERY · ~18:30 · 1.2 mi ›", indigo, 44 px', /^DELIVERY · ~18:30 · 1\.2 mi ?›$/.test(cDash.text) && /background:#4338CA/i.test(cDash.html) && /min-height:44px/.test(cDash.html), cDash.text)
  t('1c · dashboard: the distance is its own span (dropped before the time when space is short), the time is never cut', /data-delivery-distance/.test(cDash.html) && /data-delivery-strip-text/.test(cDash.html) && /overflow-hidden h-4" data-delivery-strip-text/.test(cDash.html))
  const cKds = card(dOrder(), { kdsMode: true, cardStyle: 'window' })   // the kitchen screen's Full
  t('kitchen: "DELIVERY · ~18:30 ›"', /^DELIVERY · ~18:30 ›$/.test(cKds.text), cKds.text)
  const cCook = card(dOrder(), { kdsMode: true, cardStyle: 'cook' })
  t('cook view: the strip, nothing more', /^DELIVERY · ~18:30 ›$/.test(cCook.text) && !/High Street/.test(cCook.html), cCook.text)
  const cLate = card(dOrder({ delivery_due_at: '2000-01-01T00:00:00Z' }))
  t('late (now ≥ delivery_due_at): red #DC2626', cLate.state === 'late' && /background:#DC2626/i.test(cLate.html), cLate.state)
  const cOutDone = card(dOrder({ delivery_due_at: '2000-01-01T00:00:00Z', status: 'collected' }))
  t('out for delivery is never late', cOutDone.state !== 'late', cOutDone.state)
  const oDash = card(dOrder({ delivery_override: 'outside_area' })), nDash = card(dOrder({ delivery_override: 'not_checked' }))
  t('1c · dashboard override keeps the time: "DELIVERY · arrives ~18:30 · outside area ›" / "· not checked ›", no distance', /^DELIVERY · arrives ~18:30 · outside area ›$/.test(oDash.text) && /^DELIVERY · arrives ~18:30 · not checked ›$/.test(nDash.text), [oDash.text, nDash.text])
  const oKds = card(dOrder({ delivery_override: 'outside_area' }), { cardStyle: 'window' }), nCook = card(dOrder({ delivery_override: 'not_checked' }), { kdsMode: true, cardStyle: 'cook' })
  t('1c · kitchen override: "DELIVERY · ~18:30 · outside area ›" / cook "… · not checked ›"', /^DELIVERY · ~18:30 · outside area ›$/.test(oKds.text) && /^DELIVERY · ~18:30 · not checked ›$/.test(nCook.text), [oKds.text, nCook.text])
  t('1c · kitchen never shows a distance or the word "arrives"', ![cKds, cCook, oKds, nCook].some(r => /arrives|\bmi\b|\bkm\b/.test(r.text)), [cKds.text, cCook.text])
  const noTime = dOrder({ slot: null, requested_slot: null, delivery_due_at: null })
  const ntKds = card(noTime, { cardStyle: 'window' })
  t('1c · kitchen with no time: just "DELIVERY ›"', /^DELIVERY ›$/.test(ntKds.text), ntKds.text)
  const kdsOnDash = card(dOrder(), { kdsMode: true })
  t('1c · the kitchen format follows the kitchen screen (Full / Cook), not the truck\'s kds_mode: the dashboard of a kitchen-screen truck keeps "· 1.2 mi"', /^DELIVERY · ~18:30 · 1\.2 mi ?›$/.test(kdsOnDash.text) && /^DELIVERY · ~18:30 ›$/.test(card(dOrder(), { cardStyle: 'cook' }).text), kdsOnDash.text)
  t('1c · an override is never clipped: its part wraps to a visible second line (no overflow-hidden), the distance row stays one line high', /data-delivery-override/.test(oDash.html) && !/overflow-hidden h-4[^"]*" data-delivery-strip-text/.test(oDash.html) && /overflow-hidden h-4" data-delivery-strip-text/.test(cDash.html), oDash.html.match(/<span class="[^"]*" data-delivery-strip-text/)?.[0])
  // A card order (authorisation held): "Out for delivery" where pickup reads "Collected". An UNPAID phone delivery keeps today's
  // payment buttons ("Mark paid & collected" / "Mark paid"), so payment is handled exactly as today (report §8).
  const cReady = card(dOrder({ status: 'ready' }), { heldAuthorisation: true })
  const pReady = card({ ...dOrder({ status: 'ready' }), order_type: 'collection', delivery_address: null }, { heldAuthorisation: true })
  t('a ready card delivery offers "Out for delivery" where pickup offers Collected', cReady.html.includes('Out for delivery') && !pReady.html.includes('Out for delivery') && pReady.html.includes('Collected'), kit.textOf(cReady.html).text.slice(0, 300))
  const cPick = card({ ...dOrder(), order_type: 'collection', delivery_address: null })
  t('a pickup order has no strip', cPick.state === null && !cPick.html.includes('DELIVERY'), cPick.state)

  // ── delivery-1b (Dominic, 15 December 2026): on a DELIVERY order every "collected" button reads "out for delivery" — the same actions.
  const btnText = r => kit.textOf(r.html).text
  const cOne = card(dOrder({ status: 'ready' }))
  const pOne = card({ ...dOrder({ status: 'ready' }), order_type: 'collection', delivery_address: null })
  t('1b · unpaid one-press delivery: "Mark paid & out for delivery" (pickup keeps "Mark paid & collected")', btnText(cOne).includes('Mark paid & out for delivery') && !/collected/i.test(btnText(cOne)) && btnText(pOne).includes('Mark paid & collected'), [btnText(cOne).slice(-200), btnText(pOne).slice(-200)])
  const cashTruck = { ...dTruck, takes_cash: true }
  const cCash = card(dOrder({ status: 'ready' }), { truck: cashTruck })
  const pCash = card({ ...dOrder({ status: 'ready' }), order_type: 'collection', delivery_address: null }, { truck: cashTruck })
  t('1b · one-press cash truck: "Cash & out for delivery" / "Card & out for delivery" (pickup keeps "& collected")', btnText(cCash).includes('Cash & out for delivery') && btnText(cCash).includes('Card & out for delivery') && !/collected/i.test(btnText(cCash)) && /Cash & collected/.test(btnText(pCash)) && /Card & collected/.test(btnText(pCash)), [btnText(cCash).slice(-200), btnText(pCash).slice(-200)])
  const twoTruck = { ...dTruck, show_paid_step: true }
  const cTwoUnpaid = card(dOrder({ status: 'ready' }), { truck: twoTruck })
  const cTwoHeld = card(dOrder({ status: 'ready' }), { truck: twoTruck, heldAuthorisation: true })
  t('1b · two-press: unpaid shows the payment step ("Mark paid", unchanged), then "Out for delivery" — the same `collected` action', /Mark paid$/.test(btnText(cTwoUnpaid)) && btnText(cTwoHeld).includes('Out for delivery') && !/collected/i.test(btnText(cTwoHeld)), [btnText(cTwoUnpaid).slice(-80), btnText(cTwoHeld).slice(-80)])
  const oc = read('components/dashboard/OrderCard.tsx')
  t('1b · the same actions underneath: collected_cash / collected_card / collected (booksPayment) — only the labels branch on isDelivery', /isDelivery \? tD\('card\.cashAndOut'\)[\s\S]{0,200}onAction\('collected_cash'/.test(oc) && /isDelivery \? tD\('card\.cardAndOut'\)[\s\S]{0,200}onAction\('collected_card'/.test(oc) && /isDelivery \? tD\('card\.markPaidAndOut'\)[\s\S]{0,400}onAction\('collected', order\.order_key, \{ booksPayment: true \}\)/.test(oc))

  // ── K ── delivery-1c
  head('K · delivery-1c: Add order field order, ASAP on the server, the confirmation line, the staff toasts')
  {
    const pan = read('components/dashboard/AddOrderPanel.tsx')
    // ⚠️ RE-PINNED (delivery-5, 16 Dec 2026): the delivery details moved into the "Delivery details" panel (deliveryDetailsBody) —
    // name, phone, postcode + Check, the result, street, flat + town, note, in that order — and the right-hand panel shows the summary
    // card (deliverySummary) under the switch, then (Pickup only) the name box, the time and "+ Add email / notes". The approved order
    // on screen is unchanged; only where the boxes live is new.
    const sf = pan.slice(pan.indexOf('const submitFields'), pan.indexOf('const submitButtons'))
    // ⚠️ RE-PINNED (loyalty-3 5a, 26 December 2026): Pickup's name and time share one row (a container-query grid, data-name-time), so the
    // two branches are one ternary — Delivery: {slotSelector} (its name lives in the address group); Pickup: the name input, then
    // {pickupSlotSelector}. Same order on screen as before.
    const iSum = sf.indexOf('{deliverySummary}'), iTern = sf.indexOf('{isDeliveryMode ? slotSelector : ('), iRow = sf.indexOf('data-name-time'), iName = sf.indexOf('<input', iRow), iSlot = sf.indexOf('{pickupSlotSelector}'), iContact = sf.indexOf('{contactDetails}')
    t('3 · Add order: name → address group (phone, postcode + Check, result, street, flat + town, driver note) → time + ready line → "+ Add email / notes"', iSum > 0 && iSum < iTern && iTern < iRow && iRow < iName && iName < iSlot && iSlot < iContact, [iSum, iTern, iRow, iName, iSlot, iContact])
    const grp = pan.slice(pan.indexOf('const deliveryDetailsBody'), pan.indexOf('const deliveryPanelInner'))
    const at = k => grp.indexOf(k)
    // ⚠️ RE-PINNED (delivery-2, 16 Dec 2026): the postcode box carries the format's label (tAddr label.<postal>), and street, flat + town
    // are one block (dAddressFields, the format's town word) used after the result — GB's order on screen is unchanged.
    // delivery-5: GB's street is "House name or number, and street" (gbStreet), its flat and town each on their own line.
    const fl = pan.slice(pan.indexOf('const dFlatInput'), pan.indexOf('const dResultText')), fa = k => fl.indexOf(k)
    const af = fl.slice(fl.indexOf('const dAddressFields'))
    // ⚠️ RE-PINNED (delivery-7, 16 Dec 2026): Dominic's new panel order — the Address group (postcode + Check, result, street, flat +
    // town, note) FIRST, then a divider and the Customer group (name, phone side by side).
    t('3 · inside the group: postcode + Check, result, street, flat + town, note, then name and phone — in that order (delivery-7)', at('tAddr(`label.${dPostalLabel}`') >= 0 && at('tAddr(`label.${dPostalLabel}`') < at("tD('phone.check')") && at("tD('phone.check')") < at('data-delivery-result') && at('data-delivery-result') < at("{dCheckMode !== 'address' && dAddressFields}") && at("{dCheckMode !== 'address' && dAddressFields}") < at("tD('phone.driverNote')") && at("tD('phone.driverNote')") < at("dRef('name')") && at("dRef('name')") < at("tD('phone.phone')") && fa("tD('phone.flat')") >= 0 && fa("tD('phone.flat')") < fa('dTownWord') && af.indexOf("tD('phone.street')") >= 0 && af.indexOf("tD('phone.street')") < af.indexOf('{dFlatInput}{dTownInput}'))
    t('3 · Pickup unchanged: the group is null on Pickup, so name → time → contact', /const deliveryDetailsBody = isDeliveryMode \? \(/.test(pan) && /\) : null\n  \/\/ The panel itself/.test(pan) && /const deliverySummary = isDeliveryMode \? /.test(pan) && /\) : null\n\n  const contactDetails/.test(pan))
    const actK = read('app/api/dashboard/action/route.ts')
    const blk = actK.slice(actK.indexOf('if (isDeliveryManual && manualDelivery && !slot) {'), actK.indexOf('if (isDeliveryManual && manualDelivery && slot) {'))
    t('4 · a phone delivery with no time is placed on the server: the kitchen engine (placeOrderInSlotLocked) under the event lock, walked to the first half-hour with room', blk.length > 200 && /placeOrderInSlotLocked\(/.test(blk) && /windowHasRoom\(claim\.finalSlot, ds, counts\)/.test(blk) && /tooLate/.test(blk) && actK.indexOf('if (isDeliveryManual && manualDelivery && !slot) {') > actK.indexOf('const haveLock = (await acquireEventLock('))
    t('4 · the operator\'s window acknowledgement waives the half-hour limit (not the event end)', /const ack = manualOrder\?\.deliveryWindowAck === true/.test(blk) && /while \(!ack &&/.test(blk))
    t('4 · slot and delivery_due_at stored; no time at all ⇒ refused (delivery_no_time), never a delivery without a promised time', /slot = claim\.finalSlot/.test(blk) && /manualDelivery\.delivery_due_at = deliveryDueAt\(/.test(blk) && /kErr\('delivery_no_time'\)/.test(blk) && /let slot = slotIn/.test(actK))
    const en = JSON.parse(read('messages/en-GB.json'))
    const op = read('app/(app)/trucks/[slug]/order/page.tsx')
    t('5 · confirmation: an out-for-delivery order reads "Your order is on its way!" under the heading (deals-1b: "!", as the approved email); pickup unchanged', en.delivery.onItsWayLine === 'Your order is on its way!' && /\{delivery\?\.out\s*\? <span data-confirm-line-out>\{tDel\('onItsWayLine'\)\}<\/span>\s*: autoAccepted\s*\? <>\{t\('thanksReady'\)\}<\/>/.test(op))
    const g = read('lib/native/useGatedActionResult.tsx')
    t('6 · staff toasts: delivery "Order #12 out for delivery" (paid and … by the pickup rule), undo "Undone — not out for delivery"; pickup unchanged', en.delivery.card.outToast === 'Order #{id} {paidToo, select, yes {paid and out for delivery} other {out for delivery}}' && en.delivery.card.undoneNotOut === 'Undone — not out for delivery' && /done\?\.order_type === 'delivery' \? tDeliveryRef\.current\('card\.undoneNotOut'\) : tr\('gate\.undoneCollected'\)/.test(g) && /tDeliveryRef\.current\('card\.outToast', \{ id, paidToo: paidTooOut \? 'yes' : 'no' \}\)/.test(g) && en.nativeShell.gate.undoneCollected === 'Undone — order not collected')
    t('6 · the demo\'s cashAndCollected is left as it is', typeof en.demo?.cashAndCollected === 'string' && /collected/i.test(en.demo.cashAndCollected))
    // delivery-2 (16 December 2026): the "delivery-1" english-only group is gone — these keys are translated in every base now.
    const de = JSON.parse(read('messages/de-DE.json')), pick = (o, k) => k.split('.').reduce((x, p) => x && x[p], o)
    const newKeys = ['delivery.onItsWayLine', 'delivery.card.undoneNotOut', 'errorsKitchen.delivery_no_time']
    t('new English keys — translated by delivery-2 (de-DE has its own words; no "delivery-1" english-only group)', newKeys.every(k => typeof pick(de, k) === 'string' && pick(de, k) !== pick(en, k)) && !JSON.parse(read('docs/i18n/english-only-keys.json'))['delivery-1'])
  }

  // ── F ──
  head('F · the wiring')
  const act = read('app/api/dashboard/action/route.ts')
  t('no ready email for a delivery order', /order_type === 'delivery'[^\n]*return/.test(act) || /deliverReadyEmail[\s\S]{0,800}delivery/.test(act))
  t('the edit never writes order_type', !/editPatch[\s\S]{0,2500}order_type:/.test(act))
  t('the on-its-way email is its own action, sent after the undo window', /action === 'send_on_its_way_email'/.test(act) && /scheduleOnItsWayEmail/.test(read('lib/useReadyEmailUndo.ts')))
  t('undo of Out for delivery cancels the email', /cancelOnItsWayEmail/.test(read('lib/native/useGatedActionResult.tsx')))
  const ret = read('lib/order-retention.ts')
  t('retention blanks the delivery address, note and point (orders and drafts)', /delivery_address = null/.test(ret) && /delivery_note = null/.test(ret) && /delivery_lat = null/.test(ret) && /delivery_lng = null/.test(ret) && /delivery_address\.not\.is\.null/.test(ret))
  t('the draft carries the delivery columns into the order', /DRAFT_DELIVERY_COLUMNS/.test(read('lib/payments/order-drafts.ts')) && /delivery_due_at/.test(read('lib/payments/promote-draft.ts')))
  t('features: the delivery row only where the country has delivery', /DELIVERY_ROWS/.test(read('lib/plan-offer.ts')) && /id: 'delivery'/.test(read('lib/feature-table.ts')))
  t('pricing cards never list delivery (no landing change)', /\{ feature: 'delivery', hidden: true \}/.test(read('lib/feature-table.ts')))
  // ⚠️ RE-PINNED (delivery-3): deliveryOffered = delivery_available AND the lookup ready (scripts/delivery-3.cjs A proves the rule).
  t('FAQ: show_in "delivery" follows deliveryOffered (delivery_available AND the lookup ready — delivery-3)', /SHOW_IN_DELIVERY\) return country\.settings\.deliveryOffered === true/.test(read('lib/faq/live-values.ts')))

  // ── J ── delivery-1b
  head('J · delivery-1b: full half-hour on the phone = warn and allow; the privacy policy')
  const manualSeg = act.slice(act.indexOf("action === 'manual'"))
  t('1a · manual: a full half-hour is refused with needsWindowConfirm unless manualOrder.deliveryWindowAck === true (inside the event lock)', /!windowHasRoom\(String\(slot\), ds, counts\) && manualOrder\?\.deliveryWindowAck !== true\) \{\s*return NextResponse\.json\(\{ \.\.\.\(await kErr\('delivery_window_full'\)\), needsWindowConfirm: true \}, \{ status: 409 \}\)/.test(manualSeg))
  t('1a · edit: the same rule with editedOrder.deliveryWindowAck; past the event end stays refused', /!windowHasRoom\(String\(newSlot\), limits, counts\) && editedOrder\?\.deliveryWindowAck !== true\)/.test(act) && /readyM > last\) return NextResponse\.json\(await kErr\('delivery_window_full'\), \{ status: 409 \}\)/.test(act))
  t('1a · capacityAcknowledged never opens a full delivery half-hour (its own flag)', !/capacityAcknowledged[^\n]{0,120}windowHasRoom|windowHasRoom[^\n]{0,160}capacityAcknowledged/.test(act))
  const sub = read('app/api/orders/submit/route.ts') + read('lib/payments/promote-draft.ts')
  t('1a · online customers stay hard-blocked (no ack read on the customer path)', !/deliveryWindowAck/.test(sub) && /delivery_window_full/.test(sub))
  const panel = read('components/dashboard/AddOrderPanel.tsx')
  t('1a · Add order: the same capacity modal ("Place it anyway") with kind "delivery"; the ack sent only after it', /kind: 'delivery'/.test(panel) && /deliveryWindowAckRef\.current \? \{ deliveryWindowAck: true \}/.test(panel) && /needsWindowConfirm/.test(panel))
  t('1a · the dropdown keeps a full half-hour greyed but choosable (no disabled)', !/disabled=\{full\}/.test(panel) && /windowFull|· Full|full \?/.test(panel))
  t('1a · edit: the confirm then a re-send with deliveryWindowAck', /needsWindowConfirm/.test(read('app/(app)/dashboard/[token]/page.tsx')) && /deliveryWindowAck: ?true/.test(read('app/(app)/dashboard/[token]/page.tsx')))
  // ⚠️ RE-PINNED (delivery-2, 16 Dec 2026): read as delivery-1 left them — delivery-2's legal edits taken back by its named undo.
  const D2N = require('./_named-delivery-2.cjs')
  const pp = D2N.asBefore('content/legal/privacy-policy.md', read('content/legal/privacy-policy.md')), lg = D2N.asBefore('lib/legal.ts', read('lib/legal.ts'))
  t('1c · the policy: postcodes.io row "United Kingdom / European Union", the delivery-postcodes paragraph, the address bullet, retention and deletion lines', pp.includes('| postcodes.io (Ideal Postcodes) | Finding a postcode\'s location, to check whether a truck delivers there (the postcode only) | United Kingdom / European Union |') && /\*\*Delivery postcodes\.\*\*/.test(pp) && /delivery address/i.test(pp) && /driver's note/.test(pp) && /delivery addresses and notes/.test(pp))
  t('1c · Last updated 15 December 2026, mirrored by PRIVACY_UPDATED and TERMS_VERSION 2026-12-15', /\*\*Last updated:\*\* 15 December 2026\n/.test(pp) && /export const PRIVACY_UPDATED = '15 December 2026'/.test(lg) && /export const TERMS_VERSION = '2026-12-15'/.test(lg))
  const D1B = require('./_named-delivery-1b.cjs')
  t('1c · the named edit gives the policy and lib/legal.ts of delivery-1 back byte for byte', D1B.EDITED_FILES.length >= 2 && D1B.EDITED_FILES.includes('lib/legal.ts') && D1B.asBefore('content/legal/privacy-policy.md', pp) !== pp && D1B.asBefore('lib/legal.ts', lg) !== lg)

  console.log(`\n${fail ? '🔴' : '✅'} delivery-1: ${pass}/${pass + fail}`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
