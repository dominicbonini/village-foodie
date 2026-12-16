#!/usr/bin/env node
// scripts/_delivery-2-live.cjs — delivery-2 (16 December 2026, docs/delivery-2-report.md): LIVE checks, test-truck (Pizza Kitchen) ONLY.
// Nothing is written: every call is a read (the dashboard GET, the delivery-check actions, the customer check) and the database is read
// inside BEGIN READ ONLY. It refuses any truck but test-truck.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_delivery-2-live.cjs [--with-key] [base-url]
//
// DEFAULT — THE NO-KEY SAFETY (runs now): reads test-truck's country and checks the dev server answers as delivery-2 says:
//   • country GB → delivery offered to staff as before (the dashboard carries `delivery`, the postcode check works on postcodes.io);
//   • any other country while GOOGLE_MAPS_API_KEY is absent → delivery-off everywhere: no `delivery` on the dashboard (no Delivery mode in
//     Add order), the customer check says not_offered, the menu has no delivery hint.
//   Run it once with test-truck in GB and once in another country (migrations 20261173 → 20261174 set it and put it back).
// --with-key — THE REAL GOOGLE CALLS (run once the key is added; the dev server must have been restarted with it):
//   step 0's two calls (one postal code, one full address), then each country's real check in-process through lib/delivery/geo.ts:
//   US (ZIP, then the full address), IE (Eircode), AU (postcode, then the address), DE and FR (the address), HK and AE (the address, no
//   postcode) — inside / outside / not found against a fixed origin, and the precision rules on real answers. It prints the status
//   only, never the key.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs')
const path = require('path')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const REPO = path.resolve(__dirname, '..')
const WITH_KEY = process.argv.includes('--with-key')
const BASE = process.argv.slice(2).find(a => /^https?:/.test(a)) || 'http://hatchgrab.localhost:3000'
const TRUCK = 'test-truck'
const OUT = path.join(REPO, 'docs/delivery-2')
fs.mkdirSync(OUT, { recursive: true })

let pass = 0, fail = 0
const log = []
const t = (label, ok, detail) => { const l = ok ? `  ✓ ${label}` : `  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1200)}` : ''}`; if (ok) pass++; else fail++; console.log(l); log.push(l) }
const head = s => { const l = `\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`; console.log(l); log.push(l) }
async function ro(sql, params = []) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { await c.query('begin read only'); return (await c.query(sql, params)).rows } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.query('rollback').catch(() => {}); await c.end() }
}
const post = async (p, body) => { const r = await fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) } }

async function noKey() {
  const [truck] = await ro('select id, slug, country, delivery_on, delivery_radius_m, dashboard_token from trucks where id = $1', [TRUCK])
  if (!truck || truck.id !== TRUCK) throw new Error('test-truck not found')
  const [ev] = await ro("select id, postcode from truck_events where truck_id = $1 and status in ('open', 'confirmed') and event_date = (now() at time zone 'Europe/London')::date order by start_time limit 1", [TRUCK])
  const gb = truck.country === 'GB'
  head(`no-key safety · test-truck in ${truck.country} · ${BASE}`)
  t('test-truck has delivery on with an area (the switch is not what is tested)', truck.delivery_on === true && truck.delivery_radius_m > 0, truck)
  t('an event of test-truck today to check against', !!ev, ev)
  if (!ev) return
  const [cs] = await ro('select country_code, enabled, delivery_available, distance_unit, address_format from country_settings where country_code = $1', [truck.country])
  t(`${truck.country}: delivery_available true (20261172)`, cs?.delivery_available === true, cs)
  const dash = await fetch(`${BASE}/api/dashboard?token=${encodeURIComponent(truck.dashboard_token)}&event_id=${ev.id}`).then(r => r.json()).catch(e => ({ error: String(e) }))
  const d = dash?.truck?.delivery
  if (gb) t('GB: the dashboard offers delivery to staff (phone), postcode check, miles', d && d.phone === true && d.check === 'postcode' && (d.unit === 'miles' || d.distance_unit === 'miles' || dash?.truck?.delivery_display?.unit === 'miles'), d)
  else t(`${truck.country} with no Google key: the dashboard carries NO delivery (Add order has no Delivery mode)`, d == null, d)
  t('delivery_display still says the country’s unit and format (for older delivery orders)', dash?.truck?.delivery_display?.unit === (cs?.distance_unit === 'km' ? 'km' : 'miles'), dash?.truck?.delivery_display)
  const chk = await post('/api/dashboard/action', { token: truck.dashboard_token, action: 'delivery_check', eventId: ev.id, postcode: gb ? 'CO9 4PY' : '10001' })
  if (gb) t(`GB: the staff postcode check works on postcodes.io (${chk.status} ${chk.body?.result}, ${chk.body?.distance_m} m)`, chk.status === 200 && ['inside', 'outside'].includes(chk.body?.result), chk.body)
  else t(`${truck.country}: the staff check cannot reach a lookup (unavailable)`, chk.status === 200 && chk.body?.result === 'unavailable', chk.body)
  const cust = await post('/api/delivery/check', { truck: TRUCK, eventId: ev.id, postcode: gb ? 'CO9 4PY' : '10001' })
  if (gb) t('GB: the customer check answers as delivery-1 did (test-truck has no card payments → not_offered online)', cust.status === 200 && ['not_offered', 'offered'].includes(cust.body?.status), cust.body)
  else t(`${truck.country}: the customer check says not_offered (no Pickup/Delivery button)`, cust.status === 200 && cust.body?.status === 'not_offered', cust.body)
  const menu = await fetch(`${BASE}/api/menu/${TRUCK}?event_id=${ev.id}`).then(r => r.json()).catch(() => null)
  if (!gb) t(`${truck.country}: the menu carries no delivery hint`, menu && !menu.delivery, menu?.delivery)
  head('the real gate, in-process: test-truck’s row with only its country swapped IN MEMORY (nothing written)')
  {
    const kit = require('./_render-kit.cjs')({ cacheTag: 'delivery-2-live-gate' })
    const S = await kit.bundle('d2l-server', "export { deliveryGate } from '@/lib/delivery/server'")
    const CODES = ['GB', 'US', 'IE', 'AU', 'NZ', 'CA', 'DE', 'FR', 'NL', 'HK', 'AE', 'SG', 'JP', 'GG', 'JE', 'IM']
    const rows = await ro('select * from country_settings where country_code = any($1)', [CODES])
    const [full] = await ro('select * from trucks where id = $1', [TRUCK])
    // as PostgREST would hand them over: timestamps as ISO text
    const asRest = r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString().replace('Z', '+00:00') : v]))
    globalThis.__harnessDb = kit.fakeDb({ country_settings: rows.map(asRest) })
    const catalog = require('./_plans-catalog-fixture.cjs').seedCatalog(REPO)
    const keyPresent = !!process.env.GOOGLE_MAPS_API_KEY
    t(`GOOGLE_MAPS_API_KEY ${keyPresent ? 'IS set — the expectations below are the no-key ones, so run without it' : 'is absent (as today)'}`, !keyPresent)
    for (const cc of CODES) {
      const g = await S.deliveryGate(null, { ...full, country: cc }, catalog, { id: ev.id, postcode: ev.postcode, venue_name: 'Test venue', town: 'Test town', is_private: false, delivery_off: false }, { cardReady: true })
      if (cc === 'GB') t('GB: offered online and by phone (postcodes.io needs no key)', g.countryAvailable && g.lookupReady && g.online && g.phone && g.provider === 'postcodes_io', { countryAvailable: g.countryAvailable, online: g.online, phone: g.phone, block: g.onlineBlock })
      else t(`${cc}: delivery_available ${g.countryOffers}, lookup ready ${g.lookupReady} → off online AND by phone (block "${g.onlineBlock}"/"${g.phoneBlock}"), check ${g.check}, unit ${g.distanceUnit}`, g.countryOffers === true && g.lookupReady === false && !g.countryAvailable && !g.online && !g.phone && g.onlineBlock === 'country' && g.phoneBlock === 'country' && g.provider === 'google', { countryOffers: g.countryOffers, lookupReady: g.lookupReady, online: g.online, phone: g.phone })
    }
    globalThis.__harnessDb = undefined
  }

  head('the live trucks are untouched')
  const live = await ro("select id, slug, delivery_on from trucks where slug in ('pizzeria-gusto', 'pizza-pasta-mondo-on-tour')")
  t('Pizzeria Gusto and Pizza Pasta Mondo On Tour: delivery_on false', live.length === 2 && live.every(r => r.delivery_on === false), live)
  const anyOn = await ro('select id from trucks where delivery_on = true')
  t('only test-truck has delivery on', anyOn.length === 1 && anyOn[0].id === TRUCK, anyOn)
  fs.writeFileSync(path.join(OUT, `live-nokey-${truck.country}.txt`), log.join('\n') + `\n\n${pass}/${pass + fail}\n`)
}

async function withKey() {
  if (!process.env.GOOGLE_MAPS_API_KEY) { console.log('GOOGLE_MAPS_API_KEY is not set — add it to .env.local first (the key is never printed).'); process.exit(2) }
  const kit = require('./_render-kit.cjs')({ cacheTag: 'delivery-2-live' })
  const G = await kit.bundle('d2l-geo', "export * from '@/lib/delivery/geo'")
  const A = await kit.bundle('d2l-addr', "export * from '@/lib/address-formats'")
  head('step 0 · the two Google calls')
  const raw = async q => { const u = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(q.address)}&components=country:${q.country}&key=${encodeURIComponent(process.env.GOOGLE_MAPS_API_KEY)}`; const r = await fetch(u); const j = await r.json(); return { http: r.status, status: j.status, types: j.results?.[0]?.types, location_type: j.results?.[0]?.geometry?.location_type } }
  const s1 = await raw({ address: '10118, United States', country: 'US' })
  t(`a ZIP code: ${JSON.stringify(s1)}`, s1.status === 'OK' && (s1.types || []).includes('postal_code'), s1)
  const s2 = await raw({ address: 'Unter den Linden 1, 10117 Berlin, Germany', country: 'DE' })
  t(`a full address: ${JSON.stringify(s2)}`, s2.status === 'OK' && s2.location_type !== 'APPROXIMATE', s2)
  const ctx = (fmt, name) => ({ format: A.addressFormatOf(fmt), countryName: name })
  const C = [
    ['US', 'us', 'United States', { postcode: '10001', venue_name: 'Madison Square Garden', town: 'New York', region: 'NY' }, 3000,
      [['postcode', { postcode: '10018' }, 'inside'], ['address', { street: '350 5th Ave', town: 'New York', region: 'NY', postcode: '10118' }, 'inside'], ['address', { street: '1 Main St', town: 'Brooklyn', region: 'NY', postcode: '11201' }, 'outside'], ['postcode', { postcode: '00000' }, 'not_found']]],
    ['IE', 'ie', 'Ireland', { postcode: 'D02 X285', venue_name: 'Trinity College', town: 'Dublin' }, 3000,
      [['postcode', { postcode: 'D02 AF30' }, 'inside'], ['postcode', { postcode: 'T12 X70A' }, 'outside']]],
    ['AU', 'au', 'Australia', { postcode: '2000', venue_name: 'Sydney Town Hall', town: 'Sydney', region: 'NSW' }, 3000,
      [['postcode', { postcode: '2010' }, 'inside'], ['address', { street: '1 Macquarie St', town: 'Sydney', region: 'NSW', postcode: '2000' }, 'inside'], ['address', { street: '1 Beach Rd', town: 'Manly', region: 'NSW', postcode: '2095' }, 'outside']]],
    ['DE', 'de', 'Germany', { postcode: '10178', venue_name: 'Alexanderplatz', town: 'Berlin' }, 3000,
      [['address', { street: 'Unter den Linden 1', town: 'Berlin', postcode: '10117' }, 'inside'], ['address', { street: 'Friedrich-Ebert-Straße 1', town: 'Potsdam', postcode: '14467' }, 'outside']]],
    ['FR', 'fr', 'France', { postcode: '75004', venue_name: 'Hôtel de Ville', town: 'Paris' }, 3000,
      [['address', { street: '1 Rue de Rivoli', town: 'Paris', postcode: '75001' }, 'inside'], ['address', { street: '1 Place d’Armes', town: 'Versailles', postcode: '78000' }, 'outside']]],
    ['HK', 'hk', 'Hong Kong', { venue_name: 'Statue Square', town: 'Central' }, 2000,
      [['address', { street: '1 Queen’s Road Central', town: 'Central' }, 'inside'], ['address', { street: '1 Tsuen Wan Market Street', town: 'Tsuen Wan' }, 'outside']]],
    ['AE', 'ae', 'United Arab Emirates', { venue_name: 'Dubai Mall', town: 'Dubai' }, 3000,
      [['address', { street: '1 Sheikh Mohammed bin Rashid Blvd', town: 'Dubai' }, 'inside'], ['address', { street: 'Corniche Road', town: 'Abu Dhabi' }, 'outside']]],
  ]
  for (const [cc, fmt, name, event, radius, cases] of C) {
    head(`${cc} · ${A.addressFormatOf(fmt).delivery.check}`)
    t(`${cc}: lookup ready with the key, provider google`, G.lookupReady(cc) && G.lookupProviderFor(cc) === 'google')
    for (const [by, customer, want] of cases) {
      const r = await G.checkDeliveryArea({ country: cc, ctx: ctx(fmt, name), event, radiusM: radius, by, customer })
      t(`${cc} by ${by} ${JSON.stringify(customer)} → ${r.result}${r.distanceM != null ? ` (${r.distanceM} m)` : ''}, want ${want}`, r.result === want, r)
    }
  }
  fs.writeFileSync(path.join(OUT, 'live-with-key.txt'), log.join('\n') + `\n\n${pass}/${pass + fail}\n`)
}

;(async () => {
  if (WITH_KEY) await withKey(); else await noKey()
  console.log(`\n${fail ? '🔴' : '✅'} delivery-2 live: ${pass}/${pass + fail}`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e.message); process.exit(1) })
