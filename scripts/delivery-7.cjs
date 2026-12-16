#!/usr/bin/env node
// scripts/delivery-7.cjs — delivery-7 (16 December 2026, docs/delivery-7-report.md), PURE (no database, nothing sent):
//   A · the phone-order delivery charge — lib/delivery/rules.ts (deliverySettingsOf, phoneDeliveryFeeFor) and the Manage key;
//   B · an edited delivery charge in Add order — maxEditedDeliveryFeeMinor / editedDeliveryFeeOf, taken on the staff path only;
//   C · the Add order "Delivery details" panel: Address then Customer; "Details missing" / "Required" (the old keys gone);
//   D · the customer checkout on a delivery order: Delivery address → Delivery time → Your details;
//   wording: the new keys in en-GB and every base language that carries the delivery wording.
//
//   node scripts/delivery-7.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
const CACHE = path.join(REPO, 'node_modules/.cache/delivery-7'); fs.mkdirSync(CACHE, { recursive: true })

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${label}`) } else { fail++; console.log(`  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = p => fs.readFileSync(path.join(REPO, p), 'utf8')

async function bundle(name, contents) {
  const out = path.join(CACHE, `${name}.cjs`)
  await esbuild.build({ stdin: { contents, resolveDir: REPO, loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: out, alias: { '@': REPO },
    logLevel: 'error', target: 'node20', loader: { '.json': 'json' }, external: ['next', 'next/*', 'react', 'react-dom'],
    plugins: [{ name: 'stubs', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: '', loader: 'js' }))
    } }] })
  delete require.cache[out]
  return require(out)
}

;(async () => {
  // ══ A · THE PHONE-ORDER CHARGE ════════════════════════════════════════════════════════════════════════════════════════════
  head('A · the phone-order delivery charge (lib/delivery/rules.ts)')
  const R = await bundle('rules', "export * from '@/lib/delivery/rules'")
  const base = { delivery_on: true, delivery_fee_minor: 200, delivery_free_from_minor: 2500 }
  const sNull = R.deliverySettingsOf({ ...base, delivery_phone_fee_minor: null })
  const sZero = R.deliverySettingsOf({ ...base, delivery_phone_fee_minor: 0 })
  const s300 = R.deliverySettingsOf({ ...base, delivery_phone_fee_minor: 300 })
  const s100 = R.deliverySettingsOf({ ...base, delivery_phone_fee_minor: 100 })
  t('deliverySettingsOf: NULL → phoneFeeMinor null; 0 → 0; 300 → 300; a missing column → null; a negative → 0',
    sNull.phoneFeeMinor === null && sZero.phoneFeeMinor === 0 && s300.phoneFeeMinor === 300 && R.deliverySettingsOf(base).phoneFeeMinor === null
      && R.deliverySettingsOf({ ...base, delivery_phone_fee_minor: -5 }).phoneFeeMinor === 0, [sNull.phoneFeeMinor, sZero.phoneFeeMinor, s300.phoneFeeMinor])
  t('phone charge NULL: a phone order costs the online charge (£11.50 food → £2.00)', R.phoneDeliveryFeeFor(1150, sNull) === 200 && R.deliveryFeeFor(1150, sNull) === 200)
  t('phone charge 0: a phone order is free (£11.50 food → £0); online still £2.00', R.phoneDeliveryFeeFor(1150, sZero) === 0 && R.deliveryFeeFor(1150, sZero) === 200)
  t('phone charge £1.00: a phone order £1.00; online still £2.00 (online never reads the phone charge)', R.phoneDeliveryFeeFor(1150, s100) === 100 && R.deliveryFeeFor(1150, s100) === 200)
  t('free-from still applies to phone orders: £25.00 food → £0 with a phone charge of £3.00 (and £1.00, and none)',
    R.phoneDeliveryFeeFor(2500, s300) === 0 && R.phoneDeliveryFeeFor(2500, s100) === 0 && R.phoneDeliveryFeeFor(2600, sNull) === 0)
  t('…below free-from a phone charge higher than online is used as set (£3.00 — see the report: not capped at the online £2.00)', R.phoneDeliveryFeeFor(1150, s300) === 300)

  const manage = read('app/api/manage/route.ts')
  t('Manage › update_truck takes delivery_phone_fee_minor: optional (NULL allowed), 0 … 100,000,000',
    /DELIVERY_TRUCK_KEYS = \[[^\]]*'delivery_phone_fee_minor'/.test(manage) && /optional = [^\n]*'delivery_phone_fee_minor'/.test(manage) && /delivery_phone_fee_minor: \[0, 100000000\]/.test(manage))
  const card = read('components/manage/DeliverySettingsCard.tsx')
  const iQ = card.indexOf("t('settings.phoneChargeQ')"), iC = card.indexOf("t('settings.phoneCharge')"), iCharge = card.indexOf("t('settings.charge')"), iFree = card.indexOf("t('settings.freeFrom')")
  t('Settings card: Delivery charge → "Different charge for phone orders?" → Phone order charge → Free delivery from (source order)',
    iCharge > 0 && iQ > iCharge && iC > iQ && iFree > iC, { iCharge, iQ, iC, iFree })
  t('Settings card: on saves 0, off saves NULL', /setPhoneSwitch/.test(card) && /delivery_phone_fee_minor', next \? 0 : null|next \? 0 : null/.test(card))
  const mig = read('supabase/migrations/20261174_delivery_7.sql')
  t('migration 20261174: trucks.delivery_phone_fee_minor integer NULL (0 … 100,000,000) + orders.delivery_fee_edited boolean NOT NULL DEFAULT false',
    /add column if not exists delivery_phone_fee_minor integer/i.test(mig) && /delivery_fee_edited boolean not null default false/i.test(mig) && /100000000/.test(mig))

  // ══ B · AN EDITED CHARGE ══════════════════════════════════════════════════════════════════════════════════════════════════
  head('B · an edited delivery charge (staff Add order path only)')
  const max = R.maxEditedDeliveryFeeMinor(1150, 200, 10000)
  t('the most staff may set: the larger of the food, 10× the online charge and 100 in the currency (£11.50 food, £2 → £100.00)', max === 10000, max)
  t('…a big order lifts it (£250 food → £250.00)', R.maxEditedDeliveryFeeMinor(25000, 200, 10000) === 25000)
  t('editedDeliveryFeeOf: 0, 350 and the maximum are taken', R.editedDeliveryFeeOf(0, max) === 0 && R.editedDeliveryFeeOf(350, max) === 350 && R.editedDeliveryFeeOf(max, max) === max)
  t('…refused (null): −50, 12.5, max + 1, "350", "free", NaN, Infinity, null, {}',
    [-50, 12.5, max + 1, '350', 'free', NaN, Infinity, null, {}].every(v => R.editedDeliveryFeeOf(v, max) === null))
  const action = read('app/api/dashboard/action/route.ts')
  t('action route (Add order): an edited charge goes through editedDeliveryFeeOf(maxEditedDeliveryFeeMinor(…)), refused 400 otherwise, and marks delivery_fee_edited',
    /editedDeliveryFeeOf\(d\.feeMinor, maxEditedDeliveryFeeMinor\(/.test(action) && /feeEdited \? \{ delivery_fee_edited: true \}/.test(action) && /phoneDeliveryFeeFor\(/.test(action))
  t('action route (edit order): an edited charge is kept; a phone order otherwise starts from the phone charge', /order\.delivery_fee_edited === true \? Number\(order\.delivery_fee_minor/.test(action) && /order\.source === 'manual' \? \(editDs\.phoneFeeMinor \?\? editDs\.feeMinor\)/.test(action))
  const submit = read('app/api/orders/submit/route.ts')
  t('checkout (orders/submit) never reads a charge from the browser: only deliveryFeeFor(food, settings); no feeMinor, no delivery_fee_edited, no phone charge',
    /deliveryFeeMinor = deliveryFeeFor\(foodMinor, gate\.settings\)/.test(submit) && !/feeMinor\b(?!\s*=)/.test(submit.replace(/deliveryFeeMinor|freeFromMinor|phoneFeeMinor|minOrderMinor/g, '')) && !/delivery_fee_edited|phoneDeliveryFeeFor|phoneFeeMinor/.test(submit))
  const panel = read('components/dashboard/AddOrderPanel.tsx')
  t('Add order: the Delivery line uses InlinePriceEditor with a one-tap Free, "· phone order" and an "edited" mark',
    /data-delivery-fee-phone/.test(panel) && /data-delivery-fee-edited/.test(panel) && /<InlinePriceEditor[^>]*?onChange=\{editDeliveryFee\}[\s\S]{0,300}?freeLabel=\{tD\('free'\)\}/.test(panel) && /tD\('phone\.phoneOrder'\)/.test(panel) && /tD\('phone\.edited'\)/.test(panel))
  t('Add order: Pickup and a reset drop the edit (dFeeEdit back to null)', (panel.match(/setDFeeEdit\(null\)/g) || []).length >= 2)
  const oc = read('components/dashboard/OrderCard.tsx')
  t('InlinePriceEditor: the new display / freeLabel props are optional (item prices unchanged)', /display\?: React\.ReactNode/.test(oc) && /freeLabel\?: string/.test(oc) && /data-price-free/.test(oc))

  // ══ C · THE PANEL ═════════════════════════════════════════════════════════════════════════════════════════════════════════
  head('C · the Add order "Delivery details" panel + the extra ("Details missing" / "Required")')
  const iA = panel.indexOf('data-delivery-group="address"'), iCu = panel.indexOf('data-delivery-group="customer"')
  const body = panel.slice(iA, iCu)
  t('Address group first (heading "Address"), then a divider and the Customer group (heading "Customer")', iA > 0 && iCu > iA && /phone\.addressHeading/.test(panel) && /phone\.customerHeading/.test(panel) && /border-t border-slate-200[^"]*" data-delivery-group="customer"/.test(panel))
  t('…the Address group holds the postcode + Check, the address and the note; Name and Phone are in the Customer group', /hg-search-postcode|postcode/.test(body) && /driverNote/.test(body) && !/hg-search-name/.test(body))
  t('…Name and Phone side by side, stacked on narrow screens (grid-cols-1 min-[480px]:grid-cols-2)', /grid grid-cols-1 min-\[480px\]:grid-cols-2/.test(panel.slice(iCu, iCu + 1500)))
  t('one summary-card line "Details missing" (phone.detailsMissing); "Required" from manageExtras.required; the tick box outlined red, no words',
    /tD\('phone\.detailsMissing'\)/.test(panel) && /tRequired\('required'\)/.test(panel) && /outline-red-500/.test(panel) && !/need\('anyway'\)/.test(panel))
  t('the old "Needed for delivery" keys are used nowhere in the app', !/phone\.needed\b|phone\.addressNeeded\b/.test(panel) && !/'phone\.needed'|'phone\.addressNeeded'/.test(read('app/(app)/dashboard/[token]/page.tsx')))

  // ══ D · THE CHECKOUT ══════════════════════════════════════════════════════════════════════════════════════════════════════
  head('D · the customer checkout on a delivery order')
  const co = read('app/(app)/trucks/[slug]/order/page.tsx')
  const dA = co.indexOf("<Sec title={tD('deliveryAddress')}>"), dT = co.indexOf("<Sec title={delivOn ? tD('deliveryTime') : tOrder('collectionTimeTitle')}>"), dY = co.indexOf("<Sec title={tOrder('yourDetails')}>")
  t('Delivery address → Delivery time → Your details (source order); the address section only when delivOn', dA > 0 && dT > dA && dY > dT && /\{delivOn && \(?\s*<Sec title=\{tD\('deliveryAddress'\)\}>|\{delivOn && <Sec title=\{tD\('deliveryAddress'\)\}>/.test(co.slice(dA - 200, dA + 60)), { dA, dT, dY })

  // ══ WORDING ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
  head('Wording: the new keys everywhere, the old ones gone')
  const en = JSON.parse(read('messages/en-GB.json')).delivery
  const wantEn = { 'settings.phoneChargeQ': 'Different charge for phone orders?', 'settings.phoneChargeQHelp': 'For orders you take in Add order.', 'settings.phoneCharge': 'Phone order charge', 'settings.phoneChargeHelp': 'Put 0 for free.',
    'phone.phoneOrder': 'phone order', 'phone.edited': 'edited', 'phone.addressHeading': 'Address', 'phone.customerHeading': 'Customer', 'phone.detailsMissing': 'Details missing' }
  const get = (o, k) => k.split('.').reduce((a, p) => (a && typeof a === 'object' ? a[p] : undefined), o)
  t('en-GB: the nine new keys, word for word', Object.entries(wantEn).every(([k, v]) => get(en, k) === v), Object.fromEntries(Object.keys(wantEn).map(k => [k, get(en, k)])))
  const files = fs.readdirSync(path.join(REPO, 'messages')).filter(f => f.endsWith('.json'))
  const missing = [], stale = [], same = []
  for (const f of files) {
    const d = JSON.parse(read(`messages/${f}`)).delivery || {}
    if (get(d, 'phone.deliveringAnyway') !== undefined) for (const k of Object.keys(wantEn).filter(k => k.startsWith('phone.'))) { const v = get(d, k); if (typeof v !== 'string' || !v.trim()) missing.push(`${f}:${k}`) }
    if (get(d, 'settings.charge') !== undefined && get(d, 'settings.chargeHelp') !== undefined && get(d, 'settings.distanceHelp') !== undefined)
      for (const k of Object.keys(wantEn).filter(k => k.startsWith('settings.'))) { const v = get(d, k); if (typeof v !== 'string' || !v.trim()) missing.push(`${f}:${k}`) }
    if (get(d, 'phone.needed') !== undefined || get(d, 'phone.addressNeeded') !== undefined) stale.push(f)
    if (f !== 'en-GB.json' && !/^en-/.test(f) && get(d, 'phone.detailsMissing') === 'Details missing') same.push(f)
  }
  const bases = files.filter(f => get(JSON.parse(read(`messages/${f}`)).delivery || {}, 'phone.deliveringAnyway') !== undefined)
  t(`every language that carries the delivery wording has the new keys (${bases.length} files)`, missing.length === 0 && bases.length >= 60, missing.slice(0, 20))
  t('…not left in English (detailsMissing)', same.length === 0, same)
  t('the old keys (phone.needed, phone.addressNeeded) are gone from every messages file', stale.length === 0, stale)
  const backStale = fs.readdirSync(path.join(REPO, 'docs/i18n/back')).filter(f => /"delivery\.phone\.(needed|addressNeeded)"/.test(read(`docs/i18n/back/${f}`)))
  t('…and from every back-translation', backStale.length === 0, backStale)
  const voseo = ['es-AR', 'es-UY', 'es-PY'].map(l => get(JSON.parse(read(`messages/${l}.json`)).delivery, 'settings.phoneChargeHelp'))
  t('voseo (es-AR/UY/PY) says "Poné 0…", like its own chargeHelp', voseo.every(v => /^Poné 0/.test(v || '')), voseo)
  t('"Required" reuses manageExtras.required (en-GB "Required")', JSON.parse(read('messages/en-GB.json')).manageExtras?.required === 'Required')

  console.log(`\ndelivery-7: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
